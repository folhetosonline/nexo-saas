/**
 * Municípios-foco do ICP com coordenadas (para clima e satélite) e, com --demo, uma carteira de exemplo
 * marcada isSample para a primeira organização. Índices de exemplo são substituídos pelos reais
 * na primeira execução de /api/cron/dados-publicos.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { eq } from 'drizzle-orm';
import * as schemaNs from '../src/db/schema.ts';
const schema = ((schemaNs as unknown as { default?: typeof schemaNs }).default ?? schemaNs) as typeof schemaNs;

const client = postgres(process.env.DATABASE_URL!, { max: 1 });
const db = drizzle(client, { schema, casing: 'snake_case' });
const demo = process.argv.includes('--demo');

const MUNIS: [number, string, string, number, number, Record<string, number>][] = [
  [5107925, 'Sorriso', 'MT', -12.545, -55.711, { comex: 88, endiv: 62, inad: 74, sat: 90, clima: 78, jur: 70 }],
  [5218805, 'Rio Verde', 'GO', -17.792, -50.919, { comex: 80, endiv: 58, inad: 66, sat: 84, clima: 72, jur: 61 }],
  [2919553, 'Luís Eduardo Magalhães', 'BA', -12.096, -45.786, { comex: 76, endiv: 50, inad: 57, sat: 79, clima: 60, jur: 52 }],
  [2101400, 'Balsas', 'MA', -7.532, -46.035, { comex: 64, endiv: 55, inad: 61, sat: 71, clima: 52, jur: 63 }],
  [4104808, 'Cascavel', 'PR', -24.956, -53.455, { comex: 70, endiv: 71, inad: 82, sat: 77, clima: 69, jur: 80 }],
  [5003702, 'Dourados', 'MS', -22.221, -54.806, { comex: 68, endiv: 60, inad: 70, sat: 73, clima: 58, jur: 72 }],
  [5107875, 'Sapezal', 'MT', -13.542, -58.814, { comex: 85, endiv: 47, inad: 51, sat: 86, clima: 75, jur: 44 }],
  [2211209, 'Uruçuí', 'PI', -7.229, -44.556, { comex: 58, endiv: 52, inad: 55, sat: 66, clima: 48, jur: 59 }],
  [5206206, 'Cristalina', 'GO', -16.768, -47.613, { comex: 66, endiv: 63, inad: 72, sat: 81, clima: 64, jur: 69 }],
  [5107040, 'Primavera do Leste', 'MT', -15.56, -54.296, { comex: 79, endiv: 44, inad: 48, sat: 80, clima: 70, jur: 41 }],
];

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
  const P: [string, number, string, number, string, string, { ndvi: number; div: number; jur: number }, string, number][] = [
    ['Agropecuária Santa Aurora (exemplo)', 5107925, 'Soja/milho', 2400, 'ativo', 'proposta', { ndvi: 88, div: 70, jur: 90 }, 'Comentou sobre corte do Moderfrota em post de cooperativa', 3000000],
    ['Fazenda Boa Vereda (exemplo)', 5218805, 'Soja/milho', 1350, 'ativo', 'qualificada', { ndvi: 81, div: 66, jur: 85 }, 'Procura silo e colheitadeira para a safra 27/28', 2000000],
    ['Grupo Chapadão Verde (exemplo)', 2919553, 'Algodão', 2900, 'ativo', 'pesquisa', { ndvi: 77, div: 48, jur: 70 }, 'Reclamou de exigência de hipoteca em vídeo público', 0],
    ['Sítio Três Irmãos (exemplo)', 4104808, 'Soja/milho', 420, 'ativo', 'qualificada', { ndvi: 84, div: 78, jur: 95 }, 'Pediu simulação de trator na feira', 1000000],
    ['Agrícola Serra do Balsas (exemplo)', 2101400, 'Soja/milho', 1800, 'pendente', 'pesquisa', { ndvi: 70, div: 55, jur: 64 }, 'CAR pendente de análise', 0],
    ['Fazenda Planalto Cristal (exemplo)', 5206206, 'Soja/milho', 780, 'ativo', 'ganha', { ndvi: 83, div: 74, jur: 92 }, 'Pivô novo, precisa de pulverizador', 1000000],
  ];
  for (const [name, ibge, culture, areaHa, carStatus, stage, own, note, value] of P) {
    const [a] = await db.insert(schema.accounts).values({ orgId: org.id, type: 'produtor', name, ibge, culture, areaHa, carStatus, own, source: 'Exemplo de demonstração', isSample: true }).returning();
    const [o] = await db.insert(schema.opportunities).values({ orgId: org.id, accountId: a.id, product: 'consorcio', stage: stage as 'pesquisa', value, nextStep: 'Primeiro contato (D0)', nextStepAt: new Date(Date.now() + Math.round(Math.random() * 6 - 2) * 864e5) }).returning();
    await db.insert(schema.activities).values({ orgId: org.id, accountId: a.id, opportunityId: o.id, kind: 'nota', body: note });
  }
  const I: [string, number, number, string, number][] = [
    ['Cooperativa de crédito do Centro-Oeste (exemplo)', 5107925, 2400, 'proposta', 216000],
    ['FIDC agro, gestora independente (exemplo)', 2919553, 900, 'qualificada', 120000],
    ['Securitizadora de CRA (exemplo)', 5218805, 1500, 'pesquisa', 0],
  ];
  for (const [name, ibge, ruralPortfolioMi, stage, value] of I) {
    const [a] = await db.insert(schema.accounts).values({ orgId: org.id, type: 'instituicao', name, ibge, ruralPortfolioMi, source: 'Exemplo de demonstração', isSample: true }).returning();
    await db.insert(schema.opportunities).values({ orgId: org.id, accountId: a.id, product: 'agro-sense', stage: stage as 'pesquisa', value, nextStep: 'Estudo regional (D0)', nextStepAt: new Date(Date.now() + 2 * 864e5) });
  }
  const now = Date.now();
  const S: [string, string, string, number, string][] = [
    ['rss', 'Produtores relatam fila no Moderfrota e exigência de hipoteca para máquinas da safra 27/28.', 'Moderfrota', 84, 'negativo'],
    ['rss', 'Novos pedidos de recuperação judicial de produtores no leste de MT; credores discutem renegociação.', 'recuperação judicial produtor', 41, 'negativo'],
    ['youtube', 'Consórcio sem hipoteca da terra faz sentido para quem tem pivô e precisa renovar frota.', 'consórcio agro', 23, 'positivo'],
    ['youtube', 'Comentários pedindo alternativas ao financiamento bancário para colheitadeira.', 'crédito rural', 56, 'revisar'],
  ];
  for (const [i, [connector, body, topic, comments, sentiment]] of S.entries()) {
    await db.insert(schema.signals).values({ orgId: org.id, connector, externalId: `exemplo-${i}`, author: 'Exemplo de demonstração', body, topic, comments, sentiment: sentiment as 'revisar', publishedAt: new Date(now - (i * 3 + 1) * 864e5) }).onConflictDoNothing();
  }
  console.log('carteira de exemplo criada para', org.name);
}
await client.end();
