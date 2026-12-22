/**
 * Exemplos fictícios do módulo Retail e Indústria (src/lib/demo-retail.ts) para a(s) organização(ões) "meridian".
 * Roda uma vez por versão (marcador em demo_seed_marker) e só cria: conta que já existe com o mesmo nome é mantida como está.
 */
import { and, eq, ilike } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schemaNs from '../src/db/schema.ts';
import * as retailNs from '../src/lib/demo-retail.ts';
const mod = <T,>(ns: T) => ((ns as unknown as { default?: T }).default ?? ns) as T;
const schema = mod(schemaNs), { CARTEIRA_RETAIL, emailExemplo } = mod(retailNs);

const VERSAO = 'meridian-retail-v1', source = 'Dado de exemplo (demonstração)';
if (!process.env.DATABASE_URL) { console.log('seed-retail: sem DATABASE_URL, pulando'); process.exit(0); }
const client = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const db = drizzle(client, { schema, casing: 'snake_case' });
await client`create table if not exists demo_seed_marker (org_id uuid not null, versao text not null, criado_em timestamptz not null default now(), primary key (org_id, versao))`;

for (const org of await db.select().from(schema.organizations).where(ilike(schema.organizations.name, '%meridian%'))) {
  if ((await client`select 1 from demo_seed_marker where org_id = ${org.id} and versao = ${VERSAO}`).length) { console.log(`seed-retail: ${org.name} já tem ${VERSAO}`); continue; }
  let criadas = 0;
  await db.transaction(async (tx) => {
    for (const c of CARTEIRA_RETAIL) {
      const name = `${c.nome} (exemplo)`;
      if ((await tx.select({ id: schema.accounts.id }).from(schema.accounts).where(and(eq(schema.accounts.orgId, org.id), eq(schema.accounts.name, name)))).length) continue;
      const [a] = await tx.insert(schema.accounts).values({ orgId: org.id, type: c.tipo, name, setor: c.setor, uf: c.uf, source, isSample: true }).returning();
      await tx.insert(schema.contacts).values(c.contatos.map(([nome, role]) => ({ orgId: org.id, accountId: a.id, name: `${nome} (exemplo)`, role, email: emailExemplo(nome), source })));
      const fim = c.etapa === 'ganha' || c.etapa === 'perdida';
      const [o] = await tx.insert(schema.opportunities).values({ orgId: org.id, accountId: a.id, product: 'retail', stage: c.etapa, value: c.valor, nextStep: fim ? null : 'Reunião de diagnóstico', nextStepAt: fim ? null : new Date(Date.now() + 3 * 864e5) }).returning();
      await tx.insert(schema.activities).values({ orgId: org.id, accountId: a.id, opportunityId: o.id, kind: 'nota', body: c.nota });
      criadas++;
    }
    await tx.execute(`insert into demo_seed_marker (org_id, versao) values ('${org.id}', '${VERSAO}') on conflict do nothing`);
  });
  console.log(`seed-retail: ${org.name} recebeu ${criadas} contas de exemplo (${VERSAO})`);
}
await client.end();
