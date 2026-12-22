import { appUrl } from '@/lib/app-url';
import { NextResponse } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { validar, type Passo } from '@/lib/broadcast/canais';
import { RCS_REAL, errosEnvioReal, limparPasso } from '@/lib/broadcast/envio';
import { mascarar, e164 } from '@/lib/broadcast/twilio';
import { CONECTOR_VONAGE, VonageErro, carregarVonage, enviarVonage, montarVonage, sufixoVonage } from '@/lib/broadcast/vonage';
import { alvosTeste, elegiveisCanal, type Alvo } from '@/lib/broadcast/rotas-estado';
import { ehDigitado } from '@/lib/broadcast/teste';

export const maxDuration = 60;
const PODE = ['admin', 'sdr'];
const daRota = sql`${schema.broadcastMessages.passo}->>'rota' = ${CONECTOR_VONAGE}`;

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const cfg = await carregarVonage(s.org).catch(() => null);
  const [lista, ultimos] = await Promise.all([
    elegiveisCanal(s.org, 'rcs'),
    db.select().from(schema.broadcastMessages).where(and(eq(schema.broadcastMessages.orgId, s.org), daRota)).orderBy(desc(schema.broadcastMessages.createdAt)).limit(20),
  ]);
  return NextResponse.json({
    configurado: !!cfg, appUrl: !!appUrl(), remetenteRcs: cfg ? !!cfg.agentId : null, podeEnviar: PODE.includes(s.role), testes: cfg?.testNumbers.map(mascarar) ?? [], tarifa: cfg?.tarifa ?? null,
    elegiveis: lista.map((x) => ({ id: x.contato.id, nome: x.contato.nome, empresa: x.contato.empresa, para: mascarar(x.to) })),
    ultimos: ultimos.map((m) => ({ id: m.id, para: mascarar(m.to), teste: m.teste, status: m.status, canal: m.canal, erro: m.error, quando: m.createdAt })),
  });
}

/** Envia o passo de RCS pela Vonage. Mesmas regras da Twilio: teste para número digitado, ou só contatos com opt-in, até 50 por vez. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (!PODE.includes(s.role)) return NextResponse.json({ error: 'Só administradores e SDRs fazem disparo real.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { passo?: Passo; modo?: 'teste' | 'contatos'; contatoIds?: string[]; confirmar?: boolean; vendedor?: string; numeroTeste?: string; destinatarios?: unknown } | null;
  if (!b?.passo || (b.modo !== 'teste' && b.modo !== 'contatos')) return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });
  if (b.passo.desligado) return NextResponse.json({ error: 'Este passo está desativado na régua. Ative de novo para enviar.' }, { status: 400 });
  const passo = limparPasso(b.passo);
  const erros = [...errosEnvioReal(passo), ...validar(passo, []).erros];
  if (erros.length) return NextResponse.json({ error: erros.join(' ') }, { status: 400 });
  const cfg = await carregarVonage(s.org);
  if (!cfg) return NextResponse.json({ error: 'A rota Vonage está desligada ou incompleta. Veja Integrações › RCS · Vonage.' }, { status: 409 });
  const base = appUrl();
  if (!base) return NextResponse.json({ error: 'APP_URL não configurada no servidor.' }, { status: 500 });
  const vendedor = String(b.vendedor ?? s.name?.split(' ')[0] ?? 'consultor NEXO').slice(0, 60);

  let alvos: Alvo[];
  if (b.modo === 'teste') {
    const r = await alvosTeste(s.org, 'rcs', b, cfg.testNumbers);
    if (r.erro) return NextResponse.json({ error: r.erro }, { status: 400 });
    alvos = r.alvos;
  } else {
    if (b.confirmar !== true) return NextResponse.json({ error: 'Confirme o disparo.' }, { status: 400 });
    const ids = [...new Set((b.contatoIds ?? []).map(String))].slice(0, RCS_REAL.lote);
    if (!ids.length) return NextResponse.json({ error: 'Nenhum contato escolhido.' }, { status: 400 });
    alvos = await elegiveisCanal(s.org, 'rcs', ids);
    if (!alvos.length) return NextResponse.json({ error: 'Nenhum dos contatos tem celular válido com opt-in de SMS/RCS.' }, { status: 400 });
  }

  const webhookUrl = `${base}/api/broadcast/vonage/status?org=${s.org}${sufixoVonage(cfg)}`;
  const resultado: { para: string; status: string; erro?: string }[] = [];
  for (const a of alvos) {
    const [m] = await db.insert(schema.broadcastMessages).values({ orgId: s.org, contactId: ehDigitado(a.contato.id) ? null : a.contato.id, userId: s.uid, to: a.to, teste: b.modo === 'teste', passo: { ...passo, rota: CONECTOR_VONAGE }, status: 'enviando' }).returning();
    try {
      const r = await enviarVonage(cfg, { to: a.to, msg: montarVonage(passo, a.contato, vendedor, base), webhookUrl, ref: m.id });
      await db.update(schema.broadcastMessages).set({ providerSid: r.message_uuid, status: 'submitted', updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      if (a.accountId) await db.insert(schema.activities).values({ orgId: s.org, accountId: a.accountId, userId: s.uid, kind: 'sistema', body: `Broadcast RCS (Vonage) enviado para ${a.contato.nome}: ${passo.titulo || passo.cards?.[0]?.titulo || 'carrossel'}` });
      resultado.push({ para: mascarar(a.to), status: 'submitted' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await db.update(schema.broadcastMessages).set({ status: 'erro', error: msg.slice(0, 500), errorCode: e instanceof VonageErro ? String(e.status) : null, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      resultado.push({ para: mascarar(a.to), status: 'erro', erro: msg.slice(0, 200) });
    }
  }
  await db.update(schema.connections).set({ lastRunAt: new Date() }).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, CONECTOR_VONAGE)));
  return NextResponse.json({ enviados: resultado.filter((r) => r.status !== 'erro').length, resultado });
}
