'use server';
import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { moduloAtual } from '@/lib/modulo-atual';
import { runListening } from '@/lib/jobs';
import { PESOS_PADRAO, type Pesos } from '@/lib/engines/listening';
import { somar100 } from '@/lib/engines/tendencias';
import { mudarRevisao } from '@/lib/revisao';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
/** Lê as fontes que não pedem chave. Uma fonte fora do ar não derruba a outra (o erro fica na tela de listening). */
export async function atualizarRadar() {
  const s = await requireSession(['admin', 'analista', 'sdr']);
  const modulo = await moduloAtual();
  await Promise.all(['rss', 'academia'].map((c) => runListening(s.org, c, modulo)));
  revalidatePath('/radar'); revalidatePath('/listening');
}
export async function acompanhar(f: FormData) {
  const s = await requireSession(), modulo = await moduloAtual();
  for (const term of str(f, 'temas').split(',').map((x) => x.trim().toLowerCase().slice(0, 80)).filter(Boolean).slice(0, 10)) {
    const [t] = await db.select({ id: schema.topics.id }).from(schema.topics).where(and(eq(schema.topics.orgId, s.org), eq(schema.topics.term, term)));
    if (!t) await db.insert(schema.topics).values({ orgId: s.org, term, modulo }).onConflictDoNothing();
  }
  await atualizarRadar();
}
export async function salvarPesos(f: FormData) {
  const s = await requireSession(['admin', 'analista']), modulo = await moduloAtual();
  const bruto = Object.fromEntries((Object.keys(PESOS_PADRAO) as (keyof Pesos)[]).map((k) => [k, Math.max(0, Math.min(100, Number(str(f, k)) || 0))])) as Pesos, pesos = somar100(bruto), nota = str(f, 'nota').slice(0, 300);
  await mudarRevisao(s.org, modulo, (r) => ({ ...r, pesos, historico: [{ em: new Date().toISOString(), quem: s.name, pesos, nota }, ...r.historico] }));
  revalidatePath('/radar'); revalidatePath('/listening');
}
export async function novoGancho(f: FormData) {
  const s = await requireSession(['admin', 'sdr', 'analista']), texto = str(f, 'texto').slice(0, 300); if (!texto) return;
  await mudarRevisao(s.org, await moduloAtual(), (r) => (r.ganchos.some((g) => g.texto === texto) ? r : { ...r, ganchos: [{ id: crypto.randomUUID().slice(0, 8), texto, usos: 0, respostas: 0 }, ...r.ganchos] }));
  revalidatePath('/radar');
}
export async function marcarGancho(f: FormData) {
  const s = await requireSession(['admin', 'sdr', 'analista']), id = str(f, 'gancho'), acao = str(f, 'acao');
  await mudarRevisao(s.org, await moduloAtual(), (r) => ({ ...r, ganchos: acao === 'remover' ? r.ganchos.filter((g) => g.id !== id) : r.ganchos.map((g) => (g.id !== id ? g : acao === 'uso' ? { ...g, usos: g.usos + 1 } : acao === 'resposta' && g.respostas < g.usos ? { ...g, respostas: g.respostas + 1 } : g)) }));
  revalidatePath('/radar');
}
