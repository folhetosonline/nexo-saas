import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { COOKIE_MODULO, MODULOS, ehModulo } from '@/lib/modulos';

/** Escolhe o módulo ativo (hub e seletor do topo) e abre a tela inicial dele. */
export async function POST(req: Request) {
  if (!(await getSession())) return NextResponse.redirect(new URL('/login', req.url), 303);
  const f = await req.formData(), m = f.get('modulo');
  if (!ehModulo(m)) return NextResponse.redirect(new URL('/hub', req.url), 303);
  const res = NextResponse.redirect(new URL(f.get('ir') === 'base' ? '/contatos' : MODULOS[m].inicio, req.url), 303);
  res.cookies.set(COOKIE_MODULO, m, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 365 * 86400 });
  return res;
}
