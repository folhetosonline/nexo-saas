import { sql } from 'drizzle-orm';
import { doublePrecision, customType,
  pgTable, uuid, text, integer, boolean, timestamp, jsonb, numeric, pgEnum, uniqueIndex, index, real,
} from 'drizzle-orm/pg-core';
import type { Conteudo } from '../lib/encarte/regras';
import type { Evidencia, Intencao, Motivo, Passo, Perfil, SinalId } from '../lib/prospeccao/motor';

export const roleEnum = pgEnum('role', ['admin', 'sdr', 'analista', 'cliente']);
export const accountTypeEnum = pgEnum('account_type', ['produtor', 'instituicao', 'agroempresa', 'varejo', 'industria', 'saude', 'consumidor', 'outros']);
export const stageEnum = pgEnum('stage', ['pesquisa', 'qualificada', 'proposta', 'ganha', 'perdida']);
export const sentimentEnum = pgEnum('sentiment', ['positivo', 'negativo', 'neutro', 'revisar']);
export const runStatusEnum = pgEnum('run_status', ['rodando', 'ok', 'erro']);
export const deliveryStatusEnum = pgEnum('delivery_status', ['pendente', 'entregue', 'falhou']);

const ts = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/** Multi-tenant: cada cliente da NEXO é uma organização. */
export const organizations = pgTable('organizations', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  createdAt: ts(),
});

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  role: roleEnum().notNull().default('sdr'),
  createdAt: ts(),
});

/** Registro de cada aceite dos Termos de Uso e da Política de Privacidade (prova do consentimento, LGPD art. 8º). */
export const termsAcceptances = pgTable('terms_acceptances', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
  version: text().notNull(),
  ip: text(),
  userAgent: text(),
  acceptedAt: ts(),
}, (t) => [index('terms_acceptances_user_idx').on(t.userId)]);

/** Chaves para a API REST pública (/api/v1). Guardamos só o hash. */
export const apiKeys = pgTable('api_keys', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  prefix: text().notNull(),
  hash: text().notNull().unique(),
  lastUsedAt: timestamp({ withTimezone: true }),
  createdAt: ts(),
});

/** Municípios (IBGE) e índices Agro-Sense por dimensão, 0–100 (maior = menor risco). */
export const municipalities = pgTable('municipalities', {
  ibge: integer().primaryKey(),
  name: text().notNull(),
  uf: text().notNull(),
  lat: real(),
  lon: real(),
});

export const municipalIndex = pgTable('municipal_index', {
  id: uuid().primaryKey().defaultRandom(),
  ibge: integer().notNull().references(() => municipalities.ibge, { onDelete: 'cascade' }),
  dimension: text().notNull(), // comex | endiv | inad | sat | clima | jur
  value: real().notNull(),
  raw: jsonb(),
  source: text().notNull(),
  isSample: boolean().notNull().default(false),
  refDate: text().notNull(),
  updatedAt: ts(),
}, (t) => [uniqueIndex('mi_ibge_dim').on(t.ibge, t.dimension)]);

export const scoreWeights = pgTable('score_weights', {
  orgId: uuid().primaryKey().references(() => organizations.id, { onDelete: 'cascade' }),
  weights: jsonb().$type<Record<string, number>>().notNull(),
  updatedAt: ts(),
});

/** Contas: base única dos módulos. `type` é a categoria e define em qual módulo a conta aparece (src/lib/modulos.ts). */
export const accounts = pgTable('accounts', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  type: accountTypeEnum().notNull(),
  name: text().notNull(),
  cnpj: text(),
  cnae: text(),
  ibge: integer().references(() => municipalities.ibge),
  setor: text(), // setor econômico (filtro da base); null = não classificado
  uf: text(), // quando a origem só informa o estado; com município, vale o do IBGE
  cidade: text(), // quando a origem informa a cidade sem o código do IBGE
  /** NEXO HCP: cadastro no CNES e grupo do tipo de unidade (src/lib/contatos/saude.ts). */
  cnes: text(),
  tipoEstabelecimento: text(),
  /** Dados do estabelecimento. No CNES, telefone e e-mail são do local de atendimento, não do profissional: por isso ficam aqui e não em contacts. */
  razaoSocial: text(),
  telefone: text(),
  email: text(),
  endereco: text(),
  culture: text(),
  areaHa: integer(),
  carStatus: text(), // ativo | pendente | cancelado | desconhecido
  ruralPortfolioMi: numeric({ mode: 'number' }),
  own: jsonb().$type<{ ndvi?: number; div?: number; jur?: number }>(),
  enrichment: jsonb(), // payload bruto das fontes públicas
  source: text().notNull(), // origem registrada (LGPD)
  isSample: boolean().notNull().default(false),
  optOut: boolean().notNull().default(false),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [uniqueIndex('acc_org_cnpj').on(t.orgId, t.cnpj).where(sql`${t.cnes} is null`), // unidades do CNES da mesma rede dividem o CNPJ
  index('acc_org_type').on(t.orgId, t.type), index('acc_org_nome').on(t.orgId, sql`lower(${t.name})`),
  index('acc_org_cnes').on(t.orgId, t.cnes).where(sql`${t.cnes} is not null`), index('acc_org_estab').on(t.orgId, t.tipoEstabelecimento).where(sql`${t.tipoEstabelecimento} is not null`)]);

export const contacts = pgTable('contacts', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  role: text(),
  email: text(),
  phone: text(),
  linkedin: text(),
  /** NEXO HCP: profissão, especialidades e registro no conselho, na nomenclatura de src/lib/contatos/saude.ts. null = não é (ou não sabemos se é) profissional de saúde. */
  profissao: text(),
  especialidades: text().array(),
  conselho: text(), // CRM, CRO, COREN...
  registro: text(), // número-UF
  uf: text(), // onde a pessoa atende; vazio, vale o da empresa
  cidade: text(),
  outrosCnes: text().array(), // outros locais de atendimento, além da conta vinculada
  /** Id na origem (planilha, CRM): reimportar o mesmo arquivo atualiza em vez de duplicar. */
  externalId: text(),
  whatsappOptIn: boolean().notNull().default(false),
  /** Consentimento para SMS/RCS (LGPD): só contatos com isto marcado recebem disparo real. */
  smsOptIn: boolean().notNull().default(false),
  smsOptInAt: timestamp({ withTimezone: true }),
  smsOptInSource: text(),
  source: text().notNull(),
  createdAt: ts(),
}, (t) => [index('ct_org_nome').on(t.orgId, sql`lower(${t.name})`, t.id), index('ct_acc').on(t.accountId), uniqueIndex('ct_org_ext').on(t.orgId, t.externalId),
  index('ct_org_prof').on(t.orgId, t.profissao).where(sql`${t.profissao} is not null`), index('ct_esp').using('gin', t.especialidades)]);

export const opportunities = pgTable('opportunities', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  ownerId: uuid().references(() => users.id),
  product: text().notNull(), // consorcio | agro-sense
  stage: stageEnum().notNull().default('pesquisa'),
  value: numeric({ mode: 'number' }).notNull().default(0),
  nextStepAt: timestamp({ withTimezone: true }),
  nextStep: text(),
  cadenceDone: jsonb().$type<number[]>().notNull().default([]),
  lostReason: text(),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [index('opp_org_stage').on(t.orgId, t.stage)]);

export const activities = pgTable('activities', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  accountId: uuid().references(() => accounts.id, { onDelete: 'cascade' }),
  opportunityId: uuid().references(() => opportunities.id, { onDelete: 'cascade' }),
  userId: uuid().references(() => users.id),
  kind: text().notNull(), // email | ligacao | whatsapp | reuniao | nota | sistema
  body: text().notNull(),
  at: ts(),
});

/** Social listening: tópicos, posts e comentários coletados de fontes permitidas. */
export const topics = pgTable('topics', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  term: text().notNull(),
  modulo: text().notNull().default('agro'),
  active: boolean().notNull().default(true),
  createdAt: ts(),
}, (t) => [uniqueIndex('topic_org_term').on(t.orgId, t.term)]);

export const signals = pgTable('signals', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  connector: text().notNull(),
  externalId: text().notNull(),
  url: text(),
  author: text(),
  title: text(),
  body: text().notNull(),
  topic: text(),
  modulo: text().notNull().default('agro'),
  publishedAt: timestamp({ withTimezone: true }).notNull(),
  comments: integer().notNull().default(0),
  sentiment: sentimentEnum().notNull().default('revisar'),
  sentimentScore: real(),
  reviewed: boolean().notNull().default(false),
  ibge: integer().references(() => municipalities.ibge),
  accountId: uuid().references(() => accounts.id, { onDelete: 'set null' }),
  raw: jsonb(),
  createdAt: ts(),
}, (t) => [uniqueIndex('sig_org_ext').on(t.orgId, t.connector, t.externalId), index('sig_org_pub').on(t.orgId, t.publishedAt)]);

/** Conectores configurados por organização (credenciais cifradas). */
export const connections = pgTable('connections', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  connector: text().notNull(),
  enabled: boolean().notNull().default(true),
  config: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  secret: text(), // token OAuth / chave, cifrado com ENCRYPTION_KEY
  monthlyQuota: integer().notNull().default(400),
  usedThisMonth: integer().notNull().default(0),
  lastRunAt: timestamp({ withTimezone: true }),
  lastError: text(),
  createdAt: ts(),
}, (t) => [uniqueIndex('conn_org_c').on(t.orgId, t.connector)]);

export const syncRuns = pgTable('sync_runs', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().references(() => organizations.id, { onDelete: 'cascade' }),
  connector: text().notNull(),
  status: runStatusEnum().notNull().default('rodando'),
  itemsIn: integer().notNull().default(0),
  message: text(),
  startedAt: ts(),
  finishedAt: timestamp({ withTimezone: true }),
});

/** Webhooks de saída (assinados com HMAC) e fila de entregas com retry. */
export const webhookEndpoints = pgTable('webhook_endpoints', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  url: text().notNull(),
  events: jsonb().$type<string[]>().notNull(),
  secret: text().notNull(),
  active: boolean().notNull().default(true),
  createdAt: ts(),
});

export const webhookDeliveries = pgTable('webhook_deliveries', {
  id: uuid().primaryKey().defaultRandom(),
  endpointId: uuid().notNull().references(() => webhookEndpoints.id, { onDelete: 'cascade' }),
  event: text().notNull(),
  payload: jsonb().notNull(),
  status: deliveryStatusEnum().notNull().default('pendente'),
  attempts: integer().notNull().default(0),
  nextAttemptAt: ts(),
  lastStatusCode: integer(),
  lastError: text(),
  createdAt: ts(),
}, (t) => [index('wd_status_next').on(t.status, t.nextAttemptAt)]);

/** Webhooks de entrada: tudo que chega é guardado antes de processar (idempotência). */
export const inboundEvents = pgTable('inbound_events', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  source: text().notNull(),
  externalId: text().notNull(),
  payload: jsonb().notNull(),
  processedAt: timestamp({ withTimezone: true }),
  error: text(),
  receivedAt: ts(),
}, (t) => [uniqueIndex('ie_src_ext').on(t.orgId, t.source, t.externalId)]);

export const inboundSecrets = pgTable('inbound_secrets', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  source: text().notNull(),
  token: text().notNull().unique(), // aparece na URL /api/webhooks/{source}/{token}
  secret: text().notNull(), // HMAC
  createdAt: ts(),
}, (t) => [uniqueIndex('is_org_src').on(t.orgId, t.source)]);

export const simulations = pgTable('simulations', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  accountId: uuid().references(() => accounts.id, { onDelete: 'cascade' }),
  input: jsonb().notNull(),
  result: jsonb().notNull(),
  createdAt: ts(),
});

/** Agrotech: dossiês de satélite, lavoura e clima por conta, guardados para não repetir consultas pesadas. */
export const agrotechDossiers = pgTable('agrotech_dossiers', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  dossier: jsonb().notNull(),
  analysis: text(),
  analysisModel: text(),
  createdAt: ts(),
}, (t) => [index('agd_acc').on(t.accountId, t.createdAt)]);

/** Disparos reais de RCS (com SMS de reserva) feitos pelo Broadcast, com o status que a Twilio devolve. */
export const broadcastMessages = pgTable('broadcast_messages', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  contactId: uuid().references(() => contacts.id, { onDelete: 'set null' }),
  userId: uuid().references(() => users.id, { onDelete: 'set null' }),
  to: text().notNull(),
  teste: boolean().notNull().default(false),
  passo: jsonb().notNull(),
  providerSid: text(),
  status: text().notNull(), // enviando | queued | sent | delivered | read | undelivered | failed | erro
  canal: text(), // rcs | sms (descoberto pelo From do status)
  errorCode: text(),
  error: text(),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [index('bm_org').on(t.orgId, t.createdAt), uniqueIndex('bm_sid').on(t.providerSid)]);

/** Prospecção: um agente guarda quem procurar, quais sinais importam e a sequência de toques (src/lib/prospeccao/motor.ts). */
export const prospectAgents = pgTable('prospect_agents', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  ownerId: uuid().references(() => users.id, { onDelete: 'set null' }),
  modulo: text().notNull(),
  name: text().notNull(),
  oferta: text().notNull(), // completa a frase "trabalhamos com ..."
  agenda: text(), // link de agendamento
  perfil: jsonb().$type<Perfil>().notNull(),
  sinais: jsonb().$type<SinalId[]>().notNull(),
  concorrentes: jsonb().$type<string[]>().notNull().default([]),
  passos: jsonb().$type<Passo[]>().notNull(),
  modo: text().$type<'achar' | 'abordar'>().notNull().default('achar'),
  aprovacao: text().$type<'todas' | 'primeira'>().notNull().default('todas'),
  limiteDia: integer().notNull().default(20),
  status: text().$type<'ativo' | 'pausado'>().notNull().default('pausado'),
  lastRunAt: timestamp({ withTimezone: true }),
  lastResult: text(),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [index('pa_org').on(t.orgId, t.modulo)]);

/** Pessoa da base escolhida por um agente. Uma pessoa pertence a um agente só, para não receber duas sequências. */
export const prospectLeads = pgTable('prospect_leads', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  agentId: uuid().notNull().references(() => prospectAgents.id, { onDelete: 'cascade' }),
  contactId: uuid().notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  fit: integer().notNull(),
  sinal: integer().notNull(),
  prioridade: integer().notNull(),
  motivos: jsonb().$type<Motivo[]>().notNull(),
  evidencias: jsonb().$type<Evidencia[]>().notNull(),
  status: text().$type<StatusLead>().notNull().default('novo'),
  passo: integer().notNull().default(0), // próximo passo a preparar
  proximoEm: timestamp({ withTimezone: true }),
  conectou: boolean().notNull().default(false),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [uniqueIndex('pl_org_contato').on(t.orgId, t.contactId), index('pl_agente').on(t.agentId, t.status, t.prioridade), index('pl_prox').on(t.status, t.proximoEm)]);
export type StatusLead = 'novo' | 'em_sequencia' | 'respondeu' | 'quente' | 'concluido' | 'descartado' | 'saiu';

export const prospectMessages = pgTable('prospect_messages', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  leadId: uuid().notNull().references(() => prospectLeads.id, { onDelete: 'cascade' }),
  userId: uuid().references(() => users.id, { onDelete: 'set null' }),
  passo: integer(), // null = resposta recebida
  canal: text().notNull(),
  assunto: text(),
  texto: text().notNull(),
  status: text().$type<'rascunho' | 'aprovada' | 'enviada' | 'cancelada' | 'recebida'>().notNull(),
  intencao: text().$type<Intencao>(),
  sugestao: text(),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [uniqueIndex('pm_lead_passo').on(t.leadId, t.passo), index('pm_org_status').on(t.orgId, t.status)]);

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
/** Fotos e vídeos que o usuário envia para os broadcasts. Servidos sem login em /m/<id>, porque Twilio, Vonage e Meta precisam baixá-los. */
export const broadcastMedia = pgTable('broadcast_media', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  nome: text().notNull(),
  mime: text().notNull(),
  tamanho: integer().notNull(), // bytes esperados; o vídeo chega em partes
  pronta: boolean().notNull().default(false),
  bytes: bytea().notNull(),
  createdAt: ts(),
}, (t) => [index('bm_org_midia').on(t.orgId, t.createdAt)]);

/** O que a pessoa publica ou autoriza: do que gosta, o que quer e para quando, com consentimento (LGPD). Vale para consumidor (B2C) e para decisor (B2B). */
export const contactProfiles = pgTable('contact_profiles', {
  contactId: uuid().primaryKey().references(() => contacts.id, { onDelete: 'cascade' }),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  anoNascimento: integer(),
  classe: text(), // A | B | C | D | E, informada pela origem
  gosta: text().array().notNull().default([]),
  quer: text(),
  quando: text(), // chave de QUANDO (src/lib/consumo/regras.ts)
  engajamento: integer().notNull().default(0), // 0 a 100
  ultimoEngajamento: timestamp({ withTimezone: true }),
  emailOptIn: boolean().notNull().default(false),
  consentAt: timestamp({ withTimezone: true }),
  consentSource: text(),
  saiuEm: timestamp({ withTimezone: true }), // pediu para não receber nada
  updatedAt: ts(),
}, (t) => [index('cp_org').on(t.orgId)]);

/** Público salvo do CDP: `filtro` é a mesma query da tela de audiências, então o segmento se atualiza sozinho. */
export const audienceSegments = pgTable('audience_segments', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  nome: text().notNull(),
  filtro: text().notNull().default(''),
  createdAt: ts(),
}, (t) => [uniqueIndex('as_org_nome').on(t.orgId, t.nome)]);

export const stores = pgTable('stores', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  nome: text().notNull(),
  endereco: text().notNull(),
  lat: doublePrecision(),
  lon: doublePrecision(),
  createdAt: ts(),
}, (t) => [index('st_org').on(t.orgId)]);

/** Encarte Vivo: página pública em /e/<slug> com vídeo interativo, realidade aumentada, cupom e rota até a loja. */
export const encartes = pgTable('encartes', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  slug: text().notNull(),
  publicado: boolean().notNull().default(false),
  conteudo: jsonb().$type<Conteudo>().notNull(),
  isSample: boolean().notNull().default(false),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [uniqueIndex('enc_slug').on(t.slug), index('enc_org').on(t.orgId, t.createdAt)]);

/** Uma linha por visita, tipo e alvo: repetir o clique soma em `valor`; em "tempo", `valor` são os segundos assistidos. A localização de quem visita nunca chega aqui. */
export const encarteEvents = pgTable('encarte_events', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  encarteId: uuid().notNull().references(() => encartes.id, { onDelete: 'cascade' }),
  visita: text().notNull(),
  tipo: text().notNull(),
  alvo: text().notNull().default(''),
  valor: integer().notNull().default(1),
  contactId: uuid().references(() => contacts.id, { onDelete: 'set null' }),
  createdAt: ts(),
}, (t) => [uniqueIndex('ee_unico').on(t.encarteId, t.visita, t.tipo, t.alvo), index('ee_quando').on(t.encarteId, t.createdAt), index('ee_contato').on(t.contactId).where(sql`${t.contactId} is not null`)]);

export const encarteCoupons = pgTable('encarte_coupons', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  encarteId: uuid().notNull().references(() => encartes.id, { onDelete: 'cascade' }),
  visita: text().notNull(),
  codigo: text().notNull(),
  oferta: text().notNull(), // perto | longe | padrao
  texto: text().notNull(),
  validoAte: timestamp({ withTimezone: true }).notNull(),
  contactId: uuid().references(() => contacts.id, { onDelete: 'set null' }),
  usadoEm: timestamp({ withTimezone: true }),
  lojaId: uuid().references(() => stores.id, { onDelete: 'set null' }),
  createdAt: ts(),
}, (t) => [uniqueIndex('ec_codigo').on(t.orgId, t.codigo), uniqueIndex('ec_visita').on(t.encarteId, t.visita)]);
