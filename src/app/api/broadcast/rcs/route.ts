import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { validar, type Passo } from '@/lib/broadcast/canais';
import { RCS_REAL, errosEnvioReal } from '@/lib/broadcast/envio';
import { contatoTeste, disparar, elegiveis, type Alvo } from '@/lib/broadcast/disparo';
import { carregarTwilio, e164, listarRemetentes, mascarar } from '@/lib/broadcast/twilio';

export const maxDuration = 60;
const PODE = ['admin', 'sdr'];

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const [cfg, rems, lista, ultimos] = await Promise.all([
    carregarTwilio(s.org).catch(() => null), listarRemetentes(s.org), elegiveis(s.org),
    db.select().from(schema.broadcastMessages).where(eq(schema.broadcastMessages.orgId, s.org)).orderBy(desc(schema.broadcastMessages.createdAt)).limit(20),
  ]);
  return NextResponse.json({
    configurado: !!cfg, appUrl: !!process.env.APP_URL, podeEnviar: PODE.includes(s.role),
    remetentes: rems.filter((r) => r.ativo).map((r) => ({ id: r.id, nome: r.nome, principal: r.principal, rcs: (r.numeros ?? []).some((n) => n.startsWith('rcs:')), testes: (r.testNumbers ?? []).map(mascarar) })),
    testes: cfg?.testNumbers.map(mascarar) ?? [],
    elegiveis: lista.map((x) => ({ id: x.contato.id, nome: x.contato.nome, empresa: x.contato.empresa, para: mascarar(x.to) })),
    ultimos: ultimos.map((m) => ({ id: m.id, para: mascarar(m.to), teste: m.teste, status: m.status, canal: m.canal, erro: m.error, quando: m.createdAt })),
  });
}

/** Envia o passo de RCS: modo "teste" vai para os números de teste do remetente; modo "contatos" só para contatos elegíveis. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (!PODE.includes(s.role)) return NextResponse.json({ error: 'Só administradores e SDRs fazem disparo real.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { passo?: Passo; modo?: 'teste' | 'contatos'; contatoIds?: string[]; confirmar?: boolean; vendedor?: string; senderId?: string; numeroTeste?: string } | null;
  if (!b?.passo || (b.modo !== 'teste' && b.modo !== 'contatos')) return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });
  const passo: Passo = { id: String(b.passo.id ?? 'p'), dia: 0, canal: b.passo.canal, condicao: 'todos', titulo: String(b.passo.titulo ?? ''), texto: String(b.passo.texto ?? ''), botoes: String(b.passo.botoes ?? ''), formato: b.passo.formato, midia: b.passo.midia };
  const erros = [...errosEnvioReal(passo), ...validar(passo, []).erros];
  if (erros.length) return NextResponse.json({ error: erros.join(' ') }, { status: 400 });

  const cfg = await carregarTwilio(s.org, b.senderId || null);
  if (!cfg) return NextResponse.json({ error: 'Nenhum remetente ativo. Cadastre um em Integrações › Remetentes.' }, { status: 409 });
  const vendedor = String(b.vendedor ?? s.name?.split(' ')[0] ?? 'consultor NEXO').slice(0, 60);

  let alvos: Alvo[];
  if (b.modo === 'teste') {
    // número digitado na hora pelo próprio usuário vale como o consentimento dele para o teste
    const digitado = b.numeroTeste ? e164(b.numeroTeste) : null;
    if (b.numeroTeste && !digitado) return NextResponse.json({ error: 'Número de teste inválido. Use DDD e número, por exemplo (65) 99999-0000.' }, { status: 400 });
    const nums = digitado ? [digitado] : cfg.testNumbers.slice(0, 5);
    if (!nums.length) return NextResponse.json({ error: 'Digite o número para o teste.' }, { status: 400 });
    alvos = nums.map(contatoTeste);
  } else {
    if (b.confirmar !== true) return NextResponse.json({ error: 'Confirme o disparo.' }, { status: 400 });
    alvos = await elegiveis(s.org, [...new Set((b.contatoIds ?? []).map(String))].slice(0, RCS_REAL.lote));
    if (!alvos.length) return NextResponse.json({ error: 'Nenhum dos contatos tem celular válido com opt-in de SMS/RCS.' }, { status: 400 });
  }
  try { return NextResponse.json(await disparar({ s, cfg, alvos, teste: b.modo === 'teste', msg: { tipo: 'card', passo }, vendedor })); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
}
