/** Agro-Sense (Módulo 2): índice regional por dimensão e rating do produtor. */
export const DIMENSIONS = [
  { id: 'comex', label: 'Comércio exterior', source: 'ComexStat/MDIC' },
  { id: 'endiv', label: 'Endividamento', source: 'BCB SICOR' },
  { id: 'inad', label: 'Inadimplência', source: 'BCB SGS / SCR agregado' },
  { id: 'sat', label: 'Satélite (NDVI)', source: 'Embrapa SATVeg / Sentinel-2' },
  { id: 'clima', label: 'Clima', source: 'Open-Meteo / INMET / ZARC' },
  { id: 'jur', label: 'Jurídico', source: 'DataJud (CNJ)' },
] as const;
export type Dim = (typeof DIMENSIONS)[number]['id'];
export const DEFAULT_WEIGHTS: Record<Dim, number> = { comex: 15, endiv: 20, inad: 25, sat: 20, clima: 10, jur: 10 };

export function regionalScore(idx: Partial<Record<Dim, number>>, w: Record<string, number> = DEFAULT_WEIGHTS) {
  let sum = 0, tw = 0;
  for (const d of DIMENSIONS) {
    const v = idx[d.id];
    if (v == null) continue; // dimensão sem dado não pesa
    sum += v * (w[d.id] ?? 0); tw += w[d.id] ?? 0;
  }
  return tw ? sum / tw : null;
}

export function producerScore(regional: number | null, own?: { ndvi?: number; div?: number; jur?: number } | null, carStatus?: string | null) {
  const r = regional ?? 50;
  if (!own || own.ndvi == null) return r - (carStatus === 'pendente' || carStatus === 'cancelado' ? 12 : 0);
  const o = 0.4 * (own.ndvi ?? 50) + 0.35 * (own.div ?? 50) + 0.25 * (own.jur ?? 50);
  return 0.4 * r + 0.6 * o - (carStatus === 'pendente' || carStatus === 'cancelado' ? 12 : 0);
}

export const rating = (s: number) => (s >= 80 ? 'A' : s >= 68 ? 'B' : s >= 55 ? 'C' : s >= 42 ? 'D' : 'E');

/** Normaliza um valor bruto para 0–100 entre limites (invert = maior bruto é pior). */
export function normalize(v: number, min: number, max: number, invert = false) {
  const x = Math.max(0, Math.min(1, (v - min) / (max - min || 1)));
  return Math.round((invert ? 1 - x : x) * 100);
}
