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
export type TwilioCfg = { accountSid: string; /** SK... quando a conexão usa API Key (recomendado pela Twilio); authToken guarda então o API Key Secret. */ apiKeySid?: string; /** Chave das URLs de retorno quando não há Auth Token para conferir a assinatura. */ cbKey?: string; authToken: string; messagingServiceSid: string; fallbackFrom?: string; testNumbers: string[]; templates: Record<string, string> };
export const CONECTOR = 'twilio-rcs';

/**
 * Normaliza celular brasileiro para E.164 (+55 DD 9XXXX-XXXX). Celular no Brasil tem 9 dígitos começando com 9;
 * no formato antigo de 8 dígitos (começando com 6-9) o 9 da frente é colocado. Fixo (começa com 2-5) não recebe SMS/RCS: null.
 * Números de fora do Brasil, com + e DDI diferente de 55, passam como vieram.
 */
export function e164(tel: string | null | undefined): string | null {
  if (!tel) return null;
  let d = tel.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (tel.trim().startsWith('+') && !d.startsWith('55')) return /^\d{10,15}$/.test(d) ? `+${d}` : null;
  if (d.startsWith('0') && (d.length === 11 || d.length === 12)) d = d.slice(1); // 0 de discagem interurbana
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!d.startsWith('55')) return null;
  const ddd = d.slice(2, 4), num = d.slice(4);
  if (!/^[1-9][1-9]$/.test(ddd)) return null;
  if (num.length === 8 && /^[6-9]/.test(num)) return `+55${ddd}9${num}`;
  if (num.length === 9 && num.startsWith('9')) return `+55${ddd}${num}`;
  return null;
}
export const mascarar = (n: string) => n.replace(/^(\+\d{4})\d+(\d{4})$/, '$1•••••$2');

/** Tira espaços, quebras de linha e caracteres invisíveis que vêm junto ao copiar do Console da Twilio. */
export const limparSid = (v: unknown) => String(v ?? '').replace(/[^A-Za-z0-9]/g, '');
export const limparToken = (v: unknown) => String(v ?? '').replace(/[\s\u200B-\u200D\uFEFF\u00A0]/g, '');
const SID_AC = /^AC[0-9a-f]{32}$/i, SID_MG = /^MG[0-9a-f]{32}$/i, SID_SK = /^SK[0-9a-f]{32}$/i;

/** Explica um SID que não passou: tamanho e prefixo, sem mostrar o valor inteiro. */
export function porqueSid(v: string, nome: string, pre: 'AC' | 'MG' | 'SK'): string | null {
  if (!v) return `${nome} está vazio.`;
  if ((pre === 'AC' ? SID_AC : pre === 'MG' ? SID_MG : SID_SK).test(v)) return null;
  const p = v.slice(0, 2).toUpperCase();
  const dica: Record<string, string> = {
    SK: 'isso é o SID de uma API Key; ele vai no campo “API Key SID”', PN: 'isso é o SID de um número de telefone; o Messaging Service fica em Messaging › Services',
    MG: 'isso é o Messaging Service SID; ele vai no outro campo', AC: 'isso é o Account SID; ele vai no outro campo',
    XE: 'isso é o SID do remetente RCS; o que vai aqui é o Messaging Service que contém esse remetente', HX: 'isso é o SID de um Content Template',
  };
  const extra = p !== pre && dica[p] ? ` (${dica[p]})` : p !== pre ? ` (precisa começar com ${pre})` : v.length !== 34 ? ` (tem ${v.length} caracteres; precisa ter 34)` : ' (depois do prefixo só podem vir 0-9 e a-f)';
  return `${nome} inválido: começa com “${v.slice(0, 2)}” e tem ${v.length} caracteres${extra}.`;
}

/** Diz exatamente o que falta para a Twilio desta organização funcionar. Lista vazia = pronto. */
export async function diagnosticoTwilio(orgId: string): Promise<string[]> {
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR))).limit(1);
  const cfg = (c?.config ?? {}) as Record<string, unknown>;
  const out: string[] = [];
  if (!c && !process.env.TWILIO_ACCOUNT_SID) return ['Nada foi salvo ainda: preencha o quadro e clique em “Salvar e testar conexão”.'];
  if (c && c.enabled === false) out.push('O quadro está “Pausado”: mude para “Ativo”.');
  const ac = porqueSid(limparSid(cfg.accountSid ?? process.env.TWILIO_ACCOUNT_SID), 'Account SID', 'AC'); if (ac) out.push(ac);
  const sk = limparSid(cfg.apiKeySid);
  if (sk) { const e = porqueSid(sk, 'API Key SID', 'SK'); if (e) out.push(e); }
  const mg = porqueSid(limparSid(cfg.messagingServiceSid ?? process.env.TWILIO_MESSAGING_SERVICE_SID), 'Messaging Service SID', 'MG'); if (mg) out.push(mg);
  if (c?.secret) {
    let tk = '';
    try { tk = limparToken(decrypt(c.secret)); } catch { out.push('O Auth Token salvo não pôde ser lido (a chave de cifra do servidor mudou): cole o token de novo.'); }
    const nomeTk = sk ? 'API Key Secret' : 'Auth Token';
    if (tk && tk.length !== 32) out.push(`O ${nomeTk} salvo tem ${tk.length} caracteres; o da Twilio tem 32. Cole de novo só o ${nomeTk} (não a senha do site nem do Console).`);
  } else if (!process.env.TWILIO_AUTH_TOKEN) out.push(limparSid(cfg.apiKeySid) ? 'O API Key Secret não foi salvo: cole no campo do segredo (a Twilio só mostra o Secret uma vez, ao criar a chave).' : 'Falta o segredo: cole o API Key Secret (recomendado) ou o Auth Token.');
  return out;
}

export async function carregarTwilio(orgId: string): Promise<TwilioCfg | null> {
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR))).limit(1);
  const cfg = (c?.config ?? {}) as Record<string, unknown>;
  const accountSid = limparSid(cfg.accountSid ?? process.env.TWILIO_ACCOUNT_SID);
  const messagingServiceSid = limparSid(cfg.messagingServiceSid ?? process.env.TWILIO_MESSAGING_SERVICE_SID);
  let authToken = process.env.TWILIO_AUTH_TOKEN ?? '';
  if (c?.secret) authToken = decrypt(c.secret);
  authToken = limparToken(authToken);
  if (c && c.enabled === false) return null;
  const apiKeySid = limparSid(cfg.apiKeySid) || undefined;
  if (!SID_AC.test(accountSid) || !SID_MG.test(messagingServiceSid) || !authToken || (apiKeySid && !SID_SK.test(apiKeySid))) return null;
  const testNumbers = String(cfg.testNumbers ?? '').split(/[\s,;]+/).map(e164).filter((x): x is string => !!x);
  return { accountSid, apiKeySid, cbKey: typeof cfg.cbKey === 'string' ? cfg.cbKey : undefined, authToken, messagingServiceSid, fallbackFrom: e164(String(cfg.fallbackFrom ?? '')) ?? undefined, testNumbers, templates: (cfg.templates as Record<string, string>) ?? {} };
}

/** Com API Key a Twilio autentica SK:Secret; sem ela, AC:Auth Token. A URL usa sempre o Account SID. */
const basic = (c: TwilioCfg) => `Basic ${Buffer.from(`${c.apiKeySid ?? c.accountSid}:${c.authToken}`).toString('base64')}`;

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

/**
 * O Messaging Service tem um remetente RCS? Sem ele a Twilio aceita o card, mas entrega tudo como SMS (sem vídeo nem botões).
 * null = a Twilio não respondeu, então não dá para afirmar.
 */
export async function temRemetenteRcs(c: TwilioCfg): Promise<boolean | null> {
  try {
    const r = await twilio<{ senders?: { sender?: string; sender_type?: string }[] }>(c, `https://messaging.twilio.com/v1/Services/${c.messagingServiceSid}/ChannelSenders?PageSize=50`, { method: 'GET' });
    return Array.isArray(r.senders) ? r.senders.some((s) => /rcs/i.test(`${s.sender_type ?? ''} ${s.sender ?? ''}`)) : null;
  } catch { return null; }
}

export type Conteudo = {
  /** Carrossel de cards, cada um com o seu vídeo. */ carousel?: { body: string; cards: { title?: string; body: string; media: string; actions: { type: 'QUICK_REPLY'; title: string; id: string }[] }[] };
  /** Corpo do card com {{1}}, {{2}}... */ card?: { title?: string; body: string; media?: string[]; actions: ({ type: 'QUICK_REPLY'; title: string; id: string } | { type: 'URL'; title: string; url: string })[] };
  /** Texto do SMS de reserva com as mesmas variáveis. */ sms: string;
  variaveis: Record<string, string>;
};

/** Cria (uma vez) o Content Template com card RCS + texto SMS e devolve o ContentSid (HX...). Fica guardado por hash. */
export async function contentSid(orgId: string, c: TwilioCfg, hash: string, ct: Conteudo): Promise<string> {
  if (c.templates[hash]) return c.templates[hash];
  const r = await twilio<{ sid: string }>(c, 'https://content.twilio.com/v1/Content', {
    json: { friendly_name: `nexo_rcs_${hash.slice(0, 12)}`, language: 'pt_BR', variables: ct.variaveis, types: { ...(ct.carousel ? { 'twilio/carousel': ct.carousel } : { 'twilio/card': ct.card }), 'twilio/text': { body: ct.sms } } },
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
/** Sufixo das URLs de retorno: com API Key não há Auth Token para conferir a assinatura, então vai uma chave secreta na URL. */
export const sufixoRetorno = (c: TwilioCfg) => (c.apiKeySid && c.cbKey ? `&k=${c.cbKey}` : '');

export function assinaturaValida(authToken: string, url: string, params: Record<string, string>, assinatura: string | null) {
  if (!assinatura) return false;
  const base = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  const esperado = createHmac('sha1', authToken).update(base, 'utf8').digest('base64');
  return safeEqual(esperado, assinatura);
}
