/** Estado global do HUD num store externo: cada painel assina só a fatia que usa, e o mapa nunca re-renderiza por React. */
import { useSyncExternalStore } from 'react';
import { SAT_DATES, type IndexId } from './lib/data';
import { T0 } from './lib/sim';

export type LayerId = 'satelite' | 'colheita' | 'relevo' | 'logistica';
export type Selection = { type: 'field' | 'machine' | 'route' | 'poi'; id: string } | null;
export type View = { layer: LayerId; index: IndexId; yieldYear: number };

export type State = {
  left: View; right: View; split: boolean; splitPos: number;
  dateIdx: number; time: number; playing: boolean;
  sidebar: boolean; palette: boolean; help: boolean; terrain: boolean;
  selection: Selection; farmId: string; safraId: string; query: string;
};

/** Abre na imagem mais recente com menos de 25% de nuvens, como FieldView/OneSoil. */
const lastClear = () => { for (let i = SAT_DATES.length - 1; i >= 0; i--) if (SAT_DATES[i].cloud < 25) return i; return SAT_DATES.length - 1; };

let state: State = {
  left: { layer: 'satelite', index: 'ndvi', yieldYear: 2025 },
  right: { layer: 'colheita', index: 'ndvi', yieldYear: 2025 },
  split: false, splitPos: 0.5,
  dateIdx: lastClear(), time: 10 * 60 + 40, playing: false,
  sidebar: true, palette: false, help: false, terrain: false,
  selection: null, farmId: 'aurora', safraId: '2026-27', query: '',
};
const subs = new Set<() => void>();

export const getState = () => state;
export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  subs.forEach((f) => f());
}
export function subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}

export const setLeft = (v: Partial<View>) => set((s) => ({ left: { ...s.left, ...v }, terrain: v.layer ? v.layer === 'relevo' : s.terrain }));
export const setRight = (v: Partial<View>) => set((s) => ({ right: { ...s.right, ...v } }));
export const clampTime = (t: number) => Math.max(T0, Math.min(21 * 60, t));
