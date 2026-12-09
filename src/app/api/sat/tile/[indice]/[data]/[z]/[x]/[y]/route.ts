import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { INDICES, satAtivo, tile, type Indice } from '@/lib/sat/sentinelhub';

/** Tile colorido do índice numa data de passagem. Proxy no servidor: a chave do Copernicus nunca vai ao navegador. */
export async function GET(_req: Request, { params }: { params: Promise<{ indice: string; data: string; z: string; x: string; y: string }> }) {
  if (!(await getSession())) return new NextResponse(null, { status: 401 });
  if (!satAtivo()) return new NextResponse(null, { status: 404 });
  const p = await params;
  const z = +p.z, x = +p.x, y = +p.y;
  if (!INDICES.includes(p.indice as Indice) || !/^\d{4}-\d{2}-\d{2}$/.test(p.data) || !(z >= 9 && z <= 16) || !Number.isInteger(x) || !Number.isInteger(y)) return new NextResponse(null, { status: 400 });
  try {
    const png = await tile(p.indice as Indice, p.data, z, x, y);
    return new NextResponse(png, { headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=604800, immutable' } });
  } catch (e) {
    return new NextResponse(e instanceof Error ? e.message : 'erro', { status: 502 });
  }
}
