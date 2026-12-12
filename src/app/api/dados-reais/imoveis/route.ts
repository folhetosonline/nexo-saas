import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { FONTE_CAR, imoveisNaArea, ufsNaArea } from '@/lib/dados-reais/car';

export const maxDuration = 60;
export const preferredRegion = 'gru1';

/** Polígonos reais do CAR na área visível do mapa: ?bbox=oeste,sul,leste,norte (no máximo ~0,5° de lado). */
export async function GET(req: Request) {
  if (!(await getSession())) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const b = (new URL(req.url).searchParams.get('bbox') ?? '').split(',').map(Number);
  if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) return NextResponse.json({ error: 'bbox inválido' }, { status: 400 });
  const bbox = b.map((x) => Math.round(x * 1000) / 1000) as [number, number, number, number];
  if (bbox[2] - bbox[0] > 0.6 || bbox[3] - bbox[1] > 0.6) return NextResponse.json({ error: 'aproxime o mapa para ver os imóveis' }, { status: 400 });
  const ufs = ufsNaArea(bbox);
  const res = await Promise.allSettled(ufs.map((uf) => imoveisNaArea(uf, bbox, 500)));
  const ok = res.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof imoveisNaArea>>> => r.status === 'fulfilled');
  if (!ok.length && res.length) {
    const r = res[0] as PromiseRejectedResult;
    return NextResponse.json({ error: `SICAR indisponível: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}` }, { status: 502 });
  }
  let id = 0;
  const features = ok.flatMap((r) => r.value.features).map((f) => ({ ...f, id: id++ }));
  return NextResponse.json({ type: 'FeatureCollection', fonte: FONTE_CAR, ufs, total: ok.reduce((a, r) => a + (r.value.numberMatched ?? r.value.features.length), 0), features },
    { headers: { 'cache-control': 'private, max-age=86400' } });
}
