import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Oferta } from './engines/listening';

/** Ofertas do Social Listening. Ficam no `config` de uma linha de `connections`, uma por organização.
 * A linha nasce com enabled = false para não contar como fonte conectada na Visão geral. */
const CONECTOR = 'listening-ofertas';
export const MAX_OFERTAS = 30;

export async function ofertasDe(orgId: string): Promise<Oferta[]> {
  const [c] = await db.select({ config: schema.connections.config }).from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR)));
  return (c?.config.ofertas as Oferta[] | undefined) ?? [];
}

/** Lê e grava com a linha travada: duas pessoas salvando ao mesmo tempo não apagam a oferta uma da outra. */
export async function mudarOfertas(orgId: string, muda: (atuais: Oferta[]) => Oferta[]) {
  await db.transaction(async (tx) => {
    const onde = and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR));
    await tx.insert(schema.connections).values({ orgId, connector: CONECTOR, enabled: false, monthlyQuota: 0 }).onConflictDoNothing();
    const [c] = await tx.select({ config: schema.connections.config }).from(schema.connections).where(onde).for('update');
    await tx.update(schema.connections).set({ config: { ofertas: muda((c.config.ofertas as Oferta[] | undefined) ?? []).slice(0, MAX_OFERTAS) } }).where(onde);
  });
}
