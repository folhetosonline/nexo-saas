/**
 * Números do modo apresentação, calculados pelos MESMOS motores do app
 * (Agro-Sense, ICP e Consórcio em Ondas) sobre os mesmos dados de exemplo do seed.
 */
import { DEFAULT_WEIGHTS, DIMENSIONS, producerScore, rating, regionalScore, type Dim } from './engines/score';
import { icpFit } from './engines/icp';
import { CONSORCIO_PADRAO, simularConsorcio } from './engines/consorcio';
import { creditoProdutor } from './engines/credito';
import { DEMO_MUNIS, complaintsByTopic, demoProducers } from './demo-data';

export function demoStory() {
  const ranking = DEMO_MUNIS.map(([ibge, name, uf, , , idx]) => {
    const sc = regionalScore(idx as Partial<Record<Dim, number>>, DEFAULT_WEIGHTS)!;
    return { ibge, name, uf, score: sc, rating: rating(sc), idx };
  }).sort((a, b) => b.score - a.score);
  const producers = demoProducers().map((p) => {
    const muni = ranking.find((r) => r.ibge === p.ibge)!;
    const score = producerScore(muni.score, p.own, p.carStatus);
    const credito = creditoProdutor({ agrosense: score, clima: muni.idx.clima, solo: p.solo, areaHa: p.areaHa, carStatus: p.carStatus, necessidades: p.necessidades });
    return { ...p, muni, score, rating: rating(score), credito, fit: icpFit({ type: 'produtor', areaHa: p.areaHa, culture: p.culture, uf: muni.uf, carStatus: p.carStatus }, muni.score) };
  });
  const aurora = producers.find((p) => p.mapFarm === 'aurora')!;
  const pipeline = producers.reduce((s, p) => s + p.value, 0);
  const consorcio = simularConsorcio(CONSORCIO_PADRAO);
  return { ranking, producers, aurora, pipeline, consorcio, premissas: CONSORCIO_PADRAO, complaints: complaintsByTopic(), dimensions: DIMENSIONS, weights: DEFAULT_WEIGHTS };
}
