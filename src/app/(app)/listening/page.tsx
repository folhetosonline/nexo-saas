import Link from 'next/link';
import { and, desc, eq, gte } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { LISTENING, missingEnv } from '@/lib/connectors';
import { CATEGORIAS_CONTA, MODULOS } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { dt, dth, Head } from '@/components/ui';
import { addTopic, convertSignal, removeTopic, reviewSignal, runConnectorNow } from '../actions';

export default async function Listening({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const s = await requireSession();
  const { f = 'todos' } = await searchParams;
  const since = new Date(Date.now() - 90 * 864e5);
  const modulo = await moduloAtual();
  const where = [eq(schema.signals.orgId, s.org), eq(schema.signals.modulo, modulo), gte(schema.signals.publishedAt, since)];
  if (f === 'revisar') where.push(eq(schema.signals.reviewed, false));
  const sig = await db.select().from(schema.signals).where(and(...where)).orderBy(desc(schema.signals.publishedAt)).limit(100);
  const topics = await db.select().from(schema.topics).where(and(eq(schema.topics.orgId, s.org), eq(schema.topics.modulo, modulo)));
  const conns = await db.select().from(schema.connections).where(eq(schema.connections.orgId, s.org));
  const pending = sig.filter((x) => !x.reviewed).length;
  return (
    <>
      <Head title={`Social Listening · ${pending} sinais esperando revisão`} sub="Coleta a cada 3 horas em fontes públicas e APIs oficiais. Um sinal só vira conta depois de revisado por uma pessoa: valide a evidência antes de abordar.">
        <Link className={`btn sm ${f === 'todos' ? 'pri' : ''}`} href="/listening">Todos</Link><Link className={`btn sm ${f === 'revisar' ? 'pri' : ''}`} href="/listening?f=revisar">A revisar</Link>
      </Head>
      <div className="grid g2">
        <div className="card">
          {sig.length ? sig.map((g) => <div className="post" key={g.id}>
            <div className="row" style={{ justifyContent: 'space-between' }}><span><span className="pill">{g.topic ?? '—'}</span> <span className="muted">{g.connector} · {g.author} · {dt(g.publishedAt)}</span></span><span className={g.sentiment}>{g.sentiment}{g.reviewed ? ' · revisado' : ''}</span></div>
            {g.title && <b>{g.title}</b>}<p>{g.body.slice(0, 600)}</p>
            <div className="row">
              {g.url && <a className="btn sm" href={g.url} target="_blank" rel="noreferrer">Fonte</a>}
              <form action={reviewSignal} className="row"><input type="hidden" name="sinal" value={g.id} />{['positivo', 'negativo', 'neutro'].map((k) => <button key={k} className={`sm ${k}`} name="sentiment" value={k} aria-pressed={g.reviewed && g.sentiment === k}>{k}</button>)}</form>
              {g.accountId ? <Link className="btn sm" href={`/contatos/${g.accountId}`}>Ver conta</Link> :
                <details><summary className="btn sm pri">Converter em conta</summary><form action={convertSignal} className="grid" style={{ marginTop: 8 }}><input type="hidden" name="id" value={g.id} />
                  <input name="name" placeholder="Nome da empresa/produtor" aria-label="Nome" /><input name="cnpj" placeholder="CNPJ (opcional)" aria-label="CNPJ" /><select name="type" aria-label="Tipo">{MODULOS[modulo].tipos.map((t) => <option key={t} value={t}>{CATEGORIAS_CONTA[t].nome}</option>)}</select><button className="sm pri">Criar conta e oportunidade</button></form></details>}
            </div></div>)
            : <p className="muted">O radar está pronto e os posts aparecem depois da primeira coleta. Conecte uma fonte ao lado e clique em Coletar agora.</p>}
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card"><h2>Fontes</h2>
            <table><tbody>{Object.values(LISTENING).map(({ meta }) => {
              const c = conns.find((x) => x.connector === meta.id);
              const miss = missingEnv(meta);
              const ready = !!c?.secret || !miss.length;
              return <tr key={meta.id}><td><b>{meta.label}</b><br /><span className="note">{meta.policy}</span>{c?.lastError && <><br /><span className="rD note">{c.lastError.slice(0, 140)}</span></>}</td>
                <td className="n"><span className={ready ? 'ok' : 'muted'}>{ready ? (c?.lastRunAt ? dth(c.lastRunAt) : 'pronto') : 'não conectado'}</span><br />
                  {ready ? <form action={runConnectorNow}><input type="hidden" name="connector" value={meta.id} /><button className="sm" style={{ marginTop: 4 }}>Coletar agora</button></form> : <Link className="note" href="/integracoes">Conectar</Link>}</td></tr>;
            })}</tbody></table>
          </div>
          <div className="card"><h2>Tópicos monitorados</h2>
            {!topics.length && <p className="muted">Nenhum tópico neste módulo. Adicione os termos que interessam a {MODULOS[modulo].nome} para começar a coleta.</p>}
            <div className="row">{topics.map((t) => <form key={t.id} action={removeTopic}><input type="hidden" name="id" value={t.id} /><span className="pill">{t.term} <button className="sm" style={{ minHeight: 20, padding: '0 4px', border: 0, background: 'none' }} aria-label={`Remover ${t.term}`}>×</button></span></form>)}</div>
            <form action={addTopic} className="row" style={{ marginTop: 10 }}><input name="term" required placeholder="Novo tópico" aria-label="Novo tópico" style={{ flex: 1 }} /><button className="sm">Adicionar</button></form>
          </div>
          <div className="card"><h2>LinkedIn, do jeito permitido</h2><p className="muted">Os termos do LinkedIn proíbem raspagem e automação de perfis. Aqui entram: comentários na página que vocês administram (Community Management API), leads dos Lead Gen Forms por webhook, e contas que o SDR encontra no Sales Navigator e cadastra à mão com a origem registrada.</p></div>
        </div>
      </div>
    </>
  );
}
