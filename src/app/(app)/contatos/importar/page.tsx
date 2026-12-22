import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { Head } from '@/components/ui';
import { Importador } from './importador';

export const metadata = { title: 'Importar contatos · NEXO' };

export default async function Importar() {
  await requireSession(['admin', 'sdr', 'analista']);
  return (
    <>
      <Head title="Importar contatos" sub="Traga sua planilha para a base única. O setor de cada empresa define a categoria e em qual módulo ela aparece."><Link className="btn" href="/contatos">Voltar</Link></Head>
      <Importador />
    </>
  );
}
