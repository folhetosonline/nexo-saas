import { describe, expect, it } from 'vitest';
import { creditoProdutor, scoreSolo } from '@/lib/engines/credito';
import { demoStory } from '@/lib/demo-story';

const base = { agrosense: 74, clima: 78, solo: { classe: 'Latossolo Vermelho', declivPct: 2, consolidadaPct: 95 }, areaHa: 1200, carStatus: 'ativo' };
describe('crédito em ondas', () => {
  it('score é 60/20/20 e o teto cabe na capacidade de pagamento', () => {
    const c = creditoProdutor(base);
    expect(c.score).toBeCloseTo(0.6 * 74 + 0.2 * 78 + 0.2 * scoreSolo(base.solo).total, 6);
    expect(c.ondas.length * c.parcelaAnualPorOnda).toBeLessThanOrEqual(c.capacidadeAnual);
    expect(c.ondas[0].status).toBe('liberada');
    expect(c.ondas.slice(1).every((o) => o.status === 'condicionada')).toBe(true);
  });
  it('CAR pendente bloqueia todas as ondas', () => {
    const c = creditoProdutor({ ...base, carStatus: 'pendente' });
    expect(c.liberadoAgora).toBe(0);
    expect(c.motivo).toMatch(/CAR/);
  });
  it('solo arenoso e declivoso pontua menos', () => {
    expect(scoreSolo({ classe: 'Neossolo Quartzarênico', declivPct: 10, consolidadaPct: 60 }).total).toBeLessThan(scoreSolo(base.solo).total);
  });
  it('propostas do pipeline de exemplo ficam dentro do teto', () => {
    for (const p of demoStory().producers) expect(p.value).toBeLessThanOrEqual(p.credito.teto);
  });
});
