import { and, desc, eq, gte } from 'drizzle-orm';
import { db, schema } from '@/db';
import { withKey } from '../_util';

export const GET = (req: Request) => withKey((org) => {
  const days = Math.min(365, Number(new URL(req.url).searchParams.get('dias') ?? 30));
  return db.select({ id: schema.signals.id, connector: schema.signals.connector, url: schema.signals.url, title: schema.signals.title, body: schema.signals.body, topic: schema.signals.topic, publishedAt: schema.signals.publishedAt, comments: schema.signals.comments, sentiment: schema.signals.sentiment })
    .from(schema.signals).where(and(eq(schema.signals.orgId, org), gte(schema.signals.publishedAt, new Date(Date.now() - days * 864e5)))).orderBy(desc(schema.signals.publishedAt)).limit(500);
});
