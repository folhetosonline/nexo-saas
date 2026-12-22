/**
 * Rotas de envio real do Broadcast. Cada rota é uma conexão com chave liga/desliga em Integrações.
 * Um broadcast só sai por rota ligada e configurada. Nada aqui envia mensagem: é a regra e a conta de custo.
 *
 * Tarifas de referência (dez/2026), por mensagem entregue ou enviada, sem impostos:
 * - WhatsApp (Meta, Brasil, em vigor desde 1º/out/2026): marketing US$ 0,0625 = R$ 0,3217; utilidade e autenticação US$ 0,0068 = R$ 0,0350.
 *   Fonte: tabela de preços da WhatsApp Business Platform (developers.facebook.com/docs/whatsapp/pricing) e tabela em BRL da Meta.
 * - Twilio RCS Brasil: básica US$ 0,0599, rica (card) US$ 0,1378; SMS US$ 0,0599 por segmento. Fonte: twilio.com/en-us/sms/pricing/br.
 * - Vonage RCS Brasil: sem preço público (a Vonage pede contato comercial); o valor vem do contrato e é digitado em Integrações.
 */
export type RotaId = 'twilio-rcs' | 'vonage-rcs' | 'whatsapp-cloud';
export type Rota = { id: RotaId; nome: string; canal: 'rcs' | 'whatsapp'; api: string; ancora: string; resumo: string };

export const ROTAS: Record<RotaId, Rota> = {
  'twilio-rcs': { id: 'twilio-rcs', nome: 'Twilio', canal: 'rcs', api: '/api/broadcast/rcs', ancora: 'twilio', resumo: 'RCS com SMS de reserva pelo Messaging Service' },
  'vonage-rcs': { id: 'vonage-rcs', nome: 'Vonage', canal: 'rcs', api: '/api/broadcast/vonage', ancora: 'vonage', resumo: 'RCS pela Messages API com SMS de reserva (failover)' },
  'whatsapp-cloud': { id: 'whatsapp-cloud', nome: 'Meta Cloud API', canal: 'whatsapp', api: '/api/broadcast/whatsapp', ancora: 'whatsapp', resumo: 'Templates aprovados pela Meta, direto na Cloud API' },
};
export const ORDEM_ROTAS: RotaId[] = ['twilio-rcs', 'vonage-rcs', 'whatsapp-cloud'];

/** Cotação de referência usada só para mostrar em reais o que é cobrado em dólar (a mesma que a Meta usa na tabela em BRL). */
export const COTACAO_REF = 5.147;
export const TARIFA_DATA = 'dez/2026';

export type CategoriaWa = 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
/** Meta, Brasil, R$ por mensagem entregue. */
export const TARIFA_WA: Record<CategoriaWa, number> = { MARKETING: 0.3217, UTILITY: 0.035, AUTHENTICATION: 0.035 };
/** Twilio, Brasil, US$ por mensagem. */
export const TARIFA_TWILIO_USD = { rcsBasica: 0.0599, rcsRica: 0.1378, sms: 0.0599 };

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: v < 1 ? 4 : 2, maximumFractionDigits: v < 1 ? 4 : 2 });

/** Lê um número digitado em português ("0,32" ou "R$ 0,32"). Devolve null se vazio ou inválido. */
export function lerValor(v: unknown): number | null {
  const s = String(v ?? '').replace(/[^\d,.-]/g, '').trim();
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Tarifa por disparo em R$ para a rota. `override` é o valor digitado em Integrações (tem prioridade). null = sem preço conhecido. */
export function tarifaPorDisparo(rota: RotaId, opts: { categoria?: string; override?: number | null; rico?: boolean } = {}): number | null {
  if (opts.override != null) return opts.override;
  if (rota === 'whatsapp-cloud') return TARIFA_WA[(opts.categoria as CategoriaWa) ?? 'MARKETING'] ?? TARIFA_WA.MARKETING;
  if (rota === 'twilio-rcs') return +((opts.rico === false ? TARIFA_TWILIO_USD.rcsBasica : TARIFA_TWILIO_USD.rcsRica) * COTACAO_REF).toFixed(4);
  return null;
}

/** Custo total da base: tarifa × contatos que vão receber. */
export function custoBase(tarifa: number | null, quantidade: number) {
  return { porDisparo: tarifa, quantidade, total: tarifa == null ? null : +(tarifa * quantidade).toFixed(2) };
}

export type EstadoRota = { id: RotaId; nome: string; canal: 'rcs' | 'whatsapp'; api: string; ligada: boolean; configurada: boolean; problema?: string; aviso?: string; /** WhatsApp: número escolhido e se o da NEXO já pode ser usado. */ numeroWa?: { atual: 'teste' | 'nexo'; nexoPronto: boolean } };
/** Rotas por onde um canal pode sair agora: ligadas e configuradas, na ordem de preferência. */
export const rotasDisponiveis = (estado: EstadoRota[], canal: 'rcs' | 'whatsapp') => estado.filter((r) => r.canal === canal && r.ligada && r.configurada);
