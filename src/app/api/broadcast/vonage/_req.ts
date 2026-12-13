import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { jwtVerify } from 'jose';
import { db, schema } from '@/db';
import { safeEqual } from '@/lib/crypto';
import { CONECTOR_VONAGE, lerSegredo } from '@/lib/broadcast/vonage';
import { chaveGlobal, chaveRetorno } from '@/lib/broadcast/retorno';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Webhooks da Vonage. Com o Signature Secret salvo, confere o JWT assinado (HS256) que a Vonage manda no
 * Authorization e o payload_hash (SHA-256 do corpo). Sem ele, vale a chave secreta da URL (k=...).
 * Docs: developer.vonage.com/en/getting-started/concepts/webhooks#validating-signed-webhooks
 */
export async function lerVonage(req: Request): Promise<{ org: string; p: Record<string, unknown> } | null> {
  const u = new URL(req.url), param = u.searchParams.get('org') ?? '';
  let c: typeof schema.connections.$inferSelect | undefined, global = false;
  if (param) {
    if (!UUID.test(param)) return null;
    [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, param), eq(schema.connections.connector, CONECTOR_VONAGE))).limit(1);
  } else {
    // URL curta: vale quando só uma empresa tem a Vonage
    const todas = await db.select().from(schema.connections).where(eq(schema.connections.connector, CONECTOR_VONAGE)).limit(2);
    if (todas.length === 1) { c = todas[0]; global = true; }
  }
  if (!c) return null;
  const org = c.orgId;
  const corpo = await req.text();
  const seg = lerSegredo(c.secret), chave = typeof c.config?.cbKey === 'string' ? c.config.cbKey : '';
  let ok = false;
  const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (seg.signatureSecret && bearer) {
    try {
      const { payload } = await jwtVerify(bearer, new TextEncoder().encode(seg.signatureSecret), { algorithms: ['HS256'] });
      const hash = createHash('sha256').update(corpo, 'utf8').digest('hex');
      ok = !payload.payload_hash || safeEqual(String(payload.payload_hash), hash);
    } catch { ok = false; }
  }
  const k = u.searchParams.get('k') ?? '';
  if (!ok && k) ok = global ? safeEqual(chaveGlobal('vonage'), k) : safeEqual(chaveRetorno(org, 'vonage'), k) || (!!chave && safeEqual(chave, k));
  if (!ok) return null;
  try { return { org, p: JSON.parse(corpo || '{}') as Record<string, unknown> }; } catch { return null; }
}
