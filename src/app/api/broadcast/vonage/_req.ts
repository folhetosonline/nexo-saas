import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { safeEqual } from '@/lib/crypto';
import { CONECTOR_VONAGE } from '@/lib/broadcast/vonage';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Webhooks da Vonage: confere a chave secreta da URL (gerada ao salvar a conexão) e devolve o corpo JSON. */
export async function lerVonage(req: Request): Promise<{ org: string; p: Record<string, unknown> } | null> {
  const u = new URL(req.url), org = u.searchParams.get('org') ?? '', k = u.searchParams.get('k') ?? '';
  if (!UUID.test(org) || !k) return null;
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, org), eq(schema.connections.connector, CONECTOR_VONAGE))).limit(1);
  const chave = typeof c?.config?.cbKey === 'string' ? c.config.cbKey : '';
  if (!chave || !safeEqual(chave, k)) return null;
  const p = await req.json().catch(() => null) as Record<string, unknown> | null;
  return p ? { org, p } : null;
}
