/**
 * Simulação MOCKADA de um dia de colheita na Fazenda Santa Aurora (minuto a minuto, 06:00–21:00):
 * 3 colheitadeiras, 4 caminhões internos até o armazém (moega única, 18 min por descarga) e
 * 2 carretas de expedição até o terminal da cooperativa. A moega é o gargalo de propósito.
 */
import { FIELDS, POIS } from './data';
import { along, lineLength, type LngLat } from './geo';

export const T0 = 6 * 60, T1 = 21 * 60;
export type Status = 'colhendo' | 'aguardando caminhão' | 'carregando' | 'em rota' | 'na fila' | 'descarregando' | 'retornando' | 'parado';
export type Machine = { id: string; name: string; kind: 'colheitadeira' | 'caminhão' | 'carreta'; model: string; fieldId?: string; route: string };
export type Frame = { pos: LngLat; status: Status; speed: number; load: number; fuel: number };
export type Alert = { t: number; level: 'warn' | 'danger'; text: string; machineId?: string; poiId?: string };

const ROAD_Y = -12.5132;
const ARM = POIS[0].at, TERM = POIS[1].at;
const HARV_FIELDS = ['A4', 'A5', 'A6'];
const fld = (id: string) => FIELDS.find((f) => f.id === id)!;
const loadPoint = (fid: string): LngLat => [fld(fid).center[0], ROAD_Y];
const toArm = (fid: string): LngLat[] => [loadPoint(fid), [-55.7262, ROAD_Y], [-55.7262, -12.5075], ARM];
const toTerm: LngLat[] = [ARM, [-55.705, -12.5075], [-55.698, -12.522], [-55.684, -12.536], TERM];

export const ROUTES = [
  ...HARV_FIELDS.map((f) => ({ id: `r-${f}`, name: `${fld(f).name} → Armazém`, line: toArm(f), kind: 'interna' as const })),
  { id: 'r-exp', name: 'Armazém → Terminal da cooperativa', line: toTerm, kind: 'expedição' as const },
];

export const MACHINES: Machine[] = [
  { id: 'H1', name: 'Colheitadeira 01', kind: 'colheitadeira', model: 'S790 · 40 pés', fieldId: 'A4', route: 'r-A4' },
  { id: 'H2', name: 'Colheitadeira 02', kind: 'colheitadeira', model: 'S790 · 40 pés', fieldId: 'A5', route: 'r-A5' },
  { id: 'H3', name: 'Colheitadeira 03', kind: 'colheitadeira', model: 'S780 · 35 pés', fieldId: 'A6', route: 'r-A6' },
  { id: 'T1', name: 'Caminhão 01', kind: 'caminhão', model: 'Graneleiro 30 t', route: 'r-A4' },
  { id: 'T2', name: 'Caminhão 02', kind: 'caminhão', model: 'Graneleiro 30 t', route: 'r-A5' },
  { id: 'T3', name: 'Caminhão 03', kind: 'caminhão', model: 'Graneleiro 30 t', route: 'r-A6' },
  { id: 'T4', name: 'Caminhão 04', kind: 'caminhão', model: 'Graneleiro 30 t', route: 'r-A4' },
  { id: 'E1', name: 'Carreta 01', kind: 'carreta', model: 'Bitrem 37 t', route: 'r-exp' },
  { id: 'E2', name: 'Carreta 02', kind: 'carreta', model: 'Bitrem 37 t', route: 'r-exp' },
];

const working = (t: number) => (t >= 450 && t < 720) || (t >= 780 && t < 1140); // 07:30–12:00, 13:00–19:00

function swathPos(fid: string, p: number): LngLat {
  const [a, b, c, d] = fld(fid).bbox, N = 16, k = Math.min(N - 1, Math.floor(p * N)), u = p * N - k;
  const padX = (c - a) * 0.06, padY = (d - b) * 0.05;
  const x = k % 2 === 0 ? a + padX + u * (c - a - 2 * padX) : c - padX - u * (c - a - 2 * padX);
  return [x, d - padY - (k / (N - 1)) * (d - b - 2 * padY)];
}

export type SimResult = { frames: Record<string, Frame[]>; alerts: Alert[]; trips: Record<string, number[]>; waits: number[]; harvestedHa: number[] };

export function simulate(): SimResult {
  const len = T1 - T0 + 1;
  const frames: Record<string, Frame[]> = Object.fromEntries(MACHINES.map((m) => [m.id, []]));
  const alerts: Alert[] = [];
  const trips: Record<string, number[]> = Object.fromEntries(ROUTES.map((r) => [r.id, []]));
  const waits: number[] = [];
  const harvestedHa: number[] = [];

  const H = MACHINES.filter((m) => m.kind === 'colheitadeira').map((m) => ({ m, p: 0, sinceUnload: 0, waiting: 0, fuel: 0.92 - Math.random() * 0 }));
  const T = MACHINES.filter((m) => m.kind === 'caminhão').map((m, i) => ({ m, fid: HARV_FIELDS[i % 3], phase: 'parado' as Status, until: 450 + i * 9, prog: 0, load: 0, qIn: 0, fuel: 0.8 - i * 0.05 }));
  const E = MACHINES.filter((m) => m.kind === 'carreta').map((m, i) => ({ m, phase: 'parado' as Status, until: 540 + i * 40, prog: 0, load: 0, fuel: 0.7 }));
  let pitBusyUntil = 0; const queue: number[] = []; let stock = 0; let lastQAlert = -99; const lastWaitAlert: Record<string, number> = {};
  const lenArm = Object.fromEntries(HARV_FIELDS.map((f) => [f, lineLength(toArm(f))]));
  const lenTerm = lineLength(toTerm);

  for (let t = T0; t <= T1; t++) {
    // Caminhões internos
    T.forEach((tr, i) => {
      const L = lenArm[tr.fid], v = 30 / 60; // km/min
      if (tr.phase === 'parado' && t >= tr.until && working(t)) { tr.phase = 'carregando'; tr.until = t + 22; }
      else if (tr.phase === 'carregando') {
        if (!working(t)) { /* aguarda retomada */ } else if (t >= tr.until) { tr.phase = 'em rota'; tr.prog = 0; tr.load = 30; }
      } else if (tr.phase === 'em rota') { tr.prog += v / L; if (tr.prog >= 1) { tr.phase = 'na fila'; tr.qIn = t; queue.push(i); } }
      else if (tr.phase === 'retornando') { tr.prog -= v / L; if (tr.prog <= 0) { tr.prog = 0; tr.phase = working(t) ? 'carregando' : 'parado'; tr.until = t + 22; } }
    });
    if (queue.length && t >= pitBusyUntil) {
      const i = queue.shift()!; const tr = T[i];
      waits.push(t - tr.qIn); tr.phase = 'descarregando'; tr.until = t + 18; pitBusyUntil = t + 18; trips[`r-${tr.fid}`].push(t);
    }
    T.forEach((tr) => { if (tr.phase === 'descarregando' && t >= tr.until) { tr.phase = 'retornando'; tr.prog = 1; tr.load = 0; stock += 30; } });
    if (queue.length >= 2 && t - lastQAlert > 30) { alerts.push({ t, level: queue.length >= 3 ? 'danger' : 'warn', text: `Fila na moega do armazém: ${queue.length} caminhões`, poiId: 'arm-aurora' }); lastQAlert = t; }

    // Colheitadeiras: só avançam se há caminhão carregando no ponto do talhão ou tanque com folga
    H.forEach((h) => {
      const truckHere = T.some((tr) => tr.fid === h.m.fieldId && tr.phase === 'carregando');
      let st: Status = 'parado';
      if (working(t)) {
        if (truckHere) h.sinceUnload = 0;
        if (h.sinceUnload > 28 && !truckHere) { st = 'aguardando caminhão'; h.waiting++; }
        else { st = 'colhendo'; h.p = Math.min(0.999, h.p + 1 / 820); h.sinceUnload++; h.waiting = 0; }
        if (h.waiting === 15 && t - (lastWaitAlert[h.m.id] ?? -99) > 45) { alerts.push({ t, level: 'warn', text: `${h.m.name} parada aguardando caminhão há 15 min`, machineId: h.m.id }); lastWaitAlert[h.m.id] = t; }
      }
      h.fuel -= st === 'colhendo' ? 0.0007 : 0.0001;
      frames[h.m.id].push({ pos: swathPos(h.m.fieldId!, h.p), status: st, speed: st === 'colhendo' ? 6.5 : 0, load: Math.min(100, h.sinceUnload * 3.6), fuel: h.fuel });
    });
    T.forEach((tr) => {
      const line = toArm(tr.fid);
      const pos = tr.phase === 'parado' ? ARM : tr.phase === 'carregando' ? line[0] : tr.phase === 'na fila' || tr.phase === 'descarregando' ? ARM : along(line, tr.prog);
      tr.fuel -= tr.phase === 'em rota' || tr.phase === 'retornando' ? 0.0006 : 0.00005;
      frames[tr.m.id].push({ pos, status: tr.phase, speed: tr.phase === 'em rota' || tr.phase === 'retornando' ? 30 : 0, load: tr.phase === 'carregando' ? 30 * Math.min(1, 1 - (tr.until - t) / 22) : tr.load, fuel: tr.fuel });
    });
    // Expedição até o terminal
    E.forEach((e) => {
      const v = 55 / 60;
      if (e.phase === 'parado' && t >= e.until && stock >= 37) { e.phase = 'carregando'; e.until = t + 30; stock -= 37; }
      else if (e.phase === 'carregando' && t >= e.until) { e.phase = 'em rota'; e.prog = 0; e.load = 37; }
      else if (e.phase === 'em rota') { e.prog += v / lenTerm; if (e.prog >= 1) { e.phase = 'descarregando'; e.until = t + 25; trips['r-exp'].push(t); } }
      else if (e.phase === 'descarregando' && t >= e.until) { e.phase = 'retornando'; e.prog = 1; e.load = 0; }
      else if (e.phase === 'retornando') { e.prog -= v / lenTerm; if (e.prog <= 0) { e.phase = 'parado'; e.until = t + 5; } }
      e.fuel -= e.phase === 'em rota' || e.phase === 'retornando' ? 0.0008 : 0.00005;
      const pos = e.phase === 'parado' || e.phase === 'carregando' ? ARM : e.phase === 'descarregando' ? TERM : along(toTerm, e.prog);
      frames[e.m.id].push({ pos, status: e.phase, speed: e.phase === 'em rota' || e.phase === 'retornando' ? 55 : 0, load: e.load, fuel: e.fuel });
    });
    harvestedHa.push(H.reduce((s, h) => s + h.p * fld(h.m.fieldId!).ha, 0));
  }
  return { frames, alerts, trips, waits, harvestedHa };
}

export const hhmm = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
