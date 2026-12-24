import Link from 'next/link';
import { and, desc, eq, getTableColumns, gte, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { LISTENING, missingEnv } from '@/lib/connectors';
import { CATEGORIAS_CONTA, MODULOS } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { dt, dth, Head } from '@/components/ui';
import { lerSinal, semAcento } from '@/lib/engines/listening';
import { ofertasDe } from '@/lib/ofertas';
import { revisaoDe } from '@/lib/revisao';
import { addOferta, addTopic, convertSignal, removeOferta, removeTopic, reviewSignal, runConnectorNow } from '../actions';

const LIDOS = 1000, NA_TELA = 100;
const REVISAO = [['todos', 'Todos'], ['revisar', 'A revisar']] as const, LEITURA = [['prioridade', 'Por prioridade'], ['dor', 'Com dor'], ['intencao', 'Com intenção']] as const;

export default async function Listening({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  const s = await requireSession();
  const { f = 'todos', q: busca } = await searchParams, q = (typeof busca === 'string' ? busca : '').trim().slice(0, 120);
  const since = new Date(Date.now() - 90 * 864e5);
  const modulo = await moduloAtual();
  const { raw: _raw, ...colunas } = getTableColumns(schema.signals);
  const where = [eq(schema.signals.orgId, s.org), eq(schema.signals.modulo, modulo), gte(schema.signals.publishedAt, since)];
  const [lidos, todasOfertas, { pesos }] = await Promise.all([db.select(colunas).from(schema.signals).where(and(...where)).orderBy(desc(schema.signals.publishedAt)).limit(LIDOS), ofertasDe(s.org), revisaoDe(s.org, modulo)]);
  const ofertas = todasOfertas.filter((o) => o.modulo === modulo);
  const contas = [...new Set(lidos.flatMap((g) => g.accountId ?? []))], cargos = new Map<string, string[]>();
  if (contas.length) for (const c of await db.select({ conta: schema.contacts.accountId, cargo: schema.contacts.role }).from(schema.contacts).where(and(eq(schema.contacts.orgId, s.org), inArray(schema.contacts.accountId, contas))))
    if (c.cargo) cargos.set(c.conta, [...(cargos.get(c.conta) ?? []), c.cargo]);
  const achados = lidos.map((g) => ({ ...g, l: lerSinal(g, ofertas, cargos.get(g.accountId ?? ''), undefined, pesos) }))
    .filter((g) => (f !== 'revisar' || !g.reviewed) && (f !== 'dor' || g.l.dor) && (f !== 'intencao' || g.l.intencao) && (!q || semAcento([g.title, g.body, g.author, g.topic].join(' ')).includes(semAcento(q))));
  if (f === 'prioridade') achados.sort((a, b) => (b.l.prioridade ?? 0) - (a.l.prioridade ?? 0));
  const sig = achados.slice(0, NA_TELA), url = (k: string) => `/listening?${new URLSearchParams({ ...(k !== 'todos' && { f: k }), ...(q && { q }) })}`;
  const topics = await db.select().from(schema.topics).where(and(eq(schema.topics.orgId, s.org), eq(schema.topics.modulo, modulo)));
  const conns = await db.select().from(schema.connections).where(eq(schema.connections.orgId, s.org));
  const pending = lidos.filter((x) => !x.reviewed).length;
  const botoes = (itens: readonly (readonly [string, string])[]) => itens.map(([k, rotulo]) => <Link key={k} className={`btn sm ${f === k ? 'pri' : ''}`} aria-current={f === k ? 'page' : undefined} href={url(k)}>{rotulo}</Link>);
  return (
    <>
      <Head title={`Social Listening · ${pending} sinais esperando revisão`} sub="Coleta diária em fontes públicas e APIs oficiais. Um sinal só vira conta depois de revisado por uma pessoa: valide a evidência antes de abordar.">
        {botoes(REVISAO)}
      </Head>
      <div className="grid g2">
        <div className="card">
          <form action="/listening" className="row">{f !== 'todos' && <input type="hidden" name="f" value={f} />}<input name="q" type="search" defaultValue={q} placeholder="Tema, autor ou trecho" aria-label="Buscar nos sinais" style={{ flex: 1 }} /><button className="sm">Buscar</button></form>
          <div className="row" style={{ marginTop: 8 }}>{botoes(LEITURA)}</div>
          {f === 'prioridade' && !ofertas.length && <p className="muted">Cadastre uma oferta em Tópicos monitorados para calcular a prioridade.</p>}
          {achados.length > NA_TELA && <p className="note">Mostrando {NA_TELA} de {achados.length} sinais. Use a busca para chegar aos demais.</p>}
          {sig.length ? sig.map((g) => <div className="post" key={g.id}>
            <div className="row" style={{ justifyContent: 'space-between' }}><span><span className="pill">{g.topic ?? '—'}</span> {g.l.prioridade != null && <span className="pill">Prioridade {g.l.prioridade}</span>} <span className="muted">{g.connector} · {g.author} · {dt(g.publishedAt)}</span></span><span className={g.sentiment}>{g.sentiment}{g.reviewed ? ' · revisado' : ''}</span></div>
            {g.title && <b>{g.title}</b>}<p>{g.body.slice(0, 600)}</p>
            {g.l.dor && <p className="muted"><b>Dor citada:</b> “{g.l.dor}”</p>}
            {g.l.intencao && <p className="muted"><b>Intenção citada:</b> “{g.l.intencao}”</p>}
            <div className="row">
              {g.url && <a className="btn sm" href={g.url} target="_blank" rel="noreferrer">Fonte</a>}
              <form action={reviewSignal} className="row"><input type="hidden" name="sinal" value={g.id} />{['positivo', 'negativo', 'neutro'].map((k) => <button key={k} className={`sm ${k}`} name="sentiment" value={k} aria-pressed={g.reviewed && g.sentiment === k}>{k}</button>)}</form>
              <details><summary className="btn sm">Abordagem</summary><div style={{ marginTop: 8 }}><p>{g.l.gancho}</p><p className="note">Rascunho para revisar. O NEXO não envia nada daqui.</p>
                {g.l.partes.length > 0 && <table><tbody>{g.l.partes.map((p) => <tr key={p.nome}><td><b>{p.nome}</b><br /><span className="note">{p.motivo}</span></td><td className="n">{p.pontos}/{p.max}</td></tr>)}</tbody></table>}
                {g.l.prioridade != null && <p className="note">A prioridade ordena a fila de revisão. Não é probabilidade de compra.</p>}
                {g.l.falta.length > 0 && <p className="note">Falta: {g.l.falta.join(' · ')}.</p>}</div></details>
              {g.accountId ? <Link className="btn sm" href={`/contatos/${g.accountId}`}>Ver conta</Link> :
                <details><summary className="btn sm pri">Converter em conta</summary><form action={convertSignal} className="grid" style={{ marginTop: 8 }}><input type="hidden" name="id" value={g.id} />
                  <input name="name" placeholder="Nome da empresa/produtor" aria-label="Nome" /><input name="cnpj" placeholder="CNPJ (opcional)" aria-label="CNPJ" /><select name="type" aria-label="Tipo">{MODULOS[modulo].tipos.map((t) => <option key={t} value={t}>{CATEGORIAS_CONTA[t].nome}</option>)}</select><button className="sm pri">Criar conta e oportunidade</button></form></details>}
            </div></div>)
            : lidos.length ? <p className="muted">Nenhum sinal com este filtro nos últimos 90 dias. <Link href="/listening">Ver todos</Link></p>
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
            <h2 style={{ marginTop: 18 }}>Ofertas</h2>
            <p className="muted">O que vocês vendem em {MODULOS[modulo].nome} e as palavras que indicam interesse. É a base da prioridade de cada sinal.</p>
            {ofertas.map((o) => <form key={o.id} action={removeOferta} className="row" style={{ marginTop: 8 }}><input type="hidden" name="id" value={o.id} /><span style={{ flex: 1 }}><b>{o.nome}</b><br /><span className="note">{o.termos.join(', ')}</span></span><button className="sm" aria-label={`Remover oferta ${o.nome}`}>Remover</button></form>)}
            <details style={{ marginTop: 10 }}><summary className="btn sm">Nova oferta</summary><form action={addOferta}>
              <div className="f"><label htmlFor="of-nome">Nome</label><input id="of-nome" name="nome" required maxLength={120} /></div>
              <div className="f"><label htmlFor="of-termos">Termos, separados por vírgula</label><input id="of-termos" name="termos" required minLength={3} placeholder="consórcio, trator, renovar frota" /></div>
              <div className="f"><label htmlFor="of-pergunta">Pergunta para abrir a conversa (opcional)</label><input id="of-pergunta" name="pergunta" maxLength={240} /></div>
              <button className="sm">Salvar oferta</button></form></details>
          </div>
          <div className="card"><h2>LinkedIn, do jeito permitido</h2><p className="muted">Os termos do LinkedIn proíbem raspagem e automação de perfis. Aqui entram: comentários na página que vocês administram (Community Management API), leads dos Lead Gen Forms por webhook, e contas que o SDR encontra no Sales Navigator e cadastra à mão com a origem registrada.</p></div>
        </div>
      </div>
    </>
  );
}
