import { MIDIAS, type Passo } from './canais';
import { RCS_REAL, errosEnvioReal, midiaPropria } from './envio';

export type CampanhaIn = { nome: string; formato: 'texto' | 'card'; titulo: string; texto: string; midia: string; botoes: string; cta: string; destino: string };
export const VARS_OFERTA = ['carta', 'bem', 'parcela'] as const;

/** Limpa e valida o que veio da tela. Devolve erros legíveis. */
export function normalizarCampanha(b: Partial<CampanhaIn>): { c: CampanhaIn; erros: string[] } {
  const c: CampanhaIn = {
    nome: String(b.nome ?? '').trim().slice(0, 80) || 'Campanha sem nome', formato: b.formato === 'card' ? 'card' : 'texto',
    titulo: String(b.titulo ?? '').trim().slice(0, 200), texto: String(b.texto ?? '').trim().slice(0, 1500), midia: String(b.midia ?? '').trim(),
    botoes: String(b.botoes ?? '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 3).join('\n'), cta: String(b.cta ?? '').trim().slice(0, 40) || 'Quero uma simulação',
    destino: String(b.destino ?? '').trim(),
  };
  const erros: string[] = [];
  if (!c.texto) erros.push('Escreva o texto da mensagem.');
  if (c.midia && !MIDIAS[c.midia] && !midiaPropria(c.midia)) erros.push('A mídia própria precisa ser um link https terminado em .jpg, .png, .gif ou .mp4.');
  if (c.destino && !/^https:\/\/\S+$/.test(c.destino)) erros.push('O destino do botão precisa começar com https://');
  if (c.formato === 'card') erros.push(...errosEnvioReal(passoDe(c)).filter((e) => !/vazia|vazio/.test(e) || !c.titulo));
  if (c.formato === 'card' && !c.titulo) erros.push('O card precisa de título.');
  if (c.formato === 'texto' && c.texto.length > 900) erros.push('Texto simples: até 900 caracteres (vira SMS longo quando não há RCS).');
  return { c, erros: [...new Set(erros)] };
}

/** Campanha em formato de passo de RCS (card), para reaproveitar o envio da régua. Até 3 sugestões: o 4º botão é o link da oferta. */
export function passoDe(c: CampanhaIn): Passo {
  const video = MIDIAS[c.midia] ? false : /\.mp4(\?|$)/i.test(c.midia);
  return { id: 'camp', dia: 0, canal: 'rcs', condicao: 'todos', titulo: c.titulo, texto: c.texto, botoes: c.botoes, formato: video ? 'midia' : 'texto', midia: c.midia || 'maquinario' };
}

/** Link de mídia para o texto simples (MMS/RCS com anexo): só se for própria ou da biblioteca. */
export function midiaDoTexto(c: CampanhaIn, app: string) {
  if (!c.midia) return undefined;
  if (midiaPropria(c.midia)) return c.midia;
  const m = MIDIAS[c.midia];
  return m ? `${app}${m.poster}` : undefined;
}
export const LIMITE_LOTE = RCS_REAL.lote;
