import { and, desc, eq, gte } from 'drizzle-orm';
import { db, schema } from '@/db';
import { lerSinal } from '@/lib/engines/listening';
import { ofertasDe } from '@/lib/ofertas';
import { withKey } from '../_util';

export const GET = (req: Request) => withKey(async (org) => {
  const days = Math.min(365, Number(new URL(req.url).searchParams.get('dias') ?? 30));
  const [ofertas, linhas] = await Promise.all([ofertasDe(org), db.select({ id: schema.signals.id, connector: schema.signals.connector, externalId: schema.signals.externalId, author: schema.signals.author, modulo: schema.signals.modulo, url: schema.signals.url, title: schema.signals.title, body: schema.signals.body, topic: schema.signals.topic, publishedAt: schema.signals.publishedAt, comments: schema.signals.comments, likes: schema.signals.likes, sentiment: schema.signals.sentiment })
    .from(schema.signals).where(and(eq(schema.signals.orgId, org), gte(schema.signals.publishedAt, new Date(Date.now() - days * 864e5)))).orderBy(desc(schema.signals.publishedAt)).limit(500)]);
  return linhas.map((g) => {
    const l = lerSinal(g, ofertas.filter((o) => o.modulo === g.modulo));
    return { ...g, dor: l.dor, intencao: l.intencao, oferta: l.oferta?.nome ?? null, prioridade: l.prioridade };
  });
});
