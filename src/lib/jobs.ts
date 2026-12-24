import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { LISTENING, missingEnv } from './connectors';
import { decrypt } from './crypto';
import { classify } from './engines/sentiment';
import { emit } from './webhooks/outbound';
import { fetchPamSoja } from './connectors/ibge';
import { indicesBcb } from './connectors/bcb';
import { indiceComex } from './connectors/comexstat';
import { indiceClima } from './connectors/clima';
import { indiceJuridico } from './connectors/datajud';
import { indiceSatelite } from './connectors/sentinel';
import type { IndexValue, Muni } from './connectors/types';

async function startRun(orgId: string | null, connector: string) {
  const [r] = await db.insert(schema.syncRuns).values({ orgId, connector }).returning();
  return r.id;
}
async function endRun(id: string, status: 'ok' | 'erro', itemsIn: number, message?: string) {
  await db.update(schema.syncRuns).set({ status, itemsIn, message, finishedAt: new Date() }).where(eq(schema.syncRuns.id, id));
}

/** Coleta um conector de listening para uma organização, classifica e grava sinais novos. Com `modulo`, lê só os temas dele (mais rápido) e não adianta o relógio dos outros. */
export async function runListening(orgId: string, connector: string, modulo?: string) {
  const c = LISTENING[connector];
  if (!c) throw new Error(`Conector desconhecido: ${connector}`);
  const [conn] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, connector)));
  if (conn && !conn.enabled) return { skipped: 'desativado' };
  if (!conn?.secret && missingEnv(c.meta).length) return { skipped: `não conectado (${missingEnv(c.meta).join(', ')})` };
  if (conn && conn.usedThisMonth >= conn.monthlyQuota) return { skipped: 'cota mensal atingida' };
  const ativos = (await db.select().from(schema.topics).where(and(eq(schema.topics.orgId, orgId), eq(schema.topics.active, true), modulo ? eq(schema.topics.modulo, modulo) : undefined)));
  const moduloDo = new Map(ativos.map((t) => [t.term, t.modulo])), topics = ativos.map((t) => t.term);
  if (!topics.length) return { skipped: 'sem tópicos' };
  const runId = await startRun(orgId, connector);
  try {
    // tema novo desde a última coleta: busca os últimos 30 dias dele também
    const temaNovo = ativos.some((t) => conn?.lastRunAt && t.createdAt > conn.lastRunAt);
    const since = conn?.lastRunAt && !temaNovo ? new Date(conn.lastRunAt.getTime() - 3600e3) : new Date(Date.now() - 30 * 864e5);
    const items = await c.run({ topics, since, config: conn?.config ?? {}, secret: conn?.secret ? decrypt(conn.secret) : null });
    let created = 0;
    for (const it of items) {
      const cls = classify(`${it.title ?? ''} ${it.body}`);
      const [row] = await db.insert(schema.signals).values({
        orgId, connector, externalId: it.externalId, url: it.url, author: it.author, title: it.title, body: it.body, topic: it.topic, modulo: moduloDo.get(it.topic ?? '') ?? 'agro',
        publishedAt: it.publishedAt, comments: it.comments ?? 0, sentiment: cls.sentiment, sentimentScore: cls.score, raw: it.raw as object,
      }).onConflictDoUpdate({ target: [schema.signals.orgId, schema.signals.connector, schema.signals.externalId], set: { comments: it.comments ?? 0 } })
        .returning({ id: schema.signals.id, createdAt: schema.signals.createdAt });
      if (row && Date.now() - row.createdAt.getTime() < 60000) { created++; await emit(orgId, 'signal.created', { id: row.id, connector, topic: it.topic, url: it.url }); }
    }
    await db.insert(schema.connections).values({ orgId, connector, lastRunAt: modulo ? null : new Date(), usedThisMonth: 1, lastError: null })
      .onConflictDoUpdate({ target: [schema.connections.orgId, schema.connections.connector], set: { ...(modulo ? {} : { lastRunAt: new Date() }), lastError: null, usedThisMonth: sql`${schema.connections.usedThisMonth} + 1` } });
    await endRun(runId, 'ok', created, `${items.length} itens lidos, ${created} novos`);
    return { read: items.length, created };
  } catch (e) {
    const msg = (e as Error).message;
    await db.insert(schema.connections).values({ orgId, connector, lastError: msg })
      .onConflictDoUpdate({ target: [schema.connections.orgId, schema.connections.connector], set: { lastError: msg } });
    await endRun(runId, 'erro', 0, msg);
    return { error: msg };
  }
}

/** Atualiza os índices Agro-Sense de um município a partir de todas as fontes públicas disponíveis. */
export async function refreshMunicipality(m: Muni) {
  const runId = await startRun(null, `indices:${m.ibge}`);
  const values: IndexValue[] = [];
  const errors: string[] = [];
  const attempt = async <T>(label: string, f: () => Promise<T>) => { try { return await f(); } catch (e) { errors.push(`${label}: ${(e as Error).message}`); return null; } };
  const pam = await attempt('IBGE PAM', () => fetchPamSoja(m.ibge));
  const valorProd = pam ? Number(Object.entries(pam.valores).find(([k]) => k.toLowerCase().includes('valor'))?.[1] ?? 0) : null;
  for (const v of (await attempt('BCB', () => indicesBcb(m, valorProd))) ?? []) values.push(v);
  for (const f of [['ComexStat', indiceComex], ['Clima', indiceClima], ['DataJud', indiceJuridico], ['Sentinel', indiceSatelite]] as const) {
    const v = await attempt(f[0], () => f[1](m));
    if (v) values.push(v);
  }
  for (const v of values) {
    await db.insert(schema.municipalIndex).values({ ibge: m.ibge, ...v, raw: v.raw as object, isSample: false })
      .onConflictDoUpdate({ target: [schema.municipalIndex.ibge, schema.municipalIndex.dimension], set: { value: v.value, raw: v.raw as object, source: v.source, refDate: v.refDate, isSample: false, updatedAt: new Date() } });
  }
  await endRun(runId, errors.length && !values.length ? 'erro' : 'ok', values.length, errors.join(' | ') || undefined);
  return { updated: values.map((v) => v.dimension), errors };
}

/** Municípios onde alguma organização tem conta: são os que vale atualizar. */
export async function refreshActiveMunicipalities(limit = 25) {
  const ms = await db.selectDistinct({ m: schema.municipalities }).from(schema.municipalities)
    .innerJoin(schema.accounts, eq(schema.accounts.ibge, schema.municipalities.ibge)).limit(limit);
  const out = [];
  for (const { m } of ms) out.push({ ibge: m.ibge, ...(await refreshMunicipality(m)) });
  const orgs = await db.select({ id: schema.organizations.id }).from(schema.organizations);
  for (const o of orgs) await emit(o.id, 'score.updated', { municipios: out.map((x) => x.ibge) });
  return out;
}

export async function runAllListening() {
  const orgs = await db.select({ id: schema.organizations.id }).from(schema.organizations);
  const out: Record<string, unknown> = {};
  for (const o of orgs) for (const c of Object.keys(LISTENING)) out[`${o.id}:${c}`] = await runListening(o.id, c);
  return out;
}
