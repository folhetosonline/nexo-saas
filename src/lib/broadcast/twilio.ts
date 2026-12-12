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
export type TwilioCfg = { accountSid: string; authToken: string; messagingServiceSid: string; fallbackFrom?: string; testNumbers: string[]; templates: Record<string, string> };
export const CONECTOR = 'twilio-rcs';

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

export async function carregarTwilio(orgId: string): Promise<TwilioCfg | null> {
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR))).limit(1);
  const cfg = (c?.config ?? {}) as Record<string, unknown>;
  const accountSid = String(cfg.accountSid ?? process.env.TWILIO_ACCOUNT_SID ?? '').trim();
  const messagingServiceSid = String(cfg.messagingServiceSid ?? process.env.TWILIO_MESSAGING_SERVICE_SID ?? '').trim();
  let authToken = process.env.TWILIO_AUTH_TOKEN ?? '';
  if (c?.secret) authToken = decrypt(c.secret);
  if (c && c.enabled === false) return null;
  if (!/^AC[0-9a-f]{32}$/i.test(accountSid) || !/^MG[0-9a-f]{32}$/i.test(messagingServiceSid) || !authToken) return null;
  const testNumbers = String(cfg.testNumbers ?? '').split(/[\s,;]+/).map(e164).filter((x): x is string => !!x);
  return { accountSid, authToken, messagingServiceSid, fallbackFrom: e164(String(cfg.fallbackFrom ?? '')) ?? undefined, testNumbers, templates: (cfg.templates as Record<string, string>) ?? {} };
}

const basic = (c: TwilioCfg) => `Basic ${Buffer.from(`${c.accountSid}:${c.authToken}`).toString('base64')}`;

async function twilio<T>(c: TwilioCfg, url: string, init: { form?: Record<string, string>; json?: unknown; method?: string }): Promise<T> {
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

/** Confere as credenciais lendo o Messaging Service. */
export async function testarConexao(c: TwilioCfg) {
  const ms = await twilio<{ friendly_name: string }>(c, `https://messaging.twilio.com/v1/Services/${c.messagingServiceSid}`, { method: 'GET' });
  return ms.friendly_name;
}

export type Conteudo = {
  /** Corpo do card com {{1}}, {{2}}... */ card: { title?: string; body: string; media?: string[]; actions: { type: 'QUICK_REPLY'; title: string; id: string }[] };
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
  const [row] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR))).limit(1);
  if (row) await db.update(schema.connections).set({ config: { ...row.config, templates } }).where(eq(schema.connections.id, row.id));
  return r.sid;
}

/** Um envio. Sem retry automático para não duplicar mensagem em erro de rede. */
export async function enviarMensagem(c: TwilioCfg, p: { to: string; contentSid: string; variaveis: Record<string, string>; statusCallback: string }) {
  const form: Record<string, string> = { MessagingServiceSid: c.messagingServiceSid, To: p.to, ContentSid: p.contentSid, ContentVariables: JSON.stringify(p.variaveis), StatusCallback: p.statusCallback };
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
