import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { FARMS, farmGeo } from '@/features/geo/lib/data';
import { montarDossie } from './engine';
import { climaExemplo, ndviExemplo, produtividadeExemplo } from './sample';
import { climaNasaPower, climaOpenMeteo, FONTES, ndviModis, ndviSentinel, produtividadeIbge } from './sources';
import type { DiaClima, Dossie, FonteUso, Local, PontoNdvi, Produtividade } from './types';

const ANOS = 6; // 5 safras completas + a safra em curso
const VALIDADE_MS = 3 * 864e5;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Onde fica a fazenda: geometria salva na conta, fazenda do mapa ou, por último, a sede do município. */
export async function localizar(account: typeof schema.accounts.$inferSelect): Promise<Local | null> {
  const geo = (account.enrichment as { geo?: { lat: number; lon: number; bbox?: [number, number, number, number] } } | null)?.geo;
  if (geo) return { ...geo, ibge: account.ibge, nome: account.name };
  const farm = FARMS.find((f) => account.name.startsWith(f.nexoAccount));
  if (farm) return { ...farmGeo(farm.id), ibge: account.ibge, nome: account.name };
  if (!account.ibge) return null;
  const [m] = await db.select().from(schema.municipalities).where(eq(schema.municipalities.ibge, account.ibge));
  if (!m?.lat || !m?.lon) return null;
  const d = 0.02;
  return { lat: m.lat, lon: m.lon, bbox: [m.lon - d, m.lat - d, m.lon + d, m.lat + d], ibge: account.ibge, nome: `${account.name} (sede de ${m.name})` };
}

async function tenta<T>(f: (typeof FONTES)[keyof typeof FONTES], fn: () => Promise<T>, conta: (x: T) => number, periodo?: (x: T) => string): Promise<{ v: T | null; uso: FonteUso }> {
  try {
    const v = await fn();
    return { v, uso: { ...f, ok: conta(v) > 0, registros: conta(v), periodo: periodo?.(v), erro: conta(v) ? undefined : 'sem registros no período' } };
  } catch (e) {
    return { v: null, uso: { ...f, ok: false, registros: 0, erro: e instanceof Error ? e.message.slice(0, 180) : String(e) } };
  }
}

/** Busca 6 anos de clima, satélite e produtividade em paralelo e monta o dossiê. */
export async function coletar(local: Local, agora = new Date()): Promise<Dossie> {
  const inicio = `${agora.getFullYear() - ANOS}-09-01`;
  const fim = iso(new Date(agora.getTime() - 3 * 864e5)); // reanálises chegam com alguns dias de atraso
  const faixa = (xs: { d: string }[]) => (xs.length ? `${xs[0].d} a ${xs[xs.length - 1].d}` : '');
  const fontes: FonteUso[] = [];

  const [power, sent, prod] = await Promise.all([
    tenta(FONTES.power, () => climaNasaPower(local.lat, local.lon, inicio, fim), (x) => x.length, faixa),
    local.bbox && process.env.SENTINEL_CLIENT_ID ? tenta(FONTES.sentinel, async () => (await ndviSentinel(local.bbox!, inicio)) ?? [], (x) => x.length, faixa) : Promise.resolve(null),
    local.ibge ? tenta(FONTES.ibge, () => produtividadeIbge(local.ibge!), (x) => x.length, (x) => (x.length ? `${Math.min(...x.map((p) => p.ano))} a ${Math.max(...x.map((p) => p.ano))}` : '')) : Promise.resolve(null),
  ]);
  let clima: DiaClima[] = power.v ?? [];
  fontes.push(power.uso);
  if (clima.length < 365 * 5) {
    const om = await tenta(FONTES.openmeteo, () => climaOpenMeteo(local.lat, local.lon, inicio, fim), (x) => x.length, faixa);
    fontes.push(om.uso);
    if ((om.v?.length ?? 0) > clima.length) clima = om.v!;
  }
  let ndvi: PontoNdvi[] = [];
  if (sent) { fontes.push(sent.uso); ndvi = sent.v ?? []; }
  if (ndvi.length < 50) {
    const mo = await tenta(FONTES.modis, () => ndviModis(local.lat, local.lon, inicio), (x) => x.length, faixa);
    fontes.push(mo.uso);
    if ((mo.v?.length ?? 0) > ndvi.length) ndvi = mo.v!;
  }
  if (!process.env.SENTINEL_CLIENT_ID) fontes.push({ ...FONTES.sentinel, ok: false, registros: 0, erro: 'sem chave: defina SENTINEL_CLIENT_ID e SENTINEL_CLIENT_SECRET (conta gratuita no Copernicus) para NDVI de 10 m' });
  let produt: Produtividade[] = prod?.v ?? [];
  if (prod) fontes.push(prod.uso);
  if (!clima.length) throw new Error(`Nenhuma fonte de clima respondeu: ${fontes.filter((f) => !f.ok).map((f) => `${f.nome}: ${f.erro}`).join('; ')}`);
  produt = produt.filter((p) => p.ano >= agora.getFullYear() - ANOS);
  return montarDossie({ local, clima, ndvi, prod: produt, fontes, agora });
}

export function dossieExemplo(local: Local, agora = new Date()): Dossie {
  const inicio = `${agora.getFullYear() - ANOS}-09-01`, fim = iso(new Date(agora.getTime() - 3 * 864e5));
  const fontes: FonteUso[] = Object.values(FONTES).map((f) => ({ ...f, ok: true, registros: 0, erro: 'modo demonstração: série de exemplo' }));
  return montarDossie({ local, clima: climaExemplo(inicio, fim), ndvi: ndviExemplo(inicio, fim), prod: produtividadeExemplo(), fontes, exemplo: true, agora });
}

/** Último dossiê da conta, reaproveitado por 3 dias; `forcar` refaz as consultas. */
export async function dossieDaConta(orgId: string, accountId: string, opts: { forcar?: boolean; exemplo?: boolean } = {}) {
  const [acc] = await db.select().from(schema.accounts).where(and(eq(schema.accounts.id, accountId), eq(schema.accounts.orgId, orgId)));
  if (!acc) throw new Error('Conta não encontrada');
  const local = await localizar(acc);
  if (!local) throw new Error('Conta sem município ou coordenadas: cadastre o IBGE do município ou a geometria da fazenda.');
  if (opts.exemplo) return { account: acc, row: null, dossier: dossieExemplo(local) };
  if (!opts.forcar) {
    const [row] = await db.select().from(schema.agrotechDossiers).where(eq(schema.agrotechDossiers.accountId, acc.id)).orderBy(desc(schema.agrotechDossiers.createdAt)).limit(1);
    if (row && Date.now() - row.createdAt.getTime() < VALIDADE_MS) return { account: acc, row, dossier: row.dossier as Dossie };
  }
  const dossier = await coletar(local);
  const [row] = await db.insert(schema.agrotechDossiers).values({ orgId, accountId: acc.id, dossier }).returning();
  return { account: acc, row, dossier };
}
