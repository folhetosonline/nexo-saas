'use client';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { CAMPOS, acharCabecalho, lerCsv, mapear, normalizar, type LinhaContato, type Mapa } from '@/lib/contatos/planilha';
import { tipoDoSetor } from '@/lib/contatos/classificar';
import { CATEGORIAS_CONTA, TIPOS_CONTA } from '@/lib/modulos';

const LOTE = 1000;
const n = (v: number) => v.toLocaleString('pt-BR');
type Soma = { novos: number; atualizados: number; repetidos: number; empresas: number };
type Estado = { fase: 'pronto' } | { fase: 'enviando'; feitos: number } | { fase: 'fim'; soma: Soma } | { fase: 'erro'; msg: string; feitos: number };

export function Importador() {
  const [arq, setArq] = useState<{ nome: string; cab: string[]; linhas: string[][] } | null>(null);
  const [mapa, setMapa] = useState<Mapa>({}), [origem, setOrigem] = useState(''), [aviso, setAviso] = useState(''), [est, setEst] = useState<Estado>({ fase: 'pronto' });
  const soma = useRef<Soma>({ novos: 0, atualizados: 0, repetidos: 0, empresas: 0 });
  const contatos = useMemo(() => (arq ? arq.linhas.map((l) => normalizar(l, mapa)).filter((x): x is LinhaContato => !!x) : []), [arq, mapa]);
  const porTipo = useMemo(() => { const m = new Map<string, number>(); for (const c of contatos) { const t = tipoDoSetor(c.setor); m.set(t, (m.get(t) ?? 0) + 1); } return m; }, [contatos]);
  const enviando = est.fase === 'enviando';

  const abrir = async (f: File | undefined) => {
    setAviso(''); setEst({ fase: 'pronto' }); setArq(null); soma.current = { novos: 0, atualizados: 0, repetidos: 0, empresas: 0 };
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) { setAviso('Este arquivo é do Excel. Salve como CSV e escolha o novo arquivo.'); return; }
    const buf = await f.arrayBuffer();
    let texto: string;
    try { texto = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { texto = new TextDecoder('windows-1252').decode(buf); }
    const todas = lerCsv(texto), h = acharCabecalho(todas), cab = todas[h] ?? [], m = mapear(cab);
    if (todas.length <= h + 1) { setAviso('O arquivo não tem linhas de contato depois do cabeçalho.'); return; }
    setArq({ nome: f.name, cab, linhas: todas.slice(h + 1) }); setMapa(m); setOrigem((o) => o || `Planilha ${f.name.replace(/\.csv$/i, '')}`);
  };
  const enviar = async (de = 0) => {
    for (let i = de; i < contatos.length; i += LOTE) {
      setEst({ fase: 'enviando', feitos: i });
      let msg = '';
      try {
        const r = await fetch('/api/contatos/importar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origem, linhas: contatos.slice(i, i + LOTE) }) });
        const j = await r.json().catch(() => ({ error: `Erro ${r.status}` }));
        if (r.ok) for (const k of Object.keys(soma.current) as (keyof Soma)[]) soma.current[k] += j[k]; else msg = j.error;
      } catch { msg = 'A conexão caiu.'; }
      if (msg) { setEst({ fase: 'erro', msg, feitos: i }); return; }
    }
    setEst({ fase: 'fim', soma: { ...soma.current } });
  };

  if (est.fase === 'fim') return (
    <div className="card" role="status"><h2>{n(est.soma.novos + est.soma.atualizados)} contatos na base</h2>
      <p className="muted">{n(est.soma.novos)} novos, {n(est.soma.atualizados)} atualizados e {n(est.soma.empresas)} empresas criadas.{est.soma.repetidos > 0 && ` ${n(est.soma.repetidos)} linhas repetidas foram unidas.`}</p>
      <div className="row"><Link className="btn pri" href="/contatos">Ver a base</Link><button onClick={() => { setArq(null); setEst({ fase: 'pronto' }); setOrigem(''); }}>Importar outra planilha</button></div></div>
  );
  return (
    <div className="grid" style={{ maxWidth: 980 }}>
      <div className="card">
        <div className="f"><label htmlFor="arquivo">Planilha em CSV</label><input id="arquivo" type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" disabled={enviando} onChange={(e) => abrir(e.target.files?.[0])} style={{ padding: 8 }} /></div>
        <p className="muted">No Google Planilhas: Arquivo, Fazer download, Valores separados por vírgula (.csv). A exportação de conexões do LinkedIn também funciona.</p>
        {aviso && <p className="rD" role="alert">{aviso}</p>}
      </div>
      {arq && <>
        <div className="card"><h2>{n(contatos.length)} contatos em {arq.nome}</h2>
          {arq.linhas.length > contatos.length && <p className="muted">{n(arq.linhas.length - contatos.length)} linhas sem nome ficam de fora.</p>}
          <p className="muted">Confira qual coluna alimenta cada campo.</p>
          <div className="mapa">{CAMPOS.map(([c, l]) => <div className="f" key={c}><label htmlFor={`m-${c}`}>{l}</label>
            <select id={`m-${c}`} value={mapa[c] ?? ''} disabled={enviando} onChange={(e) => setMapa({ ...mapa, [c]: e.target.value === '' ? undefined : Number(e.target.value) })}><option value="">Não importar</option>{arq.cab.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}</select></div>)}</div>
        </div>
        <div className="card"><h2>Como fica na base</h2>
          <div className="row">{TIPOS_CONTA.filter((t) => porTipo.get(t)).map((t) => <span className="pill" key={t}>{CATEGORIAS_CONTA[t].nome}: {n(porTipo.get(t)!)}</span>)}</div>
          <div className="scroll"><table><thead><tr><th>Nome</th><th>Cargo</th><th>Empresa</th><th>Setor</th><th>UF</th></tr></thead><tbody>
            {contatos.slice(0, 5).map((c, i) => <tr key={i}><td>{c.nome}</td><td>{c.cargo ?? '—'}</td><td>{c.empresa ?? '—'}</td><td>{c.setor ?? 'Não classificado'}</td><td>{c.uf ?? '—'}</td></tr>)}</tbody></table></div>
        </div>
        <div className="card">
          <div className="f"><label htmlFor="origem">Origem do dado (LGPD)</label><input id="origem" value={origem} disabled={enviando} onChange={(e) => setOrigem(e.target.value)} maxLength={120} /></div>
          <p className="muted">Ninguém entra com autorização de WhatsApp ou SMS: isso só é marcado quando a pessoa autorizar. Importar o mesmo arquivo de novo atualiza os contatos, sem duplicar.</p>
          {enviando && <div role="status"><progress value={est.feitos} max={contatos.length} style={{ width: '100%' }} aria-label="Progresso da importação" /><p className="muted">{n(est.feitos)} de {n(contatos.length)} enviados. Mantenha esta página aberta.</p></div>}
          {est.fase === 'erro' && <p className="rD" role="alert">{est.msg} {n(est.feitos)} de {n(contatos.length)} já foram salvos.</p>}
          <button className="pri" disabled={enviando || !contatos.length || origem.trim().length < 3} onClick={() => enviar(est.fase === 'erro' ? est.feitos : 0)}>{enviando ? 'Importando…' : est.fase === 'erro' ? 'Continuar de onde parou' : `Importar ${n(contatos.length)} contatos`}</button>
        </div>
      </>}
    </div>
  );
}
