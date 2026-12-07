import { describe, expect, it } from 'vitest';
import { CONSORCIO_PADRAO, simularConsorcio } from '@/lib/engines/consorcio';
import { normalize, producerScore, rating, regionalScore } from '@/lib/engines/score';
import { icpFit } from '@/lib/engines/icp';
import { classify } from '@/lib/engines/sentiment';

describe('consórcio', () => {
  it('reproduz a parcela da planilha: R$ 1 Mi, 100 meses, 16% + 2% = R$ 11.800', () => {
    const r = simularConsorcio(CONSORCIO_PADRAO);
    expect(r.parcelaMensal).toBe(11800);
    expect(r.parcelaAnual).toBe(141600);
    expect(r.picoMensal).toBe(35400);
  });
  it('consórcio exige menos hectares que financiamento a 12,5%', () => {
    const r = simularConsorcio(CONSORCIO_PADRAO);
    expect(r.esforcoHaAno.consorcio).toBeLessThan(r.esforcoHaAno.financiamento);
    expect(r.reducaoEsforco).toBeGreaterThan(0.2);
  });
});

describe('score', () => {
  it('ignora dimensões sem dado no peso', () => {
    expect(regionalScore({ comex: 80 })).toBe(80);
    expect(regionalScore({})).toBeNull();
  });
  it('penaliza CAR pendente e classifica', () => {
    const a = producerScore(70, { ndvi: 80, div: 70, jur: 90 }, 'ativo');
    const b = producerScore(70, { ndvi: 80, div: 70, jur: 90 }, 'pendente');
    expect(a - b).toBe(12);
    expect(rating(81)).toBe('A');
    expect(rating(41)).toBe('E');
  });
  it('normaliza e inverte', () => {
    expect(normalize(4, 0, 8, true)).toBe(50);
    expect(normalize(100, 0, 8)).toBe(100);
  });
});

describe('ICP e sentimento', () => {
  it('produtor no ICP pontua alto', () => {
    expect(icpFit({ type: 'produtor', areaHa: 1200, culture: 'Soja/milho', uf: 'MT', carStatus: 'ativo' }, 80)).toBe(96);
    expect(icpFit({ type: 'produtor', areaHa: 50, culture: 'Café', uf: 'ES', carStatus: 'pendente' }, 50)).toBe(20);
  });
  it('classifica PT-BR do domínio', () => {
    expect(classify('Fila no Moderfrota e juros alto, absurdo').sentiment).toBe('negativo');
    expect(classify('Funcionou, recomendo, ótimo').sentiment).toBe('positivo');
    expect(classify('Reunião amanhã às 10h').sentiment).toBe('revisar');
  });
});
