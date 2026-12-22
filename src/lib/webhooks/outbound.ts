import { and, eq, lte, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { hmacSign } from '../crypto';

export const EVENTS = [
  'account.created', 'account.enriched', 'opportunity.created', 'opportunity.stage_changed',
  'signal.created', 'signal.converted', 'score.updated', 'simulation.created', 'lead.replied', 'lead.hot',
] as const;
export type EventName = (typeof EVENTS)[number];

/** Enfileira o evento para todos os endpoints ativos que o assinam. A entrega acontece em deliverPending(). */
export async function emit(orgId: string, event: EventName, data: unknown) {
  const eps = await db.select().from(schema.webhookEndpoints).where(and(eq(schema.webhookEndpoints.orgId, orgId), eq(schema.webhookEndpoints.active, true)));
  const targets = eps.filter((e) => e.events.includes(event) || e.events.includes('*'));
  if (!targets.length) return 0;
  const payload = { id: crypto.randomUUID(), event, createdAt: new Date().toISOString(), data };
  await db.insert(schema.webhookDeliveries).values(targets.map((e) => ({ endpointId: e.id, event, payload })));
  return targets.length;
}

const BACKOFF_MIN = [1, 5, 30, 120, 720, 1440]; // até 6 tentativas em ~1,6 dia

export async function deliverPending(limit = 50) {
  const due = await db.select({ d: schema.webhookDeliveries, e: schema.webhookEndpoints })
    .from(schema.webhookDeliveries)
    .innerJoin(schema.webhookEndpoints, eq(schema.webhookDeliveries.endpointId, schema.webhookEndpoints.id))
    .where(and(eq(schema.webhookDeliveries.status, 'pendente'), lte(schema.webhookDeliveries.nextAttemptAt, sql`now()`)))
    .limit(limit);
  let ok = 0, fail = 0;
  for (const { d, e } of due) {
    const body = JSON.stringify(d.payload);
    const ts = Math.floor(Date.now() / 1000).toString();
    let status: number | null = null, err: string | null = null;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
      const res = await fetch(e.url, {
        method: 'POST', body, signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-nexo-event': d.event, 'x-nexo-delivery': d.id, 'x-nexo-timestamp': ts, 'x-nexo-signature': `sha256=${hmacSign(e.secret, body, ts)}` },
      });
      clearTimeout(t);
      status = res.status;
      if (!res.ok) err = `HTTP ${res.status}`;
    } catch (x) { err = (x as Error).message; }
    const attempts = d.attempts + 1;
    if (!err) { ok++; await db.update(schema.webhookDeliveries).set({ status: 'entregue', attempts, lastStatusCode: status, lastError: null }).where(eq(schema.webhookDeliveries.id, d.id)); continue; }
    fail++;
    const giveUp = attempts >= BACKOFF_MIN.length;
    await db.update(schema.webhookDeliveries).set({
      status: giveUp ? 'falhou' : 'pendente', attempts, lastStatusCode: status, lastError: err,
      nextAttemptAt: new Date(Date.now() + BACKOFF_MIN[Math.min(attempts, BACKOFF_MIN.length - 1)] * 60000),
    }).where(eq(schema.webhookDeliveries.id, d.id));
  }
  return { processed: due.length, ok, fail };
}
