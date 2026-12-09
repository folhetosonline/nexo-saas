'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Dossie } from '@/lib/agrotech/types';
import { ChuvaMensal, ChuvaSafras, NdviChart, Produtividade, TEMA_APP as T } from '@/features/agrotech/charts';
import { Markdown } from '@/features/agrotech/Markdown';

type Conta = { id: string; name: string; areaHa: number | null; culture: string | null; local: string };
const n = (x: number | null | undefined, d = 0) => (x == null ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d }));

export function AgrotechView({ contas, sel }: { contas: Conta[]; sel: string }) {
  const router = useRouter();
  const [d, setD] = useState<Dossie | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [exemplo, setExemplo] = useState(false);
  const [texto, setTexto] = useState('');
  const [analisando, setAnalisando] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const conta = contas.find((c) => c.id === sel)!;

  async function carregar(opts: { forcar?: boolean; exemplo?: boolean } = {}) {
    setCarregando(true); setErro(null); setTexto('');
    const q = new URLSearchParams(); if (opts.forcar) q.set('forcar', '1'); if (opts.exemplo) q.set('exemplo', '1');
    try {
      const r = await fetch(`/api/agrotech/${sel}?${q}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `erro ${r.status}`);
      setD(j.dossier); setExemplo(!!opts.exemplo); if (j.analysis) setTexto(j.analysis);
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); setD(null); }
    finally { setCarregando(false); }
  }

  async function analisar() {
    ctl.current?.abort(); ctl.current = new AbortController();
    setAnalisando(true); setTexto('');
    try {
      const r = await fetch(`/api/agrotech/${sel}/analise${exemplo ? '?exemplo=1' : ''}`, { method: 'POST', signal: ctl.current.signal });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error ?? `erro ${r.status}`); }
      const rd = r.body.getReader(), dec = new TextDecoder();
      for (;;) { const { done, value } = await rd.read(); if (done) break; setTexto((t) => t + dec.decode(value, { stream: true })); }
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setTexto(`_Falha na análise: ${e instanceof Error ? e.message : String(e)}_`); }
    finally { setAnalisando(false); }
  }

  useEffect(() => { void carregar(); return () => ctl.current?.abort(); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const fechadas = d?.safras.filter((s) => !s.parcial) ?? [];
  const atual = d?.safras.find((s) => s.parcial);
  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <label htmlFor="ag-conta" className="muted">Produtor</label>
          <select id="ag-conta" value={sel} onChange={(e) => router.push(`/agrotech?c=${e.target.value}`)}>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.local}</option>)}
          </select>
        </div>
        <div className="row">
          <button className="sm" onClick={() => carregar({ forcar: true })} disabled={carregando}>Consultar as fontes de novo</button>
          <button className="sm" onClick={() => carregar({ exemplo: !exemplo })} disabled={carregando}>{exemplo ? 'Voltar aos dados reais' : 'Ver com séries de exemplo'}</button>
        </div>
      </div>

      {carregando && <div className="card" role="status"><b>Consultando as fontes…</b><p className="muted">NASA POWER, MODIS ou Sentinel-2 e IBGE PAM, seis anos de cada. A primeira consulta leva até um minuto; as seguintes usam o dossiê salvo por 3 dias.</p></div>}
      {erro && <div className="warn" role="alert">Não foi possível montar o dossiê: {erro}. <button className="sm" onClick={() => carregar({ exemplo: true })}>Abrir com séries de exemplo</button></div>}

      {d && !carregando && <>
        {d.exemplo && <div className="warn">Modo demonstração: séries de exemplo com a forma do clima de MT, não são medições da fazenda.</div>}
        <div className="grid g4">
          <div className="card kpi hi"><span>Score Agrotech</span><b>{d.score.total}</b><small>0 a 100, maior é mais estável</small></div>
          <div className="card kpi"><span>Histórico analisado</span><b>{n(d.periodo.anos, 1)} anos</b><small>{fechadas.length} safras completas{atual ? ` + ${atual.safra} em curso` : ''}</small></div>
          <div className="card kpi"><span>Soja no município (média)</span><b>{n(d.medias.produtividadeSoja, 1)}</b><small>sc/ha · IBGE PAM</small></div>
          <div className="card kpi"><span>{d.estimativaAtual ? `Estimativa ${d.estimativaAtual.safra}` : 'Vigor médio de pico'}</span><b>{d.estimativaAtual ? n(d.estimativaAtual.scHa, 1) : n(d.medias.ndviPico, 2)}</b><small>{d.estimativaAtual ? 'sc/ha pelo NDVI de pico' : 'NDVI'}</small></div>
        </div>

        {d.alertas.length > 0 && <div className="card"><h2>Alertas</h2><ul style={{ margin: 0, paddingLeft: 18 }}>{d.alertas.map((a, i) => <li key={i} style={{ color: a.nivel === 'alto' ? 'var(--red)' : a.nivel === 'medio' ? 'var(--gold)' : 'var(--soft)' }}><span style={{ color: 'var(--ink)' }}>{a.texto}</span></li>)}</ul></div>}

        <div className="card"><h2>Vigor da lavoura (NDVI) safra a safra</h2><NdviChart d={d} t={T} /><p className="note">Ponto dourado: pico de cada safra. Vermelho: pico 0,05 abaixo da média. Fonte: {d.exemplo ? 'série de exemplo' : d.fontes.find((f) => (f.id === 'sentinel' || f.id === 'modis') && f.ok)?.nome ?? 'sem satélite'}.</p></div>

        <div className="grid g2e">
          <div className="card"><h2>Chuva de outubro a março</h2><ChuvaSafras safras={d.safras} media={d.medias.chuvaMm} t={T} /><p className="note">Vermelho: safra com 15 dias ou mais sem chuva útil entre dez e fev. * safra em curso.</p></div>
          <div className="card"><h2>Produtividade de soja</h2><Produtividade d={d} t={T} /><p className="note">{d.modelo ? `Ajuste com ${d.modelo.pares} safras: sc/ha = ${n(d.modelo.a, 1)} + ${n(d.modelo.b, 1)} × NDVI de pico (r = ${n(d.modelo.r, 2)}).` : 'Sem safras suficientes para ligar NDVI e produtividade.'} O IBGE mede o município inteiro.</p></div>
        </div>

        <div className="grid g2e">
          <div className="card"><h2>Chuva nos últimos 12 meses</h2><ChuvaMensal d={d} t={T} /><p className="note">Traço: normal do próprio histórico. Vermelho: mês chuvoso com menos de 60% da normal.</p></div>
          <div className="card"><h2>Como o score se forma</h2>{d.score.componentes.map((c) => <div className="bar" key={c.id}><span>{c.rotulo}</span><div className="tr"><i style={{ width: `${Math.max(1, c.valor)}%`, background: c.valor < 55 ? 'var(--red)' : undefined }} /></div><b>{c.valor}</b></div>)}<p className="note">{d.score.componentes.map((c) => `${c.rotulo} (${c.peso}%): ${c.leitura}`).join(' · ')}</p></div>
        </div>

        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}><h2 style={{ margin: 0 }}>Parecer do Agrotech</h2>
            <button className="pri" onClick={analisar} disabled={analisando}>{analisando ? 'Analisando…' : texto ? 'Gerar de novo' : 'Gerar parecer com IA'}</button></div>
          {texto ? <Markdown text={texto} className="md" /> : <p className="muted">O Agrotech lê o dossiê de {conta.name} e escreve o parecer para a visita e o comitê de crédito: histórico, riscos da próxima safra, capacidade de pagamento e o que confirmar em campo.</p>}
        </div>

        <div className="card"><h2>Fontes consultadas</h2>
          <div className="scroll"><table><thead><tr><th>Fonte</th><th>Chave</th><th>Situação</th><th className="n">Registros</th><th>Período</th></tr></thead>
            <tbody>{d.fontes.map((f) => <tr key={f.id}><td><a href={f.url} target="_blank" rel="noreferrer">{f.nome}</a></td><td>{f.chave ? 'gratuita, exige cadastro' : 'não precisa'}</td><td className={f.ok ? 'ok' : 'revisar'}>{d.exemplo ? 'exemplo' : f.ok ? 'ok' : f.erro}</td><td className="n">{n(f.registros)}</td><td>{f.periodo ?? '—'}</td></tr>)}</tbody></table></div>
          <p className="note">Local: {d.local.nome} · {n(d.local.lat, 4)}, {n(d.local.lon, 4)} · gerado em {new Date(d.geradoEm).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' })}. API: GET /api/v1/agrotech/{'{conta}'}.</p>
        </div>
      </>}
    </div>
  );
}
