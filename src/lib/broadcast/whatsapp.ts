import 'server-only';
import { createHmac } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { decrypt, safeEqual } from '@/lib/crypto';
import { e164 } from './twilio';
import { lerValor } from './rotas';
import { chaveRetorno } from './retorno';

/**
 * WhatsApp Business Platform, Cloud API da Meta (sem intermediário: paga só a tarifa da Meta).
 * Fora da janela de 24 h só sai template aprovado. Docs: developers.facebook.com/docs/whatsapp/cloud-api
 */
export const CONECTOR_WA = 'whatsapp-cloud';
export const GRAPH = 'https://graph.facebook.com/v23.0';
export type WaCfg = { phoneNumberId: string; wabaId: string; token: string; appSecret?: string; testNumbers: string[]; cbKey?: string; verifyToken?: string; tarifa: number | null };

type Segredo = { token?: string; appSecret?: string };
export function lerSegredoWa(blob: string | null | undefined): Segredo {
  if (!blob) return {};
  try { return JSON.parse(decrypt(blob)) as Segredo; } catch { return {}; }
}

export function problemasWa(cfg: Record<string, unknown>, seg: Segredo, ligada: boolean): string[] {
  const out: string[] = [];
  if (!ligada) out.push('A rota está desligada: ligue a chave em “Rotas de envio”.');
  if (!/^\d{6,20}$/.test(String(cfg.phoneNumberId ?? ''))) out.push('Falta o Phone Number ID (só números; fica em WhatsApp › Configuração da API, no painel do app da Meta).');
  if (!/^\d{6,20}$/.test(String(cfg.wabaId ?? ''))) out.push('Falta o ID da conta do WhatsApp Business (WABA ID, só números, no mesmo lugar).');
  if (!seg.token) out.push('Falta o token de acesso permanente (Usuário do sistema no Gerenciador de Negócios, com whatsapp_business_messaging e whatsapp_business_management).');
  return out;
}

async function linha(orgId: string) {
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), eq(schema.connections.connector, CONECTOR_WA))).limit(1);
  return c ?? null;
}
export async function diagnosticoWa(orgId: string) {
  const c = await linha(orgId);
  if (!c) return ['Nada foi salvo ainda: preencha o quadro e clique em “Salvar e testar conexão”.'];
  return problemasWa(c.config ?? {}, lerSegredoWa(c.secret), c.enabled);
}
export async function carregarWa(orgId: string, { mesmoDesligada = false } = {}): Promise<WaCfg | null> {
  const c = await linha(orgId);
  if (!c) return null;
  const cfg = (c.config ?? {}) as Record<string, unknown>, seg = lerSegredoWa(c.secret);
  if (problemasWa(cfg, seg, mesmoDesligada || c.enabled).length) return null;
  return {
    phoneNumberId: String(cfg.phoneNumberId), wabaId: String(cfg.wabaId), token: seg.token!, appSecret: seg.appSecret || undefined,
    testNumbers: String(cfg.testNumbers ?? '').split(/[\s,;]+/).map(e164).filter((x): x is string => !!x),
    cbKey: chaveRetorno(orgId, 'whatsapp'), verifyToken: chaveRetorno(orgId, 'wa-verify'), tarifa: lerValor(cfg.tarifa),
  };
}

/** Erros mais comuns da Meta, explicados com o passo para resolver. */
const ERROS_WA: Record<number, string> = {
  131030: 'Este número ainda não está na lista de teste da Meta. No app da Meta, em WhatsApp › Configuração da API, no campo “Para”, clique em “Gerenciar lista de números de telefone”, adicione o número e confirme com o código que chega no WhatsApp.',
  190: 'O token da Meta venceu (o temporário dura 24 horas). Gere outro em WhatsApp › Configuração da API, cole no quadro do WhatsApp em Integrações e salve.',
  132001: 'Esse template não existe na conta com esse idioma. Escolha outro template na lista.',
  132000: 'Faltou preencher alguma variável do template.',
  131026: 'A mensagem não chegou: o número não tem WhatsApp ou não aceita mensagens de empresa.',
  133010: 'O número de envio ainda não está registrado na Meta.',
  131042: 'A Meta recusou por pagamento: cadastre um cartão na conta do WhatsApp Business (Gerenciador do WhatsApp › Faturamento).',
  131049: 'A Meta segurou esta mensagem de marketing para não saturar a pessoa. Tente outro dia ou use um template de utilidade.',
  131047: 'Passou a janela de 24 horas: fora dela só sai template aprovado.',
  131056: 'Muitas mensagens seguidas para o mesmo número. Espere um pouco e tente de novo.',
  100: 'A Meta não aceitou os dados do envio. Confira o Phone Number ID no quadro do WhatsApp.',
};
export const explicarErroWa = (code: number | null | undefined, msg: string) => (code != null && ERROS_WA[code] ? `${ERROS_WA[code]} (Meta ${code})` : code != null ? `Meta ${code}: ${msg}` : msg);

export class WaErro extends Error { constructor(public status: number, public code: number | null, msg: string) { super(msg); } }
async function graph<T>(c: WaCfg, path: string, json?: unknown): Promise<T> {
  const res = await fetch(`${GRAPH}/${path}`, {
    method: json ? 'POST' : 'GET', headers: { authorization: `Bearer ${c.token}`, ...(json ? { 'content-type': 'application/json' } : {}) },
    body: json ? JSON.stringify(json) : undefined, signal: AbortSignal.timeout(20000),
  });
  const body = await res.json().catch(() => ({})) as T & { error?: { message?: string; code?: number; error_user_msg?: string } };
  if (!res.ok || body.error) { const code = body.error?.code ?? null; throw new WaErro(res.status, code, explicarErroWa(code, body.error?.error_user_msg ?? body.error?.message ?? `HTTP ${res.status}`)); }
  return body;
}

export async function testarWa(c: WaCfg) {
  return graph<{ display_phone_number: string; verified_name: string; quality_rating?: string; code_verification_status?: string }>(c, `${c.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`);
}

/* ---------- Templates ---------- */
export type Botao = { type: string; text: string; url?: string };
export type Componente = { type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS'; format?: string; text?: string; buttons?: Botao[] };
export type Template = { id: string; name: string; status: string; category: string; language: string; parameter_format?: 'NAMED' | 'POSITIONAL'; components: Componente[] };

export async function listarTemplates(c: WaCfg): Promise<Template[]> {
  const r = await graph<{ data: Template[] }>(c, `${c.wabaId}/message_templates?fields=id,name,status,category,language,parameter_format,components&limit=200`);
  return r.data ?? [];
}

/** Cria um template de texto (cabeçalho opcional, corpo com variáveis nomeadas, rodapé e respostas rápidas) para a Meta aprovar. */
export async function criarTemplate(c: WaCfg, t: { nome: string; categoria: 'MARKETING' | 'UTILITY'; cabecalho?: string; corpo: string; rodape?: string; botoes: string[]; exemplos: Record<string, string> }) {
  const nomes = [...new Set([...t.corpo.matchAll(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g)].map((m) => m[1]))];
  const corpo = t.corpo.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, '{{$1}}');
  const components: unknown[] = [];
  if (t.cabecalho?.trim()) components.push({ type: 'HEADER', format: 'TEXT', text: t.cabecalho.trim().slice(0, 60) });
  components.push({ type: 'BODY', text: corpo, ...(nomes.length ? { example: { body_text_named_params: nomes.map((n) => ({ param_name: n, example: t.exemplos[n] ?? n })) } } : {}) });
  if (t.rodape?.trim()) components.push({ type: 'FOOTER', text: t.rodape.trim().slice(0, 60) });
  if (t.botoes.length) components.push({ type: 'BUTTONS', buttons: t.botoes.slice(0, 10).map((b) => ({ type: 'QUICK_REPLY', text: b.slice(0, 25) })) });
  return graph<{ id: string; status: string; category: string }>(c, `${c.wabaId}/message_templates`, { name: t.nome, language: 'pt_BR', category: t.categoria, parameter_format: 'NAMED', components });
}

/** Lacunas que o template pede: variáveis do corpo e do cabeçalho, mídia do cabeçalho e sufixo de botão de link. */
export type Lacuna = { chave: string; onde: 'header' | 'body' | 'button'; nome: string; tipo: 'texto' | 'imagem' | 'video' | 'documento'; indice?: number };
export function lacunas(t: Pick<Template, 'components'>): Lacuna[] {
  const out: Lacuna[] = [];
  const vars = (s?: string) => [...new Set([...(s ?? '').matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]))];
  for (const c of t.components) {
    if (c.type === 'HEADER') {
      if (c.format && c.format !== 'TEXT' && c.format !== 'LOCATION') out.push({ chave: 'header:midia', onde: 'header', nome: 'mídia do cabeçalho', tipo: c.format === 'IMAGE' ? 'imagem' : c.format === 'VIDEO' ? 'video' : 'documento' });
      else vars(c.text).forEach((n) => out.push({ chave: `header:${n}`, onde: 'header', nome: n, tipo: 'texto' }));
    }
    if (c.type === 'BODY') vars(c.text).forEach((n) => out.push({ chave: `body:${n}`, onde: 'body', nome: n, tipo: 'texto' }));
    if (c.type === 'BUTTONS') (c.buttons ?? []).forEach((b, i) => { if (b.type === 'URL' && /\{\{/.test(b.url ?? '')) out.push({ chave: `button:${i}`, onde: 'button', nome: `fim do link do botão “${b.text}”`, tipo: 'texto', indice: i }); });
  }
  return out;
}

/** Monta os componentes do envio a partir dos valores já preenchidos para o contato. */
export function componentesEnvio(t: Pick<Template, 'components' | 'parameter_format'>, valores: Record<string, string>) {
  const ls = lacunas(t), nomeado = t.parameter_format === 'NAMED';
  const txt = (l: Lacuna) => ({ type: 'text', ...(nomeado ? { parameter_name: l.nome } : {}), text: (valores[l.chave] ?? '').slice(0, 1024) || '-' });
  const out: unknown[] = [];
  const h = ls.filter((l) => l.onde === 'header');
  if (h.length) out.push({ type: 'header', parameters: h.map((l) => l.tipo === 'texto' ? txt(l) : { type: l.tipo === 'imagem' ? 'image' : l.tipo === 'video' ? 'video' : 'document', [l.tipo === 'imagem' ? 'image' : l.tipo === 'video' ? 'video' : 'document']: { link: valores[l.chave] } }) });
  const b = ls.filter((l) => l.onde === 'body');
  if (b.length) out.push({ type: 'body', parameters: b.map(txt) });
  ls.filter((l) => l.onde === 'button').forEach((l) => out.push({ type: 'button', sub_type: 'url', index: String(l.indice), parameters: [{ type: 'text', text: (valores[l.chave] ?? '').slice(0, 200) }] }));
  return out;
}

/** Texto do template com os valores no lugar (para a prévia e o histórico). */
export function textoTemplate(t: Pick<Template, 'components'>, valores: Record<string, string>) {
  const sub = (onde: string, s?: string) => (s ?? '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n) => valores[`${onde}:${n}`] ?? `{{${n}}}`);
  return t.components.filter((c) => c.type !== 'BUTTONS').map((c) => sub(c.type.toLowerCase(), c.text)).filter(Boolean).join('\n\n');
}

export async function enviarTemplate(c: WaCfg, p: { to: string; nome: string; idioma: string; componentes: unknown[] }) {
  const r = await graph<{ messages: { id: string; message_status?: string }[] }>(c, `${c.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp', recipient_type: 'individual', to: p.to.replace(/^\+/, ''), type: 'template',
    template: { name: p.nome, language: { code: p.idioma }, ...(p.componentes.length ? { components: p.componentes } : {}) },
  });
  return { id: r.messages?.[0]?.id ?? '', status: r.messages?.[0]?.message_status ?? 'accepted' };
}
/** Texto livre: só vale dentro da janela de 24 h depois que o contato escreveu (usado na confirmação do PARE/VOLTAR). */
export async function enviarTextoWa(c: WaCfg, to: string, texto: string) {
  return graph(c, `${c.phoneNumberId}/messages`, { messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'text', text: { body: texto } });
}

/** X-Hub-Signature-256 = sha256=HMAC(app secret, corpo cru). */
export function assinaturaMetaValida(appSecret: string, corpo: string, header: string | null) {
  if (!header?.startsWith('sha256=')) return false;
  return safeEqual(`sha256=${createHmac('sha256', appSecret).update(corpo, 'utf8').digest('hex')}`, header);
}
