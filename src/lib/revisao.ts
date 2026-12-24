import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { PESOS_PADRAO, type Pesos } from './engines/listening';

/** Revisão mensal do radar por módulo: pesos do score, histórico e teste de ganchos. Fica no `config` de uma linha de `connections`, como as ofertas. */
const CONECTOR = 'radar-revisao';
export type Gancho = { id: string; texto: string; usos: number; respostas: number };
export type Revisao = { pesos: Pesos; historico: { em: string; quem: string; pesos: Pesos; nota: string }[]; ganchos: Gancho[] };
const vazia = (): Revisao => ({ pesos: { ...PESOS_PADRAO }, historico: [], ganchos: [] });

export async function revisaoDe(orgId: string, modulo: string): Promise<Revisao> {
  const [c] = await db.select({ config: schema.connections.config }).from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR)));
  return { ...vazia(), ...(c?.config[modulo] as Partial<Revisao> | undefined) };
}
export async function mudarRevisao(orgId: string, modulo: string, muda: (r: Revisao) => Revisao) {
  await db.transaction(async (tx) => {
    const onde = and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR));
    await tx.insert(schema.connections).values({ orgId, connector: CONECTOR, enabled: false, monthlyQuota: 0 }).onConflictDoNothing();
    const [c] = await tx.select({ config: schema.connections.config }).from(schema.connections).where(onde).for('update');
    const r = muda({ ...vazia(), ...(c.config[modulo] as Partial<Revisao> | undefined) });
    await tx.update(schema.connections).set({ config: { ...c.config, [modulo]: { ...r, historico: r.historico.slice(0, 24), ganchos: r.ganchos.slice(0, 20) } } }).where(onde);
  });
}
