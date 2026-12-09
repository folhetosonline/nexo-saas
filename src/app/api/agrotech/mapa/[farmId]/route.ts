import { and, eq, like } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { FARMS } from '@/features/geo/lib/data';
import { dossieDaConta } from '@/lib/agrotech/service';

export const maxDuration = 60;

/** Dossiê Agrotech de uma fazenda do mapa, pela conta do CRM ligada a ela. Usado na apresentação. */
export async function GET(_req: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const { farmId } = await params;
  const farm = FARMS.find((f) => f.id === farmId);
  if (!farm) return NextResponse.json({ error: 'fazenda não encontrada' }, { status: 404 });
  const [acc] = await db.select({ id: schema.accounts.id }).from(schema.accounts).where(and(eq(schema.accounts.orgId, s.org), like(schema.accounts.name, `${farm.nexoAccount}%`))).limit(1);
  if (!acc) return NextResponse.json({ error: 'conta do CRM não encontrada' }, { status: 404 });
  try {
    const { dossier } = await dossieDaConta(s.org, acc.id);
    return NextResponse.json({ dossier, accountId: acc.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
