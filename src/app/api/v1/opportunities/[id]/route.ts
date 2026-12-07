import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { moveStage } from '@/lib/services';
import { withKey } from '../../_util';

const Body = z.object({ stage: z.enum(schema.stageEnum.enumValues).optional(), value: z.number().nonnegative().optional() });

export const PATCH = (req: Request, { params }: { params: Promise<{ id: string }> }) => withKey(async (org) => {
  const { id } = await params;
  const b = Body.parse(await req.json());
  if (b.value != null) await db.update(schema.opportunities).set({ value: b.value, updatedAt: new Date() }).where(and(eq(schema.opportunities.id, id), eq(schema.opportunities.orgId, org)));
  return b.stage ? moveStage(org, id, b.stage) : (await db.select().from(schema.opportunities).where(and(eq(schema.opportunities.id, id), eq(schema.opportunities.orgId, org))))[0];
});
