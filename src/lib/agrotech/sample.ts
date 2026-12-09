import type { DiaClima, PontoNdvi, Produtividade } from './types';

/**
 * Séries de EXEMPLO para o modo demonstração e para a prévia sem rede. Determinísticas (mesma semente = mesmos
 * números) e com a forma do clima do médio-norte de MT: chuvas de outubro a abril, seca de junho a agosto.
 * Nunca são mostradas como dado real: o dossiê sai com exemplo = true.
 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const CHUVA_MES = [260, 230, 220, 110, 35, 8, 4, 10, 45, 130, 200, 255]; // mm, jan..dez
const TMAX_MES = [30.8, 30.9, 31.0, 31.4, 31.6, 31.9, 32.6, 34.4, 34.6, 33.1, 31.6, 30.9];
const AMPL = [9.5, 9.3, 9.5, 10.8, 13.0, 15.0, 16.5, 16.5, 13.8, 11.2, 10.0, 9.5];

export function climaExemplo(inicio: string, fim: string, seed = 7): DiaClima[] {
  const r = rng(seed), out: DiaClima[] = [];
  // Um veranico forte em 2023/24 (El Niño) e um início de chuvas atrasado na safra mais recente
  const veranico = (d: string) => (d >= '2024-01-08' && d <= '2024-01-27') || (d >= '2020-02-02' && d <= '2020-02-14');
  const atraso = (d: string) => (d >= '2026-09-15' && d <= '2026-10-16') || (d >= '2023-09-15' && d <= '2023-10-15');
  for (let t = Date.parse(inicio); t <= Date.parse(fim); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10), m = +d.slice(5, 7) - 1;
    const pDia = CHUVA_MES[m] / 30;
    const chove = r() < Math.min(0.85, pDia / 11 + 0.05);
    let chuva = chove ? -Math.log(1 - r()) * Math.max(2, pDia / Math.min(0.85, pDia / 11 + 0.05)) * 1.35 : 0;
    if (veranico(d) || atraso(d)) chuva = r() < 0.08 ? r() * 1.5 : 0;
    const quente = veranico(d) ? 4.2 : 0;
    const tmax = TMAX_MES[m] + quente + (r() - 0.5) * 3 - (chuva > 10 ? 1.5 : 0);
    out.push({ d, chuva: Math.round(chuva * 10) / 10, tmax: Math.round(tmax * 10) / 10, tmin: Math.round((tmax - AMPL[m] + (r() - 0.5) * 2) * 10) / 10, et0: null, rad: null });
  }
  return out;
}

/** NDVI de 16 em 16 dias: soja de out a fev, milho safrinha de fev a jun, palha e solo na seca. */
export function ndviExemplo(inicio: string, fim: string, seed = 11): PontoNdvi[] {
  const r = rng(seed), out: PontoNdvi[] = [];
  const picoSafra: Record<number, number> = { 2019: 0.83, 2020: 0.85, 2021: 0.86, 2022: 0.87, 2023: 0.79, 2024: 0.86, 2025: 0.88, 2026: 0.84 };
  for (let t = Date.parse(inicio); t <= Date.parse(fim); t += 16 * 864e5) {
    const dt = new Date(t), d = dt.toISOString().slice(0, 10);
    const m = dt.getUTCMonth() + dt.getUTCDate() / 31; // 0..12
    const ySafra = m >= 8 ? dt.getUTCFullYear() : dt.getUTCFullYear() - 1;
    const pico = picoSafra[ySafra] ?? 0.85;
    // soja: sobe em nov, pico no fim de dez/jan, colhida em fev
    const tS = m >= 8 ? m - 12 : m; // dez = -1, jan = 0
    const soja = pico * Math.exp(-((tS + 0.15) ** 2) / 0.9);
    const milho = 0.72 * Math.exp(-((m - 3.6) ** 2) / 1.1);
    const v = Math.max(0.22 + (m > 5 && m < 9 ? -0.02 : 0), soja, milho) + (r() - 0.5) * 0.03;
    out.push({ d, ndvi: Math.round(v * 1000) / 1000 });
  }
  return out;
}

/** Rendimento de soja e milho em kg/ha, na ordem de grandeza de Sorriso/MT (IBGE PAM). */
export function produtividadeExemplo(): Produtividade[] {
  const soja: Record<number, number> = { 2019: 3420, 2020: 3540, 2021: 3600, 2022: 3660, 2023: 3720, 2024: 3180, 2025: 3780 };
  const milho: Record<number, number> = { 2019: 6300, 2020: 6420, 2021: 5700, 2022: 6600, 2023: 6900, 2024: 6000, 2025: 7020 };
  return [
    ...Object.entries(soja).map(([ano, kgHa]) => ({ ano: +ano, cultura: 'soja' as const, kgHa })),
    ...Object.entries(milho).map(([ano, kgHa]) => ({ ano: +ano, cultura: 'milho' as const, kgHa })),
  ];
}
