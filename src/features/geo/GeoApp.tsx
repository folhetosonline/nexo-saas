'use client';
import { useEffect, useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { MapView, resetNorth, zoomBy } from './map/MapView';
import { getState, set, setLeft, useStore, type LayerId } from './store';
import { Sidebar } from './hud/Sidebar';
import { BuscaProdutor } from './hud/BuscaProdutor';
import { LayerDock } from './hud/LayerDock';
import { Inspector } from './hud/Inspector';
import { Timeline, stepTimeline } from './hud/Timeline';
import { Legend } from './hud/Legend';
import { CommandPalette } from './hud/CommandPalette';
import { FleetStatus, HelpOverlay, MapControls, SplitDivider } from './hud/Controls';
import { CommandFrame } from './hud/CommandFrame';
import { SourceModal } from './hud/SourceModal';
import { Tour, endTour, startTour, stepTour } from './hud/Tour';
import { connectLive } from './live';
import type { ClienteId } from '@/lib/clientes';

const KEY_LAYER: Record<string, LayerId> = { '1': 'satelite', '2': 'colheita', '3': 'relevo', '4': 'logistica', '5': 'uso' };

/** Atalhos globais. Ignorados enquanto o foco está num campo de texto (exceto ⌘K e Esc). */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); set({ palette: !s.palette }); return; }
      if (e.key === 'Escape' && s.source) { set({ source: null }); return; }
      if (s.source) return;
      if (e.key === 'Escape' && s.tour !== null && !s.palette && !s.help) { endTour(); return; }
      if (e.key === 'Escape') { if (s.palette || s.help) set({ palette: false, help: false }); else if (s.selection) set({ selection: null }); else if (s.split) set({ split: false }); return; }
      const t = e.target as HTMLElement;
      if (s.tour !== null && !s.palette && !s.help) {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); stepTour(1); return; }
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); stepTour(-1); return; }
        if (e.key === ' ') { e.preventDefault(); set({ tourAuto: !s.tourAuto }); return; }
      }
      if (s.palette || e.metaKey || e.ctrlKey || e.altKey || t.closest('input:not([type="range"]), textarea, [contenteditable="true"]')) return;
      // range e divisor tratam as próprias setas
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && t.closest('input[type="range"], [role="separator"]')) return;
      if (KEY_LAYER[e.key]) { setLeft({ layer: KEY_LAYER[e.key] }); return; }
      switch (e.key) {
        case '[': set({ sidebar: !s.sidebar }); break;
        case 's': case 'S': set({ split: !s.split }); break;
        case 't': case 'T': set({ terrain: !s.terrain }); break;
        case 'n': case 'N': resetNorth(); break;
        case '+': case '=': zoomBy(1); break;
        case '-': zoomBy(-1); break;
        case '?': set({ help: !s.help }); break;
        case 'p': case 'P': if (s.tour === null) startTour(); break;
        case 'ArrowLeft': e.preventDefault(); stepTimeline(-1); break;
        case 'ArrowRight': e.preventDefault(); stepTimeline(1); break;
        case ' ': if (t.tagName !== 'BUTTON') { e.preventDefault(); set({ playing: !s.playing }); } break;
      }
    };
    window.addEventListener('keydown', onKey);
    // link direto para a apresentação: /mapa#demo
    const auto = window.location.hash === '#demo' ? setTimeout(startTour, 1200) : undefined;
    return () => { clearTimeout(auto); window.removeEventListener('keydown', onKey); };
  }, []);
}

export function GeoApp({ cliente }: { cliente: ClienteId }) {
  useShortcuts();
  useEffect(() => { connectLive(); }, []);
  const split = useStore((s) => s.split), splitPos = useStore((s) => s.splitPos), sidebar = useStore((s) => s.sidebar);
  const hasSel = useStore((s) => s.selection !== null), layer = useStore((s) => s.left.layer);
  // Faixa livre entre os painéis laterais: dock, timeline e legendas se acomodam nela.
  const L = sidebar ? 324 : 72, R = hasSel ? 404 : 12;
  const [vw, setVw] = useState(1440);
  useEffect(() => { const f = () => setVw(window.innerWidth); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  // Tablet: abrir o inspetor recolhe a árvore de talhões para o mapa não sumir entre os dois painéis.
  useEffect(() => { if (hasSel && vw < 1280 && getState().sidebar) set({ sidebar: false }); }, [hasSel, vw]);
  const touring = useStore((s) => s.tour !== null);
  const compact = touring || vw - L - R - 56 < 900; // dock sem rótulos quando a faixa central aperta (tablet, inspetor aberto)
  return (
    <Tooltip.Provider delayDuration={250}>
      <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-canvas text-fg">
        <MapView side="left" />
        <CommandFrame />
        {split && (<>
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${splitPos * 100}%)` }}><MapView side="right" /></div>
          <SplitDivider />
        </>)}

        <div className="pointer-events-none absolute inset-0 z-20">
          <div className="pointer-events-none absolute top-3 flex justify-center" style={{ left: L, right: R + 56 }}><LayerDock compact={compact} /></div>
          {!touring && <div className="pointer-events-none absolute flex justify-center" style={{ left: L, right: R + 56, top: 62 }}><BuscaProdutor /></div>}
          <div className="pointer-events-auto absolute" style={{ left: L, bottom: 124 }}><Legend side="left" /></div>
          {split && <div className="pointer-events-auto absolute" style={{ right: R, bottom: 124 }}><Legend side="right" /></div>}
          <div className="absolute flex flex-col items-end gap-2" style={{ right: R, top: 12 }}>
            <MapControls />
            {layer === 'logistica' && !hasSel && <FleetStatus />}
          </div>
          <div className="absolute bottom-[40px]" style={{ left: L, right: R }}><Timeline /></div>
        </div>

        <Tour left={L} />
        <Sidebar cliente={cliente} />
        <Inspector />
        <CommandPalette />
        <HelpOverlay />
        <SourceModal />
      </div>
    </Tooltip.Provider>
  );
}
