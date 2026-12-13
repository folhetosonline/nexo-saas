'use client';
/** Caixa de retorno logo abaixo dos botões de envio: “enviando…” enquanto espera, depois verde (✓) ou vermelho (✕) com o motivo. */
const caixa = (cor: string) => ({ margin: '8px 0', padding: 10, borderRadius: 8, border: `2px solid ${cor}`, fontWeight: 600 } as const);
export function Retorno({ ocupado, msg }: { ocupado?: boolean; msg: { ok: boolean; t: string } | null }) {
  if (ocupado) return <div role="status" aria-live="polite" className="rC" style={caixa('#B7791F')}>⏳ {msg?.t ?? 'Enviando… aguarde a resposta.'}</div>;
  if (!msg) return null;
  return <div role="status" aria-live="polite" className={msg.ok ? 'ok' : 'rD'} style={caixa(msg.ok ? '#1E7A4C' : '#C0392B')}>{msg.ok ? '✓' : '✕'} {msg.t}</div>;
}
/** Lê a resposta como JSON sem quebrar quando o servidor devolve uma página de erro. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const lerJson = async (r: Response): Promise<any> => r.json().catch(() => ({ error: `O servidor respondeu com erro ${r.status}. Tente de novo em instantes.` }));
