import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { contarUf, FONTE_CAR, panoramaBrasil, UFS, type Uf } from '@/lib/dados-reais/car';

export const maxDuration = 120;
// O GeoServer do SICAR fica no Brasil: a função roda em São Paulo para não esbarrar em bloqueio de IP estrangeiro.
export const preferredRegion = 'gru1';

/** Contador real de produtores por porte (CAR). Sem parâmetros: Brasil por UF. ?uf=MT&ibge=5107925: uma UF ou um município. */
export async function GET(req: Request) {
  if (!(await getSession())) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const u = new URL(req.url);
  const uf = u.searchParams.get('uf')?.toUpperCase() as Uf | undefined;
  const ibge = Number(u.searchParams.get('ibge')) || undefined;
  try {
    if (uf) {
      if (!UFS.includes(uf)) return NextResponse.json({ error: 'UF inválida' }, { status: 400 });
      return NextResponse.json({ fonte: FONTE_CAR, consultadoEm: new Date().toISOString(), uf, ibge, ...(await contarUf(uf, ibge)) }, { headers: { 'cache-control': 'private, max-age=3600' } });
    }
    const p = await panoramaBrasil();
    if (!p.ufs.length) return NextResponse.json({ error: `SICAR indisponível: ${p.faltando[0]?.erro ?? 'sem resposta'}` }, { status: 502 });
    return NextResponse.json(p, { headers: { 'cache-control': 'private, max-age=3600' } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
