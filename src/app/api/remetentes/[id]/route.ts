import { NextResponse } from 'next/server';
import { and, eq, ne } from 'drizzle-orm';
import { db, schema } from '@/db';
import { encrypt } from '@/lib/crypto';
import { admin, erro, numeros, publico } from '../_util';

type P = { params: Promise<{ id: string }> };
const base = () => (process.env.APP_URL ?? '').replace(/\/$/, '');

export async function PATCH(req: Request, { params }: P) {
  const s = await admin();
  if (s instanceof NextResponse) return s;
  const { id } = await params, b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const set: Partial<typeof schema.senders.$inferInsert> = {};
  if (typeof b.nome === 'string' && b.nome.trim()) set.nome = b.nome.trim().slice(0, 60);
  if (b.testNumbers !== undefined) set.testNumbers = numeros(b.testNumbers);
  if (typeof b.ativo === 'boolean') set.ativo = b.ativo;
  if (typeof b.authToken === 'string' && b.authToken.trim().length >= 20) set.authToken = encrypt(b.authToken.trim());
  if (b.principal === true) set.principal = true;
  const [r] = await db.update(schema.senders).set(set).where(and(eq(schema.senders.id, id), eq(schema.senders.orgId, s.org))).returning();
  if (!r) return erro('remetente não encontrado', 404);
  if (b.principal === true) await db.update(schema.senders).set({ principal: false }).where(and(eq(schema.senders.orgId, s.org), ne(schema.senders.id, id)));
  return NextResponse.json({ remetente: publico(r, base()) });
}

export async function DELETE(_: Request, { params }: P) {
  const s = await admin();
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const [r] = await db.delete(schema.senders).where(and(eq(schema.senders.id, id), eq(schema.senders.orgId, s.org))).returning();
  if (r?.principal) {
    const [outro] = await db.select().from(schema.senders).where(eq(schema.senders.orgId, s.org)).limit(1);
    if (outro) await db.update(schema.senders).set({ principal: true }).where(eq(schema.senders.id, outro.id));
  }
  return NextResponse.json({ ok: !!r });
}
