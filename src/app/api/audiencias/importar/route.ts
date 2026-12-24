import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { salvarPessoa } from '@/lib/consumo/pessoas';

export const maxDuration = 60;
const t = (n: number) => z.string().trim().max(n).optional();
const Lote = z.object({
  origem: z.string().trim().min(3).max(120),
  pessoas: z.array(z.object({ nome: z.string().trim().min(1).max(200), telefone: t(40), email: t(200), ano: z.number().int().min(1900).max(2100).optional(), classe: z.enum(['A', 'B', 'C', 'D', 'E']).optional(), cidade: t(120), uf: z.string().regex(/^[A-Z]{2}$/).optional(),
    gosta: z.array(z.string().max(60)).max(20).optional(), quer: t(300), whatsapp: z.boolean().optional(), rcs: z.boolean().optional(), emailOk: z.boolean().optional() })).min(1).max(200),
});

/** Lote de consumidores da planilha. Quem já existe (mesmo celular ou e-mail) é completado, não repetido. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'Sua sessão expirou. Entre de novo.' }, { status: 401 });
  if (s.role !== 'admin' && s.role !== 'sdr') return NextResponse.json({ error: 'Só administradores e SDRs importam consumidores.' }, { status: 403 });
  const p = Lote.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'A planilha tem dados fora do formato. Compare com o modelo.' }, { status: 400 });
  let novas = 0, i = 0;
  // quatro por vez, abaixo do limite de conexões do banco (5)
  await Promise.all([...Array(4)].map(async () => { while (i < p.data.pessoas.length) { const x = p.data.pessoas[i++]; if ((await salvarPessoa(s.org, { ...x, origem: `Planilha · ${p.data.origem}` })).nova) novas++; } }));
  return NextResponse.json({ novas, atualizadas: p.data.pessoas.length - novas });
}
