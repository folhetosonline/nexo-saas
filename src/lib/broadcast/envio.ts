import { MIDIAS, preencher, type Contato, type Passo } from './canais';

/** Regras do envio real de RCS (Twilio): limites do twilio/card e do SMS de reserva. */
export const RCS_REAL = { titulo: 200, corpo: 1600, botoes: 4, botao: 20, smsMax: 160, lote: 50, optout: 'Responda PARE para não receber.' };
export const PALAVRAS_SAIR = /^\s*(sair|parar|pare|stop|cancelar|descadastrar|remover|unsubscribe|end|quit)\b/i;
export const PALAVRAS_VOLTAR = /^\s*(voltar|entrar|start|unstop)\b/i;
/** Confirmação obrigatória (Google RBM): saiu e não recebe mais nada até pedir para voltar. */
export const MSG_SAIU = 'NEXO: pronto, você saiu e não vai receber mais mensagens nossas por aqui. Se mudar de ideia, responda VOLTAR.';
export const MSG_VOLTOU = 'NEXO: você voltou a receber nossas mensagens. Para sair a qualquer momento, responda PARE.';

const VAR = /\{\{\s*(\w+)\s*\}\}/g;
const botoesDe = (b?: string) => (b ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

/** Corta no limite sem quebrar palavra nem variável. */
function cortar(t: string, max: number) {
  if (t.length <= max) return t;
  let s = t.slice(0, max - 1);
  const aberto = s.lastIndexOf('{{');
  if (aberto > s.lastIndexOf('}}')) s = s.slice(0, aberto);
  return `${s.replace(/\s+\S*$/, '')}…`;
}

/** Erros que impedem o envio real deste passo (além da validação normal do editor). */
export function errosEnvioReal(p: Passo): string[] {
  const e: string[] = [];
  if (p.canal !== 'rcs') e.push('Envio real só está ligado para passos de RCS.');
  if (p.formato === 'carrossel') e.push('Envio real aceita “Card rico com imagem” ou “Card com vídeo”. O carrossel ainda é só simulação.');
  if (!(p.titulo ?? '').trim()) e.push('Título do card vazio.');
  if (!p.texto.trim()) e.push('Descrição do card vazia.');
  if ((p.titulo ?? '').length > RCS_REAL.titulo) e.push(`Título passa de ${RCS_REAL.titulo} caracteres.`);
  if (p.texto.length + RCS_REAL.optout.length + 2 > RCS_REAL.corpo) e.push(`Descrição passa de ${RCS_REAL.corpo - RCS_REAL.optout.length - 2} caracteres (limite da Twilio, já contando a frase de descadastro).`);
  const bs = botoesDe(p.botoes);
  if (bs.length > RCS_REAL.botoes) e.push(`No máximo ${RCS_REAL.botoes} sugestões.`);
  bs.forEach((b) => b.length > RCS_REAL.botao && e.push(`Sugestão “${b}” passa de ${RCS_REAL.botao} caracteres (limite da Twilio).`));
  return e;
}

/**
 * Monta o Content Template: card RCS (título, descrição + frase de descadastro, mídia, sugestões) e o texto do SMS de reserva.
 * As variáveis {{primeiro_nome}} viram {{1}}, {{2}}... e os valores vão por contato.
 */
export function montarConteudo(p: Passo, appUrl: string) {
  const nomes: string[] = [];
  const num = (t: string) => t.replace(VAR, (_, k: string) => { if (!nomes.includes(k)) nomes.push(k); return `{{${nomes.indexOf(k) + 1}}}`; });
  const titulo = num(p.titulo ?? ''), corpo = num(`${p.texto.trim()}\n\n${RCS_REAL.optout}`);
  const m = MIDIAS[p.midia ?? 'maquinario'] ?? MIDIAS.maquinario;
  const media = appUrl ? [`${appUrl.replace(/\/$/, '')}${p.formato === 'midia' ? m.video : m.poster}`] : undefined;
  const actions = botoesDe(p.botoes).slice(0, RCS_REAL.botoes).map((b, i) => ({ type: 'QUICK_REPLY' as const, title: b.slice(0, RCS_REAL.botao), id: `b${i + 1}` }));
  const sufixo = ' Resp. PARE p/ sair';
  const sms = `${cortar(num(`${p.titulo ?? ''}: ${p.texto.replace(/\s+/g, ' ').trim()}`), RCS_REAL.smsMax - sufixo.length)}${sufixo}`;
  const variaveis = Object.fromEntries(nomes.map((k, i) => [String(i + 1), k]));
  const card = { title: titulo, body: corpo, ...(media ? { media } : {}), actions };
  return { nomes, conteudo: { card, sms, variaveis } };
}

/** Valores das variáveis para um contato, na ordem {{1}}, {{2}}... */
export function valoresPara(nomes: string[], c: Contato, vendedor: string) {
  return Object.fromEntries(nomes.map((k, i) => [String(i + 1), preencher(`{{${k}}}`, c, vendedor).slice(0, 200)]));
}
