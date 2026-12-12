import 'server-only';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { fetchCnpj } from './connectors/brasilapi';
import { emit } from './webhooks/outbound';
import { DEFAULT_WEIGHTS, producerScore, regionalScore, type Dim } from './engines/score';
import { icpFit } from './engines/icp';
import { CNAE_AGRO } from './engines/icp';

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
  type: 'produtor' | 'instituicao'; name: string; cnpj?: string; ibge?: number; culture?: string; areaHa?: number;
  carStatus?: string; ruralPortfolioMi?: number; source: string; isSample?: boolean;
  contact?: { name: string; role?: string; email?: string; phone?: string; whatsappOptIn?: boolean; smsOptIn?: boolean };
  note?: string;
};

/** Cria conta + oportunidade em "pesquisa", tenta enriquecer pelo CNPJ e dispara webhooks. */
export async function createAccount(orgId: string, a: AccountInput, userId?: string) {
  const cnpj = a.cnpj?.replace(/\D/g, '') || null;
  let enrichment: unknown = null, name = a.name, ibge = a.ibge ?? null, cnae: string | null = null;
  if (cnpj) {
    try {
      const info = await fetchCnpj(cnpj);
      enrichment = { receita: info };
      name = a.name || info.nome_fantasia || info.razao_social;
      ibge = ibge ?? info.codigo_municipio_ibge ?? null;
      cnae = String(info.cnae_fiscal).padStart(7, '0');
      if (ibge) await ensureMunicipality(ibge, info.municipio, info.uf);
    } catch (e) {
      enrichment = { erro: (e as Error).message };
    }
  }
  const [acc] = await db.insert(schema.accounts).values({
    orgId, type: a.type, name, cnpj, cnae, ibge, culture: a.culture ?? (cnae && CNAE_AGRO.some((c) => cnae!.startsWith(c)) ? 'Soja/milho' : null),
    areaHa: a.areaHa, carStatus: a.carStatus ?? 'desconhecido', ruralPortfolioMi: a.ruralPortfolioMi, enrichment, source: a.source, isSample: a.isSample ?? false,
  }).onConflictDoUpdate({ target: [schema.accounts.orgId, schema.accounts.cnpj], set: { updatedAt: new Date() } }).returning();
  if (a.contact) await db.insert(schema.contacts).values({ orgId, accountId: acc.id, ...a.contact, whatsappOptIn: a.contact.whatsappOptIn ?? false, smsOptIn: a.contact.smsOptIn ?? false, ...(a.contact.smsOptIn ? { smsOptInAt: new Date(), smsOptInSource: a.source } : {}), source: a.source });
  const [opp] = await db.insert(schema.opportunities).values({
    orgId, accountId: acc.id, ownerId: userId, product: a.type === 'produtor' ? 'consorcio' : 'agro-sense',
    nextStepAt: new Date(Date.now() + 864e5), nextStep: 'Primeiro contato (D0)',
  }).returning();
  if (a.note) await db.insert(schema.activities).values({ orgId, accountId: acc.id, opportunityId: opp.id, userId, kind: 'nota', body: a.note });
  await emit(orgId, 'account.created', { account: acc, opportunityId: opp.id });
  return acc;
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

/** Lista contas com score e ICP fit calculados. */
export async function accountsWithScores(orgId: string) {
  const rows = await db.select({ a: schema.accounts, m: schema.municipalities, o: schema.opportunities })
    .from(schema.accounts)
    .leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .leftJoin(schema.opportunities, eq(schema.opportunities.accountId, schema.accounts.id))
    .where(eq(schema.accounts.orgId, orgId)).orderBy(desc(schema.accounts.createdAt));
  const w = await getWeights(orgId);
  const idx = await indexMap([...new Set(rows.map((r) => r.a.ibge).filter((x): x is number => !!x))]);
  return rows.map(({ a, m, o }) => {
    const reg = a.ibge ? regionalScore(idx.get(a.ibge) ?? {}, w) : null;
    const score = producerScore(reg, a.own, a.carStatus);
    return { account: a, muni: m, opp: o, regional: reg, score, fit: icpFit({ ...a, uf: m?.uf }, reg) };
  });
}

export async function overview(orgId: string, days = 30) {
  const since = new Date(Date.now() - days * 864e5);
  const [sig] = await db.select({ n: sql<number>`count(*)::int`, c: sql<number>`coalesce(sum(${schema.signals.comments}),0)::int` })
    .from(schema.signals).where(and(eq(schema.signals.orgId, orgId), gte(schema.signals.publishedAt, since)));
  const sent = await db.select({ s: schema.signals.sentiment, n: sql<number>`count(*)::int` }).from(schema.signals)
    .where(and(eq(schema.signals.orgId, orgId), gte(schema.signals.publishedAt, since))).groupBy(schema.signals.sentiment);
  const funnel = await db.select({ s: schema.opportunities.stage, n: sql<number>`count(*)::int`, v: sql<number>`coalesce(sum(${schema.opportunities.value}),0)::float` })
    .from(schema.opportunities).where(eq(schema.opportunities.orgId, orgId)).groupBy(schema.opportunities.stage);
  const daily = await db.select({ d: sql<string>`to_char(date_trunc('day', ${schema.signals.publishedAt} at time zone 'America/Sao_Paulo'),'YYYY-MM-DD')`, n: sql<number>`count(*)::int`, c: sql<number>`coalesce(sum(${schema.signals.comments}),0)::int` })
    .from(schema.signals).where(and(eq(schema.signals.orgId, orgId), gte(schema.signals.publishedAt, since))).groupBy(sql`1`).orderBy(sql`1`);
  const top = await db.select().from(schema.signals).where(and(eq(schema.signals.orgId, orgId), gte(schema.signals.publishedAt, since))).orderBy(desc(schema.signals.comments)).limit(5);
  const [acc] = await db.select({ n: sql<number>`count(*)::int`, i: sql<number>`count(*) filter (where ${schema.accounts.type}='instituicao')::int` }).from(schema.accounts).where(eq(schema.accounts.orgId, orgId));
  const runs = await db.select().from(schema.connections).where(eq(schema.connections.orgId, orgId));
  return { signals: sig, sentiment: sent, funnel, daily, top, accounts: acc, connections: runs };
}
