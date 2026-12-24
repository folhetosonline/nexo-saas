import { baseMudou } from './contatos/cache';
import { resumo } from './contatos/base';
import 'server-only';
import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { fetchCnpj } from './connectors/brasilapi';
import { emit } from './webhooks/outbound';
import { DEFAULT_WEIGHTS, producerScore, regionalScore, type Dim } from './engines/score';
import { icpFit } from './engines/icp';
import { CNAE_AGRO, temIcp } from './engines/icp';
import { CATEGORIAS_CONTA, MODULOS, produtoDoTipo, type ModuloId, type TipoConta } from './modulos';
import { contaConsumidores, salvarPessoa } from './consumo/pessoas';
import { setorPorCnae } from './contatos/classificar';

export async function getWeights(orgId: string) {
  const [w] = await db.select().from(schema.scoreWeights).where(eq(schema.scoreWeights.orgId, orgId));
  return (w?.weights as Record<Dim, number>) ?? DEFAULT_WEIGHTS;
}

/** Índices por município: { ibge: { dim: value } } */
export async function indexMap(ibges?: number[]) {
  const rows = ibges?.length
    ? await db.select().from(schema.municipalIndex).where(inArray(schema.municipalIndex.ibge, ibges))
    : await db.select().from(schema.municipalIndex);
  const m = new Map<number, Partial<Record<Dim, number>> & { _sample?: boolean }>();
  for (const r of rows) {
    const o = m.get(r.ibge) ?? {};
    o[r.dimension as Dim] = r.value;
    if (r.isSample) o._sample = true;
    m.set(r.ibge, o);
  }
  return m;
}

export type AccountInput = {
  type: TipoConta; setor?: string; uf?: string; name: string; cnpj?: string; ibge?: number; culture?: string; areaHa?: number;
  carStatus?: string; ruralPortfolioMi?: number; tipoEstabelecimento?: string; source: string; isSample?: boolean;
  contact?: { name: string; role?: string; email?: string; phone?: string; whatsappOptIn?: boolean; smsOptIn?: boolean; profissao?: string; especialidades?: string[]; conselho?: string; registro?: string };
  note?: string;
};

/** Cria conta + oportunidade em "pesquisa", tenta enriquecer pelo CNPJ e dispara webhooks. */
export async function createAccount(orgId: string, a: AccountInput, userId?: string) {
  if (a.type === 'consumidor') return criarConsumidor(orgId, a, userId);
  const cnpj = a.cnpj?.replace(/\D/g, '') || null;
  let enrichment: unknown = null, name = a.name, ibge = a.ibge ?? null, cnae: string | null = null, uf = a.uf ?? null;
  if (cnpj) {
    try {
      const info = await fetchCnpj(cnpj);
      enrichment = { receita: info };
      name = a.name || info.nome_fantasia || info.razao_social;
      ibge = ibge ?? info.codigo_municipio_ibge ?? null;
      uf = uf ?? info.uf ?? null;
      cnae = String(info.cnae_fiscal).padStart(7, '0');
      if (ibge) await ensureMunicipality(ibge, info.municipio, info.uf);
    } catch (e) {
      enrichment = { erro: (e as Error).message };
    }
  }
  const [acc] = await db.insert(schema.accounts).values({
    orgId, type: a.type, name, cnpj, cnae, ibge, setor: a.setor ?? setorPorCnae(cnae) ?? CATEGORIAS_CONTA[a.type].setor, uf,
    culture: a.culture ?? (a.type === 'produtor' && cnae && CNAE_AGRO.some((c) => cnae!.startsWith(c)) ? 'Soja/milho' : null),
    areaHa: a.areaHa, carStatus: a.carStatus ?? 'desconhecido', ruralPortfolioMi: a.ruralPortfolioMi, tipoEstabelecimento: a.tipoEstabelecimento, enrichment, source: a.source, isSample: a.isSample ?? false,
  }).onConflictDoUpdate({ target: [schema.accounts.orgId, schema.accounts.cnpj], targetWhere: isNull(schema.accounts.cnes), set: { updatedAt: new Date() } }).returning();
  if (a.contact) await db.insert(schema.contacts).values({ orgId, accountId: acc.id, ...a.contact, whatsappOptIn: a.contact.whatsappOptIn ?? false, smsOptIn: a.contact.smsOptIn ?? false, ...(a.contact.smsOptIn ? { smsOptInAt: new Date(), smsOptInSource: a.source } : {}), source: a.source });
  const [opp] = await db.insert(schema.opportunities).values({
    orgId, accountId: acc.id, ownerId: userId, product: produtoDoTipo(a.type),
    nextStepAt: new Date(Date.now() + 864e5), nextStep: 'Primeiro contato (D0)',
  }).returning();
  if (a.note) await db.insert(schema.activities).values({ orgId, accountId: acc.id, opportunityId: opp.id, userId, kind: 'nota', body: a.note });
  baseMudou(orgId);
  await emit(orgId, 'account.created', { account: acc, opportunityId: opp.id });
  return acc;
}

/** Consumidor não vira empresa nem oportunidade: entra na conta única dos consumidores, sem repetir celular ou e-mail. */
async function criarConsumidor(orgId: string, a: AccountInput, userId?: string) {
  const c = a.contact;
  await salvarPessoa(orgId, { nome: c?.name || a.name, telefone: c?.phone, email: c?.email, uf: a.uf, whatsapp: c?.whatsappOptIn, rcs: c?.smsOptIn, origem: a.source });
  const [conta] = await db.select().from(schema.accounts).where(eq(schema.accounts.id, await contaConsumidores(orgId)));
  if (a.note) await db.insert(schema.activities).values({ orgId, accountId: conta.id, userId, kind: 'nota', body: `${c?.name || a.name}: ${a.note}` });
  return conta;
}

async function ensureMunicipality(ibge: number, name: string, uf: string) {
  await db.insert(schema.municipalities).values({ ibge, name, uf }).onConflictDoNothing();
}

export async function moveStage(orgId: string, oppId: string, stage: (typeof schema.stageEnum.enumValues)[number], userId?: string) {
  const [before] = await db.select().from(schema.opportunities).where(and(eq(schema.opportunities.id, oppId), eq(schema.opportunities.orgId, orgId)));
  if (!before || before.stage === stage) return before;
  const [after] = await db.update(schema.opportunities).set({ stage, updatedAt: new Date() }).where(eq(schema.opportunities.id, oppId)).returning();
  await db.insert(schema.activities).values({ orgId, accountId: after.accountId, opportunityId: oppId, userId, kind: 'sistema', body: `Etapa: ${before.stage} → ${stage}` });
  await emit(orgId, 'opportunity.stage_changed', { opportunityId: oppId, from: before.stage, to: stage, value: after.value });
  return after;
}

/** Lista contas com score e ICP fit calculados. Score e fit só existem para produtor e instituição. */
export async function accountsWithScores(orgId: string, f: { tipos?: readonly TipoConta[]; comOportunidade?: boolean; limite?: number } = {}) {
  const rows = await db.select({ a: schema.accounts, m: schema.municipalities, o: schema.opportunities })
    .from(schema.accounts)
    .leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .leftJoin(schema.opportunities, eq(schema.opportunities.accountId, schema.accounts.id))
    .where(and(eq(schema.accounts.orgId, orgId), f.tipos && inArray(schema.accounts.type, [...f.tipos]), f.comOportunidade ? isNotNull(schema.opportunities.id) : undefined))
    .orderBy(desc(schema.accounts.createdAt)).limit(f.limite ?? 5000);
  const w = await getWeights(orgId);
  const idx = await indexMap([...new Set(rows.map((r) => r.a.ibge).filter((x): x is number => !!x))]);
  return rows.map(({ a, m, o }) => {
    const reg = a.ibge ? regionalScore(idx.get(a.ibge) ?? {}, w) : null;
    const icp = temIcp(a) ? a : null;
    return { account: a, muni: m, opp: o, regional: reg, score: icp ? producerScore(reg, a.own, a.carStatus) : null, fit: icp ? icpFit({ ...icp, uf: m?.uf ?? a.uf }, reg) : null };
  });
}

/** Números da visão geral, só com as contas e os sinais do módulo. */
export async function overview(orgId: string, modulo: ModuloId, days = 30) {
  const tipos = [...MODULOS[modulo].tipos];
  const since = new Date(Date.now() - days * 864e5);
  const [sig] = await db.select({ n: sql<number>`count(*)::int`, c: sql<number>`coalesce(sum(${schema.signals.comments}),0)::int` })
    .from(schema.signals).where(and(eq(schema.signals.orgId, orgId), eq(schema.signals.modulo, modulo), gte(schema.signals.publishedAt, since)));
  const sent = await db.select({ s: schema.signals.sentiment, n: sql<number>`count(*)::int` }).from(schema.signals)
    .where(and(eq(schema.signals.orgId, orgId), eq(schema.signals.modulo, modulo), gte(schema.signals.publishedAt, since))).groupBy(schema.signals.sentiment);
  const funnel = await db.select({ s: schema.opportunities.stage, n: sql<number>`count(*)::int`, v: sql<number>`coalesce(sum(${schema.opportunities.value}),0)::float` })
    .from(schema.opportunities).innerJoin(schema.accounts, eq(schema.accounts.id, schema.opportunities.accountId)).where(and(eq(schema.opportunities.orgId, orgId), inArray(schema.accounts.type, tipos))).groupBy(schema.opportunities.stage);
  const daily = await db.select({ d: sql<string>`to_char(date_trunc('day', ${schema.signals.publishedAt} at time zone 'America/Sao_Paulo'),'YYYY-MM-DD')`, n: sql<number>`count(*)::int`, c: sql<number>`coalesce(sum(${schema.signals.comments}),0)::int` })
    .from(schema.signals).where(and(eq(schema.signals.orgId, orgId), eq(schema.signals.modulo, modulo), gte(schema.signals.publishedAt, since))).groupBy(sql`1`).orderBy(sql`1`);
  const top = await db.select().from(schema.signals).where(and(eq(schema.signals.orgId, orgId), eq(schema.signals.modulo, modulo), gte(schema.signals.publishedAt, since))).orderBy(desc(schema.signals.comments)).limit(5);
  const porTipo = (await resumo(orgId)).filter((r) => tipos.includes(r.tipo)).map((r) => ({ t: r.tipo, n: r.empresas, c: r.contatos }));
  const runs = await db.select().from(schema.connections).where(eq(schema.connections.orgId, orgId));
  return { signals: sig, sentiment: sent, funnel, daily, top, porTipo, connections: runs };
}
