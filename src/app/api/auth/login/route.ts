import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { COOKIE, signSession } from '@/lib/session';

export async function POST(req: Request) {
  const f = await req.formData();
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  const password = String(f.get('password') ?? '');
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  const ok = u && (await bcrypt.compare(password, u.passwordHash));
  if (!ok) return NextResponse.redirect(new URL('/login?erro=1', req.url), 303);
  const res = NextResponse.redirect(new URL('/visao', req.url), 303);
  res.cookies.set(COOKIE, await signSession({ uid: u.id, org: u.orgId, role: u.role, name: u.name }), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 12 * 3600,
  });
  return res;
}
