import {
  pgTable, uuid, text, integer, boolean, timestamp, jsonb, numeric, pgEnum, uniqueIndex, index, real,
} from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('role', ['admin', 'sdr', 'analista', 'cliente']);
export const accountTypeEnum = pgEnum('account_type', ['produtor', 'instituicao']);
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

/** Contas: produtores (Módulo 1) e instituições financeiras (Módulo 2). */
export const accounts = pgTable('accounts', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  type: accountTypeEnum().notNull(),
  name: text().notNull(),
  cnpj: text(),
  cnae: text(),
  ibge: integer().references(() => municipalities.ibge),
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
}, (t) => [index('acc_org').on(t.orgId), uniqueIndex('acc_org_cnpj').on(t.orgId, t.cnpj)]);

export const contacts = pgTable('contacts', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  role: text(),
  email: text(),
  phone: text(),
  whatsappOptIn: boolean().notNull().default(false),
  /** Consentimento para SMS/RCS (LGPD): só contatos com isto marcado recebem disparo real. */
  smsOptIn: boolean().notNull().default(false),
  smsOptInAt: timestamp({ withTimezone: true }),
  smsOptInSource: text(),
  source: text().notNull(),
  createdAt: ts(),
});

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
  campaignId: uuid(),
  senderId: uuid(),
  /** Token curto do link rastreável desta mensagem (/o/{slug}?r={ref}). */
  ref: text(),
  providerSid: text(),
  status: text().notNull(), // enviando | queued | sent | delivered | read | undelivered | failed | erro
  canal: text(), // rcs | sms (descoberto pelo From do status)
  errorCode: text(),
  error: text(),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [index('bm_org').on(t.orgId, t.createdAt), uniqueIndex('bm_sid').on(t.providerSid), uniqueIndex('bm_ref').on(t.ref), index('bm_camp').on(t.campaignId)]);

/** Campanhas da máquina de vendas: a oferta que vira página pública (/o/{slug}) e a mensagem enviada. */
export const campaigns = pgTable('campaigns', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  slug: text().notNull().unique(),
  nome: text().notNull(),
  formato: text().notNull(), // texto | card
  titulo: text().notNull().default(''),
  texto: text().notNull(),
  midiaUrl: text(),
  botoes: text().notNull().default(''),
  cta: text().notNull().default('Quero uma simulação'),
  destino: text(), // URL externa opcional para onde o botão leva (site, WhatsApp)
  createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
  createdAt: ts(),
  updatedAt: ts(),
}, (t) => [index('camp_org').on(t.orgId, t.createdAt)]);

/** Aberturas do link e pedidos de simulação feitos na página da oferta. */
export const campaignEvents = pgTable('campaign_events', {
  id: uuid().primaryKey().defaultRandom(),
  campaignId: uuid().notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
  contactId: uuid().references(() => contacts.id, { onDelete: 'set null' }),
  tipo: text().notNull(), // abriu | interesse
  createdAt: ts(),
}, (t) => [index('ce_camp').on(t.campaignId, t.createdAt)]);

/** Remetentes de RCS/SMS: cada um é uma conta Twilio + Messaging Service (com seus números e o remetente RCS). */
export const senders = pgTable('senders', {
  id: uuid().primaryKey().defaultRandom(),
  orgId: uuid().notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  nome: text().notNull(),
  provider: text().notNull().default('twilio'),
  accountSid: text().notNull(),
  authToken: text().notNull(), // cifrado com ENCRYPTION_KEY
  messagingServiceSid: text().notNull(),
  fallbackFrom: text(),
  numeros: jsonb().$type<string[]>().notNull().default([]), // números e remetentes RCS no pool (lidos da Twilio)
  testNumbers: jsonb().$type<string[]>().notNull().default([]),
  principal: boolean().notNull().default(false),
  ativo: boolean().notNull().default(true),
  templates: jsonb().$type<Record<string, string>>().notNull().default({}),
  verificadoEm: timestamp({ withTimezone: true }),
  status: text(), // texto do último teste
  lastError: text(),
  createdAt: ts(),
}, (t) => [index('snd_org').on(t.orgId)]);
