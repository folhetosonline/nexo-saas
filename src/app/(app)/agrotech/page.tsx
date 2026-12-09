import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { Head } from '@/components/ui';
import { AgrotechView } from './view';

export const metadata = { title: 'Agrotech · NEXO' };

export default async function Agrotech({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const s = await requireSession();
  const { c } = await searchParams;
  const rows = await db.select({ id: schema.accounts.id, name: schema.accounts.name, ibge: schema.accounts.ibge, areaHa: schema.accounts.areaHa, culture: schema.accounts.culture, muni: schema.municipalities.name, uf: schema.municipalities.uf })
    .from(schema.accounts).leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .where(and(eq(schema.accounts.orgId, s.org), eq(schema.accounts.type, 'produtor')));
  const contas = rows.map((r) => ({ id: r.id, name: r.name, areaHa: r.areaHa, culture: r.culture, local: r.muni ? `${r.muni}/${r.uf}` : 'sem município' }));
  const sel = contas.find((x) => x.id === c) ?? contas.find((x) => x.name.includes('Santa Aurora')) ?? contas[0];
  return (
    <>
      <Head title="Agrotech · análise do agricultor" sub="Seis anos de clima diário, vigor da lavoura por satélite e produtividade oficial viram um parecer por safra. A IA lê só o que as fontes devolvem e cita cada uma." />
      {sel ? <AgrotechView contas={contas} sel={sel.id} /> : <p className="muted">Cadastre um produtor com município para usar o Agrotech.</p>}
    </>
  );
}
