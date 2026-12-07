import { http } from '../http';
import { normalize } from '../engines/score';
import type { IndexValue, Muni } from './types';

/** Open-Meteo (reanálise ERA5, sem chave): chuva dos últimos 90 dias contra a média dos mesmos 90 dias nos 5 anos anteriores. */
export async function indiceClima(m: Muni): Promise<IndexValue | null> {
  if (m.lat == null || m.lon == null) return null;
  const end = new Date(Date.now() - 6 * 864e5); // ERA5 tem ~5 dias de atraso
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const sumRange = async (yearsBack: number) => {
    const e = new Date(end); e.setFullYear(e.getFullYear() - yearsBack);
    const s = new Date(e.getTime() - 89 * 864e5);
    const r = await http<{ daily: { precipitation_sum: (number | null)[] } }>(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${m.lat}&longitude=${m.lon}&start_date=${iso(s)}&end_date=${iso(e)}&daily=precipitation_sum&timezone=America%2FSao_Paulo`,
    );
    return r.daily.precipitation_sum.reduce<number>((a, x) => a + (x ?? 0), 0);
  };
  const atual = await sumRange(0);
  const hist = await Promise.all([1, 2, 3, 4, 5].map(sumRange));
  const media = hist.reduce((a, b) => a + b, 0) / hist.length;
  const anomalia = media ? (atual - media) / media : 0; // -0,5 = 50% abaixo da média
  // Penaliza seca e excesso: 0 de anomalia = 100; ±60% = 0
  const value = normalize(Math.abs(anomalia), 0, 0.6, true);
  return { dimension: 'clima', value, raw: { atualMm: Math.round(atual), mediaMm: Math.round(media), anomalia }, source: 'Open-Meteo ERA5', refDate: iso(end) };
}
