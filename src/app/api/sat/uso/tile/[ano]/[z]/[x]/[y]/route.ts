import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { ANOS_USO, tileUso } from '@/lib/sat/mapbiomas';

export const maxDuration = 30;

/** Tile de uso e cobertura da terra (MapBiomas) no ano pedido. */
export async function GET(_req: Request, { params }: { params: Promise<{ ano: string; z: string; x: string; y: string }> }) {
  if (!(await getSession())) return new NextResponse(null, { status: 401 });
  const p = await params, ano = +p.ano, z = +p.z, x = +p.x, y = +p.y;
  if (!ANOS_USO.includes(ano) || !(z >= 8 && z <= 16) || !Number.isInteger(x) || !Number.isInteger(y)) return new NextResponse(null, { status: 400 });
  try {
    const png = await tileUso(ano, z, x, y);
    return new NextResponse(Buffer.from(png), { headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=2592000, immutable' } });
  } catch (e) {
    return new NextResponse(e instanceof Error ? e.message : 'erro', { status: 502 });
  }
}
