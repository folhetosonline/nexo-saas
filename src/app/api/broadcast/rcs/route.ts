import { appUrl } from '@/lib/app-url';
import { NextResponse } from 'next/server';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { sha256 } from '@/lib/crypto';
import { validar, type Contato, type Passo } from '@/lib/broadcast/canais';
import { RCS_REAL, errosEnvioReal, montarConteudo, valoresPara } from '@/lib/broadcast/envio';
import { CONECTOR, TwilioErro, carregarTwilio, sufixoRetorno, contentSid, e164, enviarMensagem, mascarar } from '@/lib/broadcast/twilio';

export const maxDuration = 60;
const PODE = ['admin', 'sdr'];

/** Contatos que podem receber RCS/SMS de verdade: celular válido, opt-in de SMS/RCS registrado e conta sem opt-out. */
async function elegiveis(org: string, ids?: string[]) {
  const rows = await db.select({ c: schema.contacts, a: schema.accounts, muni: schema.municipalities.name, uf: schema.municipalities.uf })
    .from(schema.contacts).innerJoin(schema.accounts, eq(schema.contacts.accountId, schema.accounts.id))
    .leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .where(and(eq(schema.contacts.orgId, org), eq(schema.contacts.smsOptIn, true), eq(schema.accounts.optOut, false), ...(ids ? [inArray(schema.contacts.id, ids)] : [])));
  return rows.flatMap(({ c, a, muni, uf }) => {
    const to = e164(c.phone);
    if (!to) return [];
    const contato: Contato = { id: c.id, nome: c.name, cargo: c.role, empresa: a.name, contaId: a.id, tipo: a.type, municipio: muni, uf, cultura: a.culture, areaHa: a.areaHa, etapa: null, email: c.email, telefone: to, whatsappOptIn: c.whatsappOptIn, optOut: false };
    return [{ to, contato, accountId: a.id }];
  });
}

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const cfg = await carregarTwilio(s.org).catch(() => null);
  const [lista, ultimos] = await Promise.all([
    elegiveis(s.org),
    db.select().from(schema.broadcastMessages).where(eq(schema.broadcastMessages.orgId, s.org)).orderBy(desc(schema.broadcastMessages.createdAt)).limit(20),
  ]);
  return NextResponse.json({
    configurado: !!cfg, appUrl: !!appUrl(), podeEnviar: PODE.includes(s.role),
    testes: cfg?.testNumbers.map(mascarar) ?? [],
    elegiveis: lista.map((x) => ({ id: x.contato.id, nome: x.contato.nome, empresa: x.contato.empresa, para: mascarar(x.to) })),
    ultimos: ultimos.map((m) => ({ id: m.id, para: mascarar(m.to), teste: m.teste, status: m.status, canal: m.canal, erro: m.error, quando: m.createdAt })),
  });
}

/** Envia o passo de RCS: modo "teste" vai para os números de teste cadastrados em Integrações; modo "contatos" só para contatos elegíveis. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (!PODE.includes(s.role)) return NextResponse.json({ error: 'Só administradores e SDRs fazem disparo real.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { passo?: Passo; modo?: 'teste' | 'contatos'; contatoIds?: string[]; confirmar?: boolean; vendedor?: string; numeroTeste?: string } | null;
  if (!b?.passo || (b.modo !== 'teste' && b.modo !== 'contatos')) return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });
  const passo: Passo = { id: String(b.passo.id ?? 'p'), dia: 0, canal: b.passo.canal, condicao: 'todos', titulo: String(b.passo.titulo ?? ''), texto: String(b.passo.texto ?? ''), botoes: String(b.passo.botoes ?? ''), formato: b.passo.formato, midia: b.passo.midia };
  const erros = [...errosEnvioReal(passo), ...validar(passo, []).erros];
  if (erros.length) return NextResponse.json({ error: erros.join(' ') }, { status: 400 });

  const cfg = await carregarTwilio(s.org);
  if (!cfg) return NextResponse.json({ error: 'Twilio não configurada. Preencha Account SID, Auth Token e Messaging Service em Integrações.' }, { status: 409 });
  const base = appUrl();
  if (!base) return NextResponse.json({ error: 'APP_URL não configurada no servidor.' }, { status: 500 });
  const vendedor = String(b.vendedor ?? s.name?.split(' ')[0] ?? 'consultor NEXO').slice(0, 60);

  let alvos: { to: string; contato: Contato; accountId: string | null }[];
  if (b.modo === 'teste') {
    // número digitado na hora pelo próprio usuário vale como o consentimento dele para o teste
    const digitado = b.numeroTeste ? e164(b.numeroTeste) : null;
    if (b.numeroTeste && !digitado) return NextResponse.json({ error: 'Número de teste inválido: precisa ser celular (DDD + 9 dígitos começando com 9), por exemplo (31) 99772-8111. Telefone fixo não recebe SMS/RCS.' }, { status: 400 });
    const nums = digitado ? [digitado] : cfg.testNumbers.slice(0, 5);
    if (!nums.length) return NextResponse.json({ error: 'Digite o número para o teste.' }, { status: 400 });
    alvos = nums.map((to) => ({ to, accountId: null, contato: { id: 'teste', nome: 'Teste NEXO', cargo: null, empresa: 'Fazenda Teste', contaId: '', tipo: 'produtor', municipio: 'Lucas do Rio Verde', uf: 'MT', cultura: 'Soja', areaHa: 1000, etapa: null, email: null, telefone: to, whatsappOptIn: false, optOut: false } }));
  } else {
    if (b.confirmar !== true) return NextResponse.json({ error: 'Confirme o disparo.' }, { status: 400 });
    const ids = [...new Set((b.contatoIds ?? []).map(String))].slice(0, RCS_REAL.lote);
    if (!ids.length) return NextResponse.json({ error: 'Nenhum contato escolhido.' }, { status: 400 });
    alvos = await elegiveis(s.org, ids);
    if (!alvos.length) return NextResponse.json({ error: 'Nenhum dos contatos tem celular válido com opt-in de SMS/RCS.' }, { status: 400 });
  }

  const { nomes, conteudo } = montarConteudo(passo, base), hash = sha256(JSON.stringify(conteudo));
  let sid: string;
  try { sid = await contentSid(s.org, cfg, hash, conteudo); }
  catch (e) { return NextResponse.json({ error: `A Twilio recusou o template: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }

  const callback = `${base}/api/broadcast/rcs/status?org=${s.org}${sufixoRetorno(cfg)}`;
  const resultado: { para: string; status: string; erro?: string }[] = [];
  for (const a of alvos) {
    const [m] = await db.insert(schema.broadcastMessages).values({ orgId: s.org, contactId: a.contato.id === 'teste' ? null : a.contato.id, userId: s.uid, to: a.to, teste: b.modo === 'teste', passo, status: 'enviando' }).returning();
    try {
      const r = await enviarMensagem(cfg, { to: a.to, contentSid: sid, variaveis: valoresPara(nomes, a.contato, vendedor), statusCallback: callback });
      await db.update(schema.broadcastMessages).set({ providerSid: r.sid, status: r.status, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      if (a.accountId) await db.insert(schema.activities).values({ orgId: s.org, accountId: a.accountId, userId: s.uid, kind: 'sistema', body: `Broadcast RCS enviado para ${a.contato.nome}: ${passo.titulo}` });
      resultado.push({ para: mascarar(a.to), status: r.status });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e), code = e instanceof TwilioErro ? e.code : null;
      await db.update(schema.broadcastMessages).set({ status: 'erro', error: msg.slice(0, 500), errorCode: code, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      resultado.push({ para: mascarar(a.to), status: 'erro', erro: msg.slice(0, 200) });
    }
  }
  await db.update(schema.connections).set({ lastRunAt: new Date() }).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, CONECTOR)));
  return NextResponse.json({ enviados: resultado.filter((r) => r.status !== 'erro').length, resultado });
}
