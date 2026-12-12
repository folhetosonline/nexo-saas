import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { carregarTwilio, testarRemetente } from '@/lib/broadcast/twilio';
import { contatoTeste, disparar } from '@/lib/broadcast/disparo';
import { admin, erro, publico } from '../../_util';

export const maxDuration = 60;

/** Confere de novo conta, serviço e pool. Com {enviar: true}, manda uma mensagem curta para os números de teste. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await admin();
  if (s instanceof NextResponse) return s;
  const { id } = await params, b = await req.json().catch(() => ({})) as { enviar?: boolean };
  const cfg = await carregarTwilio(s.org, id);
  if (!cfg) return erro('remetente não encontrado ou pausado', 404);
  let status: string, lastError: string | null = null, numeros: string[] | undefined;
  try {
    const t = await testarRemetente(cfg);
    numeros = [...t.pool.sms, ...t.pool.rcs];
    status = `Conta “${t.conta.nome}” · serviço “${t.servico}”${t.avisos.length ? ` · ${t.avisos.join('; ')}` : ' · tudo certo'}`;
  } catch (e) { status = 'falhou'; lastError = e instanceof Error ? e.message : String(e); }
  const [r] = await db.update(schema.senders).set({ status, lastError, verificadoEm: new Date(), ...(numeros ? { numeros } : {}) }).where(and(eq(schema.senders.id, id), eq(schema.senders.orgId, s.org))).returning();
  let envio = null;
  if (b.enviar && !lastError) {
    if (!cfg.testNumbers.length) return erro('Cadastre um número de teste neste remetente.');
    envio = await disparar({ s, cfg, alvos: cfg.testNumbers.map(contatoTeste), teste: true, vendedor: s.name?.split(' ')[0] ?? 'NEXO',
      msg: { tipo: 'texto', texto: `Teste do remetente “${cfg.nome}” da NEXO: se chegou, o envio está funcionando.` } }).catch((e) => ({ enviados: 0, resultado: [{ para: '', status: 'erro', erro: String(e instanceof Error ? e.message : e) }] }));
  }
  return NextResponse.json({ remetente: publico(r, (process.env.APP_URL ?? '').replace(/\/$/, '')), envio });
}
