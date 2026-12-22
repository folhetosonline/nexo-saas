import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { responder, type Fala } from '@/lib/broadcast/agente';
import { MAX_DIRETRIZES } from '@/lib/broadcast/teste';
import type { CanalId, Contato } from '@/lib/broadcast/canais';

export const maxDuration = 60;
const CANAIS_CONVERSA: CanalId[] = ['whatsapp', 'rcs', 'li_messenger', 'li_inmail'];

/** Próxima resposta do agente na prévia do Broadcast. Tudo simulado: as ferramentas registram, nada é enviado. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const b = await req.json().catch(() => null) as { canal?: CanalId; contato?: Contato; historico?: Fala[]; vendedor?: string; diretrizes?: string } | null;
  if (!b?.canal || !CANAIS_CONVERSA.includes(b.canal) || !b.contato?.nome || !Array.isArray(b.historico)) return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });
  const historico = b.historico.slice(-30).map((f) => ({ de: f.de, texto: String(f.texto ?? '').slice(0, 2000) })) as Fala[];
  const c: Contato = { ...b.contato, nome: String(b.contato.nome).slice(0, 120), empresa: String(b.contato.empresa ?? '').slice(0, 160) };
  const r = await responder(b.canal, c, String(b.vendedor ?? 'consultor NEXO').slice(0, 60), historico, String(b.diretrizes ?? '').slice(0, MAX_DIRETRIZES));
  return NextResponse.json(r);
}
