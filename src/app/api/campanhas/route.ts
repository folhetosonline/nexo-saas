import { NextResponse } from 'next/server';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { token } from '@/lib/crypto';
import { normalizarCampanha, type CampanhaIn } from '@/lib/broadcast/campanha';

const app = () => (process.env.APP_URL ?? '').replace(/\/$/, '');

/** Campanhas com números: enviados, entregues por RCS ou SMS, aberturas do link e pedidos de simulação. */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const cs = await db.select().from(schema.campaigns).where(eq(schema.campaigns.orgId, s.org)).orderBy(desc(schema.campaigns.createdAt)).limit(30);
  const ids = cs.map((c) => c.id);
  const [msgs, evs] = ids.length ? await Promise.all([
    db.select({ id: schema.broadcastMessages.campaignId, status: schema.broadcastMessages.status, canal: schema.broadcastMessages.canal, teste: schema.broadcastMessages.teste, n: sql<number>`count(*)::int` })
      .from(schema.broadcastMessages).where(inArray(schema.broadcastMessages.campaignId, ids)).groupBy(schema.broadcastMessages.campaignId, schema.broadcastMessages.status, schema.broadcastMessages.canal, schema.broadcastMessages.teste),
    db.select({ id: schema.campaignEvents.campaignId, tipo: schema.campaignEvents.tipo, n: sql<number>`count(*)::int` }).from(schema.campaignEvents).where(inArray(schema.campaignEvents.campaignId, ids)).groupBy(schema.campaignEvents.campaignId, schema.campaignEvents.tipo),
  ]) : [[], []];
  return NextResponse.json({ campanhas: cs.map((c) => {
    const m = msgs.filter((x) => x.id === c.id && !x.teste), e = evs.filter((x) => x.id === c.id), soma = (f: (x: typeof m[number]) => boolean) => m.filter(f).reduce((t, x) => t + x.n, 0);
    return { ...c, url: `${app()}/o/${c.slug}`, stats: { enviados: soma((x) => x.status !== 'erro'), entregues: soma((x) => x.status === 'delivered' || x.status === 'read'), lidas: soma((x) => x.status === 'read'), rcs: soma((x) => x.canal === 'rcs'), sms: soma((x) => x.canal === 'sms'), falhas: soma((x) => ['erro', 'failed', 'undelivered'].includes(x.status)), aberturas: e.find((x) => x.tipo === 'abriu')?.n ?? 0, interesses: e.find((x) => x.tipo === 'interesse')?.n ?? 0 } };
  }) });
}

/** Salva a campanha (nova ou edição) e devolve o link público da oferta. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (s.role !== 'admin' && s.role !== 'sdr') return NextResponse.json({ error: 'Só administradores e SDRs criam campanhas.' }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Partial<CampanhaIn> & { id?: string };
  const { c, erros } = normalizarCampanha(b);
  if (erros.length) return NextResponse.json({ error: erros.join(' ') }, { status: 400 });
  const dados = { nome: c.nome, formato: c.formato, titulo: c.titulo, texto: c.texto, midiaUrl: c.midia || null, botoes: c.botoes, cta: c.cta, destino: c.destino || null };
  const [r] = b.id
    ? await db.update(schema.campaigns).set({ ...dados, updatedAt: new Date() }).where(and(eq(schema.campaigns.id, b.id), eq(schema.campaigns.orgId, s.org))).returning()
    : await db.insert(schema.campaigns).values({ ...dados, orgId: s.org, slug: token(5).toLowerCase().replace(/[^a-z0-9]/g, 'x'), createdBy: s.uid }).returning();
  if (!r) return NextResponse.json({ error: 'campanha não encontrada' }, { status: 404 });
  return NextResponse.json({ id: r.id, slug: r.slug, url: `${app()}/o/${r.slug}` });
}
