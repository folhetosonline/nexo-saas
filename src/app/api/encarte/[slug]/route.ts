import { NextResponse } from 'next/server';
import { z } from 'zod';
import { QUANDO } from '@/lib/consumo/regras';
import { e164 } from '@/lib/broadcast/twilio';
import { TIPOS_EVENTO, cadastrar, emitirCupom, encartePorSlug, registrar } from '@/lib/encarte/dados';

const t = (n: number) => z.string().trim().max(n).transform((v) => v || undefined).optional();
const visita = z.string().uuid();
const Pedido = z.union([
  z.object({ visita, eventos: z.array(z.object({ tipo: z.enum(TIPOS_EVENTO), alvo: z.string().max(60).optional(), valor: z.number().optional() })).min(1).max(20) }),
  z.object({ visita, cupom: z.enum(['perto', 'longe', 'padrao']) }),
  z.object({ visita, cadastro: z.object({ nome: z.string().trim().min(2).max(120), telefone: t(30), email: z.string().trim().toLowerCase().email().max(200).optional().or(z.literal('').transform(() => undefined)), ano: z.number().int().min(1900).max(new Date().getFullYear() - 18).optional(),
    quer: t(300), quando: z.enum(QUANDO.map(([k]) => k) as [string, ...string[]]).optional(), whatsapp: z.boolean(), rcs: z.boolean(), emailOk: z.boolean() }) }),
]);

/** Ações de quem abre o encarte. Pública: só grava em encarte publicado e nunca devolve dados de pessoas. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const corpo = await req.text();
  if (corpo.length > 8000) return NextResponse.json({ error: 'pedido grande demais' }, { status: 413 });
  let j: unknown; try { j = JSON.parse(corpo); } catch { j = null; }
  const p = Pedido.safeParse(j);
  if (!p.success) return NextResponse.json({ error: 'Confira os dados e tente de novo.' }, { status: 400 });
  const e = await encartePorSlug((await params).slug);
  if (!e?.publicado) return NextResponse.json({ error: 'Este encarte não está no ar.' }, { status: 404 });
  const d = p.data;
  if ('eventos' in d) return NextResponse.json({ ok: await registrar(e, d.visita, d.eventos) });
  if ('cupom' in d) {
    const c = await emitirCupom(e, d.visita, d.cupom);
    return c ? NextResponse.json(c) : NextResponse.json({ error: 'O cupom deste encarte não está mais disponível.' }, { status: 409 });
  }
  const c = d.cadastro;
  if ((c.whatsapp || c.rcs) && !e164(c.telefone)) return NextResponse.json({ error: 'Escreva o celular com DDD, por exemplo (11) 98765-4321.' }, { status: 400 });
  if (c.emailOk && !c.email) return NextResponse.json({ error: 'Escreva o seu e-mail.' }, { status: 400 });
  if (!c.whatsapp && !c.rcs && !c.emailOk) return NextResponse.json({ error: 'Marque por onde quer receber as ofertas.' }, { status: 400 });
  await cadastrar(e, d.visita, c);
  return NextResponse.json({ ok: true });
}
