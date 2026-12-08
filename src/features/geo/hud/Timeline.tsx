'use client';
import { memo, useEffect, useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Cloud, AlertTriangle } from 'lucide-react';
import { SAT_DATES } from '../lib/data';
import { T0, T1, hhmm } from '../lib/sim';
import { getSim } from '../sim-cache';
import { clampTime, getState, set, setLeft, useStore } from '../store';
import { YEARS } from './LayerDock';
import { Tip } from './ui';

const fmt = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');

/** Passo do timeline, compartilhado com os atalhos ← →. */
export function stepTimeline(d: number) {
  const s = getState();
  if (s.left.layer === 'logistica') set({ time: clampTime(s.time + d * 10) });
  else if (s.left.layer === 'colheita') { const i = YEARS.findIndex((y) => y.y === s.left.yieldYear); const n = YEARS[Math.max(0, Math.min(YEARS.length - 1, i - d))]; setLeft({ yieldYear: n.y }); }
  else set({ dateIdx: Math.max(0, Math.min(SAT_DATES.length - 1, s.dateIdx + d)) });
}

/** Animação: data a data no satélite (1 imagem/0,9 s), 2 min simulados por quadro na logística. */
function usePlayback() {
  const playing = useStore((s) => s.playing), layer = useStore((s) => s.left.layer);
  const raf = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(), acc = 0;
    const loop = (now: number) => {
      const dt = now - last; last = now; acc += dt; const s = getState();
      if (layer === 'logistica') { if (acc > 60) { acc = 0; const t = s.time + 2; if (t >= T1) set({ time: T1, playing: false }); else set({ time: t }); } }
      else if (acc > 900) { acc = 0; set({ dateIdx: (s.dateIdx + 1) % SAT_DATES.length }); }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, layer]);
}

export const Timeline = memo(function Timeline() {
  usePlayback();
  const layer = useStore((s) => s.left.layer), playing = useStore((s) => s.playing);
  const play = (
    <Tip label={playing ? 'Pausar' : 'Reproduzir'} keys={['espaço']} side="top">
      <button className="ctl h-9 w-9 justify-center bg-accent px-0 text-accent-ink hover:bg-accent hover:text-accent-ink" aria-label={playing ? 'Pausar' : 'Reproduzir'} onClick={() => set({ playing: !playing })}>
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
    </Tip>
  );
  const nav = (d: number) => (
    <Tip label={d < 0 ? 'Anterior' : 'Próximo'} keys={[d < 0 ? '←' : '→']} side="top">
      <button className="ctl h-9 w-9 justify-center px-0" aria-label={d < 0 ? 'Anterior' : 'Próximo'} onClick={() => stepTimeline(d)}>{d < 0 ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}</button>
    </Tip>
  );
  return (
    <div className="hud pointer-events-auto flex items-center gap-2 px-2 py-2" role="group" aria-label="Linha do tempo">
      {layer !== 'colheita' && layer !== 'relevo' && play}
      {layer !== 'relevo' && nav(-1)}
      <div className="min-w-0 flex-1">
        {layer === 'satelite' && <SatTrack />}
        {layer === 'logistica' && <FleetTrack />}
        {layer === 'colheita' && <YearTrack />}
        {layer === 'relevo' && <ReliefNote />}
      </div>
      {layer !== 'relevo' && nav(1)}
    </div>
  );
});

function SatTrack() {
  const idx = useStore((s) => s.dateIdx);
  const cur = SAT_DATES[idx];
  return (
    <div className="flex items-center gap-3">
      <div className="w-[92px] shrink-0">
        <div className="num text-sm font-semibold">{fmt(cur.date)}</div>
        <div className={`flex items-center gap-1 text-2xs ${cur.cloud >= 25 ? 'text-warn' : 'text-fg-3'}`}><Cloud size={11} />{cur.cloud}% nuvens</div>
      </div>
      <div className="@container relative flex h-11 flex-1 gap-[3px]" role="listbox" aria-label="Datas de imagem Sentinel-2">
        {SAT_DATES.map((d, i) => (
          <button key={d.date} role="option" aria-selected={i === idx} aria-label={`${fmt(d.date)}, ${d.cloud}% nuvens`} onClick={() => set({ dateIdx: i })}
            className="group relative h-full flex-1">
            {d.cloud >= 25 && <span className="absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-warn/80" aria-hidden />}
            <span className={`absolute inset-x-0 bottom-3.5 rounded-sm transition-all ${i === idx ? 'h-5 bg-accent' : 'h-2.5 bg-white/20 group-hover:h-3.5 group-hover:bg-white/40'}`} />
            {((i % 3 === 0 && Math.abs(i - idx) > 1) || i === idx) && <span className={`num absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] leading-3 ${i === idx ? 'font-medium text-fg' : 'hidden text-fg-3 @[440px]:inline'}`}>{fmt(d.date)}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function FleetTrack() {
  const time = useStore((s) => s.time);
  const sim = getSim();
  const pct = (t: number) => ((t - T0) / (T1 - T0)) * 100;
  const ha = sim.harvestedHa[time - T0] ?? 0;
  const alerts = useMemo(() => sim.alerts, [sim]);
  const past = alerts.filter((a) => a.t <= time).length;
  return (
    <div className="flex items-center gap-3">
      <div className="w-[92px] shrink-0">
        <div className="num text-sm font-semibold">{hhmm(time)}</div>
        <div className="num text-2xs text-fg-3">{ha.toFixed(0)} ha colhidos</div>
      </div>
      <div className="relative h-10 flex-1">
        <div className="absolute inset-x-0 top-4 h-1.5 rounded-full bg-white/10" />
        <div className="absolute left-0 top-4 h-1.5 rounded-full bg-accent/70" style={{ width: `${pct(time)}%` }} />
        {[450, 720, 780, 1140].map((t) => <span key={t} className="absolute top-3 h-3.5 w-px bg-white/25" style={{ left: `${pct(t)}%` }} aria-hidden />)}
        {alerts.map((a, i) => (
          <button key={i} onClick={() => set({ time: a.t, playing: false, selection: a.machineId ? { type: 'machine', id: a.machineId } : a.poiId ? { type: 'poi', id: a.poiId } : null })}
            className={`absolute top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full ring-2 ring-surface ${a.level === 'danger' ? 'bg-danger' : 'bg-warn'}`} style={{ left: `${pct(a.t)}%` }} aria-label={`${hhmm(a.t)}: ${a.text}`} title={`${hhmm(a.t)} · ${a.text}`} />
        ))}
        <input type="range" min={T0} max={T1} step={1} value={time} onChange={(e) => set({ time: +e.target.value })} aria-label="Hora da simulação"
          className="absolute inset-x-0 top-2.5 h-5 w-full cursor-pointer appearance-none bg-transparent outline-none focus-visible:[&::-webkit-slider-thumb]:shadow-[0_0_0_3px_#9BE15D] focus-visible:[&::-moz-range-thumb]:shadow-[0_0_0_3px_#9BE15D] [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg [&::-webkit-slider-thumb]:shadow-[0_0_0_3px_rgb(11_12_14)] [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-fg" />
        <div className="num absolute inset-x-0 bottom-0 flex justify-between text-[10px] text-fg-3"><span>06:00</span><span>09:00</span><span>12:00</span><span>15:00</span><span>18:00</span><span>21:00</span></div>
      </div>
      <div className="flex w-[84px] shrink-0 items-center gap-1 text-2xs text-fg-2"><AlertTriangle size={12} className={past ? 'text-warn' : 'text-fg-3'} /><span className="num">{past} alertas até agora</span></div>
    </div>
  );
}

function YearTrack() {
  const y = useStore((s) => s.left.yieldYear);
  return (
    <div className="flex items-center gap-2">
      <div className="w-[92px] shrink-0"><div className="text-sm font-semibold">Mapas de colheita</div><div className="text-2xs text-fg-3">monitor de produtividade</div></div>
      <div className="grid flex-1 grid-cols-3 gap-1.5">
        {[...YEARS].reverse().map((o) => (
          <button key={o.y} onClick={() => setLeft({ yieldYear: o.y })} aria-pressed={y === o.y}
            className={`num h-9 rounded-lg border text-sm transition-colors ${y === o.y ? 'border-accent/60 bg-accent/10 text-fg' : 'border-line text-fg-3 hover:border-line-strong hover:text-fg-2'}`}>Safra {o.y}/{String(o.y + 1).slice(2)}</button>
        ))}
      </div>
    </div>
  );
}

function ReliefNote() {
  const terrain = useStore((s) => s.terrain);
  return (
    <div className="flex items-center gap-3 px-1 text-xs text-fg-2">
      <span className="font-semibold text-fg">Relevo</span>
      <span>Altimetria com curvas de nível a cada 2 m. Áreas baixas acumulam água e costumam render mais no veranico.</span>
      <button className="ctl ml-auto h-8 shrink-0" aria-pressed={terrain} onClick={() => set({ terrain: !terrain })}>Terreno 3D <span className="kbd">T</span></button>
    </div>
  );
}
