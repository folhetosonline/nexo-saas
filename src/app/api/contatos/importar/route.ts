import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { importarLote, Lote } from '@/lib/contatos/importar';

export const maxDuration = 60;

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'Sua sessão expirou. Entre de novo.' }, { status: 401 });
  if (s.role === 'cliente') return NextResponse.json({ error: 'Seu perfil não pode importar contatos.' }, { status: 403 });
  const p = Lote.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: `Dados fora do formato: ${p.error.issues[0].path.join('.')} (${p.error.issues[0].message})` }, { status: 400 });
  try { return NextResponse.json(await importarLote(s.org, p.data)); }
  catch (e) { console.error('importar contatos', e); return NextResponse.json({ error: 'O banco recusou este lote. Tente de novo: o que já entrou não duplica.' }, { status: 500 }); }
}
