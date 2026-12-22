import { NextResponse } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { appUrl } from '@/lib/app-url';
import { MIDIAS, preencher, validar, type Passo } from '@/lib/broadcast/canais';
import { RCS_REAL, errosLivre, limparPasso } from '@/lib/broadcast/envio';
import { mascarar, e164 } from '@/lib/broadcast/twilio';
import { tarifaPorDisparo } from '@/lib/broadcast/rotas';
import { CONECTOR_WA, WaErro, carregarWa, componentesEnvio, enviarLivre, enviarTemplate, formatoTemplate, lacunas, listarTemplates, mensagemLivre, subirVideo, testarWa, textoTemplate, type Template } from '@/lib/broadcast/whatsapp';
import { alvosTeste, elegiveisCanal, type Alvo } from '@/lib/broadcast/rotas-estado';
import { VARS_INDIVIDUAIS, ehDigitado } from '@/lib/broadcast/teste';

export const maxDuration = 60;
const PODE = ['admin', 'sdr'];
const daRota = sql`${schema.broadcastMessages.passo}->>'rota' = ${CONECTOR_WA}`;

/** Estado do WhatsApp: templates aprovados (com as lacunas a preencher), contatos com opt-in e últimos envios. */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const cfg = await carregarWa(s.org).catch(() => null);
  let templates: (Template & { lacunas: ReturnType<typeof lacunas>; formato: ReturnType<typeof formatoTemplate> })[] = [], erroTemplates: string | null = null;
  if (cfg) try { templates = (await listarTemplates(cfg)).map((t) => ({ ...t, lacunas: lacunas(t), formato: formatoTemplate(t) })); } catch (e) { erroTemplates = e instanceof Error ? e.message : String(e); }
  const [numero, lista, ultimos] = await Promise.all([
    cfg ? testarWa(cfg).then((n) => n.display_phone_number, () => null) : null,
    elegiveisCanal(s.org, 'whatsapp'),
    db.select().from(schema.broadcastMessages).where(and(eq(schema.broadcastMessages.orgId, s.org), daRota)).orderBy(desc(schema.broadcastMessages.createdAt)).limit(20),
  ]);
  return NextResponse.json({
    configurado: !!cfg, numero, base: appUrl() ?? '', podeEnviar: PODE.includes(s.role), testes: cfg?.testNumbers.map(mascarar) ?? [], tarifa: cfg?.tarifa ?? null, templates, erroTemplates,
    elegiveis: lista.map((x) => ({ id: x.contato.id, nome: x.contato.nome, empresa: x.contato.empresa, para: mascarar(x.to) })),
    ultimos: ultimos.map((m) => ({ id: m.id, para: mascarar(m.to), teste: m.teste, status: m.status, canal: 'whatsapp', erro: m.error, quando: m.createdAt, template: (m.passo as { template?: string }).template ?? null })),
  });
}

/** Envia um template aprovado. Os valores de cada lacuna aceitam as variáveis do Broadcast ({{primeiro_nome}}, {{municipio}}...). */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (!PODE.includes(s.role)) return NextResponse.json({ error: 'Só administradores e SDRs fazem disparo real.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { template?: string; idioma?: string; valores?: Record<string, string>; modo?: 'teste' | 'contatos'; contatoIds?: string[]; confirmar?: boolean; vendedor?: string; numeroTeste?: string; destinatarios?: unknown; livre?: boolean; passo?: Passo } | null;
  if (b?.livre) return enviarLivres(s, b);
  if (!b?.template || (b.modo !== 'teste' && b.modo !== 'contatos')) return NextResponse.json({ error: 'Escolha o template.' }, { status: 400 });
  const cfg = await carregarWa(s.org);
  if (!cfg) return NextResponse.json({ error: 'A rota WhatsApp está desligada ou incompleta. Veja Integrações › WhatsApp.' }, { status: 409 });
  let t: Template | undefined;
  try { t = (await listarTemplates(cfg)).find((x) => x.name === b.template && (!b.idioma || x.language === b.idioma)); }
  catch (e) { return NextResponse.json({ error: `A Meta não respondeu a lista de templates: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
  if (!t) return NextResponse.json({ error: 'Template não encontrado nesta conta.' }, { status: 404 });
  if (t.status !== 'APPROVED') return NextResponse.json({ error: `O template “${t.name}” está ${t.status} na Meta. Só sai template aprovado.` }, { status: 400 });
  const ls = lacunas(t), valores = b.valores ?? {};
  const faltam = ls.filter((l) => !String(valores[l.chave] ?? '').trim());
  if (faltam.length) return NextResponse.json({ error: `Preencha: ${faltam.map((l) => l.nome).join(', ')}.` }, { status: 400 });
  const ruim = ls.find((l) => l.tipo !== 'texto' && !/^https:\/\/\S+$/.test(String(valores[l.chave]).trim()));
  if (ruim) return NextResponse.json({ error: `O link da ${ruim.nome} precisa começar com https:// e ser público.` }, { status: 400 });
  const vendedor = String(b.vendedor ?? s.name?.split(' ')[0] ?? 'consultor NEXO').slice(0, 60);

  let alvos: Alvo[];
  if (b.modo === 'teste') {
    const r = await alvosTeste(s.org, 'whatsapp', b, cfg.testNumbers);
    if (r.erro) return NextResponse.json({ error: r.erro }, { status: 400 });
    alvos = r.alvos;
  } else {
    if (b.confirmar !== true) return NextResponse.json({ error: 'Confirme o disparo.' }, { status: 400 });
    const ids = [...new Set((b.contatoIds ?? []).map(String))].slice(0, RCS_REAL.lote);
    if (!ids.length) return NextResponse.json({ error: 'Nenhum contato escolhido.' }, { status: 400 });
    alvos = await elegiveisCanal(s.org, 'whatsapp', ids);
    if (!alvos.length) return NextResponse.json({ error: 'Nenhum dos contatos tem celular com opt-in de WhatsApp.' }, { status: 400 });
  }

  if (b.modo === 'contatos' && alvos.length > 1 && ls.some((l) => VARS_INDIVIDUAIS.includes(l.nome))) return NextResponse.json({ error: 'Este template tem dados de uma pessoa só (reunião ou simulação). Filtre o público e envie para um contato por vez.' }, { status: 400 });

  // no carrossel a Meta pede a mídia já enviada: sobe uma vez cada vídeo do NEXO e usa o id. Links de fora seguem como link.
  const base = appUrl(), enviada: Record<string, string> = {};
  if (base && ls.some((l) => l.card != null)) try {
    for (const l of ls.filter((x) => x.card != null && x.tipo === 'video')) {
      const v = String(valores[l.chave]).trim(), id = Object.keys(MIDIAS).find((k) => `${base}${MIDIAS[k].video}` === v);
      if (id && !enviada[v]) enviada[v] = `id:${await subirVideo(cfg, id, base)}`;
    }
  } catch (e) { return NextResponse.json({ error: `A Meta não recebeu os vídeos do carrossel: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }

  const tarifa = tarifaPorDisparo('whatsapp-cloud', { categoria: t.category, override: cfg.tarifa });
  const resultado: { para: string; status: string; erro?: string }[] = [];
  for (const a of alvos) {
    const vals = Object.fromEntries(ls.map((l) => [l.chave, l.tipo === 'texto' ? preencher(String(valores[l.chave]), a.contato, vendedor) : enviada[String(valores[l.chave]).trim()] ?? String(valores[l.chave]).trim()]));
    const [m] = await db.insert(schema.broadcastMessages).values({ orgId: s.org, contactId: ehDigitado(a.contato.id) ? null : a.contato.id, userId: s.uid, to: a.to, teste: b.modo === 'teste', canal: 'whatsapp', passo: { rota: CONECTOR_WA, template: t.name, idioma: t.language, categoria: t.category, tarifa, texto: textoTemplate(t, vals) }, status: 'enviando' }).returning();
    try {
      const r = await enviarTemplate(cfg, { to: a.to, nome: t.name, idioma: t.language, componentes: componentesEnvio(t, vals) });
      await db.update(schema.broadcastMessages).set({ providerSid: r.id || null, status: r.status, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      if (a.accountId) await db.insert(schema.activities).values({ orgId: s.org, accountId: a.accountId, userId: s.uid, kind: 'sistema', body: `Broadcast WhatsApp (template ${t.name}) enviado para ${a.contato.nome}` });
      resultado.push({ para: mascarar(a.to), status: r.status });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await db.update(schema.broadcastMessages).set({ status: 'erro', error: msg.slice(0, 500), errorCode: e instanceof WaErro && e.code ? String(e.code) : null, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      resultado.push({ para: mascarar(a.to), status: 'erro', erro: msg.slice(0, 400) });
    }
  }
  await db.update(schema.connections).set({ lastRunAt: new Date() }).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, CONECTOR_WA)));
  const ok = resultado.filter((r) => r.status !== 'erro').length;
  return NextResponse.json({ enviados: ok, custo: tarifa == null ? null : +(tarifa * ok).toFixed(2), resultado });
}

/** Teste com mensagem livre (sem template): só para números digitados ou de teste, porque a Meta só entrega a quem escreveu nas últimas 24 h. */
async function enviarLivres(s: NonNullable<Awaited<ReturnType<typeof getSession>>>, b: { passo?: Passo; vendedor?: string; numeroTeste?: string; destinatarios?: unknown }) {
  if (!b.passo) return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });
  if (b.passo.desligado) return NextResponse.json({ error: 'Este passo está desativado na régua. Ative de novo para enviar.' }, { status: 400 });
  const passo = limparPasso(b.passo), erros = [...new Set([...errosLivre(passo), ...(passo.canal === 'whatsapp' ? validar(passo, []).erros : [])])], base = appUrl();
  if (erros.length) return NextResponse.json({ error: erros.join(' ') }, { status: 400 });
  if (!base) return NextResponse.json({ error: 'APP_URL não configurada no servidor.' }, { status: 500 });
  const cfg = await carregarWa(s.org);
  if (!cfg) return NextResponse.json({ error: 'A rota WhatsApp está desligada ou incompleta. Veja Integrações › WhatsApp.' }, { status: 409 });
  const { alvos, erro } = await alvosTeste(s.org, 'whatsapp', b, cfg.testNumbers);
  if (erro) return NextResponse.json({ error: erro }, { status: 400 });
  const vendedor = String(b.vendedor ?? s.name?.split(' ')[0] ?? 'consultor NEXO').slice(0, 60), resultado: { para: string; status: string; erro?: string }[] = [];
  for (const a of alvos) {
    const [m] = await db.insert(schema.broadcastMessages).values({ orgId: s.org, contactId: null, userId: s.uid, to: a.to, teste: true, canal: 'whatsapp', passo: { ...passo, rota: CONECTOR_WA, template: 'mensagem livre' }, status: 'enviando' }).returning();
    try {
      const r = await enviarLivre(cfg, a.to, mensagemLivre(passo, a.contato, vendedor, base));
      await db.update(schema.broadcastMessages).set({ providerSid: r.id || null, status: r.status, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      resultado.push({ para: mascarar(a.to), status: r.status });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await db.update(schema.broadcastMessages).set({ status: 'erro', error: msg.slice(0, 500), errorCode: e instanceof WaErro && e.code ? String(e.code) : null, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      resultado.push({ para: mascarar(a.to), status: 'erro', erro: msg.slice(0, 400) });
    }
  }
  return NextResponse.json({ enviados: resultado.filter((r) => r.status !== 'erro').length, resultado });
}
