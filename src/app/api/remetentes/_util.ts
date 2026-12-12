import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import type { Session } from '@/lib/session';
import { e164, mascarar } from '@/lib/broadcast/twilio';
import type { schema } from '@/db';

export async function admin(): Promise<Session | NextResponse> {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (s.role !== 'admin') return NextResponse.json({ error: 'Só administradores cadastram remetentes.' }, { status: 403 });
  return s;
}
export const erro = (e: unknown, status = 400) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });
export const numeros = (v: unknown) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[\n,;]+/)).map((x) => e164(String(x))).filter((x): x is string => !!x))].slice(0, 5);
type Row = typeof schema.senders.$inferSelect;
/** Remetente sem o Auth Token, para a tela. */
export const publico = (r: Row, base: string) => ({
  id: r.id, nome: r.nome, accountSid: `${r.accountSid.slice(0, 6)}…${r.accountSid.slice(-4)}`, messagingServiceSid: r.messagingServiceSid, fallbackFrom: r.fallbackFrom,
  numeros: r.numeros ?? [], testNumbers: r.testNumbers ?? [], testes: (r.testNumbers ?? []).map(mascarar), principal: r.principal, ativo: r.ativo,
  verificadoEm: r.verificadoEm, status: r.status, lastError: r.lastError, webhook: `${base}/api/broadcast/rcs/entrada?org=${r.orgId}&s=${r.id}`,
});
