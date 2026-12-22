import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { COOKIE_CLIENTE, ehCliente } from '@/lib/clientes';

/** Escolhe o cliente ativo (seletor do topo) e volta para a mesma tela. */
export async function POST(req: Request) {
  if (!(await getSession())) return NextResponse.redirect(new URL('/login', req.url), 303);
  const c = (await req.formData()).get('cliente'), destino = new URL('/visao', req.url), de = req.headers.get('referer');
  // Só o caminho da tela de origem: o endereço continua sempre o do próprio NEXO.
  if (de && URL.canParse(de)) { const u = new URL(de); destino.pathname = u.pathname; destino.search = u.search; }
  const res = NextResponse.redirect(destino, 303);
  if (ehCliente(c)) res.cookies.set(COOKIE_CLIENTE, c, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 365 * 86400 });
  return res;
}
