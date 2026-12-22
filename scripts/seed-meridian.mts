/**
 * Popula a(s) organização(ões) cujo nome contém "meridian" com a carteira de demonstração (src/lib/demo-carteira.ts).
 * Roda no build da Vercel. Só grava quando VERSAO muda (marcador na tabela demo_seed_marker), então builds seguintes não repetem.
 * Contas de exemplo são atualizadas pelo nome (ids estáveis); contatos, atividades e simulações delas são recriados.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { and, eq, ilike } from 'drizzle-orm';
import * as schemaNs from '../src/db/schema.ts';
import * as demoNs from '../src/lib/demo-data.ts';
import * as carteiraNs from '../src/lib/demo-carteira.ts';
import * as consorcioNs from '../src/lib/engines/consorcio.ts';
// os .ts do app são carregados como CommonJS pelo tsx: os exports nomeados vêm em .default
const mod = <T,>(ns: T) => ((ns as unknown as { default?: T }).default ?? ns) as T;
const { DEMO_MUNIS, DEMO_SIGNALS } = mod(demoNs);
const { CENARIOS, LISTENING_REAL, LISTENING_TOPICS, VENDEDORES, carteiraInstitutions, carteiraProducers, decisores, historico, linhaDoTempo, vendedorDaUf } = mod(carteiraNs);
const { CONSORCIO_PADRAO, simularConsorcio } = mod(consorcioNs);

const VERSAO = 'meridian-demo-v2';
const schema = ((schemaNs as unknown as { default?: typeof schemaNs }).default ?? schemaNs) as typeof schemaNs;
if (!process.env.DATABASE_URL) { console.log('seed-meridian: sem DATABASE_URL, pulando'); process.exit(0); }
const client = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const db = drizzle(client, { schema, casing: 'snake_case' });

const orgs = await db.select().from(schema.organizations).where(ilike(schema.organizations.name, '%meridian%'));
if (!orgs.length) console.log('seed-meridian: nenhuma organização "Meridian" ainda, pulando');

// municípios e índices de exemplo (não sobrescreve índices reais)
for (const [ibge, name, uf, lat, lon, idx] of DEMO_MUNIS) {
  await db.insert(schema.municipalities).values({ ibge, name, uf, lat, lon }).onConflictDoNothing();
  for (const [dimension, value] of Object.entries(idx)) await db.insert(schema.municipalIndex).values({ ibge, dimension, value, source: 'exemplo', isSample: true, refDate: 'exemplo' }).onConflictDoNothing();
}
const ufDe = (ibge: number) => DEMO_MUNIS.find((m) => m[0] === ibge)?.[2] ?? 'MT';
const dias = (n: number) => new Date(Date.now() - n * 864e5);

// marcador fora do schema do app (não aparece em nenhuma tela): qual versão da demo cada organização já recebeu
await client`create table if not exists demo_seed_marker (org_id uuid not null, versao text not null, criado_em timestamptz not null default now(), primary key (org_id, versao))`;
for (const org of orgs) {
  const feito = await client`select 1 from demo_seed_marker where org_id = ${org.id} and versao = ${VERSAO}`;
  if (feito.length) { console.log(`seed-meridian: ${org.name} já tem ${VERSAO}`); continue; }

  // vendedores (logins inutilizáveis: senha aleatória descartada)
  const vend: string[] = [];
  for (const v of VENDEDORES) {
    const [u] = await db.select().from(schema.users).where(eq(schema.users.email, v.email));
    if (u) { vend.push(u.id); continue; }
    const [n] = await db.insert(schema.users).values({ orgId: org.id, email: v.email, name: v.nome, role: 'sdr', passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 10) }).returning();
    vend.push(n.id);
  }

  const contas: { name: string; type: 'produtor' | 'instituicao'; ibge: number; areaHa?: number; culture?: string; carStatus?: string; own?: { ndvi: number; div: number; jur: number }; ruralPortfolioMi?: number; stage: string; value: number; note: string; necessidades?: string[]; product: 'consorcio' | 'agro-sense' }[] = [
    ...carteiraProducers().map((p) => ({ name: p.name, type: 'produtor' as const, ibge: p.ibge, areaHa: p.areaHa, culture: p.culture, carStatus: p.carStatus, own: p.own, stage: p.stage, value: p.value, note: p.note, necessidades: p.necessidades, product: 'consorcio' as const })),
    ...carteiraInstitutions.map(([name, ibge, mi, stage, value]) => ({ name, type: 'instituicao' as const, ibge, ruralPortfolioMi: mi, stage, value, note: 'Instituição com carteira rural relevante na região', product: 'agro-sense' as const })),
  ];
  const ids = new Map<string, string>();
  for (const [i, c] of contas.entries()) {
    const uf = ufDe(c.ibge), vi = vendedorDaUf(uf);
    const hist = historico(i, { type: c.type, areaHa: c.areaHa ?? 0, necessidades: c.necessidades as never, uf, stage: c.stage, anual: c.type === 'instituicao' && c.value ? Math.round(c.value * 0.5) : undefined });
    const dados = { name: c.name, type: c.type, setor: c.type === 'produtor' ? 'Produção rural' : 'Finanças e seguros', ibge: c.ibge, culture: c.culture ?? null, areaHa: c.areaHa ?? null, carStatus: c.carStatus ?? null, ruralPortfolioMi: c.ruralPortfolioMi ?? null, own: c.own ?? null,
      enrichment: { exemplo: true, historico: hist, necessidades: c.necessidades ?? [] }, source: 'Dado de exemplo (demonstração)', isSample: true, updatedAt: new Date() };
    const [ex] = await db.select().from(schema.accounts).where(and(eq(schema.accounts.orgId, org.id), eq(schema.accounts.name, c.name)));
    const id = ex ? (await db.update(schema.accounts).set(dados).where(eq(schema.accounts.id, ex.id)).returning())[0].id
      : (await db.insert(schema.accounts).values({ orgId: org.id, ...dados, createdAt: dias(80 - i * 2) }).returning())[0].id;
    ids.set(c.name, id);

    await db.delete(schema.contacts).where(eq(schema.contacts.accountId, id));
    for (const d of decisores(i)) await db.insert(schema.contacts).values({ orgId: org.id, accountId: id, ...d, source: 'Dado de exemplo (demonstração)' });

    const opp = { ownerId: vend[vi], product: c.product, stage: c.stage as 'pesquisa', value: c.value, nextStep: c.stage === 'ganha' ? 'Acompanhar assembleia de contemplação' : c.stage === 'perdida' ? null : c.stage === 'proposta' ? 'Retorno da proposta' : 'Reunião de diagnóstico', nextStepAt: ['ganha', 'perdida'].includes(c.stage) ? null : new Date(Date.now() + ((i % 5) - 1) * 864e5), cadenceDone: c.stage === 'pesquisa' ? [] : [0, 1, 2], lostReason: c.stage === 'perdida' ? 'Fechou CPR com trading' : null, updatedAt: new Date() };
    const [o] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.accountId, id));
    const oppId = o ? (await db.update(schema.opportunities).set(opp).where(eq(schema.opportunities.id, o.id)).returning())[0].id
      : (await db.insert(schema.opportunities).values({ orgId: org.id, accountId: id, ...opp }).returning())[0].id;

    await db.delete(schema.activities).where(eq(schema.activities.accountId, id));
    for (const a of linhaDoTempo(c.name, c.note, c.stage, VENDEDORES[vi].nome.replace(' (exemplo)', ''))) await db.insert(schema.activities).values({ orgId: org.id, accountId: id, opportunityId: oppId, userId: vend[vi], kind: a.kind, body: a.body, at: dias(a.diasAtras - (i % 4)) });
    for (const h of hist) await db.insert(schema.activities).values({ orgId: org.id, accountId: id, opportunityId: oppId, userId: vend[vi], kind: 'sistema', body: h.produto === 'consorcio' ? `Contrato de consórcio: carta de R$ ${h.carta.toLocaleString('pt-BR')} em ${h.categoria} (${h.status}).` : `Licença anual Agro-Sense: R$ ${h.valor.toLocaleString('pt-BR')}.`, at: new Date(h.data + 'T12:00:00Z') });

    await db.delete(schema.simulations).where(eq(schema.simulations.accountId, id));
    if (c.type === 'produtor') for (const [k, cen] of CENARIOS.entries()) {
      const input = { ...CONSORCIO_PADRAO, ondas: cen.ondas, areaHa: c.areaHa, cenario: cen.nome };
      await db.insert(schema.simulations).values({ orgId: org.id, accountId: id, input, result: simularConsorcio(input), createdAt: dias(40 - k) });
    }
  }

  for (const term of LISTENING_TOPICS) await db.insert(schema.topics).values({ orgId: org.id, term }).onConflictDoNothing();
  // achados reais (com link) e sinais ilustrativos do mapa (sem link, marcados como exemplo)
  for (const r of LISTENING_REAL) {
    const v = { url: r.url, author: r.author, title: r.title, body: r.body, topic: r.topic, publishedAt: new Date(r.date + 'T12:00:00Z'), comments: 0, sentiment: r.sentiment, reviewed: true, accountId: r.conta ? ids.get(r.conta) ?? null : null, raw: { fonte: 'notícia pública verificada' } };
    await db.insert(schema.signals).values({ orgId: org.id, connector: 'rss', externalId: `real-${r.id}`, ...v }).onConflictDoUpdate({ target: [schema.signals.orgId, schema.signals.connector, schema.signals.externalId], set: v });
  }
  const ligaSinal = ['Agropecuária Santa Aurora (exemplo)', 'Agrícola Serra do Balsas (exemplo)', 'Fazenda Planalto Cristal (exemplo)', 'Fazenda Gerais de Balsas (exemplo)', 'Grupo Chapadão Verde (exemplo)', 'Fazenda Sapezal Grande (exemplo)', null, 'Fazenda Boa Vereda (exemplo)', 'Fazenda Horizonte LEM (exemplo)', null];
  for (const [i, [connector, body, topic, comments, sentiment]] of DEMO_SIGNALS.entries()) {
    const v = { author: 'Exemplo de demonstração', body, topic, comments, sentiment, publishedAt: dias(i * 3 + 1), accountId: ligaSinal[i] ? ids.get(ligaSinal[i]!) ?? null : null };
    await db.insert(schema.signals).values({ orgId: org.id, connector, externalId: `exemplo-${i}`, ...v }).onConflictDoUpdate({ target: [schema.signals.orgId, schema.signals.connector, schema.signals.externalId], set: v });
  }

  await client`insert into demo_seed_marker (org_id, versao) values (${org.id}, ${VERSAO}) on conflict do nothing`;
  console.log(`seed-meridian: ${org.name} recebeu ${contas.length} contas de exemplo (${VERSAO})`);
}
await client.end();
