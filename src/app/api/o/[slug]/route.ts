import { NextResponse } from 'next/server';
import { and, eq, gte } from 'drizzle-orm';
import { db, schema } from '@/db';

/** Página pública da oferta: registra abertura e pedido de simulação. O ?r= liga ao contato que recebeu a mensagem. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = await req.json().catch(() => ({})) as { r?: string; tipo?: string };
  const tipo = b.tipo === 'interesse' ? 'interesse' : 'abriu';
  const [camp] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.slug, slug)).limit(1);
  if (!camp) return NextResponse.json({ ok: false }, { status: 404 });
  let contactId: string | null = null;
  if (b.r && /^[\w-]{4,16}$/.test(b.r)) {
    const [m] = await db.select({ contactId: schema.broadcastMessages.contactId }).from(schema.broadcastMessages).where(and(eq(schema.broadcastMessages.ref, b.r), eq(schema.broadcastMessages.campaignId, camp.id))).limit(1);
    contactId = m?.contactId ?? null;
  }
  // uma abertura por contato por hora, para a prévia do link e recarregamentos não inflarem o número
  if (tipo === 'abriu' && contactId) {
    const [ja] = await db.select({ id: schema.campaignEvents.id }).from(schema.campaignEvents).where(and(eq(schema.campaignEvents.campaignId, camp.id), eq(schema.campaignEvents.contactId, contactId), eq(schema.campaignEvents.tipo, 'abriu'), gte(schema.campaignEvents.createdAt, new Date(Date.now() - 36e5)))).limit(1);
    if (ja) return NextResponse.json({ ok: true });
  }
  await db.insert(schema.campaignEvents).values({ campaignId: camp.id, contactId, tipo });
  if (contactId) {
    const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, contactId)).limit(1);
    if (c) await db.insert(schema.activities).values({ orgId: camp.orgId, accountId: c.accountId, kind: 'sistema', body: tipo === 'interesse' ? `${c.name} pediu simulação pelo link da campanha “${camp.nome}”` : `${c.name} abriu o link da campanha “${camp.nome}”` });
  }
  return NextResponse.json({ ok: true, destino: tipo === 'interesse' ? camp.destino : null });
}
