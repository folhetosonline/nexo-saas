import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { CATEGORIAS_CONTA, MODULOS, PRODUTOS } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { accountsWithScores } from '@/lib/services';
import { brl, Head, Score, STAGES } from '@/components/ui';
import { setStage } from '../actions';

export default async function Pipeline({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const s = await requireSession();
  const { p = 'todos' } = await searchParams, modulo = await moduloAtual(), agro = modulo === 'agro';
  const rows = (await accountsWithScores(s.org, { tipos: MODULOS[modulo].tipos, comOportunidade: true })).filter((r) => r.opp && (p === 'todos' || r.opp.product === p));
  const sum = (k: string) => rows.filter((r) => r.opp!.stage === k).reduce((a, r) => a + (r.opp!.value ?? 0), 0);
  const origin = rows.filter((r) => r.opp!.product === 'consorcio' && r.opp!.stage === 'proposta').reduce((a, r) => a + r.opp!.value * 0.03, 0);
  return (
    <>
      <Head title={`Pipeline · ${brl(sum('qualificada') + sum('proposta'))} entre qualificação e proposta`} sub={`${agro ? `Originação estimada das propostas de consórcio: ${brl(origin)} (3%, premissa da planilha NEXO). ` : ''}Cada mudança de etapa dispara o webhook opportunity.stage_changed.`}>
        {agro && [['todos', 'Todos'], ['consorcio', 'Consórcio'], ['agro-sense', 'Agro-Sense']].map(([k, l]) => <Link key={k} className={`btn sm ${p === k ? 'pri' : ''}`} href={`/pipeline?p=${k}`}>{l}</Link>)}
      </Head>
      <div className="kanban">
        {STAGES.map(([k, l], si) => {
          const it = rows.filter((r) => r.opp!.stage === k);
          return <section className="col" key={k}><h3>{l}<small>{it.length} · {brl(sum(k))}</small></h3>
            {it.map((r) => <div className="op" key={r.opp!.id}>
              <Link href={`/contatos/${r.account.id}`}>{r.account.name}</Link><br />
              <span className="muted">{agro ? PRODUTOS[r.opp!.product] ?? r.opp!.product : r.account.setor ?? CATEGORIAS_CONTA[r.account.type].nome} · {r.muni?.name ?? r.account.uf ?? '—'}</span>
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>{r.score != null ? <Score s={r.score} /> : <span />}<b>{brl(r.opp!.value)}</b></div>
              <form action={setStage} className="row" style={{ marginTop: 6 }}><input type="hidden" name="opp" value={r.opp!.id} /><input type="hidden" name="account" value={r.account.id} />
                {si > 0 && <button className="sm" name="stage" value={STAGES[si - 1][0]} aria-label="Voltar etapa">‹ {STAGES[si - 1][1]}</button>}
                {si < 4 && <button className="sm" name="stage" value={STAGES[si + 1][0]} aria-label="Avançar etapa">{STAGES[si + 1][1]} ›</button>}
              </form></div>)}
            {!it.length && <p className="muted">Vazio</p>}
          </section>;
        })}
      </div>
    </>
  );
}
