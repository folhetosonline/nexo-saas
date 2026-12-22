import 'server-only';
import { createHmac } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { decrypt, safeEqual } from '@/lib/crypto';
import { e164 } from './twilio';
import { MIDIAS, midiaDe, preencher, type Card, type Contato, type Formato, type Passo } from './canais';
import { linkDe } from './envio';
import { lerValor } from './rotas';
import { chaveRetorno } from './retorno';

/**
 * WhatsApp Business Platform, Cloud API da Meta (sem intermediário: paga só a tarifa da Meta).
 * Fora da janela de 24 h só sai template aprovado. Docs: developers.facebook.com/docs/whatsapp/cloud-api
 */
export const CONECTOR_WA = 'whatsapp-cloud';
export const GRAPH = 'https://graph.facebook.com/v23.0';
export type WaCfg = { phoneNumberId: string; wabaId: string; token: string; appSecret?: string; testNumbers: string[]; cbKey?: string; verifyToken?: string; tarifa: number | null };

type Segredo = { token?: string; appSecret?: string; /** Número da NEXO. Vazio = o mesmo token e a mesma chave do número de teste. */ nexoToken?: string; nexoAppSecret?: string };

/** Por qual número sai: o de teste da Meta ou o oficial da NEXO. A chave fica no Broadcast e em Integrações. */
export type NumeroWa = 'teste' | 'nexo';
export const numeroAtual = (cfg: Record<string, unknown> | null | undefined): NumeroWa => (cfg?.numero === 'nexo' ? 'nexo' : 'teste');
/** Dados do número escolhido, no mesmo formato para os dois. */
function perfil(cfg: Record<string, unknown>, seg: Segredo, n: NumeroWa) {
  return n === 'nexo'
    ? { phoneNumberId: cfg.nexoPhoneNumberId, wabaId: cfg.nexoWabaId, token: seg.nexoToken || seg.token, appSecret: seg.nexoAppSecret || seg.appSecret }
    : { phoneNumberId: cfg.phoneNumberId, wabaId: cfg.wabaId, token: seg.token, appSecret: seg.appSecret };
}
const numerico = (v: unknown) => /^\d{6,20}$/.test(String(v ?? ''));
/** O número da NEXO já foi cadastrado? Só então dá para trocar a chave. */
export const nexoPronto = (cfg: Record<string, unknown> | null | undefined, seg: Segredo) => { const p = perfil(cfg ?? {}, seg, 'nexo'); return numerico(p.phoneNumberId) && numerico(p.wabaId) && !!p.token; };
export function lerSegredoWa(blob: string | null | undefined): Segredo {
  if (!blob) return {};
  try { return JSON.parse(decrypt(blob)) as Segredo; } catch { return {}; }
}

export function problemasWa(cfg: Record<string, unknown>, seg: Segredo, ligada: boolean): string[] {
  const out: string[] = [], p = perfil(cfg, seg, numeroAtual(cfg)), qual = numeroAtual(cfg) === 'nexo' ? ' do número da NEXO' : '';
  if (!ligada) out.push('A rota está desligada: ligue a chave em “Rotas de envio”.');
  if (!numerico(p.phoneNumberId)) out.push(`Falta o Phone Number ID${qual} (só números; fica em WhatsApp › Configuração da API, no painel do app da Meta).`);
  if (!numerico(p.wabaId)) out.push(`Falta o ID da conta do WhatsApp Business${qual} (WABA ID, só números, no mesmo lugar).`);
  if (!p.token) out.push('Falta o token de acesso permanente (Usuário do sistema no Gerenciador de Negócios, com whatsapp_business_messaging e whatsapp_business_management).');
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
export async function carregarWa(orgId: string, { mesmoDesligada = false, numero }: { mesmoDesligada?: boolean; /** força um número; sem isto, vale a chave */ numero?: NumeroWa } = {}): Promise<WaCfg | null> {
  const c = await linha(orgId);
  if (!c) return null;
  const cfg = { ...(c.config ?? {}), ...(numero ? { numero } : {}) } as Record<string, unknown>, seg = lerSegredoWa(c.secret), p = perfil(cfg, seg, numeroAtual(cfg));
  if (problemasWa(cfg, seg, mesmoDesligada || c.enabled).length) return null;
  return {
    phoneNumberId: String(p.phoneNumberId), wabaId: String(p.wabaId), token: p.token!, appSecret: p.appSecret || undefined,
    testNumbers: String(cfg.testNumbers ?? '').split(/[\s,;]+/).map(e164).filter((x): x is string => !!x),
    cbKey: chaveRetorno(orgId, 'whatsapp'), verifyToken: chaveRetorno(orgId, 'wa-verify'), tarifa: lerValor(cfg.tarifa),
  };
}

/** Troca o número de envio. Devolve o motivo quando não dá. */
export async function trocarNumeroWa(orgId: string, numero: NumeroWa): Promise<string | null> {
  const c = await linha(orgId);
  if (!c) return 'Conecte o WhatsApp em Integrações antes.';
  if (numero === 'nexo' && !nexoPronto(c.config, lerSegredoWa(c.secret))) return 'O número da NEXO ainda não foi cadastrado. Preencha os dados dele em Integrações › WhatsApp.';
  await db.update(schema.connections).set({ config: sql`${schema.connections.config} || ${JSON.stringify({ numero })}::jsonb` }).where(eq(schema.connections.id, c.id));
  return null;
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
  131047: 'Esta pessoa não escreveu para o número nas últimas 24 horas. Peça para ela mandar um “oi” e envie de novo, ou use um template aprovado.',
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
export type Componente = { type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS' | 'CAROUSEL'; format?: string; text?: string; buttons?: Botao[]; cards?: { components: Componente[] }[] };
export type Template = { id: string; name: string; status: string; category: string; language: string; parameter_format?: 'NAMED' | 'POSITIONAL'; components: Componente[] };

export async function listarTemplates(c: WaCfg): Promise<Template[]> {
  const r = await graph<{ data: Template[] }>(c, `${c.wabaId}/message_templates?fields=id,name,status,category,language,parameter_format,components&limit=200`);
  return r.data ?? [];
}

/** Lê um vídeo ou foto hospedado no próprio NEXO (pronto ou enviado pelo usuário, nunca um endereço digitado). */
async function lerMidia(midia: string, tipo: 'video' | 'foto', appUrl: string) {
  const caminho = midiaDe(midia, tipo);
  if (!caminho) throw new Error(tipo === 'video' ? 'Escolha o vídeo.' : 'Escolha a foto.');
  const r = await fetch(`${appUrl.replace(/\/$/, '')}${caminho}`, { signal: AbortSignal.timeout(20000) });
  const mime = (r.headers.get('content-type') ?? '').split(';')[0];
  if (!r.ok || !mime.startsWith(tipo === 'video' ? 'video/' : 'image/')) throw new Error(`Não consegui abrir ${tipo === 'video' ? 'o vídeo' : 'a foto'} (HTTP ${r.status}).`);
  return { nome: caminho.split('/').pop()!, mime, bytes: new Uint8Array(await r.arrayBuffer()) };
}
async function lerResposta<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({})) as T & { error?: { message?: string; code?: number; error_user_msg?: string } };
  if (!res.ok || body.error) { const code = body.error?.code ?? null; throw new WaErro(res.status, code, explicarErroWa(code, body.error?.error_user_msg ?? body.error?.message ?? `HTTP ${res.status}`)); }
  return body;
}

/** Amostra do vídeo ou da foto para a análise do template (Resumable Upload API): devolve o header_handle. */
async function amostraMidia(c: WaCfg, midia: string, tipo: 'video' | 'foto', appUrl: string): Promise<string> {
  const v = await lerMidia(midia, tipo, appUrl), app = await graph<{ id: string }>(c, 'app?fields=id');
  const q = new URLSearchParams({ file_name: v.nome, file_length: String(v.bytes.length), file_type: v.mime });
  const sessao = await lerResposta<{ id: string }>(await fetch(`${GRAPH}/${app.id}/uploads?${q}`, { method: 'POST', headers: { authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(20000) }));
  const r = await lerResposta<{ h?: string }>(await fetch(`${GRAPH}/${sessao.id}`, { method: 'POST', headers: { authorization: `OAuth ${c.token}`, file_offset: '0' }, body: v.bytes, signal: AbortSignal.timeout(40000) }));
  if (!r.h) throw new Error('A Meta não devolveu o código do vídeo de exemplo.');
  return r.h;
}

/** Sobe um vídeo do NEXO para o número de envio e devolve o id da mídia (usado nos cards do carrossel). */
export async function subirVideo(c: WaCfg, midia: string, appUrl: string): Promise<string> {
  const v = await lerMidia(midia, 'video', appUrl), f = new FormData();
  f.set('messaging_product', 'whatsapp'); f.set('type', 'video/mp4'); f.set('file', new Blob([v.bytes], { type: 'video/mp4' }), v.nome);
  return (await lerResposta<{ id: string }>(await fetch(`${GRAPH}/${c.phoneNumberId}/media`, { method: 'POST', headers: { authorization: `Bearer ${c.token}` }, body: f, signal: AbortSignal.timeout(40000) }))).id;
}

export type NovoTemplate = { nome: string; categoria: 'MARKETING' | 'UTILITY'; cabecalho?: string; corpo: string; rodape?: string; botoes: string[]; exemplos: Record<string, string>; /** Vídeo ou foto no cabeçalho (ver midiaDe). */ video?: string; foto?: string; /** Botão que abre um site. */ link?: { url: string; texto: string }; /** Carrossel: cada card com o seu vídeo. */ cards?: Card[] };
const OPTOUT_WA = 'Responda PARE para não receber.';

/** Erros do carrossel do WhatsApp que a Meta recusaria. */
export function errosCarrossel(cards: Card[]): string[] {
  const e: string[] = [], bts = cards.map((c) => (c.botoes ?? '').split('\n').map((b) => b.trim()).filter(Boolean));
  if (cards.length < 2 || cards.length > 10) e.push('O carrossel precisa de 2 a 10 cards.');
  cards.forEach((c, i) => {
    if (!c.texto.trim()) e.push(`Card ${i + 1}: texto vazio.`);
    if (c.texto.length > 160) e.push(`Card ${i + 1}: texto passa de 160 caracteres.`);
    if (/\{\{/.test(c.texto)) e.push(`Card ${i + 1}: deixe as variáveis só no texto principal.`);
    if (!MIDIAS[c.midia]) e.push(`Card ${i + 1}: escolha o vídeo.`);
    if (bts[i].length < 1 || bts[i].length > 2) e.push(`Card ${i + 1}: precisa de 1 ou 2 botões.`);
    bts[i].forEach((b) => b.length > 25 && e.push(`Card ${i + 1}: botão “${b}” passa de 25 caracteres.`));
  });
  if (new Set(bts.map((b) => b.length)).size > 1) e.push('Todos os cards precisam ter a mesma quantidade de botões.');
  return e;
}

/** Componentes do template como a Meta espera. `amostras` traz o header_handle de cada vídeo usado. */
export function componentesTemplate(t: NovoTemplate, amostras: Record<string, string> = {}) {
  const nomes = [...new Set([...t.corpo.matchAll(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g)].map((m) => m[1]))];
  const corpo = t.corpo.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, '{{$1}}');
  const exemplo = nomes.length ? { example: { body_text_named_params: nomes.map((n) => ({ param_name: n, example: t.exemplos[n] ?? n })) } } : {};
  const respostas = (bs: string[], max: number) => ({ type: 'BUTTONS', buttons: bs.slice(0, max).map((b) => ({ type: 'QUICK_REPLY', text: b.slice(0, 25) })) });
  const video = (id: string) => ({ type: 'HEADER', format: 'VIDEO', example: { header_handle: [amostras[id]] } });
  if (t.cards?.length) return [
    // o carrossel não aceita rodapé: a frase de descadastro vai no texto principal
    { type: 'BODY', text: /\bPARE\b/.test(corpo) ? corpo : `${corpo}\n\n${OPTOUT_WA}`, ...exemplo },
    { type: 'CAROUSEL', cards: t.cards.map((c) => ({ components: [video(c.midia), { type: 'BODY', text: c.texto.trim() }, respostas((c.botoes ?? '').split('\n').map((b) => b.trim()).filter(Boolean), 2)] })) },
  ];
  const out: unknown[] = [];
  if (t.video) out.push(video(t.video)); else if (t.foto) out.push({ type: 'HEADER', format: 'IMAGE', example: { header_handle: [amostras[t.foto]] } }); else if (t.cabecalho?.trim()) out.push({ type: 'HEADER', format: 'TEXT', text: t.cabecalho.trim().slice(0, 60) });
  out.push({ type: 'BODY', text: corpo, ...exemplo });
  if (t.rodape?.trim()) out.push({ type: 'FOOTER', text: t.rodape.trim().slice(0, 60) });
  if (t.link) out.push({ type: 'BUTTONS', buttons: [{ type: 'URL', text: t.link.texto.slice(0, 25), url: t.link.url }, ...respostas(t.botoes, 9).buttons] });
  else if (t.botoes.length) out.push(respostas(t.botoes, 10));
  return out;
}

/** Cria o template (texto, vídeo no cabeçalho ou carrossel) para a Meta aprovar. */
export async function criarTemplate(c: WaCfg, t: NovoTemplate, appUrl: string) {
  const amostras: Record<string, string> = {};
  for (const id of new Set(t.cards?.length ? t.cards.map((x) => x.midia) : t.video ? [t.video] : t.foto ? [t.foto] : [])) amostras[id] = await amostraMidia(c, id, !t.cards?.length && !t.video && t.foto ? 'foto' : 'video', appUrl);
  return graph<{ id: string; status: string; category: string }>(c, `${c.wabaId}/message_templates`, { name: t.nome, language: 'pt_BR', category: t.cards?.length ? 'MARKETING' : t.categoria, parameter_format: 'NAMED', components: componentesTemplate(t, amostras) });
}

/** O que o template carrega: carrossel, vídeo ou foto no cabeçalho, ou só texto. */
export const formatoTemplate = (t: Pick<Template, 'components'>): Formato =>
  t.components.some((c) => c.type === 'CAROUSEL') ? 'carrossel' : t.components.some((c) => c.type === 'HEADER' && c.format === 'VIDEO') ? 'midia' : t.components.some((c) => c.type === 'HEADER' && c.format === 'IMAGE') ? 'foto' : 'texto';

/** Lacunas que o template pede: variáveis, mídia do cabeçalho (ou de cada card) e sufixo de botão de link. */
export type Lacuna = { chave: string; onde: 'header' | 'body' | 'button'; nome: string; tipo: 'texto' | 'imagem' | 'video' | 'documento'; indice?: number; card?: number };
export function lacunas(t: Pick<Template, 'components'>): Lacuna[] {
  const vars = (s?: string) => [...new Set([...(s ?? '').matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]))];
  const ler = (cs: Componente[], card?: number): Lacuna[] => {
    const out: Lacuna[] = [], pre = card == null ? '' : `card${card}:`, k = card == null ? {} : { card }, noCard = card == null ? '' : ` do card ${card + 1}`;
    for (const c of cs) {
      if (c.type === 'HEADER') {
        if (c.format && c.format !== 'TEXT' && c.format !== 'LOCATION') out.push({ chave: `${pre}header:midia`, onde: 'header', nome: card == null ? 'mídia do cabeçalho' : `mídia${noCard}`, tipo: c.format === 'IMAGE' ? 'imagem' : c.format === 'VIDEO' ? 'video' : 'documento', ...k });
        else vars(c.text).forEach((n) => out.push({ chave: `${pre}header:${n}`, onde: 'header', nome: n, tipo: 'texto', ...k }));
      }
      if (c.type === 'BODY') vars(c.text).forEach((n) => out.push({ chave: `${pre}body:${n}`, onde: 'body', nome: n, tipo: 'texto', ...k }));
      if (c.type === 'BUTTONS') (c.buttons ?? []).forEach((b, i) => { if (b.type === 'URL' && /\{\{/.test(b.url ?? '')) out.push({ chave: `${pre}button:${i}`, onde: 'button', nome: `fim do link do botão “${b.text}”${noCard}`, tipo: 'texto', indice: i, ...k }); });
      if (c.type === 'CAROUSEL') (c.cards ?? []).forEach((cd, i) => out.push(...ler(cd.components, i)));
    }
    return out;
  };
  return ler(t.components);
}

/** Monta os componentes do envio a partir dos valores já preenchidos para o contato. Mídia: link público ou "id:123" (já enviada à Meta). */
export function componentesEnvio(t: Pick<Template, 'components' | 'parameter_format'>, valores: Record<string, string>) {
  const todas = lacunas(t), nomeado = t.parameter_format === 'NAMED';
  const txt = (l: Lacuna) => ({ type: 'text', ...(nomeado ? { parameter_name: l.nome } : {}), text: (valores[l.chave] ?? '').slice(0, 1024) || '-' });
  const midia = (l: Lacuna) => { const tipo = l.tipo === 'imagem' ? 'image' : l.tipo === 'video' ? 'video' : 'document', v = valores[l.chave] ?? ''; return { type: tipo, [tipo]: v.startsWith('id:') ? { id: v.slice(3) } : { link: v } }; };
  const montar = (ls: Lacuna[]) => {
    const out: unknown[] = [], h = ls.filter((l) => l.onde === 'header'), b = ls.filter((l) => l.onde === 'body');
    if (h.length) out.push({ type: 'header', parameters: h.map((l) => l.tipo === 'texto' ? txt(l) : midia(l)) });
    if (b.length) out.push({ type: 'body', parameters: b.map(txt) });
    ls.filter((l) => l.onde === 'button').forEach((l) => out.push({ type: 'button', sub_type: 'url', index: String(l.indice), parameters: [{ type: 'text', text: (valores[l.chave] ?? '').slice(0, 200) }] }));
    return out;
  };
  const out = montar(todas.filter((l) => l.card == null)), car = t.components.find((c) => c.type === 'CAROUSEL');
  if (car) out.push({ type: 'carousel', cards: (car.cards ?? []).map((cd, i) => ({ card_index: i, components: [
    ...montar(todas.filter((l) => l.card === i)),
    ...(cd.components.find((x) => x.type === 'BUTTONS')?.buttons ?? []).flatMap((b, j) => b.type === 'QUICK_REPLY' ? [{ type: 'button', sub_type: 'quick_reply', index: String(j), parameters: [{ type: 'payload', payload: b.text }] }] : []),
  ] })) });
  return out;
}

/** Texto do template com os valores no lugar (para a prévia e o histórico). */
export function textoTemplate(t: Pick<Template, 'components'>, valores: Record<string, string>) {
  const sub = (onde: string, s?: string) => (s ?? '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n) => valores[`${onde}:${n}`] ?? `{{${n}}}`);
  return t.components.flatMap((c) => c.type === 'BUTTONS' ? [] : c.type === 'CAROUSEL' ? (c.cards ?? []).map((cd, i) => sub(`card${i}:body`, cd.components.find((x) => x.type === 'BODY')?.text)) : [sub(c.type.toLowerCase(), c.text)]).filter(Boolean).join('\n\n');
}

export async function enviarTemplate(c: WaCfg, p: { to: string; nome: string; idioma: string; componentes: unknown[] }) {
  const r = await graph<{ messages: { id: string; message_status?: string }[] }>(c, `${c.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp', recipient_type: 'individual', to: p.to.replace(/^\+/, ''), type: 'template',
    template: { name: p.nome, language: { code: p.idioma }, ...(p.componentes.length ? { components: p.componentes } : {}) },
  });
  return { id: r.messages?.[0]?.id ?? '', status: r.messages?.[0]?.message_status ?? 'accepted' };
}
/**
 * Mensagem livre, sem template: a Meta só entrega a quem escreveu para o número nas últimas 24 horas.
 * Com link vira botão que abre o site; sem link, os botões de resposta do passo.
 */
export function mensagemLivre(p: Passo, ct: Contato, vendedor: string, appUrl: string): Record<string, unknown> {
  const texto = preencher(p.texto, ct, vendedor).trim().slice(0, 1024), rodape = 'Responda PARE para não receber.', link = linkDe(p), base = appUrl.replace(/\/$/, '');
  const tipo = p.formato === 'midia' ? 'video' as const : p.formato === 'foto' ? 'foto' as const : null, caminho = tipo && midiaDe(p.midia, tipo);
  const chave = tipo === 'video' ? 'video' : 'image', midia = caminho ? { link: `${base}${caminho}` } : null;
  const bs = (p.botoes ?? '').split('\n').map((b) => b.trim()).filter(Boolean).slice(0, 3);
  const cab = midia ? { header: { type: chave, [chave]: midia } } : {}, comum = { ...cab, body: { text: texto }, footer: { text: rodape } };
  if (link) return { type: 'interactive', interactive: { type: 'cta_url', ...comum, action: { name: 'cta_url', parameters: { display_text: link.texto, url: link.url } } } };
  if (bs.length) return { type: 'interactive', interactive: { type: 'button', ...comum, action: { buttons: bs.map((b, i) => ({ type: 'reply', reply: { id: `b${i + 1}`, title: b.slice(0, 20) } })) } } };
  const cheio = `${texto.slice(0, 1024 - rodape.length - 2)}\n\n${rodape}`;
  return midia ? { type: chave, [chave]: { ...midia, caption: cheio } } : { type: 'text', text: { body: cheio } };
}
export async function enviarLivre(c: WaCfg, to: string, msg: Record<string, unknown>) {
  const r = await graph<{ messages: { id: string; message_status?: string }[] }>(c, `${c.phoneNumberId}/messages`, { messaging_product: 'whatsapp', recipient_type: 'individual', to: to.replace(/^\+/, ''), ...msg });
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
