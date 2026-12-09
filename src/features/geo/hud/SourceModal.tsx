'use client';
import { useEffect, useMemo, useState } from 'react';
import { X, Database, Scale, TrendingUp } from 'lucide-react';
import { demoStory } from '@/lib/demo-story';
import { CONSORCIO_PADRAO, simularConsorcio } from '@/lib/engines/consorcio';
import { DEMO_INSTITUTIONS, DEMO_SIGNALS } from '@/lib/demo-data';
import { set, useStore } from '../store';
import { useAgrotech } from './agrotech';

export type SourceKey = 'agrosense' | 'listening' | 'sentinel' | 'agrotech' | 'consorcio' | 'distribuicao';

/** Endpoints reais dos conectores do SaaS (src/lib/connectors). Na demo, os valores vêm do seed de exemplo. */
const SOURCES: Record<SourceKey, { name: string; calls: string[]; what: string }> = {
  agrosense: { name: 'Agro-Sense · 6 fontes públicas', what: 'Índice regional por município, 0 a 100, com pesos por instituição.', calls: [
    'GET api-comexstat.mdic.gov.br/cities  · exportação por município',
    'GET olinda.bcb.gov.br/…/SICOR/v2/odata/CusteioInvestimento…  · crédito rural contratado',
    'GET api.bcb.gov.br/dados/serie/bcdata.sgs.21148 | 21136  · inadimplência rural PF/PJ',
    'POST sh.dataspace.copernicus.eu/api/v1/statistics  · NDVI Sentinel-2',
    'GET archive-api.open-meteo.com/v1/archive  · chuva e temperatura ERA5',
    'POST api-publica.datajud.cnj.jus.br  · classes 129 (RJ) e 12154 (execução)'] },
  listening: { name: 'Social Listening', what: 'Posts públicos agrupados por tema, sentimento e engajamento.', calls: [
    'GET canalrural.com.br/feed · agrolink.com.br/rss · cnabrasil.org.br/rss',
    'GET googleapis.com/youtube/v3/search + commentThreads',
    'GET oauth.reddit.com/search',
    'LinkedIn: só a página da própria empresa (Community Management API), sem raspagem'] },
  sentinel: { name: 'Copernicus Sentinel-2 L2A', what: 'NDVI por talhão a cada passagem (~5 dias), nuvem filtrada.', calls: [
    'POST identity.dataspace.copernicus.eu/…/token  · OAuth client credentials',
    'POST sh.dataspace.copernicus.eu/api/v1/statistics  · evalscript NDVI, 10 m',
    'GET servicodados.ibge.gov.br/api/v1/localidades/municipios  · malha municipal'] },
  agrotech: { name: 'Agrotech · satélite, lavoura e clima (5+ anos)', what: 'Clima diário, NDVI por safra e produtividade oficial viram um score e um parecer escrito pelo Claude. Sem chave: NASA POWER, Open-Meteo, MODIS e IBGE. Com chave gratuita: Sentinel-2.', calls: [
    'GET power.larc.nasa.gov/api/temporal/daily/point  · chuva, temperatura e radiação desde 2020',
    'GET modis.ornl.gov/rst/api/v1/MOD13Q1/subset  · NDVI 250 m a cada 16 dias',
    'POST sh.dataspace.copernicus.eu/api/v1/statistics  · NDVI 10 m da fazenda (com chave)',
    'GET apisidra.ibge.gov.br/values/t/1612  · produtividade de soja e milho do município',
    'POST /api/agrotech/{conta}/analise  · parecer do Claude em streaming'] },
  consorcio: { name: 'Motor Consórcio em Ondas', what: 'Parcela = carta × (1 + adm + fundo de reserva) ÷ prazo. Moeda constante (Res. BCB 285).', calls: [
    'POST /api/v1/consorcio  · mesma rota da tela Consórcio',
    'GET api.bcb.gov.br/dados/serie/bcdata.sgs.432  · Selic meta (referência de juros)'] },
  distribuicao: { name: 'CRM NEXO · rede de distribuição', what: 'Instituições, produtores e cadências de SDR com IA.', calls: [
    'GET /api/v1/accounts?type=instituicao',
    'GET /api/v1/opportunities?stage=proposta,qualificada',
    'POST webhooks de saída: opportunity.stage_changed → CRM do parceiro'] },
};

const mi = (v: number) => `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
const n1 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Sensibilidade: o custo do consórcio não muda com a Selic; o do financiamento muda. */
function useSensitivity() {
  return useMemo(() => [10.5, 12.5, 14.5, 16.5].map((j) => {
    const r = simularConsorcio({ ...CONSORCIO_PADRAO, jurosComparado: j });
    return { j, fin: r.custoTotalFinanciamento, cons: r.custoTotalConsorcio, haF: r.esforcoHaAno.financiamento, haC: r.esforcoHaAno.consorcio };
  }), []);
}

function AgrotechDataset() {
  const { d, status } = useAgrotech();
  if (!d) return <div className="text-xs text-fg-3">Consultando as fontes…</div>;
  const n0 = (x: number | null) => (x == null ? '—' : x.toLocaleString('pt-BR'));
  return (
    <div>
      <table className="w-full text-left text-xs"><thead className="font-mono text-[10px] text-fg-3"><tr><th className="py-1">SAFRA</th><th className="pl-2 text-right">CHUVA</th><th className="pl-2 text-right">VERANICO</th><th className="pl-2 text-right">≥35 °C</th><th className="pl-2 text-right">NDVI</th><th className="pl-2 text-right">SOJA</th></tr></thead>
        <tbody className="num">{d.safras.map((s) => <tr key={s.safra} className={`border-t border-line ${s.veranicoMax >= 15 ? 'text-danger' : 'text-fg-2'}`}><td className="py-1">{s.safra}{s.parcial ? ' (em curso)' : ''}</td><td className="pl-2 text-right">{n0(s.chuvaMm)} mm</td><td className="pl-2 text-right">{s.veranicoMax} d</td><td className="pl-2 text-right">{s.diasCalor} d</td><td className="pl-2 text-right">{s.ndviPico == null ? '—' : s.ndviPico.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td className="pl-2 text-right">{s.produtividadeSoja == null ? (d.estimativaAtual?.safra === s.safra ? `${n1(d.estimativaAtual.scHa)} est.` : '—') : `${n1(s.produtividadeSoja)} sc/ha`}</td></tr>)}</tbody></table>
      <p className="mt-2 text-2xs text-fg-3">Chuva de out a mar; veranico = maior sequência sem chuva útil entre dez e fev; NDVI de pico da safra; soja do município no IBGE. {status === 'real' ? `Fontes: ${d.fontes.filter((f) => f.ok).map((f) => f.nome).join(' · ')}.` : 'Séries de exemplo com a forma do clima de MT. No app, vêm de NASA POWER, MODIS ou Sentinel-2 e IBGE PAM.'} Score {d.score.total}/100.</p>
    </div>
  );
}

function Dataset({ k }: { k: SourceKey }) {
  const s = useMemo(() => demoStory(), []);
  if (k === 'agrosense') return (
    <table className="w-full text-left text-xs"><thead className="font-mono text-[10px] text-fg-3"><tr><th className="py-1">MUNICÍPIO</th>{s.dimensions.map((d) => <th key={d.id} className="text-right">{d.id.toUpperCase()}</th>)}<th className="text-right">ÍNDICE</th></tr></thead>
      <tbody className="num">{s.ranking.map((r) => <tr key={r.ibge} className={`border-t border-line ${r.ibge === s.aurora.ibge ? 'text-accent' : 'text-fg-2'}`}><td className="py-1">{r.name}/{r.uf}</td>{s.dimensions.map((d) => <td key={d.id} className="text-right">{r.idx[d.id]}</td>)}<td className="text-right font-semibold">{n1(r.score)} {r.rating}</td></tr>)}</tbody></table>);
  if (k === 'listening') return (
    <ul className="space-y-1.5 text-xs">{DEMO_SIGNALS.map(([c, body, topic, com, sent], i) => <li key={i} className="flex gap-2 border-t border-line pt-1.5"><span className="w-14 shrink-0 font-mono text-[10px] uppercase text-fg-3">{c}</span><span className="flex-1 text-fg-2">{body}<span className="text-fg-3"> · {topic}</span></span><span className={`num shrink-0 ${sent === 'negativo' ? 'text-danger' : sent === 'positivo' ? 'text-accent' : 'text-warn'}`}>{com}</span></li>)}</ul>);
  if (k === 'agrotech') return <AgrotechDataset />;
  if (k === 'sentinel') { const a = s.aurora; return <div className="text-xs text-fg-2">Santa Aurora: {a.areaHa.toLocaleString('pt-BR')} ha mapeados, NDVI convertido em <b className="text-fg">{a.own.ndvi}/100</b> (0,20 → 0; 0,85 → 100). É esse número que vai para a conta no CRM e para o score do produtor ({n1(a.score)}, {a.rating}).</div>; }
  if (k === 'consorcio') { const c = s.consorcio, p = s.premissas; return <div className="grid grid-cols-3 gap-2 text-xs">{[['Carta', mi(p.carta)], ['Ondas', String(p.ondas)], ['Prazo', `${p.prazoMeses} meses`], ['Adm. + FR', `${p.taxaAdm}% + ${p.fundoReserva}%`], ['Parcela', `R$ ${c.parcelaMensal.toLocaleString('pt-BR')}`], ['Soja', `R$ ${p.precoSaca}/sc`]].map(([k2, v]) => <div key={k2} className="rounded-md border border-line px-2 py-1"><div className="text-[10px] text-fg-3">{k2}</div><div className="num font-semibold">{v}</div></div>)}</div>; }
  const carteira = DEMO_INSTITUTIONS.reduce((t, i) => t + i[2], 0);
  return (
    <div className="text-xs text-fg-2">
      <ul className="space-y-1">{DEMO_INSTITUTIONS.map(([n, , pm, st]) => <li key={n} className="flex border-t border-line pt-1"><span className="flex-1">{n}</span><span className="num">R$ {pm.toLocaleString('pt-BR')} mi carteira rural · {st}</span></li>)}</ul>
      <p className="mt-2">Carteira rural somada dos parceiros de exemplo: <b className="text-fg">R$ {carteira.toLocaleString('pt-BR')} mi</b>. Pipeline de produtores: <b className="text-fg">{mi(s.pipeline)}</b>, com {s.producers.length} contas e fit ICP médio de {Math.round(s.producers.reduce((t, p) => t + p.fit, 0) / s.producers.length)}.</p>
    </div>
  );
}

/** Modal "consulta à fonte": mostra de onde vem o número e, sempre, consórcio × financiamento e a imprevisibilidade. */
export function SourceModal() {
  const k = useStore((s) => s.source) as SourceKey | null;
  const [phase, setPhase] = useState(0);
  const sens = useSensitivity();
  const ag = useAgrotech();
  const story = useMemo(() => demoStory(), []);
  useEffect(() => {
    if (!k) return; setPhase(0);
    const src = SOURCES[k]; const ts = src.calls.map((_, i) => setTimeout(() => setPhase(i + 1), 220 + i * 230));
    return () => ts.forEach(clearTimeout);
  }, [k]);
  if (!k) return null;
  const src = SOURCES[k], done = phase >= src.calls.length;
  const rj = DEMO_SIGNALS.filter(([, , t]) => t.includes('recuperação')).reduce((t, x) => t + x[3], 0);
  const juris = story.ranking.map((r) => r.idx.jur), jmin = Math.min(...juris), jmax = Math.max(...juris);
  const maxFin = Math.max(...sens.map((x) => x.fin));
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/55 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) set({ source: null }); }}>
      <div className="hud geo-rise !bg-surface ![backdrop-filter:none] max-h-[92vh] w-[min(880px,96vw)] overflow-y-auto" role="dialog" aria-modal="true" aria-label={`Consulta: ${src.name}`}>
        <header className="flex items-start gap-3 border-b border-line px-5 py-4">
          <Database size={18} className="mt-0.5 text-accent" />
          <div className="flex-1"><div className="font-mono text-[11px] tracking-wide text-fg-3">CONSULTA À FONTE</div><h2 className="text-[17px] font-semibold">{src.name}</h2><p className="text-xs text-fg-2">{src.what}</p></div>
          <button className="ctl px-2" aria-label="Fechar (Esc)" onClick={() => set({ source: null })}><X size={16} /></button>
        </header>
        <div className="grid gap-4 p-5 md:grid-cols-[1.1fr_1fr]">
          <section>
            <div className="rounded-lg border border-line bg-black/40 p-3 font-mono text-[11px] leading-relaxed">
              {src.calls.map((c, i) => <div key={c} className={i < phase ? 'text-fg-2' : 'text-fg-3/40'}>{i < phase ? <span className="text-accent">✓ </span> : <span>· </span>}{c}</div>)}
              <div className={done ? 'mt-1 text-accent' : 'mt-1 text-warn geo-blink'}>{done ? `OK · ${src.calls.length} chamadas · ${k === 'agrotech' && ag.status === 'real' ? 'dados das fontes, guardados por 3 dias' : 'modo demonstração (valores de exemplo do seed)'}` : 'consultando…'}</div>
            </div>
            {done && <div className="geo-rise mt-3"><Dataset k={k} /></div>}
          </section>
          <section className="space-y-4">
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><TrendingUp size={15} className="text-info" />Imprevisibilidade econômica: e se o juro subir?</h3>
              <ul className="space-y-1.5">{sens.map((x) => (
                <li key={x.j} className="text-xs">
                  <div className="flex justify-between"><span className="text-fg-2">Financiamento a {n1(x.j)}% a.a.</span><span className="num text-fg">{mi(x.fin)} · {n1(x.haF)} ha/ano</span></div>
                  <div className="mt-0.5 flex h-2 gap-0.5"><div className="rounded-sm bg-info/70" style={{ width: `${(x.fin / maxFin) * 100}%` }} /></div>
                  <div className="mt-0.5 flex h-2"><div className="rounded-sm bg-accent" style={{ width: `${(x.cons / maxFin) * 100}%` }} /></div>
                </li>))}</ul>
              <p className="mt-1.5 text-2xs text-fg-3">Verde: Consórcio em Ondas, {mi(sens[0].cons)} e {n1(sens[0].haC)} ha/ano em qualquer cenário de juros, porque não há juros compostos. Mesmas premissas da tela Consórcio (3 cartas de {mi(CONSORCIO_PADRAO.carta)}).</p>
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Scale size={15} className="text-warn" />Imprevisibilidade jurídica</h3>
              <table className="w-full text-xs"><tbody>
                {[['Garantia', 'Hipoteca da terra', 'Alienação fiduciária do próprio bem'], ['Se a safra quebra', 'Execução pode alcançar a fazenda', 'Retomada limitada ao bem'], ['Custo', 'Juros compostos + spread', 'Taxa de adm. fixa no contrato'], ['Regra', 'Muda a cada Plano Safra', 'Lei 11.795/2008 e Res. BCB 285']].map(([a, b, c]) => (
                  <tr key={a} className="border-t border-line"><td className="py-1 pr-2 text-fg-3">{a}</td><td className="py-1 pr-2 text-fg-2">{b}</td><td className="py-1 text-accent">{c}</td></tr>))}
              </tbody></table>
              <p className="mt-1.5 text-2xs text-fg-3">Risco jurídico regional (DataJud) varia de {jmin} a {jmax} entre os municípios-foco. Recuperação judicial de produtores rendeu {rj} comentários no Listening.</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
