/**
 * Dados MOCKADOS para validar a UX. Geometrias, índices e frota são simulados de forma determinística
 * (mesma entrada = mesmo resultado), com ordens de grandeza realistas para soja no médio-norte de MT.
 */
import { areaHa, bbox, centroid, circle, pointInRing, rect, type LngLat, type Ring } from './geo';
import { clamp, fbm } from './noise';

export type Field = {
  id: string; name: string; farmId: string; crop: string; variety: string; plantedAt: string; ring: Ring; ha: number;
  center: LngLat; bbox: [number, number, number, number]; pivot: boolean;
};
export type Farm = { id: string; name: string; city: string; center: LngLat; hq: LngLat; nexoAccount: string };
export type Safra = { id: string; label: string; status: 'em curso' | 'colhida'; yieldYear: number };

export const FARMS: Farm[] = [
  { id: 'aurora', name: 'Fazenda Santa Aurora', city: 'Sorriso/MT', center: [-55.742, -12.522], hq: [-55.716, -12.508], nexoAccount: 'Agropecuária Santa Aurora' },
  { id: 'vereda', name: 'Fazenda Boa Vereda', city: 'Lucas do Rio Verde/MT', center: [-55.935, -13.052], hq: [-55.917, -13.040], nexoAccount: 'Fazenda Boa Vereda' },
];
export const SAFRAS: Safra[] = [
  { id: '2026-27', label: 'Safra 2026/27 · Soja', status: 'em curso', yieldYear: 2026 },
  { id: '2025-26', label: 'Safra 2025/26 · Soja', status: 'colhida', yieldYear: 2025 },
];

const VARS = ['TMG 2381 IPRO', 'Brasmax Olimpo', 'DM 75I74', 'NS 7709 IPRO', 'Brasmax Bônus'];
function mkFields(): Field[] {
  const out: Field[] = [];
  const W = 0.0118, H = 0.0098;
  // Santa Aurora: grade 3x3 de talhões retangulares levemente irregulares + 1 pivô
  let n = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    if (r === 0 && c === 2) continue; // sede e armazém
    n++;
    const cx = -55.766 + c * (W + 0.0012), cy = -12.508 - r * (H + 0.0011);
    out.push(field(`A${n}`, `Talhão A${n}`, 'aurora', rect(cx, cy, W, H, 0.04, 0.0009, n), n, false));
  }
  out.push(field('A9', 'Pivô A9', 'aurora', circle(-55.7285, -12.540, 0.55), 9, true));
  // Boa Vereda: faixas alongadas + 2 pivôs
  for (let i = 0; i < 3; i++) out.push(field(`B${i + 1}`, `Talhão B${i + 1}`, 'vereda', rect(-55.952 + i * 0.0135, -13.050, 0.0122, 0.022, -0.06, 0.0012, 20 + i), 20 + i, false));
  out.push(field('B4', 'Pivô B4', 'vereda', circle(-55.912, -13.056, 0.62), 24, true));
  out.push(field('B5', 'Pivô B5', 'vereda', circle(-55.912, -13.071, 0.5), 25, true));
  return out;
}
function field(id: string, name: string, farmId: string, ring: Ring, seed: number, pivot: boolean): Field {
  const c = centroid(ring);
  const planted = new Date(Date.parse('2026-10-14T00:00:00Z') + plantingOffset(c[0], c[1]) * 864e5).toISOString().slice(0, 10);
  return { id, name, farmId, crop: 'Soja', variety: VARS[seed % VARS.length], plantedAt: planted, ring, ha: Math.round(areaHa(ring)), center: centroid(ring), bbox: bbox(ring), pivot };
}
export const FIELDS = mkFields();
export const fieldById = (id: string) => FIELDS.find((f) => f.id === id);

/* ---------- Datas de satélite (Sentinel-2, revisita ~5 dias) ---------- */
export type SatDate = { date: string; cloud: number };
export const SAT_DATES: SatDate[] = (() => {
  const out: SatDate[] = [];
  const start = Date.UTC(2026, 8, 21);
  for (let d = 0; d <= 76; d += 5) {
    const iso = new Date(start + d * 864e5).toISOString().slice(0, 10);
    const cloud = Math.round(fbm(d * 0.37, 3.1, 7, 2) ** 2 * 100); // estação chuvosa: algumas datas nubladas
    out.push({ date: iso, cloud });
  }
  return out;
})();

/** Troca as datas simuladas pelas passagens reais do Sentinel-2 (mesmo array, para quem já o importou). */
export function setSatDates(list: SatDate[]) { if (list.length) SAT_DATES.splice(0, SAT_DATES.length, ...list); }

/** Imagem mais recente com menos de 25% de nuvens (abre o mapa e alimenta o NDVI do score). */
export const lastClear = () => { for (let i = SAT_DATES.length - 1; i >= 0; i--) if (SAT_DATES[i].cloud < 25) return i; return SAT_DATES.length - 1; };

const dayOf = (iso: string) => Math.round(Date.parse(iso + 'T00:00:00Z') / 864e5);

/* ---------- Campos raster (usados pelos tiles e pelo inspetor) ---------- */
export function elevation(lon: number, lat: number) {
  return 380 + 34 * (fbm(lon * 55, lat * 55, 3, 5) - 0.5) * 2 + 6 * (fbm(lon * 400, lat * 400, 4, 2) - 0.5);
}
const lowland = (lon: number, lat: number) => clamp((392 - elevation(lon, lat)) / 40);

export function plantingOffset(lon: number, lat: number) {
  return Math.round((fbm(lon * 70, lat * 70, 11, 1) - 0.5) * 24); // ± ~12 dias entre talhões vizinhos
}

export function ndvi(lon: number, lat: number, iso: string) {
  const d = dayOf(iso) - dayOf('2026-10-14') - plantingOffset(lon, lat);
  const g = d <= 0 ? 0 : 1 / (1 + Math.exp(-(d - 38) / 9));
  const v = fbm(lon * 260, lat * 260, 5, 4);
  const vigor = 0.72 + 0.42 * v + 0.12 * lowland(lon, lat);
  return clamp(0.17 + (0.86 - 0.17) * g * vigor + (fbm(lon * 1400, lat * 1400, 6, 2) - 0.5) * 0.04, 0.05, 0.92);
}
export const ndre = (lon: number, lat: number, iso: string) => clamp(0.62 * ndvi(lon, lat, iso) - 0.06 + (fbm(lon * 500, lat * 500, 8, 3) - 0.5) * 0.05, 0, 0.6);
export function ndmi(lon: number, lat: number, iso: string) {
  const rain = fbm(dayOf(iso) * 0.21, 1.3, 9, 2);
  return clamp(-0.16 + 0.45 * ndvi(lon, lat, iso) + 0.18 * lowland(lon, lat) + 0.12 * (rain - 0.5), -0.25, 0.55);
}
const YEAR = { 2023: -7, 2024: 1.5, 2025: 0 } as Record<number, number>;
export function productivity(lon: number, lat: number, year: number) {
  const v = fbm(lon * 240, lat * 240, 13 + year, 4);
  const swath = Math.sin(lat * 2 * Math.PI / 0.00009) * 1.2; // passadas da colheitadeira (estilo mapa de colheita)
  return clamp(61 + 22 * (v - 0.5) + 7 * lowland(lon, lat) + (YEAR[year] ?? 0) + swath, 30, 85);
}
export function cloudAt(lon: number, lat: number, sd: SatDate) {
  if (sd.cloud < 25) return 0;
  return clamp((fbm(lon * 90 + dayOf(sd.date), lat * 90, 21, 4) - (1 - sd.cloud / 100) * 0.95) * 4);
}

export type IndexId = 'ndvi' | 'ndre' | 'umidade';
export const indexFn = { ndvi, ndre, umidade: ndmi };

/* ---------- Estatística por talhão (o inspetor amostra os mesmos campos que o mapa pinta) ---------- */
export function sampleField(f: Field, fn: (lon: number, lat: number) => number, n = 22) {
  const [a, b, c, d] = f.bbox, vals: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p: LngLat = [a + ((i + 0.5) / n) * (c - a), b + ((j + 0.5) / n) * (d - b)];
    if (pointInRing(p, f.ring)) vals.push(fn(p[0], p[1]));
  }
  vals.sort((x, y) => x - y);
  const mean = vals.reduce((s, x) => s + x, 0) / (vals.length || 1);
  const q = (p: number) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] ?? 0;
  return { mean, p10: q(0.1), p90: q(0.9), vals };
}

/* ---------- Pontos logísticos ---------- */
export const POIS = [
  { id: 'arm-aurora', kind: 'armazem', name: 'Armazém Santa Aurora', at: [-55.7165, -12.5075] as LngLat, capacityPerHour: 4, farmId: 'aurora' },
  { id: 'coop-sorriso', kind: 'terminal', name: 'Terminal da cooperativa · Sorriso', at: [-55.668, -12.548] as LngLat, capacityPerHour: 12, farmId: 'aurora' },
];

/* ---------- Ponte mapa → CRM: os números que o SaaS usa vêm daqui ---------- */
/** Centro e retângulo envolvente da fazenda (lon/lat), usados pelo Agrotech para pedir satélite e clima. */
export function farmGeo(farmId: string) {
  const fs = FIELDS.filter((f) => f.farmId === farmId);
  const b: [number, number, number, number] = [Math.min(...fs.map((f) => f.bbox[0])), Math.min(...fs.map((f) => f.bbox[1])), Math.max(...fs.map((f) => f.bbox[2])), Math.max(...fs.map((f) => f.bbox[3]))];
  return { lat: +((b[1] + b[3]) / 2).toFixed(5), lon: +((b[0] + b[2]) / 2).toFixed(5), bbox: b.map((x) => +x.toFixed(5)) as [number, number, number, number] };
}
export const farmArea = (farmId: string) => FIELDS.filter((f) => f.farmId === farmId).reduce((s, f) => s + f.ha, 0);
/** NDVI médio da fazenda (ponderado por área) na última imagem limpa. */
export function farmNdvi(farmId: string) {
  const d = SAT_DATES[lastClear()].date, fs = FIELDS.filter((f) => f.farmId === farmId);
  return fs.reduce((s, f) => s + sampleField(f, (x, y) => ndvi(x, y, d), 12).mean * f.ha, 0) / farmArea(farmId);
}
/** "NDVI hist. (0–100)" da conta no CRM: NDVI 0,20 → 0 e 0,85 → 100. */
export const farmNdviScore = (farmId: string) => Math.round(Math.max(0, Math.min(1, (farmNdvi(farmId) - 0.2) / 0.65)) * 100);

/** Declividade média (%) da fazenda, medida no MDE do mapa: define mecanização e risco de erosão no score de solo. */
export function farmDeclividade(farmId: string) {
  const fs = FIELDS.filter((f) => f.farmId === farmId), d = 0.0003; // ~33 m
  let soma = 0, n = 0;
  for (const f of fs) for (let i = 0; i < 25; i++) {
    const lon = f.bbox[0] + ((i % 5) + 0.5) / 5 * (f.bbox[2] - f.bbox[0]), lat = f.bbox[1] + (Math.floor(i / 5) + 0.5) / 5 * (f.bbox[3] - f.bbox[1]);
    const dx = (elevation(lon + d, lat) - elevation(lon - d, lat)) / (2 * d * 111320 * Math.cos((lat * Math.PI) / 180));
    const dy = (elevation(lon, lat + d) - elevation(lon, lat - d)) / (2 * d * 110540);
    soma += Math.hypot(dx, dy) * 100; n++;
  }
  return Math.round((soma / n) * 10) / 10;
}
