import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, verifySession } from '@/lib/session';

export async function middleware(req: NextRequest) {
  const s = await verifySession(req.cookies.get(COOKIE)?.value);
  if (!s) return NextResponse.redirect(new URL('/login', req.url));
  return NextResponse.next();
}

export const config = {
  // Fora do login: mídias públicas (a Twilio baixa para o card RCS) e a página da oferta /o/{slug}.
  matcher: ['/((?!login|api|_next|favicon.ico|icon.svg|apple-icon.png|broadcast/[\\w-]+\\.(?:jpg|mp4)$|o/).+)'],
};
