/**
 * Propensão a comprar Consórcio em Ondas (0–100), com o motivo de cada ponto à vista.
 * Usa só o que a plataforma já tem: área, cultura, UF, CAR, score de crédito (Agro-Sense), etapa no pipeline,
 * interações recentes e se dá para falar com o contato (opt-in). Pesos somam 100.
 */
import { CONSORCIO_PADRAO } from './consorcio';
import { CULTURAS_FOCO, UF_FOCO } from './icp';

export type EntradaPropensao = {
  areaHa: number | null; cultura: string | null; uf: string | null; carStatus: string | null;
  scoreCredito: number | null; etapa: string | null; interacoes30d: number; respondeu: boolean;
  smsOptIn: boolean; whatsappOptIn: boolean; optOut: boolean;
};
export type Criterio = { id: string; rotulo: string; pontos: number; max: number; motivo: string };
export type Propensao = { score: number; faixa: 'quente' | 'morno' | 'frio'; criterios: Criterio[]; cartaSugerida: number; bem: string; parcelaSugerida: number };

export const PESOS = { porte: 25, credito: 20, momento: 15, cultura: 15, engajamento: 10, regiao: 10, car: 5 } as const;
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const GRAOS = ['soja', 'milho', 'algod', 'cana', 'trigo', 'café', 'cafe', 'arroz', 'feij'];

/** Margem anual por hectare nas premissas do consórcio (sacas × preço). */
export const MARGEM_HA = CONSORCIO_PADRAO.precoSaca * CONSORCIO_PADRAO.margemScHa;
/** Carta em que a parcela anual fica em ~15% da margem da área: folga para pagar sem apertar a safra. */
export function cartaPorArea(areaHa: number | null) {
  const anualPorReal = ((1 + CONSORCIO_PADRAO.taxaAdm / 100 + CONSORCIO_PADRAO.fundoReserva / 100) / CONSORCIO_PADRAO.prazoMeses) * 12;
  const bruta = ((areaHa ?? 300) * MARGEM_HA * 0.15) / anualPorReal;
  return Math.max(200_000, Math.min(5_000_000, Math.round(bruta / 100_000) * 100_000));
}

export function propensao(e: EntradaPropensao): Propensao {
  const ha = e.areaHa ?? 0, cult = (e.cultura ?? '').toLowerCase(), cr: Criterio[] = [];
  const add = (id: keyof typeof PESOS, rotulo: string, frac: number, motivo: string) => cr.push({ id, rotulo, pontos: Math.round(PESOS[id] * frac), max: PESOS[id], motivo });

  add('porte', 'Porte', ha >= 200 && ha <= 3000 ? 1 : ha > 3000 && ha <= 10000 ? 0.7 : ha > 10000 ? 0.45 : ha >= 50 ? 0.45 : ha > 0 ? 0.15 : 0,
    !ha ? 'área desconhecida' : ha >= 200 && ha <= 3000 ? `${ha.toLocaleString('pt-BR')} ha: faixa em que o consórcio mais substitui o financiamento` : ha > 3000 ? `${ha.toLocaleString('pt-BR')} ha: compra grande, costuma ter crédito bancário farto` : `${ha.toLocaleString('pt-BR')} ha: carta pequena`);
  const s = e.scoreCredito;
  add('credito', 'Saúde de crédito', s == null ? 0.5 : Math.max(0, Math.min(1, (s - 35) / 45)),
    s == null ? 'sem score: conta neutra' : s >= 68 ? `score ${Math.round(s)}: paga parcela com folga` : s >= 50 ? `score ${Math.round(s)}: atenção ao valor da carta` : `score ${Math.round(s)}: risco de não honrar parcelas`);
  const et = e.etapa ?? '';
  add('momento', 'Momento comercial', { proposta: 1, qualificada: 0.8, pesquisa: 0.45, ganha: 0.35, perdida: 0.1 }[et] ?? 0.4,
    et === 'proposta' ? 'já tem proposta na mesa' : et === 'qualificada' ? 'oportunidade qualificada' : et === 'ganha' ? 'já comprou: próxima onda' : et === 'perdida' ? 'oportunidade perdida recentemente' : 'ainda em pesquisa');
  add('cultura', 'Cultura', GRAOS.some((g) => cult.includes(g)) ? 1 : CULTURAS_FOCO.some((c) => cult.includes(c)) ? 0.7 : cult ? 0.35 : 0.2,
    GRAOS.some((g) => cult.includes(g)) ? `${e.cultura}: renova máquina, silo e frota com frequência` : cult ? `${e.cultura}: menos intensiva em máquina` : 'cultura desconhecida');
  add('engajamento', 'Engajamento', e.respondeu ? 1 : Math.min(1, e.interacoes30d / 4),
    e.respondeu ? 'respondeu mensagem ou pediu simulação' : e.interacoes30d ? `${e.interacoes30d} interação(ões) em 30 dias` : 'nenhuma interação recente');
  add('regiao', 'Região', e.uf && UF_FOCO.includes(e.uf) ? 1 : e.uf ? 0.3 : 0.2, e.uf && UF_FOCO.includes(e.uf) ? `${e.uf}: fronteira agrícola com rede de revendas` : e.uf ? `${e.uf}: fora das UFs foco` : 'UF desconhecida');
  add('car', 'CAR', e.carStatus === 'ativo' ? 1 : e.carStatus === 'pendente' ? 0.4 : e.carStatus === 'cancelado' ? 0 : 0.5, e.carStatus === 'ativo' ? 'CAR ativo' : e.carStatus === 'cancelado' ? 'CAR cancelado' : e.carStatus === 'pendente' ? 'CAR pendente' : 'CAR não verificado');

  const score = e.optOut ? 0 : Math.min(100, cr.reduce((t, c) => t + c.pontos, 0));
  const carta = cartaPorArea(e.areaHa);
  const bem = ha > 1500 ? 'silo e armazém' : GRAOS.some((g) => cult.includes(g)) ? 'colheitadeira ou trator' : cult.includes('pecu') || cult.includes('bovin') ? 'caminhão boiadeiro e curral' : 'máquina agrícola';
  const parcela = Math.round((carta * (1 + CONSORCIO_PADRAO.taxaAdm / 100 + CONSORCIO_PADRAO.fundoReserva / 100)) / CONSORCIO_PADRAO.prazoMeses);
  return { score, faixa: score >= 70 ? 'quente' : score >= 50 ? 'morno' : 'frio', criterios: cr, cartaSugerida: carta, bem, parcelaSugerida: parcela };
}

export const resumoCarta = (p: Propensao) => `carta de ${brl(p.cartaSugerida)} para ${p.bem}, parcela de ${brl(p.parcelaSugerida)}/mês`;
