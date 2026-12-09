import 'server-only';
import { http } from '../http';

/**
 * Sentinel-2 L2A ao vivo pelo Copernicus Data Space (Sentinel Hub). Precisa de SENTINEL_CLIENT_ID e SENTINEL_CLIENT_SECRET
 * (conta gratuita). Cada nova passagem aparece aqui poucas horas depois da captura; em MT a revisita é de 2 a 5 dias.
 */
const SH = 'https://sh.dataspace.copernicus.eu';
export const satAtivo = () => !!(process.env.SENTINEL_CLIENT_ID && process.env.SENTINEL_CLIENT_SECRET);

let tok: { v: string; exp: number } | null = null;
async function token() {
  if (tok && tok.exp > Date.now() + 60_000) return tok.v;
  const r = await http<{ access_token: string; expires_in: number }>('https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.SENTINEL_CLIENT_ID!, client_secret: process.env.SENTINEL_CLIENT_SECRET! }).toString(),
  });
  tok = { v: r.access_token, exp: Date.now() + r.expires_in * 1000 };
  return tok.v;
}

export type Indice = 'ndvi' | 'ndre' | 'umidade';
export const INDICES: Indice[] = ['ndvi', 'ndre', 'umidade'];

/** Fórmulas por banda. NDRE usa a borda do vermelho (B05) e o NIR estreito (B8A), mais sensível ao nitrogênio na soja fechada. */
const FORMULA: Record<Indice, string> = {
  ndvi: 'index(s.B08, s.B04)',
  ndre: 'index(s.B8A, s.B05)',
  umidade: 'index(s.B8A, s.B11)',
};
/** Mesmas rampas da legenda do mapa (src/features/geo/lib/colormap.ts), para a cor significar o mesmo valor. */
const RAMPA: Record<Indice, { min: number; max: number; stops: [number, string][] }> = {
  ndvi: { min: 0.1, max: 0.9, stops: [[0, '#8C2D19'], [0.25, '#D9682B'], [0.45, '#F2C14E'], [0.62, '#A6D96A'], [0.8, '#3FA34D'], [1, '#155E2B']] },
  ndre: { min: 0.05, max: 0.55, stops: [[0, '#5B1A3A'], [0.3, '#C2456B'], [0.55, '#F29E6B'], [0.75, '#E9E27A'], [1, '#2E9E6A']] },
  umidade: { min: -0.2, max: 0.5, stops: [[0, '#7A4A1D'], [0.3, '#C9A46A'], [0.55, '#9CD3D0'], [0.8, '#3B8FD9'], [1, '#1B3F8F']] },
};
const hex = (h: string) => [1, 3, 5].map((i) => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4));

function evalscriptCor(i: Indice) {
  const r = RAMPA[i];
  const vals = r.stops.map(([p]) => +(r.min + p * (r.max - r.min)).toFixed(4));
  const cols = r.stops.map(([, c]) => hex(c));
  return `//VERSION=3
function setup(){return{input:[{bands:["B04","B05","B08","B8A","B11","SCL","dataMask"]}],output:{bands:4}}}
const V=${JSON.stringify(vals)},C=${JSON.stringify(cols)};
function evaluatePixel(s){
  if(!s.dataMask)return[0,0,0,0];
  if([3,8,9,10].includes(s.SCL))return[0.92,0.93,0.94,0.8];
  const c=colorBlend(${FORMULA[i]},V,C);
  return[c[0],c[1],c[2],1];
}`;
}

function evalscriptValor(i: Indice) {
  return `//VERSION=3
function setup(){return{input:[{bands:["B04","B05","B08","B8A","B11","SCL","dataMask"]}],output:[{id:"v",bands:1,sampleType:"FLOAT32"},{id:"dataMask",bands:1}]}}
function evaluatePixel(s){const ok=s.dataMask&&[4,5].includes(s.SCL);return{v:[${FORMULA[i]}],dataMask:[ok?1:0]}}`;
}

/** Passagens dos últimos `dias` sobre a área, com a cobertura de nuvens da cena inteira. */
export async function cenas(bbox: [number, number, number, number], dias = 90) {
  const fim = new Date(), ini = new Date(Date.now() - dias * 864e5);
  const r = await http<{ features: { properties: { datetime: string; 'eo:cloud_cover'?: number } }[] }>(`${SH}/catalog/v1/search`, {
    method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ bbox, datetime: `${ini.toISOString()}/${fim.toISOString()}`, collections: ['sentinel-2-l2a'], limit: 100 }),
  });
  const porDia = new Map<string, number>();
  for (const f of r.features) {
    const d = f.properties.datetime.slice(0, 10), c = Math.round(f.properties['eo:cloud_cover'] ?? 100);
    porDia.set(d, Math.min(c, porDia.get(d) ?? 100));
  }
  return [...porDia].map(([date, cloud]) => ({ date, cloud })).sort((a, b) => a.date.localeCompare(b.date));
}

/** Tile XYZ de 256 px já colorido, em Web Mercator. Nuvem e sombra viram branco translúcido. */
export async function tile(i: Indice, data: string, z: number, x: number, y: number) {
  const R = 20037508.342789244, s = (2 * R) / 2 ** z;
  const bbox = [-R + x * s, R - (y + 1) * s, -R + (x + 1) * s, R - y * s];
  const res = await fetch(`${SH}/api/v1/process`, {
    method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'content-type': 'application/json', accept: 'image/png' },
    body: JSON.stringify({
      input: { bounds: { bbox, properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/3857' } }, data: [{ type: 'sentinel-2-l2a', dataFilter: { timeRange: { from: `${data}T00:00:00Z`, to: `${data}T23:59:59Z` }, mosaickingOrder: 'leastCC' } }] },
      output: { width: 256, height: 256, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
      evalscript: evalscriptCor(i),
    }),
  });
  if (!res.ok) throw new Error(`Sentinel Hub ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.arrayBuffer();
}

const pct = (p: Record<string, number> | undefined, k: number) => { const v = p ? Object.values(p)[k] : undefined; return typeof v === 'number' ? +v.toFixed(3) : null; };

/** Média, P10 e P90 do índice no polígono do talhão em cada passagem limpa dos últimos `dias`. */
export async function serieTalhao(ring: [number, number][], i: Indice, dias = 90) {
  const fim = new Date(), ini = new Date(Date.now() - dias * 864e5);
  const r = await http<{ data: { interval: { from: string }; outputs: { v: { bands: { B0: { stats: { mean: number; sampleCount: number; noDataCount: number; percentiles?: Record<string, number> } } } } } }[] }>(`${SH}/api/v1/statistics`, {
    method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, timeoutMs: 60000,
    body: JSON.stringify({
      input: { bounds: { geometry: { type: 'Polygon', coordinates: [ring] } }, data: [{ type: 'sentinel-2-l2a' }] },
      aggregation: { timeRange: { from: ini.toISOString(), to: fim.toISOString() }, aggregationInterval: { of: 'P1D' }, evalscript: evalscriptValor(i), resx: 0.0001, resy: 0.0001 },
      calculations: { default: { statistics: { default: { percentiles: { k: [10, 90] } } } } },
    }),
  });
  return r.data.flatMap((x) => {
    const st = x.outputs.v.bands.B0.stats;
    const valid = st.sampleCount - st.noDataCount;
    if (st.mean == null || Number.isNaN(st.mean) || valid / Math.max(1, st.sampleCount) < 0.5) return [];
    return [{ date: x.interval.from.slice(0, 10), mean: +st.mean.toFixed(3), p10: pct(st.percentiles, 0), p90: pct(st.percentiles, 1), limpo: +(valid / st.sampleCount).toFixed(2) }];
  });
}
