import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { decrypt } from '@/lib/crypto';
import { SID, limparSid, limparToken, porqueSid, listarServicos, testarRemetente, verificarConta } from '@/lib/broadcast/twilio';
import { admin, erro } from '../_util';

/** Passo a passo do cadastro: confere a conta, lista os Messaging Services e lê o pool do serviço escolhido. Nada é salvo aqui. */
export async function POST(req: Request) {
  const s = await admin();
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({})) as { accountSid?: string; authToken?: string; messagingServiceSid?: string; senderId?: string };
  let accountSid = limparSid(b.accountSid), authToken = limparToken(b.authToken);
  if (b.senderId && !authToken) {
    const [r] = await db.select().from(schema.senders).where(and(eq(schema.senders.id, b.senderId), eq(schema.senders.orgId, s.org))).limit(1);
    if (r) { authToken = decrypt(r.authToken); accountSid = accountSid || r.accountSid; }
  }
  if (!SID.conta.test(accountSid)) return erro(`${porqueSid(accountSid, 'Account SID', 'AC')} Copie do quadro “Account Info” na página inicial do Console da Twilio.`);
  if (authToken.length < 20) return erro('Cole o Auth Token completo (clique em “Show” no quadro “Account Info”).');
  const c = { accountSid, authToken };
  try {
    if (!b.messagingServiceSid) return NextResponse.json({ conta: await verificarConta(c), servicos: await listarServicos(c) });
    if (!SID.servico.test(limparSid(b.messagingServiceSid))) return erro(porqueSid(limparSid(b.messagingServiceSid), 'Messaging Service SID', 'MG')!);
    return NextResponse.json(await testarRemetente({ ...c, messagingServiceSid: b.messagingServiceSid }));
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return erro(/authenticate|20003|401/i.test(m) ? 'A Twilio não aceitou o Account SID com esse Auth Token. Confira se copiou os dois da mesma conta.' : `A Twilio respondeu: ${m}`);
  }
}
