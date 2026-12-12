'use client';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';

type Rem = { id: string; nome: string; accountSid: string; messagingServiceSid: string; fallbackFrom: string | null; numeros: string[]; testNumbers: string[]; testes: string[]; principal: boolean; ativo: boolean; verificadoEm: string | null; status: string | null; lastError: string | null; webhook: string };
type Pool = { conta: { nome: string; tipo: string; situacao: string }; servico: string; pool: { sms: string[]; rcs: string[] }; avisos: string[] };
const quando = (d: string | null) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : 'nunca');

async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const r = await fetch(url, { method: init?.method ?? 'GET', headers: { 'content-type': 'application/json' }, body: init?.body ? JSON.stringify(init.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
  return j as T;
}

/** Remetentes de RCS/SMS: vários números e contas Twilio, cada um com o seu teste. */
export function Remetentes() {
  const [lista, setLista] = useState<Rem[] | null>(null), [erro, setErro] = useState<string | null>(null), [novo, setNovo] = useState(false);
  const carregar = useCallback(() => api<{ remetentes: Rem[] }>('/api/remetentes').then((j) => { setLista(j.remetentes); setErro(null); }).catch((e) => setErro(e.message)), []);
  useEffect(() => { carregar(); }, [carregar]);
  return (
    <div className="card" id="remetentes" style={{ marginBottom: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>Remetentes de RCS e SMS (Twilio)</h2>
        {!novo && <button className="sm pri" onClick={() => setNovo(true)}>+ Adicionar número</button>}
      </div>
      <p className="muted">Cada remetente é uma conta da Twilio com um Messaging Service, onde ficam o número de SMS e o remetente RCS. O principal é usado quando o envio não escolhe outro. A Twilio tenta RCS primeiro e, se o celular não tiver RCS, manda SMS.</p>
      {erro && <p className="rD note">{erro}</p>}
      {novo && <Assistente onFim={(ok) => { setNovo(false); if (ok) carregar(); }} primeiro={!lista?.length} />}
      {lista && !lista.length && !novo && <p className="muted">Nenhum remetente ainda. Clique em “Adicionar número”.</p>}
      <div className="grid g2e" style={{ marginTop: 10 }}>{lista?.map((r) => <Linha key={r.id} r={r} onMuda={carregar} />)}</div>
    </div>
  );
}

function Linha({ r, onMuda }: { r: Rem; onMuda: () => void }) {
  const [ocupado, setOcupado] = useState(false), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [testes, setTestes] = useState(r.testNumbers.join(', ')), [token, setToken] = useState(''), [apagar, setApagar] = useState(false);
  const rodar = async (fn: () => Promise<string | void>) => { setOcupado(true); setMsg(null); try { const t = await fn(); if (t) setMsg({ ok: true, t }); onMuda(); } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); } setOcupado(false); };
  const sms = r.numeros.filter((n) => !n.startsWith('rcs:')), rcs = r.numeros.filter((n) => n.startsWith('rcs:'));
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}><b>{r.nome}</b><span>{r.principal && <span className="pill">principal</span>} {!r.ativo && <span className="pill">pausado</span>}</span></div>
      <p className="note" style={{ margin: '4px 0' }}>Conta {r.accountSid} · serviço {r.messagingServiceSid.slice(0, 8)}…</p>
      <p className="note" style={{ margin: '4px 0' }}>SMS: {sms.length ? sms.join(', ') : 'nenhum'} · RCS: {rcs.length ? rcs.map((x) => x.replace('rcs:', '')).join(', ') : 'aguardando aprovação'}</p>
      <p className={r.lastError ? 'rD note' : 'note'} style={{ margin: '4px 0' }}>Último teste {quando(r.verificadoEm)}: {r.lastError ?? r.status ?? '—'}</p>
      <div className="f"><label htmlFor={`t-${r.id}`}>Números de teste (até 5)</label>
        <div className="row"><input id={`t-${r.id}`} value={testes} onChange={(e) => setTestes(e.target.value)} placeholder="+55 65 99999-0000" style={{ flex: 1 }} />
          <button className="sm" disabled={ocupado} onClick={() => rodar(async () => { await api(`/api/remetentes/${r.id}`, { method: 'PATCH', body: { testNumbers: testes } }); return 'Números de teste salvos.'; })}>Salvar</button></div></div>
      <div className="row" style={{ marginTop: 6 }}>
        <button className="sm" disabled={ocupado} onClick={() => rodar(async () => { const j = await api<{ remetente: Rem }>(`/api/remetentes/${r.id}/testar`, { method: 'POST', body: {} }); return j.remetente.lastError ? undefined : 'Conexão conferida.'; })}>Testar conexão</button>
        <button className="sm" disabled={ocupado || !r.testNumbers.length} title={r.testNumbers.length ? undefined : 'Cadastre um número de teste'} onClick={() => rodar(async () => { const j = await api<{ envio: { enviados: number; resultado: { para: string; erro?: string }[] } | null }>(`/api/remetentes/${r.id}/testar`, { method: 'POST', body: { enviar: true } }); const f = j.envio?.resultado.filter((x) => x.erro) ?? []; if (f.length) throw new Error(f.map((x) => x.erro).join('; ')); return `Mensagem de teste enviada para ${j.envio?.enviados ?? 0} número(s). Confira no celular.`; })}>Enviar mensagem de teste</button>
        {!r.principal && <button className="sm" disabled={ocupado} onClick={() => rodar(async () => { await api(`/api/remetentes/${r.id}`, { method: 'PATCH', body: { principal: true } }); })}>Tornar principal</button>}
        <button className="sm" disabled={ocupado} onClick={() => rodar(async () => { await api(`/api/remetentes/${r.id}`, { method: 'PATCH', body: { ativo: !r.ativo } }); })}>{r.ativo ? 'Pausar' : 'Ativar'}</button>
      </div>
      <details style={{ marginTop: 8 }}><summary className="note">Respostas, Auth Token e remoção</summary>
        <p className="note">Para receber respostas e o SAIR: no Messaging Service, em Integration › “Send a webhook”, cole <code className="k">{r.webhook}</code></p>
        <div className="row"><input type="text" style={{ WebkitTextSecurity: 'disc', flex: 1 } as CSSProperties} spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Novo Auth Token" autoComplete="off" aria-label="Novo Auth Token" />
          <button className="sm" disabled={ocupado || token.length < 20} onClick={() => rodar(async () => { await api(`/api/remetentes/${r.id}`, { method: 'PATCH', body: { authToken: token } }); setToken(''); return 'Auth Token trocado. Clique em Testar conexão.'; })}>Trocar token</button></div>
        {!apagar ? <button className="sm" style={{ marginTop: 6 }} onClick={() => setApagar(true)}>Remover remetente</button>
          : <div className="row" style={{ marginTop: 6 }}><span className="rD note">Remover “{r.nome}”? O histórico de envios fica.</span><button className="sm" disabled={ocupado} onClick={() => rodar(async () => { await api(`/api/remetentes/${r.id}`, { method: 'DELETE' }); })}>Sim, remover</button><button className="sm" onClick={() => setApagar(false)}>Cancelar</button></div>}
      </details>
      {msg && <p className={msg.ok ? 'ok note' : 'rD note'} role="status">{msg.t}</p>}
    </div>
  );
}

const PASSOS = ['Conta', 'Serviço e números', 'Nome e teste'];
function Assistente({ onFim, primeiro }: { onFim: (ok: boolean) => void; primeiro: boolean }) {
  const [passo, setPasso] = useState(0), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  const [ac, setAc] = useState(''), [tk, setTk] = useState(''), [conta, setConta] = useState<{ nome: string; tipo: string } | null>(null);
  const [servicos, setServicos] = useState<{ sid: string; nome: string }[]>([]), [mg, setMg] = useState(''), [pool, setPool] = useState<Pool | null>(null);
  const [nome, setNome] = useState(''), [testes, setTestes] = useState(''), [principal, setPrincipal] = useState(primeiro);
  const vai = async (fn: () => Promise<void>) => { setOcupado(true); setErro(null); try { await fn(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } setOcupado(false); };
  return (
    <div className="card bc-wiz" style={{ marginTop: 10 }}>
      <ol className="row" style={{ listStyle: 'none', padding: 0, margin: '0 0 8px', gap: 12 }}>{PASSOS.map((p, i) => <li key={p} className={i === passo ? '' : 'muted'} style={i === passo ? { color: 'var(--gold)' } : undefined}>{i + 1}. {p}</li>)}</ol>
      {passo === 0 && (<>
        <p className="note">Abra o <a href="https://console.twilio.com" target="_blank" rel="noreferrer">Console da Twilio</a>. Na página inicial, no quadro <b>Account Info</b>, estão o Account SID (começa com AC) e o Auth Token (clique em “Show”).</p>
        <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="w-ac">Account SID</label><input id="w-ac" value={ac} onChange={(e) => setAc(e.target.value.trim())} placeholder="AC..." autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" /></div>
          <div className="f" style={{ flex: 1 }}><label htmlFor="w-tk">Auth Token</label><input id="w-tk" type="text" style={{ WebkitTextSecurity: 'disc' } as CSSProperties} spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" value={tk} onChange={(e) => setTk(e.target.value.trim())} autoComplete="off" /></div></div>
        <div className="row"><button className="sm pri" disabled={ocupado || !ac || !tk} onClick={() => vai(async () => { const j = await api<{ conta: { nome: string; tipo: string }; servicos: { sid: string; nome: string }[] }>('/api/remetentes/verificar', { method: 'POST', body: { accountSid: ac, authToken: tk } }); setConta(j.conta); setServicos(j.servicos); setMg(j.servicos[0]?.sid ?? ''); setPasso(1); })}>{ocupado ? 'Verificando…' : 'Verificar conta'}</button><button className="sm" onClick={() => onFim(false)}>Cancelar</button></div>
      </>)}
      {passo === 1 && (<>
        <p className="ok note">Conta “{conta?.nome}” encontrada{conta?.tipo === 'Trial' ? ' (conta de teste: RCS no Brasil exige conta paga)' : ''}.</p>
        {servicos.length ? (<div className="f"><label htmlFor="w-mg">Messaging Service</label>
          <select id="w-mg" value={mg} onChange={(e) => { setMg(e.target.value); setPool(null); }}>{servicos.map((x) => <option key={x.sid} value={x.sid}>{x.nome} · {x.sid.slice(0, 10)}…</option>)}</select></div>)
          : <p className="rC note">Esta conta não tem Messaging Service. No Console, vá em Messaging › Services › “Create Messaging Service”, coloque o seu número de SMS em “Sender Pool” e volte aqui.</p>}
        <p className="note">O número de SMS e, depois de aprovado, o remetente RCS ficam no “Sender Pool” desse serviço.</p>
        {pool && (<div className="note"><p style={{ margin: '4px 0' }}>SMS: {pool.pool.sms.join(', ') || 'nenhum'} · RCS: {pool.pool.rcs.map((x) => x.replace('rcs:', '')).join(', ') || 'ainda não'}</p>
          {pool.avisos.map((a) => <p key={a} className="rC" style={{ margin: '2px 0' }}>! {a}</p>)}</div>)}
        <div className="row"><button className="sm" onClick={() => setPasso(0)}>Voltar</button>
          {!pool ? <button className="sm pri" disabled={ocupado || !mg} onClick={() => vai(async () => { const p = await api<Pool>('/api/remetentes/verificar', { method: 'POST', body: { accountSid: ac, authToken: tk, messagingServiceSid: mg } }); setPool(p); setNome(p.servico); })}>{ocupado ? 'Lendo…' : 'Ler números do serviço'}</button>
            : <button className="sm pri" onClick={() => setPasso(2)}>Continuar</button>}
          <button className="sm" onClick={() => vai(async () => { const j = await api<{ servicos: { sid: string; nome: string }[] }>('/api/remetentes/verificar', { method: 'POST', body: { accountSid: ac, authToken: tk } }); setServicos(j.servicos); })} disabled={ocupado}>Recarregar lista</button></div>
      </>)}
      {passo === 2 && (<>
        <div className="f"><label htmlFor="w-nome">Nome do remetente (só para você reconhecer)</label><input id="w-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: NEXO MT" /></div>
        <div className="f"><label htmlFor="w-test">Celulares de teste (até 5, de quem autorizou receber)</label><input id="w-test" value={testes} onChange={(e) => setTestes(e.target.value)} placeholder="+55 65 99999-0000" /></div>
        <label className="muted row"><input type="checkbox" checked={principal} onChange={(e) => setPrincipal(e.target.checked)} style={{ minHeight: 0 }} /> Usar como remetente principal</label>
        <div className="row" style={{ marginTop: 6 }}><button className="sm" onClick={() => setPasso(1)}>Voltar</button>
          <button className="sm pri" disabled={ocupado} onClick={() => vai(async () => { await api('/api/remetentes', { method: 'POST', body: { accountSid: ac, authToken: tk, messagingServiceSid: mg, nome, testNumbers: testes, principal } }); onFim(true); })}>{ocupado ? 'Salvando…' : 'Salvar remetente'}</button></div>
      </>)}
      {erro && <p className="rD note" role="alert">{erro}</p>}
    </div>
  );
}
