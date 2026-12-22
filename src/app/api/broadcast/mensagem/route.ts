import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { escreverPasso } from '@/lib/broadcast/agente';
import { CANAIS, type CanalId, type Passo } from '@/lib/broadcast/canais';
import { MAX_DIRETRIZES } from '@/lib/broadcast/teste';

export const maxDuration = 60;

/** Escreve o texto do passo seguindo as diretrizes digitadas. Só devolve o texto para a tela: nada é enviado nem gravado. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (s.role !== 'admin' && s.role !== 'sdr') return NextResponse.json({ error: 'Seu perfil só visualiza.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { passo?: Partial<Passo>; diretrizes?: string } | null;
  const canal = b?.passo?.canal as CanalId, diretrizes = String(b?.diretrizes ?? '').trim().slice(0, MAX_DIRETRIZES);
  if (!b?.passo || !Object.hasOwn(CANAIS, canal ?? '')) return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });
  if (!diretrizes) return NextResponse.json({ error: 'Escreva as diretrizes primeiro.' }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'A chave da IA não está configurada neste ambiente. Escreva o texto do passo à mão.' }, { status: 409 });
  const curto = (v?: string) => String(v ?? '').slice(0, 3000);
  try { return NextResponse.json(await escreverPasso(canal, diretrizes, { titulo: curto(b.passo.titulo), assunto: curto(b.passo.assunto), texto: curto(b.passo.texto), botoes: curto(b.passo.botoes) })); }
  catch (e) { return NextResponse.json({ error: `Não consegui escrever a mensagem: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
}
