import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { MODULOS, linhaB2C } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { Head } from '@/components/ui';
import type { Contato } from '@/lib/broadcast/canais';
import Link from 'next/link';
import { appUrl } from '@/lib/app-url';
import { idsDoSegmento, segmentosDe } from '@/lib/consumo/pessoas';
import { vencido } from '@/lib/encarte/regras';
import { BroadcastView } from './view';

const NENHUM = '00000000-0000-0000-0000-000000000000';

export const metadata = { title: 'Broadcast · NEXO' };

export default async function Broadcast({ searchParams }: { searchParams: Promise<{ seg?: string; encarte?: string }> }) {
  const s = await requireSession();
  const modulo = await moduloAtual();
  const { seg, encarte } = await searchParams, b2c = linhaB2C(modulo);
  const [publicos, escolhido, noAr] = b2c ? await Promise.all([segmentosDe(s.org), typeof seg === 'string' ? idsDoSegmento(s.org, seg, 5000) : null, db.select().from(schema.encartes).where(and(eq(schema.encartes.orgId, s.org), eq(schema.encartes.publicado, true))).orderBy(desc(schema.encartes.updatedAt)).limit(20)]) : [[], null, []];
  const enc = noAr.find((e) => e.id === encarte) ?? noAr.find((e) => !e.isSample && !vencido(e.conteudo)), link = enc && appUrl()?.startsWith('https://') ? `${appUrl()}/e/${enc.slug}` : null;
  const contas = await db.select({ a: schema.accounts, muni: schema.municipalities.name, uf: schema.municipalities.uf })
    .from(schema.accounts).leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .where(and(eq(schema.accounts.orgId, s.org), inArray(schema.accounts.type, [...MODULOS[modulo].tipos])))
    .orderBy(asc(schema.accounts.createdAt)).limit(2000);
  const ids = contas.map((c) => c.a.id);
  const [cts, ops] = await Promise.all([
    ids.length ? db.select().from(schema.contacts).where(and(inArray(schema.contacts.accountId, ids), escolhido ? inArray(schema.contacts.id, escolhido.ids.length ? escolhido.ids : [NENHUM]) : undefined)).limit(5000) : [],
    ids.length ? db.select({ accountId: schema.opportunities.accountId, stage: schema.opportunities.stage }).from(schema.opportunities).where(inArray(schema.opportunities.accountId, ids)) : [],
  ]);
  const etapa = new Map(ops.map((o) => [o.accountId, o.stage as string]));
  const perfis = new Map(b2c ? (await db.select({ id: schema.contactProfiles.contactId, saiu: schema.contactProfiles.saiuEm, email: schema.contactProfiles.emailOptIn }).from(schema.contactProfiles).where(eq(schema.contactProfiles.orgId, s.org))).map((x) => [x.id, x]) : []);
  const publico: Contato[] = [];
  for (const { a, muni, uf } of contas) {
    const base = { empresa: a.name, contaId: a.id, tipo: a.type, municipio: muni, uf, cultura: a.culture, areaHa: a.areaHa, etapa: etapa.get(a.id) ?? null, optOut: a.optOut };
    const meus = cts.filter((c) => c.accountId === a.id);
    if (!meus.length && a.type !== 'consumidor') publico.push({ ...base, id: `conta-${a.id}`, nome: a.name, cargo: null, email: null, telefone: null, whatsappOptIn: false });
    for (const c of meus) publico.push({ ...base, municipio: c.cidade ?? muni, uf: c.uf ?? uf, optOut: a.optOut || !!perfis.get(c.id)?.saiu, id: c.id, nome: c.name, cargo: c.role, email: a.type === 'consumidor' && !perfis.get(c.id)?.email ? null : c.email, telefone: c.phone, whatsappOptIn: c.whatsappOptIn, smsOptIn: c.smsOptIn });
  }
  return (
    <>
      <Head title="Broadcast" sub="Réguas em RCS, WhatsApp com agente, e-mail e LinkedIn (post, comentário, Messenger, InMail e convite de até 300 caracteres). RCS (Twilio ou Vonage) e WhatsApp (Meta) enviam de verdade para quem tem opt-in, pelas rotas ligadas em Integrações; e-mail e LinkedIn seguem em simulação." />
      {b2c && <div className="card row" style={{ marginBottom: 14 }}><b>Público:</b>
        {[{ id: '', nome: 'Todos os consumidores' }, ...publicos].map((g) => <Link key={g.id} className={`btn sm ${(escolhido ? seg : '') === g.id ? 'pri' : ''}`} aria-current={(escolhido ? seg : '') === g.id ? 'page' : undefined} href={`/broadcast?${new URLSearchParams({ ...(g.id && { seg: g.id }), ...(enc && { encarte: enc.id }) })}`}>{g.nome}</Link>)}
        <Link href="/audiencias">Montar outro público</Link>{enc && <span className="muted">Os textos prontos levam ao encarte “{enc.conteudo.nome}”.</span>}</div>}
      <BroadcastView linkPronto={link} key={`${modulo}:${seg ?? ''}`} modulo={modulo} publico={publico} vendedor={s.name?.split(' ')[0] || 'consultor NEXO'} podeEnviar={s.role === 'admin' || s.role === 'sdr'} />
    </>
  );
}
