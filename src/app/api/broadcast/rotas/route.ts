import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { ORDEM_ROTAS, type RotaId } from '@/lib/broadcast/rotas';
import { trocarNumeroWa } from '@/lib/broadcast/whatsapp';
import { alternarRota, estadoRotas } from '@/lib/broadcast/rotas-estado';

/** Chaves liga/desliga e situação de cada rota de envio (Twilio, Vonage, WhatsApp). */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  return NextResponse.json({ rotas: await estadoRotas(s.org), podeAlternar: s.role === 'admin' });
}

/** Liga ou desliga uma rota, ou troca o número do WhatsApp (teste ou NEXO), sem sair do Broadcast (a mesma chave de Integrações). */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (s.role !== 'admin') return NextResponse.json({ error: 'Só administradores ligam ou desligam rotas.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { rota?: string; ligar?: unknown; numeroWa?: unknown } | null;
  if (b?.numeroWa === 'teste' || b?.numeroWa === 'nexo') {
    const erro = await trocarNumeroWa(s.org, b.numeroWa);
    return erro ? NextResponse.json({ error: erro }, { status: 409 }) : NextResponse.json({ rotas: await estadoRotas(s.org), podeAlternar: true });
  }
  if (!b || !ORDEM_ROTAS.includes(b.rota as RotaId) || typeof b.ligar !== 'boolean') return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });
  await alternarRota(s.org, b.rota as RotaId, b.ligar);
  return NextResponse.json({ rotas: await estadoRotas(s.org), podeAlternar: true });
}
