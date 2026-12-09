'use client';
import { memo, useEffect, useState } from 'react';
import { FIELDS, SAT_DATES, elevation, indexFn, productivity } from '../lib/data';
import { pointInRing } from '../lib/geo';
import { RAMPS } from '../lib/colormap';
import { hhmm } from '../lib/sim';
import { useStore } from '../store';

const dms = (v: number, pos: string, neg: string) => {
  const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60;
  return `${String(d).padStart(2, '0')}°${String(m).padStart(2, '0')}'${s.toFixed(1).padStart(4, '0')}"${v < 0 ? neg : pos}`;
};

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const i = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(i); }, []);
  if (!now) return null;
  const t = now.toLocaleTimeString('pt-BR', { timeZone: 'America/Cuiaba', hour12: false });
  const d = now.toLocaleDateString('pt-BR', { timeZone: 'America/Cuiaba', day: '2-digit', month: 'short' }).replace('.', '').toUpperCase();
  return <span>{d} {t} <span className="text-fg-3">MT</span></span>;
}

/** Sonda: o que está sob o cursor, no índice da camada ativa. */
function Probe() {
  const c = useStore((s) => s.cursor), v = useStore((s) => s.left), dateIdx = useStore((s) => s.dateIdx), time = useStore((s) => s.time), liveSat = useStore((s) => s.live.sat);
  if (!c) return <span className="text-fg-3">MOVA O CURSOR SOBRE O MAPA PARA SONDAR</span>;
  const [lon, lat] = c, f = FIELDS.find((x) => pointInRing(c, x.ring));
  let val = '';
  if (f && v.layer === 'satelite') val = liveSat ? `${RAMPS[v.index].label.split(' ')[0]} AO VIVO · CLIQUE NO TALHÃO PARA MEDIR` : `${RAMPS[v.index].label.split(' ')[0]} ${indexFn[v.index](lon, lat, SAT_DATES[dateIdx].date).toFixed(2)}`;
  if (f && v.layer === 'colheita') val = `PROD ${productivity(lon, lat, v.yieldYear).toFixed(1)} sc/ha`;
  if (v.layer === 'logistica') val = `SIM ${hhmm(time)}`;
  return (
    <span>
      {dms(lat, 'N', 'S')} {dms(lon, 'L', 'O')}
      <span className="text-fg-3"> · </span>ALT {elevation(lon, lat).toFixed(0)} m
      {f && <><span className="text-fg-3"> · </span><span className="text-accent">{f.name.toUpperCase()}</span></>}
      {val && <><span className="text-fg-3"> · </span>{val}</>}
    </span>
  );
}

/** Moldura de centro de comando: telemetria no rodapé, cantos, retícula e vinheta. Só decoração e leitura; não captura cliques do mapa. */
export const CommandFrame = memo(function CommandFrame() {
  const layer = useStore((s) => s.left.layer), tour = useStore((s) => s.tour), dateIdx = useStore((s) => s.dateIdx), live = useStore((s) => s.live);
  const sd = SAT_DATES[dateIdx];
  const layerName = { satelite: 'SATÉLITE', colheita: 'COLHEITA', relevo: 'RELEVO', logistica: 'LOGÍSTICA', uso: 'USO DO SOLO' }[layer];
  return (<>
    <div className="geo-vignette pointer-events-none absolute inset-0 z-10" aria-hidden />
    <div className="pointer-events-none absolute inset-2 z-10" aria-hidden>
      <span className="geo-corner left-0 top-0 border-l-2 border-t-2" /><span className="geo-corner right-0 top-0 border-r-2 border-t-2" />
      <span className="geo-corner bottom-0 left-0 border-b-2 border-l-2" /><span className="geo-corner bottom-0 right-0 border-b-2 border-r-2" />
    </div>
    <svg className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-white/45" width="44" height="44" viewBox="0 0 44 44" aria-hidden>
      <circle cx="22" cy="22" r="9" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M22 0v10M22 34v10M0 22h10M34 22h10" stroke="currentColor" strokeWidth="1" />
      <circle cx="22" cy="22" r="1.4" fill="#9BE15D" />
    </svg>
    <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex h-[30px] items-center gap-4 overflow-hidden whitespace-nowrap border-t border-line bg-canvas/85 px-4 font-mono text-[11px] tracking-wide text-fg-2 backdrop-blur" aria-label="Telemetria">
      <span className="flex items-center gap-1.5 text-accent"><span className="geo-blink h-1.5 w-1.5 rounded-full bg-accent" />LINK OK</span>
      <span>NEXO//OPS AGRO</span>
      <span className="hidden lg:inline">CAMADA {layerName}</span>
      <span className="hidden xl:inline">SENTINEL-2 L2A · {sd.date} · NUVENS {sd.cloud}%</span>
      <span className={live.sat ? 'text-accent' : 'text-fg-3'} title={live.satMotivo}>{live.sat ? '● AO VIVO' : 'SIMULADO'}</span>
      {live.google && <span className="hidden lg:inline">BASE GOOGLE</span>}
      <span className="min-w-0 flex-1 truncate text-center"><Probe /></span>
      {tour !== null && <span className="rounded-sm bg-accent px-1.5 font-semibold text-accent-ink">MODO APRESENTAÇÃO</span>}
      <Clock />
    </footer>
  </>);
});
