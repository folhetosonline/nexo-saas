import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { PALAVRAS_SAIR } from '@/lib/broadcast/envio';
import { e164 } from '@/lib/broadcast/twilio';
import { lerTwilio } from '../_twilio-req';

const twiml = (msg?: string) => new NextResponse(`<?xml version="1.0" encoding="UTF-8"?><Response>${msg ? `<Message>${msg}</Message>` : ''}</Response>`, { headers: { 'content-type': 'text/xml' } });

/** Respostas que chegam por RCS ou SMS. SAIR/PARAR/STOP tira o opt-in na hora; o resto vira atividade na conta. */
export async function POST(req: Request) {
  const r = await lerTwilio(req);
  if (!r) return new NextResponse('assinatura inválida', { status: 403 });
  const de = e164((r.p.From ?? '').replace(/^rcs:/, '')), texto = (r.p.Body ?? r.p.ButtonText ?? '').slice(0, 1000);
  if (!de) return twiml();
  const cts = (await db.select().from(schema.contacts).where(eq(schema.contacts.orgId, r.org))).filter((c) => e164(c.phone) === de);
  const sair = PALAVRAS_SAIR.test(texto);
  for (const c of cts) {
    if (sair) await db.update(schema.contacts).set({ smsOptIn: false, smsOptInSource: `opt-out por resposta "${texto.slice(0, 40)}" em ${new Date().toISOString()}` }).where(and(eq(schema.contacts.id, c.id), eq(schema.contacts.orgId, r.org)));
    await db.insert(schema.activities).values({ orgId: r.org, accountId: c.accountId, kind: 'sistema', body: sair ? `${c.name} pediu para sair do RCS/SMS ("${texto}")` : `Resposta RCS/SMS de ${c.name}: ${texto}` });
  }
  return twiml(sair ? 'Pronto, voce nao recebe mais mensagens da NEXO por aqui.' : undefined);
}
