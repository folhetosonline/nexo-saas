import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { lerTwilio } from '../_twilio-req';

/** Status de entrega que a Twilio manda (queued, sent, delivered, read, undelivered, failed). O From diz se saiu por RCS ou SMS. */
export async function POST(req: Request) {
  const r = await lerTwilio(req);
  if (!r) return new NextResponse('assinatura inválida', { status: 403 });
  const { MessageSid, MessageStatus, From, ErrorCode } = r.p;
  if (!MessageSid) return new NextResponse(null, { status: 204 });
  await db.update(schema.broadcastMessages).set({
    status: MessageStatus ?? 'desconhecido', updatedAt: new Date(),
    ...(From ? { canal: From.startsWith('rcs:') ? 'rcs' : 'sms' } : {}),
    ...(ErrorCode ? { errorCode: ErrorCode, error: `Twilio ${ErrorCode}` } : {}),
  }).where(and(eq(schema.broadcastMessages.orgId, r.org), eq(schema.broadcastMessages.providerSid, MessageSid)));
  return new NextResponse(null, { status: 204 });
}
