import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const client = postgres(process.env.DATABASE_URL!, { max: 1 });
await migrate(drizzle(client), { migrationsFolder: './drizzle' });
// Contas de saúde importadas antes do módulo NEXO HCP estavam em "outros". Fora da migração: o Postgres não deixa usar um valor de enum na mesma transação que o cria.
const r = await client`update accounts set type = 'saude' where type = 'outros' and setor = 'Saúde e farmacêutica'`;
if (r.count) console.log(`${r.count} contas de saúde passaram para o módulo NEXO HCP`);
await client.end();
console.log('migrações aplicadas');
