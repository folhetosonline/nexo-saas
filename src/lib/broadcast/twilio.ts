import 'server-only';
import { createHmac } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { decrypt, safeEqual } from '@/lib/crypto';

/**
 * Twilio Programmable Messaging com remetente RCS (Brasil).
 * O remetente RCS e um número de SMS ficam no mesmo Messaging Service: a Twilio tenta RCS primeiro
 * e, se o aparelho não tiver RCS, entrega o tipo twilio/text do mesmo Content Template como SMS.
 * Docs: twilio.com/docs/rcs/send-an-rcs-message · twilio.com/docs/content/twiliocard
 */
export type TwilioCfg = { id: string | null; nome: string; accountSid: string; authToken: string; messagingServiceSid: string; fallbackFrom?: string; testNumbers: string[]; templates: Record<string, string> };

/** Normaliza celular brasileiro para E.164 (+55DDXXXXXXXXX). Devolve null se não parecer celular válido. */
export function e164(tel: string | null | undefined): string | null {
  if (!tel) return null;
  let d = tel.replace(/\D/g, '');
  if (tel.trim().startsWith('+')) return /^\d{10,15}$/.test(d) ? `+${d}` : null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return `+${d}`;
  return null;
}
export const mascarar = (n: string) => n.replace(/^(\+\d{4})\d+(\d{4})$/, '$1•••••$2');
export const SID = { conta: /^AC[0-9a-f]{32}$/i, servico: /^MG[0-9a-f]{32}$/i };
/** Tira espaços, quebras de linha e caracteres invisíveis que vêm junto ao copiar do Console da Twilio. */
export const limparSid = (v: unknown) => String(v ?? '').replace(/[^A-Za-z0-9]/g, '');
export const limparToken = (v: unknown) => String(v ?? '').replace(/[\s\u200B-\u200D\uFEFF\u00A0]/g, '');
/** Explica um SID que não passou: tamanho e prefixo, sem mostrar o valor inteiro. Null = válido. */
export function porqueSid(v: string, nome: string, pre: 'AC' | 'MG'): string | null {
  if (!v) return `${nome} está vazio.`;
  if ((pre === 'AC' ? SID.conta : SID.servico).test(v)) return null;
  const p = v.slice(0, 2).toUpperCase();
  const dica: Record<string, string> = {
    SK: 'isso é o SID de uma API Key, não o Account SID', PN: 'isso é o SID de um número de telefone; o Messaging Service fica em Messaging › Services',
    MG: 'isso é o Messaging Service SID; ele vai no outro campo', AC: 'isso é o Account SID; ele vai no outro campo',
    XE: 'isso é o SID do remetente RCS; o que vai aqui é o Messaging Service que contém esse remetente', HX: 'isso é o SID de um Content Template',
  };
  const extra = p !== pre && dica[p] ? ` (${dica[p]})` : p !== pre ? ` (precisa começar com ${pre})` : v.length !== 34 ? ` (tem ${v.length} caracteres; precisa ter 34)` : ' (depois do prefixo só podem vir 0-9 e a-f)';
  return `${nome} inválido: começa com “${v.slice(0, 2)}” e tem ${v.length} caracteres${extra}.`;
}

/** Remetente escolhido (ou o principal da organização). Sem remetente cadastrado, usa TWILIO_* do servidor, se houver. */
export async function carregarTwilio(orgId: string, senderId?: string | null): Promise<TwilioCfg | null> {
  const rows = await db.select().from(schema.senders).where(and(eq(schema.senders.orgId, orgId), eq(schema.senders.ativo, true)));
  const r = senderId ? rows.find((x) => x.id === senderId) : rows.find((x) => x.principal) ?? rows[0];
  if (senderId && !r) return null;
  if (r) return { id: r.id, nome: r.nome, accountSid: r.accountSid, authToken: decrypt(r.authToken), messagingServiceSid: r.messagingServiceSid, fallbackFrom: r.fallbackFrom ?? undefined, testNumbers: r.testNumbers ?? [], templates: r.templates ?? {} };
  const accountSid = process.env.TWILIO_ACCOUNT_SID ?? '', authToken = process.env.TWILIO_AUTH_TOKEN ?? '', messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID ?? '';
  if (!SID.conta.test(accountSid) || !SID.servico.test(messagingServiceSid) || !authToken) return null;
  return { id: null, nome: 'Twilio do servidor', accountSid, authToken, messagingServiceSid, testNumbers: (process.env.TWILIO_TEST_NUMBERS ?? '').split(/[\s,;]+/).map(e164).filter((x): x is string => !!x), templates: {} };
}

export async function listarRemetentes(orgId: string) {
  return db.select().from(schema.senders).where(eq(schema.senders.orgId, orgId)).orderBy(schema.senders.createdAt);
}

const basic = (c: Pick<TwilioCfg, 'accountSid' | 'authToken'>) => `Basic ${Buffer.from(`${c.accountSid}:${c.authToken}`).toString('base64')}`;

async function twilio<T>(c: Pick<TwilioCfg, 'accountSid' | 'authToken'>, url: string, init: { form?: Record<string, string>; json?: unknown; method?: string }): Promise<T> {
  const method = init.method ?? 'POST', get = method === 'GET';
  const res = await fetch(url, {
    method,
    headers: { authorization: basic(c), ...(get ? {} : init.json ? { 'content-type': 'application/json' } : { 'content-type': 'application/x-www-form-urlencoded' }) },
    body: get ? undefined : init.json ? JSON.stringify(init.json) : new URLSearchParams(init.form ?? {}).toString(),
    signal: AbortSignal.timeout(20000),
  });
  const body = await res.json().catch(() => ({})) as T & { message?: string; code?: number };
  if (!res.ok) throw new TwilioErro(res.status, body.code ? String(body.code) : null, body.message ?? `HTTP ${res.status}`);
  return body;
}
export class TwilioErro extends Error { constructor(public status: number, public code: string | null, msg: string) { super(msg); } }

/** Lê a conta (nome, tipo e situação): confirma que Account SID e Auth Token batem. */
export async function verificarConta(c: Pick<TwilioCfg, 'accountSid' | 'authToken'>) {
  const a = await twilio<{ friendly_name: string; status: string; type: string }>(c, `https://api.twilio.com/2010-04-01/Accounts/${c.accountSid}.json`, { method: 'GET' });
  return { nome: a.friendly_name, situacao: a.status, tipo: a.type };
}
/** Messaging Services da conta, para escolher numa lista em vez de copiar o SID. */
export async function listarServicos(c: Pick<TwilioCfg, 'accountSid' | 'authToken'>) {
  const r = await twilio<{ services: { sid: string; friendly_name: string }[] }>(c, 'https://messaging.twilio.com/v1/Services?PageSize=50', { method: 'GET' });
  return r.services.map((x) => ({ sid: x.sid, nome: x.friendly_name }));
}
/** Números de SMS e remetentes RCS que estão no pool do serviço. */
export async function poolDoServico(c: Pick<TwilioCfg, 'accountSid' | 'authToken'>, mg: string) {
  const [nums, canais] = await Promise.all([
    twilio<{ phone_numbers: { phone_number: string }[] }>(c, `https://messaging.twilio.com/v1/Services/${mg}/PhoneNumbers?PageSize=50`, { method: 'GET' }).then((r) => r.phone_numbers.map((x) => x.phone_number)),
    twilio<{ senders: { sender: string; sender_type: string }[] }>(c, `https://messaging.twilio.com/v1/Services/${mg}/ChannelSenders?PageSize=50`, { method: 'GET' }).then((r) => r.senders.map((x) => x.sender)).catch(() => [] as string[]),
  ]);
  return { sms: nums, rcs: canais.filter((x) => x.startsWith('rcs:')), outros: canais.filter((x) => !x.startsWith('rcs:')) };
}
/** Conferência completa de um remetente: conta, serviço e pool. Devolve um texto para mostrar na tela. */
export async function testarRemetente(c: Pick<TwilioCfg, 'accountSid' | 'authToken' | 'messagingServiceSid'>) {
  const conta = await verificarConta(c);
  const ms = await twilio<{ friendly_name: string }>(c, `https://messaging.twilio.com/v1/Services/${c.messagingServiceSid}`, { method: 'GET' });
  const pool = await poolDoServico(c, c.messagingServiceSid);
  const avisos: string[] = [];
  if (conta.tipo === 'Trial') avisos.push('conta de teste (Trial): só envia para números verificados na Twilio e RCS no Brasil exige conta paga');
  if (conta.situacao !== 'active') avisos.push(`conta ${conta.situacao}`);
  if (!pool.sms.length) avisos.push('sem número de SMS no serviço: sem SMS de reserva');
  if (!pool.rcs.length) avisos.push('remetente RCS ainda não está no serviço: por enquanto sai só SMS');
  return { conta, servico: ms.friendly_name, pool, avisos };
}

export type Conteudo = {
  /** Corpo do card com {{1}}, {{2}}... */ card: { title?: string; body: string; media?: string[]; actions: ({ type: 'QUICK_REPLY'; title: string; id: string } | { type: 'URL'; title: string; url: string; id: string })[] };
  /** Texto do SMS de reserva com as mesmas variáveis. */ sms: string;
  variaveis: Record<string, string>;
};

/** Cria (uma vez) o Content Template com card RCS + texto SMS e devolve o ContentSid (HX...). Fica guardado por hash. */
export async function contentSid(orgId: string, c: TwilioCfg, hash: string, ct: Conteudo): Promise<string> {
  if (c.templates[hash]) return c.templates[hash];
  const r = await twilio<{ sid: string }>(c, 'https://content.twilio.com/v1/Content', {
    json: { friendly_name: `nexo_rcs_${hash.slice(0, 12)}`, language: 'pt_BR', variables: ct.variaveis, types: { 'twilio/card': ct.card, 'twilio/text': { body: ct.sms } } },
  });
  const templates = { ...c.templates, [hash]: r.sid };
  c.templates = templates;
  if (c.id) await db.update(schema.senders).set({ templates }).where(and(eq(schema.senders.id, c.id), eq(schema.senders.orgId, orgId)));
  return r.sid;
}

/** Um envio (template com card ou texto simples). Sem retry automático para não duplicar mensagem em erro de rede. */
export async function enviarMensagem(c: TwilioCfg, p: { to: string; statusCallback: string } & ({ contentSid: string; variaveis: Record<string, string> } | { body: string; mediaUrl?: string })) {
  const form: Record<string, string> = { MessagingServiceSid: c.messagingServiceSid, To: p.to, StatusCallback: p.statusCallback };
  if ('contentSid' in p) { form.ContentSid = p.contentSid; form.ContentVariables = JSON.stringify(p.variaveis); }
  else { form.Body = p.body; if (p.mediaUrl) form.MediaUrl = p.mediaUrl; }
  if (c.fallbackFrom) form.FallbackFrom = c.fallbackFrom;
  return twilio<{ sid: string; status: string }>(c, `https://api.twilio.com/2010-04-01/Accounts/${c.accountSid}/Messages.json`, { form });
}

/** Valida X-Twilio-Signature: base64(HMAC-SHA1(authToken, url + params ordenados concatenados)). */
export function assinaturaValida(authToken: string, url: string, params: Record<string, string>, assinatura: string | null) {
  if (!assinatura) return false;
  const base = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  const esperado = createHmac('sha1', authToken).update(base, 'utf8').digest('base64');
  return safeEqual(esperado, assinatura);
}
