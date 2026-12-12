import { MIDIAS, preencher, type Contato, type Passo } from './canais';

/** Regras do envio real de RCS (Twilio): limites do twilio/card e do SMS de reserva. */
export const RCS_REAL = { titulo: 200, corpo: 1600, botoes: 4, botao: 20, smsMax: 160, lote: 50, optout: 'Responda SAIR para não receber.' };
export const PALAVRAS_SAIR = /^\s*(sair|parar|pare|stop|cancelar|descadastrar|remover)\b/i;

const VAR = /\{\{\s*(\w+)\s*\}\}/g;
/** Mídia própria: URL https de imagem ou vídeo que a Twilio consiga baixar. */
export const midiaPropria = (m?: string) => !!m && /^https:\/\/[^\s]+\.(jpe?g|png|gif|mp4)(\?[^\s]*)?$/i.test(m);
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
export function montarConteudo(p: Passo, appUrl: string, opc: { botaoLink?: { titulo: string; base: string } } = {}) {
  const nomes: string[] = [];
  const num = (t: string) => t.replace(VAR, (_, k: string) => { if (!nomes.includes(k)) nomes.push(k); return `{{${nomes.indexOf(k) + 1}}}`; });
  const titulo = num(p.titulo ?? ''), corpo = num(`${p.texto.trim()}\n\n${RCS_REAL.optout}`);
  const m = MIDIAS[p.midia ?? 'maquinario'] ?? MIDIAS.maquinario;
  const media = midiaPropria(p.midia) ? [p.midia as string] : appUrl ? [`${appUrl.replace(/\/$/, '')}${p.formato === 'midia' ? m.video : m.poster}`] : undefined;
  const actions: ({ type: 'QUICK_REPLY'; title: string; id: string } | { type: 'URL'; title: string; url: string; id: string })[] = [];
  if (opc.botaoLink) { num('{{ref}}'); actions.push({ type: 'URL', title: opc.botaoLink.titulo.slice(0, 25), url: `${opc.botaoLink.base}{{${nomes.indexOf('ref') + 1}}}`, id: 'link' }); }
  for (const [i, b] of botoesDe(p.botoes).entries()) if (actions.length < RCS_REAL.botoes) actions.push({ type: 'QUICK_REPLY', title: b.slice(0, RCS_REAL.botao), id: `b${i + 1}` });
  const sufixo = ' Resp. SAIR p/ sair';
  const sms = `${cortar(num(`${p.titulo ?? ''}: ${p.texto.replace(/\s+/g, ' ').trim()}`), RCS_REAL.smsMax - sufixo.length)}${sufixo}`;
  const variaveis = Object.fromEntries(nomes.map((k, i) => [String(i + 1), k]));
  const card = { title: titulo, body: corpo, ...(media ? { media } : {}), actions };
  return { nomes, conteudo: { card, sms, variaveis } };
}

/** Valores das variáveis para um contato, na ordem {{1}}, {{2}}... */
export function valoresPara(nomes: string[], c: Contato, vendedor: string, extras: Record<string, string> = {}) {
  return Object.fromEntries(nomes.map((k, i) => [String(i + 1), (k in extras ? extras[k] : preencher(`{{${k}}}`, c, vendedor)).slice(0, 200) || ' ']));
}
