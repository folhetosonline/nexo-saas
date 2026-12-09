/**
 * Simulação da régua: percorre os passos dia a dia para cada contato, com as regras de cada canal
 * (opt-in, janela de 24 h, conexão no LinkedIn, créditos de InMail, limite de convites) e as taxas de premissa.
 * Determinística: a mesma régua e o mesmo público dão sempre o mesmo resultado. Nada é enviado.
 */
import { CONSORCIO_PADRAO, simularConsorcio } from '@/lib/engines/consorcio';
import { CANAIS, LIMITES, preencher, type CanalId, type Contato, type Passo } from './canais';

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  // finalizador (murmur3) para descorrelacionar chaves que só mudam no sufixo
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
export const rnd = (...k: (string | number)[]) => (hash(k.join('|')) % 100000) / 100000;

/** Atributos que só a plataforma conhece (perfil, grau de conexão, aparelho com RCS). Na simulação, sorteados de forma estável por contato. */
export function perfilSimulado(c: Contato) {
  const temLi = rnd(c.id, 'li') < (c.tipo === 'instituicao' ? 0.92 : 0.72);
  const g = rnd(c.id, 'grau');
  return {
    linkedin: temLi, grau: !temLi ? null : g < 0.15 ? 1 : g < 0.62 ? 2 : 3,
    postRecente: temLi && rnd(c.id, 'post') < 0.55,
    rcs: !!c.telefone && rnd(c.id, 'rcs') < 0.62,
    seguidores: temLi ? Math.round(150 + rnd(c.id, 'seg') * 2400) : 0,
  };
}

export type Evento = { dia: number; hora: string; canal: CanalId | 'agente'; passo?: string; tipo: 'enviado' | 'entregue' | 'aberto' | 'respondeu' | 'aceitou' | 'optout' | 'pulado' | 'bounce' | 'sms' | 'reuniao' | 'humano' | 'reagiu'; detalhe: string };
export type Msg = { de: 'contato' | 'agente' | 'ferramenta' | 'humano'; texto: string; hora: string };
export type Status = 'em régua' | 'respondeu' | 'reunião agendada' | 'com vendedor' | 'opt-out' | 'concluiu sem resposta' | 'fora da régua';
export type ResultadoPasso = { passo: string; canal: CanalId; dia: number; elegiveis: number; enviados: number; entregues: number; abertos: number; respostas: number; positivas: number; optouts: number; pulados: Record<string, number> };

const hh = (k: string, ini = 8, fim = 18) => { const m = Math.floor(rnd(k, 'h') * (fim - ini) * 60) + ini * 60; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** Hora posterior a `base` (mesmo dia), até `max` minutos depois. */
const depois = (base: string, k: string, max = 240) => { const [h, m] = base.split(':').map(Number); const x = Math.min(23 * 60 + 50, h * 60 + m + 1 + Math.floor(rnd(k, 'd') * max)); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Conversa do agente de WhatsApp depois que o contato responde: intenção, ferramentas chamadas e desfecho. */
export function conversaAgente(c: Contato, positiva: boolean, hora: string, vendedor: string): { msgs: Msg[]; desfecho: Status } {
  const sim = simularConsorcio(CONSORCIO_PADRAO), parc = brl(sim.parcelaMensal), nome = c.nome.split(' ')[0];
  const t = (i: number) => { const [h, m] = hora.split(':').map(Number); const x = h * 60 + m + i * 2; return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
  const area = c.areaHa ? `${Math.round(c.areaHa).toLocaleString('pt-BR')} ha` : 'a área';
  const i = rnd(c.id, 'intencao');
  if (!positiva) {
    if (i < 0.5) return { desfecho: 'opt-out', msgs: [
      { de: 'contato', texto: 'Não tenho interesse. Pode tirar meu número.', hora: t(0) },
      { de: 'ferramenta', texto: 'registrar_optout(canal="whatsapp", contato) → ok; contato sai de todas as réguas', hora: t(0) },
      { de: 'agente', texto: `Feito, ${nome}. Seu número saiu da nossa lista e você não recebe mais mensagens. Obrigado pela resposta.`, hora: t(1) },
    ] };
    return { desfecho: 'respondeu', msgs: [
      { de: 'contato', texto: 'Agora estou no meio do plantio, sem tempo.', hora: t(0) },
      { de: 'agente', texto: `Entendo, ${nome}, plantio é prioridade. Posso te chamar depois da janela de plantio, daqui a uns 30 dias?`, hora: t(1) },
      { de: 'contato', texto: 'Pode ser.', hora: t(4) },
      { de: 'ferramenta', texto: 'agendar_retorno(dias=30, motivo="plantio") → tarefa criada no CRM', hora: t(4) },
    ] };
  }
  if (i < 0.4) return { desfecho: 'reunião agendada', msgs: [
    { de: 'contato', texto: 'Quanto fica a parcela para uma colheitadeira de 1 milhão?', hora: t(0) },
    { de: 'ferramenta', texto: `simular_consorcio(carta=1.000.000, prazo=${CONSORCIO_PADRAO.prazoMeses}, taxa_adm=${CONSORCIO_PADRAO.taxaAdm}%) → parcela ${parc}/mês`, hora: t(0) },
    { de: 'agente', texto: `${nome}, numa carta de R$ 1 milhão em ${CONSORCIO_PADRAO.prazoMeses} meses a parcela fica em ${parc} por mês, sem juros compostos e sem hipotecar a fazenda. Para ${area}, isso dá menos de ${Math.max(1, Math.round(sim.esforcoHaAno.consorcio))} ha de margem por ano. Quer ver isso com o ${vendedor} numa conversa de 20 minutos?`, hora: t(1) },
    { de: 'contato', texto: 'Quero. Pode ser quinta de manhã?', hora: t(6) },
    { de: 'ferramenta', texto: `agendar_reuniao(quinta 09:00, com=${vendedor}) → convite enviado e oportunidade movida para Qualificada`, hora: t(6) },
    { de: 'agente', texto: 'Combinado: quinta às 9h. Mandei o convite com o link. Até lá!', hora: t(7) },
  ] };
  if (i < 0.75) return { desfecho: 'reunião agendada', msgs: [
    { de: 'contato', texto: 'Qual a taxa de juros?', hora: t(0) },
    { de: 'agente', texto: `Consórcio não tem juros, ${nome}. Tem taxa de administração de ${CONSORCIO_PADRAO.taxaAdm}% diluída em ${CONSORCIO_PADRAO.prazoMeses} meses e fundo de reserva de ${CONSORCIO_PADRAO.fundoReserva}%. Em ondas, você contempla uma carta por safra, sem empilhar parcela.`, hora: t(1) },
    { de: 'contato', texto: 'Interessante. Me manda uma simulação.', hora: t(5) },
    { de: 'ferramenta', texto: `gerar_proposta(conta="${c.empresa.replace(' (exemplo)', '')}", ondas=${CONSORCIO_PADRAO.ondas}) → PDF anexado`, hora: t(5) },
    { de: 'agente', texto: `Segue a simulação em ${CONSORCIO_PADRAO.ondas} ondas. Posso marcar 20 minutos com o ${vendedor} para tirar dúvidas?`, hora: t(6) },
    { de: 'contato', texto: 'Pode marcar segunda.', hora: t(15) },
    { de: 'ferramenta', texto: `agendar_reuniao(segunda 10:00, com=${vendedor}) → convite enviado`, hora: t(15) },
  ] };
  return { desfecho: 'com vendedor', msgs: [
    { de: 'contato', texto: 'Prefiro falar com uma pessoa.', hora: t(0) },
    { de: 'ferramenta', texto: `transferir_para_humano(${vendedor}) → conversa atribuída, histórico anexado`, hora: t(0) },
    { de: 'agente', texto: `Claro, ${nome}. O ${vendedor} já recebeu nossa conversa e te responde por aqui.`, hora: t(1) },
    { de: 'humano', texto: `Oi ${nome}, aqui é o ${vendedor}. Vi que você tem ${area} em ${c.municipio ?? 'sua região'}. Posso te ligar às 16h?`, hora: t(12) },
  ] };
}

export function simular(passos: Passo[], publico: Contato[], opts: { vendedor?: string; semente?: string; smsFallback?: boolean } = {}) {
  const vendedor = opts.vendedor ?? 'consultor NEXO', seed = opts.semente ?? 'v1';
  const ordem = [...passos].sort((a, b) => a.dia - b.dia);
  const porPasso: ResultadoPasso[] = ordem.map((p) => ({ passo: p.id, canal: p.canal, dia: p.dia, elegiveis: 0, enviados: 0, entregues: 0, abertos: 0, respostas: 0, positivas: 0, optouts: 0, pulados: {} }));
  const convitesSemana: Record<number, number> = {}; let inmails = 0;
  const pular = (r: ResultadoPasso, motivo: string) => { r.pulados[motivo] = (r.pulados[motivo] ?? 0) + 1; };

  const porContato = publico.map((c) => {
    const pf = perfilSimulado(c), ev: Evento[] = [];
    let status: Status = c.optOut ? 'fora da régua' : 'em régua', conectadoEm: number | null = pf.grau === 1 ? -1 : null, abriu = false, comentou = false, engajou = false;
    let conversa: Msg[] | null = null, convidadoEm: number | null = null;
    ordem.forEach((p, k) => {
      const r = porPasso[k], canal = CANAIS[p.canal], key = `${seed}|${c.id}|${p.id}`, hora = hh(key);
      const ativo = status === 'em régua';
      if (!ativo) return;
      // 'sem_resposta': quem respondeu já saiu da régua acima
      if (p.condicao === 'abriu_sem_resposta' && !abriu) return;
      const conectado = conectadoEm != null && conectadoEm <= p.dia;
      if (p.condicao === 'conectado' && !conectado) { if (p.canal.startsWith('li_')) pular(r, 'não conectado'); return; }
      if (p.condicao === 'nao_conectado' && conectado) return;
      r.elegiveis++;
      // requisitos do canal
      const req = (() => {
        switch (p.canal) {
          case 'email': return c.email ? null : 'sem e-mail';
          case 'whatsapp': return !c.telefone ? 'sem telefone' : !c.whatsappOptIn ? 'sem opt-in de WhatsApp' : null;
          case 'rcs': return !c.telefone ? 'sem telefone' : !pf.rcs && !opts.smsFallback ? 'aparelho sem RCS' : null;
          case 'li_comentario': return !pf.linkedin ? 'sem perfil no LinkedIn' : !pf.postRecente ? 'sem post recente' : null;
          case 'li_convite': {
            if (!pf.linkedin) return 'sem perfil no LinkedIn';
            if (conectado) return 'já conectado';
            if (convidadoEm != null) return 'convite pendente';
            const w = Math.floor(p.dia / 7); if ((convitesSemana[w] ?? 0) >= LIMITES.convitesSemana) return 'limite semanal de convites';
            return null;
          }
          case 'li_messenger': return !pf.linkedin ? 'sem perfil no LinkedIn' : !conectado ? 'não conectado' : null;
          case 'li_inmail': return !pf.linkedin ? 'sem perfil no LinkedIn' : inmails >= LIMITES.inmailMes ? 'sem crédito de InMail' : null;
          case 'li_post': return !pf.linkedin ? 'sem perfil no LinkedIn' : null;
        }
      })();
      if (req) { pular(r, req); ev.push({ dia: p.dia, hora, canal: p.canal, passo: p.id, tipo: 'pulado', detalhe: req }); return; }
      if (p.canal === 'li_convite') { const w = Math.floor(p.dia / 7); convitesSemana[w] = (convitesSemana[w] ?? 0) + 1; convidadoEm = p.dia; }
      if (p.canal === 'li_inmail') inmails++;

      const sms = p.canal === 'rcs' && !pf.rcs;
      // mídia rica: vídeo no cabeçalho ou carrossel engajam mais (premissa); no SMS de fallback a mídia vira link
      const fx = sms ? 1 : p.formato === 'carrossel' ? 1.25 : p.formato === 'midia' ? 1.15 : 1;
      const tx0 = sms ? { ...canal.taxas, abertura: 0.55, resposta: 0.05 } : canal.taxas;
      const tx = { ...tx0, abertura: Math.min(0.97, tx0.abertura * (fx > 1 ? 1.05 : 1)), resposta: Math.min(0.9, tx0.resposta * fx) };
      r.enviados++;
      if (p.canal === 'li_post') {
        if (rnd(key, 'viu') < tx.abertura) { r.entregues++; r.abertos++; abriu = true; ev.push({ dia: p.dia, hora, canal: p.canal, passo: p.id, tipo: 'aberto', detalhe: 'viu o post no feed' }); if (rnd(key, 'reage') < 0.35) { engajou = true; ev.push({ dia: p.dia, hora: depois(hora, key + 'r'), canal: p.canal, passo: p.id, tipo: 'reagiu', detalhe: 'reagiu ao post' }); } }
        else r.entregues++;
        return;
      }
      ev.push({ dia: p.dia, hora, canal: p.canal, passo: p.id, tipo: sms ? 'sms' : 'enviado', detalhe: sms ? `sem RCS: enviado como SMS (${LIMITES.smsFallback} caracteres)` : p.canal === 'whatsapp' ? 'template aprovado (fora da janela de 24 h)' : p.canal === 'li_inmail' ? `1 crédito de InMail (${inmails}/${LIMITES.inmailMes})` : 'enviado' });
      if (rnd(key, 'entrega') >= tx.entrega) { ev.push({ dia: p.dia, hora, canal: p.canal, passo: p.id, tipo: 'bounce', detalhe: p.canal === 'email' ? 'bounce: caixa inexistente' : 'não entregue' }); if (p.canal === 'email') status = 'fora da régua'; return; }
      r.entregues++; ev.push({ dia: p.dia, hora, canal: p.canal, passo: p.id, tipo: 'entregue', detalhe: p.canal === 'whatsapp' ? '✓✓ entregue' : 'entregue' });
      let pa = tx.abertura; if (p.canal === 'li_convite') pa = 0.85;
      if (rnd(key, 'abre') >= pa) return;
      r.abertos++; abriu = true;
      ev.push({ dia: p.dia, hora: depois(hora, key + 'a'), canal: p.canal, passo: p.id, tipo: 'aberto', detalhe: p.canal === 'whatsapp' || p.canal === 'rcs' ? 'lida' : p.canal === 'li_convite' ? 'viu o convite' : 'aberto' });
      if (p.canal === 'li_convite') {
        const pAceite = 0.3 + (comentou ? 0.15 : 0) + (engajou ? 0.1 : 0) + (c.tipo === 'instituicao' ? 0.05 : 0);
        if (rnd(key, 'aceita') < pAceite) { const d = p.dia + 1 + Math.floor(rnd(key, 'quando') * 3); conectadoEm = d; ev.push({ dia: d, hora: hh(key + 'c'), canal: p.canal, passo: p.id, tipo: 'aceitou', detalhe: 'aceitou o convite: agora é conexão de 1º grau' }); }
      }
      if (p.canal === 'li_comentario') { comentou = true; }
      if (rnd(key, 'optout') < tx.optout) { r.optouts++; status = 'opt-out'; ev.push({ dia: p.dia, hora: depois(hora, key + 'o', 300), canal: p.canal, passo: p.id, tipo: 'optout', detalhe: p.canal === 'email' ? 'clicou em descadastrar' : 'pediu para não receber mais' }); return; }
      const boost = c.etapa === 'qualificada' || c.etapa === 'proposta' ? 1.4 : 1;
      if (rnd(key, 'responde') >= Math.min(0.9, tx.resposta * boost)) return;
      r.respostas++;
      const positiva = rnd(key, 'positiva') < tx.positiva; if (positiva) r.positivas++;
      const ha = ev[ev.length - 1]?.hora ?? hora, hr = depois(ha, key + 'resp', 180);
      if (p.canal === 'li_comentario') { ev.push({ dia: p.dia, hora: hr, canal: p.canal, passo: p.id, tipo: 'respondeu', detalhe: 'respondeu ao comentário (aquecido para o convite)' }); return; }
      ev.push({ dia: p.dia, hora: hr, canal: p.canal, passo: p.id, tipo: 'respondeu', detalhe: positiva ? 'resposta positiva' : 'resposta negativa' });
      if (p.canal === 'whatsapp') {
        const cv = conversaAgente(c, positiva, hr, vendedor); conversa = cv.msgs; status = cv.desfecho;
        ev.push({ dia: p.dia, hora: hr, canal: 'agente', passo: p.id, tipo: cv.desfecho === 'reunião agendada' ? 'reuniao' : cv.desfecho === 'com vendedor' ? 'humano' : cv.desfecho === 'opt-out' ? 'optout' : 'respondeu', detalhe: `agente: ${cv.desfecho} (janela de 24 h aberta, texto livre)` });
        if (cv.desfecho === 'opt-out') r.optouts++;
      } else {
        status = positiva ? (rnd(key, 'reuniao') < 0.45 ? 'reunião agendada' : 'respondeu') : 'respondeu';
        if (status === 'reunião agendada') ev.push({ dia: p.dia + 1, hora: '10:00', canal: p.canal, passo: p.id, tipo: 'reuniao', detalhe: `vendedor marcou reunião (${vendedor})` });
      }
    });
    if (status === 'em régua') status = 'concluiu sem resposta';
    return { contato: c, perfil: pf, eventos: ev.sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora)), status, conversa };
  });
  const cont = (s: Status) => porContato.filter((x) => x.status === s).length;
  const ativos = publico.filter((c) => !c.optOut).length;
  const alcancados = porContato.filter((x) => x.eventos.some((e) => e.tipo === 'entregue' || e.tipo === 'aberto')).length;
  return {
    porPasso, porContato,
    totais: { publico: publico.length, ativos, alcancados, responderam: porContato.filter((x) => x.eventos.some((e) => e.tipo === 'respondeu')).length, reunioes: cont('reunião agendada'), vendedor: cont('com vendedor'), optouts: cont('opt-out'), semResposta: cont('concluiu sem resposta') },
    limites: { convitesSemana, inmails },
    duracao: Math.max(0, ...ordem.map((p) => p.dia)),
  };
}
export type Simulacao = ReturnType<typeof simular>;
export { preencher };
