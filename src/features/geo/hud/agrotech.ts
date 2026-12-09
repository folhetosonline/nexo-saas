'use client';
import { useSyncExternalStore } from 'react';
import { montarDossie } from '@/lib/agrotech/engine';
import { climaExemplo, ndviExemplo, produtividadeExemplo } from '@/lib/agrotech/sample';
import { FONTES } from '@/lib/agrotech/sources';
import type { Dossie } from '@/lib/agrotech/types';
import { farmGeo } from '../lib/data';

/**
 * Dossiê Agrotech da Santa Aurora para a apresentação. No app, vem da API (fontes reais, guardado por 3 dias).
 * Sem servidor (prévia) ou se as fontes falharem, monta o mesmo dossiê com as séries de exemplo, marcado como exemplo.
 */
type St = { d: Dossie | null; accountId: string | null; status: 'idle' | 'carregando' | 'real' | 'exemplo'; erro?: string };
let st: St = { d: null, accountId: null, status: 'idle' };
const subs = new Set<() => void>();
const emit = (n: St) => { st = n; subs.forEach((f) => f()); };

function exemplo(): Dossie {
  const agora = new Date(), inicio = `${agora.getFullYear() - 6}-09-01`, fim = new Date(agora.getTime() - 3 * 864e5).toISOString().slice(0, 10);
  const g = farmGeo('aurora');
  return montarDossie({
    local: { ...g, ibge: 5107925, nome: 'Fazenda Santa Aurora (exemplo)' },
    clima: climaExemplo(inicio, fim), ndvi: ndviExemplo(inicio, fim), prod: produtividadeExemplo(),
    fontes: Object.values(FONTES).map((f) => ({ ...f, ok: true, registros: 0, erro: 'modo demonstração' })), exemplo: true, agora,
  });
}

export function loadAgrotech() {
  if (st.status !== 'idle') return;
  emit({ ...st, status: 'carregando' });
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 70000);
  fetch('/api/agrotech/mapa/aurora', { signal: ctl.signal })
    .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `erro ${r.status}`); return j as { dossier: Dossie; accountId: string }; })
    .then((j) => emit({ d: j.dossier, accountId: j.accountId, status: j.dossier.exemplo ? 'exemplo' : 'real' }))
    .catch((e) => emit({ d: exemplo(), accountId: null, status: 'exemplo', erro: e instanceof Error ? e.message : String(e) }))
    .finally(() => clearTimeout(t));
}

export const useAgrotech = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st, () => st);
export const getAgrotech = () => st;
