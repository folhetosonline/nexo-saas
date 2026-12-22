import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { MODULOS } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { MODELOS } from '@/lib/prospeccao/motor';
import { temIa } from '@/lib/prospeccao/ia';
import { agentes, conversas, fila, leads, LEADS_POR_PAGINA, resultados, type Lead } from '@/lib/prospeccao/servico';
import { dt, dth, Flash, Head, num } from '@/components/ui';
import { Pendente } from '../integracoes/pendente';
import { acaoLead, alternarAgente, buscarAgora } from './actions';
import { canalNome, EditorMensagem, Intencao_, Prioridade, Sinais, Status, STATUS } from './partes';

export const metadata = { title: 'Prospecção · NEXO' };
export const maxDuration = 120;
const ABAS = ['leads', 'fila', 'conversas', 'agentes'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

export default async function Prospeccao({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession(['admin', 'sdr', 'analista']), sp = await searchParams, modulo = await moduloAtual();
  const [ags, res, esperando, conv] = await Promise.all([agentes(s.org, modulo), resultados(s.org, modulo), fila(s.org, modulo), conversas(s.org, modulo)]);
  const aba = ABAS.find((a) => a === sp.aba) ?? (ags.length ? 'leads' : 'agentes');
  const f = { modulo, agente: UUID.test(sp.agente ?? '') ? sp.agente : undefined, status: sp.status && Object.hasOwn(STATUS, sp.status) ? sp.status as Lead['status'] : undefined, q: (sp.q ?? '').trim().slice(0, 100), pg: Math.max(1, Math.trunc(Number(sp.pg)) || 1), topo: sp.topo === '1' };
  const filtrado = !!(f.agente || f.status || f.q || f.topo);
  const lista = await leads(s.org, f), paginas = Math.max(1, Math.ceil(lista.total / LEADS_POR_PAGINA));
  const soma = (k: 'encontrados' | 'abordados' | 'responderam' | 'quentes') => res.reduce((a, r) => a + r[k], 0);
  const url = (x: Record<string, string | undefined>) => `/prospeccao?${new URLSearchParams(Object.entries({ aba: 'leads', agente: f.agente, status: f.status, q: f.q, topo: f.topo ? '1' : undefined, ...x }).filter((e): e is [string, string] => !!e[1]))}`;
  const abordados = soma('abordados'), pct = (n: number, d: number) => (d ? `${num((n / d) * 100)}% ` : '');
  return (
    <>
      <Head title="Prospecção" sub={`Agentes que procuram na sua base quem vale abordar em ${MODULOS[modulo].nome}, explicam o motivo e preparam cada mensagem. Nada sai sem você: o NEXO abre o canal com o texto pronto e quem envia é o vendedor.`}>
        <Link className="btn pri" href="/prospeccao/agente/novo">Novo agente</Link>
      </Head>
      <Flash />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card kpi"><span>Pessoas encontradas</span><b>{num(soma('encontrados'))}</b><small>{ags.filter((a) => a.status === 'ativo').length} de {ags.length} agentes ativos</small></div>
        <div className="card kpi"><span>Abordadas</span><b>{num(abordados)}</b><small>{abordados ? `${pct(abordados, soma('encontrados'))}das encontradas` : 'Nenhuma ainda'}</small></div>
        <div className="card kpi"><span>Responderam</span><b>{num(soma('responderam'))}</b><small>{abordados ? `${pct(soma('responderam'), abordados)}das abordadas` : 'Nenhuma ainda'}</small></div>
        <div className="card kpi hi"><span>Querem avançar</span><b>{num(soma('quentes'))}</b><small>Já estão no <Link href="/pipeline">pipeline</Link></small></div>
      </div>
      <nav className="abas" aria-label="Prospecção">
        {([['leads', 'Leads', filtrado ? null : lista.total], ['fila', 'Para aprovar e enviar', esperando.length], ['conversas', 'Respostas', conv.length], ['agentes', 'Agentes', ags.length]] as const).map(([k, l, n]) =>
          <Link key={k} href={`/prospeccao?aba=${k}`} aria-current={aba === k ? 'page' : undefined}>{l}{n != null && <> <b>{num(n)}{k !== 'leads' && k !== 'agentes' && n === 50 ? '+' : ''}</b></>}</Link>)}
      </nav>

      {aba === 'leads' && <>
        <form action="/prospeccao" className="row" style={{ marginBottom: 12 }}><input type="hidden" name="aba" value="leads" />
          <input name="q" type="search" defaultValue={f.q} placeholder="Nome ou empresa" aria-label="Buscar lead" />
          <select name="agente" defaultValue={f.agente ?? ''} aria-label="Agente"><option value="">Todos os agentes</option>{ags.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <select name="status" defaultValue={f.status ?? ''} aria-label="Situação"><option value="">Em aberto</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          <label className="muted row"><input type="checkbox" name="topo" value="1" defaultChecked={f.topo} style={{ minHeight: 0 }} /> Só os 5% de maior prioridade</label>
          <button className="sm">Filtrar</button></form>
        {lista.itens.length ? <div className="card scroll"><table><thead><tr><th>Pessoa</th><th>Empresa</th><th>Prioridade</th><th>Sinais de compra</th><th>Situação</th><th></th></tr></thead><tbody>
          {lista.itens.map(({ lead: l, contato: c, conta: a, agente: g }) => <tr key={l.id}>
            <td><Link href={`/prospeccao/lead/${l.id}`}>{c.name}</Link>{a.isSample && !c.name.includes('(exemplo)') && <span className="pill" style={{ marginLeft: 6 }}>exemplo</span>}<br /><span className="muted">{c.role ?? 'Cargo não informado'}</span></td>
            <td>{a.name}<br /><span className="muted">{[a.setor, a.uf].filter(Boolean).join(' · ') || 'Setor não classificado'}</span></td>
            <td><Prioridade l={l} /><br /><span className="note">perfil {l.fit} · sinal {l.sinal}</span></td>
            <td><Sinais v={l.evidencias} /></td>
            <td><Status s={l.status} /><br /><span className="note">{l.status === 'em_sequencia' && l.proximoEm && l.proximoEm > new Date() ? `Próximo toque em ${dt(l.proximoEm)}` : g.name}</span></td>
            <td className="n">{l.status === 'novo' && <form action={acaoLead}><input type="hidden" name="lead" value={l.id} /><button className="sm" name="acao" value="iniciar">Preparar abordagem</button></form>}</td></tr>)}
        </tbody></table></div>
          : <div className="card vazio"><h2>{filtrado ? 'Ninguém com esses filtros' : 'Nenhuma pessoa encontrada ainda'}</h2><p className="muted">{filtrado ? <Link href="/prospeccao?aba=leads">Ver todos os leads em aberto</Link> : 'Ative um agente ou use “Buscar agora” na aba Agentes.'}</p></div>}
        {paginas > 1 && <nav className="row pag" aria-label="Páginas">{f.pg > 1 ? <Link className="btn sm" href={url({ pg: String(f.pg - 1) })}>Anterior</Link> : <span />}<span className="muted">Página {f.pg} de {paginas}</span>{f.pg < paginas ? <Link className="btn sm" href={url({ pg: String(f.pg + 1) })}>Próxima</Link> : <span />}</nav>}
      </>}

      {aba === 'fila' && (esperando.length ? <div className="grid g2e">{esperando.map(({ msg: m, lead: l, contato: c, conta: a }) => <div className="card" key={m.id}>
        <div className="row" style={{ justifyContent: 'space-between' }}><span><Link href={`/prospeccao/lead/${l.id}`}>{c.name}</Link> <span className="muted">· {a.name}</span></span><span className={`pill ${m.status === 'aprovada' ? 'ok' : 'pendente'}`}>{m.status === 'aprovada' ? 'Pronta para enviar' : 'Para aprovar'}</span></div>
        <p className="muted" style={{ margin: '6px 0' }}>{canalNome(m.canal)} · toque {(m.passo ?? 0) + 1} · <Sinais v={l.evidencias} vazio="sem sinal recente" /></p>
        <EditorMensagem m={m} c={c} ia={temIa()} /></div>)}</div>
        : <div className="card vazio"><h2>Nada esperando você</h2><p className="muted">Os próximos toques aparecem aqui no dia certo de cada sequência.</p></div>)}

      {aba === 'conversas' && (conv.length ? <div className="card">{conv.map(({ lead: l, contato: c, conta: a, ultima: m }) => <div className="post" key={l.id}>
        <div className="row" style={{ justifyContent: 'space-between' }}><span><Link href={`/prospeccao/lead/${l.id}`}>{c.name}</Link> <span className="muted">· {a.name} · {canalNome(m.canal)} · {dth(m.createdAt)}</span></span><Intencao_ i={m.intencao} /></div>
        <p>{m.texto.slice(0, 400)}</p>{m.sugestao && <span className="muted">Sugestão: {m.sugestao}</span>}</div>)}</div>
        : <div className="card vazio"><h2>Nenhuma resposta registrada</h2><p className="muted">Quando alguém responder, abra o lead e cole a resposta. O NEXO para a sequência, lê a intenção e sugere a réplica.</p></div>)}

      {aba === 'agentes' && (ags.length ? <div className="card scroll"><table><thead><tr><th>Agente</th><th>Última busca</th><th className="n">Encontradas</th><th className="n">Abordadas</th><th className="n">Responderam</th><th className="n">Querem avançar</th><th></th></tr></thead><tbody>
        {ags.map((a) => { const r = res.find((x) => x.agente === a.id); return <tr key={a.id}>
          <td><Link href={`/prospeccao/agente/${a.id}`}>{a.name}</Link> <span className={`pill ${a.status === 'ativo' ? 'ok' : ''}`}>{a.status}</span><br /><span className="muted">{a.modo === 'achar' ? 'Só encontra' : 'Encontra e prepara a abordagem'} · até {a.limiteDia} por dia</span></td>
          <td>{a.lastRunAt ? dth(a.lastRunAt) : 'Nunca'}<br /><span className="note">{a.lastResult}</span></td>
          <td className="n"><Link href={`/prospeccao?agente=${a.id}`}>{num(r?.encontrados ?? 0)}</Link></td><td className="n">{num(r?.abordados ?? 0)}</td><td className="n">{num(r?.responderam ?? 0)}</td><td className="n">{num(r?.quentes ?? 0)}</td>
          <td><div className="row" style={{ justifyContent: 'flex-end' }}><form action={buscarAgora}><input type="hidden" name="agente" value={a.id} /><button className="sm">Buscar agora</button><Pendente compacto /></form><form action={alternarAgente}><input type="hidden" name="id" value={a.id} /><button className="sm">{a.status === 'ativo' ? 'Pausar' : 'Ativar'}</button></form></div></td></tr>; })}
      </tbody></table></div>
        : <div className="card vazio"><h2>Crie o primeiro agente</h2><p className="muted">Diga o que vocês vendem e para quem. O agente procura na base, pontua cada pessoa e prepara uma sequência como “{MODELOS.consultiva.nome}”.</p><Link className="btn pri" href="/prospeccao/agente/novo">Novo agente</Link></div>)}
    </>
  );
}
