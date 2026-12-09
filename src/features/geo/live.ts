'use client';
import { lastClear, setSatDates, type SatDate } from './lib/data';
import { getState, set } from './store';

/**
 * Liga o mapa às fontes reais quando o servidor tem as chaves: Sentinel-2 ao vivo (NDVI, NDRE e umidade a cada passagem)
 * e satélite do Google como fundo. Sem servidor (prévia) ou sem chave, o mapa segue com os dados simulados.
 * Reconsulta as passagens a cada 30 minutos enquanto a tela está aberta.
 */
let started = false;

async function sat() {
  try {
    const r = await fetch('/api/sat/cenas', { cache: 'no-store' });
    if (!r.ok) throw new Error(`erro ${r.status}`);
    set((s) => ({ live: { ...s.live, server: true } }));
    const j = (await r.json()) as { ativo: boolean; cenas?: SatDate[]; motivo?: string; consultadoEm?: string };
    if (!j.ativo || !j.cenas?.length) { set((s) => ({ live: { ...s.live, sat: false, satMotivo: j.motivo } })); return; }
    const prevLast = getState().live.sat ? undefined : null;
    setSatDates(j.cenas);
    set((s) => ({ live: { ...s.live, sat: true, satMotivo: undefined, atualizado: j.consultadoEm }, dateIdx: prevLast === null || s.dateIdx >= j.cenas!.length ? lastClear() : s.dateIdx }));
  } catch (e) {
    set((s) => ({ live: { ...s.live, satMotivo: e instanceof Error ? e.message : String(e) } }));
  }
}

async function google() {
  try {
    const r = await fetch('/api/mapa/google', { cache: 'no-store' });
    if (!r.ok) return;
    const j = (await r.json()) as { ativo: boolean; tiles?: string };
    if (j.ativo && j.tiles) set((s) => ({ live: { ...s.live, google: j.tiles! } }));
  } catch { /* prévia sem servidor */ }
}

export function connectLive() {
  if (started || typeof window === 'undefined' || location.protocol === 'file:') return;
  started = true;
  void google(); void sat();
  setInterval(() => { if (document.visibilityState === 'visible') void sat(); }, 30 * 60_000);
}
