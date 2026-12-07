import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { Head } from '@/components/ui';
import { saveSimulation } from '../actions';
import { Simulator } from './sim';

export default async function Consorcio({ searchParams }: { searchParams: Promise<{ conta?: string; salvo?: string }> }) {
  const s = await requireSession();
  const sp = await searchParams;
  const accs = await db.select({ id: schema.accounts.id, name: schema.accounts.name, areaHa: schema.accounts.areaHa }).from(schema.accounts)
    .where(and(eq(schema.accounts.orgId, s.org), eq(schema.accounts.type, 'produtor')));
  return (
    <>
      <Head title="Módulo 1 · Consórcio em Ondas" sub="Crédito sem juros compostos e sem hipoteca da fazenda: parcela = carta × (1 + taxa adm. + fundo de reserva) ÷ prazo. Garantia é a alienação fiduciária do próprio bem." />
      {sp.salvo && <div className="warn">Simulação salva.</div>}
      <Simulator accounts={accs} accountId={sp.conta} save={saveSimulation} />
    </>
  );
}
