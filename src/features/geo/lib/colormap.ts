/** Rampas fixas (FieldView/OneSoil): mesma cor = mesmo valor em qualquer data ou talhão. */
export type Ramp = { stops: [number, string][]; min: number; max: number; unit: string; label: string; ticks: number[] };

export const RAMPS = {
  ndvi: { label: 'NDVI', unit: '', min: 0.1, max: 0.9, ticks: [0.2, 0.4, 0.6, 0.8], stops: [[0, '#8C2D19'], [0.25, '#D9682B'], [0.45, '#F2C14E'], [0.62, '#A6D96A'], [0.8, '#3FA34D'], [1, '#155E2B']] },
  ndre: { label: 'NDRE', unit: '', min: 0.05, max: 0.55, ticks: [0.1, 0.2, 0.3, 0.4, 0.5], stops: [[0, '#5B1A3A'], [0.3, '#C2456B'], [0.55, '#F29E6B'], [0.75, '#E9E27A'], [1, '#2E9E6A']] },
  umidade: { label: 'Umidade (NDMI)', unit: '', min: -0.2, max: 0.5, ticks: [-0.1, 0.1, 0.3, 0.5], stops: [[0, '#7A4A1D'], [0.3, '#C9A46A'], [0.55, '#9CD3D0'], [0.8, '#3B8FD9'], [1, '#1B3F8F']] },
  produtividade: { label: 'Produtividade', unit: 'sc/ha', min: 40, max: 80, ticks: [45, 55, 65, 75], stops: [[0, '#C0392B'], [0.25, '#E67E22'], [0.5, '#F4D03F'], [0.75, '#7DC855'], [1, '#1E8449']] },
  relevo: { label: 'Altitude', unit: 'm', min: 340, max: 420, ticks: [350, 370, 390, 410], stops: [[0, '#1F4E5F'], [0.3, '#3E8E7E'], [0.55, '#B9C27A'], [0.8, '#C99A5B'], [1, '#EFE6D8']] },
} satisfies Record<string, Ramp>;
export type RampId = keyof typeof RAMPS;

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const LUT = new Map<string, Uint8ClampedArray>();

/** Tabela de 256 cores por rampa para pintar pixels rápido. */
export function lut(id: RampId) {
  let t = LUT.get(id);
  if (t) return t;
  const r = RAMPS[id]; t = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const x = i / 255; let k = 0;
    while (k < r.stops.length - 2 && x > r.stops[k + 1][0]) k++;
    const [a, ca] = r.stops[k], [b, cb] = r.stops[k + 1], u = (x - a) / (b - a || 1);
    const A = hex(ca), B = hex(cb);
    for (let c = 0; c < 3; c++) t[i * 3 + c] = A[c] + (B[c] - A[c]) * Math.max(0, Math.min(1, u));
  }
  LUT.set(id, t); return t;
}

export const cssGradient = (id: RampId) => `linear-gradient(90deg, ${RAMPS[id].stops.map(([p, c]) => `${c} ${p * 100}%`).join(', ')})`;
export function colorAt(id: RampId, v: number) {
  const r = RAMPS[id], t = lut(id), i = Math.round(Math.max(0, Math.min(1, (v - r.min) / (r.max - r.min))) * 255) * 3;
  return `rgb(${t[i]},${t[i + 1]},${t[i + 2]})`;
}
