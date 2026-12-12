import { NextResponse } from 'next/server';
import { and, eq, ne } from 'drizzle-orm';
import { db, schema } from '@/db';
import { encrypt } from '@/lib/crypto';
import { SID, e164, listarRemetentes, testarRemetente } from '@/lib/broadcast/twilio';
import { admin, erro, numeros, publico } from './_util';

const base = () => (process.env.APP_URL ?? '').replace(/\/$/, '');

export async function GET() {
  const s = await admin();
  if (s instanceof NextResponse) return s;
  return NextResponse.json({ remetentes: (await listarRemetentes(s.org)).map((r) => publico(r, base())) });
}

/** Cadastra um remetente depois de conferir conta, serviço e pool na Twilio. */
export async function POST(req: Request) {
  const s = await admin();
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const accountSid = String(b.accountSid ?? '').trim(), authToken = String(b.authToken ?? '').trim(), mg = String(b.messagingServiceSid ?? '').trim();
  if (!SID.conta.test(accountSid) || !SID.servico.test(mg) || authToken.length < 20) return erro('Preencha Account SID (AC...), Auth Token e Messaging Service (MG...).');
  let t;
  try { t = await testarRemetente({ accountSid, authToken, messagingServiceSid: mg }); } catch (e) { return erro(`A Twilio recusou: ${e instanceof Error ? e.message : e}`); }
  const existentes = await listarRemetentes(s.org);
  const principal = b.principal === true || !existentes.some((r) => r.principal && r.ativo);
  const [r] = await db.insert(schema.senders).values({
    orgId: s.org, nome: String(b.nome ?? '').trim().slice(0, 60) || t.servico, accountSid, authToken: encrypt(authToken), messagingServiceSid: mg,
    fallbackFrom: e164(String(b.fallbackFrom ?? '')), numeros: [...t.pool.sms, ...t.pool.rcs], testNumbers: numeros(b.testNumbers), principal,
    verificadoEm: new Date(), status: `Conta “${t.conta.nome}” · serviço “${t.servico}”${t.avisos.length ? ` · ${t.avisos.join('; ')}` : ' · tudo certo'}`,
  }).returning();
  if (principal) await db.update(schema.senders).set({ principal: false }).where(and(eq(schema.senders.orgId, s.org), ne(schema.senders.id, r.id)));
  return NextResponse.json({ remetente: publico(r, base()), teste: t });
}
