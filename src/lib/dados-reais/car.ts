/**
 * Dados REAIS do Cadastro Ambiental Rural (SICAR, Serviço Florestal Brasileiro), pelo GeoServer público:
 * https://geoserver.car.gov.br/geoserver/sicar/wfs. Cada imóvel traz o tamanho em módulos fiscais (campo m_fiscal),
 * o que dá o porte pela Lei 8.629/1993: pequeno até 4 módulos, médio de 4 a 15, grande acima de 15.
 * Contamos só imóveis rurais (tipo IRU) que não estão cancelados. Assentamentos (AST) e territórios tradicionais (PCT) ficam de fora.
 */
export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'] as const;
export type Uf = (typeof UFS)[number];
export const PORTES = [
  { id: 'pequeno', nome: 'Pequeno porte', faixa: 'até 4 módulos fiscais', cql: 'm_fiscal<=4' },
  { id: 'medio', nome: 'Médio porte', faixa: 'de 4 a 15 módulos fiscais', cql: 'm_fiscal>4 AND m_fiscal<=15' },
  { id: 'grande', nome: 'Grande porte', faixa: 'acima de 15 módulos fiscais', cql: 'm_fiscal>15' },
] as const;
export type Porte = (typeof PORTES)[number]['id'];
export const FONTE_CAR = { nome: 'SICAR · Cadastro Ambiental Rural (Serviço Florestal Brasileiro)', url: 'https://www.car.gov.br/publico/imoveis/index' };

const WFS = 'https://geoserver.car.gov.br/geoserver/sicar/wfs';
const BASE = "tipo_imovel='IRU' AND status_imovel<>'CA'";
const DIA = 86400;

async function wfs(params: Record<string, string>, as: 'text' | 'json', timeoutMs = 45000) {
  const q = new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', ...params });
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${WFS}?${q}`, { signal: ctl.signal, headers: { 'user-agent': 'nexo-platform/0.1' }, next: { revalidate: DIA } } as RequestInit);
    if (!r.ok) throw new Error(`SICAR respondeu ${r.status}`);
    return as === 'json' ? r.json() : r.text();
  } finally { clearTimeout(t); }
}

/** Quantos imóveis atendem ao filtro (resultType=hits só devolve o total, sem baixar os imóveis). */
async function hits(uf: Uf, cql: string) {
  const xml = (await wfs({ typeNames: `sicar:sicar_imoveis_${uf.toLowerCase()}`, resultType: 'hits', CQL_FILTER: cql }, 'text')) as string;
  const m = /numberMatched="(\d+)"/.exec(xml);
  if (!m) throw new Error(`SICAR sem total para ${uf}: ${xml.slice(0, 160)}`);
  return Number(m[1]);
}

export type Contagem = Record<Porte, number> & { total: number };
/** Pequenos, médios e grandes de uma UF, ou de um município (código IBGE de 7 dígitos). */
export async function contarUf(uf: Uf, ibge?: number): Promise<Contagem> {
  const onde = ibge ? `${BASE} AND cod_municipio_ibge=${ibge}` : BASE;
  const [pequeno, medio, grande] = await Promise.all(PORTES.map((p) => hits(uf, `${onde} AND ${p.cql}`)));
  return { pequeno, medio, grande, total: pequeno + medio + grande };
}

async function emLotes<T, R>(itens: readonly T[], n: number, fn: (x: T) => Promise<R>) {
  const out: PromiseSettledResult<R>[] = [];
  for (let i = 0; i < itens.length; i += n) out.push(...(await Promise.allSettled(itens.slice(i, i + n).map(fn))));
  return out;
}

export type Panorama = { fonte: typeof FONTE_CAR; consultadoEm: string; brasil: Contagem; ufs: ({ uf: Uf } & Contagem)[]; faltando: { uf: Uf; erro: string }[] };
/** Brasil inteiro, UF por UF (27 x 3 consultas, guardadas por um dia no cache de dados do servidor). */
export async function panoramaBrasil(): Promise<Panorama> {
  const res = await emLotes(UFS, 6, (uf) => contarUf(uf));
  const ufs: Panorama['ufs'] = [], faltando: Panorama['faltando'] = [];
  const msg = (e: unknown) => e instanceof Error ? e.message + (e.cause instanceof Error ? ` (${e.cause.message})` : '') : String(e);
  res.forEach((r, i) => (r.status === 'fulfilled' ? ufs.push({ uf: UFS[i], ...r.value }) : faltando.push({ uf: UFS[i], erro: msg(r.reason) })));
  const brasil = ufs.reduce<Contagem>((a, x) => ({ pequeno: a.pequeno + x.pequeno, medio: a.medio + x.medio, grande: a.grande + x.grande, total: a.total + x.total }), { pequeno: 0, medio: 0, grande: 0, total: 0 });
  return { fonte: FONTE_CAR, consultadoEm: new Date().toISOString(), brasil, ufs: ufs.sort((a, b) => b.total - a.total), faltando };
}

export const porteDe = (mf: number): Porte => (mf <= 4 ? 'pequeno' : mf <= 15 ? 'medio' : 'grande');

/** Polígonos reais dos imóveis do CAR dentro de um retângulo (para o mapa), já com o porte. */
export async function imoveisNaArea(uf: Uf, bbox: [number, number, number, number], max = 400) {
  const [w, s, e, n] = bbox;
  const fc = (await wfs({
    typeNames: `sicar:sicar_imoveis_${uf.toLowerCase()}`, outputFormat: 'application/json', srsName: 'EPSG:4326', count: String(max),
    propertyName: 'geo_area_imovel,cod_imovel,status_imovel,area,municipio,cod_municipio_ibge,m_fiscal,tipo_imovel',
    CQL_FILTER: `${BASE} AND BBOX(geo_area_imovel,${w},${s},${e},${n},'EPSG:4326')`,
  }, 'json', 30000)) as { features: { geometry: unknown; properties: Record<string, unknown> }[]; numberMatched?: number };
  return {
    type: 'FeatureCollection' as const,
    numberMatched: fc.numberMatched,
    features: fc.features.map((f, i) => {
      const p = f.properties, mf = Number(p.m_fiscal) || 0;
      return { type: 'Feature' as const, id: i, geometry: f.geometry, properties: { cod: String(p.cod_imovel ?? ''), area: Number(p.area) || 0, mf, porte: porteDe(mf), municipio: String(p.municipio ?? ''), status: String(p.status_imovel ?? '') } };
    }),
  };
}

/** Retângulo aproximado de cada UF (oeste, sul, leste, norte), só para escolher quais camadas do SICAR consultar. */
const UF_BBOX: Record<Uf, [number, number, number, number]> = {
  AC: [-74, -11.2, -66.6, -7.1], AL: [-38.3, -10.5, -35.1, -8.8], AM: [-73.8, -9.9, -56.1, 2.3], AP: [-54.9, -1.3, -49.8, 4.5],
  BA: [-46.7, -18.4, -37.3, -8.5], CE: [-41.5, -7.9, -37.2, -2.7], DF: [-48.3, -16.1, -47.3, -15.5], ES: [-41.9, -21.4, -39.6, -17.8],
  GO: [-53.3, -19.5, -45.9, -12.4], MA: [-48.8, -10.3, -41.8, -1], MG: [-51.1, -22.95, -39.8, -14.2], MS: [-58.2, -24.1, -50.9, -17.1],
  MT: [-61.7, -18.1, -50.2, -7.3], PA: [-58.9, -9.9, -46, 2.6], PB: [-38.8, -8.3, -34.7, -6], PE: [-41.4, -9.5, -34.8, -7.2],
  PI: [-45.99, -10.95, -40.3, -2.7], PR: [-54.7, -26.8, -48, -22.5], RJ: [-44.9, -23.4, -40.9, -20.7], RN: [-38.6, -6.99, -34.9, -4.8],
  RO: [-66.9, -13.7, -59.7, -7.9], RR: [-64.9, -1.6, -58.8, 5.3], RS: [-57.7, -33.8, -49.6, -27], SC: [-53.9, -29.4, -48.3, -25.9],
  SE: [-38.3, -11.6, -36.3, -9.5], SP: [-53.2, -25.4, -44.1, -19.7], TO: [-50.8, -13.5, -45.6, -5.1],
};
export function ufsNaArea([w, s, e, n]: [number, number, number, number]) {
  return UFS.filter((uf) => { const [a, b, c, d] = UF_BBOX[uf]; return a < e && c > w && b < n && d > s; });
}
