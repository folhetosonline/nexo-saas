/**
 * Municípios-foco do ICP com coordenadas (para clima e satélite) e, com --demo, uma carteira de exemplo
 * marcada isSample para a primeira organização. Índices de exemplo são substituídos pelos reais
 * na primeira execução de /api/cron/dados-publicos.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { eq } from 'drizzle-orm';
import * as schemaNs from '../src/db/schema.ts';
import * as demoNs from '../src/lib/demo-data.ts';
const { DEMO_MUNIS, DEMO_INSTITUTIONS, DEMO_SIGNALS, demoProducers } = ((demoNs as unknown as { default?: typeof demoNs }).default ?? demoNs) as typeof demoNs;
const schema = ((schemaNs as unknown as { default?: typeof schemaNs }).default ?? schemaNs) as typeof schemaNs;

const client = postgres(process.env.DATABASE_URL!, { max: 1 });
const db = drizzle(client, { schema, casing: 'snake_case' });
const demo = process.argv.includes('--demo');

const MUNIS = DEMO_MUNIS;

for (const [ibge, name, uf, lat, lon, idx] of MUNIS) {
  await db.insert(schema.municipalities).values({ ibge, name, uf, lat, lon }).onConflictDoUpdate({ target: schema.municipalities.ibge, set: { lat, lon } });
  if (demo) for (const [dimension, value] of Object.entries(idx)) {
    await db.insert(schema.municipalIndex).values({ ibge, dimension, value, source: 'exemplo', isSample: true, refDate: 'exemplo' }).onConflictDoNothing();
  }
}
console.log(`${MUNIS.length} municípios`);

if (demo) {
  const [org] = await db.select().from(schema.organizations).limit(1);
  if (!org) { console.log('Crie o workspace pelo /login antes de rodar --demo'); process.exit(0); }

  for (const { name, ibge, culture, areaHa, carStatus, stage, own, note, value, geo } of demoProducers()) {
    const [a] = await db.insert(schema.accounts).values({ orgId: org.id, type: 'produtor', setor: 'Produção rural', name, ibge, culture, areaHa, carStatus, own, enrichment: geo ? { geo } : null, source: 'Exemplo de demonstração', isSample: true }).returning();
    const [o] = await db.insert(schema.opportunities).values({ orgId: org.id, accountId: a.id, product: 'consorcio', stage: stage as 'pesquisa', value, nextStep: 'Primeiro contato (D0)', nextStepAt: new Date(Date.now() + Math.round(Math.random() * 6 - 2) * 864e5) }).returning();
    await db.insert(schema.activities).values({ orgId: org.id, accountId: a.id, opportunityId: o.id, kind: 'nota', body: note });
  }
  const I = DEMO_INSTITUTIONS;
  for (const [name, ibge, ruralPortfolioMi, stage, value] of I) {
    const [a] = await db.insert(schema.accounts).values({ orgId: org.id, type: 'instituicao', setor: 'Finanças e seguros', name, ibge, ruralPortfolioMi, source: 'Exemplo de demonstração', isSample: true }).returning();
    await db.insert(schema.opportunities).values({ orgId: org.id, accountId: a.id, product: 'agro-sense', stage: stage as 'pesquisa', value, nextStep: 'Estudo regional (D0)', nextStepAt: new Date(Date.now() + 2 * 864e5) });
  }
  const now = Date.now();
  const S = DEMO_SIGNALS;
  for (const [i, [connector, body, topic, comments, sentiment]] of S.entries()) {
    await db.insert(schema.signals).values({ orgId: org.id, connector, externalId: `exemplo-${i}`, author: 'Exemplo de demonstração', body, topic, comments, sentiment: sentiment as 'revisar', publishedAt: new Date(now - (i * 3 + 1) * 864e5) }).onConflictDoNothing();
  }
  console.log('carteira de exemplo criada para', org.name);
}
await client.end();
