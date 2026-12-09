/**
 * Fonte ÚNICA dos dados de exemplo da NEXO. O seed (`npm run db:seed -- --demo`) grava isto no banco
 * e o modo apresentação do mapa lê daqui, então os números da demo e do app são sempre os mesmos.
 * Tudo aqui é marcado como exemplo (isSample) e é substituído por dados reais pelos crons.
 */
import { farmArea, farmDeclividade, farmGeo, farmNdviScore } from '../features/geo/lib/data';
import type { CategoriaId, Solo } from './engines/credito';

export type Dims = { comex: number; endiv: number; inad: number; sat: number; clima: number; jur: number };
/** Municípios-foco do ICP: [IBGE, nome, UF, lat, lon, índices de exemplo 0–100]. */
export const DEMO_MUNIS: [number, string, string, number, number, Dims][] = [
  [5107925, 'Sorriso', 'MT', -12.545, -55.711, { comex: 88, endiv: 62, inad: 74, sat: 90, clima: 78, jur: 70 }],
  [5105259, 'Lucas do Rio Verde', 'MT', -13.05, -55.911, { comex: 84, endiv: 60, inad: 71, sat: 87, clima: 76, jur: 68 }],
  [5218805, 'Rio Verde', 'GO', -17.792, -50.919, { comex: 80, endiv: 58, inad: 66, sat: 84, clima: 72, jur: 61 }],
  [2919553, 'Luís Eduardo Magalhães', 'BA', -12.096, -45.786, { comex: 76, endiv: 50, inad: 57, sat: 79, clima: 60, jur: 52 }],
  [2101400, 'Balsas', 'MA', -7.532, -46.035, { comex: 64, endiv: 55, inad: 61, sat: 71, clima: 52, jur: 63 }],
  [4104808, 'Cascavel', 'PR', -24.956, -53.455, { comex: 70, endiv: 71, inad: 82, sat: 77, clima: 69, jur: 80 }],
  [5003702, 'Dourados', 'MS', -22.221, -54.806, { comex: 68, endiv: 60, inad: 70, sat: 73, clima: 58, jur: 72 }],
  [5107875, 'Sapezal', 'MT', -13.542, -58.814, { comex: 85, endiv: 47, inad: 51, sat: 86, clima: 75, jur: 44 }],
  [2211209, 'Uruçuí', 'PI', -7.229, -44.556, { comex: 58, endiv: 52, inad: 55, sat: 66, clima: 48, jur: 59 }],
  [5206206, 'Cristalina', 'GO', -16.768, -47.613, { comex: 66, endiv: 63, inad: 72, sat: 81, clima: 64, jur: 69 }],
  [5107040, 'Primavera do Leste', 'MT', -15.56, -54.296, { comex: 79, endiv: 44, inad: 48, sat: 80, clima: 70, jur: 41 }],
];

export type DemoProducer = { name: string; ibge: number; culture: string; areaHa: number; carStatus: string; stage: string; own: { ndvi: number; div: number; jur: number }; note: string; value: number; solo: Solo; necessidades: CategoriaId[]; mapFarm?: string; geo?: ReturnType<typeof farmGeo> };
/** Produtores de exemplo. As duas fazendas que existem no mapa tiram área e NDVI do próprio mapa. */
export const demoProducers = (): DemoProducer[] => [
  { name: 'Agropecuária Santa Aurora (exemplo)', ibge: 5107925, culture: 'Soja/milho', areaHa: farmArea('aurora'), carStatus: 'ativo', stage: 'proposta', own: { ndvi: farmNdviScore('aurora'), div: 70, jur: 90 }, note: 'Comentou sobre corte do Moderfrota em post de cooperativa', value: 3_000_000, solo: { classe: 'Latossolo Vermelho-Amarelo', declivPct: farmDeclividade('aurora'), consolidadaPct: 97 }, necessidades: ['maquinario', 'silos', 'frota'], mapFarm: 'aurora', geo: farmGeo('aurora') },
  { name: 'Fazenda Boa Vereda (exemplo)', ibge: 5105259, culture: 'Soja/milho', areaHa: farmArea('vereda'), carStatus: 'ativo', stage: 'qualificada', own: { ndvi: farmNdviScore('vereda'), div: 66, jur: 85 }, note: 'Procura silo e colheitadeira para a safra 27/28', value: 2_000_000, solo: { classe: 'Latossolo Vermelho', declivPct: farmDeclividade('vereda'), consolidadaPct: 94 }, necessidades: ['silos', 'maquinario', 'armazem'], mapFarm: 'vereda', geo: farmGeo('vereda') },
  { name: 'Grupo Chapadão Verde (exemplo)', ibge: 2919553, culture: 'Algodão', areaHa: 2900, carStatus: 'ativo', stage: 'pesquisa', own: { ndvi: 77, div: 48, jur: 70 }, note: 'Reclamou de exigência de hipoteca em vídeo público', value: 0, solo: { classe: 'Latossolo Amarelo', declivPct: 1.8, consolidadaPct: 91 }, necessidades: ['maquinario', 'aviao', 'armazem', 'frota', 'energia'] },
  { name: 'Sítio Três Irmãos (exemplo)', ibge: 4104808, culture: 'Soja/milho', areaHa: 420, carStatus: 'ativo', stage: 'qualificada', own: { ndvi: 84, div: 78, jur: 95 }, note: 'Pediu simulação de trator na feira', value: 1_000_000, solo: { classe: 'Latossolo Vermelho', declivPct: 5.5, consolidadaPct: 99 }, necessidades: ['maquinario'] },
  { name: 'Agrícola Serra do Balsas (exemplo)', ibge: 2101400, culture: 'Soja/milho', areaHa: 1800, carStatus: 'pendente', stage: 'pesquisa', own: { ndvi: 70, div: 55, jur: 64 }, note: 'CAR pendente de análise', value: 0, solo: { classe: 'Neossolo Quartzarênico', declivPct: 3.2, consolidadaPct: 68 }, necessidades: ['reforma', 'pavimentacao'] },
  { name: 'Fazenda Planalto Cristal (exemplo)', ibge: 5206206, culture: 'Soja/milho', areaHa: 780, carStatus: 'ativo', stage: 'ganha', own: { ndvi: 83, div: 74, jur: 92 }, note: 'Pivô novo, precisa de pulverizador', value: 1_000_000, solo: { classe: 'Latossolo Vermelho-Amarelo', declivPct: 4.1, consolidadaPct: 95 }, necessidades: ['maquinario', 'irrigacao'] },
];

export const DEMO_INSTITUTIONS: [string, number, number, string, number][] = [
  ['Cooperativa de crédito do Centro-Oeste (exemplo)', 5107925, 2400, 'proposta', 216000],
  ['FIDC agro, gestora independente (exemplo)', 2919553, 900, 'qualificada', 120000],
  ['Securitizadora de CRA (exemplo)', 5218805, 1500, 'pesquisa', 0],
];

/** Sinais de social listening de exemplo: [conector, texto, tópico, comentários, sentimento]. */
export const DEMO_SIGNALS: [string, string, string, number, 'positivo' | 'negativo' | 'neutro' | 'revisar'][] = [
  ['rss', 'Produtores relatam fila no Moderfrota e exigência de hipoteca para máquinas da safra 27/28.', 'Moderfrota', 84, 'negativo'],
  ['rss', 'Novos pedidos de recuperação judicial de produtores no leste de MT; credores discutem renegociação.', 'recuperação judicial produtor', 41, 'negativo'],
  ['youtube', 'Consórcio sem hipoteca da terra faz sentido para quem tem pivô e precisa renovar frota.', 'consórcio agro', 23, 'positivo'],
  ['youtube', 'Comentários pedindo alternativas ao financiamento bancário para colheitadeira.', 'crédito rural', 56, 'revisar'],
  ['youtube', 'Banco pediu a matrícula da fazenda em garantia para financiar um trator de R$ 900 mil.', 'hipoteca da terra', 112, 'negativo'],
  ['reddit', 'Juro do custeio fora do Plano Safra passou de 15% ao ano; margem da soja não fecha.', 'juros do crédito rural', 67, 'negativo'],
  ['rss', 'Linha equalizada esgotou em poucas semanas; produtor médio fica para o crédito livre.', 'juros do crédito rural', 38, 'negativo'],
  ['youtube', 'Liberação do crédito demorou 90 dias e a máquina chegou depois da janela de plantio.', 'prazo de liberação', 49, 'negativo'],
  ['reddit', 'Alguém já usou consórcio para silo? Parcela sem juros compostos parece boa, mas e a contemplação?', 'consórcio agro', 31, 'revisar'],
  ['rss', 'Cooperativas ampliam crédito com dados de satélite para reduzir exigência de garantia real.', 'crédito com dado de campo', 18, 'positivo'],
];

/** Agrupa os sinais por tema de reclamação, como a tela de Social Listening. */
export function complaintsByTopic() {
  const m = new Map<string, { topic: string; posts: number; comments: number; neg: number }>();
  for (const [, , topic, comments, sentiment] of DEMO_SIGNALS) {
    const key = topic.startsWith('juros') ? 'juros do crédito rural' : topic;
    const r = m.get(key) ?? { topic: key, posts: 0, comments: 0, neg: 0 };
    r.posts++; r.comments += comments; if (sentiment === 'negativo') r.neg++;
    m.set(key, r);
  }
  return [...m.values()].sort((a, b) => b.comments - a.comments);
}
