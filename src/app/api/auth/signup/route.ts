import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { COOKIE, signSession } from '@/lib/session';
import { aceitou, registrarAceite } from '@/lib/termos-aceite';
import { DEFAULT_WEIGHTS } from '@/lib/engines/score';

/** Cria a primeira organização e o administrador. Depois disso, novos usuários entram por convite do admin. */
export async function POST(req: Request) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users);
  if (n > 0 && process.env.ALLOW_SIGNUP !== 'true') return NextResponse.redirect(new URL('/login?erro=fechado', req.url), 303);
  const f = await req.formData();
  const org = String(f.get('org') ?? '').trim(), name = String(f.get('name') ?? '').trim();
  const email = String(f.get('email') ?? '').trim().toLowerCase(), password = String(f.get('password') ?? '');
  if (!aceitou(f)) return NextResponse.redirect(new URL('/login?cadastro=1&erro=termos', req.url), 303);
  if (!org || !name || !email.includes('@') || password.length < 10) return NextResponse.redirect(new URL('/login?cadastro=1&erro=dados', req.url), 303);
  const slug = org.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Math.random().toString(36).slice(2, 6);
  const [o] = await db.insert(schema.organizations).values({ name: org, slug }).returning();
  const [u] = await db.insert(schema.users).values({ orgId: o.id, email, name, role: 'admin', passwordHash: await bcrypt.hash(password, 12) }).returning();
  await registrarAceite(u.id, req);
  await db.insert(schema.scoreWeights).values({ orgId: o.id, weights: DEFAULT_WEIGHTS });
  await db.insert(schema.topics).values(['Moderfrota', 'hipoteca rural', 'consórcio agro', 'recuperação judicial produtor', 'crédito rural', 'CPR'].map((term) => ({ orgId: o.id, term, modulo: 'agro' })));
  await db.insert(schema.topics).values(['varejo brasileiro', 'atacarejo', 'indústria de alimentos', 'recuperação judicial varejo'].map((term) => ({ orgId: o.id, term, modulo: 'retail' })));
  await db.insert(schema.topics).values(['saúde suplementar', 'gestão hospitalar', 'clínicas médicas', 'indústria farmacêutica'].map((term) => ({ orgId: o.id, term, modulo: 'hcp' })));
  const res = NextResponse.redirect(new URL('/hub', req.url), 303);
  res.cookies.set(COOKIE, await signSession({ uid: u.id, org: o.id, role: 'admin', name }), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 12 * 3600 });
  return res;
}
