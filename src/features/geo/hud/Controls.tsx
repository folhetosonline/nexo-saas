'use client';
import { memo, useCallback, useRef } from 'react';
import { Plus, Minus, Compass, Keyboard, AlertTriangle, X } from 'lucide-react';
import { resetNorth, zoomBy } from '../map/MapView';
import { MACHINES, T0, hhmm } from '../lib/sim';
import { getSim } from '../sim-cache';
import { set, setRight, useStore, type LayerId } from '../store';
import { INDEXES, LAYERS, YEARS } from './LayerDock';
import { Tip } from './ui';

export const MapControls = memo(function MapControls() {
  return (
    <div className="hud pointer-events-auto flex flex-col p-1" role="group" aria-label="Controles do mapa">
      <Tip label="Aproximar" keys={['+']} side="left"><button className="ctl h-9 w-9 justify-center px-0" aria-label="Aproximar" onClick={() => zoomBy(1)}><Plus size={16} /></button></Tip>
      <Tip label="Afastar" keys={['−']} side="left"><button className="ctl h-9 w-9 justify-center px-0" aria-label="Afastar" onClick={() => zoomBy(-1)}><Minus size={16} /></button></Tip>
      <Tip label="Norte para cima" keys={['N']} side="left"><button className="ctl h-9 w-9 justify-center px-0" aria-label="Norte para cima" onClick={resetNorth}><Compass size={16} /></button></Tip>
      <span className="mx-1.5 my-0.5 h-px bg-line" />
      <Tip label="Atalhos" keys={['?']} side="left"><button className="ctl h-9 w-9 justify-center px-0" aria-label="Atalhos de teclado" onClick={() => set({ help: true })}><Keyboard size={16} /></button></Tip>
    </div>
  );
});

/** Resumo da frota no modo Logística (Operations Center). */
export const FleetStatus = memo(function FleetStatus() {
  const time = useStore((s) => s.time), sel = useStore((s) => s.selection);
  const sim = getSim(), k = Math.max(0, time - T0);
  const count = (pred: (s: string) => boolean) => MACHINES.filter((m) => pred(sim.frames[m.id][k].status)).length;
  const harvesting = count((s) => s === 'colhendo'), moving = count((s) => s === 'em rota' || s === 'retornando'), waiting = count((s) => s === 'na fila' || s === 'aguardando caminhão');
  const recent = sim.alerts.filter((a) => a.t <= time && a.t > time - 45).slice(-3).reverse();
  return (
    <div className="hud pointer-events-auto w-[272px] p-3" aria-label="Status da frota">
      <div className="mb-2 flex items-baseline justify-between"><span className="text-xs font-medium">Frota · colheita A4–A6</span><span className="num text-2xs text-fg-3">{hhmm(time)}</span></div>
      <div className="grid grid-cols-3 gap-1.5 text-center">
        {[[harvesting, 'colhendo', 'text-accent'], [moving, 'em rota', 'text-info'], [waiting, 'esperando', waiting ? 'text-danger' : 'text-fg']].map(([n, l, c]) => (
          <div key={l as string} className="rounded-lg bg-surface-2/70 py-1.5"><div className={`num text-lg font-semibold leading-none ${c}`}>{n}</div><div className="mt-0.5 text-2xs text-fg-3">{l}</div></div>
        ))}
      </div>
      {recent.length > 0 && <ul className="mt-2 space-y-1">{recent.map((a, i) => (
        <li key={i}><button onClick={() => set({ selection: a.machineId ? { type: 'machine', id: a.machineId } : { type: 'poi', id: a.poiId! } })}
          className={`flex w-full items-start gap-1.5 rounded-md px-1.5 py-1 text-left text-2xs hover:bg-hover ${a.level === 'danger' ? 'text-danger' : 'text-warn'} ${sel && (sel.id === a.machineId || sel.id === a.poiId) ? 'bg-hover' : ''}`}>
          <AlertTriangle size={12} className="mt-px shrink-0" /><span className="num text-fg-3">{hhmm(a.t)}</span><span>{a.text}</span>
        </button></li>))}</ul>}
    </div>
  );
});

/** Divisor arrastável do split e seletor da camada do lado direito. */
export function SplitDivider() {
  const pos = useStore((s) => s.splitPos), right = useStore((s) => s.right);
  const drag = useRef(false);
  const move = useCallback((x: number) => set({ splitPos: Math.max(0.12, Math.min(0.88, x / window.innerWidth)) }), []);
  return (<>
    <div role="separator" aria-orientation="vertical" aria-valuenow={Math.round(pos * 100)} aria-valuemin={12} aria-valuemax={88} aria-label="Divisor da comparação (setas ajustam)" tabIndex={0}
      className="absolute inset-y-0 z-10 w-6 -translate-x-1/2 cursor-col-resize touch-none outline-none [&:focus-visible>span]:bg-accent" style={{ left: `${pos * 100}%` }}
      onPointerDown={(e) => { drag.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (drag.current) move(e.clientX); }}
      onPointerUp={() => { drag.current = false; }}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.stopPropagation(); e.preventDefault(); set({ splitPos: Math.max(0.12, Math.min(0.88, pos + (e.key === 'ArrowLeft' ? -0.02 : 0.02))) }); } }}>
      <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/80 shadow-[0_0_0_1px_rgb(0_0_0/.4)]" />
      <span className="hud absolute left-1/2 top-1/2 grid h-9 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center text-fg-2">⋮</span>
    </div>
    <div className="hud pointer-events-auto absolute top-[68px] z-20 flex -translate-x-0 items-center gap-1 p-1" style={{ left: `calc(${pos * 100}% + 14px)` }} aria-label="Camada da comparação">
      <span className="px-1.5 text-2xs text-fg-3">Direita</span>
      {LAYERS.map((l) => <button key={l.id} className="ctl h-7 px-2 text-xs" aria-pressed={right.layer === l.id} onClick={() => setRight({ layer: l.id as LayerId })}><l.icon size={13} />{l.label}</button>)}
      {right.layer === 'satelite' && INDEXES.map((i) => <button key={i.id} className="ctl h-7 px-2 text-xs" aria-pressed={right.index === i.id} onClick={() => setRight({ index: i.id })}>{i.label}</button>)}
      {right.layer === 'colheita' && YEARS.map((y) => <button key={y.y} className="ctl num h-7 px-2 text-xs" aria-pressed={right.yieldYear === y.y} onClick={() => setRight({ yieldYear: y.y })}>{y.label}</button>)}
    </div>
  </>);
}

const SHORTCUTS: [string[], string][] = [[['1'], 'Satélite / NDVI'], [['2'], 'Colheita / produtividade'], [['3'], 'Relevo'], [['4'], 'Logística & frota'], [['⌘', 'K'], 'Paleta de comandos'], [['['], 'Painel de talhões'], [['S'], 'Comparação lado a lado'], [['T'], 'Terreno 3D'], [['←', '→'], 'Data / hora anterior e próxima'], [['espaço'], 'Reproduzir / pausar'], [['N'], 'Norte para cima'], [['+', '−'], 'Zoom'], [['P'], 'Apresentação guiada (← → cenas, espaço pausa)'], [['esc'], 'Fechar / limpar seleção']];
export function HelpOverlay() {
  const open = useStore((s) => s.help);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40" onMouseDown={(e) => { if (e.target === e.currentTarget) set({ help: false }); }}>
      <div className="hud w-[420px] p-4" role="dialog" aria-label="Atalhos de teclado">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Atalhos de teclado</h2><button className="ctl px-2" aria-label="Fechar" onClick={() => set({ help: false })}><X size={16} /></button></div>
        <ul className="grid gap-1.5">{SHORTCUTS.map(([k, l]) => <li key={l} className="flex items-center text-sm text-fg-2">{l}<span className="ml-auto flex gap-1">{k.map((x) => <span key={x} className="kbd">{x}</span>)}</span></li>)}</ul>
      </div>
    </div>
  );
}
