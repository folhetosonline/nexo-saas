import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { sha256 } from './crypto';
import { COOKIE, verifySession, type Session } from './session';

export async function getSession(): Promise<Session | null> {
  return verifySession((await cookies()).get(COOKIE)?.value);
}

export async function requireSession(roles?: Session['role'][]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect('/login');
  if (roles && !roles.includes(s.role)) redirect('/visao');
  return s;
}

/** Autenticação da API REST: Authorization: Bearer nexo_xxx */
export async function requireApiKey(): Promise<{ orgId: string } | null> {
  const h = (await headers()).get('authorization') ?? '';
  const m = h.match(/^Bearer\s+(nexo_[A-Za-z0-9_-]+)$/);
  if (!m) return null;
  const [k] = await db.select().from(schema.apiKeys).where(eq(schema.apiKeys.hash, sha256(m[1]))).limit(1);
  if (!k) return null;
  await db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, k.id));
  return { orgId: k.orgId };
}
