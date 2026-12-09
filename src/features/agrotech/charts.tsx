import type { Dossie, Safra } from '@/lib/agrotech/types';

/**
 * Gráficos do Agrotech em SVG puro, sem biblioteca. Cores por props para servir ao app (globals.css) e ao HUD do mapa.
 * Desenho em viewBox fixo e largura 100%: os rótulos ficam em HTML ou com fonte fixa dentro do viewBox.
 */
export type Tema = { ink: string; mute: string; line: string; accent: string; good: string; bad: string; blue: string; font: string };
export const TEMA_APP: Tema = { ink: '#ECE8DC', mute: '#76857B', line: '#223029', accent: '#E0B04E', good: '#6FC08F', bad: '#E98A6F', blue: '#6DB8D8', font: 'Inter, system-ui, sans-serif' };
export const TEMA_HUD: Tema = { ink: '#e7ecef', mute: '#8b98a5', line: '#26313a', accent: '#a3e635', good: '#a3e635', bad: '#f87171', blue: '#38bdf8', font: 'Inter, system-ui, sans-serif' };

const fmt = (x: number, d = 0) => x.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });

/** NDVI ao longo dos anos, com o pico de cada safra marcado. */
export function NdviChart({ d, t, h = 190, w = 720 }: { d: Dossie; t: Tema; h?: number; w?: number }) {
  const s = d.ndviSerie;
  if (s.length < 4) return <p style={{ color: t.mute, fontSize: 13 }}>Sem série de satélite para esta área.</p>;
  const W = w, H = h, L = 30, R = 8, T = 16, B = 20;
  const t0 = Date.parse(s[0].d), t1 = Date.parse(s[s.length - 1].d);
  const x = (dd: string) => L + ((Date.parse(dd) - t0) / (t1 - t0 || 1)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - 0.1) / 0.85) * (H - T - B);
  const path = s.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(Math.max(0.1, Math.min(0.95, p.ndvi))).toFixed(1)}`).join('');
  const anos: number[] = [];
  for (let a = new Date(t0).getUTCFullYear() + 1; a <= new Date(t1).getUTCFullYear(); a++) anos.push(a);
  const picos = d.safras.filter((q) => q.ndviPico != null && q.ndviPicoData && !q.parcial);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`NDVI de ${s[0].d} a ${s[s.length - 1].d}`} style={{ display: 'block', fontFamily: t.font }}>
      {[0.2, 0.5, 0.8].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={t.line} /><text x={L - 6} y={y(v) + 4} fontSize="11" fill={t.mute} textAnchor="end">{fmt(v, 1)}</text></g>)}
      {anos.map((a) => <g key={a}><line x1={x(`${a}-01-01`)} x2={x(`${a}-01-01`)} y1={T} y2={H - B} stroke={t.line} strokeDasharray="2 4" /><text x={x(`${a}-01-01`)} y={H - 6} fontSize="11" fill={t.mute} textAnchor="middle">{a}</text></g>)}
      <path d={`${path}L${x(s[s.length - 1].d)},${H - B}L${x(s[0].d)},${H - B}Z`} fill={t.good} opacity=".10" />
      <path d={path} fill="none" stroke={t.good} strokeWidth="1.6" strokeLinejoin="round" />
      {picos.map((q) => <g key={q.safra}><circle cx={x(q.ndviPicoData!)} cy={y(q.ndviPico!)} r="3.5" fill={q.ndviPico! < (d.medias.ndviPico ?? 0) - 0.05 ? t.bad : t.accent} /><text x={x(q.ndviPicoData!)} y={y(q.ndviPico!) - 7} fontSize="10.5" fill={t.ink} textAnchor="middle">{fmt(q.ndviPico!, 2)}</text></g>)}
    </svg>
  );
}

/** Chuva de outubro a março por safra, com o maior veranico de cada uma escrito embaixo. */
export function ChuvaSafras({ safras, media, t, h = 150, compacto = false }: { safras: Safra[]; media: number; t: Tema; h?: number; compacto?: boolean }) {
  const max = Math.max(...safras.map((s) => s.chuvaMm), media) * 1.08 || 1;
  return (
    <div style={{ fontFamily: t.font }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${safras.length}, minmax(0,1fr))`, gap: 6, alignItems: 'end', height: h, position: 'relative', borderBottom: `1px solid ${t.line}` }}>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: `${(media / max) * 100}%`, borderTop: `1px dashed ${t.mute}` }} title={`média ${fmt(media)} mm`} />
        {safras.map((s) => (
          <div key={s.safra} title={`${s.safra}: ${fmt(s.chuvaMm)} mm`} style={{ height: `${(s.chuvaMm / max) * 100}%`, background: s.parcial ? 'transparent' : s.veranicoMax >= 15 ? t.bad : t.blue, border: s.parcial ? `1px dashed ${t.blue}` : 'none', borderRadius: '3px 3px 0 0', opacity: 0.9, position: 'relative' }}>
            <span style={{ position: 'absolute', top: -16, left: 0, right: 0, textAlign: 'center', fontSize: compacto ? 10 : 11, color: t.ink, whiteSpace: 'nowrap' }}>{fmt(s.chuvaMm)}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${safras.length}, minmax(0,1fr))`, gap: 6, fontSize: 11, color: t.mute, textAlign: 'center', marginTop: 4 }}>
        {safras.map((s) => <div key={s.safra} style={{ fontSize: compacto ? 10 : 11 }}><div style={{ color: t.ink, whiteSpace: 'nowrap' }}>{compacto ? s.safra.slice(2) : s.safra}{s.parcial ? '*' : ''}</div><div style={{ color: s.veranicoMax >= 15 ? t.bad : t.mute, whiteSpace: 'nowrap' }}>{s.veranicoMax} d{compacto ? '' : ' secos'}</div></div>)}
      </div>
    </div>
  );
}

/** Produtividade de soja do município (IBGE) e a estimativa por satélite da safra ainda sem dado oficial. */
export function Produtividade({ d, t }: { d: Dossie; t: Tema }) {
  const rows = d.safras.filter((s) => !s.parcial && (s.produtividadeSoja != null || d.estimativaAtual?.safra === s.safra));
  if (!rows.length) return <p style={{ color: t.mute, fontSize: 13 }}>Sem produtividade oficial para o município.</p>;
  const val = (s: Safra) => s.produtividadeSoja ?? d.estimativaAtual!.scHa;
  const max = Math.max(...rows.map(val)) * 1.1;
  return (
    <div style={{ fontFamily: t.font, display: 'grid', gap: 6 }}>
      {rows.map((s) => {
        const est = s.produtividadeSoja == null;
        return (
          <div key={s.safra} style={{ display: 'grid', gridTemplateColumns: '58px minmax(0,1fr) 92px', gap: 8, alignItems: 'center', fontSize: 12 }}>
            <span style={{ color: t.mute }}>{s.safra}</span>
            <div style={{ height: 10, background: t.line, borderRadius: 3, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${(val(s) / max) * 100}%`, background: est ? `repeating-linear-gradient(135deg, ${t.accent} 0 4px, transparent 4px 7px)` : t.accent, border: est ? `1px solid ${t.accent}` : 'none', borderRadius: 3 }} /></div>
            <b style={{ textAlign: 'right', color: t.ink, fontWeight: 600, whiteSpace: 'nowrap' }}>{fmt(val(s), 1)} sc/ha{est ? ' est.' : ''}</b>
          </div>
        );
      })}
    </div>
  );
}

/** Chuva mês a mês dos últimos 12 meses contra a normal do próprio histórico. */
export function ChuvaMensal({ d, t }: { d: Dossie; t: Tema }) {
  const max = Math.max(...d.chuvaMensal.flatMap((m) => [m.mm, m.normal]), 1);
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return (
    <div style={{ fontFamily: t.font }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${d.chuvaMensal.length}, minmax(0,1fr))`, gap: 4, alignItems: 'end', height: 90, borderBottom: `1px solid ${t.line}` }}>
        {d.chuvaMensal.map((m) => (
          <div key={m.mes} title={`${m.mes}: ${fmt(m.mm)} mm (normal ${fmt(m.normal)})`} style={{ height: '100%', display: 'flex', alignItems: 'end', position: 'relative' }}>
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: `${(m.normal / max) * 100}%`, borderTop: `2px solid ${t.mute}` }} />
            <div style={{ width: '100%', height: `${(m.mm / max) * 100}%`, background: m.mm < m.normal * 0.6 && m.normal > 50 ? t.bad : t.blue, borderRadius: '2px 2px 0 0', opacity: 0.85 }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${d.chuvaMensal.length}, minmax(0,1fr))`, gap: 4, fontSize: 10.5, color: t.mute, textAlign: 'center', marginTop: 3 }}>
        {d.chuvaMensal.map((m) => <span key={m.mes}>{MES[+m.mes.slice(5) - 1]}</span>)}
      </div>
    </div>
  );
}
