import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { lerVonage } from '../_req';

/** Status da Vonage (submitted, delivered, read, rejected, undeliverable). Com failover, o channel diz se chegou por RCS ou SMS. */
export async function POST(req: Request) {
  const r = await lerVonage(req);
  if (!r) return new NextResponse('chave inválida', { status: 403 });
  const p = r.p as { message_uuid?: string; status?: string; channel?: string; client_ref?: string; error?: { title?: string; detail?: string } };
  if (!p.status) return new NextResponse(null, { status: 204 });
  const set = { status: p.status, updatedAt: new Date(), ...(p.channel ? { canal: p.channel === 'rcs' ? 'rcs' : 'sms' } : {}), ...(p.error ? { error: `Vonage: ${[p.error.title, p.error.detail].filter(Boolean).join(' · ')}`.slice(0, 500) } : {}) };
  // a mensagem de reserva (SMS) tem outro message_uuid; o client_ref é o id da nossa linha
  const UUID = /^[0-9a-f-]{36}$/i;
  if (p.client_ref && UUID.test(p.client_ref)) await db.update(schema.broadcastMessages).set(set).where(and(eq(schema.broadcastMessages.orgId, r.org), eq(schema.broadcastMessages.id, p.client_ref)));
  else if (p.message_uuid) await db.update(schema.broadcastMessages).set(set).where(and(eq(schema.broadcastMessages.orgId, r.org), eq(schema.broadcastMessages.providerSid, p.message_uuid)));
  return new NextResponse(null, { status: 204 });
}
