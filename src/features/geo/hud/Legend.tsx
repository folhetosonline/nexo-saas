'use client';
import { memo } from 'react';
import { RAMPS, cssGradient, type RampId } from '../lib/colormap';
import { SAT_DATES } from '../lib/data';
import { useStore, type View } from '../store';

const rampOf = (v: View): RampId | null => v.layer === 'satelite' ? v.index : v.layer === 'colheita' ? 'produtividade' : v.layer === 'relevo' ? 'relevo' : null;
const STATUS = [['#9BE15D', 'Colhendo'], ['#5AB8F2', 'Em rota'], ['#ECEDEF', 'Carga/descarga'], ['#F2665A', 'Fila/espera'], ['#8A8F98', 'Parado']];

/** Legenda fixa (mesma cor = mesmo valor em qualquer data). No split, cada lado tem a sua. */
export const Legend = memo(function Legend({ side }: { side: 'left' | 'right' }) {
  const v = useStore((s) => s[side]), dateIdx = useStore((s) => s.dateIdx);
  const id = rampOf(v);
  const ctx = v.layer === 'satelite' ? new Date(SAT_DATES[dateIdx].date + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : v.layer === 'colheita' ? `Safra ${v.yieldYear}/${String(v.yieldYear + 1).slice(2)}` : v.layer === 'relevo' ? 'Curvas a cada 2 m' : 'Frota';
  return (
    <div className="hud w-[232px] px-3 py-2.5" aria-label={`Legenda ${side === 'left' ? 'principal' : 'comparação'}`}>
      <div className="mb-1.5 flex items-baseline justify-between text-xs"><span className="font-medium text-fg">{id ? RAMPS[id].label : 'Status da frota'}</span><span className="num text-2xs text-fg-3">{ctx}</span></div>
      {id ? (<>
        <div className="h-2.5 rounded-sm" style={{ background: cssGradient(id) }} />
        <div className="relative mt-1 h-3.5">
          {RAMPS[id].ticks.map((t) => <span key={t} className="num absolute -translate-x-1/2 text-2xs text-fg-2" style={{ left: `${((t - RAMPS[id].min) / (RAMPS[id].max - RAMPS[id].min)) * 100}%` }}>{t}</span>)}
        </div>
        {RAMPS[id].unit && <div className="text-right text-2xs text-fg-3">{RAMPS[id].unit}</div>}
      </>) : (
        <ul className="grid grid-cols-2 gap-x-2 gap-y-1">{STATUS.map(([c, l]) => <li key={l} className="flex items-center gap-1.5 text-2xs text-fg-2"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{l}</li>)}</ul>
      )}
    </div>
  );
});
