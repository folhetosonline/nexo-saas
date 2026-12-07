import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { withKey } from '../_util';

export const GET = () => withKey((org) => db.select().from(schema.opportunities).where(eq(schema.opportunities.orgId, org)));
