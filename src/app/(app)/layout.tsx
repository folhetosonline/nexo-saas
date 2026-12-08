import '../globals.css';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { Nav } from './nav';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const [o] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, s.org));
  return (
    <div className="shell">
      <Nav name={s.name} org={o?.name ?? ''} />
      <main>{children}</main>
    </div>
  );
}
