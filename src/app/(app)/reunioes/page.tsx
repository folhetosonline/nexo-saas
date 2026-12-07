import Link from 'next/link';
import { and, asc, eq, notInArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { CADENCES } from '@/lib/cadences';
import { dt, Head, stageLabel } from '@/components/ui';

export default async function Reunioes() {
  const s = await requireSession();
  const ag = await db.select({ o: schema.opportunities, a: schema.accounts }).from(schema.opportunities)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.opportunities.accountId))
    .where(and(eq(schema.opportunities.orgId, s.org), notInArray(schema.opportunities.stage, ['ganha', 'perdida'])))
    .orderBy(asc(schema.opportunities.nextStepAt)).limit(100);
  return (
    <>
      <Head title="Cadências e reuniões" sub="Duas sequências: produtor (via cooperativas e revendas) e instituição financeira (via estudo regional). Toda mensagem leva opção de descadastro; WhatsApp só com opt-in." />
      <div className="grid g2e" style={{ marginBottom: 14 }}>
        {(['produtor', 'instituicao'] as const).map((t) => <div className="card" key={t}><h2>{t === 'produtor' ? 'Produtor · Módulo 1' : 'Instituição · Módulo 2'}</h2>
          {CADENCES[t].map((c, i) => <p key={i} style={{ margin: '8px 0' }}><b style={{ color: 'var(--gold)' }}>D{c.d}</b> <b>{c.label}.</b> <span className="muted">{c.text}</span></p>)}</div>)}
      </div>
      <div className="card scroll"><h2>Agenda</h2>
        <table><thead><tr><th>Data</th><th>Conta</th><th>Próximo toque da cadência</th><th>Etapa</th></tr></thead><tbody>
          {ag.map(({ o, a }) => { const c = CADENCES[a.type].find((_, i) => !o.cadenceDone.includes(i)); return <tr key={o.id}>
            <td className={o.nextStepAt && o.nextStepAt < new Date() ? 'rD' : ''}>{dt(o.nextStepAt)}</td><td><Link href={`/contatos/${a.id}`}>{a.name}</Link></td>
            <td>{a.optOut ? <span className="rD">opt-out</span> : c ? `${c.label} (D${c.d})` : 'Cadência concluída'}</td><td>{stageLabel(o.stage)}</td></tr>; })}
        </tbody></table>
      </div>
    </>
  );
}
