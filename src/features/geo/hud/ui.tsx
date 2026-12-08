'use client';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';

export function Tip({ label, keys, children, side = 'bottom' }: { label: string; keys?: string[]; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tooltip.Root delayDuration={250}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={side} sideOffset={8} className="z-50 flex items-center gap-2 rounded-md border border-line bg-surface-2 px-2 py-1 text-xs text-fg shadow-hud">
          {label}{keys?.map((k) => <span key={k} className="kbd">{k}</span>)}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  const c = tone === 'good' ? 'text-accent' : tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-danger' : 'text-fg';
  return (
    <div className="rounded-lg border border-line bg-surface-2/60 px-3 py-2">
      <div className="text-2xs text-fg-3">{label}</div>
      <div className={`num text-[19px] font-semibold leading-tight ${c}`}>{value}</div>
      {sub && <div className="num text-2xs text-fg-2">{sub}</div>}
    </div>
  );
}

export function Spark({ values, mark, min, max, color = '#9BE15D', h = 44 }: { values: number[]; mark?: number; min?: number; max?: number; color?: string; h?: number }) {
  const lo = min ?? Math.min(...values), hi = max ?? Math.max(...values), W = 100;
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * W, y = (v: number) => h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 8);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="block w-full" style={{ height: h }} aria-hidden>
      <path d={`${d}L${W},${h}L0,${h}Z`} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
      {mark != null && <circle cx={x(mark)} cy={y(values[mark])} r={2.6} fill={color} stroke="#0B0C0E" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-t border-line px-4 py-3">
      <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-medium text-fg-2">{title}</h3>{right}</div>
      {children}
    </section>
  );
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Ações ainda sem backend na prévia: avisa sem bloquear. */
export function toast(msg: string) {
  let t = document.getElementById('geo-toast');
  if (!t) { t = document.createElement('div'); t.id = 'geo-toast'; t.setAttribute('role', 'status'); t.className = 'hud fixed left-1/2 top-16 z-[60] -translate-x-1/2 px-4 py-2 text-sm text-fg'; document.body.appendChild(t); }
  t.textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => t?.remove(), 3200);
}
