import { requireSession } from '@/lib/auth';
import { clienteAtual } from '@/lib/cliente-atual';
import { GeoMap } from './client';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'NEXO · Mapa de talhões' };

export default async function MapaPage() {
  await requireSession();
  return <GeoMap cliente={await clienteAtual()} />;
}
