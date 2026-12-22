import { NextResponse } from 'next/server';
import { COOKIE } from '@/lib/session';
import { COOKIE_MODULO } from '@/lib/modulos';

export async function POST(req: Request) {
  const res = NextResponse.redirect(new URL('/login', req.url), 303);
  res.cookies.delete(COOKIE);
  res.cookies.delete(COOKIE_MODULO);
  return res;
}
