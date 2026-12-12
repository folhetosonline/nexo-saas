/** Estado global do HUD num store externo: cada painel assina só a fatia que usa, e o mapa nunca re-renderiza por React. */
import { useSyncExternalStore } from 'react';
import { SAT_DATES, lastClear, type IndexId } from './lib/data';
export { lastClear };
import { T0 } from './lib/sim';

export type LayerId = 'satelite' | 'colheita' | 'relevo' | 'logistica' | 'uso';
export type Selection = { type: 'field' | 'machine' | 'route' | 'poi' | 'producer'; id: string } | null;
export type View = { layer: LayerId; index: IndexId; yieldYear: number; usoAno: number };
export type Filtros = { tipo: '' | 'produtor' | 'instituicao'; culturas: number[]; uf: string; areaMin: number };

export type State = {
  left: View; right: View; split: boolean; splitPos: number;
  dateIdx: number; time: number; playing: boolean;
  sidebar: boolean; palette: boolean; help: boolean; terrain: boolean;
  selection: Selection; farmId: string; safraId: string; query: string;
  cursor: [number, number] | null; tour: number | null; tourAuto: boolean; source: string | null;
  /** Fontes reais ligadas: Sentinel-2 ao vivo (tiles e séries pelo servidor) e satélite do Google como fundo. */
  live: { sat: boolean; google: string | null; server: boolean; satMotivo?: string; atualizado?: string };
  filtros: Filtros;
  /** Imóveis reais do CAR na área visível (aparecem ao aproximar o mapa). */
  car: CarInfo;
};
export type CarInfo = { carregando: boolean; total?: number; mostrados?: number; pequeno?: number; medio?: number; grande?: number; erro?: string } | null;


let state: State = {
  left: { layer: 'satelite', index: 'ndvi', yieldYear: 2025, usoAno: 2024 },
  right: { layer: 'colheita', index: 'ndvi', yieldYear: 2025, usoAno: 2024 },
  split: false, splitPos: 0.5,
  dateIdx: lastClear(), time: 10 * 60 + 40, playing: false,
  sidebar: true, palette: false, help: false, terrain: false,
  selection: null, farmId: 'aurora', safraId: '2026-27', query: '',
  cursor: null, tour: null, tourAuto: true, source: null,
  live: { sat: false, google: null, server: false },
  filtros: { tipo: '', culturas: [], uf: '', areaMin: 0 },
  car: null,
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
