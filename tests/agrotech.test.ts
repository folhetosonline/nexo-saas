import { describe, expect, it } from 'vitest';
import { ajuste, et0Hargreaves, inclinacao, montarDossie, safras } from '@/lib/agrotech/engine';
import { climaExemplo, ndviExemplo, produtividadeExemplo } from '@/lib/agrotech/sample';
import type { DiaClima } from '@/lib/agrotech/types';

const dossie = () => montarDossie({
  local: { lat: -12.52, lon: -55.74, nome: 'Teste' },
  clima: climaExemplo('2019-09-01', '2026-12-03'), ndvi: ndviExemplo('2019-09-01', '2026-12-03'), prod: produtividadeExemplo(),
  fontes: [], exemplo: true, agora: new Date('2026-12-09T12:00:00Z'),
});

describe('agrotech', () => {
  it('ET0 de Hargreaves fica entre 3 e 7 mm/dia no verão de MT', () => {
    const v = et0Hargreaves(-12.5, '2025-01-15', 31, 21);
    expect(v).toBeGreaterThan(3); expect(v).toBeLessThan(7);
  });

  it('conta o veranico como maior sequência de dias com menos de 2 mm entre dez e fev', () => {
    const dias: DiaClima[] = [];
    for (let t = Date.parse('2022-09-01'); t <= Date.parse('2023-04-30'); t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10);
      const seco = d >= '2023-01-10' && d <= '2023-01-27';
      dias.push({ d, chuva: seco ? 0.5 : 8, tmax: 32, tmin: 21, et0: 4, rad: null });
    }
    const [s] = safras(dias, [], [], -12.5);
    expect(s.safra).toBe('2022/23');
    expect(s.veranicoMax).toBe(18);
    expect(s.parcial).toBe(false);
  });

  it('ajuste linear recupera a reta e exige 4 pares', () => {
    expect(ajuste([[0.8, 55], [0.9, 65], [0.85, 60]])).toBeNull();
    const a = ajuste([[0.8, 55], [0.9, 65], [0.85, 60], [0.82, 57]])!;
    expect(a.b).toBeCloseTo(100, 0); expect(a.r).toBeCloseTo(1, 2);
    expect(inclinacao([1, 2, 3, 4])).toBeCloseTo(1);
  });

  it('monta o dossiê de exemplo com 5+ anos, score e alertas coerentes', () => {
    const d = dossie();
    expect(d.periodo.anos).toBeGreaterThanOrEqual(5);
    const fechadas = d.safras.filter((s) => !s.parcial);
    expect(fechadas.length).toBeGreaterThanOrEqual(6);
    const s2324 = d.safras.find((s) => s.safra === '2023/24')!;
    expect(s2324.veranicoMax).toBeGreaterThanOrEqual(15);
    expect(d.score.total).toBeGreaterThan(0); expect(d.score.total).toBeLessThanOrEqual(100);
    expect(d.safras.at(-1)!.parcial).toBe(true);
    expect(d.alertas.some((a) => a.texto.includes('2026/27'))).toBe(true);
    expect(d.chuvaMensal).toHaveLength(12);
    expect(d.exemplo).toBe(true);
  });
});
