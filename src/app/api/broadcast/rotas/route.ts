import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { estadoRotas } from '@/lib/broadcast/rotas-estado';

/** Chaves liga/desliga e situação de cada rota de envio (Twilio, Vonage, WhatsApp). */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  return NextResponse.json({ rotas: await estadoRotas(s.org) });
}
