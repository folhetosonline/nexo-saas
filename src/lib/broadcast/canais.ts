import type { TipoConta } from '../modulos';
/**
 * Canais do Broadcast e seus limites (dez/2026). Nada aqui envia mensagem: é a regra que a simulação e o editor seguem.
 * Fontes: LinkedIn Help (convite 300, InMail 200/1.900, post 3.000, comentário 1.250, mensagem 8.000);
 * Meta WhatsApp Business Platform (template 1.024, texto livre 4.096 só na janela de 24 h);
 * Google RCS Business Messaging (texto 3.072, card título 200 e descrição 2.000, até 4 sugestões de 25).
 */
export type CanalId = 'email' | 'whatsapp' | 'rcs' | 'li_post' | 'li_comentario' | 'li_messenger' | 'li_inmail' | 'li_convite';

export type Campo = { id: 'assunto' | 'texto' | 'titulo' | 'botoes'; rotulo: string; max: number; recomendado?: number; obrigatorio?: boolean };
export type Canal = {
  id: CanalId; nome: string; curto: string; cor: string; grupo: 'Mensageria' | 'E-mail' | 'LinkedIn';
  campos: Campo[]; umParaMuitos?: boolean; requisito: string; regra: string;
  /** Premissas de funil por envio elegível (fração). */
  taxas: { entrega: number; abertura: number; resposta: number; positiva: number; optout: number };
};

export const CANAIS: Record<CanalId, Canal> = {
  email: {
    id: 'email', nome: 'E-mail', curto: 'E-mail', cor: '#E0B04E', grupo: 'E-mail',
    campos: [{ id: 'assunto', rotulo: 'Assunto', max: 150, recomendado: 60, obrigatorio: true }, { id: 'texto', rotulo: 'Corpo', max: 5000, recomendado: 1200, obrigatorio: true }],
    requisito: 'contato com e-mail', regra: 'Toda mensagem leva link de descadastro (LGPD); bounce e opt-out saem da régua.',
    taxas: { entrega: 0.95, abertura: 0.42, resposta: 0.06, positiva: 0.45, optout: 0.012 },
  },
  whatsapp: {
    id: 'whatsapp', nome: 'WhatsApp Business API · agente', curto: 'WhatsApp', cor: '#25D366', grupo: 'Mensageria',
    campos: [{ id: 'texto', rotulo: 'Template (abre a conversa)', max: 1024, obrigatorio: true }, { id: 'botoes', rotulo: 'Botões de resposta rápida (um por linha)', max: 3 }],
    requisito: 'telefone com opt-in registrado', regra: 'Fora da janela de 24 h só sai template aprovado pela Meta. Quando o contato responde, o agente conversa em texto livre (até 4.096) e passa para um humano se pedirem.',
    taxas: { entrega: 0.97, abertura: 0.88, resposta: 0.24, positiva: 0.55, optout: 0.02 },
  },
  rcs: {
    id: 'rcs', nome: 'RCS · mensagem rica', curto: 'RCS', cor: '#4C8BF5', grupo: 'Mensageria',
    campos: [{ id: 'titulo', rotulo: 'Título do card', max: 200, obrigatorio: true }, { id: 'texto', rotulo: 'Descrição do card', max: 2000, obrigatorio: true }, { id: 'botoes', rotulo: 'Sugestões (até 4, 25 caracteres cada)', max: 4 }],
    requisito: 'celular com RCS ativo (Android/Google Messages; iOS 18+)', regra: 'Remetente verificado com logo. Sem RCS no aparelho, cai para SMS de 160 caracteres.',
    taxas: { entrega: 0.93, abertura: 0.74, resposta: 0.11, positiva: 0.5, optout: 0.015 },
  },
  li_post: {
    id: 'li_post', nome: 'LinkedIn · post', curto: 'Post', cor: '#0A66C2', grupo: 'LinkedIn', umParaMuitos: true,
    campos: [{ id: 'texto', rotulo: 'Texto do post', max: 3000, recomendado: 1300, obrigatorio: true }],
    requisito: 'perfil da empresa ou do vendedor', regra: 'Um post para todos: alcança as conexões do público; quem reage ou comenta vira sinal para o próximo passo.',
    taxas: { entrega: 1, abertura: 0.32, resposta: 0.03, positiva: 0.6, optout: 0 },
  },
  li_comentario: {
    id: 'li_comentario', nome: 'LinkedIn · comentário', curto: 'Comentário', cor: '#0A66C2', grupo: 'LinkedIn',
    campos: [{ id: 'texto', rotulo: 'Comentário no post mais recente do contato', max: 1250, recomendado: 300, obrigatorio: true }],
    requisito: 'perfil no LinkedIn com post recente', regra: 'Aquece antes do convite: comentário útil, sem venda.',
    taxas: { entrega: 1, abertura: 0.6, resposta: 0.12, positiva: 0.7, optout: 0 },
  },
  li_convite: {
    id: 'li_convite', nome: 'LinkedIn · convite com nota', curto: 'Convite', cor: '#0A66C2', grupo: 'LinkedIn',
    campos: [{ id: 'texto', rotulo: 'Nota do convite', max: 300, obrigatorio: true }],
    requisito: 'perfil no LinkedIn, ainda não conectado', regra: 'Máximo de 300 caracteres. Limite prudente de 100 convites por semana por perfil.',
    taxas: { entrega: 1, abertura: 0.8, resposta: 0.08, positiva: 0.6, optout: 0 },
  },
  li_messenger: {
    id: 'li_messenger', nome: 'LinkedIn · mensagem (Messenger)', curto: 'Messenger', cor: '#0A66C2', grupo: 'LinkedIn',
    campos: [{ id: 'texto', rotulo: 'Mensagem', max: 8000, recomendado: 600, obrigatorio: true }],
    requisito: 'conexão de 1º grau', regra: 'Só para quem já é conexão (aceitou o convite).',
    taxas: { entrega: 1, abertura: 0.7, resposta: 0.18, positiva: 0.55, optout: 0.005 },
  },
  li_inmail: {
    id: 'li_inmail', nome: 'LinkedIn · InMail', curto: 'InMail', cor: '#0A66C2', grupo: 'LinkedIn',
    campos: [{ id: 'assunto', rotulo: 'Assunto', max: 200, obrigatorio: true }, { id: 'texto', rotulo: 'Mensagem', max: 1900, recomendado: 400, obrigatorio: true }],
    requisito: 'perfil no LinkedIn e crédito de InMail', regra: 'Gasta 1 crédito por envio (premissa: 50 por mês no Sales Navigator); crédito volta se responderem em 90 dias.',
    taxas: { entrega: 1, abertura: 0.57, resposta: 0.1, positiva: 0.5, optout: 0.004 },
  },
};
export const ORDEM_CANAIS: CanalId[] = ['whatsapp', 'rcs', 'email', 'li_convite', 'li_messenger', 'li_inmail', 'li_comentario', 'li_post'];
export const LIMITES = { convitesSemana: 100, inmailMes: 50, smsFallback: 160, waLivre: 4096, rcsSugestao: 25 };

export type Contato = {
  id: string; nome: string; cargo: string | null; empresa: string; contaId: string; tipo: TipoConta;
  municipio: string | null; uf: string | null; cultura: string | null; areaHa: number | null; etapa: string | null;
  email: string | null; telefone: string | null; whatsappOptIn: boolean; optOut: boolean;
  /** Opt-in de SMS/RCS registrado: exigido para o disparo real. */ smsOptIn?: boolean;
};

/** Variáveis aceitas nos textos. */
export const VARIAVEIS = ['nome', 'primeiro_nome', 'empresa', 'cargo', 'municipio', 'uf', 'cultura', 'area', 'vendedor'] as const;
export function preencher(t: string, c: Contato, vendedor = 'Equipe NEXO') {
  const v: Record<string, string> = {
    nome: c.nome, primeiro_nome: c.id.startsWith('conta-') ? (c.tipo === 'produtor' ? 'produtor' : 'equipe') : c.nome.split(' ')[0], empresa: c.empresa.replace(' (exemplo)', ''), cargo: c.cargo ?? 'responsável',
    municipio: c.municipio ?? 'sua região', uf: c.uf ?? '', cultura: (c.cultura ?? 'lavoura').toLowerCase(),
    area: c.areaHa ? `${Math.round(c.areaHa).toLocaleString('pt-BR')} ha` : 'sua área', vendedor,
  };
  return t.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => v[k] ?? m);
}

export type Formato = 'texto' | 'midia' | 'foto' | 'carrossel';
export type Card = { titulo?: string; texto: string; midia: string; botoes?: string };
export type Passo = { id: string; dia: number; canal: CanalId; condicao: Condicao; assunto?: string; titulo?: string; texto: string; botoes?: string; formato?: Formato; midia?: string; /** Botão que abre um site. */ link?: string; linkTexto?: string; cards?: Card[]; /** Passo desligado: fica na régua, mas não simula nem envia. */ desligado?: boolean };

/** Mídias de exemplo (vídeos curtos de 6 s gerados do próprio mapa, 640×360, sem áudio). */
export const MIDIAS: Record<string, { nome: string; video: string; poster: string; dur: number }> = {
  maquinario: { nome: 'Colheitadeira sem hipoteca', video: '/broadcast/maquinario.mp4', poster: '/broadcast/maquinario.jpg', dur: 6 },
  silos: { nome: 'Silos e armazém em ondas', video: '/broadcast/silos.mp4', poster: '/broadcast/silos.jpg', dur: 6 },
  frota: { nome: 'Frota para a colheita', video: '/broadcast/frota.mp4', poster: '/broadcast/frota.jpg', dur: 6 },
};
/**
 * Mídia de um passo: uma das prontas do NEXO (chave de MIDIAS) ou um arquivo enviado pelo usuário ("m/<id>.mp4|jpg|png", servido em /m/...).
 * As prontas têm vídeo e foto; o arquivo enviado é uma coisa ou outra.
 */
const PROPRIA = /^m\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|jpg|png)$/;
export function midiaDe(ref: string | undefined, tipo: 'video' | 'foto'): string | null {
  if (!ref) return null;
  if (Object.hasOwn(MIDIAS, ref)) return tipo === 'video' ? MIDIAS[ref].video : MIDIAS[ref].poster;
  const ext = ref.match(PROPRIA)?.[1];
  return ext && (ext === 'mp4') === (tipo === 'video') ? `/${ref}` : null;
}
export const LINK_MAX = { texto: 20, url: 1000 };
/** Link do botão: só https, com domínio de verdade. */
export function linkValido(u: string | undefined): boolean {
  if (!u || u.length > LINK_MAX.url) return false;
  try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.includes('.') && !x.username; } catch { return false; }
}

/** Limites de mídia: WhatsApp (template com cabeçalho de mídia e carrossel de cards) e RCS (card rico e carrossel). */
export const LIMITES_MIDIA = {
  whatsapp: { cardsMin: 2, cardsMax: 10, cardTexto: 160, cardBotoes: 2, botao: 25, rodape: 60, videoMB: 16 },
  rcs: { cardsMin: 2, cardsMax: 10, cardTitulo: 200, cardTexto: 2000, cardBotoes: 4, botao: 25, videoMB: 100 },
};
export const FORMATOS: Partial<Record<CanalId, { id: Formato; nome: string }[]>> = {
  whatsapp: [{ id: 'texto', nome: 'Texto com botões' }, { id: 'midia', nome: 'Vídeo no cabeçalho' }, { id: 'foto', nome: 'Foto com link' }, { id: 'carrossel', nome: 'Carrossel de mídia' }],
  rcs: [{ id: 'texto', nome: 'Card rico com imagem' }, { id: 'midia', nome: 'Card com vídeo' }, { id: 'foto', nome: 'Foto com link' }, { id: 'carrossel', nome: 'Carrossel de cards' }],
};

export type Condicao = 'todos' | 'sem_resposta' | 'abriu_sem_resposta' | 'conectado' | 'nao_conectado';
export const CONDICOES: Record<Condicao, string> = {
  todos: 'Todos os ativos', sem_resposta: 'Quem não respondeu', abriu_sem_resposta: 'Abriu e não respondeu', conectado: 'Já conectados no LinkedIn', nao_conectado: 'Ainda não conectados',
};

/** Erros e avisos do passo, já com as variáveis preenchidas para o contato mais longo do público. */
export function validar(p: Passo, amostra: Contato[]) {
  const c = CANAIS[p.canal], erros: string[] = [], avisos: string[] = [];
  const pior = (t: string) => Math.max(t.length, ...amostra.map((x) => preencher(t, x).length));
  const carrosselRcs = p.canal === 'rcs' && p.formato === 'carrossel';
  for (const f of carrosselRcs ? [] : c.campos) {
    if (f.id === 'botoes') {
      if (p.formato === 'carrossel') continue;
      const bs = (p.botoes ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
      if (bs.length > f.max) erros.push(`${f.rotulo}: no máximo ${f.max}`);
      bs.forEach((b) => b.length > (p.canal === 'whatsapp' ? 20 : LIMITES.rcsSugestao) && erros.push(`Botão “${b}” passa de ${p.canal === 'whatsapp' ? 20 : 25} caracteres`));
      continue;
    }
    const t = (f.id === 'assunto' ? p.assunto : f.id === 'titulo' ? p.titulo : p.texto) ?? '';
    if (f.obrigatorio && !t.trim()) { erros.push(`${f.rotulo} vazio`); continue; }
    const n = pior(t);
    if (n > f.max) erros.push(`${f.rotulo}: ${n.toLocaleString('pt-BR')} de ${f.max.toLocaleString('pt-BR')} caracteres (com as variáveis preenchidas)`);
    else if (f.recomendado && n > f.recomendado) avisos.push(`${f.rotulo} acima do recomendado (${f.recomendado.toLocaleString('pt-BR')}): chega a ${n.toLocaleString('pt-BR')} com os dados do contato mais longo`);
  }
  if ((p.canal === 'whatsapp' || p.canal === 'rcs') && p.formato === 'carrossel') {
    const L = LIMITES_MIDIA[p.canal], cs = p.cards ?? [];
    if (cs.length < L.cardsMin || cs.length > L.cardsMax) erros.push(`Carrossel: de ${L.cardsMin} a ${L.cardsMax} cards (agora ${cs.length})`);
    cs.forEach((cd, i) => {
      const tt = pior(cd.texto), lim = p.canal === 'whatsapp' ? LIMITES_MIDIA.whatsapp.cardTexto : LIMITES_MIDIA.rcs.cardTexto;
      if (!cd.texto.trim()) erros.push(`Card ${i + 1}: texto vazio`); else if (tt > lim) erros.push(`Card ${i + 1}: texto com ${tt} de ${lim} caracteres`);
      if (p.canal === 'rcs' && cd.titulo && pior(cd.titulo) > LIMITES_MIDIA.rcs.cardTitulo) erros.push(`Card ${i + 1}: título acima de 200`);
      if (!MIDIAS[cd.midia]) erros.push(`Card ${i + 1}: escolha a mídia`);
      const bs = (cd.botoes ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
      if (bs.length > L.cardBotoes) erros.push(`Card ${i + 1}: no máximo ${L.cardBotoes} botões`);
      bs.forEach((x) => x.length > L.botao && erros.push(`Card ${i + 1}: botão “${x}” passa de ${L.botao}`));
    });
    if (p.canal === 'whatsapp' && cs.length && new Set(cs.map((cd) => MIDIAS[cd.midia]?.video ? 'video' : 'imagem')).size > 1) erros.push('WhatsApp: todos os cards do carrossel precisam do mesmo tipo de mídia');
  }
  if (p.formato === 'midia' && !midiaDe(p.midia, 'video')) erros.push('Escolha o vídeo');
  if (p.formato === 'foto' && !midiaDe(p.midia, 'foto')) erros.push('Escolha a foto');
  if (p.formato === 'foto' && !p.link?.trim()) avisos.push('Sem o link do botão, sai só a foto com o texto');
  if (FORMATOS[p.canal] && p.formato !== 'carrossel' && p.link?.trim()) {
    if (!linkValido(p.link.trim())) erros.push('O link do botão precisa começar com https://');
    if (!p.linkTexto?.trim()) erros.push('Escreva o texto do botão do link'); else if (p.linkTexto.trim().length > LINK_MAX.texto) erros.push(`Texto do botão do link: até ${LINK_MAX.texto} caracteres`);
  }
  if (p.canal === 'email' && !/descadastr|sair da lista|não quer receber/i.test(p.texto)) avisos.push('Inclua a frase de descadastro (o rodapé já leva o link)');
  if (p.canal === 'li_messenger' && p.condicao !== 'conectado') avisos.push('Messenger só chega a conexões: a simulação pula quem não está conectado');
  if (p.canal === 'li_convite' && p.condicao === 'conectado') erros.push('Convite para quem já é conexão não faz sentido');
  return { erros, avisos };
}
