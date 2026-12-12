import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { LIMITE_LOTE, midiaDoTexto, normalizarCampanha, passoDe } from '@/lib/broadcast/campanha';
import { contatoTeste, disparar, elegiveis } from '@/lib/broadcast/disparo';
import { rankear } from '@/lib/broadcast/ranking';
import { carregarTwilio, e164 } from '@/lib/broadcast/twilio';

export const maxDuration = 60;
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Envia a campanha: teste (números do remetente), um contato ou vários (até 50 por chamada), sempre só para quem tem opt-in. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  if (s.role !== 'admin' && s.role !== 'sdr') return NextResponse.json({ error: 'Só administradores e SDRs disparam.' }, { status: 403 });
  const { id } = await params;
  const b = await req.json().catch(() => ({})) as { modo?: 'teste' | 'contatos'; contatoIds?: string[]; senderId?: string; confirmar?: boolean; numeroTeste?: string };
  const [camp] = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.id, id), eq(schema.campaigns.orgId, s.org))).limit(1);
  if (!camp) return NextResponse.json({ error: 'campanha não encontrada' }, { status: 404 });
  const { c, erros } = normalizarCampanha({ ...camp, formato: camp.formato as 'texto' | 'card', midia: camp.midiaUrl ?? '', destino: camp.destino ?? '' });
  if (erros.length) return NextResponse.json({ error: erros.join(' ') }, { status: 400 });
  const cfg = await carregarTwilio(s.org, b.senderId || null);
  if (!cfg) return NextResponse.json({ error: 'Nenhum remetente ativo. Cadastre um em Integrações › Remetentes.' }, { status: 409 });

  let alvos;
  if (b.modo === 'teste') {
    const digitado = b.numeroTeste ? e164(b.numeroTeste) : null;
    if (b.numeroTeste && !digitado) return NextResponse.json({ error: 'Número de teste inválido. Use DDD e número, por exemplo (65) 99999-0000.' }, { status: 400 });
    const nums = digitado ? [digitado] : cfg.testNumbers.slice(0, 5);
    if (!nums.length) return NextResponse.json({ error: 'Digite o número para o teste.' }, { status: 400 });
    alvos = nums.map((to) => ({ ...contatoTeste(to), extras: { carta: brl(1_000_000), bem: 'colheitadeira', parcela: brl(11_800) } }));
  } else if (b.modo === 'contatos') {
    if (b.confirmar !== true) return NextResponse.json({ error: 'Confirme o disparo.' }, { status: 400 });
    const ids = [...new Set((b.contatoIds ?? []).map(String))].slice(0, LIMITE_LOTE);
    const [ok, rank] = await Promise.all([elegiveis(s.org, ids), rankear(s.org)]);
    const prop = new Map(rank.map((l) => [l.contato.id, l.prop]));
    alvos = ok.map((a) => { const p = prop.get(a.contato.id); return { ...a, extras: (p ? { carta: brl(p.cartaSugerida), bem: p.bem, parcela: brl(p.parcelaSugerida) } : {}) as Record<string, string> }; });
    if (!alvos.length) return NextResponse.json({ error: 'Nenhum dos contatos tem celular válido com opt-in de SMS/RCS.' }, { status: 400 });
  } else return NextResponse.json({ error: 'pedido inválido' }, { status: 400 });

  const app = (process.env.APP_URL ?? '').replace(/\/$/, '');
  try {
    const r = await disparar({ s, cfg, alvos, teste: b.modo === 'teste', vendedor: s.name?.split(' ')[0] ?? 'consultor NEXO', campanha: { id: camp.id, slug: camp.slug, nome: camp.nome, botao: 'Ver a oferta' },
      msg: c.formato === 'card' ? { tipo: 'card', passo: passoDe(c) } : { tipo: 'texto', texto: c.texto, mediaUrl: midiaDoTexto(c, app) } });
    return NextResponse.json({ ...r, pulados: (b.contatoIds?.length ?? 0) - alvos.length });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
}
