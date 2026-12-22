import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { SignJWT, importPKCS8 } from 'jose';
import { db, schema } from '@/db';
import { decrypt } from '@/lib/crypto';
import { preencher, type Contato, type Passo } from './canais';
import { RCS_REAL, cardsRcs, linkDe, midiaRcs, textoSms } from './envio';
import { e164 } from './twilio';
import { lerValor } from './rotas';
import { chaveRetorno } from './retorno';

/**
 * Vonage Messages API com agente RCS (Brasil: Android) e SMS de reserva no mesmo pedido (failover).
 * RCS exige JWT assinado com a chave privada da Application; saldo e Application são lidos com API Key + Secret.
 * Docs: developer.vonage.com/en/messages/code-snippets/rcs/send-rich-card-standalone · /messages/guides/failover-message
 */
export const CONECTOR_VONAGE = 'vonage-rcs';
export type VonageCfg = {
  applicationId: string; apiKey: string; apiSecret: string; privateKey: string;
  /** ID do agente RBM (remetente RCS) vinculado à Application. */ agentId: string;
  /** Remetente do SMS de reserva (número ou nome alfanumérico). Vazio = sem SMS de reserva. */ smsFrom?: string;
  testNumbers: string[]; cbKey?: string; tarifa: number | null; regiao: string;
};

const RE_APP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Normaliza a chave privada colada: aceita com \n literais, espaços extras ou sem quebras. */
export function limparChave(pem: string): string {
  let p = String(pem ?? '').replace(/\\n/g, '\n').replace(/\r/g, '').trim();
  const m = p.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) return p;
  const corpo = m[2].replace(/\s+/g, '');
  p = `-----BEGIN ${m[1]}-----\n${corpo.match(/.{1,64}/g)?.join('\n') ?? ''}\n-----END ${m[1]}-----\n`;
  return p;
}

type Segredo = { apiSecret?: string; privateKey?: string; /** Signature Secret da conta (Settings › API settings), para conferir webhooks assinados. */ signatureSecret?: string };
export function lerSegredo(blob: string | null | undefined): Segredo {
  if (!blob) return {};
  try { return JSON.parse(decrypt(blob)) as Segredo; } catch { return {}; }
}

/** O que falta para a Vonage funcionar. Lista vazia = pronto para testar. */
export function problemasVonage(cfg: Record<string, unknown>, seg: Segredo, ligada: boolean): string[] {
  const out: string[] = [];
  if (!ligada) out.push('A rota está desligada: ligue a chave em “Rotas de envio”.');
  if (!String(cfg.apiKey ?? '').trim()) out.push('Falta a API Key (fica no topo do painel da Vonage, em “API Settings”).');
  if (!seg.apiSecret) out.push('Falta o API Secret (mesmo lugar da API Key).');
  if (!RE_APP.test(String(cfg.applicationId ?? ''))) out.push('Application ID inválido: copie o ID da Application em Applications (formato 8-4-4-4-12).');
  if (!seg.privateKey) out.push('Falta a chave privada (arquivo private.key baixado ao criar a Application).');
  else if (!/-----BEGIN PRIVATE KEY-----/.test(seg.privateKey)) out.push('A chave privada precisa ser o conteúdo inteiro do private.key, começando em “-----BEGIN PRIVATE KEY-----”.');
  if (!String(cfg.agentId ?? '').trim()) out.push('Falta o ID do agente RCS (RBM Agent ID), que a Vonage passa depois de aprovar o remetente.');
  return out;
}

async function linha(orgId: string) {
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR_VONAGE))).limit(1);
  return c ?? null;
}

export async function diagnosticoVonage(orgId: string) {
  const c = await linha(orgId);
  if (!c) return ['Nada foi salvo ainda: preencha o quadro e clique em “Salvar e testar conexão”.'];
  return problemasVonage(c.config ?? {}, lerSegredo(c.secret), c.enabled);
}

/** Configuração pronta para enviar, ou null se a rota estiver desligada ou incompleta. */
export async function carregarVonage(orgId: string, { paraTeste = false } = {}): Promise<VonageCfg | null> {
  const c = await linha(orgId);
  if (!c) return null;
  const cfg = (c.config ?? {}) as Record<string, unknown>, seg = lerSegredo(c.secret);
  // no teste de conexão valem a rota desligada e o agente RCS ainda não aprovado; para enviar, não
  // sem o agente RCS (ainda em aprovação), a rota funciona só por SMS, se houver remetente de SMS
  const soSms = !!String(cfg.smsFrom ?? '').trim();
  if (problemasVonage(cfg, seg, paraTeste || c.enabled).filter((p) => !((paraTeste || soSms) && /agente RCS/.test(p))).length) return null;
  return {
    applicationId: String(cfg.applicationId), apiKey: String(cfg.apiKey).trim(), apiSecret: seg.apiSecret!, privateKey: seg.privateKey!,
    agentId: String(cfg.agentId ?? '').trim(), smsFrom: String(cfg.smsFrom ?? '').replace(/^\+/, '').trim() || undefined,
    testNumbers: String(cfg.testNumbers ?? '').split(/[\s,;]+/).map(e164).filter((x): x is string => !!x),
    cbKey: chaveRetorno(orgId, 'vonage'), tarifa: lerValor(cfg.tarifa), regiao: String(cfg.regiao ?? 'api'),
  };
}

export class VonageErro extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function jwt(c: VonageCfg) {
  const k = await importPKCS8(limparChave(c.privateKey), 'RS256');
  return new SignJWT({ application_id: c.applicationId }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuedAt().setJti(randomUUID()).setExpirationTime('10m').sign(k);
}
const basic = (c: VonageCfg) => `Basic ${Buffer.from(`${c.apiKey}:${c.apiSecret}`).toString('base64')}`;

async function chamar<T>(url: string, auth: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? (init.json ? 'POST' : 'GET'),
    headers: { ...(auth ? { authorization: auth } : {}), accept: 'application/json', ...(init.json ? { 'content-type': 'application/json' } : {}) },
    body: init.json ? JSON.stringify(init.json) : undefined, signal: AbortSignal.timeout(20000),
  });
  const body = await res.json().catch(() => ({})) as T & { title?: string; detail?: string; error_title?: string; 'error-code-label'?: string };
  if (!res.ok) throw new VonageErro(res.status, [body.title ?? body.error_title ?? body['error-code-label'], body.detail].filter(Boolean).join(': ') || `HTTP ${res.status}`);
  return body;
}

/** Confere tudo: API Key/Secret (saldo), Application e a assinatura JWT com a chave privada. */
export async function testarVonage(c: VonageCfg) {
  const saldo = await chamar<{ value: number; autoReload: boolean }>(`https://rest.nexmo.com/account/get-balance?api_key=${encodeURIComponent(c.apiKey)}&api_secret=${encodeURIComponent(c.apiSecret)}`, '');
  const app = await chamar<{ name: string; capabilities?: { messages?: unknown } }>(`https://api.nexmo.com/v2/applications/${c.applicationId}`, basic(c));
  await jwt(c); // falha aqui se a chave privada estiver errada
  return { saldo: saldo.value, app: app.name, temMessages: !!app.capabilities?.messages };
}

/** Card RCS com título, texto + frase de descadastro, mídia e sugestões; SMS de reserva de até 160. Tudo já preenchido para o contato. */
export function montarVonage(p: Passo, ct: Contato, vendedor: string, appUrl: string) {
  const f = (t: string) => preencher(t, ct, vendedor);
  const titulo = f(p.titulo ?? '').slice(0, 200);
  const texto = `${f(p.texto).trim()}\n\n${RCS_REAL.optout}`.slice(0, 2000);
  const media = appUrl ? `${appUrl.replace(/\/$/, '')}${midiaRcs(p)}` : undefined;
  const link = linkDe(p);
  const sugestoes: ({ type: string; text: string; postback_data: string; url?: string; description?: string })[] = [...(link ? [{ type: 'open_url', text: link.texto, postback_data: 'link', url: link.url, description: link.texto }] : []), ...(p.botoes ?? '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, link ? 3 : 4).map((b, i) => ({ type: 'reply', text: b.slice(0, 25), postback_data: `b${i + 1}` }))];
  const cards = p.formato === 'carrossel' ? cardsRcs(p, appUrl, f).map((x) => ({ title: x.titulo || 'NEXO', text: x.texto, media_url: x.video, thumbnail_url: x.poster, media_height: 'MEDIUM', media_force_refresh: false, suggestions: x.botoes.map((b) => ({ type: 'reply', text: b.texto, postback_data: b.id })) })) : undefined;
  return { titulo, texto, media, sugestoes, sms: textoSms(p, appUrl, f), ...(cards ? { cards } : {}) };
}

/** Um envio: card RCS e, se o aparelho não tiver RCS ou a mensagem falhar, SMS (failover). Sem retry automático. */
export async function enviarVonage(c: VonageCfg, p: { to: string; msg: ReturnType<typeof montarVonage>; webhookUrl: string; ref: string }) {
  const to = p.to.replace(/^\+/, '');
  const url = `https://${c.regiao === 'api-eu' || c.regiao === 'api-us' || c.regiao === 'api-ap' ? c.regiao : 'api'}.nexmo.com/v1/messages`;
  if (!c.agentId) {
    if (!c.smsFrom) throw new VonageErro(400, 'Sem Agent ID do RCS e sem remetente de SMS.');
    return chamar<{ message_uuid: string; workflow_id?: string }>(url, `Bearer ${await jwt(c)}`, { json: { to, from: c.smsFrom, channel: 'sms', message_type: 'text', text: p.msg.sms, client_ref: p.ref.slice(0, 100), webhook_url: p.webhookUrl } });
  }
  const card = { title: p.msg.titulo, text: p.msg.texto, ...(p.msg.media ? { media_url: p.msg.media, media_height: 'MEDIUM', media_force_refresh: false } : {}), ...(p.msg.sugestoes.length ? { suggestions: p.msg.sugestoes } : {}) };
  const corpo = {
    to, from: c.agentId, channel: 'rcs', ...(p.msg.cards ? { message_type: 'carousel', carousel: { cards: p.msg.cards }, rcs: { card_width: 'MEDIUM' } } : { message_type: p.msg.media ? 'card' : 'text', ...(p.msg.media ? { card } : { text: `${p.msg.titulo}\n\n${p.msg.texto}`, ...(p.msg.sugestoes.length ? { suggestions: p.msg.sugestoes } : {}) }) }),
    client_ref: p.ref.slice(0, 100), webhook_url: p.webhookUrl, ttl: 86400,
    ...(c.smsFrom ? { failover: [{ to, from: c.smsFrom, channel: 'sms', message_type: 'text', text: p.msg.sms, client_ref: p.ref.slice(0, 100), webhook_url: p.webhookUrl }] } : {}),
  };
  return chamar<{ message_uuid: string; workflow_id?: string }>(`https://${c.regiao === 'api-eu' || c.regiao === 'api-us' || c.regiao === 'api-ap' ? c.regiao : 'api'}.nexmo.com/v1/messages`, `Bearer ${await jwt(c)}`, { json: corpo });
}

/** Texto simples (confirmação de PARE/VOLTAR), por RCS com SMS de reserva. */
export async function enviarTextoVonage(c: VonageCfg, to: string, texto: string) {
  const n = to.replace(/^\+/, '');
  if (!c.agentId && c.smsFrom) return chamar<{ message_uuid: string }>(`https://api.nexmo.com/v1/messages`, `Bearer ${await jwt(c)}`, { json: { to: n, from: c.smsFrom, channel: 'sms', message_type: 'text', text: texto } });
  return chamar<{ message_uuid: string }>(`https://api.nexmo.com/v1/messages`, `Bearer ${await jwt(c)}`, {
    json: { to: n, from: c.agentId, channel: 'rcs', message_type: 'text', text: texto, ...(c.smsFrom ? { failover: [{ to: n, from: c.smsFrom, channel: 'sms', message_type: 'text', text: texto }] } : {}) },
  });
}

export const sufixoVonage = (c: VonageCfg) => (c.cbKey ? `&k=${c.cbKey}` : '');
