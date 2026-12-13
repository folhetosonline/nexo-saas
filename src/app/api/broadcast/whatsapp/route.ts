import { NextResponse } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { preencher, type Contato } from '@/lib/broadcast/canais';
import { RCS_REAL } from '@/lib/broadcast/envio';
import { mascarar, e164 } from '@/lib/broadcast/twilio';
import { tarifaPorDisparo } from '@/lib/broadcast/rotas';
import { CONECTOR_WA, WaErro, carregarWa, componentesEnvio, enviarTemplate, lacunas, listarTemplates, textoTemplate, type Template } from '@/lib/broadcast/whatsapp';
import { contatoTeste, elegiveisCanal } from '@/lib/broadcast/rotas-estado';

export const maxDuration = 60;
const PODE = ['admin', 'sdr'];
const daRota = sql`${schema.broadcastMessages.passo}->>'rota' = ${CONECTOR_WA}`;

/** Estado do WhatsApp: templates aprovados (com as lacunas a preencher), contatos com opt-in e últimos envios. */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const cfg = await carregarWa(s.org).catch(() => null);
  let templates: (Template & { lacunas: ReturnType<typeof lacunas> })[] = [], erroTemplates: string | null = null;
  if (cfg) try { templates = (await listarTemplates(cfg)).map((t) => ({ ...t, lacunas: lacunas(t) })); } catch (e) { erroTemplates = e instanceof Error ? e.message : String(e); }
  const [lista, ultimos] = await Promise.all([
    elegiveisCanal(s.org, 'whatsapp'),
    db.select().from(schema.broadcastMessages).where(and(eq(schema.broadcastMessages.orgId, s.org), daRota)).orderBy(desc(schema.broadcastMessages.createdAt)).limit(20),
  ]);
  return NextResponse.json({
    configurado: !!cfg, podeEnviar: PODE.includes(s.role), testes: cfg?.testNumbers.map(mascarar) ?? [], tarifa: cfg?.tarifa ?? null, templates, erroTemplates,
    elegiveis: lista.map((x) => ({ id: x.contato.id, nome: x.contato.nome, empresa: x.contato.empresa, para: mascarar(x.to) })),
    ultimos: ultimos.map((m) => ({ id: m.id, para: mascarar(m.to), teste: m.teste, status: m.status, canal: 'whatsapp', erro: m.error, quando: m.createdAt, template: (m.passo as { template?: string }).template ?? null })),
  });
}

/** Envia um template aprovado. Os valores de cada lacuna aceitam as variáveis do Broadcast ({{primeiro_nome}}, {{municipio}}...). */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (!PODE.includes(s.role)) return NextResponse.json({ error: 'Só administradores e SDRs fazem disparo real.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { template?: string; idioma?: string; valores?: Record<string, string>; modo?: 'teste' | 'contatos'; contatoIds?: string[]; confirmar?: boolean; vendedor?: string; numeroTeste?: string } | null;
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
  const vendedor = String(b.vendedor ?? s.name?.split(' ')[0] ?? 'consultor NEXO').slice(0, 60);

  let alvos: { to: string; contato: Contato; accountId: string | null }[];
  if (b.modo === 'teste') {
    const digitado = b.numeroTeste ? e164(b.numeroTeste) : null;
    if (b.numeroTeste && !digitado) return NextResponse.json({ error: 'Número de teste inválido. Use DDD e número, por exemplo (65) 99999-0000.' }, { status: 400 });
    const nums = digitado ? [digitado] : cfg.testNumbers.slice(0, 5);
    if (!nums.length) return NextResponse.json({ error: 'Digite o número para o teste.' }, { status: 400 });
    alvos = nums.map((to) => ({ to, accountId: null, contato: contatoTeste(to) }));
  } else {
    if (b.confirmar !== true) return NextResponse.json({ error: 'Confirme o disparo.' }, { status: 400 });
    const ids = [...new Set((b.contatoIds ?? []).map(String))].slice(0, RCS_REAL.lote);
    if (!ids.length) return NextResponse.json({ error: 'Nenhum contato escolhido.' }, { status: 400 });
    alvos = await elegiveisCanal(s.org, 'whatsapp', ids);
    if (!alvos.length) return NextResponse.json({ error: 'Nenhum dos contatos tem celular com opt-in de WhatsApp.' }, { status: 400 });
  }

  const tarifa = tarifaPorDisparo('whatsapp-cloud', { categoria: t.category, override: cfg.tarifa });
  const resultado: { para: string; status: string; erro?: string }[] = [];
  for (const a of alvos) {
    const vals = Object.fromEntries(ls.map((l) => [l.chave, l.tipo === 'texto' ? preencher(String(valores[l.chave]), a.contato, vendedor) : String(valores[l.chave]).trim()]));
    const [m] = await db.insert(schema.broadcastMessages).values({ orgId: s.org, contactId: a.contato.id === 'teste' ? null : a.contato.id, userId: s.uid, to: a.to, teste: b.modo === 'teste', canal: 'whatsapp', passo: { rota: CONECTOR_WA, template: t.name, idioma: t.language, categoria: t.category, tarifa, texto: textoTemplate(t, vals) }, status: 'enviando' }).returning();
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
