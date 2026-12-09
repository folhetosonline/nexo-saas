/**
 * Carteira de demonstração da Meridiandata: amplia os dados de exemplo de demo-data.ts (que continuam a fonte
 * do mapa e da apresentação) com mais produtores, vendedores, histórico de contratos e achados de social listening.
 * Tudo é fictício e marcado como exemplo, EXCETO os achados de LISTENING_REAL: são notícias reais, com link,
 * data e números conferidos na fonte, ligados aos clientes fictícios só como contexto comercial.
 */
import { CATEGORIAS, type CategoriaId } from './engines/credito';
import { DEMO_INSTITUTIONS, demoProducers, type DemoProducer } from './demo-data';

export const VENDEDORES = [
  { nome: 'Carla Mendes (exemplo)', email: 'carla.mendes.exemplo@meridiandata.app', regiao: 'MT' },
  { nome: 'Rafael Tavares (exemplo)', email: 'rafael.tavares.exemplo@meridiandata.app', regiao: 'GO/MS' },
  { nome: 'Juliana Prado (exemplo)', email: 'juliana.prado.exemplo@meridiandata.app', regiao: 'MATOPIBA' },
  { nome: 'Marcos Lemes (exemplo)', email: 'marcos.lemes.exemplo@meridiandata.app', regiao: 'PR' },
] as const;

/** Qual vendedor atende cada UF. */
export const vendedorDaUf = (uf: string) => ({ MT: 0, GO: 1, MS: 1, BA: 2, MA: 2, PI: 2, TO: 2, PR: 3 } as Record<string, number>)[uf] ?? 0;

type Extra = Omit<DemoProducer, 'mapFarm' | 'geo'>;
/** Produtores adicionais (não aparecem no tour do mapa, só na carteira). */
export const EXTRA_PRODUCERS: Extra[] = [
  { name: 'Fazenda Rio Teles Pires (exemplo)', ibge: 5107925, culture: 'Soja/milho', areaHa: 2400, carStatus: 'ativo', stage: 'ganha', own: { ndvi: 86, div: 72, jur: 88 }, note: 'Fechou duas cartas de maquinário para a safra 26/27', value: 2_000_000, solo: { classe: 'Latossolo Vermelho-Amarelo', declivPct: 2.1, consolidadaPct: 96 }, necessidades: ['maquinario', 'frota'] },
  { name: 'Agropecuária Vale do Verde (exemplo)', ibge: 5105259, culture: 'Soja/milho', areaHa: 1350, carStatus: 'ativo', stage: 'proposta', own: { ndvi: 81, div: 69, jur: 90 }, note: 'Quer armazém para escapar do frete de pico', value: 2_000_000, solo: { classe: 'Latossolo Vermelho', declivPct: 2.6, consolidadaPct: 93 }, necessidades: ['armazem', 'silos'] },
  { name: 'Fazenda Sapezal Grande (exemplo)', ibge: 5107875, culture: 'Algodão/soja', areaHa: 2950, carStatus: 'ativo', stage: 'qualificada', own: { ndvi: 82, div: 52, jur: 60 }, note: 'Endividamento alto, pede carta para avião agrícola', value: 1_000_000, solo: { classe: 'Latossolo Vermelho-Amarelo', declivPct: 1.5, consolidadaPct: 92 }, necessidades: ['aviao', 'maquinario'] },
  { name: 'Agrícola Primavera Alta (exemplo)', ibge: 5107040, culture: 'Soja/algodão', areaHa: 1900, carStatus: 'ativo', stage: 'perdida', own: { ndvi: 78, div: 45, jur: 52 }, note: 'Optou por CPR com a trading', value: 1_000_000, solo: { classe: 'Latossolo Vermelho', declivPct: 3.0, consolidadaPct: 90 }, necessidades: ['silos'] },
  { name: 'Fazenda Lagoa do Sol (exemplo)', ibge: 5218805, culture: 'Soja/milho', areaHa: 1100, carStatus: 'ativo', stage: 'ganha', own: { ndvi: 85, div: 75, jur: 93 }, note: 'Usina solar para secador e pivô', value: 1_000_000, solo: { classe: 'Latossolo Vermelho', declivPct: 3.8, consolidadaPct: 97 }, necessidades: ['energia', 'irrigacao'] },
  { name: 'Grupo Rio Verde Sementes (exemplo)', ibge: 5218805, culture: 'Sementes de soja', areaHa: 2600, carStatus: 'ativo', stage: 'proposta', own: { ndvi: 87, div: 64, jur: 84 }, note: 'Frota própria de entrega de sementes', value: 3_000_000, solo: { classe: 'Latossolo Vermelho', declivPct: 2.9, consolidadaPct: 98 }, necessidades: ['frota', 'armazem', 'maquinario'] },
  { name: 'Fazenda Cristalina Irrigada (exemplo)', ibge: 5206206, culture: 'Feijão/milho irrigado', areaHa: 650, carStatus: 'ativo', stage: 'qualificada', own: { ndvi: 88, div: 71, jur: 91 }, note: 'Dois pivôs novos para 2027', value: 1_000_000, solo: { classe: 'Latossolo Vermelho-Amarelo', declivPct: 4.4, consolidadaPct: 96 }, necessidades: ['irrigacao', 'energia'] },
  { name: 'Agropecuária Dourados Sul (exemplo)', ibge: 5003702, culture: 'Soja/milho safrinha', areaHa: 980, carStatus: 'ativo', stage: 'ganha', own: { ndvi: 80, div: 68, jur: 86 }, note: 'Comprou plantadeira e caminhão por consórcio', value: 2_000_000, solo: { classe: 'Latossolo Vermelho', declivPct: 3.3, consolidadaPct: 95 }, necessidades: ['maquinario', 'frota'] },
  { name: 'Sítio Bela Cascavel (exemplo)', ibge: 4104808, culture: 'Soja/trigo', areaHa: 310, carStatus: 'ativo', stage: 'ganha', own: { ndvi: 83, div: 80, jur: 96 }, note: 'Reforma do barracão e trator de 120 cv', value: 1_000_000, solo: { classe: 'Nitossolo', declivPct: 6.1, consolidadaPct: 99 }, necessidades: ['reforma', 'maquinario'] },
  { name: 'Fazenda Horizonte LEM (exemplo)', ibge: 2919553, culture: 'Soja/algodão', areaHa: 2750, carStatus: 'ativo', stage: 'proposta', own: { ndvi: 79, div: 58, jur: 74 }, note: 'Pavimentação de pátio e armazém graneleiro', value: 2_000_000, solo: { classe: 'Latossolo Amarelo', declivPct: 1.6, consolidadaPct: 90 }, necessidades: ['armazem', 'pavimentacao'] },
  { name: 'Agrícola Uruçuí Novo (exemplo)', ibge: 2211209, culture: 'Soja/milho', areaHa: 2100, carStatus: 'pendente', stage: 'pesquisa', own: { ndvi: 68, div: 50, jur: 58 }, note: 'Abertura de área recente: aguardar CAR', value: 0, solo: { classe: 'Neossolo Quartzarênico', declivPct: 2.4, consolidadaPct: 61 }, necessidades: ['reforma', 'silos'] },
  { name: 'Fazenda Gerais de Balsas (exemplo)', ibge: 2101400, culture: 'Soja', areaHa: 1500, carStatus: 'ativo', stage: 'qualificada', own: { ndvi: 74, div: 60, jur: 70 }, note: 'Safra (insumos) via consórcio para fugir do custeio caro', value: 1_000_000, solo: { classe: 'Latossolo Amarelo', declivPct: 2.2, consolidadaPct: 84 }, necessidades: ['safra', 'maquinario'] },
];

/** Todos os produtores da carteira: os seis do mapa (mesmos números) + os adicionais. */
export const carteiraProducers = () => [...demoProducers(), ...EXTRA_PRODUCERS];
export const carteiraInstitutions = DEMO_INSTITUTIONS;

/** Decisores fictícios por conta (e-mails em domínio .invalid, que não existe; telefones na faixa fictícia 90000-0xxx). */
const NOMES = ['Antônio Bertolini', 'Luciana Zanatta', 'Pedro Schneider', 'Mariana Kuhn', 'Roberto Vieira', 'Patrícia Lorenzi', 'Eduardo Fachin', 'Sandra Moretti', 'Gustavo Rech', 'Fernanda Dalla Costa', 'Alexandre Pivetta', 'Cláudia Bonato', 'Henrique Maggioni', 'Tatiane Basso', 'Leandro Toledo', 'Renata Scheffer', 'Diego Arantes', 'Viviane Kirsch', 'Fábio Andreatta', 'Simone Rigo', 'Otávio Mattos'];
const CARGOS = ['Proprietário', 'Diretora financeira', 'Gerente agrícola', 'Sócia administradora', 'Controller'];
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
const fone = (n: number) => `+55 65 90000-${String(n).padStart(4, '0')}`;
export function decisores(i: number) {
  const a = NOMES[i % NOMES.length], b = NOMES[(i * 7 + 3) % NOMES.length];
  return [
    { name: `${a} (exemplo)`, role: CARGOS[i % CARGOS.length], email: `${slug(a)}@exemplo.invalid`, phone: fone(i * 2 + 1), whatsappOptIn: i % 3 !== 0 },
    ...(i % 2 === 0 ? [{ name: `${b} (exemplo)`, role: CARGOS[(i + 2) % CARGOS.length], email: `${slug(b)}@exemplo.invalid`, phone: fone(i * 2 + 2), whatsappOptIn: false }] : []),
  ];
}

/** Gerador determinístico: os mesmos números a cada seed. */
function prng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

export type Contrato = { data: string; categoria: CategoriaId; produto: 'consorcio' | 'agro-sense'; carta: number; valor: number; receitaAdm: number; vendedor: string; status: 'contemplada' | 'ativa' | 'quitada' };
/**
 * Histórico de contratos fechados (jan/2025 a nov/2026) por conta. Produtores compram cartas nas categorias de que
 * precisam; instituições assinam o Agro-Sense (licença anual). Receita = taxa de administração de 16% (consórcio).
 */
export function historico(i: number, p: { type: 'produtor' | 'instituicao'; areaHa: number; necessidades?: CategoriaId[]; uf: string; stage: string; anual?: number }): Contrato[] {
  const r = prng(1000 + i * 97);
  const vend = VENDEDORES[vendedorDaUf(p.uf)].nome;
  const mes = (k: number) => { const d = new Date(Date.UTC(2025, 0, 1)); d.setUTCMonth(k); return d.toISOString().slice(0, 10); };
  if (p.type === 'instituicao') {
    if (!p.anual) return [];
    return [{ data: mes(2 + Math.floor(r() * 6)), categoria: 'safra', produto: 'agro-sense', carta: 0, valor: p.anual, receitaAdm: p.anual, vendedor: vend, status: 'ativa' }];
  }
  if (p.stage === 'pesquisa') return [];
  const n = p.stage === 'perdida' ? 1 : p.areaHa > 2000 ? 4 : p.areaHa > 900 ? 3 : 2;
  const cats = [...(p.necessidades ?? []), 'maquinario', 'frota', 'silos'] as CategoriaId[];
  return Array.from({ length: n }, (_, k) => {
    const categoria = cats[k % cats.length];
    const carta = [250_000, 500_000, 750_000, 1_000_000][Math.min(3, Math.floor(r() * (p.areaHa > 1500 ? 4 : 3)))];
    const m = Math.floor(r() * 22);
    return { data: mes(m), categoria, produto: 'consorcio', carta, valor: carta, receitaAdm: Math.round(carta * 0.16), vendedor: vend, status: m < 8 ? 'contemplada' : m < 14 ? 'quitada' : 'ativa' } as Contrato;
  }).sort((a, b) => a.data.localeCompare(b.data));
}

/** Notas de histórico comercial por conta (ligações, reuniões, propostas). */
export function linhaDoTempo(nome: string, note: string, stage: string, vendedor: string): { kind: string; body: string; diasAtras: number }[] {
  const base = [
    { kind: 'sistema', body: `Conta criada a partir de sinal de mercado: ${note}.`, diasAtras: 78 },
    { kind: 'ligacao', body: `${vendedor} fez a primeira ligação; o decisor confirmou interesse e pediu o estudo regional.`, diasAtras: 64 },
    { kind: 'email', body: 'Enviado o estudo regional Agro-Sense com score do município e simulação de consórcio em ondas.', diasAtras: 58 },
  ];
  if (stage === 'pesquisa') return base.slice(0, 1);
  const more = [
    { kind: 'reuniao', body: `Reunião na sede com ${vendedor}: apresentadas três simulações (conservadora, base e agressiva).`, diasAtras: 41 },
    { kind: 'nota', body: 'Decisor comparou com o financiamento do banco: gostou de não dar a terra em garantia.', diasAtras: 33 },
  ];
  const fim: Record<string, { kind: string; body: string; diasAtras: number }> = {
    proposta: { kind: 'email', body: `Proposta enviada para ${nome.replace(' (exemplo)', '')}: cartas em ondas conforme o teto de crédito.`, diasAtras: 9 },
    ganha: { kind: 'sistema', body: 'Contrato assinado. Primeira carta entra na próxima assembleia.', diasAtras: 15 },
    perdida: { kind: 'nota', body: 'Perdida: o cliente fechou CPR com a trading. Revisitar na próxima safra.', diasAtras: 12 },
  };
  return [...base, ...more, ...(fim[stage] ? [fim[stage]] : [])];
}

/** Cenários de crédito salvos por produtor (consórcio em 1, 2 e 3 ondas). */
export const CENARIOS = [{ nome: 'Conservador', ondas: 1 }, { nome: 'Base', ondas: 2 }, { nome: 'Agressivo', ondas: 3 }] as const;

/**
 * Achados REAIS de social listening sobre crédito e consórcio no agro (fonte, data e números conferidos em 09/12/2026).
 * O texto é um resumo nosso; `conta` liga o achado a um cliente fictício como contexto comercial.
 */
export const LISTENING_REAL: { id: string; url: string; author: string; title: string; body: string; date: string; topic: string; sentiment: 'positivo' | 'negativo' | 'neutro'; conta?: string }[] = [
  {
    id: 'agrolink-519955', url: 'https://www.agrolink.com.br/noticias/tratores-lideram-compras-por-consorcio-no-campo_519955.html', author: 'Agrolink', date: '2026-10-20',
    title: 'Tratores lideram compras por consórcio no campo',
    body: 'Dados da ABAC: o consórcio de máquinas agrícolas somou R$ 15,48 bilhões de janeiro a agosto de 2026 (−9,5% no ano), mas os consorciados ativos subiram 3,8% em 12 meses, para 477,55 mil, e os tratores são 87% das preferências. Contexto para o Sítio Três Irmãos e o Sítio Bela Cascavel, que pediram carta de trator.',
    topic: 'consórcio agro', sentiment: 'positivo', conta: 'Sítio Três Irmãos (exemplo)',
  },
  {
    id: 'agrolink-519011', url: 'https://www.agrolink.com.br/noticias/area-financiada-pelo-credito-rural-recua-25-8-_519011.html', author: 'Agrolink', date: '2026-09-18',
    title: 'Área financiada pelo crédito rural recua 25,8%',
    body: 'Levantamento da Farsul com dados do Banco Central: a área financiada caiu de 34,2 milhões para 25,4 milhões de hectares entre julho de 2025 e julho de 2026. No consórcio, máquinas agrícolas foram 51% dos participantes de veículos pesados em 2025, com R$ 25,46 bilhões em créditos (+14,2%). Reforça a tese do Consórcio em Ondas para a Fazenda Boa Vereda.',
    topic: 'crédito rural', sentiment: 'negativo', conta: 'Fazenda Boa Vereda (exemplo)',
  },
  {
    id: 'forbes-rj-2t26', url: 'https://forbes.com.br/forbes-agro/2026/10/recuperacao-judicial-no-agro-cai-207-no-2o-trimestre-de-2026-aponta-serasa/', author: 'Forbes Agro', date: '2026-10-19',
    title: 'Recuperação judicial no agro cai 20,7% no 2º trimestre de 2026',
    body: 'Serasa Experian: 448 pedidos de recuperação judicial no agro no 2º trimestre de 2026, contra 565 um ano antes. Mato Grosso lidera com 107 pedidos (23,9%), seguido de Goiás (84). Produtores pessoa física somaram 197 pedidos. Sinal de risco regional para a carteira da cooperativa de crédito do Centro-Oeste.',
    topic: 'recuperação judicial produtor', sentiment: 'neutro', conta: 'Cooperativa de crédito do Centro-Oeste (exemplo)',
  },
  {
    id: 'cultivar-farsul-3t26', url: 'https://revistacultivar.com.br/noticias/credito-rural-cai-22-65-no-trimestre-de-plantio-aponta-farsul', author: 'Revista Cultivar', date: '2026-11-06',
    title: 'Crédito rural cai 22,65% no trimestre de plantio, aponta Farsul',
    body: 'Contratações de crédito rural de R$ 87,79 bilhões entre julho e setembro de 2026 (−22,65%). A carteira problemática chegou a R$ 207,47 bilhões, 23,46% do saldo, e a renegociação pela MP 1.376/2026 cobria cerca de 9% dela até 30 de outubro. Pauta para o FIDC agro avaliar o Agro-Sense na originação.',
    topic: 'juros do crédito rural', sentiment: 'negativo', conta: 'FIDC agro, gestora independente (exemplo)',
  },
  {
    id: 'cultivar-mapa-empresarial-out26', url: 'https://revistacultivar.com.br/noticias/credito-rural-empresarial-recua-19-5-na-safra-2026-27', author: 'Revista Cultivar', date: '2026-11-16',
    title: 'Crédito rural empresarial recua 19,5% na safra 2026/27',
    body: 'Dados do Ministério da Agricultura: R$ 149,1 bilhões em crédito rural e CPR para produtores empresariais de julho a outubro de 2026, ante R$ 185,2 bilhões um ano antes. A CPR cresceu 0,8%, para R$ 71,2 bilhões, e já é 47,8% do total. Abre conversa com a securitizadora de CRA sobre lastro com score de campo.',
    topic: 'crédito rural', sentiment: 'negativo', conta: 'Securitizadora de CRA (exemplo)',
  },
  {
    id: 'letsmoney-concash-3t26', url: 'https://www.letsmoney.com.br/credito/concash-venda-cotas-consorcio-agro-terceiro-trimestre/', author: "Let's Money", date: '2026-12-01',
    title: 'Venda de cotas de consórcio pelo agro sobe 242%, diz Concash',
    body: 'Empresas do agro venderam 242% mais cotas de consórcio no 3º trimestre de 2026 do que um ano antes, segundo a Concash (alta de 29% no ano). Agricultura e pecuária são 44% do recorte. Indica aperto de caixa: revisar a capacidade de pagamento do Grupo Chapadão Verde antes de propor a primeira onda.',
    topic: 'consórcio agro', sentiment: 'negativo', conta: 'Grupo Chapadão Verde (exemplo)',
  },
];

export const LISTENING_TOPICS = ['consórcio agro', 'crédito rural', 'juros do crédito rural', 'recuperação judicial produtor', 'Moderfrota', 'hipoteca da terra', 'prazo de liberação', 'crédito com dado de campo'];
export const categoriaNome = (c: string) => (CATEGORIAS as Record<string, { nome: string }>)[c]?.nome ?? c;
