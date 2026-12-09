import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { fieldById } from '@/features/geo/lib/data';
import { INDICES, satAtivo, serieTalhao, type Indice } from '@/lib/sat/sentinelhub';

export const maxDuration = 60;

/** Série real do índice no talhão (média, P10, P90 por passagem limpa, 90 dias). */
export async function GET(req: Request, { params }: { params: Promise<{ fieldId: string }> }) {
  if (!(await getSession())) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (!satAtivo()) return NextResponse.json({ error: 'satélite ao vivo não configurado' }, { status: 404 });
  const f = fieldById((await params).fieldId);
  const i = (new URL(req.url).searchParams.get('i') ?? 'ndvi') as Indice;
  if (!f || !INDICES.includes(i)) return NextResponse.json({ error: 'talhão ou índice inválido' }, { status: 400 });
  try {
    return NextResponse.json({ indice: i, serie: await serieTalhao(f.ring as [number, number][], i, 90) }, { headers: { 'cache-control': 'private, max-age=1800' } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
