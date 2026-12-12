import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, verifySession } from '@/lib/session';

export async function middleware(req: NextRequest) {
  const s = await verifySession(req.cookies.get(COOKIE)?.value);
  if (!s) return NextResponse.redirect(new URL('/login', req.url));
  return NextResponse.next();
}

export const config = {
  // Mídias públicas (jpg/mp4) ficam fora do login: a Twilio precisa baixá-las para o card RCS.
  matcher: ['/((?!login|api|_next|favicon.ico|icon.svg|apple-icon.png|broadcast/[\\w-]+\\.(?:jpg|mp4)$).+)'],
};
