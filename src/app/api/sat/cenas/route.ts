import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { cenas, satAtivo } from '@/lib/sat/sentinelhub';
import { FIELDS } from '@/features/geo/lib/data';

/** Passagens reais do Sentinel-2 sobre as fazendas do mapa (90 dias). Sem chave, responde ativo: false e o mapa segue simulado. */
export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (!satAtivo()) return NextResponse.json({ ativo: false, motivo: 'Defina SENTINEL_CLIENT_ID e SENTINEL_CLIENT_SECRET (conta gratuita no Copernicus Data Space).' });
  const bbox: [number, number, number, number] = [Math.min(...FIELDS.map((f) => f.bbox[0])), Math.min(...FIELDS.map((f) => f.bbox[1])), Math.max(...FIELDS.map((f) => f.bbox[2])), Math.max(...FIELDS.map((f) => f.bbox[3]))];
  try {
    const lista = await cenas(bbox, 90);
    return NextResponse.json({ ativo: lista.length > 0, cenas: lista, consultadoEm: new Date().toISOString() }, { headers: { 'cache-control': 'private, max-age=900' } });
  } catch (e) {
    return NextResponse.json({ ativo: false, motivo: e instanceof Error ? e.message : String(e) });
  }
}
