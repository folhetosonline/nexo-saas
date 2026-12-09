import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { FARMS, FIELDS, fieldById } from '@/features/geo/lib/data';
import { ANOS_USO, composicao } from '@/lib/sat/mapbiomas';

export const maxDuration = 60;

/** O que o satélite mostra dentro de um talhão (?talhao=A4) ou de uma fazenda inteira (?fazenda=aurora): hectares por classe. */
export async function GET(req: Request) {
  if (!(await getSession())) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const q = new URL(req.url).searchParams, ano = Number(q.get('ano') ?? ANOS_USO[ANOS_USO.length - 1]);
  if (!ANOS_USO.includes(ano)) return NextResponse.json({ error: `ano entre ${ANOS_USO[0]} e ${ANOS_USO[ANOS_USO.length - 1]}` }, { status: 400 });
  let rings: [number, number][][] = [];
  const f = q.get('talhao') ? fieldById(q.get('talhao')!) : null;
  if (f) rings = [f.ring as [number, number][]];
  else if (q.get('fazenda') && FARMS.some((x) => x.id === q.get('fazenda'))) rings = FIELDS.filter((x) => x.farmId === q.get('fazenda')).map((x) => x.ring as [number, number][]);
  if (!rings.length) return NextResponse.json({ error: 'informe talhao ou fazenda' }, { status: 400 });
  try {
    const partes = await Promise.all(rings.map((r) => composicao(r, ano)));
    const soma = new Map<number, { id: number; nome: string; grupo: string; ha: number }>();
    for (const p of partes) for (const c of p) { const a = soma.get(c.id); if (a) a.ha += c.ha; else soma.set(c.id, { ...c }); }
    const total = [...soma.values()].reduce((t, c) => t + c.ha, 0) || 1;
    const classes = [...soma.values()].map((c) => ({ ...c, ha: Math.round(c.ha * 10) / 10, pct: Math.round((c.ha / total) * 1000) / 10 })).sort((a, b) => b.ha - a.ha);
    return NextResponse.json({ ano, fonte: 'MapBiomas Brasil, Coleção 10 (30 m)', classes }, { headers: { 'cache-control': 'private, max-age=86400' } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
