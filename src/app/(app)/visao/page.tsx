import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { MODULOS } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { overview } from '@/lib/services';
import { db, schema } from '@/db';
import { and, asc, eq, inArray, lte, notInArray } from 'drizzle-orm';
import { Bar, brl, dt, Head, num, STAGES } from '@/components/ui';
import { BaseProdutores } from './base-produtores';

export default async function Visao({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const s = await requireSession(), modulo = await moduloAtual(), agro = modulo === 'agro';
  const days = [7, 30, 90].includes(Number((await searchParams).d)) ? Number((await searchParams).d) : 30;
  const o = await overview(s.org, modulo, days);
  const f = Object.fromEntries(o.funnel.map((x) => [x.s, x]));
  const open = o.funnel.filter((x) => x.s !== 'ganha' && x.s !== 'perdida');
  const openN = open.reduce((a, x) => a + x.n, 0), openV = open.reduce((a, x) => a + x.v, 0);
  const sent = Object.fromEntries(o.sentiment.map((x) => [x.s, x.n]));
  const totalSent = o.sentiment.reduce((a, x) => a + x.n, 0);
  const due = await db.select({ o: schema.opportunities, a: schema.accounts }).from(schema.opportunities)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.opportunities.accountId))
    .where(and(eq(schema.opportunities.orgId, s.org), inArray(schema.accounts.type, [...MODULOS[modulo].tipos]), notInArray(schema.opportunities.stage, ['ganha', 'perdida']), lte(schema.opportunities.nextStepAt, new Date(Date.now() + 2 * 864e5))))
    .orderBy(asc(schema.opportunities.nextStepAt)).limit(8);
  // série diária completa (dias sem post = 0)
  const map = new Map(o.daily.map((x) => [x.d, x.c || x.n]));
  const series = [...Array(days)].map((_, i) => { const d = new Date(Date.now() - (days - 1 - i) * 864e5); const k = d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); return [k, map.get(k) ?? 0] as const; });
  const mx = Math.max(1, ...series.map((x) => x[1]));
  const contatos = o.porTipo.reduce((a, x) => a + x.c, 0), contas = o.porTipo.reduce((a, x) => a + x.n, 0);
  const connected = o.connections.filter((c) => c.enabled && !c.lastError).length;
  const maxF = Math.max(1, ...STAGES.map(([k]) => f[k]?.n ?? 0));

  return (
    <>
      <Head title={`Visão geral · últimos ${days} dias`} sub={`${openN} oportunidades abertas somando ${brl(openV)}. ${agro ? 'Sinais de mercado viram contas, o score Agro-Sense prioriza e o consórcio vira proposta.' : 'Sinais de mercado viram contas e contas viram proposta.'}`}>
        {[7, 30, 90].map((d) => <Link key={d} className={`btn sm ${d === days ? 'pri' : ''}`} href={`/visao?d=${d}`}>{d}d</Link>)}
      </Head>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card kpi"><span>Contatos do módulo</span><b>{num(contatos)}</b><small>em {num(contas)} empresas · <Link href="/contatos">abrir a base</Link></small></div>
        <div className="card kpi"><span>Posts monitorados</span><b>{o.signals.n}</b><small>{o.signals.c} comentários no período</small></div>
        <div className="card kpi hi"><span>Oportunidades abertas</span><b>{openN}</b><small>{brl(f.proposta?.v ?? 0)} em proposta</small></div>
        <div className="card kpi"><span>Fontes conectadas</span><b>{connected}</b><small><Link href="/integracoes">Configurar coleta</Link></small></div>
      </div>
      {agro && <BaseProdutores />}
      <div className="grid g2" style={{ marginBottom: 14 }}>
        <div className="card">
          <h2>Radar de mercado: comentários por dia</h2>
          {o.signals.n ? <>
            <div className="chart" role="img" aria-label="Comentários por dia">{series.map(([d, v]) => <div key={d} title={`${d}: ${v}`} style={{ height: `${(v / mx) * 100}%` }} />)}</div>
            <div className="axis"><span>{dt(series[0][0] + 'T12:00')}</span><span>{dt(series[series.length - 1][0] + 'T12:00')}</span></div>
          </> : <p className="muted">O radar está pronto. Os posts aparecem depois da primeira coleta. <Link href="/listening">Configurar monitoramento</Link></p>}
        </div>
        <div className="card">
          <h2>Trajetória comercial</h2>
          {STAGES.map(([k, l]) => <Bar key={k} label={l} value={f[k]?.n ?? 0} max={maxF} text={`${f[k]?.n ?? 0} · ${brl(f[k]?.v ?? 0)}`} color="var(--blue)" />)}
          <h2 style={{ marginTop: 16 }}>Temperatura das conversas</h2>
          {[['positivo', 'Positivo'], ['negativo', 'Negativo'], ['neutro', 'Neutro'], ['revisar', 'A revisar']].map(([k, l]) => <Bar key={k} label={<span className={k}>{l}</span>} value={sent[k] ?? 0} max={totalSent || 1} text={sent[k] ?? 0} />)}
        </div>
      </div>
      <div className="grid g2e">
        <div className="card"><h2>Sinais em destaque</h2>
          {o.top.length ? o.top.map((p) => <div className="post" key={p.id}><span className="pill">{p.topic ?? p.connector}</span> <span className="muted">{p.connector} · {dt(p.publishedAt)} · {p.comments} comentários</span><p>{p.title ?? p.body.slice(0, 160)}</p>{p.url && <a href={p.url} target="_blank" rel="noreferrer">Abrir fonte</a>}</div>)
            : <p className="muted">Sem sinais no período.</p>}
        </div>
        <div className="card"><h2>Próximos movimentos</h2>
          {due.length ? <table><thead><tr><th>Conta</th><th>Passo</th><th className="n">Prazo</th></tr></thead><tbody>
            {due.map(({ o, a }) => <tr key={o.id}><td><Link href={`/contatos/${a.id}`}>{a.name}</Link></td><td>{o.nextStep}</td><td className={`n ${o.nextStepAt && o.nextStepAt < new Date() ? 'rD' : ''}`}>{dt(o.nextStepAt)}</td></tr>)}
          </tbody></table> : <p className="muted">Nenhum passo vencendo. <Link href="/contatos">Iniciar pesquisa</Link></p>}
        </div>
      </div>
    </>
  );
}
