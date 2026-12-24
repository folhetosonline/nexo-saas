import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { engajar, salvarPessoa } from '../consumo/pessoas';
import { codigoCupom, cupomPara, vencido, type Conteudo, type Loja, type Oferta } from './regras';

const E = schema.encartes, V = schema.encarteEvents, K = schema.encarteCoupons, S = schema.stores;
export type Encarte = typeof E.$inferSelect;
export const lojasDe = (org: string): Promise<Loja[]> => db.select({ id: S.id, nome: S.nome, endereco: S.endereco, lat: S.lat, lon: S.lon }).from(S).where(eq(S.orgId, org)).orderBy(sql`${S.nome} like '%(exemplo)'`, asc(S.nome));
export async function encartePorSlug(slug: string) { return (await db.select().from(E).where(eq(E.slug, slug)))[0] as Encarte | undefined; }

/** Endereço em coordenadas pelo OpenStreetMap (gratuito, uma consulta por cadastro). Sem resultado, a rota usa o texto do endereço. */
export async function coordenadas(endereco: string): Promise<{ lat: number; lon: number } | null> {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'br', q: endereco })}`, { headers: { 'user-agent': 'nexo-platform/0.1' }, signal: AbortSignal.timeout(8000) });
    const [x] = (await r.json()) as { lat: string; lon: string }[];
    return x ? { lat: Number(x.lat), lon: Number(x.lon) } : null;
  } catch { return null; }
}

/** Ações que a página pública pode registrar. Alvos fora do conteúdo do encarte são descartados. */
export const TIPOS_EVENTO = ['abertura', 'tempo', 'produto', 'ra', 'loja', 'rota'] as const;
export type Evento = { tipo: (typeof TIPOS_EVENTO)[number]; alvo?: string; valor?: number };
const VISITAS_POR_MINUTO = 600;

/** Primeira ação de uma visita. Segura a enxurrada de visitas falsas sem guardar IP. */
async function visitaAceita(e: Encarte, visita: string) {
  const [ja] = await db.select({ id: V.id }).from(V).where(and(eq(V.encarteId, e.id), eq(V.visita, visita))).limit(1);
  if (ja) return true;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(V).where(and(eq(V.encarteId, e.id), eq(V.tipo, 'abertura'), sql`${V.createdAt} > now() - interval '1 minute'`));
  return n < VISITAS_POR_MINUTO;
}
const contatoDaVisita = async (e: Encarte, visita: string) => (await db.select({ c: V.contactId }).from(V).where(and(eq(V.encarteId, e.id), eq(V.visita, visita), sql`${V.contactId} is not null`)).limit(1))[0]?.c ?? null;

export async function registrar(e: Encarte, visita: string, eventos: Evento[]) {
  if (!(await visitaAceita(e, visita))) return false;
  const produtos = new Set(e.conteudo.produtos.map((p) => p.id)), lojas = eventos.some((x) => x.tipo === 'loja' || x.tipo === 'rota') ? new Set((await lojasDe(e.orgId)).map((l) => l.id)) : new Set<string>();
  const contato = await contatoDaVisita(e, visita);
  for (const x of eventos) {
    const alvo = x.alvo ?? '';
    if (x.tipo === 'produto' ? !produtos.has(alvo) : x.tipo === 'loja' || x.tipo === 'rota' ? !lojas.has(alvo) : alvo !== '') continue;
    const tempo = x.tipo === 'tempo', valor = tempo ? Math.max(1, Math.min(3600, Math.round(x.valor ?? 1))) : 1;
    const [r] = await db.insert(V).values({ orgId: e.orgId, encarteId: e.id, visita, tipo: x.tipo, alvo, valor, contactId: contato })
      .onConflictDoUpdate({ target: [V.encarteId, V.visita, V.tipo, V.alvo], set: { valor: tempo ? sql`greatest(${V.valor}, ${valor})` : sql`least(1000, ${V.valor} + 1)` } }).returning({ novo: sql<boolean>`(xmax = 0)` });
    if (contato && r.novo) await engajar(e.orgId, contato, x.tipo);
  }
  return true;
}

/** Um cupom por visita: pedir de novo devolve o mesmo código. */
export async function emitirCupom(e: Encarte, visita: string, oferta: Oferta) {
  if (!e.conteudo.cupom.ligado || vencido(e.conteudo) || !(await visitaAceita(e, visita))) return null;
  const { texto, ate } = cupomPara(e.conteudo, oferta), contato = await contatoDaVisita(e, visita);
  const achar = async () => (await db.select().from(K).where(and(eq(K.encarteId, e.id), eq(K.visita, visita))))[0];
  let c = await achar();
  for (let i = 0; !c && i < 5; i++) {
    const [n] = await db.insert(K).values({ orgId: e.orgId, encarteId: e.id, visita, codigo: codigoCupom(randomBytes(6)), oferta, texto, validoAte: ate, contactId: contato }).onConflictDoNothing().returning();
    if (n) { await db.insert(V).values({ orgId: e.orgId, encarteId: e.id, visita, tipo: 'cupom', contactId: contato }).onConflictDoNothing(); if (contato) await engajar(e.orgId, contato, 'cupom'); }
    c = n ?? (await achar());
  }
  return c ? { codigo: c.codigo, texto: c.texto, validoAte: c.validoAte, usado: !!c.usadoEm } : null;
}

export type Cadastro = { nome: string; telefone?: string; email?: string; ano?: number; quer?: string; quando?: string; whatsapp: boolean; rcs: boolean; emailOk: boolean };
/** Cadastro com consentimento feito no encarte: a visita passa a ter dono, e o que a pessoa tocou vira "gosta". */
export async function cadastrar(e: Encarte, visita: string, c: Cadastro) {
  if (!(await visitaAceita(e, visita)) || (await contatoDaVisita(e, visita))) return false;
  const vistos = await db.select({ alvo: V.alvo, tipo: V.tipo }).from(V).where(and(eq(V.encarteId, e.id), eq(V.visita, visita)));
  const gosta = [...new Set(vistos.filter((v) => v.tipo === 'produto').flatMap((v) => e.conteudo.produtos.find((p) => p.id === v.alvo)?.categoria ?? []))];
  const { id } = await salvarPessoa(e.orgId, { ...c, gosta, publico: true, origem: `Encarte Vivo · ${e.conteudo.nome} · autorizado em ${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` });
  await db.insert(V).values({ orgId: e.orgId, encarteId: e.id, visita, tipo: 'cadastro', contactId: id }).onConflictDoNothing();
  await db.update(V).set({ contactId: id }).where(and(eq(V.encarteId, e.id), eq(V.visita, visita)));
  await db.update(K).set({ contactId: id }).where(and(eq(K.encarteId, e.id), eq(K.visita, visita)));
  for (const t of ['cadastro', ...vistos.map((v) => v.tipo)]) await engajar(e.orgId, id, t);
  return true;
}

/** Baixa do cupom no caixa. A gravação só passa se ele ainda estiver livre, então dois caixas não usam o mesmo código. */
export async function usarCupom(org: string, codigo: string, lojaId: string | null) {
  const cod = codigo.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const [c] = await db.select().from(K).where(and(eq(K.orgId, org), eq(K.codigo, cod)));
  if (!c) return { ok: false, msg: `Cupom ${cod || 'vazio'} não encontrado. Confira o código com o cliente.` };
  if (c.validoAte < new Date()) return { ok: false, msg: `Cupom ${cod} venceu em ${c.validoAte.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' })}.` };
  const [loja] = lojaId ? await db.select({ id: S.id }).from(S).where(and(eq(S.id, lojaId), eq(S.orgId, org))) : [];
  const [u] = await db.update(K).set({ usadoEm: new Date(), lojaId: loja?.id ?? null }).where(and(eq(K.id, c.id), sql`${K.usadoEm} is null`)).returning();
  if (!u) return { ok: false, msg: `Cupom ${cod} já foi usado${c.usadoEm ? ` em ${c.usadoEm.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}` : ''}.` };
  await db.insert(V).values({ orgId: org, encarteId: c.encarteId, visita: c.visita, tipo: 'resgate', alvo: loja?.id ?? '', contactId: c.contactId }).onConflictDoNothing();
  if (c.contactId) await engajar(org, c.contactId, 'resgate');
  return { ok: true, msg: `Cupom ${cod} aceito: ${c.texto}.` };
}

export type Numeros = { visitas: number; segundos: number; assistiram: number; ra: number; rotas: number; cadastros: number; cliques: number; cupons: number; usados: number; perto: number; longe: number };
export async function numerosDosEncartes(org: string, ids: string[]): Promise<Map<string, Numeros>> {
  if (!ids.length) return new Map();
  const q = (t: string) => sql<number>`count(*) filter (where ${V.tipo} = ${t})::int`;
  const [ev, cp] = await Promise.all([
    db.select({ id: V.encarteId, visitas: q('abertura'), segundos: sql<number>`coalesce(sum(${V.valor}) filter (where ${V.tipo} = 'tempo'), 0)::int`, assistiram: q('tempo'), ra: q('ra'), rotas: q('rota'), cadastros: q('cadastro'), cliques: sql<number>`coalesce(sum(${V.valor}) filter (where ${V.tipo} = 'produto'), 0)::int` }).from(V).where(and(eq(V.orgId, org), inArray(V.encarteId, ids))).groupBy(V.encarteId),
    db.select({ id: K.encarteId, cupons: sql<number>`count(*)::int`, usados: sql<number>`count(${K.usadoEm})::int`, perto: sql<number>`count(*) filter (where ${K.oferta} = 'perto')::int`, longe: sql<number>`count(*) filter (where ${K.oferta} = 'longe')::int` }).from(K).where(and(eq(K.orgId, org), inArray(K.encarteId, ids))).groupBy(K.encarteId),
  ]);
  return new Map(ids.map((id) => { const { id: _a, ...a } = ev.find((x) => x.id === id) ?? { id, visitas: 0, segundos: 0, assistiram: 0, ra: 0, rotas: 0, cadastros: 0, cliques: 0 }, { id: _b, ...b } = cp.find((x) => x.id === id) ?? { id, cupons: 0, usados: 0, perto: 0, longe: 0 }; return [id, { ...a, ...b }]; }));
}
export async function detalhes(org: string, id: string) {
  const [alvos, dias] = await Promise.all([
    db.select({ tipo: V.tipo, alvo: V.alvo, n: sql<number>`sum(${V.valor})::int` }).from(V).where(and(eq(V.orgId, org), eq(V.encarteId, id), inArray(V.tipo, ['produto', 'rota', 'resgate']))).groupBy(V.tipo, V.alvo).orderBy(desc(sql`3`)),
    db.select({ d: sql<string>`to_char(${V.createdAt} at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` }).from(V).where(and(eq(V.orgId, org), eq(V.encarteId, id), eq(V.tipo, 'abertura'), sql`${V.createdAt} > now() - interval '30 days'`)).groupBy(sql`1`).orderBy(sql`1`),
  ]);
  return { alvos, dias };
}
export const minutos = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`);
export type { Conteudo };
