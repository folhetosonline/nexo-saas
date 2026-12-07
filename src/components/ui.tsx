import { cookies } from 'next/headers';
import { rating } from '@/lib/engines/score';

export const brl = (v: number | null | undefined) => {
  const a = Math.abs(v ?? 0), s = (v ?? 0) < 0 ? '−' : '';
  if (a >= 1e6) return `${s}R$ ${(a / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} Mi`;
  if (a >= 1e3) return `${s}R$ ${Math.round(a / 1e3).toLocaleString('pt-BR')} mil`;
  return `${s}R$ ${Math.round(a).toLocaleString('pt-BR')}`;
};
export const num = (v: number, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });
export const dt = (d: Date | string | null | undefined) => d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—';
export const dth = (d: Date | string | null | undefined) => d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—';

export const STAGES = [['pesquisa', 'Pesquisa'], ['qualificada', 'Qualificada'], ['proposta', 'Proposta'], ['ganha', 'Ganha'], ['perdida', 'Perdida']] as const;
export const stageLabel = (s?: string | null) => STAGES.find((x) => x[0] === s)?.[1] ?? '—';

export function Score({ s }: { s: number | null | undefined }) {
  if (s == null || Number.isNaN(s)) return <span className="pill">sem dado</span>;
  const r = rating(s);
  return <span className={`pill r${r}`}>{r} · {Math.round(s)}</span>;
}

export function Bar({ label, value, max, text, color }: { label: React.ReactNode; value: number; max: number; text: React.ReactNode; color?: string }) {
  return (
    <div className="bar"><span>{label}</span><div className="tr"><i style={{ width: `${max ? Math.max(1, (value / max) * 100) : 0}%`, background: color }} /></div><b>{text}</b></div>
  );
}

export function Head({ title, sub, children }: { title: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return <div className="top"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="row">{children}</div>}</div>;
}

export async function Flash() {
  const m = (await cookies()).get('nexo_flash')?.value;
  return m ? <div className="warn" role="status"><code className="k">{m}</code></div> : null;
}
