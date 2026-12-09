/**
 * Score de crédito NEXO e teto em ondas.
 * Score = 60% Agro-Sense do produtor (financeiro, satélite e região: a mesma conta da tela Agro-Sense)
 *       + 20% clima do município (Open-Meteo / INMET / ZARC) + 20% solo (classe, declividade, área consolidada).
 * Teto = quantas cartas do Consórcio em Ondas a margem da fazenda paga, com o comprometimento que o rating permite.
 * Cada onda abre um ano depois da anterior e só é liberada quando o satélite e o cadastro confirmam o gatilho.
 */
import { CONSORCIO_PADRAO, simularConsorcio, type ConsorcioInput } from './consorcio';
import { normalize, rating } from './score';

export type Solo = { classe: string; declivPct: number; consolidadaPct: number };
/** Aptidão agrícola por classe de solo (SiBCS/Embrapa), 0–100: retenção de água, fertilidade corrigível e mecanização. */
export const APTIDAO_SOLO: Record<string, number> = {
  'Latossolo Vermelho': 92, 'Latossolo Vermelho-Amarelo': 86, 'Latossolo Amarelo': 82, 'Nitossolo': 88,
  'Argissolo': 70, 'Cambissolo': 58, 'Plintossolo': 52, 'Neossolo Quartzarênico': 42,
};
export const PESOS_CREDITO = { agrosense: 60, clima: 20, solo: 20 } as const;
/** Parte da margem anual que pode ir para parcelas, por rating. E não recebe oferta. */
export const COMPROMETIMENTO: Record<string, number> = { A: 0.2, B: 0.15, C: 0.1, D: 0.05, E: 0 };
export const MAX_ONDAS = 5;
const GATILHOS = [
  'Aprovação do comitê com CAR ativo',
  'NDVI da safra seguinte na média de 5 anos e parcelas em dia',
  'Produtividade colhida ≥ 90% da média IBGE do município',
  'Sem processo novo no DataJud e endividamento estável (SCR)',
  'Rating mantido em B ou melhor na revisão anual',
];

/** Categorias de carta de crédito: o tipo diz em que grupo de consórcio a carta entra. */
export const CATEGORIAS = {
  maquinario: { nome: 'Maquinário agrícola', tipo: 'Bens móveis · máquinas e implementos', exemplo: 'colheitadeira, trator, plantadeira, pulverizador' },
  frota: { nome: 'Frota de caminhões', tipo: 'Bens móveis · veículos pesados', exemplo: 'graneleiro, bitrem, caminhão de apoio' },
  aviao: { nome: 'Avião agrícola', tipo: 'Bens móveis · aeronave', exemplo: 'aeronave de pulverização' },
  silos: { nome: 'Silos', tipo: 'Imóvel rural · obra e instalação', exemplo: 'silo metálico, secador, moega' },
  armazem: { nome: 'Armazém', tipo: 'Imóvel rural · obra e instalação', exemplo: 'armazém graneleiro, galpão de insumos' },
  reforma: { nome: 'Reforma e construção', tipo: 'Imóvel rural · obra', exemplo: 'sede, alojamento, oficina' },
  pavimentacao: { nome: 'Pavimentação', tipo: 'Imóvel rural · obra', exemplo: 'estradas internas, pátio de carga' },
  irrigacao: { nome: 'Irrigação', tipo: 'Bens móveis · equipamentos', exemplo: 'pivô central, bombas' },
  energia: { nome: 'Energia solar', tipo: 'Imóvel rural · instalação', exemplo: 'usina fotovoltaica para secagem e pivô' },
  safra: { nome: 'Safra (insumos e serviços)', tipo: 'Serviços · insumos', exemplo: 'sementes, fertilizantes, defensivos' },
} as const;
export type CategoriaId = keyof typeof CATEGORIAS;
const ORDEM_PADRAO: CategoriaId[] = ['maquinario', 'silos', 'frota', 'armazem', 'reforma'];

export function scoreSolo(s: Solo) {
  const apt = APTIDAO_SOLO[s.classe] ?? 65, decl = normalize(s.declivPct, 3, 12, true), cons = Math.max(0, Math.min(100, s.consolidadaPct));
  return { total: Math.round(0.5 * apt + 0.3 * decl + 0.2 * cons), aptidao: apt, declividade: decl, consolidada: cons };
}

export type Onda = { n: number; valor: number; safra: string; status: 'liberada' | 'condicionada' | 'bloqueada'; gatilho: string; categoria: CategoriaId };
export function creditoProdutor(p: { agrosense: number; clima: number; solo: Solo; areaHa: number; carStatus?: string | null; anoBase?: number; necessidades?: CategoriaId[] }, premissas: ConsorcioInput = CONSORCIO_PADRAO) {
  const solo = scoreSolo(p.solo);
  const score = (PESOS_CREDITO.agrosense * p.agrosense + PESOS_CREDITO.clima * p.clima + PESOS_CREDITO.solo * solo.total) / 100;
  const r = rating(score);
  const sim = simularConsorcio(premissas);
  const margemAnual = p.areaHa * premissas.precoSaca * premissas.margemScHa;
  const capacidadeAnual = margemAnual * (COMPROMETIMENTO[r] ?? 0);
  const n = Math.max(0, Math.min(MAX_ONDAS, Math.floor(capacidadeAnual / sim.parcelaAnual)));
  const car = p.carStatus === 'ativo';
  const ordem = [...new Set([...(p.necessidades ?? []), ...ORDEM_PADRAO])];
  const ano = p.anoBase ?? 2027;
  const ondas: Onda[] = Array.from({ length: n }, (_, i) => ({
    n: i + 1, valor: premissas.carta, safra: `${ano + i}/${String(ano + i + 1).slice(2)}`, gatilho: GATILHOS[i], categoria: ordem[i],
    status: !car ? 'bloqueada' : i === 0 && score >= 55 ? 'liberada' : 'condicionada',
  }));
  const motivo = !car ? 'CAR pendente: nenhuma onda é liberada até a regularização' : n === 0 ? (r === 'E' ? 'Rating E: sem oferta' : 'A margem da área não cobre uma parcela anual') : null;
  return {
    score, rating: r, componentes: { agrosense: p.agrosense, clima: p.clima, solo },
    margemAnual, comprometimento: COMPROMETIMENTO[r] ?? 0, capacidadeAnual, parcelaAnualPorOnda: sim.parcelaAnual,
    teto: n * premissas.carta, liberadoAgora: ondas.filter((o) => o.status === 'liberada').reduce((s, o) => s + o.valor, 0),
    ondas, motivo,
  };
}
export type Credito = ReturnType<typeof creditoProdutor>;
