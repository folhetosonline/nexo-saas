import Link from 'next/link';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { DEFAULT_WEIGHTS, producerScore, regionalScore } from '@/lib/engines/score';
import { DEMO_MUNIS } from '@/lib/demo-data';
import { MODULOS } from '@/lib/modulos';
import { CATEGORIAS, creditoProdutor, type CategoriaId } from '@/lib/engines/credito';
import { carteiraProducers, type Contrato } from '@/lib/demo-carteira';
import { Bar, brl, Head, Score } from '@/components/ui';

export const metadata = { title: 'Produtos e faturamento · NEXO' };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
type Agg = { n: number; v: number; r: number };
const add = (m: Map<string, Agg>, k: string, c: Contrato) => { const a = m.get(k) ?? { n: 0, v: 0, r: 0 }; a.n++; a.v += c.valor; a.r += c.receitaAdm; m.set(k, a); };

export default async function Faturamento() {
  const s = await requireSession();
  const rows = await db.select({ a: schema.accounts, m: schema.municipalities, o: schema.opportunities, u: schema.users })
    .from(schema.accounts)
    .leftJoin(schema.municipalities, eq(schema.municipalities.ibge, schema.accounts.ibge))
    .leftJoin(schema.opportunities, eq(schema.opportunities.accountId, schema.accounts.id))
    .leftJoin(schema.users, eq(schema.users.id, schema.opportunities.ownerId))
    .where(and(eq(schema.accounts.orgId, s.org), inArray(schema.accounts.type, [...MODULOS.agro.tipos])));

  const contratos = rows.flatMap(({ a, m }) => (((a.enrichment as { historico?: Contrato[] } | null)?.historico) ?? []).map((c) => ({ ...c, conta: a, uf: m?.uf ?? '—', muni: m?.name ?? '—' })));
  const total = contratos.reduce((x, c) => x + c.valor, 0), receita = contratos.reduce((x, c) => x + c.receitaAdm, 0);
  const porCat = new Map<string, Agg>(), porUf = new Map<string, Agg>(), porVend = new Map<string, Agg>(), porMes = new Map<string, Agg>(), porProd = new Map<string, Agg>();
  for (const c of contratos) { add(porCat, c.produto === 'agro-sense' ? 'agro-sense' : c.categoria, c); add(porUf, c.uf, c); add(porVend, c.vendedor, c); add(porMes, c.data.slice(0, 7), c); add(porProd, c.produto, c); }
  const meses = [...Array(23)].map((_, i) => { const d = new Date(Date.UTC(2025, i, 1)); return d.toISOString().slice(0, 7); });
  const mxMes = Math.max(1, ...meses.map((k) => porMes.get(k)?.v ?? 0));
  const sorted = (m: Map<string, Agg>) => [...m.entries()].sort((a, b) => b[1].v - a[1].v);
  const mx = (m: Map<string, Agg>) => Math.max(1, ...[...m.values()].map((x) => x.v));

  // pipeline aberto por vendedor
  const pipe = new Map<string, { n: number; v: number; g: number }>();
  for (const { o, u } of rows) if (o && u) { const p = pipe.get(u.name) ?? { n: 0, v: 0, g: 0 }; if (o.stage === 'ganha') p.g++; else if (o.stage !== 'perdida') { p.n++; p.v += o.value; } pipe.set(u.name, p); }

  // cenários de crédito: mesmos motores, índices e pesos do mapa (demoStory) (Agro-Sense + clima + solo → teto em ondas)
  const nomes = new Set(rows.map((r) => r.a.name));
  const demo = carteiraProducers().filter((p) => nomes.has(p.name));
  const credito = demo.map((p) => {
    const i = DEMO_MUNIS.find((m) => m[0] === p.ibge)![5];
    const reg = regionalScore(i, DEFAULT_WEIGHTS);
    const agrosense = producerScore(reg, p.own, p.carStatus);
    const cr = creditoProdutor({ agrosense, clima: i.clima, solo: p.solo, areaHa: p.areaHa, carStatus: p.carStatus, necessidades: p.necessidades });
    const row = rows.find((r) => r.a.name === p.name)!;
    return { p, id: row.a.id, muni: row.m, agrosense, cr };
  }).sort((a, b) => b.cr.teto - a.cr.teto);

  if (!contratos.length && !credito.length) return <>
    <Head title="Produtos e faturamento" sub="Volume de cartas, receita e cenários de crédito por categoria, região e vendedor." />
    <p className="muted">Ainda não há contratos fechados nesta organização. <Link href="/contatos">Cadastre contas</Link> e avance oportunidades até Ganha.</p>
  </>;

  return (
    <>
      <Head title={`Produtos e faturamento · ${brl(total)} em cartas`} sub={`${contratos.length} contratos de jan/2025 a nov/2026. Receita = taxa de administração de 16% no consórcio e licença anual no Agro-Sense. Dados de exemplo da carteira de demonstração.`} />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card kpi hi"><span>Volume contratado</span><b>{brl(total)}</b><small>{porProd.get('consorcio')?.n ?? 0} cartas de consórcio</small></div>
        <div className="card kpi"><span>Receita</span><b>{brl(receita)}</b><small>taxa de administração + licenças</small></div>
        <div className="card kpi"><span>Ticket médio</span><b>{brl(contratos.length ? total / contratos.length : 0)}</b><small>por contrato</small></div>
        <div className="card kpi"><span>Agro-Sense</span><b>{brl(porProd.get('agro-sense')?.v ?? 0)}</b><small>{porProd.get('agro-sense')?.n ?? 0} licenças para instituições</small></div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h2>Faturamento por mês</h2>
        <div className="chart" role="img" aria-label="Volume contratado por mês">{meses.map((k) => <div key={k} title={`${MES[+k.slice(5) - 1]}/${k.slice(2, 4)}: ${brl(porMes.get(k)?.v ?? 0)}`} style={{ height: `${((porMes.get(k)?.v ?? 0) / mxMes) * 100}%` }} />)}</div>
        <div className="axis"><span>jan/25</span><span>jan/26</span><span>nov/26</span></div>
      </div>

      <div className="grid g2e" style={{ marginBottom: 14 }}>
        <div className="card"><h2>Produtos: categorias de carta</h2>
          {(Object.keys(CATEGORIAS) as CategoriaId[]).map((k) => { const a = porCat.get(k); return <Bar key={k} label={<>{CATEGORIAS[k].nome}<br /><span className="note">{CATEGORIAS[k].tipo}</span></>} value={a?.v ?? 0} max={mx(porCat)} text={a ? `${a.n} · ${brl(a.v)}` : '—'} />; })}
          {porCat.get('agro-sense') && <Bar label={<>Agro-Sense (licença)<br /><span className="note">Score de risco para instituições</span></>} value={porCat.get('agro-sense')!.v} max={mx(porCat)} text={`${porCat.get('agro-sense')!.n} · ${brl(porCat.get('agro-sense')!.v)}`} color="var(--blue)" />}
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card"><h2>Por região</h2>
            {sorted(porUf).map(([uf, a]) => <Bar key={uf} label={uf} value={a.v} max={mx(porUf)} text={`${a.n} · ${brl(a.v)}`} color="var(--green)" />)}</div>
          <div className="card"><h2>Por vendedor</h2>
            <table><thead><tr><th>Vendedor</th><th className="n">Contratos</th><th className="n">Volume</th><th className="n">Receita</th><th className="n">Pipeline aberto</th></tr></thead><tbody>
              {sorted(porVend).map(([v, a]) => <tr key={v}><td>{v}</td><td className="n">{a.n}</td><td className="n">{brl(a.v)}</td><td className="n">{brl(a.r)}</td><td className="n">{brl(pipe.get(v)?.v ?? 0)}<br /><span className="note">{pipe.get(v)?.n ?? 0} oportunidades</span></td></tr>)}
            </tbody></table></div>
        </div>
      </div>

      {credito.length > 0 && <div className="card" style={{ marginBottom: 14 }}>
        <h2>Cenários de crédito por cliente</h2>
        <p className="note">Score = 60% Agro-Sense + 20% clima + 20% solo. Teto = cartas de R$ 1 Mi que a margem da área paga com o comprometimento do rating; as mesmas contas do Mapa de talhões.</p>
        <div className="scroll"><table><thead><tr><th>Cliente</th><th>Município</th><th className="n">Área</th><th className="n">Score</th><th className="n">Teto</th><th className="n">Libera agora</th><th>Ondas (categoria da carta)</th></tr></thead><tbody>
          {credito.map(({ p, id, muni, cr }) => <tr key={id}>
            <td><Link href={`/contatos/${id}`}>{p.name.replace(' (exemplo)', '')}</Link></td><td>{muni ? `${muni.name}/${muni.uf}` : '—'}</td><td className="n">{p.areaHa.toLocaleString('pt-BR')} ha</td>
            <td className="n"><Score s={cr.score} /></td><td className="n">{brl(cr.teto)}</td><td className="n">{brl(cr.liberadoAgora)}</td>
            <td>{cr.ondas.length ? cr.ondas.map((o) => <span key={o.n} className="pill" style={{ marginRight: 4 }} title={o.gatilho}>{o.n}ª {CATEGORIAS[o.categoria]?.nome ?? o.categoria} · {o.status}</span>) : <span className="muted">{cr.motivo}</span>}</td></tr>)}
        </tbody></table></div>
      </div>}

      <div className="card"><h2>Últimos contratos</h2>
        <div className="scroll"><table><thead><tr><th>Data</th><th>Cliente</th><th>Região</th><th>Produto</th><th>Vendedor</th><th>Status</th><th className="n">Valor</th></tr></thead><tbody>
          {[...contratos].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 25).map((c, i) => <tr key={i}>
            <td>{c.data.split('-').reverse().join('/')}</td><td><Link href={`/contatos/${c.conta.id}`}>{c.conta.name.replace(' (exemplo)', '')}</Link></td><td>{c.muni}/{c.uf}</td>
            <td>{c.produto === 'agro-sense' ? 'Agro-Sense' : CATEGORIAS[c.categoria]?.nome}</td><td>{c.vendedor.replace(' (exemplo)', '')}</td><td>{c.status}</td><td className="n">{brl(c.valor)}</td></tr>)}
        </tbody></table></div>
      </div>
    </>
  );
}
