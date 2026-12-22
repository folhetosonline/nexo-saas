import { nivelDoCargo, NIVEIS, type Nivel } from '../contatos/classificar';
import type { TipoConta } from '../modulos';

/**
 * Motor da prospecção: regras puras, sem banco e sem IA, para a nota poder ser explicada e testada.
 * Um agente descreve quem procurar (perfil), quais sinais importam e a sequência de toques.
 */

/* ---------- Perfil ideal ---------- */
export const REGRAS = [['setores', 'Setor'], ['niveis', 'Nível do cargo'], ['cargos', 'Cargo'], ['ufs', 'Estado']] as const;
export type Regra = (typeof REGRAS)[number][0];
export type Perfil = {
  tipos: TipoConta[]; setores: string[]; niveis: Nivel[]; cargos: string[]; ufs: string[];
  /** Regras que eliminam quem não atende. As outras só somam pontos. */
  obrigatorias: Regra[];
  /** Palavras no nome da empresa ou no cargo que tiram a pessoa da lista. */
  excluir: string[];
};
export const PERFIL_VAZIO: Perfil = { tipos: [], setores: [], niveis: [], cargos: [], ufs: [], obrigatorias: [], excluir: [] };

export type Candidato = {
  contatoId: string; contaId: string; nome: string; cargo: string | null; empresa: string; tipo: TipoConta; setor: string | null; uf: string | null;
  email: string | null; telefone: string | null; linkedin: string | null; whatsappOptIn: boolean;
};

export const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* ---------- Sinais de compra ---------- */
export const SINAIS = {
  formulario: { nome: 'Pediu contato', descricao: 'Entrou por formulário ou anúncio nos últimos 60 dias.', peso: 85 },
  simulacao: { nome: 'Simulação salva', descricao: 'A conta tem uma simulação de consórcio recente.', peso: 75 },
  concorrente: { nome: 'Citou concorrente', descricao: 'A empresa aparece no listening junto de um concorrente do agente.', peso: 70 },
  investimento: { nome: 'Investimento ou captação', descricao: 'Aporte, captação ou crédito citado no listening.', peso: 65 },
  expansao: { nome: 'Expansão', descricao: 'Nova unidade, fábrica, loja ou aquisição citada no listening.', peso: 65 },
  contratando: { nome: 'Contratando', descricao: 'Vagas ou contratação citadas no listening.', peso: 55 },
  lideranca: { nome: 'Mudança de liderança', descricao: 'Novo diretor, CEO ou gestor citado no listening.', peso: 60 },
  dor: { nome: 'Reclamação ou dificuldade', descricao: 'Menção negativa da empresa no listening.', peso: 55 },
  leu: { nome: 'Leu uma mensagem', descricao: 'O contato leu um disparo do Broadcast.', peso: 50 },
  cliente: { nome: 'Já é cliente', descricao: 'A conta tem uma oportunidade ganha: espaço para nova venda.', peso: 40 },
  retomar: { nome: 'Hora de retomar', descricao: 'Oportunidade perdida entre 60 dias e um ano atrás.', peso: 40 },
  citada: { nome: 'Citada no listening', descricao: 'A empresa apareceu em uma publicação recente.', peso: 35 },
} as const;
export type SinalId = keyof typeof SINAIS;
export const SINAL_IDS = Object.keys(SINAIS) as SinalId[];
/** Sinais que descrevem uma situação, não um fato com data: não perdem força com os dias. */
const SEM_VALIDADE: SinalId[] = ['cliente', 'retomar'];
export const MEIA_VIDA_DIAS = 21;

export type Evidencia = { sinal: SinalId; texto: string; url?: string | null; em: string };
export type Motivo = { regra: Regra; ok: boolean; texto: string };
export type Nota = { fit: number; sinal: number; prioridade: number; motivos: Motivo[]; evidencias: Evidencia[] };

const TEMAS: [SinalId, RegExp][] = [
  ['investimento', /\b(aporte|captacao|captou|rodada de investimento|investimentos? de r\$|investir[aá]? r\$|vai investir|financiamento aprovado|credito aprovado)\b/],
  ['expansao', /\b(expansao|expande|expandir|nov[ao]s? (unidade|loja|fabrica|filial|planta|silo|armazem|centro de distribuicao)|inaugur\w+|adquiri\w+|aquisicao|fusao)\b/],
  ['contratando', /\b(contratando|contratacao|contratar|vagas?|processo seletivo|we are hiring|hiring)\b/],
  ['lideranca', /\b(nov[ao] (ceo|cfo|cmo|cio|cto|coo|presidente|diretora?|gerente|head|vice-presidente)|assume (a|o) (presidencia|diretoria|comando|cargo)|nomead[ao])\b/],
];
/** Temas de compra presentes em um texto do listening. Sempre devolve ao menos "citada". */
export function temasDoTexto(texto: string, negativo: boolean, concorrentes: string[] = []): SinalId[] {
  const t = sem(texto), out = TEMAS.filter(([, re]) => re.test(t)).map(([s]) => s);
  if (concorrentes.some((c) => contemTermo(t, c))) out.push('concorrente');
  if (negativo) out.push('dor');
  return out.length ? out : ['citada'];
}
/** Termo inteiro dentro do texto (já sem acento), sem casar pedaço de palavra. */
export function contemTermo(textoSem: string, termo: string) {
  const x = sem(termo).trim();
  if (!x) return false;
  for (let i = textoSem.indexOf(x); i >= 0; i = textoSem.indexOf(x, i + 1)) {
    if (!/[a-z0-9]/.test(textoSem[i - 1] ?? ' ') && !/[a-z0-9]/.test(textoSem[i + x.length] ?? ' ')) return true;
  }
  return false;
}

/**
 * Trechos do texto que podem ser nome de empresa: 1 a 5 palavras seguidas, começando com maiúscula.
 * Uma palavra só não vale no começo da frase, onde qualquer palavra tem maiúscula.
 */
export function possiveisNomes(texto: string): string[] {
  const out = new Set<string>();
  for (const frase of texto.split(/[.!?\n]+/)) {
    const p = frase.trim().split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
    p.forEach((w, i) => {
      if (!/^\p{Lu}/u.test(w)) return;
      for (let n = 1; n <= 5 && i + n <= p.length; n++) {
        const s = p.slice(i, i + n).join(' ').toLowerCase();
        if (n === 1 ? i > 0 && w.length >= 4 : p[i + n - 1] !== '' && s.length >= 6) out.add(s);
      }
    });
  }
  return [...out];
}

/* ---------- Nota ---------- */
const PESO_REGRA: Record<Regra, number> = { niveis: 30, setores: 25, cargos: 25, ufs: 20 };

/** null = fora do perfil (regra obrigatória não atendida ou palavra excluída). */
export function pontuar(c: Candidato, perfil: Perfil, evidencias: Evidencia[], agora = new Date()): Nota | null {
  if (perfil.tipos.length && !perfil.tipos.includes(c.tipo)) return null;
  const alvo = sem(`${c.empresa} ${c.cargo ?? ''}`);
  if (perfil.excluir.some((x) => contemTermo(alvo, x))) return null;

  const cargo = sem(c.cargo ?? ''), nivel = nivelDoCargo(c.cargo);
  const testes: Record<Regra, [boolean, string]> = {
    setores: [!!c.setor && perfil.setores.includes(c.setor), c.setor ?? 'setor não classificado'],
    niveis: [perfil.niveis.includes(nivel), NIVEIS.find(([id]) => id === nivel)![1]],
    cargos: [perfil.cargos.some((x) => cargo.includes(sem(x))), c.cargo ?? 'cargo não informado'],
    ufs: [!!c.uf && perfil.ufs.includes(c.uf), c.uf ?? 'estado não informado'],
  };
  const motivos: Motivo[] = [];
  let soma = 0, total = 0;
  for (const [r] of REGRAS) {
    if (!perfil[r].length) continue;
    const [ok, texto] = testes[r];
    if (!ok && perfil.obrigatorias.includes(r)) return null;
    motivos.push({ regra: r, ok, texto });
    total += PESO_REGRA[r];
    if (ok) soma += PESO_REGRA[r];
  }
  // 70 pontos vêm do perfil e 30 de haver por onde falar com a pessoa
  const fit = Math.round((total ? 70 * (soma / total) : 35) + (c.email ? 15 : 0) + (c.telefone ? 8 : 0) + (c.linkedin ? 7 : 0));

  // um sinal de cada tipo (o mais recente), e cada sinal a mais rende menos que o anterior
  const porTipo = new Map<SinalId, Evidencia>();
  for (const e of evidencias) if (!porTipo.has(e.sinal) || porTipo.get(e.sinal)!.em < e.em) porTipo.set(e.sinal, e);
  const forca = (e: Evidencia) => {
    if (SEM_VALIDADE.includes(e.sinal)) return SINAIS[e.sinal].peso;
    const dias = Math.max(0, (agora.getTime() - new Date(e.em).getTime()) / 864e5);
    return SINAIS[e.sinal].peso * 0.5 ** (dias / MEIA_VIDA_DIAS);
  };
  const fortes = [...porTipo.values()].map((e) => ({ e, f: forca(e) })).filter((x) => x.f >= 5).sort((a, b) => b.f - a.f);
  const sinal = Math.round(100 * (1 - fortes.reduce((a, x) => a * (1 - x.f / 100), 1)));
  // sem sinal, a prioridade é só o perfil, com teto de 70: perfil bom não é o mesmo que momento de compra
  const prioridade = sinal ? Math.round(Math.max(0.7 * fit, 0.55 * fit + 0.45 * sinal)) : Math.round(0.7 * fit);
  return { fit, sinal, prioridade, motivos, evidencias: fortes.map((x) => x.e) };
}
export const temperatura = (n: { prioridade: number; sinal: number }) => (n.sinal > 0 && n.prioridade >= 70 ? 'quente' : n.prioridade >= 50 ? 'morno' : 'frio');

/* ---------- Sequência ---------- */
export const CANAIS_PASSO = { email: 'E-mail', linkedin: 'LinkedIn', ligacao: 'Ligação', whatsapp: 'WhatsApp' } as const;
export type CanalPasso = keyof typeof CANAIS_PASSO;
export const CONDICOES = { sempre: 'Sempre', conectou: 'Se aceitou a conexão', nao_conectou: 'Se não aceitou a conexão' } as const;
export type Condicao = keyof typeof CONDICOES;
/** `espera` são os dias depois do toque anterior. */
export type Passo = { canal: CanalPasso; espera: number; se: Condicao; assunto?: string; texto: string };

export type Alcance = { email: string | null; telefone: string | null; linkedin: string | null; whatsappOptIn: boolean; conectou: boolean };
export const podeCanal = (c: CanalPasso, a: Alcance) => c === 'email' ? !!a.email : c === 'linkedin' ? !!a.linkedin : c === 'ligacao' ? !!a.telefone : !!a.telefone && a.whatsappOptIn;

/** Próximo passo possível a partir de `de`; pula canal que a pessoa não tem e condição não atendida. null = fim. */
export function proximoPasso(passos: Passo[], de: number, a: Alcance): number | null {
  for (let i = de; i < passos.length; i++) {
    const p = passos[i];
    if (p.se === 'conectou' && !a.conectou || p.se === 'nao_conectou' && a.conectou) continue;
    if (podeCanal(p.canal, a)) return i;
  }
  return null;
}

export const VARIAVEIS = ['primeiro_nome', 'empresa', 'cargo', 'setor', 'oferta', 'sinal', 'vendedor', 'agenda'] as const;
export type Valores = Record<(typeof VARIAVEIS)[number], string>;
/** Troca {{variavel}}. Uma frase cuja variável ficou vazia sai inteira, para não sobrar texto quebrado. */
export function preencher(texto: string, v: Valores) {
  const re = /\{\{\s*(\w+)\s*\}\}/g, valor = (k: string) => (v as Record<string, string>)[k] ?? '';
  return texto.split('\n').map((linha) => (linha.match(/[^.!?]+[.!?]*\s*/g) ?? [linha])
    .filter((f) => [...f.matchAll(re)].every((m) => valor(m[1])))
    .map((f) => f.replace(re, (_, k: string) => valor(k))).join('').trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const SAIDA = 'Se não fizer sentido, me avise e eu não escrevo mais.';
export const MODELOS: Record<string, { nome: string; descricao: string; passos: Passo[] }> = {
  consultiva: { nome: 'E-mail e ligação', descricao: 'Cinco toques em 16 dias, para quem tem e-mail e telefone.', passos: [
    { canal: 'email', espera: 0, se: 'sempre', assunto: '{{empresa}}: uma pergunta rápida', texto: `Olá, {{primeiro_nome}}.\n\nVi este ponto sobre a {{empresa}}: {{sinal}}.\n\nTrabalhamos com {{oferta}}. Faz sentido olhar isso neste trimestre ou há outra prioridade na frente?\n\n{{vendedor}}\n${SAIDA}` },
    { canal: 'ligacao', espera: 3, se: 'sempre', texto: 'Confirmar se {{primeiro_nome}} decide sobre o tema, qual é o prazo e o que já tentaram. Contexto: {{oferta}}.' },
    { canal: 'email', espera: 4, se: 'sempre', assunto: 'Um caso parecido com a {{empresa}}', texto: `{{primeiro_nome}}, separei um exemplo de empresa do mesmo setor.\n\nPosso mandar o resumo de uma página?\n\n{{vendedor}}\n${SAIDA}` },
    { canal: 'whatsapp', espera: 3, se: 'sempre', texto: 'Olá, {{primeiro_nome}}. Aqui é {{vendedor}}. Prefere que eu envie as informações por aqui ou por e-mail?' },
    { canal: 'email', espera: 6, se: 'sempre', assunto: 'Encerro por aqui, {{primeiro_nome}}?', texto: 'Não quero encher sua caixa. Se o assunto voltar para a mesa, responda este e-mail e retomamos.\n\nSe preferir já marcar, minha agenda está aqui: {{agenda}}\n\n{{vendedor}}' },
  ] },
  linkedin: { nome: 'LinkedIn com e-mail de reserva', descricao: 'Convite no LinkedIn; quem não aceita recebe e-mail.', passos: [
    { canal: 'linkedin', espera: 0, se: 'sempre', texto: 'Olá, {{primeiro_nome}}. Acompanho empresas de {{setor}} e gostaria de ter você na minha rede.' },
    { canal: 'linkedin', espera: 3, se: 'conectou', texto: 'Obrigado por aceitar, {{primeiro_nome}}. Trabalho com {{oferta}}. Como a {{empresa}} resolve isso hoje?' },
    { canal: 'email', espera: 2, se: 'nao_conectou', assunto: '{{primeiro_nome}}, tentei falar pelo LinkedIn', texto: `Olá, {{primeiro_nome}}.\n\nEscrevo porque trabalhamos com {{oferta}}. Você é a pessoa certa para conversar sobre isso na {{empresa}}?\n\n{{vendedor}}\n${SAIDA}` },
    { canal: 'linkedin', espera: 5, se: 'conectou', texto: '{{primeiro_nome}}, 20 minutos esta semana ajudariam? Minha agenda: {{agenda}}' },
  ] },
  retomada: { nome: 'Retomar conversa', descricao: 'Três toques para quem já conversou com vocês.', passos: [
    { canal: 'email', espera: 0, se: 'sempre', assunto: 'Retomando nossa conversa, {{primeiro_nome}}', texto: `Olá, {{primeiro_nome}}.\n\nFalamos há algum tempo sobre {{oferta}}. O que mudou na {{empresa}} desde então?\n\n{{vendedor}}\n${SAIDA}` },
    { canal: 'ligacao', espera: 4, se: 'sempre', texto: 'Lembrar a última conversa com {{primeiro_nome}}, perguntar o que travou e se o motivo ainda existe.' },
    { canal: 'email', espera: 7, se: 'sempre', assunto: 'Vale manter este assunto aberto?', texto: 'Se agora não for a hora, me diga em que mês faz sentido voltar a falar.\n\n{{vendedor}}' },
  ] },
  longo: { nome: 'Ciclo longo', descricao: 'Quatro toques em 60 dias, para compras que demoram.', passos: [
    { canal: 'email', espera: 0, se: 'sempre', assunto: 'Uma referência para a {{empresa}}', texto: `Olá, {{primeiro_nome}}.\n\nVi este ponto sobre a {{empresa}}: {{sinal}}.\n\nTrabalhamos com {{oferta}}. Posso enviar um material curto para quando o tema entrar em pauta?\n\n{{vendedor}}\n${SAIDA}` },
    { canal: 'linkedin', espera: 10, se: 'sempre', texto: 'Olá, {{primeiro_nome}}. Escrevi há alguns dias e queria manter contato por aqui também.' },
    { canal: 'ligacao', espera: 20, se: 'sempre', texto: 'Entender com {{primeiro_nome}} quando o orçamento é definido e quem participa da decisão.' },
    { canal: 'email', espera: 30, se: 'sempre', assunto: 'Como ficou o planejamento, {{primeiro_nome}}?', texto: `Queria saber se o tema entrou no planejamento da {{empresa}}.\n\n{{vendedor}}\n${SAIDA}` },
  ] },
};

/* ---------- Respostas ---------- */
export const INTENCOES = {
  quente: 'Quer avançar', pergunta: 'Fez uma pergunta', objecao: 'Objeção', adiou: 'Agora não', indicou: 'Indicou outra pessoa', recusou: 'Sem interesse', sair: 'Pediu para sair', neutro: 'Sem posição clara',
} as const;
export type Intencao = keyof typeof INTENCOES;
export const INTENCAO_IDS = Object.keys(INTENCOES) as [Intencao, ...Intencao[]];

/** Leitura por regras, usada sem chave de IA. "Sair" vem primeiro: nunca pode ser lido como outra coisa. */
export function lerResposta(texto: string): Intencao {
  const t = sem(texto);
  if (/\b(descadastr\w*|remov(a|er|am)|me tir(a|e|em)|par(e|em|ar) de (me )?(mandar|enviar|escrever|ligar)|nao (me )?(mand|envi|escrev|lig|contat)\w+ mais|unsubscribe|opt-?out|lgpd)\b/.test(t) || /^\s*(sair|pare|parar|stop)\s*[.!]*\s*$/.test(t)) return 'sair';
  if (/\b(sem interesse|nao tenho interesse|nao temos interesse|nao me interessa|nao, obrigad[oa]|dispenso)\b/.test(t)) return 'recusou';
  if (/\b(fal(e|a|ar) com|quem cuida|responsavel (e|por)|encaminh\w+|copiei|em copia|nao sou (a|o) (pessoa|responsavel))\b/.test(t)) return 'indicou';
  if (/\b(agora nao|no momento nao|mais para frente|ano que vem|proximo (mes|ano|trimestre|semestre)|me procure em|volte a falar|depois d[aeo])\b/.test(t)) return 'adiou';
  if (/\b(caro|sem orcamento|sem verba|ja (temos|tenho|usamos|trabalhamos)|contrato vigente|nao vejo valor|satisfeit\w+ com)\b/.test(t)) return 'objecao';
  if (/\b(vamos (marcar|conversar|falar)|pode(mos)? (marcar|agendar|conversar)|(tenho|temos) interesse|quero|me liga|me ligue|agenda(r)?|reuniao|proposta|demonstracao)\b/.test(t)) return 'quente';
  if (texto.includes('?') || /\b(quanto custa|qual o preco|como funciona|quais)\b/.test(t)) return 'pergunta';
  return 'neutro';
}

export const SUGESTAO_PADRAO: Record<Intencao, string> = {
  quente: 'Ótimo, {{primeiro_nome}}. Consegue 20 minutos nesta semana? Se for mais fácil, escolha o horário aqui: {{agenda}}',
  pergunta: 'Boa pergunta, {{primeiro_nome}}. Vou confirmar os detalhes e respondo ainda hoje. Para eu ser mais preciso: qual é o cenário da {{empresa}} agora?',
  objecao: 'Entendo, {{primeiro_nome}}. O que precisaria ser diferente do que vocês têm hoje para valer uma comparação?',
  adiou: 'Combinado, {{primeiro_nome}}. Volto a falar na data que você indicou. Há algo que devo acompanhar até lá?',
  indicou: 'Obrigado pela indicação, {{primeiro_nome}}. Posso dizer que falei com você?',
  recusou: 'Obrigado por responder, {{primeiro_nome}}. Não insisto no assunto.',
  sair: '', neutro: 'Obrigado pelo retorno, {{primeiro_nome}}. O que faria este assunto ser útil para a {{empresa}} agora?',
};


/* ---------- Verificação de contato ---------- */
export type Verificacao = { campo: string; estado: 'ok' | 'atencao' | 'falta'; texto: string };
const GENERICO = /^(contato|comercial|vendas|sac|atendimento|financeiro|info|faleconosco|rh|adm|administrativo|marketing|compras)@/i, PESSOAL = /@(gmail|hotmail|outlook|yahoo|uol|bol|terra|icloud|live)\./i;
/** `mx`: o domínio recebe e-mail? null = não deu para consultar. Não confirma que a caixa da pessoa existe. */
export function verificar(c: { email: string | null; telefone: string | null; linkedin: string | null }, mx: boolean | null): Verificacao[] {
  const e = c.email?.trim() ?? '', valido = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e), d = (c.telefone ?? '').replace(/\D/g, ''), n = d.length > 11 && d.startsWith('55') ? d.slice(2) : d;
  return [
    !e ? { campo: 'E-mail', estado: 'falta', texto: 'não informado' } : !valido ? { campo: 'E-mail', estado: 'atencao', texto: 'formato inválido' } : mx === false ? { campo: 'E-mail', estado: 'atencao', texto: 'o domínio não recebe e-mail' }
      : GENERICO.test(e) ? { campo: 'E-mail', estado: 'atencao', texto: 'caixa genérica, não é da pessoa' } : { campo: 'E-mail', estado: 'ok', texto: `${mx ? 'o domínio recebe e-mail' : 'formato válido, domínio não consultado'}${PESSOAL.test(e) ? '; é um e-mail pessoal' : ''}` },
    !d ? { campo: 'Telefone', estado: 'falta', texto: 'não informado' } : /^[1-9]\d9\d{8}$/.test(n) ? { campo: 'Telefone', estado: 'ok', texto: 'formato de celular' } : /^[1-9]\d[2-5]\d{7}$/.test(n) ? { campo: 'Telefone', estado: 'ok', texto: 'formato de fixo' } : { campo: 'Telefone', estado: 'atencao', texto: 'número fora do padrão brasileiro' },
    !c.linkedin ? { campo: 'LinkedIn', estado: 'falta', texto: 'não informado' } : /linkedin\.com\/in\//i.test(c.linkedin) ? { campo: 'LinkedIn', estado: 'ok', texto: 'endereço de perfil' } : { campo: 'LinkedIn', estado: 'atencao', texto: 'não é endereço de perfil pessoal' },
  ];
}
