/**
 * Hub de soluções NEXO: cada módulo é uma visão sobre a MESMA base de contas e contatos.
 * Para criar um módulo novo (ou separar Retail de Indústria), acrescente uma entrada em MODULOS.
 */
export const COOKIE_MODULO = 'nexo_modulo';

/** Categorias de conta (enum account_type no banco). A ordem é a dos filtros. */
export const CATEGORIAS_CONTA = {
  produtor: { nome: 'Produtor rural', plural: 'Produtores rurais', setor: 'Produção rural' },
  agroempresa: { nome: 'Empresa do agro', plural: 'Empresas do agro', setor: 'Agro e insumos' },
  instituicao: { nome: 'Instituição financeira', plural: 'Instituições financeiras', setor: 'Finanças e seguros' },
  varejo: { nome: 'Varejo', plural: 'Varejo', setor: 'Varejo e e-commerce' },
  industria: { nome: 'Indústria', plural: 'Indústria', setor: 'Indústria e manufatura' },
  saude: { nome: 'Saúde', plural: 'Saúde', setor: 'Saúde e farmacêutica' },
  consumidor: { nome: 'Consumidor', plural: 'Consumidores', setor: null },
  outros: { nome: 'Outros setores', plural: 'Outros setores', setor: null },
} as const;
export type TipoConta = keyof typeof CATEGORIAS_CONTA;
export const TIPOS_CONTA = Object.keys(CATEGORIAS_CONTA) as [TipoConta, ...TipoConta[]];
export const ehTipo = (v: unknown): v is TipoConta => typeof v === 'string' && v in CATEGORIAS_CONTA;

type Item = [href: string, codigo: string, rotulo: string];
const COMERCIAL = (radar: string): [string, Item[]] => ['Sales Intelligence', [
  ['/contatos', 'SYS/01', 'Base de contatos'], ['/prospeccao', 'SYS/02', 'Prospecção'], ['/pipeline', 'SYS/03', 'Pipeline'], ['/listening', 'SYS/04', radar], ['/radar', 'SYS/05', 'Radar de tendências'],
  ['/reunioes', 'SYS/06', 'Cadências e reuniões'], ['/broadcast', 'SYS/07', 'Broadcast']]];
/** Quem vende para consumidor não tem pipeline de contas: trabalha com audiências e cadências. */
const RELACIONAMENTO: [string, Item[]] = ['Relacionamento', [['/broadcast', 'SYS/07', 'Broadcast'], ['/listening', 'SYS/04', 'Social Listening'], ['/radar', 'SYS/05', 'Radar de tendências'], ['/contatos', 'SYS/01', 'Base de contatos']]];
const PLATAFORMA: [string, Item[]] = ['Plataforma', [['/integracoes', 'API', 'Integrações e webhooks'], ['/configuracoes', '', 'Configurações']]];

export const MODULOS = {
  agro: {
    linha: 'b2b', inicio: '/visao',
    nome: 'NEXO Agro',
    descricao: 'Produtores, empresas do agro e quem financia a safra.',
    recursos: ['Mapa de talhões por satélite', 'Consórcio em Ondas', 'Agro-Sense Score', 'Agrotech com IA'],
    cor: '#6FC08F',
    tipos: ['produtor', 'agroempresa', 'instituicao'] as TipoConta[],
    menu: [
      ['Operação', [['/visao', '', 'Visão geral'], ['/mapa', 'GEO', 'Mapa de talhões']]],
      COMERCIAL('Social Listening'),
      ['Crédito agro', [['/consorcio', 'M1', 'Consórcio em Ondas'], ['/agro-sense', 'M2', 'Agro-Sense Score'], ['/agrotech', 'IA', 'Agrotech'], ['/faturamento', 'R$', 'Produtos e faturamento']]],
      PLATAFORMA,
    ] as [string, Item[]][],
  },
  retail: {
    linha: 'b2b', inicio: '/visao',
    nome: 'NEXO Varejo e Indústria',
    descricao: 'Redes de varejo, atacado e fabricantes.',
    recursos: ['Base de decisores', 'Pipeline', 'Social Listening', 'Cadências e Broadcast'],
    cor: '#6DB8D8',
    tipos: ['varejo', 'industria'] as TipoConta[],
    menu: [['Operação', [['/visao', '', 'Visão geral']]], COMERCIAL('Social Listening'), PLATAFORMA] as [string, Item[]][],
  },
  hcp: {
    linha: 'b2b', inicio: '/visao',
    nome: 'NEXO Saúde (HCP)',
    descricao: 'Profissionais de saúde, clínicas, hospitais e indústria farmacêutica.',
    recursos: ['Profissão, especialidade e registro', 'Pipeline', 'Social Listening', 'Cadências e Broadcast'],
    cor: '#B7A0E8',
    tipos: ['saude'] as TipoConta[],
    menu: [['Operação', [['/visao', '', 'Visão geral'], ['/profissionais', 'HCP', 'Profissionais de saúde']]], COMERCIAL('Social Listening'), PLATAFORMA] as [string, Item[]][],
  },
  cdp: {
    linha: 'b2c', inicio: '/audiencias',
    nome: 'NEXO CDP e Audiências',
    descricao: 'Consumidores numa base só, com origem e consentimento.',
    recursos: ['Pessoas sem duplicar', 'Segmentos por idade, classe, cidade e engajamento', 'Cadências por WhatsApp, RCS, SMS e e-mail'],
    cor: '#E0B04E',
    tipos: ['consumidor'] as TipoConta[],
    menu: [['Audiências', [['/audiencias', 'CDP', 'Pessoas e segmentos']]], RELACIONAMENTO, PLATAFORMA] as [string, Item[]][],
  },
  encarte: {
    linha: 'b2c', inicio: '/encartes',
    nome: 'NEXO Encarte Vivo',
    descricao: 'O encarte da loja em realidade aumentada e vídeo interativo.',
    recursos: ['Realidade aumentada sem instalar aplicativo', 'Cupons e rota até a loja', 'Tempo assistido e cliques'],
    cor: '#E98A6F',
    tipos: ['consumidor'] as TipoConta[],
    menu: [['Encarte Vivo', [['/encartes', 'RA', 'Encartes e lojas']]], RELACIONAMENTO, PLATAFORMA] as [string, Item[]][],
  },
} as const;
/** "Um motor, dois jeitos de vender": como o hub agrupa os módulos. */
export const LINHAS = [['b2b', 'B2B · venda para empresas', 'Leitura por região, setor e carteira, listening com prioridade, pipeline e cadências.'], ['b2c', 'B2C · venda para consumidores', 'Audiências com consentimento, cadências por canal e visita à loja.']] as const;
export const linhaB2C = (m: ModuloId) => MODULOS[m].linha === 'b2c';
export type ModuloId = keyof typeof MODULOS;
export const MODULO_IDS = Object.keys(MODULOS) as ModuloId[];
export const ehModulo = (v: unknown): v is ModuloId => typeof v === 'string' && Object.hasOwn(MODULOS, v);

/** Telas que só existem em um módulo: abrir uma delas por link troca o módulo ativo. */
export function moduloDaRota(path: string): ModuloId | null {
  const donos = MODULO_IDS.filter((m) => MODULOS[m].menu.some(([, itens]) => itens.some(([href]) => path === href || path.startsWith(href + '/'))));
  return donos.length === 1 ? donos[0] : null;
}
export const moduloDoTipo = (t: TipoConta): ModuloId | null => MODULO_IDS.find((m) => MODULOS[m].tipos.includes(t)) ?? null;

export const PRODUTOS: Record<string, string> = { consorcio: 'Consórcio', 'agro-sense': 'Agro-Sense', retail: 'Varejo e Indústria', hcp: 'Saúde (HCP)', geral: 'Geral' };
export const produtoDoTipo = (t: TipoConta) => t === 'produtor' ? 'consorcio' : t === 'instituicao' || t === 'agroempresa' ? 'agro-sense' : t === 'saude' ? 'hcp' : t === 'outros' ? 'geral' : 'retail';
