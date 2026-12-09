'use client';
import { memo, useEffect, useMemo, useState } from 'react';
import { X, Layers, FileDown, MapPin, ExternalLink, Fuel, Gauge, Package } from 'lucide-react';
import { FARMS, POIS, SAT_DATES, elevation, fieldById, indexFn, productivity, sampleField, type Field } from '../lib/data';
import { RAMPS, colorAt, type RampId } from '../lib/colormap';
import { lineLength } from '../lib/geo';
import { MACHINES, ROUTES, T0, hhmm, type Status } from '../lib/sim';
import { getSim } from '../sim-cache';
import { set, useStore } from '../store';
import { YEARS } from './LayerDock';
import { Section, Spark, Stat, toast } from './ui';
import { CLASSES } from '@/lib/sat/mapbiomas-classes';
import { produtorById } from '../lib/produtores';
import { ProducerPanel } from './Credito';

const STATUS_COLOR: Record<Status, string> = { colhendo: '#9BE15D', 'em rota': '#5AB8F2', retornando: '#5AB8F2', carregando: '#ECEDEF', descarregando: '#ECEDEF', 'na fila': '#F2665A', 'aguardando caminhão': '#F2665A', parado: '#8A8F98' };
const fmtDate = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');

/** Inspetor contextual: só existe quando há seleção; desliza da direita. */
export const Inspector = memo(function Inspector() {
  const sel = useStore((s) => s.selection);
  if (!sel) return null;
  const title = sel.type === 'field' ? fieldById(sel.id)?.name : sel.type === 'machine' ? MACHINES.find((m) => m.id === sel.id)?.name : sel.type === 'route' ? ROUTES.find((r) => r.id === sel.id)?.name : sel.type === 'producer' ? produtorById(sel.id)?.nome : POIS.find((p) => p.id === sel.id)?.name;
  const kind = { field: 'Talhão', machine: 'Máquina', route: 'Rota', poi: 'Ponto logístico', producer: 'Produtor · crédito' }[sel.type];
  return (
    <aside key={sel.type + sel.id} className="hud geo-slide pointer-events-auto absolute bottom-[40px] right-3 top-3 z-20 flex w-[380px] flex-col overflow-hidden" aria-label={`Inspetor: ${title}`}>
      <header className="flex items-start gap-2 px-4 pb-3 pt-3.5">
        <div className="min-w-0 flex-1"><div className="text-2xs uppercase tracking-wide text-fg-3">{kind}</div><h2 className="truncate text-base font-semibold">{title}</h2></div>
        <button className="ctl px-2" aria-label="Fechar inspetor (Esc)" onClick={() => set({ selection: null })}><X size={16} /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {sel.type === 'field' && <FieldPanel id={sel.id} />}
        {sel.type === 'machine' && <MachinePanel id={sel.id} />}
        {sel.type === 'route' && <RoutePanel id={sel.id} />}
        {sel.type === 'poi' && <PoiPanel id={sel.id} />}
        {sel.type === 'producer' && <ProducerPanel id={sel.id} />}
      </div>
    </aside>
  );
});

function Histogram({ vals, ramp }: { vals: number[]; ramp: RampId }) {
  const r = RAMPS[ramp], N = 24, bins = new Array(N).fill(0);
  vals.forEach((v) => { bins[Math.max(0, Math.min(N - 1, Math.floor(((v - r.min) / (r.max - r.min)) * N)))]++; });
  const max = Math.max(...bins, 1);
  return (
    <div>
      <div className="flex h-14 items-end gap-[2px]" aria-label="Distribuição de valores no talhão">
        {bins.map((b, i) => <div key={i} className="flex-1 rounded-t-sm" style={{ height: `${Math.max(2, (b / max) * 100)}%`, background: colorAt(ramp, r.min + ((i + 0.5) / N) * (r.max - r.min)), opacity: b ? 1 : 0.25 }} />)}
      </div>
      <div className="num mt-1 flex justify-between text-[10px] text-fg-3"><span>{r.min}</span><span>{r.max}{r.unit && ` ${r.unit}`}</span></div>
    </div>
  );
}

function FieldPanel({ id }: { id: string }) {
  const f = fieldById(id)!;
  const view = useStore((s) => s.left), dateIdx = useStore((s) => s.dateIdx), liveSat = useStore((s) => s.live.sat), server = useStore((s) => s.live.server);
  const farm = FARMS.find((x) => x.id === f.farmId)!;
  const date = SAT_DATES[dateIdx].date;
  const dap = Math.round((Date.parse(date) - Date.parse(f.plantedAt)) / 864e5);
  return (<>
    <div className="grid grid-cols-3 gap-2 px-4 pb-3">
      <Stat label="Área" value={<>{f.ha}<span className="text-xs font-normal text-fg-3"> ha</span></>} />
      <Stat label="Plantio" value={`${f.plantedAt.slice(8, 10)}/${f.plantedAt.slice(5, 7)}`} sub={dap > 0 ? `${dap} DAP` : 'a plantar'} />
      <Stat label="Cultura" value={<span className="text-sm">{f.crop}</span>} sub={f.variety} />
    </div>
    {view.layer === 'uso' ? <UsoSection f={f} ano={view.usoAno} server={server} /> : view.layer === 'colheita' ? <YieldSection f={f} year={view.yieldYear} /> : view.layer === 'relevo' ? <ReliefSection f={f} /> : liveSat ? <LiveIndexSection f={f} index={view.index} dateIdx={dateIdx} /> : <IndexSection f={f} index={view.index} dateIdx={dateIdx} />}
    <Section title="Ações">
      <div className="grid grid-cols-2 gap-1.5">
        {[[Layers, 'Zonas de manejo', 'Zonas de manejo geradas a partir de 3 safras (prévia).'], [FileDown, 'Prescrição ISOXML', 'Prescrição de taxa variável exportada (prévia).'], [MapPin, 'Agendar visita', 'Visita técnica sugerida para os pontos de baixo vigor (prévia).'], [ExternalLink, 'Abrir conta', `Abriria ${farm.nexoAccount} em Contatos.`]].map(([Icon, label, msg]) => {
          const I = Icon as typeof Layers;
          return <button key={label as string} className="ctl h-9 justify-start border border-line" onClick={() => toast(msg as string)}><I size={14} />{label as string}</button>;
        })}
      </div>
      <a className="ctl mt-1.5 h-9 w-full justify-start border border-line" href={`https://www.google.com/maps/@?api=1&map_action=map&center=${f.center[1].toFixed(5)},${f.center[0].toFixed(5)}&zoom=16&basemap=satellite`} target="_blank" rel="noreferrer"><MapPin size={14} />Abrir no Google Maps</a>
    </Section>
  </>);
}

type Ponto = { date: string; mean: number; p10: number | null; p90: number | null; limpo: number };
/** Valores medidos pelo Sentinel-2 no polígono do talhão, a cada passagem limpa (servidor, 90 dias). */
function LiveIndexSection({ f, index, dateIdx }: { f: Field; index: 'ndvi' | 'ndre' | 'umidade'; dateIdx: number }) {
  const [serie, setSerie] = useState<Ponto[] | null>(null), [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true; setSerie(null); setErro(null);
    fetch(`/api/sat/talhao/${f.id}?i=${index}`).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `erro ${r.status}`); if (vivo) setSerie(j.serie); }).catch((e) => vivo && setErro(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [f.id, index]);
  const r = RAMPS[index], date = SAT_DATES[dateIdx].date;
  if (erro) return <Section title={`${r.label} · Sentinel-2 ao vivo`}><p className="text-2xs text-warn">Não foi possível ler o satélite: {erro}</p></Section>;
  if (!serie) return <Section title={`${r.label} · Sentinel-2 ao vivo`}><div className="h-20 animate-pulse rounded-md bg-surface-2/70" /><p className="mt-1.5 text-2xs text-fg-3">Medindo o talhão nas passagens dos últimos 90 dias…</p></Section>;
  if (!serie.length) return <Section title={`${r.label} · Sentinel-2 ao vivo`}><p className="text-2xs text-fg-3">Nenhuma passagem sem nuvem sobre este talhão nos últimos 90 dias.</p></Section>;
  const k = serie.reduce((best, p, i) => (p.date <= date ? i : best), 0), cur = serie[k], ant = serie[Math.max(0, k - 1)];
  const delta = cur.mean - ant.mean;
  return (<>
    <Section title={`${r.label} · ${fmtDate(cur.date)}`} right={<span className="text-2xs text-accent">Sentinel-2 ao vivo · 10–20 m</span>}>
      <div className="mb-2 grid grid-cols-3 gap-2">
        <Stat label="Média" value={cur.mean.toFixed(2)} sub={<span style={{ color: colorAt(index, cur.mean) }}>●</span>} />
        <Stat label="Passagem anterior" value={`${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`} tone={delta < 0 ? 'warn' : 'good'} sub={k > 0 ? fmtDate(ant.date) : '—'} />
        <Stat label="Área sem nuvem" value={`${Math.round(cur.limpo * 100)}%`} tone={cur.limpo < 0.8 ? 'warn' : undefined} />
      </div>
      {cur.p10 != null && cur.p90 != null && <div className="num text-2xs text-fg-3">P10 {cur.p10.toFixed(2)} · P90 {cur.p90.toFixed(2)} · amplitude {(cur.p90 - cur.p10).toFixed(2)}</div>}
      {cur.date !== date && <p className="mt-1 text-2xs text-fg-3">A data do mapa ({fmtDate(date)}) não tem passagem limpa sobre o talhão; mostrando a anterior mais próxima.</p>}
    </Section>
    <Section title="Curva medida" right={<span className="num text-2xs text-fg-3">{serie.length} passagens limpas</span>}>
      <Spark values={serie.map((p) => p.mean)} mark={k} min={r.min} max={r.max} color={colorAt(index, cur.mean)} h={52} />
      <p className="mt-1.5 text-2xs leading-relaxed text-fg-3">Média do índice no polígono a cada passagem do Sentinel-2, só com pixels de vegetação ou solo sem nuvem.</p>
    </Section>
  </>);
}

type Classe = { id: number; nome: string; grupo: string; ha: number; pct: number };
/** O que o MapBiomas classificou dentro do talhão: lavoura, pastagem (pecuária) ou vegetação nativa, por ano. */
function UsoSection({ f, ano, server }: { f: Field; ano: number; server: boolean }) {
  const [res, setRes] = useState<Classe[] | null>(null), [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!server) return;
    let vivo = true; setRes(null); setErro(null);
    fetch(`/api/sat/uso/area?talhao=${f.id}&ano=${ano}`).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `erro ${r.status}`); if (vivo) setRes(j.classes); }).catch((e) => vivo && setErro(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [f.id, ano, server]);
  const title = `Uso do solo · ${ano}`;
  const classes: Classe[] | null = server ? res : [{ id: 39, nome: CLASSES[39].nome, grupo: 'lavoura', ha: f.ha, pct: 100 }];
  if (erro) return <Section title={title}><p className="text-2xs text-warn">Não foi possível ler o MapBiomas: {erro}</p></Section>;
  if (!classes) return <Section title={title}><div className="h-16 animate-pulse rounded-md bg-surface-2/70" /><p className="mt-1.5 text-2xs text-fg-3">Lendo os pixels de 30 m do talhão…</p></Section>;
  const lav = classes.filter((c) => c.grupo === 'lavoura').reduce((t, c) => t + c.pct, 0), pasto = classes.filter((c) => c.grupo === 'pecuaria').reduce((t, c) => t + c.pct, 0);
  return (
    <Section title={title} right={<span className={`text-2xs ${server ? 'text-accent' : 'text-fg-3'}`}>{server ? 'MapBiomas Col. 10 · 30 m' : 'simulado'}</span>}>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <Stat label="Lavoura" value={`${Math.round(lav)}%`} />
        <Stat label="Pastagem (pecuária)" value={`${Math.round(pasto)}%`} tone={pasto > 20 ? 'warn' : undefined} />
      </div>
      <ul className="space-y-1">{classes.slice(0, 6).map((c) => (
        <li key={c.id} className="flex items-center gap-2 text-xs text-fg-2"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: CLASSES[c.id]?.cor ?? '#888' }} /><span className="truncate">{c.nome}</span><span className="num ml-auto text-fg-3">{c.ha.toLocaleString('pt-BR')} ha · {c.pct.toLocaleString('pt-BR')}%</span></li>
      ))}</ul>
      <p className="mt-1.5 text-2xs leading-relaxed text-fg-3">{server ? 'Classificação anual do MapBiomas sobre o Landsat. Pecuária é identificada pela área de pastagem, não por contagem de animais.' : 'Na prévia o uso do solo é simulado. No servidor, a leitura vem do MapBiomas.'}</p>
    </Section>
  );
}

function IndexSection({ f, index, dateIdx }: { f: Field; index: 'ndvi' | 'ndre' | 'umidade'; dateIdx: number }) {
  const date = SAT_DATES[dateIdx].date, fn = indexFn[index];
  const st = useMemo(() => sampleField(f, (x, y) => fn(x, y, date), 26), [f, fn, date]);
  const prev = useMemo(() => sampleField(f, (x, y) => fn(x, y, SAT_DATES[Math.max(0, dateIdx - 2)].date), 12).mean, [f, fn, dateIdx]);
  const series = useMemo(() => SAT_DATES.map((d) => sampleField(f, (x, y) => fn(x, y, d.date), 8).mean), [f, fn]);
  const r = RAMPS[index], low = st.vals.filter((v) => v < st.mean - 0.08).length / (st.vals.length || 1);
  const delta = st.mean - prev, cloud = SAT_DATES[dateIdx].cloud;
  return (<>
    <Section title={`${r.label} · ${fmtDate(date)}`} right={cloud >= 25 ? <span className="text-2xs text-warn">{cloud}% nuvens na cena</span> : <span className="text-2xs text-fg-3">Sentinel-2 · 10 m</span>}>
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Stat label="Média" value={st.mean.toFixed(2)} sub={<span style={{ color: colorAt(index, st.mean) }}>●</span>} />
        <Stat label="10 dias" value={`${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`} tone={delta < 0.02 ? 'warn' : 'good'} />
        <Stat label="Baixo vigor" value={`${Math.round(low * 100)}%`} tone={low > 0.15 ? 'warn' : undefined} sub="da área" />
      </div>
      <Histogram vals={st.vals} ramp={index} />
      <div className="num mt-1 text-2xs text-fg-3">P10 {st.p10.toFixed(2)} · P90 {st.p90.toFixed(2)} · amplitude {(st.p90 - st.p10).toFixed(2)}</div>
    </Section>
    <Section title="Curva da safra" right={<span className="num text-2xs text-fg-3">{fmtDate(SAT_DATES[0].date)} → {fmtDate(SAT_DATES[SAT_DATES.length - 1].date)}</span>}>
      <Spark values={series} mark={dateIdx} min={r.min} max={r.max} color={colorAt(index, st.mean)} h={52} />
      <p className="mt-1.5 text-2xs leading-relaxed text-fg-3">Clique numa data no timeline para ver o mapa daquele dia. O ponto marca a imagem atual.</p>
    </Section>
  </>);
}

function YieldSection({ f, year }: { f: Field; year: number }) {
  const all = useMemo(() => YEARS.map((y) => ({ ...y, st: sampleField(f, (a, b) => productivity(a, b, y.y), 22) })), [f]);
  const cur = all.find((a) => a.y === year)!;
  const total = cur.st.mean * f.ha;
  const best = Math.max(...all.map((a) => a.st.mean));
  return (<>
    <Section title={`Produtividade · safra ${year}/${String(year + 1).slice(2)}`} right={<span className="text-2xs text-fg-3">monitor de colheita</span>}>
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Stat label="Média" value={cur.st.mean.toFixed(1)} sub="sc/ha" />
        <Stat label="Total" value={Math.round(total).toLocaleString('pt-BR')} sub="sacas" />
        <Stat label="Variação" value={`±${((cur.st.p90 - cur.st.p10) / 2).toFixed(1)}`} sub="P10–P90 / 2" />
      </div>
      <Histogram vals={cur.st.vals} ramp="produtividade" />
    </Section>
    <Section title="Comparação de safras">
      <ul className="space-y-1.5">
        {[...all].reverse().map((a) => (
          <li key={a.y} className="flex items-center gap-2 text-xs">
            <span className={`num w-14 ${a.y === year ? 'text-fg' : 'text-fg-3'}`}>{a.label}</span>
            <div className="h-2 flex-1 rounded-full bg-white/5"><div className="h-2 rounded-full" style={{ width: `${(a.st.mean / best) * 100}%`, background: colorAt('produtividade', a.st.mean) }} /></div>
            <span className="num w-16 text-right text-fg-2">{a.st.mean.toFixed(1)} sc/ha</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-2xs leading-relaxed text-fg-3">Safra 23/24 afetada por veranico em dezembro. Base para as zonas de manejo.</p>
    </Section>
  </>);
}

function ReliefSection({ f }: { f: Field }) {
  const st = useMemo(() => sampleField(f, elevation, 22), [f]);
  const slope = ((st.p90 - st.p10) / (Math.sqrt(f.ha * 1e4))) * 100;
  return (
    <Section title="Relevo">
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Stat label="Mín." value={st.vals[0].toFixed(0)} sub="m" />
        <Stat label="Máx." value={st.vals[st.vals.length - 1].toFixed(0)} sub="m" />
        <Stat label="Declive" value={`${slope.toFixed(1)}%`} sub="médio" tone={slope > 3 ? 'warn' : undefined} />
      </div>
      <Histogram vals={st.vals} ramp="relevo" />
      <p className="mt-2 text-2xs leading-relaxed text-fg-3">Pressione <span className="kbd">T</span> para ver em 3D. Declive acima de 3% pede plantio em nível.</p>
    </Section>
  );
}

function MachinePanel({ id }: { id: string }) {
  const m = MACHINES.find((x) => x.id === id)!;
  const time = useStore((s) => s.time), layer = useStore((s) => s.left.layer);
  const sim = getSim(), frames = sim.frames[id], k = Math.max(0, Math.min(frames.length - 1, time - T0)), fr = frames[k];
  const cap = m.kind === 'colheitadeira' ? null : m.kind === 'caminhão' ? 30 : 37;
  const strip = useMemo(() => Array.from({ length: 90 }, (_, i) => frames[Math.floor((i / 90) * frames.length)].status), [frames]);
  const productive = frames.slice(0, k + 1).filter((x) => x.status === 'colhendo' || x.status === 'em rota' || x.status === 'carregando' || x.status === 'descarregando' || x.status === 'retornando').length;
  const alerts = sim.alerts.filter((a) => a.machineId === id && a.t <= time);
  return (<>
    {layer !== 'logistica' && <div className="mx-4 mb-3 rounded-lg border border-line px-3 py-2 text-2xs text-fg-3">Dica: a camada <b className="text-fg-2">Logística</b> (tecla 4) mostra a rota e a fila em tempo simulado.</div>}
    <div className="flex items-center gap-2 px-4 pb-3">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLOR[fr.status] }} />
      <span className="text-sm font-medium capitalize">{fr.status}</span>
      <span className="num ml-auto text-xs text-fg-3">{hhmm(time)} · {m.model}</span>
    </div>
    <div className="grid grid-cols-3 gap-2 px-4 pb-3">
      <Stat label={<span className="flex items-center gap-1"><Gauge size={11} />Velocidade</span>} value={fr.speed.toFixed(0)} sub="km/h" />
      <Stat label={<span className="flex items-center gap-1"><Package size={11} />{cap ? 'Carga' : 'Tanque'}</span>} value={cap ? `${fr.load.toFixed(0)} t` : `${fr.load.toFixed(0)}%`} sub={cap ? `de ${cap} t` : 'graneleiro'} tone={!cap && fr.load > 90 ? 'warn' : undefined} />
      <Stat label={<span className="flex items-center gap-1"><Fuel size={11} />Diesel</span>} value={`${Math.round(fr.fuel * 100)}%`} tone={fr.fuel < 0.25 ? 'bad' : undefined} />
    </div>
    <Section title="Linha do dia" right={<span className="num text-2xs text-fg-3">{Math.round((productive / (k + 1)) * 100)}% produtivo até agora</span>}>
      <div className="relative flex h-4 overflow-hidden rounded" aria-label="Status ao longo do dia">
        {strip.map((s, i) => <span key={i} className="flex-1" style={{ background: STATUS_COLOR[s], opacity: (i / 90) * (frames.length) <= k ? 0.95 : 0.3 }} />)}
        <span className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${(k / frames.length) * 100}%` }} />
      </div>
      <div className="num mt-1 flex justify-between text-[10px] text-fg-3"><span>06:00</span><span>12:00</span><span>18:00</span><span>21:00</span></div>
    </Section>
    <Section title="Alertas">
      {alerts.length ? <ul className="space-y-1">{alerts.map((a, i) => <li key={i} className="flex gap-2 text-xs"><span className="num text-fg-3">{hhmm(a.t)}</span><span className="text-warn">{a.text}</span></li>)}</ul> : <p className="text-xs text-fg-3">Nenhum alerta até {hhmm(time)}.</p>}
    </Section>
  </>);
}

function RoutePanel({ id }: { id: string }) {
  const r = ROUTES.find((x) => x.id === id)!;
  const time = useStore((s) => s.time), sim = getSim();
  const trips = sim.trips[id].filter((t) => t <= time).length;
  const km = lineLength(r.line), speed = r.kind === 'expedição' ? 55 : 30, ton = trips * (r.kind === 'expedição' ? 37 : 30);
  const users = MACHINES.filter((m) => m.route === id && m.kind !== 'colheitadeira');
  return (<>
    <div className="grid grid-cols-3 gap-2 px-4 pb-3">
      <Stat label="Extensão" value={km.toFixed(1)} sub="km" />
      <Stat label="Ciclo" value={Math.round((km / speed) * 60 * 2 + (r.kind === 'expedição' ? 55 : 40))} sub="min ida+volta" />
      <Stat label="Viagens" value={trips} sub={`${ton.toLocaleString('pt-BR')} t até ${hhmm(time)}`} />
    </div>
    <Section title="Veículos na rota">
      <ul className="space-y-1">{users.map((m) => { const f = sim.frames[m.id][Math.max(0, time - T0)]; return (
        <li key={m.id}><button className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-xs hover:bg-hover" onClick={() => set({ selection: { type: 'machine', id: m.id } })}>
          <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[f.status] }} /><span className="text-fg">{m.name}</span><span className="ml-auto capitalize text-fg-3">{f.status}</span>
        </button></li>); })}</ul>
    </Section>
  </>);
}

function PoiPanel({ id }: { id: string }) {
  const p = POIS.find((x) => x.id === id)!;
  const time = useStore((s) => s.time), sim = getSim(), k = Math.max(0, time - T0);
  const inQueue = MACHINES.filter((m) => sim.frames[m.id][k]?.status === 'na fila').length;
  const unloaded = Object.entries(sim.trips).filter(([r]) => r !== 'r-exp').reduce((s, [, ts]) => s + ts.filter((t) => t <= time).length, 0);
  const waits = sim.waits.slice(0, unloaded), avgWait = waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : 0;
  const series = useMemo(() => Array.from({ length: 60 }, (_, i) => { const kk = Math.floor((i / 60) * (sim.frames.T1.length - 1)); return MACHINES.filter((m) => sim.frames[m.id][kk].status === 'na fila').length; }), [sim]);
  const alerts = sim.alerts.filter((a) => a.poiId === id && a.t <= time);
  if (p.kind !== 'armazem') return <div className="px-4 text-xs text-fg-2">Destino da expedição. Recebe as carretas bitrem do armazém: {sim.trips['r-exp'].filter((t) => t <= time).length} descargas até {hhmm(time)}.</div>;
  return (<>
    <div className="grid grid-cols-3 gap-2 px-4 pb-3">
      <Stat label="Fila agora" value={inQueue} sub="caminhões" tone={inQueue >= 3 ? 'bad' : inQueue >= 2 ? 'warn' : 'good'} />
      <Stat label="Espera média" value={`${avgWait.toFixed(0)} min`} tone={avgWait > 20 ? 'warn' : undefined} />
      <Stat label="Recebido" value={`${unloaded * 30} t`} sub={`${unloaded} descargas`} />
    </div>
    <Section title="Fila na moega ao longo do dia" right={<span className="text-2xs text-fg-3">1 moega · 18 min/descarga</span>}>
      <Spark values={series} mark={Math.floor((k / sim.frames.T1.length) * 60)} min={0} max={4} color="#F5B544" h={48} />
      <p className="mt-2 text-xs leading-relaxed text-fg-2">Gargalo: com 3 colheitadeiras e 4 caminhões, a moega única satura no pico da tarde. <b className="text-fg">Sugestão:</b> escalonar os caminhões em 10 min ou abrir a segunda moega das 14h às 17h.</p>
    </Section>
    <Section title="Alertas">
      {alerts.length ? <ul className="space-y-1">{alerts.slice(-6).map((a, i) => <li key={i} className="flex gap-2 text-xs"><span className="num text-fg-3">{hhmm(a.t)}</span><span className={a.level === 'danger' ? 'text-danger' : 'text-warn'}>{a.text}</span></li>)}</ul> : <p className="text-xs text-fg-3">Sem fila até {hhmm(time)}.</p>}
    </Section>
  </>);
}
