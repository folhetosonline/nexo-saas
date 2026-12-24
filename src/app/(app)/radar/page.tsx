import Link from 'next/link';
import { and, desc, eq, getTableColumns, gte } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { MODULOS } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { ofertasDe } from '@/lib/ofertas';
import { revisaoDe } from '@/lib/revisao';
import { lerSinal, type Pesos } from '@/lib/engines/listening';
import { FONTES, MINIMO_CONVERTIDOS, fonteDe, sugerirPesos, tendencias } from '@/lib/engines/tendencias';
import { dt, Head } from '@/components/ui';
import { acompanhar, atualizarRadar, marcarGancho, novoGancho, salvarPesos } from './actions';
import { Enviar } from './enviar';

export const metadata = { title: 'Radar de tendências · NEXO' };
export const maxDuration = 60;
const PESOS: [keyof Pesos, string, string][] = [['aderencia', 'Aderência', 'fala do que você vende'], ['momento', 'Momento', 'é recente e mostra intenção'], ['decisao', 'Decisão', 'há quem decide na conta'], ['discussao', 'Discussão', 'gerou comentários']];
const TEMAS: Record<string, string> = { agro: 'crédito rural, consórcio agro, soja', retail: 'varejo, atacarejo, indústria de alimentos', hcp: 'saúde digital, telemedicina, hospital', cdp: 'consumidor, fidelidade, supermercado', encarte: 'promoção, encarte, supermercado' };

export default async function Radar({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const s = await requireSession(), modulo = await moduloAtual(), d = Number((await searchParams).d), dias = [7, 30, 90].includes(d) ? d : 30;
  const { raw: _raw, ...col } = getTableColumns(schema.signals), S = schema.signals;
  const [sinais, topicos, ofertas, rev] = await Promise.all([
    db.select(col).from(S).where(and(eq(S.orgId, s.org), eq(S.modulo, modulo), gte(S.publishedAt, new Date(Date.now() - 180 * 864e5)))).orderBy(desc(S.publishedAt)).limit(4000),
    db.select().from(schema.topics).where(and(eq(schema.topics.orgId, s.org), eq(schema.topics.modulo, modulo))), ofertasDe(s.org), revisaoDe(s.org, modulo)]);
  const doModulo = ofertas.filter((o) => o.modulo === modulo), lidos = sinais.map((g) => ({ g, convertido: !!g.accountId, l: lerSinal(g, doModulo, [], Date.now(), rev.pesos) }));
  const convertidos = lidos.filter((x) => x.convertido).length, sugestao = sugerirPesos(lidos, rev.pesos), muda = sugestao && PESOS.some(([k]) => sugestao[k] !== rev.pesos[k]);
  const testados = new Set(rev.ganchos.map((g) => g.texto)), ganchos = lidos.filter((x) => Date.now() - x.g.publishedAt.getTime() < dias * 864e5 && (x.l.prioridade ?? 1) > 0 && !testados.has(x.l.gancho.slice(0, 300))).sort((a, b) => (b.l.prioridade ?? 0) - (a.l.prioridade ?? 0)).slice(0, 4);
  const ultima = rev.historico[0], vencida = !ultima || Date.now() - new Date(ultima.em).getTime() > 30 * 864e5, taxa = (g: { usos: number; respostas: number }) => (g.usos ? g.respostas / g.usos : -1), melhor = Math.max(...rev.ganchos.map(taxa), 0);
  const revisa = s.role === 'admin' || s.role === 'analista';
  return (
    <>
      <Head title="Radar de tendências" sub={`O que cresce na web, nas redes e nos estudos sobre os temas de ${MODULOS[modulo].nome}, comparado com os ${dias} dias anteriores.`}>
        {[7, 30, 90].map((x) => <Link key={x} className={`btn sm ${x === dias ? 'pri' : ''}`} aria-current={x === dias ? 'page' : undefined} href={`/radar?d=${x}`}>{x} dias</Link>)}
        {topicos.length > 0 && s.role !== 'cliente' && <form action={atualizarRadar}><Enviar durante="Coletando">Atualizar agora</Enviar></form>}
      </Head>
      {!topicos.length ? <div className="card vazio"><h2>Quais temas você quer acompanhar?</h2><p className="muted">Escreva os temas separados por vírgula. O NEXO busca notícias e estudos na hora e repete todo dia.</p>
        <form action={acompanhar} className="row"><input name="temas" required defaultValue={TEMAS[modulo]} aria-label="Temas" style={{ flex: 1, minWidth: 220 }} /><Enviar durante="Buscando" pri>Começar a acompanhar</Enviar></form></div>
      : <div className="colunas">{FONTES.map(([id, nome, sub]) => { const meus = sinais.filter((g) => fonteDe(g.connector) === id), t = tendencias(meus, dias).filter((x) => x.agora || x.antes), recentes = meus.slice(0, 3); return (
        <section className="card" key={id} aria-labelledby={`f-${id}`}><h2 id={`f-${id}`} style={{ marginBottom: 2 }}>{nome}</h2><p className="muted" style={{ marginTop: 0 }}>{sub}</p>
          {t.length ? t.slice(0, 6).map((x) => <div className="tendencia" key={x.tema}><Link href={`/listening?q=${encodeURIComponent(x.tema)}`}>{x.tema}</Link><b className={x.variacao == null || x.variacao > 0 ? 'ok' : x.variacao < 0 ? 'rD' : 'muted'}>{x.variacao == null ? 'novo' : x.variacao === 0 ? 'estável' : x.variacao > 0 ? `subiu ${x.variacao}%` : `caiu ${-x.variacao}%`}</b><span className="muted">{x.agora} agora, {x.antes} no período anterior</span></div>)
            : <p className="muted">{id === 'redes' ? <>Nada das redes neste período. YouTube, Reddit, LinkedIn e Instagram entram quando a conta estiver conectada em <Link href="/integracoes">Integrações</Link>.</> : 'Nada sobre os seus temas neste período. Atualize agora ou acompanhe outro tema.'}</p>}
          {recentes.length > 0 && <><h3 style={{ marginTop: 16 }}>Mais recentes</h3>{recentes.map((g) => <p key={g.id} style={{ margin: '8px 0' }}>{g.url ? <a href={g.url} target="_blank" rel="noreferrer">{(g.title ?? g.body).slice(0, 110)}</a> : (g.title ?? g.body).slice(0, 110)}<br /><span className="note">{g.author ? `${g.author}, ` : ''}{dt(g.publishedAt)}</span></p>)}</>}
        </section>); })}</div>}
      {topicos.length > 0 && <form action={acompanhar} className="card row" style={{ marginTop: 14 }}><span className="muted">Temas acompanhados: {topicos.map((t) => t.term).join(', ')}.</span><input name="temas" required placeholder="Acompanhar outro tema, ex.: supermercado" aria-label="Novo tema" style={{ flex: 1, minWidth: 220 }} /><Enviar durante="Buscando">Acompanhar</Enviar></form>}

      <div className="grid g2e" style={{ marginTop: 14 }}>
        <section className="card" aria-labelledby="rev-t"><h2 id="rev-t">Revisão mensal dos pesos</h2>
          <p className={vencida ? 'rC' : 'muted'}>{ultima ? `Última revisão em ${dt(ultima.em)}, por ${ultima.quem}.${vencida ? ' Já passou um mês.' : ''}` : 'Ainda não houve revisão. Os pesos são os iniciais.'}</p>
          <p className="muted">Quanto cada parte vale na prioridade de 0 a 100 de cada sinal.</p>
          <form action={salvarPesos} key={JSON.stringify(rev.pesos)} className="pesos">
            <table><tbody>{PESOS.map(([k, l, x]) => <tr key={k}><td><label htmlFor={`w-${k}`}><b>{l}</b><br /><span className="note">{x}</span></label></td><td className="n"><input id={`w-${k}`} name={k} type="number" min={0} max={100} defaultValue={rev.pesos[k]} disabled={!revisa} /></td></tr>)}</tbody></table>
            {revisa && <><div className="f"><label htmlFor="nota">O que foi combinado com o cliente (opcional)</label><input id="nota" name="nota" maxLength={300} /></div><button className="pri">Salvar revisão</button> <span className="note">O NEXO ajusta para somar 100.</span></>}</form>
          {revisa && (muda ? <form action={salvarPesos} className="warn">{PESOS.map(([k]) => <input key={k} type="hidden" name={k} value={sugestao[k]} />)}<input type="hidden" name="nota" value="Sugestão pelo resultado" />
            <p style={{ marginTop: 0 }}>Pelos {convertidos} sinais que viraram conta, a sugestão é {PESOS.map(([k, l]) => `${l.toLowerCase()} ${sugestao[k]}`).join(', ')}.</p><button className="sm">Usar sugestão</button></form>
            : <p className="note">{sugestao ? 'O resultado confirma os pesos atuais.' : `A sugestão pelo resultado aparece com ${MINIMO_CONVERTIDOS} sinais convertidos em conta. Hoje são ${convertidos}.`}</p>)}
          {rev.historico.length > 0 && <details><summary className="muted" style={{ cursor: 'pointer' }}>Ver revisões anteriores</summary><table><tbody>{rev.historico.map((h) => <tr key={h.em}><td>{dt(h.em)}<br /><span className="note">{h.quem}{h.nota ? `: ${h.nota}` : ''}</span></td><td className="n">{PESOS.map(([k]) => h.pesos[k]).join(' / ')}</td></tr>)}</tbody></table></details>}
        </section>
        <section className="card" aria-labelledby="gan-t"><h2 id="gan-t">Teste de ganchos</h2><p className="muted">Marque quando usar um gancho e quando receber resposta. O que responde melhor fica em destaque.</p>
          {[...rev.ganchos].sort((a, b) => taxa(b) - taxa(a)).map((g) => <form key={g.id} action={marcarGancho} className="post"><input type="hidden" name="gancho" value={g.id} /><p>{g.texto}</p>
            <div className="row"><span className={g.usos > 0 && taxa(g) === melhor && melhor > 0 ? 'ok' : 'muted'}>{g.usos ? `${g.respostas} ${g.respostas === 1 ? 'resposta' : 'respostas'} em ${g.usos} ${g.usos === 1 ? 'uso' : 'usos'} (${Math.round(taxa(g) * 100)}%)` : 'Ainda não usado'}</span><button className="sm" name="acao" value="uso">Usei</button><button className="sm" name="acao" value="resposta" disabled={g.respostas >= g.usos}>Teve resposta</button><button className="sm" name="acao" value="remover">Remover</button></div></form>)}
          <form action={novoGancho} className="row" style={{ marginTop: 10 }}><input name="texto" required maxLength={300} placeholder="Escreva um gancho para testar" aria-label="Novo gancho" style={{ flex: 1, minWidth: 200 }} /><button>Testar</button></form>
          {ganchos.length > 0 && <><h3 style={{ marginTop: 18 }}>Sugestões do radar</h3>{ganchos.map((x) => <form key={x.g.id} action={novoGancho} className="post"><input type="hidden" name="texto" value={x.l.gancho.slice(0, 300)} /><p>{x.l.gancho}</p><button className="sm">Testar este</button></form>)}</>}
        </section>
      </div>
    </>
  );
}
