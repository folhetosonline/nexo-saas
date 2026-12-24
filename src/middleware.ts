import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, verifySession } from '@/lib/session';
import { COOKIE_MODULO, ehModulo, moduloDaRota } from '@/lib/modulos';

export async function middleware(req: NextRequest) {
  const s = await verifySession(req.cookies.get(COOKIE)?.value);
  if (!s) return NextResponse.redirect(new URL('/login', req.url));
  const path = req.nextUrl.pathname;
  if (path === '/hub') return NextResponse.next();

  const atual = req.cookies.get(COOKIE_MODULO)?.value, dono = moduloDaRota(path);
  if (!dono && !ehModulo(atual)) return NextResponse.redirect(new URL('/hub', req.url));
  // Tela exclusiva de outro módulo: o módulo ativo acompanha a tela (só na navegação de verdade, não no prefetch).
  if (dono && dono !== atual) {
    req.cookies.set(COOKIE_MODULO, dono);
    const res = NextResponse.next({ request: { headers: new Headers(req.headers) } });
    if (!req.headers.has('next-router-prefetch')) res.cookies.set(COOKIE_MODULO, dono, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 365 * 86400 });
    return res;
  }
  return NextResponse.next();
}

export const config = {
  // Link curto do vídeo no SMS (/v/...), encarte público (/e/...), fotos e vídeos enviados (/m/...) e mídias públicas (jpg/mp4) ficam fora do login: a Twilio precisa baixá-las para o card RCS.
  matcher: ['/((?!login|api|_next|favicon.ico|icon.svg|apple-icon.png|broadcast/[\\w-]+\\.(?:jpg|mp4)$|v/[\\w-]+$|e/[\\w-]+$|m/[\\w-]+\\.(?:mp4|jpg|png)$).+)'],
};
