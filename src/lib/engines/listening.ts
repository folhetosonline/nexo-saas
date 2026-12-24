/**
 * Leitura comercial de um sinal: dor e intenção com o trecho citado, prioridade 0–100 explicada e gancho de abordagem.
 * Regras de texto, sem IA. A prioridade ordena a fila de revisão; NÃO é probabilidade de compra.
 */
export type Oferta = { id: string; modulo: string; nome: string; termos: string[]; pergunta?: string };
export type SinalLido = {
  connector: string; externalId: string; author: string | null; title: string | null; body: string; topic: string | null; publishedAt: Date; comments: number;
};
export type Parte = { nome: string; pontos: number; max: number; motivo: string };
export type Leitura = {
  origem: 'pessoa' | 'publicação';
  dor: string | null; intencao: string | null;
  oferta: Oferta | null; termos: string[];
  prioridade: number | null; partes: Parte[]; falta: string[];
  gancho: string;
};

export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Termo inteiro no texto, sem depender de acento nem de caixa; aceita plural ("consórcio" acha "consórcios"). */
export function contemTermo(texto: string, termo: string) {
  const t = semAcento(termo).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return t.length > 0 && new RegExp(`(^|[^a-z0-9])${t}(s|es)?(?![a-z0-9])`).test(semAcento(texto));
}

const DOR = /\b(problemas?|dificuldades?|dificil|demora|demorou|demorando|atras(o|os|ou|ado|ada)|perd(emos|endo|i|eu)|prejuizos?|retrabalho|falta de|nao consigo|nao consegui(mos)?|nao fecha|nao aguento|neg(ou|ado|ada|aram)|absurdo|muito caro|caro demais|piorou|burocracia|exig(iu|iram|encia))\b/g;
const INTENCAO = /\b(preciso|precisamos|quero|queremos|pretendo|pretendemos|planejo|planejamos|estou avaliando|estamos avaliando|estou (procurando|buscando)|estamos (procurando|buscando)|procuro|busco|alguem (indica|recomenda|conhece|ja usou|ja fez)|(voces )?(indicam|recomendam)|quanto custa|qual o valor|como (faco|faz|contrato|contratar)|onde (consigo|encontro|contrato)|vale a pena|tenho interesse|temos interesse)\b/g;
const NEGACAO = /\b(nao|nunca|sem|nem)( \w+)?\s*$/;

/** Primeira frase com o padrão, copiada do original: sem trecho no texto, não há dor nem intenção. */
function trecho(texto: string, padrao: RegExp): string | null {
  for (const bruta of texto.split(/\n+|(?<=[.!?])\s+/)) {
    const frase = bruta.trim(), limpa = semAcento(frase);
    for (const m of limpa.matchAll(padrao)) if (!NEGACAO.test(limpa.slice(0, m.index))) return corta(frase, 240);
  }
  return null;
}
const corta = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/** RSS, estudo e vídeo são mídia: o texto é de quem publicou, não de um possível comprador. */
export const origemDoSinal = (s: Pick<SinalLido, 'connector' | 'externalId'>): Leitura['origem'] =>
  s.connector === 'rss' || s.connector === 'academia' || s.externalId.startsWith('video:') ? 'publicação' : 'pessoa';

const LIDERANCA = /\b(ceo|cfo|coo|cto|presidente|diretora?|soci[oa]s?|proprietari[oa]|don[oa]|fundadora?|owner|founder)\b/;

/** Quanto cada parte vale. Somam 100; cada empresa ajusta os seus no Radar de tendências. */
export type Pesos = { aderencia: number; momento: number; decisao: number; discussao: number };
export const PESOS_PADRAO: Pesos = { aderencia: 35, momento: 25, decisao: 20, discussao: 20 };

/**
 * Pesos iniciais: aderência 35, momento 25, decisão 20, discussão 20.
 * `cargos` são os dos contatos da conta já vinculada ao sinal; sem conta, a decisão fica "a confirmar" e vale 0.
 */
export function lerSinal(s: SinalLido, ofertas: Oferta[], cargos: string[] = [], agora = Date.now(), pesos: Pesos = PESOS_PADRAO): Leitura {
  const origem = origemDoSinal(s), texto = `${s.title ?? ''}\n${s.body}`;
  const dor = origem === 'pessoa' ? trecho(s.body, DOR) : null, intencao = origem === 'pessoa' ? trecho(s.body, INTENCAO) : null;
  const [melhor] = ofertas.map((o) => ({ o, termos: o.termos.filter((t) => contemTermo(texto, t)) })).filter((x) => x.termos.length).sort((a, b) => b.termos.length - a.termos.length);
  const base = { origem, dor, intencao, oferta: melhor?.o ?? null, termos: melhor?.termos ?? [], gancho: gancho(s, origem, dor ?? intencao, melhor?.o) };
  if (!ofertas.length) return { ...base, prioridade: null, partes: [], falta: ['Cadastre uma oferta para calcular a prioridade'] };

  const partes: Parte[] = [], falta: string[] = [];
  const alvo = Math.min(3, melhor?.o.termos.length ?? 1), forca = melhor ? Math.min(1, melhor.termos.length / alvo) : 0;
  partes.push({ nome: 'Aderência à oferta', max: pesos.aderencia, pontos: Math.round(forca * (origem === 'pessoa' ? 1 : 18 / 35) * pesos.aderencia), motivo: melhor ? `${melhor.o.nome}: ${melhor.termos.join(', ')}` : 'Nenhum termo das ofertas no texto' });

  const dias = Math.max(0, Math.floor((agora - s.publishedAt.getTime()) / 864e5));
  // sem relação com a oferta, um post recente não é oportunidade
  const momento = !melhor ? 0 : dias <= 30 ? (intencao ? 25 : 15) : dias <= 90 ? 10 : 5;
  partes.push({ nome: 'Momento', max: pesos.momento, pontos: Math.round((momento / 25) * pesos.momento), motivo: `Publicado há ${dias} ${dias === 1 ? 'dia' : 'dias'}${intencao ? ', com intenção citada' : ''}` });

  const lider = cargos.find((c) => LIDERANCA.test(semAcento(c)));
  partes.push({ nome: 'Decisão', max: pesos.decisao, pontos: lider ? pesos.decisao : 0, motivo: lider ? `Conta tem contato em cargo de liderança: ${lider}` : 'A confirmar' });
  if (!lider) falta.push(cargos.length ? 'Nenhum contato de liderança na conta' : 'Quem decide a compra');

  const c = s.comments, discussao = !melhor ? 0 : c >= 100 ? 20 : c >= 50 ? 15 : c >= 10 ? 10 : c > 0 ? 5 : 0;
  partes.push({ nome: 'Discussão', max: pesos.discussao, pontos: Math.round((discussao / 20) * pesos.discussao), motivo: `${c} ${c === 1 ? 'comentário' : 'comentários'} no post` });
  return { ...base, prioridade: partes.reduce((n, p) => n + p.pontos, 0), partes, falta };
}

function gancho(s: SinalLido, origem: Leitura['origem'], citacao: string | null, oferta?: Oferta) {
  const pergunta = oferta?.pergunta || 'Como esse tema aparece nas prioridades da sua operação?';
  if (origem === 'publicação') return `Vi a publicação “${corta(s.title || s.body, 160)}”${s.author ? `, de ${s.author}` : ''}. ${pergunta}`;
  return `Vi ${s.connector === 'reddit' ? 'sua publicação' : 'seu comentário'}${s.topic ? ` sobre ${s.topic}` : ''}: “${corta(citacao ?? s.body.trim(), 200)}” ${pergunta}`;
}
