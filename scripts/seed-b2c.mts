/**
 * Exemplos fictícios do CDP e do Encarte Vivo para a(s) organização(ões) "meridian". Roda uma vez por versão (demo_seed_marker) e só cria.
 * Consumidores não têm celular (nenhuma mensagem de exemplo pode chegar a alguém) e os e-mails usam o domínio reservado .invalid.
 */
import { and, eq, ilike } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schemaNs from '../src/db/schema.ts';
import type { Conteudo } from '../src/lib/encarte/regras.ts';
const schema = ((schemaNs as unknown as { default?: typeof schemaNs }).default ?? schemaNs) as typeof schemaNs;

const VERSAO = 'meridian-b2c-v1', source = 'Dado de exemplo (demonstração)';
if (!process.env.DATABASE_URL) { console.log('seed-b2c: sem DATABASE_URL, pulando'); process.exit(0); }
const client = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const db = drizzle(client, { schema, casing: 'snake_case' });
await client`create table if not exists demo_seed_marker (org_id uuid not null, versao text not null, criado_em timestamptz not null default now(), primary key (org_id, versao))`;

const NOMES = 'Ana Lima,Bruno Reis,Carla Dias,Diego Melo,Elisa Prado,Fábio Nunes,Gabriela Sá,Hugo Teles,Iara Campos,João Paz,Kátia Rosa,Lucas Brito,Marina Luz,Nelson Vaz,Olívia Cruz,Paulo Neri,Quitéria Alves,Rafael Pinto,Sônia Braga,Tiago Leal,Úrsula Maia,Vítor Serra,Wanda Moura,Yasmin Góes'.split(',');
const CIDADES = [['São Paulo', 'SP'], ['Osasco', 'SP'], ['Guarulhos', 'SP'], ['Santo André', 'SP']], CATEGORIAS = ['churrasco', 'mercearia', 'hortifruti', 'limpeza', 'bebidas', 'padaria'];
const QUER = ['Carne para o churrasco de domingo', null, 'Fralda com desconto', null, 'Café bom sem pagar caro', null], QUANDO = ['agora', null, 'mes', null, 'mes', 'evento'];
const emailDe = (n: string) => `${n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '.')}@consumidor.invalid`;
const dia = (d: number) => new Date(Date.now() + d * 864e5);
const conteudo = (): Conteudo => ({
  nome: 'Encarte da semana (exemplo)', marca: 'Mercado Exemplo', titulo: 'Fim de semana na brasa', chamada: 'Toque nas ofertas para ver o preço e pegue o seu cupom.', cor: '#C8102E', validade: dia(60).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }),
  produtos: ([['Picanha bovina, kg', '69,90', '84,90', 'churrasco'], ['Linguiça toscana, kg', '18,90', '23,90', 'churrasco'], ['Carvão 5 kg', '21,90', '', 'churrasco'], ['Café torrado 500 g', '14,90', '18,90', 'mercearia'], ['Tomate italiano, kg', '6,99', '9,99', 'hortifruti'], ['Suco de uva integral 1 L', '12,49', '15,90', 'bebidas'], ['Pão de alho 300 g', '9,90', '', 'padaria'], ['Detergente 500 ml', '2,29', '2,99', 'limpeza']] as const)
    .map(([nome, p, de, categoria], i) => ({ id: `ex${i + 1}`, nome, preco: `R$ ${p}`, ...(de ? { de: `R$ ${de}` } : {}), categoria })),
  cupom: { ligado: true, padrao: '5% de desconto na loja', perto: '10% de desconto para usar hoje', longe: '10% de desconto para usar até amanhã', raioKm: 3 },
});

for (const org of await db.select().from(schema.organizations).where(ilike(schema.organizations.name, '%meridian%'))) {
  if ((await client`select 1 from demo_seed_marker where org_id = ${org.id} and versao = ${VERSAO}`).length) { console.log(`seed-b2c: ${org.name} já tem ${VERSAO}`); continue; }
  await db.transaction(async (tx) => {
    const A = schema.accounts;
    const [achada] = await tx.select({ id: A.id }).from(A).where(and(eq(A.orgId, org.id), eq(A.type, 'consumidor'))).limit(1);
    const conta = achada?.id ?? (await tx.insert(A).values({ orgId: org.id, type: 'consumidor', name: 'Consumidores (pessoas físicas)', source: 'Criada pelo NEXO para reunir os consumidores' }).returning({ id: A.id }))[0].id;
    const pessoas = await tx.insert(schema.contacts).values(NOMES.map((n, i) => ({ orgId: org.id, accountId: conta, name: `${n} (exemplo)`, email: emailDe(n), cidade: CIDADES[i % 4][0], uf: CIDADES[i % 4][1], externalId: `exemplo:${emailDe(n)}`, source }))).onConflictDoNothing().returning({ id: schema.contacts.id });
    if (pessoas.length) await tx.insert(schema.contactProfiles).values(pessoas.map((p, i) => ({ contactId: p.id, orgId: org.id, anoNascimento: 1958 + ((i * 7) % 48), classe: 'BCCDCABD'[i % 8], gosta: [CATEGORIAS[i % 6], CATEGORIAS[(i + 2) % 6]], quer: QUER[i % 6], quando: QUANDO[i % 6], engajamento: [75, 40, 10, 0][i % 4], ultimoEngajamento: i % 4 === 3 ? null : dia(-((i * 5) % 40)), emailOptIn: i % 3 !== 2, consentAt: i % 3 !== 2 ? dia(-30) : null, consentSource: i % 3 !== 2 ? source : null })));
    await tx.insert(schema.audienceSegments).values([{ orgId: org.id, nome: 'Churrasco (exemplo)', filtro: 'gosta=churrasco' }, { orgId: org.id, nome: 'Mais engajados (exemplo)', filtro: 'eng=alto' }]).onConflictDoNothing();
    const lojas = await tx.insert(schema.stores).values([{ orgId: org.id, nome: 'Loja Centro (exemplo)', endereco: 'Praça da Sé, São Paulo, SP', lat: -23.5503, lon: -46.6339 }, { orgId: org.id, nome: 'Loja Santana (exemplo)', endereco: 'Rua Voluntários da Pátria, São Paulo, SP', lat: -23.5027, lon: -46.6249 }]).returning({ id: schema.stores.id });
    const [e] = await tx.insert(schema.encartes).values({ orgId: org.id, slug: `exemplo-${org.id.slice(0, 8)}`, publicado: true, conteudo: conteudo(), isSample: true }).onConflictDoNothing().returning({ id: schema.encartes.id });
    if (!e) return;
    // visitas inventadas, para o relatório de exemplo não abrir vazio
    const ev: (typeof schema.encarteEvents.$inferInsert)[] = [], cp: (typeof schema.encarteCoupons.$inferInsert)[] = [];
    for (let i = 0; i < 48; i++) {
      const b = { orgId: org.id, encarteId: e.id, visita: `exemplo-${i}`, contactId: i < 8 ? pessoas[i]?.id ?? null : null, createdAt: dia(-(i % 12) - 0.2) };
      ev.push({ ...b, tipo: 'abertura' }, { ...b, tipo: 'tempo', valor: 12 + ((i * 17) % 75) });
      for (let k = 0; k <= i % 3; k++) ev.push({ ...b, tipo: 'produto', alvo: `ex${((i * i + k * 3) % 8) + 1}` });
      if (i % 3 === 0) ev.push({ ...b, tipo: 'ra' });
      if (i % 4 === 0) ev.push({ ...b, tipo: 'rota', alvo: lojas[i % 8 ? 0 : 1].id });
      if (i < 8) ev.push({ ...b, tipo: 'cadastro' });
      if (i % 2 === 0) { const usado = i % 6 === 0, oferta = i % 4 ? 'longe' : 'perto'; ev.push({ ...b, tipo: 'cupom' }); if (usado) ev.push({ ...b, tipo: 'resgate', alvo: lojas[0].id }); cp.push({ orgId: org.id, encarteId: e.id, visita: b.visita, contactId: b.contactId, codigo: `EX${String(i).padStart(4, '0')}`, oferta, texto: '10% de desconto', validoAte: dia(-(i % 12) + 1), usadoEm: usado ? b.createdAt : null, lojaId: usado ? lojas[0].id : null, createdAt: b.createdAt }); }
    }
    await tx.insert(schema.encarteEvents).values(ev); await tx.insert(schema.encarteCoupons).values(cp);
    await tx.execute(`insert into demo_seed_marker (org_id, versao) values ('${org.id}', '${VERSAO}') on conflict do nothing`);
  });
  console.log(`seed-b2c: ${org.name} recebeu o exemplo de CDP e Encarte Vivo (${VERSAO})`);
}
await client.end();
