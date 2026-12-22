import { LINK_MAX, MIDIAS, linkValido, midiaDe, preencher, type Card, type Contato, type Passo } from './canais';

type Acao = { type: 'QUICK_REPLY'; title: string; id: string } | { type: 'URL'; title: string; url: string };
type ConteudoRcs = {
  card?: { title: string; body: string; media?: string[]; actions: Acao[] };
  carousel?: { body: string; cards: { title?: string; body: string; media: string; actions: { type: 'QUICK_REPLY'; title: string; id: string }[] }[] };
  sms: string; variaveis: Record<string, string>;
};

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

/** Limites do carrossel de RCS (twilio/carousel, o mais apertado; a Vonage aceita os mesmos valores). */
export const RCS_CARROSSEL = { min: 2, max: 10, texto: 160, botoes: 2, botao: 25 };

/** Passo que veio do navegador: só os campos conhecidos, como texto. */
export function limparPasso(p: Passo): Passo {
  return {
    id: String(p.id ?? 'p'), dia: 0, canal: p.canal, condicao: 'todos', titulo: String(p.titulo ?? ''), texto: String(p.texto ?? ''), botoes: String(p.botoes ?? ''), formato: p.formato, midia: p.midia ? String(p.midia) : undefined, link: String(p.link ?? '').trim(), linkTexto: String(p.linkTexto ?? '').trim(),
    ...(Array.isArray(p.cards) ? { cards: p.cards.slice(0, 11).map((c) => ({ titulo: String(c?.titulo ?? ''), texto: String(c?.texto ?? ''), midia: String(c?.midia ?? ''), botoes: String(c?.botoes ?? '') })) } : {}),
  };
}

/** No carrossel de RCS a mensagem de abertura é descartada, então a frase de descadastro vai no último card. */
const textoCard = (cs: Card[], i: number) => (i === cs.length - 1 ? `${cs[i].texto.trim()} ${RCS_REAL.optout}` : cs[i].texto.trim());

/** Erros que impedem o envio real deste passo (além da validação normal do editor). */
export function errosEnvioReal(p: Passo): string[] {
  const e: string[] = [];
  if (p.canal !== 'rcs') e.push('Envio real só está ligado para passos de RCS.');
  if (p.formato === 'carrossel') {
    const L = RCS_CARROSSEL, cs = p.cards ?? [];
    if (cs.length < L.min || cs.length > L.max) e.push(`Carrossel: de ${L.min} a ${L.max} cards.`);
    cs.forEach((c, i) => {
      const n = (c.titulo ?? '').length + textoCard(cs, i).length, bs = botoesDe(c.botoes);
      if (!c.texto.trim()) e.push(`Card ${i + 1}: texto vazio.`);
      if (n > L.texto) e.push(`Card ${i + 1}: título e texto somam ${n} de ${L.texto} caracteres${i === cs.length - 1 ? ', já contando a frase de descadastro' : ''}.`);
      if (!MIDIAS[c.midia]) e.push(`Card ${i + 1}: escolha o vídeo.`);
      if (bs.length < 1 || bs.length > L.botoes) e.push(`Card ${i + 1}: precisa de 1 ou ${L.botoes} botões.`);
      bs.forEach((b) => b.length > L.botao && e.push(`Card ${i + 1}: botão “${b}” passa de ${L.botao} caracteres.`));
    });
    return e;
  }
  if (!(p.titulo ?? '').trim()) e.push('Título do card vazio.');
  if (!p.texto.trim()) e.push('Descrição do card vazia.');
  if ((p.titulo ?? '').length > RCS_REAL.titulo) e.push(`Título passa de ${RCS_REAL.titulo} caracteres.`);
  if (p.texto.length + RCS_REAL.optout.length + 2 > RCS_REAL.corpo) e.push(`Descrição passa de ${RCS_REAL.corpo - RCS_REAL.optout.length - 2} caracteres (limite da Twilio, já contando a frase de descadastro).`);
  const bs = botoesDe(p.botoes);
  const maxBs = RCS_REAL.botoes - (p.link?.trim() ? 1 : 0);
  if (bs.length > maxBs) e.push(`No máximo ${maxBs} sugestões${maxBs < RCS_REAL.botoes ? ' além do botão do link' : ''}.`);
  bs.forEach((b) => b.length > RCS_REAL.botao && e.push(`Sugestão “${b}” passa de ${RCS_REAL.botao} caracteres (limite da Twilio).`));
  return e;
}

/** Botão do link do passo, se houver um válido. */
export const linkDe = (p: Passo) => (p.formato !== 'carrossel' && linkValido(p.link?.trim()) && p.linkTexto?.trim() ? { url: p.link!.trim(), texto: p.linkTexto.trim().slice(0, LINK_MAX.texto) } : null);

/** SMS não carrega vídeo: quando o passo tem vídeo, o SMS de reserva leva o link curto dele (/v/maquinario). */
export function linkVideo(p: Passo, appUrl: string): string | null {
  const id = p.formato === 'midia' ? p.midia : p.formato === 'carrossel' ? p.cards?.[0]?.midia : undefined;
  const base = appUrl.replace(/\/$/, ''), caminho = midiaDe(id, 'video');
  return !base || !id || !caminho ? null : Object.hasOwn(MIDIAS, id) ? `${base}/v/${id}` : `${base}${caminho}`;
}
export function textoSms(p: Passo, appUrl: string, trocar: (t: string) => string) {
  const video = linkVideo(p, appUrl), url = linkDe(p)?.url, curto = url && url.length <= 90 ? url : null;
  const sufixo = `${curto ? ` Veja: ${curto}` : video ? ` Video: ${video}` : ''} Resp. PARE p/ sair`;
  const c0 = p.formato === 'carrossel' ? p.cards?.[0] : undefined, titulo = c0 ? c0.titulo : p.titulo, texto = c0 ? c0.texto : p.texto;
  return `${cortar(trocar(`${titulo ? `${titulo}: ` : ''}${texto.replace(/\s+/g, ' ').trim()}`), RCS_REAL.smsMax - sufixo.length)}${sufixo}`;
}

/** Vídeo ou foto do card de RCS. Sem escolha, a foto da colheitadeira (como antes). */
export const midiaRcs = (p: Passo) => (p.formato === 'midia' ? midiaDe(p.midia, 'video') ?? MIDIAS.maquinario.video : midiaDe(p.midia, 'foto') ?? MIDIAS.maquinario.poster);

/** Cards do carrossel com o endereço público do vídeo e a frase de descadastro no último. */
export function cardsRcs(p: Passo, appUrl: string, trocar: (t: string) => string) {
  const cs = p.cards ?? [], base = appUrl.replace(/\/$/, '');
  return cs.map((c, i) => { const m = MIDIAS[c.midia] ?? MIDIAS.maquinario; return {
    titulo: trocar(c.titulo ?? ''), texto: trocar(textoCard(cs, i)), video: `${base}${m.video}`, poster: `${base}${m.poster}`,
    botoes: botoesDe(c.botoes).slice(0, RCS_CARROSSEL.botoes).map((b, k) => ({ id: `c${i + 1}b${k + 1}`, texto: b.slice(0, RCS_CARROSSEL.botao) })),
  }; });
}

/**
 * Monta o Content Template: card ou carrossel RCS (título, descrição + frase de descadastro, mídia, sugestões) e o texto do SMS de reserva.
 * As variáveis {{primeiro_nome}} viram {{1}}, {{2}}... e os valores vão por contato.
 */
export function montarConteudo(p: Passo, appUrl: string): { nomes: string[]; conteudo: ConteudoRcs } {
  const nomes: string[] = [];
  const num = (t: string) => t.replace(VAR, (_, k: string) => { if (!nomes.includes(k)) nomes.push(k); return `{{${nomes.indexOf(k) + 1}}}`; });
  const fim = (rico: Pick<ConteudoRcs, 'card' | 'carousel'>) => { const sms = textoSms(p, appUrl, num); return { nomes, conteudo: { ...rico, sms, variaveis: Object.fromEntries(nomes.map((k, i) => [String(i + 1), k])) } }; };
  if (p.formato === 'carrossel') {
    const cards = cardsRcs(p, appUrl, num).map((c) => ({ ...(c.titulo ? { title: c.titulo } : {}), body: c.texto, media: c.video, actions: c.botoes.map((b) => ({ type: 'QUICK_REPLY' as const, title: b.texto, id: b.id })) }));
    return fim({ carousel: { body: num(p.texto.trim()) || 'NEXO', cards } });
  }
  const titulo = num(p.titulo ?? ''), corpo = num(`${p.texto.trim()}\n\n${RCS_REAL.optout}`);
  const media = appUrl ? [`${appUrl.replace(/\/$/, '')}${midiaRcs(p)}`] : undefined, link = linkDe(p);
  const actions: Acao[] = [...(link ? [{ type: 'URL' as const, title: link.texto, url: link.url }] : []), ...botoesDe(p.botoes).slice(0, RCS_REAL.botoes - (link ? 1 : 0)).map((b, i) => ({ type: 'QUICK_REPLY' as const, title: b.slice(0, RCS_REAL.botao), id: `b${i + 1}` }))];
  return fim({ card: { title: titulo, body: corpo, ...(media ? { media } : {}), actions } });
}

/** Valores das variáveis para um contato, na ordem {{1}}, {{2}}... */
export function valoresPara(nomes: string[], c: Contato, vendedor: string) {
  return Object.fromEntries(nomes.map((k, i) => [String(i + 1), preencher(`{{${k}}}`, c, vendedor).slice(0, 200)]));
}

/** Por que este passo não sai como mensagem livre. */
export function errosLivre(p: Passo): string[] {
  const e: string[] = [], bs = botoesDe(p.botoes);
  if (p.canal !== 'whatsapp') e.push('Mensagem livre é só para passos de WhatsApp.');
  if (p.formato === 'carrossel') e.push('O carrossel só sai como template aprovado. Para mensagem livre, use texto, vídeo ou foto.');
  if (!p.texto.trim()) e.push('Escreva o texto da mensagem.');
  if (!linkDe(p) && bs.length > 3) e.push('No máximo 3 botões.');
  return e;
}

/** Texto para o usuário mandar do próprio WhatsApp: a mensagem, o link da foto ou do vídeo (quando o arquivo não vai junto) e o link do botão. */
export function textoProprio(p: Passo, appUrl: string, preenche: (t: string) => string, { comArquivo = false } = {}): string {
  const base = appUrl.replace(/\/$/, ''), link = linkDe(p), foto = p.formato === 'foto' ? midiaDe(p.midia, 'foto') : null;
  const midia = comArquivo ? null : p.formato === 'midia' ? linkVideo(p, base) : foto && base ? `${base}${foto}` : null;
  return [preenche(p.texto).trim(), midia && `${foto ? 'Foto' : 'Vídeo'}: ${midia}`, link && `${link.texto}: ${link.url}`].filter(Boolean).join('\n\n');
}
