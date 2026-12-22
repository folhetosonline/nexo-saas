'use client';
import { memo, useMemo } from 'react';
import { ChevronDown, PanelLeft, Search, Command } from 'lucide-react';
import { FARMS, FIELDS, SAFRAS, SAT_DATES, ndvi, sampleField } from '../lib/data';
import { colorAt } from '../lib/colormap';
import { set, useStore } from '../store';
import { flyToField } from '../map/MapView';
import { Tip } from './ui';
import { FiltrosBusca, ResultadosBusca } from './Busca';
import { ClienteSwitcher } from '@/components/ClienteSwitcher';
import { ModuloSwitcher } from '@/components/ModuloSwitcher';
import { NexoWordmark } from '@/components/NexoWordmark';
import type { ClienteId } from '@/lib/clientes';

/** Tendência de vigor por talhão: NDVI médio na data atual vs 2 imagens antes. Calculado uma vez por data. */
function useTrends(dateIdx: number) {
  return useMemo(() => {
    const d = SAT_DATES[dateIdx].date, p = SAT_DATES[Math.max(0, dateIdx - 2)].date;
    return Object.fromEntries(FIELDS.map((f) => {
      const now = sampleField(f, (x, y) => ndvi(x, y, d), 8).mean, before = sampleField(f, (x, y) => ndvi(x, y, p), 8).mean;
      return [f.id, { now, delta: now - before }];
    }));
  }, [dateIdx]);
}

export const Sidebar = memo(function Sidebar({ cliente }: { cliente: ClienteId }) {
  const open = useStore((s) => s.sidebar), query = useStore((s) => s.query), sel = useStore((s) => s.selection);
  const safraId = useStore((s) => s.safraId), dateIdx = useStore((s) => s.dateIdx);
  const trends = useTrends(dateIdx);
  const q = query.trim().toLowerCase();

  if (!open) return (
    <div className="hud absolute left-3 top-3 z-20 flex flex-col items-center gap-1 p-1.5">
      <Tip label="Abrir painel" keys={['[']} side="right"><button className="ctl px-2" aria-label="Abrir painel" onClick={() => set({ sidebar: true })}><PanelLeft size={16} /></button></Tip>
      <Tip label="Buscar" keys={['⌘', 'K']} side="right"><button className="ctl px-2" aria-label="Buscar" onClick={() => set({ palette: true })}><Search size={16} /></button></Tip>
    </div>
  );

  return (
    <aside className="hud absolute bottom-[40px] left-3 top-3 z-20 flex w-[300px] flex-col overflow-hidden" aria-label="Fazendas, safras e talhões">
      <header className="flex items-center gap-2 px-3 pb-2 pt-3">
        <a href="/visao" className="nexo-brand min-w-0 flex-1 rounded-md" aria-label="nexo, voltar para a visão geral"><NexoWordmark width={84} color="#e3f8f1" /></a>
        <Tip label="Recolher" keys={['[']}><button className="ctl px-2" aria-label="Recolher painel" onClick={() => set({ sidebar: false })}><PanelLeft size={16} /></button></Tip>
      </header>
      <div className="flex flex-col gap-1.5 px-3 pb-2"><ClienteSwitcher atual={cliente} /><ModuloSwitcher atual="agro" /></div>
      <div className="px-3 pb-2">
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 focus-within:border-line-strong">
          <Search size={14} className="text-fg-3" />
          <input value={query} onChange={(e) => set({ query: e.target.value })} placeholder="CNPJ, produtor, fazenda ou cultura…" aria-label="Buscar por CNPJ, produtor, fazenda ou cultura" className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3" />
          <button onClick={() => set({ palette: true })} className="flex items-center gap-0.5" aria-label="Abrir paleta de comandos"><span className="kbd"><Command size={10} /></span><span className="kbd">K</span></button>
        </label>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
        <div className="-mx-1.5"><FiltrosBusca /></div>
        <ResultadosBusca />
        {FARMS.map((farm) => (
          <div key={farm.id} className="mb-1">
            <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-fg-2"><ChevronDown size={14} className="text-fg-3" />{farm.name}<span className="ml-auto text-2xs text-fg-3">{farm.city}</span></div>
            {SAFRAS.map((sf) => {
              const hit = FIELDS.filter((f) => f.farmId === farm.id && (!q || `${f.name} ${f.variety} ${f.id}`.toLowerCase().includes(q)));
              const fields = hit.length ? hit : FIELDS.filter((f) => f.farmId === farm.id);
              const total = fields.reduce((s, f) => s + f.ha, 0);
              const active = sf.id === safraId;
              return (
                <div key={sf.id} className="ml-3 border-l border-line pl-1.5">
                  <button onClick={() => set({ safraId: sf.id })} aria-expanded={active} className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs ${active ? 'text-fg' : 'text-fg-3 hover:text-fg-2'}`}>
                    <ChevronDown size={13} className={active ? '' : '-rotate-90'} />{sf.label}
                    <span className={`ml-auto rounded px-1.5 text-2xs ${sf.status === 'em curso' ? 'bg-accent/15 text-accent' : 'bg-white/5 text-fg-3'}`}>{sf.status}</span>
                  </button>
                  {active && <ul className="pb-1">
                    {fields.map((f) => {
                      const t = trends[f.id], isSel = sel?.type === 'field' && sel.id === f.id;
                      const dot = sf.status === 'colhida' ? '#8A8F98' : colorAt('ndvi', t.now);
                      return (
                        <li key={f.id}>
                          <button onClick={() => { set({ selection: { type: 'field', id: f.id }, ...(sf.status === 'colhida' ? {} : {}) }); flyToField(f.id); }}
                            className={`group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors ${isSel ? 'bg-surface-3 text-fg shadow-[inset_0_0_0_1px_var(--color-line-strong)]' : 'text-fg-2 hover:bg-hover hover:text-fg'}`}>
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot }} aria-hidden />
                            <span className="truncate">{f.name}</span>
                            <span className="num ml-auto text-2xs text-fg-3">{f.ha} ha</span>
                            {sf.status === 'em curso' && <span className={`num w-10 text-right text-2xs ${t.delta < 0.02 ? 'text-warn' : 'text-fg-3'}`} title="Variação do NDVI em 10 dias">{t.delta >= 0 ? '+' : ''}{t.delta.toFixed(2)}</span>}
                          </button>
                        </li>
                      );
                    })}
                    {!fields.length && <li className="px-2 py-1.5 text-xs text-fg-3">Nenhum talhão com “{query}”.</li>}
                    <li className="px-2 pt-1 text-2xs text-fg-3 num">{fields.length} talhões · {total.toLocaleString('pt-BR')} ha</li>
                  </ul>}
                </div>
              );
            })}
          </div>
        ))}
      </nav>
      <footer className="border-t border-line px-3 py-2 text-2xs text-fg-3">Geometrias, índices e frota simulados para validação de UX.</footer>
    </aside>
  );
});
