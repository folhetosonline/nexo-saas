import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { getWeights, indexMap } from '@/lib/services';
import { DIMENSIONS, regionalScore } from '@/lib/engines/score';
import { Bar, dth, Head, Score } from '@/components/ui';
import { refreshMuni, saveWeights } from '../actions';

export default async function AgroSense({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const s = await requireSession();
  const { m: mSel } = await searchParams;
  const w = await getWeights(s.org);
  const munis = await db.select().from(schema.municipalities);
  const idx = await indexMap();
  const ranked = munis.map((m) => ({ m, sc: regionalScore(idx.get(m.ibge) ?? {}, w), sample: idx.get(m.ibge)?._sample })).filter((x) => x.sc != null).sort((a, b) => b.sc! - a.sc!);
  const sel = ranked.find((x) => String(x.m.ibge) === mSel) ?? ranked[0];
  const rows = sel ? await db.select().from(schema.municipalIndex).where(eq(schema.municipalIndex.ibge, sel.m.ibge)) : [];
  const runs = await db.select().from(schema.syncRuns).orderBy(desc(schema.syncRuns.startedAt)).limit(6);
  const tw = Object.values(w).reduce((a, b) => a + b, 0) || 1;
  return (
    <>
      <Head title={sel ? `Agro-Sense · ${sel.m.name} lidera com ${Math.round(sel.sc!)}` : 'Agro-Sense Score'} sub="Seis dimensões públicas viram um índice de 0 a 100 por município (maior = menor risco). Instituições consomem o score pela API /api/v1/score/{ibge}." />
      <div className="grid gside">
        <form action={saveWeights} className="card" style={{ alignSelf: 'start' }}><h2>Pesos do modelo</h2>
          {DIMENSIONS.map((d) => <div className="f" key={d.id}><label htmlFor={d.id} style={{ display: 'flex', justifyContent: 'space-between' }}>{d.label}<b style={{ color: 'var(--ink)' }}>{Math.round((w[d.id] / tw) * 100)}%</b></label><input id={d.id} name={d.id} type="number" min={0} max={100} defaultValue={w[d.id]} /><span className="note">{d.source}</span></div>)}
          <button className="pri">Salvar pesos</button></form>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card"><h2>Ranking regional</h2>
            {ranked.length ? ranked.map((x) => <Link key={x.m.ibge} href={`/agro-sense?m=${x.m.ibge}`} style={{ color: 'inherit', textDecoration: 'none' }}><Bar label={<>{x.m.ibge === sel?.m.ibge ? <b>{x.m.name}/{x.m.uf}</b> : `${x.m.name}/${x.m.uf}`}{x.sample && <span className="note"> · exemplo</span>}</>} value={x.sc!} max={100} text={<Score s={x.sc} />} color={x.sc! >= 68 ? 'var(--green)' : x.sc! >= 55 ? 'var(--gold)' : 'var(--red)'} /></Link>)
              : <p className="muted">Nenhum município com índice. Cadastre contas e rode a atualização de dados públicos.</p>}</div>
          {sel && <div className="grid g2e">
            <div className="card"><h2>{sel.m.name} por dimensão</h2>
              {DIMENSIONS.map((d) => { const r = rows.find((x) => x.dimension === d.id); return <div key={d.id}><Bar label={d.label} value={r?.value ?? 0} max={100} text={r ? Math.round(r.value) : '—'} color={(r?.value ?? 100) < 55 ? 'var(--red)' : undefined} /><p className="note" style={{ margin: '-4px 0 6px' }}>{r ? `${r.source} · ref. ${r.refDate}${r.isSample ? ' · exemplo' : ''}` : 'sem dado (fonte não conectada)'}</p></div>; })}
              <form action={refreshMuni}><input type="hidden" name="ibge" value={sel.m.ibge} /><button className="sm">Atualizar agora pelas fontes públicas</button></form></div>
            <div className="card"><h2>Últimas atualizações</h2>
              <table><tbody>{runs.map((r) => <tr key={r.id}><td>{r.connector}<br /><span className="note">{r.message?.slice(0, 160)}</span></td><td className={`n ${r.status}`}>{r.status}<br /><span className="note">{dth(r.startedAt)}</span></td></tr>)}</tbody></table></div>
          </div>}
        </div>
      </div>
    </>
  );
}
