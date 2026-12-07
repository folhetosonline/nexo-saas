'use client';
import { useMemo, useState } from 'react';
import { CONSORCIO_PADRAO, simularConsorcio, type ConsorcioInput } from '@/lib/engines/consorcio';

const F: [keyof ConsorcioInput, string, number, number, number, (v: number) => string][] = [
  ['carta', 'Valor da carta', 200000, 5000000, 50000, (v) => brl(v)],
  ['ondas', 'Ondas (uma por ano)', 1, 5, 1, (v) => String(v)],
  ['prazoMeses', 'Prazo do grupo', 60, 200, 10, (v) => `${v} meses`],
  ['taxaAdm', 'Taxa de administração', 10, 25, 0.5, (v) => `${v}%`],
  ['fundoReserva', 'Fundo de reserva', 0, 5, 0.5, (v) => `${v}%`],
  ['precoSaca', 'Soja (R$/saca)', 90, 200, 1, (v) => `R$ ${v}`],
  ['margemScHa', 'Margem livre (sc/ha)', 8, 30, 1, (v) => `${v} sc/ha`],
  ['jurosComparado', 'Juros do financiamento', 6, 20, 0.5, (v) => `${v}% a.a.`],
  ['anosComparado', 'Prazo do financiamento', 3, 12, 1, (v) => `${v} anos`],
];
function brl(v: number) { return v >= 1e6 ? `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} Mi` : `R$ ${Math.round(v / 1e3).toLocaleString('pt-BR')} mil`; }

export function Simulator({ accounts, accountId, save }: { accounts: { id: string; name: string; areaHa: number | null }[]; accountId?: string; save: (f: FormData) => Promise<void> }) {
  const [p, setP] = useState<ConsorcioInput>(CONSORCIO_PADRAO);
  const [acc, setAcc] = useState(accountId ?? '');
  const area = accounts.find((a) => a.id === acc)?.areaHa ?? undefined;
  const r = useMemo(() => simularConsorcio({ ...p, areaHa: area }), [p, area]);
  const mx = Math.max(r.esforcoHaAno.consorcio, r.esforcoHaAno.financiamento);
  return (
    <form action={save} className="grid gside">
      <div className="card">
        {F.map(([k, l, mn, mxx, st, fmt]) => <div className="f" key={k}><label htmlFor={k} style={{ display: 'flex', justifyContent: 'space-between' }}>{l}<b style={{ color: 'var(--ink)' }}>{fmt(p[k] as number)}</b></label>
          <input id={k} name={k} type="range" min={mn} max={mxx} step={st} value={p[k] as number} onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })} style={{ padding: 0, accentColor: 'var(--gold)' }} /></div>)}
        <button type="button" className="sm" onClick={() => setP(CONSORCIO_PADRAO)}>Premissas da planilha</button>
      </div>
      <div className="grid" style={{ alignContent: 'start' }}>
        <div className="grid g4">
          <div className="card kpi hi"><span>Parcela por carta</span><b>{brl(r.parcelaMensal)}</b><small>{brl(r.parcelaAnual)}/ano</small></div>
          <div className="card kpi"><span>Pico com {p.ondas} ondas</span><b>{brl(r.picoMensal)}</b><small>por mês</small></div>
          <div className="card kpi"><span>Custo do consórcio</span><b>{brl(r.custoTotalConsorcio)}</b><small>fundo de reserva devolvido</small></div>
          <div className="card kpi"><span>Custo financiado</span><b>{brl(r.custoTotalFinanciamento)}</b><small>Price a {p.jurosComparado}% a.a.</small></div>
        </div>
        <div className="card">
          <h2>Esforço: hectares de soja por ano para pagar (média dos anos 1 a 6)</h2>
          {[['Consórcio em Ondas', r.esforcoHaAno.consorcio, 'var(--gold)'], [`Financiamento ${p.jurosComparado}%`, r.esforcoHaAno.financiamento, 'var(--blue)']].map(([l, v, c]) =>
            <div className="bar" key={l as string} style={{ gridTemplateColumns: 'minmax(120px,200px) minmax(0,1fr) max-content' }}><span>{l}</span><div className="tr" style={{ height: 26 }}><i style={{ width: `${((v as number) / mx) * 100}%`, background: c as string }} /></div><b>{(v as number).toLocaleString('pt-BR')} ha</b></div>)}
          <p className="muted">{Math.round(r.reducaoEsforco * 100)}% menos esforço. {r.picoSobreArea != null && `No pico, ${(r.picoSobreArea * 100).toFixed(1)}% da área da conta.`} Receita NEXO: originação {brl(r.receitaNexo.originacao3pct)} + SaaS R$ 450/mês.</p>
          <div className="scroll"><table><thead><tr><th>Ano</th>{r.desembolsoAnual.consorcio.map((_, i) => <th key={i} className="n">{i + 1}</th>)}</tr></thead><tbody>
            <tr><td>Consórcio</td>{r.desembolsoAnual.consorcio.map((v, i) => <td key={i} className="n">{brl(v)}</td>)}</tr>
            <tr><td>Financiamento</td>{r.desembolsoAnual.financiamento.map((v, i) => <td key={i} className="n">{brl(v)}</td>)}</tr></tbody></table></div>
          <div className="warn">A contemplação depende de sorteio ou lance; a NEXO sincroniza os lances com a colheita. Valores em moeda constante (Res. BCB nº 285).</div>
          <div className="row"><select name="accountId" value={acc} onChange={(e) => setAcc(e.target.value)} aria-label="Conta"><option value="">Sem conta vinculada</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <input type="hidden" name="areaHa" value={area ?? ''} /><button className="pri">{acc ? 'Salvar e aplicar à oportunidade' : 'Salvar simulação'}</button></div>
        </div>
      </div>
    </form>
  );
}
