import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { temIa } from '@/lib/prospeccao/ia';
import { CANAIS_PASSO, REGRAS, SINAIS } from '@/lib/prospeccao/motor';
import { verificarContato } from '@/lib/prospeccao/verificar';
import { lead, mensagensDoLead } from '@/lib/prospeccao/servico';
import { dt, dth, Flash, Head } from '@/components/ui';
import { Copiar } from '../../../integracoes/copiar';
import { Pendente } from '../../../integracoes/pendente';
import { acaoLead, responder } from '../../actions';
import { canalNome, EditorMensagem, Intencao_, Linha, Prioridade, Status } from '../../partes';

export const metadata = { title: 'Lead · NEXO' };
export const maxDuration = 120;

export default async function PaginaLead({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession(['admin', 'sdr', 'analista']), { id } = await params;
  const x = /^[0-9a-f-]{36}$/i.test(id) ? await lead(s.org, id) : null;
  if (!x) notFound();
  const { lead: l, contato: c, conta: a, agente: g } = x, [msgs, verif] = await Promise.all([mensagensDoLead(s.org, id), verificarContato(x.contato)]);
  const aberta = msgs.find((m) => m.status === 'rascunho' || m.status === 'aprovada'), feitas = msgs.filter((m) => m.status === 'enviada' || m.status === 'recebida').reverse();
  const resposta = feitas.find((m) => m.status === 'recebida'), usaConexao = g.passos.some((p) => p.se !== 'sempre'), fora = l.status === 'saiu' || a.optOut;
  return (
    <>
      <Head title={c.name} sub={<>{c.role ?? 'Cargo não informado'} · <Link href={`/contatos/${a.id}`}>{a.name}</Link> · {[a.setor, a.uf].filter(Boolean).join(' · ') || 'setor não classificado'} · origem: {c.source}</>}>
        <Link className="btn" href="/prospeccao">Voltar</Link>
        {!fora && l.status !== 'quente' && <form action={acaoLead}><input type="hidden" name="lead" value={l.id} /><button className="pri" name="acao" value="pipeline">Levar ao pipeline</button></form>}
      </Head>
      <Flash />
      <div className="grid gside">
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card"><div className="row" style={{ justifyContent: 'space-between' }}><div><div className="big">{l.prioridade}</div><span className="muted">perfil {l.fit} · sinal {l.sinal}</span></div><Prioridade l={l} /></div>
            <h3 style={{ marginTop: 14 }}>Por que esta pessoa</h3>
            {l.motivos.map((mo) => <p key={mo.regra} style={{ margin: '6px 0' }}><span className={mo.ok ? 'ok' : 'muted'}>{mo.ok ? '✓' : '–'} {REGRAS.find(([r]) => r === mo.regra)![1]}</span> <span className="muted">{mo.texto}</span></p>)}
            {!l.motivos.length && <p className="muted">O agente não tem regra de perfil além da categoria.</p>}
            <h3 style={{ marginTop: 14 }}>Sinais de compra</h3>
            {l.evidencias.map((e) => <p key={e.sinal} style={{ margin: '6px 0' }}><b>{SINAIS[e.sinal].nome}</b> <span className="muted">{dt(e.em)}<br />{e.texto} {e.url && /^https?:/.test(e.url) && <a href={e.url} target="_blank" rel="noreferrer">fonte</a>}</span></p>)}
            {!l.evidencias.length && <p className="muted">Nenhum sinal recente. A prioridade vem só do perfil.</p>}
            <p className="note">Avaliado em {dt(l.createdAt)} pelo agente <Link href={`/prospeccao/agente/${g.id}`}>{g.name}</Link>. Prioridade ordena a lista; não é chance de fechar.</p></div>
          <div className="card"><h2>Contato</h2><p className="muted">{c.email ?? 'Sem e-mail'}<br />{c.phone ?? 'Sem telefone'}<br />{c.linkedin && /^https?:/.test(c.linkedin) ? <a href={c.linkedin} target="_blank" rel="noreferrer">LinkedIn</a> : 'Sem LinkedIn'}<br />{c.whatsappOptIn ? 'WhatsApp com opt-in' : 'WhatsApp sem opt-in'}</p>
            <h3>Verificação</h3>{verif.map((v) => <p key={v.campo} style={{ margin: '6px 0' }}><span className={v.estado === 'ok' ? 'ok' : v.estado === 'atencao' ? 'rC' : 'muted'}>{v.estado === 'ok' ? '✓' : v.estado === 'atencao' ? '!' : '–'} {v.campo}</span> <span className="muted">{v.texto}</span></p>)}
            <p className="note">Confere o formato e se o domínio recebe e-mail. Não garante que a caixa ou o número sejam da pessoa.</p></div>
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card"><div className="row" style={{ justifyContent: 'space-between' }}><h2>Próximo toque</h2><Status s={l.status} /></div>
            {fora ? <p className="rD">Esta pessoa pediu para não ser contatada. A sequência está encerrada.</p>
              : aberta ? <><Linha m={aberta} /><EditorMensagem m={aberta} c={c} ia={temIa()} /></>
              : l.status === 'em_sequencia' ? <p className="muted">O toque {l.passo + 1} fica pronto em {dt(l.proximoEm)}.</p>
              : l.status === 'novo' || l.status === 'descartado' ? <form action={acaoLead}><input type="hidden" name="lead" value={l.id} /><p className="muted">{l.status === 'novo' ? 'Ainda sem abordagem.' : 'Fora da sequência.'}</p><button className="sm pri" name="acao" value="iniciar">Preparar abordagem</button></form>
              : resposta?.sugestao && l.status !== 'concluido' ? <><p className="muted">A sequência parou porque {c.name.split(' ')[0]} respondeu. Sugestão de réplica:</p><p style={{ whiteSpace: 'pre-line' }}>{resposta.sugestao}</p><Copiar rotulo="Réplica para colar na conversa" valor={resposta.sugestao} /></>
              : <p className="muted">A sequência terminou. Registre uma resposta abaixo se ela chegar.</p>}
            {!fora && <form action={acaoLead} className="row" style={{ marginTop: 10 }}><input type="hidden" name="lead" value={l.id} />
              {usaConexao && <button className="sm" name="acao" value={l.conectou ? 'desconectou' : 'conectou'} aria-pressed={l.conectou}>{l.conectou ? '✓ Aceitou a conexão' : 'Aceitou a conexão'}</button>}
              {l.status !== 'descartado' && l.status !== 'quente' && <button className="sm" name="acao" value="descartar">Descartar</button>}</form>}
          </div>
          {!fora && <form action={responder} className="card"><h2>Registrar resposta</h2><input type="hidden" name="lead" value={l.id} />
            <div className="f"><label htmlFor="texto">O que a pessoa respondeu</label><textarea id="texto" name="texto" required maxLength={4000} /></div>
            <div className="row"><select name="canal" aria-label="Canal da resposta" defaultValue={feitas.find((m) => m.status === 'enviada')?.canal ?? 'email'}>{Object.entries(CANAIS_PASSO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select><button className="sm pri">Registrar</button><Pendente compacto /></div>
            <p className="note">O NEXO para a sequência, identifica a intenção e sugere a réplica. Quem quer avançar vai para o pipeline; pedido de saída retira os opt-ins.</p></form>}
          <div className="card"><h2>Conversa</h2>
            {feitas.map((m) => <div className="post" key={m.id}><div className="row" style={{ justifyContent: 'space-between' }}><span><b>{m.status === 'recebida' ? c.name : 'Vocês'}</b> <span className="muted">{canalNome(m.canal)} · {dth(m.status === 'recebida' ? m.createdAt : m.updatedAt)}</span></span><Intencao_ i={m.intencao} /></div>{m.assunto && <b>{m.assunto}</b>}<p style={{ whiteSpace: 'pre-line' }}>{m.texto}</p></div>)}
            {!feitas.length && <p className="muted">Nenhuma mensagem enviada ou recebida.</p>}</div>
        </div>
      </div>
    </>
  );
}
