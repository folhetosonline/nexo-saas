'use client';
import { Command } from 'cmdk';
import { Satellite, Sprout, Wheat, Mountain, Truck, Columns2, Box, Map as MapIcon, Warehouse, Tractor, Calendar, Keyboard, PanelLeft } from 'lucide-react';
import { FIELDS, FARMS, POIS, SAT_DATES } from '../lib/data';
import { MACHINES, ROUTES } from '../lib/sim';
import { getState, set, setLeft, useStore, type LayerId } from '../store';
import { flyTo, flyToField } from '../map/MapView';
import { getSim } from '../sim-cache';
import { T0 } from '../lib/sim';

const LAYER_ICONS: Record<LayerId, typeof Satellite> = { satelite: Satellite, colheita: Wheat, relevo: Mountain, logistica: Truck, uso: Sprout };

/** Paleta ⌘K (Linear): busca talhões, máquinas e ações num só lugar. */
export function CommandPalette() {
  const open = useStore((s) => s.palette);
  if (!open) return null;
  const close = () => set({ palette: false });
  const run = (f: () => void) => () => { f(); close(); };
  const item = 'flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm text-fg-2 data-[selected=true]:bg-surface-3 data-[selected=true]:text-fg';
  const group = 'px-1 pb-1 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-3';
  const sim = getSim();
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-[14vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <Command label="Paleta de comandos" className="hud w-[min(620px,92vw)] overflow-hidden" loop
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}>
        <Command.Input autoFocus placeholder="Buscar talhão, máquina, camada ou ação…" className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] text-fg outline-none placeholder:text-fg-3" />
        <Command.List className="max-h-[56vh] overflow-y-auto py-1">
          <Command.Empty className="px-4 py-6 text-center text-sm text-fg-3">Nada encontrado.</Command.Empty>
          <Command.Group heading="Camadas" className={group}>
            {(['satelite', 'colheita', 'relevo', 'logistica', 'uso'] as LayerId[]).map((l, i) => { const I = LAYER_ICONS[l]; return (
              <Command.Item key={l} value={`camada ${l}`} onSelect={run(() => setLeft({ layer: l }))} className={item}><I size={15} />Camada: {['Satélite / NDVI', 'Colheita / Produtividade', 'Relevo / curvas de nível', 'Logística & frota', 'Uso do solo / culturas e pastagem'][i]}<span className="kbd ml-auto">{i + 1}</span></Command.Item>); })}
          </Command.Group>
          <Command.Group heading="Talhões" className={group}>
            {FIELDS.map((f) => (
              <Command.Item key={f.id} value={`talhão ${f.name} ${f.id} ${f.variety} ${FARMS.find((x) => x.id === f.farmId)?.name}`} onSelect={run(() => { set({ selection: { type: 'field', id: f.id } }); flyToField(f.id); })} className={item}>
                <MapIcon size={15} />{f.name}<span className="text-xs text-fg-3">{FARMS.find((x) => x.id === f.farmId)?.name}</span><span className="num ml-auto text-xs text-fg-3">{f.ha} ha</span>
              </Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading="Frota e logística" className={group}>
            {MACHINES.map((m) => (
              <Command.Item key={m.id} value={`máquina ${m.name} ${m.id} ${m.model}`} onSelect={run(() => { setLeft({ layer: 'logistica' }); set({ selection: { type: 'machine', id: m.id } }); flyTo(sim.frames[m.id][Math.max(0, getState().time - T0)].pos, 14.6); })} className={item}>
                {m.kind === 'colheitadeira' ? <Tractor size={15} /> : <Truck size={15} />}{m.name}<span className="ml-auto text-xs text-fg-3">{m.model}</span>
              </Command.Item>
            ))}
            {POIS.map((p) => <Command.Item key={p.id} value={`local ${p.name}`} onSelect={run(() => { setLeft({ layer: 'logistica' }); set({ selection: { type: 'poi', id: p.id } }); flyTo(p.at, 14.4); })} className={item}><Warehouse size={15} />{p.name}</Command.Item>)}
            {ROUTES.map((r) => <Command.Item key={r.id} value={`rota ${r.name}`} onSelect={run(() => { setLeft({ layer: 'logistica' }); set({ selection: { type: 'route', id: r.id } }); })} className={item}><Truck size={15} />Rota: {r.name}</Command.Item>)}
          </Command.Group>
          <Command.Group heading="Ações" className={group}>
            <Command.Item value="comparar split lado a lado" onSelect={run(() => set((s) => ({ split: !s.split })))} className={item}><Columns2 size={15} />Alternar comparação lado a lado<span className="kbd ml-auto">S</span></Command.Item>
            <Command.Item value="terreno 3d" onSelect={run(() => set((s) => ({ terrain: !s.terrain })))} className={item}><Box size={15} />Alternar terreno 3D<span className="kbd ml-auto">T</span></Command.Item>
            <Command.Item value="última imagem sem nuvens" onSelect={run(() => { const i = [...SAT_DATES].map((d, k) => [d, k] as const).reverse().find(([d]) => d.cloud < 25)?.[1] ?? 0; setLeft({ layer: 'satelite' }); set({ dateIdx: i }); })} className={item}><Calendar size={15} />Ir para a última imagem sem nuvens</Command.Item>
            <Command.Item value="painel lateral" onSelect={run(() => set((s) => ({ sidebar: !s.sidebar })))} className={item}><PanelLeft size={15} />Mostrar/ocultar painel de talhões<span className="kbd ml-auto">[</span></Command.Item>
            <Command.Item value="atalhos teclado ajuda" onSelect={run(() => set({ help: true }))} className={item}><Keyboard size={15} />Atalhos de teclado<span className="kbd ml-auto">?</span></Command.Item>
          </Command.Group>
        </Command.List>
        <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-2xs text-fg-3"><span><span className="kbd">↑</span><span className="kbd ml-0.5">↓</span> navegar</span><span><span className="kbd">↵</span> abrir</span><span><span className="kbd">esc</span> fechar</span></div>
      </Command>
    </div>
  );
}
