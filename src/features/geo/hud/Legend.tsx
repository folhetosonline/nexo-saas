'use client';
import { memo } from 'react';
import { RAMPS, cssGradient, type RampId } from '../lib/colormap';
import { SAT_DATES } from '../lib/data';
import { useStore, type View } from '../store';
import { CLASSES } from '@/lib/sat/mapbiomas-classes';

const USO_LEG = [39, 41, 62, 20, 46, 9, 15, 21, 3, 4, 12, 33].map((i) => CLASSES[i]);

const rampOf = (v: View): RampId | null => v.layer === 'satelite' ? v.index : v.layer === 'colheita' ? 'produtividade' : v.layer === 'relevo' ? 'relevo' : null;
const STATUS = [['#9BE15D', 'Colhendo'], ['#5AB8F2', 'Em rota'], ['#ECEDEF', 'Carga/descarga'], ['#F2665A', 'Fila/espera'], ['#8A8F98', 'Parado']];

/** Legenda fixa (mesma cor = mesmo valor em qualquer data). No split, cada lado tem a sua. */
export const Legend = memo(function Legend({ side }: { side: 'left' | 'right' }) {
  const v = useStore((s) => s[side]), dateIdx = useStore((s) => s.dateIdx);
  const id = rampOf(v);
  const live = useStore((s) => s.live.server);
  const ctx = v.layer === 'uso' ? `${live ? 'MapBiomas' : 'Simulado'} · ${v.usoAno}` : v.layer === 'satelite' ? new Date(SAT_DATES[dateIdx].date + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : v.layer === 'colheita' ? `Safra ${v.yieldYear}/${String(v.yieldYear + 1).slice(2)}` : v.layer === 'relevo' ? 'Curvas a cada 2 m' : 'Frota';
  return (
    <div className="hud w-[232px] px-3 py-2.5" aria-label={`Legenda ${side === 'left' ? 'principal' : 'comparação'}`}>
      <div className="mb-1.5 flex items-baseline justify-between text-xs"><span className="font-medium text-fg">{id ? RAMPS[id].label : v.layer === 'uso' ? 'Uso do solo' : 'Status da frota'}</span><span className="num text-2xs text-fg-3">{ctx}</span></div>
      {id ? (<>
        <div className="h-2.5 rounded-sm" style={{ background: cssGradient(id) }} />
        <div className="relative mt-1 h-3.5">
          {RAMPS[id].ticks.map((t) => <span key={t} className="num absolute -translate-x-1/2 text-2xs text-fg-2" style={{ left: `${((t - RAMPS[id].min) / (RAMPS[id].max - RAMPS[id].min)) * 100}%` }}>{t}</span>)}
        </div>
        {RAMPS[id].unit && <div className="text-right text-2xs text-fg-3">{RAMPS[id].unit}</div>}
      </>) : v.layer === 'uso' ? (
        <ul className="grid grid-cols-2 gap-x-2 gap-y-1">{USO_LEG.map((c) => <li key={c.id} className="flex items-center gap-1.5 text-2xs text-fg-2" title={c.nome}><span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: c.cor }} /><span className="truncate">{c.id === 41 ? 'Milho e outras' : c.id === 4 ? 'Cerrado' : c.id === 33 ? 'Água' : c.id === 12 ? 'Campo nativo' : c.id === 21 ? 'Mosaico' : c.id === 3 ? 'Floresta' : c.nome}</span></li>)}</ul>
      ) : (
        <ul className="grid grid-cols-2 gap-x-2 gap-y-1">{STATUS.map(([c, l]) => <li key={l} className="flex items-center gap-1.5 text-2xs text-fg-2"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{l}</li>)}</ul>
      )}
      {v.layer === 'uso' && <div className="mt-1.5 text-2xs text-fg-3">Pecuária = área de pastagem detectada; não conta animais.</div>}
      {side === 'left' && <CarLegenda />}
    </div>
  );
});

const PORTE_COR = [['#9BE15D', 'Pequeno', 'até 4 MF', 'pequeno'], ['#F5B544', 'Médio', '4 a 15 MF', 'medio'], ['#F2665A', 'Grande', 'acima de 15 MF', 'grande']] as const;
/** Imóveis rurais reais do CAR na tela, por porte em módulos fiscais. */
function CarLegenda() {
  const car = useStore((s) => s.car);
  const server = useStore((s) => s.live.server);
  if (!server) return null;
  return (
    <div className="mt-2 border-t border-white/10 pt-2">
      <div className="mb-1 flex items-baseline justify-between text-xs"><span className="font-medium text-fg">Imóveis rurais (CAR real)</span><span className="text-2xs text-fg-3">SICAR</span></div>
      <ul className="grid gap-0.5">{PORTE_COR.map(([c, l, f, k]) => <li key={k} className="flex items-center gap-1.5 text-2xs text-fg-2"><span className="h-2 w-2 rounded-sm" style={{ background: c }} /><span className="flex-1">{l} <span className="text-fg-3">({f})</span></span>{car && !car.carregando && !car.erro && <span className="num">{(car[k] ?? 0).toLocaleString('pt-BR')}</span>}</li>)}</ul>
      <div className="mt-1 text-2xs text-fg-3">Afastado, cada círculo é um município (Censo Agro 2017): tamanho = nº de estabelecimentos, cor = parte da área nos grandes.</div>
      <div className="mt-1 text-2xs text-fg-3">{!car ? 'Aproxime o mapa de uma região rural para ver os imóveis.' : car.carregando ? 'Consultando o SICAR…' : car.erro ? `SICAR fora do ar: ${car.erro}` : `${(car.mostrados ?? 0).toLocaleString('pt-BR')} imóveis na tela${car.total && car.total > (car.mostrados ?? 0) ? ` (de ${car.total.toLocaleString('pt-BR')} na área)` : ''}. Clique para ver o porte.`}</div>
    </div>
  );
}
