'use client';
import { memo } from 'react';
import { Satellite, Sprout, Wheat, Mountain, Truck, Columns2, Box, Presentation } from 'lucide-react';
import { startTour } from './Tour';
import { set, setLeft, useStore, type LayerId } from '../store';
import type { IndexId } from '../lib/data';
import { Tip } from './ui';

export const LAYERS: { id: LayerId; key: string; label: string; icon: typeof Satellite }[] = [
  { id: 'satelite', key: '1', label: 'Satélite', icon: Satellite },
  { id: 'colheita', key: '2', label: 'Colheita', icon: Wheat },
  { id: 'relevo', key: '3', label: 'Relevo', icon: Mountain },
  { id: 'logistica', key: '4', label: 'Logística', icon: Truck },
  { id: 'uso', key: '5', label: 'Uso', icon: Sprout },
];
export const INDEXES: { id: IndexId; label: string }[] = [{ id: 'ndvi', label: 'NDVI' }, { id: 'ndre', label: 'NDRE' }, { id: 'umidade', label: 'Umidade' }];
export const USO_ANOS = [2024, 2023, 2022, 2021, 2020, 2019];
export const YEARS = [{ y: 2025, label: '25/26' }, { y: 2024, label: '24/25' }, { y: 2023, label: '23/24' }];

/** Dock de camadas: atalhos 1–4, sub-opções contextuais da camada, Split e 3D. */
export const LayerDock = memo(function LayerDock({ compact = false }: { compact?: boolean }) {
  const left = useStore((s) => s.left), split = useStore((s) => s.split), terrain = useStore((s) => s.terrain);
  return (
    <div className="hud pointer-events-auto flex items-center gap-1 p-1" role="toolbar" aria-label="Camadas do mapa">
      {LAYERS.map((l) => (
        <Tip key={l.id} label={l.id === 'uso' ? 'Uso do solo: lavouras e pecuária por satélite' : l.label} keys={[l.key]}>
          <button className="ctl" aria-label={l.label} aria-pressed={left.layer === l.id} onClick={() => setLeft({ layer: l.id })}>
            <l.icon size={15} />{compact ? <span className="num text-2xs text-fg-3">{l.key}</span> : <><span>{l.label}</span><span className="kbd">{l.key}</span></>}
          </button>
        </Tip>
      ))}
      {(left.layer === 'satelite' || left.layer === 'colheita' || left.layer === 'uso') && <span className="mx-1 h-5 w-px bg-line" aria-hidden />}
      {left.layer === 'satelite' && INDEXES.map((i) => (
        <button key={i.id} className="ctl h-7 px-2 text-xs" aria-pressed={left.index === i.id} onClick={() => setLeft({ index: i.id })}>{i.label}</button>
      ))}
      {left.layer === 'colheita' && YEARS.map((y) => (
        <button key={y.y} className="ctl num h-7 px-2 text-xs" aria-pressed={left.yieldYear === y.y} onClick={() => setLeft({ yieldYear: y.y })}>{y.label}</button>
      ))}
      {left.layer === 'uso' && (
        <select aria-label="Ano do uso do solo" value={left.usoAno} onChange={(e) => setLeft({ usoAno: Number(e.target.value) })} className="ctl num h-7 bg-transparent px-1.5 text-xs">
          {USO_ANOS.map((a) => <option key={a} value={a} className="bg-surface-2">{a}</option>)}
        </select>
      )}
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      <Tip label="Comparar lado a lado" keys={['S']}>
        <button className="ctl" aria-pressed={split} onClick={() => set({ split: !split })}><Columns2 size={15} />{!compact && <span>Split</span>}</button>
      </Tip>
      <Tip label="Apresentação guiada" keys={['P']}>
        <button className="ctl ml-1 bg-accent font-medium text-accent-ink hover:bg-accent hover:text-accent-ink" onClick={startTour}><Presentation size={15} />{!compact && <span>Apresentar</span>}</button>
      </Tip>
      <Tip label="Terreno 3D" keys={['T']}>
        <button className="ctl" aria-pressed={terrain} onClick={() => set({ terrain: !terrain })}><Box size={15} />{!compact && <span>3D</span>}</button>
      </Tip>
    </div>
  );
});
