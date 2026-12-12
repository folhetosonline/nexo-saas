import { eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import Link from 'next/link';
import { Head } from '@/components/ui';
import type { Contato } from '@/lib/broadcast/canais';
import { BroadcastView } from './view';

export const metadata = { title: 'Broadcast · NEXO' };

export default async function Broadcast() {
  const s = await requireSession();
  const contas = await db.select({ a: schema.accounts, muni: schema.municipalities.name, uf: schema.municipalities.uf })
    .from(schema.accounts).leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .where(eq(schema.accounts.orgId, s.org)).limit(2000);
  const ids = contas.map((c) => c.a.id);
  const [cts, ops] = await Promise.all([
    ids.length ? db.select().from(schema.contacts).where(inArray(schema.contacts.accountId, ids)) : [],
    ids.length ? db.select({ accountId: schema.opportunities.accountId, stage: schema.opportunities.stage }).from(schema.opportunities).where(inArray(schema.opportunities.accountId, ids)) : [],
  ]);
  const etapa = new Map(ops.map((o) => [o.accountId, o.stage as string]));
  const publico: Contato[] = [];
  for (const { a, muni, uf } of contas) {
    const base = { empresa: a.name, contaId: a.id, tipo: a.type, municipio: muni, uf, cultura: a.culture, areaHa: a.areaHa, etapa: etapa.get(a.id) ?? null, optOut: a.optOut };
    const meus = cts.filter((c) => c.accountId === a.id);
    if (!meus.length) publico.push({ ...base, id: `conta-${a.id}`, nome: a.name, cargo: null, email: null, telefone: null, whatsappOptIn: false });
    for (const c of meus) publico.push({ ...base, id: c.id, nome: c.name, cargo: c.role, email: c.email, telefone: c.phone, whatsappOptIn: c.whatsappOptIn, smsOptIn: c.smsOptIn });
  }
  return (
    <>
      <Head title="Broadcast" sub="Réguas em RCS, WhatsApp com agente, e-mail e LinkedIn (post, comentário, Messenger, InMail e convite de até 300 caracteres). RCS já envia de verdade (com SMS de reserva) para quem tem opt-in; os outros canais seguem em simulação." />
      <p className="note" style={{ marginTop: -6 }}><Link href="/broadcast/vendas" className="pill" style={{ color: 'var(--gold)' }}>Máquina de vendas: ranking de consórcio, criativos, link e envio real →</Link></p>
      <BroadcastView publico={publico} vendedor={s.name?.split(' ')[0] || 'consultor NEXO'} podeEnviar={s.role === 'admin' || s.role === 'sdr'} />
    </>
  );
}
