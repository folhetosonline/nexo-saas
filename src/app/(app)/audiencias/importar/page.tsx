import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { Head } from '@/components/ui';
import { ImportarPessoas } from './importador';

export const metadata = { title: 'Importar consumidores · NEXO' };
export default async function Pagina() {
  await requireSession(['admin', 'sdr']);
  return <><Head title="Importar consumidores" sub="Escolha a planilha e confira o resumo. Quem já está na base é completado, sem duplicar."><Link className="btn" href="/audiencias">Voltar</Link></Head><ImportarPessoas /></>;
}
