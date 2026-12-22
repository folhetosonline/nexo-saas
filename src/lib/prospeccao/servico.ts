import 'server-only';
import { and, asc, count, desc, eq, gte, inArray, isNotNull, like, lte, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@/db';
import { REGRAS_NIVEL } from '../contatos/classificar';
import { MODULOS, ehModulo, produtoDoTipo, type ModuloId, type TipoConta } from '../modulos';
import { moveStage } from '../services';
import { emit } from '../webhooks/outbound';
import {
  lerResposta, possiveisNomes, pontuar, preencher, proximoPasso, SUGESTAO_PADRAO, temasDoTexto, temperatura,
  type Candidato, type Evidencia, type Intencao, type Passo, type Perfil, type SinalId, type Valores,
} from './motor';

const { accounts: A, contacts: C, municipalities: M, opportunities: O, signals: S, prospectAgents: AG, prospectLeads: L, prospectMessages: MSG } = schema;
export type Agente = typeof AG.$inferSelect;
export type Lead = typeof L.$inferSelect;
export type Mensagem = typeof MSG.$inferSelect;

const DIA = 864e5;
const atras = (dias: number) => new Date(Date.now() - dias * DIA);
const UF = sql<string | null>`coalesce(${M.uf}, ${A.uf})`;
const NIVEL = sql<string>`case when coalesce(trim(${C.role}), '') = '' then 'sem-cargo' ${sql.join(REGRAS_NIVEL.map(([n, re]) => sql`when ${C.role} ~* ${re} then ${n}`), sql` `)} else 'analista' end`;
const contem = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;
const lotes = <T,>(v: T[], n: number) => Array.from({ length: Math.ceil(v.length / n) }, (_, i) => v.slice(i * n, i * n + n));

/* ---------- Agentes ---------- */
export type DadosAgente = Pick<Agente, 'name' | 'oferta' | 'agenda' | 'perfil' | 'sinais' | 'concorrentes' | 'passos' | 'modo' | 'aprovacao' | 'limiteDia'>;

export const agentes = (org: string, modulo?: ModuloId) => db.select().from(AG).where(and(eq(AG.orgId, org), modulo && eq(AG.modulo, modulo))).orderBy(asc(AG.createdAt));
export async function agente(org: string, id: string) {
  return (await db.select().from(AG).where(and(eq(AG.orgId, org), eq(AG.id, id))))[0] ?? null;
}
/** Todo agente nasce pausado: só procura gente depois que alguém revisa e liga. */
export async function criarAgente(org: string, modulo: ModuloId, d: DadosAgente, ownerId: string | null) {
  return (await db.insert(AG).values({ ...d, orgId: org, modulo, ownerId, status: 'pausado' }).returning())[0];
}
export const salvarAgente = (org: string, id: string, d: Partial<DadosAgente> & { status?: Agente['status'] }) =>
  db.update(AG).set({ ...d, updatedAt: new Date() }).where(and(eq(AG.orgId, org), eq(AG.id, id)));

/** Perfil parecido com quem já comprou: setores, estados e níveis mais comuns nas contas ganhas do módulo. */
export async function perfilDosClientes(org: string, modulo: ModuloId): Promise<{ perfil: Perfil; contas: number } | null> {
  const rows = await db.select({ conta: A.id, tipo: A.type, setor: A.setor, uf: UF, nivel: sql<string | null>`case when ${C.id} is null then null else ${NIVEL} end` }).from(O)
    .innerJoin(A, eq(A.id, O.accountId)).leftJoin(M, eq(M.ibge, A.ibge)).leftJoin(C, eq(C.accountId, A.id))
    .where(and(eq(O.orgId, org), eq(O.stage, 'ganha'), inArray(A.type, [...MODULOS[modulo].tipos]))).limit(5000);
  if (!rows.length) return null;
  const topo = <T extends string>(k: (r: (typeof rows)[number]) => T | null, n: number) => {
    const por = new Map<T, Set<string>>();
    for (const r of rows) { const v = k(r); if (v) por.set(v, (por.get(v) ?? new Set()).add(r.conta)); }
    return [...por].sort((a, b) => b[1].size - a[1].size).slice(0, n).map(([v]) => v);
  };
  return {
    contas: new Set(rows.map((r) => r.conta)).size,
    perfil: { tipos: topo((r) => r.tipo, 3), setores: topo((r) => r.setor, 3), ufs: topo((r) => r.uf, 5), niveis: topo((r) => (r.nivel === 'sem-cargo' ? null : r.nivel) as Perfil['niveis'][number] | null, 3), cargos: [], obrigatorias: ['setores'], excluir: [] },
  };
}

/* ---------- Sinais ---------- */
/** Junta os sinais de compra que a plataforma já tem, por conta (e por contato, no caso de leitura de mensagem). */
async function coletarSinais(ag: Agente) {
  const org = ag.orgId, quer = new Set(ag.sinais), porConta = new Map<string, Evidencia[]>(), porContato = new Map<string, Evidencia[]>();
  const add = (m: Map<string, Evidencia[]>, id: string, e: Evidencia) => { if (quer.has(e.sinal)) m.set(id, [...(m.get(id) ?? []), e]); };
  const tipos = [...MODULOS[ag.modulo as ModuloId].tipos];

  if ((['citada', 'investimento', 'expansao', 'contratando', 'lideranca', 'concorrente', 'dor'] as SinalId[]).some((s) => quer.has(s))) {
    const posts = await db.select({ conta: S.accountId, titulo: S.title, corpo: S.body, url: S.url, em: S.publishedAt, sentimento: S.sentiment, fonte: S.connector })
      .from(S).where(and(eq(S.orgId, org), eq(S.modulo, ag.modulo), gte(S.publishedAt, atras(90)))).orderBy(desc(S.publishedAt)).limit(1500);
    // nomes próprios de cada publicação, comparados com a base pelo índice de lower(name)
    const nomes = new Map<string, number[]>();
    posts.forEach((p, i) => { for (const n of possiveisNomes(`${p.titulo ?? ''}\n${p.corpo.slice(0, 3000)}`)) nomes.set(n, [...(nomes.get(n) ?? []), i]); });
    const ligar = (conta: string, i: number) => {
      const p = posts[i], texto = `${p.titulo ?? ''} ${p.corpo}`;
      for (const sinal of temasDoTexto(texto, p.sentimento === 'negativo', ag.concorrentes)) add(porConta, conta, { sinal, texto: `${p.fonte}: ${(p.titulo ?? p.corpo).replace(/\s+/g, ' ').slice(0, 160)}`, url: p.url, em: p.em.toISOString() });
    };
    for (const lote of lotes([...nomes.keys()], 5000)) {
      // contas de exemplo levam "(exemplo)" no nome
      const achadas = await db.select({ id: A.id, nome: sql<string>`lower(${A.name})` }).from(A)
        .where(and(eq(A.orgId, org), inArray(A.type, tipos), inArray(sql`lower(${A.name})`, lote.flatMap((n) => [n, `${n} (exemplo)`]))));
      for (const a of achadas) for (const i of nomes.get(a.nome.replace(/ \(exemplo\)$/, '')) ?? []) if (posts[i].conta !== a.id) ligar(a.id, i);
    }
    posts.forEach((p, i) => { if (p.conta) ligar(p.conta, i); });
  }
  if (quer.has('cliente') || quer.has('retomar')) {
    const ops = await db.select({ conta: O.accountId, etapa: O.stage, em: O.updatedAt, motivo: O.lostReason }).from(O)
      .where(and(eq(O.orgId, org), or(eq(O.stage, 'ganha'), and(eq(O.stage, 'perdida'), lte(O.updatedAt, atras(60)), gte(O.updatedAt, atras(365)))))).orderBy(desc(O.updatedAt)).limit(5000);
    for (const o of ops) add(porConta, o.conta, o.etapa === 'ganha'
      ? { sinal: 'cliente', texto: 'Oportunidade ganha no pipeline', em: o.em.toISOString() }
      : { sinal: 'retomar', texto: `Oportunidade perdida${o.motivo ? `: ${o.motivo.slice(0, 120)}` : ''}`, em: o.em.toISOString() });
  }
  if (quer.has('simulacao')) for (const x of await db.select({ conta: schema.simulations.accountId, em: schema.simulations.createdAt }).from(schema.simulations)
    .where(and(eq(schema.simulations.orgId, org), isNotNull(schema.simulations.accountId), gte(schema.simulations.createdAt, atras(60)))).limit(2000)) add(porConta, x.conta!, { sinal: 'simulacao', texto: 'Simulação de consórcio salva', em: x.em.toISOString() });
  if (quer.has('formulario')) for (const x of await db.select({ id: A.id, fonte: A.source, em: A.createdAt }).from(A)
    .where(and(eq(A.orgId, org), like(A.source, 'Webhook · %'), gte(A.createdAt, atras(60)))).limit(2000)) add(porConta, x.id, { sinal: 'formulario', texto: `Lead recebido por ${x.fonte.replace('Webhook · ', '')}`, em: x.em.toISOString() });
  if (quer.has('leu')) for (const x of await db.select({ id: schema.broadcastMessages.contactId, em: schema.broadcastMessages.updatedAt, canal: schema.broadcastMessages.canal }).from(schema.broadcastMessages)
    .where(and(eq(schema.broadcastMessages.orgId, org), eq(schema.broadcastMessages.status, 'read'), eq(schema.broadcastMessages.teste, false), isNotNull(schema.broadcastMessages.contactId), gte(schema.broadcastMessages.updatedAt, atras(60)))).limit(2000)) add(porContato, x.id!, { sinal: 'leu', texto: `Leu um disparo por ${x.canal ?? 'mensagem'}`, em: x.em.toISOString() });
  return { porConta, porContato };
}

/* ---------- Busca de pessoas ---------- */
const LIMITE_BUSCA = 1000, POR_CONTA = 3;

/** Pessoas da base dentro do perfil, que ainda não estão com nenhum agente e que não pediram para sair. */
async function buscar(ag: Agente, regras: readonly (keyof Pick<Perfil, 'setores' | 'niveis' | 'cargos' | 'ufs'>)[], alvo?: { contas: string[]; contatos: string[] }): Promise<Candidato[]> {
  const p = ag.perfil, doModulo = [...MODULOS[ag.modulo as ModuloId].tipos] as TipoConta[], tipos = p.tipos.length ? p.tipos.filter((t) => doModulo.includes(t)) : doModulo;
  if (!tipos.length) return [];
  const c: (SQL | undefined)[] = [
    eq(C.orgId, ag.orgId), eq(A.orgId, ag.orgId), eq(A.optOut, false), inArray(A.type, tipos),
    or(isNotNull(C.email), isNotNull(C.phone), isNotNull(C.linkedin)),
    sql`not exists (select 1 from ${L} where ${L.orgId} = ${C.orgId} and ${L.contactId} = ${C.id})`,
  ];
  if (regras.includes('setores') && p.setores.length) c.push(inArray(A.setor, p.setores));
  if (regras.includes('ufs') && p.ufs.length) c.push(inArray(UF, p.ufs));
  if (regras.includes('niveis') && p.niveis.length) c.push(inArray(NIVEL, p.niveis));
  if (regras.includes('cargos') && p.cargos.length) c.push(or(...p.cargos.map((x) => sql`${C.role} ilike ${contem(x)}`)));
  if (alvo) c.push(or(alvo.contas.length ? inArray(C.accountId, alvo.contas) : undefined, alvo.contatos.length ? inArray(C.id, alvo.contatos) : undefined));
  const rows = await db.select({
    contatoId: C.id, contaId: A.id, nome: C.name, cargo: C.role, empresa: A.name, tipo: A.type, setor: A.setor, uf: UF, email: C.email, telefone: C.phone, linkedin: C.linkedin, whatsappOptIn: C.whatsappOptIn,
  }).from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(M, eq(M.ibge, A.ibge)).where(and(...c)).limit(LIMITE_BUSCA);
  return rows;
}

/** Procura pessoas para o agente, pontua e guarda as melhores do dia. Devolve quantas entraram. */
export async function rodarAgente(ag: Agente) {
  const marcar = async (texto: string, novos = 0) => { await salvarRodada(ag, texto); return { novos, texto }; };
  if (!ehModulo(ag.modulo)) return marcar('O módulo deste agente não existe mais.');
  const hoje = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) + 'T00:00:00-03:00');
  const [{ n }] = await db.select({ n: count() }).from(L).where(and(eq(L.agentId, ag.id), gte(L.createdAt, hoje)));
  const vagas = ag.limiteDia - n;
  if (vagas <= 0) return marcar(`Limite de ${ag.limiteDia} pessoas por dia já usado hoje.`);

  const { porConta, porContato } = await coletarSinais(ag);
  const vistos = new Map<string, Candidato>(), juntar = (v: Candidato[]) => v.forEach((x) => vistos.set(x.contatoId, x));
  // 1º quem tem sinal; 2º quem atende tudo no perfil; 3º quem atende só o obrigatório
  const contas = [...porConta.keys()], contatos = [...porContato.keys()];
  for (const lote of lotes(contas, 5000)) juntar(await buscar(ag, ag.perfil.obrigatorias, { contas: lote, contatos: [] }));
  for (const lote of lotes(contatos, 5000)) juntar(await buscar(ag, ag.perfil.obrigatorias, { contas: [], contatos: lote }));
  juntar(await buscar(ag, ['setores', 'niveis', 'cargos', 'ufs']));
  if (vistos.size < LIMITE_BUSCA) juntar(await buscar(ag, ag.perfil.obrigatorias));

  const porEmpresa = new Map<string, number>();
  const escolhidos = [...vistos.values()].flatMap((c) => {
    const nota = pontuar(c, ag.perfil, [...(porConta.get(c.contaId) ?? []), ...(porContato.get(c.contatoId) ?? [])]);
    return nota ? [{ c, nota }] : [];
  }).sort((a, b) => b.nota.prioridade - a.nota.prioridade || b.nota.fit - a.nota.fit).filter(({ c }) => {
    const k = (porEmpresa.get(c.contaId) ?? 0) + 1; porEmpresa.set(c.contaId, k); return k <= POR_CONTA;
  }).slice(0, vagas);
  if (!escolhidos.length) return marcar('Ninguém novo na base atende a este perfil. Tire uma regra obrigatória ou importe mais contatos.');

  const abordar = ag.modo === 'abordar';
  const novos = await db.insert(L).values(escolhidos.map(({ c, nota }) => ({
    orgId: ag.orgId, agentId: ag.id, contactId: c.contatoId, accountId: c.contaId, ...nota, status: abordar ? 'em_sequencia' as const : 'novo' as const, proximoEm: abordar ? new Date() : null,
  }))).onConflictDoNothing().returning();
  if (abordar) await prepararPendentes(ag.orgId, ag.id);
  const quentes = novos.filter((l) => temperatura(l) === 'quente').length;
  return marcar(`${novos.length} ${novos.length === 1 ? 'pessoa encontrada' : 'pessoas encontradas'}${quentes ? `, ${quentes} com sinal forte` : ''}.`, novos.length);
}
const salvarRodada = (ag: Agente, texto: string) => db.update(AG).set({ lastRunAt: new Date(), lastResult: texto }).where(eq(AG.id, ag.id));

/** Rotina diária: procura gente para os agentes ativos e prepara os toques que venceram. */
export async function rodarTodos() {
  const out: Record<string, string> = {};
  for (const ag of await db.select().from(AG).where(eq(AG.status, 'ativo')).orderBy(sql`${AG.lastRunAt} asc nulls first`)) {
    try { out[ag.id] = (await rodarAgente(ag)).texto; await prepararPendentes(ag.orgId, ag.id); }
    catch (e) { out[ag.id] = `erro: ${(e as Error).message}`; await salvarRodada(ag, 'A busca falhou. Tente de novo em “Buscar agora”.'); }
  }
  return out;
}

/* ---------- Leads ---------- */
const juncao = () => db.select({ lead: L, contato: C, conta: A, agente: AG, vendedor: schema.users.name }).from(L)
  .innerJoin(C, eq(C.id, L.contactId)).innerJoin(A, eq(A.id, L.accountId)).innerJoin(AG, eq(AG.id, L.agentId)).leftJoin(schema.users, eq(schema.users.id, AG.ownerId)).$dynamic();
export type LeadCompleto = Awaited<ReturnType<typeof juncao>>[number];

export async function lead(org: string, id: string): Promise<LeadCompleto | null> {
  return (await juncao().where(and(eq(L.orgId, org), eq(L.id, id))))[0] ?? null;
}
export const LEADS_POR_PAGINA = 50;
export type FiltroLeads = { modulo?: ModuloId; agente?: string; status?: Lead['status']; q?: string; pg?: number; /** só os 5% de maior prioridade do filtro */ topo?: boolean };
const ondeLeads = (org: string, f: FiltroLeads) => and(eq(L.orgId, org), f.modulo && eq(AG.modulo, f.modulo), f.agente ? eq(L.agentId, f.agente) : undefined,
  f.status ? eq(L.status, f.status) : sql`${L.status} not in ('descartado', 'saiu')`, f.q ? or(sql`${C.name} ilike ${contem(f.q)}`, sql`${A.name} ilike ${contem(f.q)}`) : undefined);
export async function leads(org: string, f: FiltroLeads) {
  const onde = ondeLeads(org, f), pg = Math.max(1, f.pg ?? 1);
  const [{ n }] = await db.select({ n: count() }).from(L).innerJoin(C, eq(C.id, L.contactId)).innerJoin(A, eq(A.id, L.accountId)).innerJoin(AG, eq(AG.id, L.agentId)).where(onde);
  const total = f.topo ? Math.ceil(n * 0.05) : n, pular = (pg - 1) * LEADS_POR_PAGINA, quantos = Math.min(LEADS_POR_PAGINA, total - pular);
  const itens = quantos > 0 ? await juncao().where(onde).orderBy(desc(L.prioridade), desc(L.createdAt), asc(L.id)).limit(quantos).offset(pular) : [];
  return { itens, total };
}
export const mensagensDoLead = (org: string, leadId: string) => db.select().from(MSG).where(and(eq(MSG.orgId, org), eq(MSG.leadId, leadId))).orderBy(asc(MSG.createdAt));

/** Mensagens esperando uma pessoa: rascunhos para aprovar e aprovadas para enviar. */
export async function fila(org: string, modulo: ModuloId, limite = 50) {
  return db.select({ msg: MSG, lead: L, contato: C, conta: A, agente: AG }).from(MSG).innerJoin(L, eq(L.id, MSG.leadId)).innerJoin(C, eq(C.id, L.contactId)).innerJoin(A, eq(A.id, L.accountId)).innerJoin(AG, eq(AG.id, L.agentId))
    .where(and(eq(MSG.orgId, org), eq(AG.modulo, modulo), inArray(MSG.status, ['rascunho', 'aprovada']))).orderBy(desc(sql`${MSG.status} = 'aprovada'`), desc(L.prioridade), asc(MSG.createdAt)).limit(limite);
}
export async function conversas(org: string, modulo: ModuloId, limite = 50) {
  const ultima = sql<Date>`(select max(${MSG.createdAt}) from ${MSG} where ${MSG.leadId} = ${L.id} and ${MSG.status} = 'recebida')`;
  const itens = await juncao().where(and(eq(L.orgId, org), eq(AG.modulo, modulo), sql`exists (select 1 from ${MSG} where ${MSG.leadId} = ${L.id} and ${MSG.status} = 'recebida')`))
    .orderBy(desc(sql`${L.status} = 'quente'`), desc(ultima)).limit(limite);
  if (!itens.length) return [];
  const msgs = await db.select().from(MSG).where(and(inArray(MSG.leadId, itens.map((x) => x.lead.id)), eq(MSG.status, 'recebida'))).orderBy(desc(MSG.createdAt));
  return itens.map((x) => ({ ...x, ultima: msgs.find((m) => m.leadId === x.lead.id)! }));
}
/** Números por agente: do encontrado ao quente. */
export async function resultados(org: string, modulo: ModuloId) {
  const n = (c: SQL) => sql<number>`(count(*) filter (where ${c}))::int`;
  const enviou = sql`exists (select 1 from ${MSG} where ${MSG.leadId} = ${L.id} and ${MSG.status} = 'enviada')`, respondeu = sql`exists (select 1 from ${MSG} where ${MSG.leadId} = ${L.id} and ${MSG.status} = 'recebida')`;
  return db.select({ agente: L.agentId, encontrados: sql<number>`count(*)::int`, abordados: n(enviou), responderam: n(respondeu), quentes: n(sql`${L.status} = 'quente'`) })
    .from(L).innerJoin(AG, eq(AG.id, L.agentId)).where(and(eq(L.orgId, org), eq(AG.modulo, modulo))).groupBy(L.agentId);
}

/* ---------- Sequência ---------- */
export const alcance = (x: Pick<LeadCompleto, 'contato' | 'lead'>) => ({ email: x.contato.email, telefone: x.contato.phone, linkedin: x.contato.linkedin, whatsappOptIn: x.contato.whatsappOptIn, conectou: x.lead.conectou });
export function valores(x: LeadCompleto): Valores {
  // só cita para a pessoa o que é público, nunca dado interno do pipeline nem reclamação
  const reclamacoes = x.lead.evidencias.filter((e) => e.sinal === 'dor').map((e) => e.url), publico = x.lead.evidencias.find((e) => e.url && !reclamacoes.includes(e.url));
  return {
    primeiro_nome: x.contato.name.replace(/ \(exemplo\)$/, '').split(/\s+/)[0], empresa: x.conta.name.replace(/ \(exemplo\)$/, ''), cargo: x.contato.role ?? '', setor: x.conta.setor ?? '',
    oferta: x.agente.oferta, sinal: publico ? publico.texto.replace(/^\w+: /, '') : '', vendedor: x.vendedor ?? '', agenda: x.agente.agenda ?? '',
  };
}

/** Coloca a pessoa na sequência do agente (modo "só achar", ou de volta depois de descartada). */
export async function iniciarSequencia(org: string, id: string) {
  const [l] = await db.update(L).set({ status: 'em_sequencia', proximoEm: new Date(), updatedAt: new Date() }).where(and(eq(L.orgId, org), eq(L.id, id), inArray(L.status, ['novo', 'descartado']))).returning();
  if (l) await prepararPendentes(org, l.agentId, l.id);
}

/** Escreve o rascunho dos toques vencidos. Agente pausado não prepara nada, a não ser para um lead pedido na tela. */
export async function prepararPendentes(org: string, agentId: string, leadId?: string) {
  const vencidos = await juncao().where(and(eq(L.orgId, org), eq(L.agentId, agentId), eq(L.status, 'em_sequencia'), lte(L.proximoEm, new Date()), leadId ? eq(L.id, leadId) : undefined, eq(A.optOut, false),
    sql`not exists (select 1 from ${MSG} where ${MSG.leadId} = ${L.id} and ${MSG.status} in ('rascunho', 'aprovada'))`)).limit(200);
  for (const x of vencidos) {
    const i = proximoPasso(x.agente.passos, x.lead.passo, alcance(x));
    if (i == null) { await db.update(L).set({ status: 'concluido', proximoEm: null, updatedAt: new Date() }).where(eq(L.id, x.lead.id)); continue; }
    const p = x.agente.passos[i], v = valores(x);
    const jaEnviou = x.lead.passo > 0;
    await db.insert(MSG).values({ orgId: org, leadId: x.lead.id, passo: i, canal: p.canal, assunto: p.assunto ? preencher(p.assunto, v) : null, texto: preencher(p.texto, v), status: x.agente.aprovacao === 'primeira' && jaEnviou ? 'aprovada' : 'rascunho' }).onConflictDoNothing();
  }
  return vencidos.length;
}

async function mensagem(org: string, id: string) {
  return (await db.select({ msg: MSG, lead: L, conta: A }).from(MSG).innerJoin(L, eq(L.id, MSG.leadId)).innerJoin(A, eq(A.id, L.accountId)).where(and(eq(MSG.orgId, org), eq(MSG.id, id))))[0] ?? null;
}
/** Muda o texto de uma mensagem ainda não enviada. Quem edita uma aprovada precisa aprovar de novo. */
export async function editarMensagem(org: string, id: string, d: { assunto?: string | null; texto: string }) {
  const r = await db.update(MSG).set({ ...d, status: 'rascunho', updatedAt: new Date() }).where(and(eq(MSG.orgId, org), eq(MSG.id, id), inArray(MSG.status, ['rascunho', 'aprovada']))).returning({ id: MSG.id });
  return r.length > 0;
}
export async function aprovarMensagem(org: string, id: string, userId: string, d?: { assunto: string | null; texto: string }) {
  await db.update(MSG).set({ ...d, status: 'aprovada', userId, updatedAt: new Date() }).where(and(eq(MSG.orgId, org), eq(MSG.id, id), eq(MSG.status, 'rascunho')));
}

/** Data do próximo toque. A condição "aceitou a conexão" só é lida no dia, então a espera é a do passo seguinte da lista. */
const agendar = (passos: Passo[], atual: number) => new Date(Date.now() + (passos[atual + 1]?.espera ?? 0) * DIA);

/** A pessoa enviou a mensagem pelo próprio e-mail, telefone ou LinkedIn: registra e agenda o próximo toque. */
export async function marcarEnviada(org: string, id: string, userId: string) {
  const x = await mensagem(org, id);
  if (!x || x.conta.optOut || x.lead.status === 'saiu') return;
  await concluirPasso(org, x.lead.id, id, userId, 'enviada');
}
export const pularMensagem = async (org: string, id: string, userId: string) => { const x = await mensagem(org, id); if (x) await concluirPasso(org, x.lead.id, id, userId, 'cancelada'); };

async function concluirPasso(org: string, leadId: string, msgId: string, userId: string, status: 'enviada' | 'cancelada') {
  const x = await lead(org, leadId);
  if (!x) return;
  const [m] = await db.update(MSG).set({ status, userId, updatedAt: new Date() }).where(and(eq(MSG.id, msgId), inArray(MSG.status, status === 'enviada' ? ['aprovada'] : ['rascunho', 'aprovada']))).returning();
  if (!m) return; // já tratada em outra aba
  if (status === 'enviada') await db.insert(schema.activities).values({ orgId: org, accountId: x.conta.id, userId, kind: m.canal === 'linkedin' ? 'nota' : m.canal, body: `Prospecção (${x.agente.name}) para ${x.contato.name}: ${m.assunto ?? m.texto.slice(0, 160)}` });
  if (x.lead.status === 'em_sequencia' && m.passo != null) {
    const acabou = m.passo + 1 >= x.agente.passos.length;
    await db.update(L).set({ passo: m.passo + 1, proximoEm: acabou ? null : agendar(x.agente.passos, m.passo), ...(acabou ? { status: 'concluido' as const } : {}), updatedAt: new Date() }).where(eq(L.id, leadId));
  }
}
export const marcarConexao = (org: string, id: string, conectou: boolean) => db.update(L).set({ conectou, updatedAt: new Date() }).where(and(eq(L.orgId, org), eq(L.id, id)));

const cancelarPendentes = (leadId: string) => db.update(MSG).set({ status: 'cancelada', updatedAt: new Date() }).where(and(eq(MSG.leadId, leadId), inArray(MSG.status, ['rascunho', 'aprovada'])));
export async function descartar(org: string, id: string) {
  const [l] = await db.update(L).set({ status: 'descartado', proximoEm: null, updatedAt: new Date() }).where(and(eq(L.orgId, org), eq(L.id, id), sql`${L.status} <> 'saiu'`)).returning();
  if (l) await cancelarPendentes(l.id);
}

/* ---------- Respostas ---------- */
export type Leitura = { intencao: Intencao; sugestao: string };
/** Guarda a resposta, para a sequência e age conforme a intenção. `leitura` vem da IA; sem ela, valem as regras. */
export async function registrarResposta(org: string, id: string, texto: string, userId: string | null, canal: string, leitura?: Leitura) {
  const x = await lead(org, id);
  if (!x) return null;
  const regra = lerResposta(texto);
  // um pedido de saída reconhecido pelas regras vale mesmo que a IA leia diferente
  const intencao: Intencao = regra === 'sair' ? 'sair' : leitura?.intencao ?? regra;
  const sugestao = intencao === 'sair' ? null : leitura?.sugestao || preencher(SUGESTAO_PADRAO[intencao], valores(x));
  await db.insert(MSG).values({ orgId: org, leadId: id, userId, passo: null, canal, texto, status: 'recebida', intencao, sugestao });
  await cancelarPendentes(id);
  const status: Lead['status'] = x.lead.status === 'saiu' || intencao === 'sair' ? 'saiu' : intencao === 'quente' ? 'quente' : intencao === 'recusou' ? 'descartado' : 'respondeu';
  await db.update(L).set({ status, proximoEm: null, updatedAt: new Date() }).where(eq(L.id, id));
  await db.insert(schema.activities).values({ orgId: org, accountId: x.conta.id, userId, kind: 'nota', body: `${x.contato.name} respondeu à prospecção: ${texto.slice(0, 300)}` });
  await emit(org, 'lead.replied', { leadId: id, accountId: x.conta.id, contactId: x.contato.id, intencao });
  if (intencao === 'sair') await sairDeTudo(org, x, userId);
  if (intencao === 'quente') { await levarAoPipeline(org, id, userId); await emit(org, 'lead.hot', { leadId: id, accountId: x.conta.id, contactId: x.contato.id }); }
  return { intencao, sugestao, status };
}

/** Pedido de saída (LGPD): tira os consentimentos do contato. O lead "saiu" continua na base e impede novo agente de pegar a pessoa. */
async function sairDeTudo(org: string, x: LeadCompleto, userId: string | null) {
  await db.update(C).set({ whatsappOptIn: false, smsOptIn: false, smsOptInSource: `pediu para sair em ${new Date().toISOString()}` }).where(and(eq(C.orgId, org), eq(C.id, x.contato.id)));
  await db.insert(schema.activities).values({ orgId: org, accountId: x.conta.id, userId, kind: 'sistema', body: `${x.contato.name} pediu para não ser contatado: sequência encerrada e opt-ins retirados` });
}

/** Cria (ou avança para Qualificada) a oportunidade da conta. */
export async function levarAoPipeline(org: string, id: string, userId: string | null) {
  const x = await lead(org, id);
  if (!x) return null;
  const abertas = await db.select().from(O).where(and(eq(O.orgId, org), eq(O.accountId, x.conta.id), sql`${O.stage} not in ('ganha', 'perdida')`)).orderBy(desc(O.updatedAt));
  let op = abertas[0];
  if (!op) {
    [op] = await db.insert(O).values({ orgId: org, accountId: x.conta.id, ownerId: x.agente.ownerId ?? userId, product: produtoDoTipo(x.conta.type), stage: 'qualificada', nextStep: `Responder ${x.contato.name}`, nextStepAt: new Date(Date.now() + DIA) }).returning();
    await emit(org, 'opportunity.created', { opportunityId: op.id, accountId: x.conta.id, origem: 'prospeccao' });
  } else {
    await db.update(O).set({ nextStep: `Responder ${x.contato.name}`, nextStepAt: new Date(Date.now() + DIA), updatedAt: new Date() }).where(eq(O.id, op.id));
    if (op.stage === 'pesquisa') await moveStage(org, op.id, 'qualificada', userId ?? undefined);
  }
  await db.update(L).set({ status: 'quente', proximoEm: null, updatedAt: new Date() }).where(and(eq(L.id, id), sql`${L.status} <> 'saiu'`));
  await cancelarPendentes(id);
  return op.id;
}
