'use server';
import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { midiaDe } from '@/lib/broadcast/canais';
import { coordenadas, usarCupom } from '@/lib/encarte/dados';
import { CORES, MAX_PRODUTOS, diaValido, novoConteudo, preco, slugDe, vencido, type Conteudo } from '@/lib/encarte/regras';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const EDITA = ['admin', 'sdr'] as ('admin' | 'sdr')[];
const E = schema.encartes, S = schema.stores;

export async function novoEncarte() {
  const s = await requireSession(EDITA), [o] = await db.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, s.org));
  const c = novoConteudo(o?.name ?? 'Minha loja');
  const [e] = await db.insert(E).values({ orgId: s.org, slug: `${slugDe(c.marca)}-${randomBytes(3).toString('hex')}`, conteudo: c }).returning({ id: E.id });
  redirect(`/encartes/${e.id}`);
}
/** Cópia para a semana seguinte: mesmas ofertas, validade nova, fora do ar até publicar. */
export async function duplicarEncarte(f: FormData) {
  const s = await requireSession(EDITA), [e] = await db.select().from(E).where(and(eq(E.id, str(f, 'id')), eq(E.orgId, s.org)));
  if (!e) return;
  const c = { ...e.conteudo, nome: `${e.conteudo.nome} (cópia)`.slice(0, 80), validade: novoConteudo('').validade };
  const [n] = await db.insert(E).values({ orgId: s.org, slug: `${slugDe(c.marca)}-${randomBytes(3).toString('hex')}`, conteudo: c }).returning({ id: E.id });
  redirect(`/encartes/${n.id}`);
}

const t = (n: number) => z.string().trim().max(n);
const Entrada = z.object({
  nome: t(80).min(1), marca: t(60).min(1), titulo: t(80).min(1), chamada: t(200), cor: z.enum(CORES), validade: z.string().refine(diaValido), video: z.string().max(80).optional(), privacidade: t(300).optional(),
  produtos: z.array(z.object({ id: z.string().regex(/^[\w-]{1,40}$/), nome: t(80).min(1), preco: t(40), de: t(40).optional(), categoria: t(40).optional(), foto: z.string().max(80).optional(), aos: z.number().int().min(0).max(600).optional() })).max(MAX_PRODUTOS),
  cupom: z.object({ ligado: z.boolean(), padrao: t(120), perto: t(120), longe: t(120), raioKm: z.number().min(0.1).max(50) }),
});
/** Salva e, se pedido, publica ou tira do ar. Devolve a mensagem para a tela. */
export async function salvarEncarte(id: string, conteudo: Conteudo, publicar?: boolean): Promise<{ ok: boolean; msg: string; publicado?: boolean }> {
  const s = await requireSession(EDITA), p = Entrada.safeParse(conteudo);
  if (!p.success) { const k = String(p.error.issues[0].path[0]); return { ok: false, msg: ({ nome: 'Dê um nome ao encarte.', marca: 'Escreva o nome da loja.', titulo: 'Escreva o título.', validade: 'Escolha até quando o encarte vale.', produtos: 'Há uma oferta sem nome. Escreva o nome ou remova a linha.' } as Record<string, string>)[k] ?? 'Confira os campos e salve de novo.' }; }
  const c: Conteudo = { ...p.data, video: midiaDe(p.data.video, 'video') ? p.data.video : undefined, produtos: p.data.produtos.map((x) => ({ ...x, preco: preco(x.preco), de: x.de ? preco(x.de) : undefined, categoria: x.categoria?.toLowerCase() || undefined, foto: midiaDe(x.foto, 'foto') ? x.foto : undefined })) };
  if (c.cupom.ligado && (!c.cupom.padrao || !c.cupom.perto || !c.cupom.longe)) return { ok: false, msg: 'Escreva as três ofertas do cupom, ou desligue o cupom.' };
  if (publicar && !c.produtos.length) return { ok: false, msg: 'Coloque pelo menos uma oferta antes de publicar.' };
  if (publicar && vencido(c)) return { ok: false, msg: 'A validade já passou. Escolha uma data a partir de hoje.' };
  const [r] = await db.update(E).set({ conteudo: c, ...(publicar === undefined ? {} : { publicado: publicar }), updatedAt: new Date() }).where(and(eq(E.id, id), eq(E.orgId, s.org))).returning({ publicado: E.publicado });
  if (!r) return { ok: false, msg: 'Este encarte não existe mais.' };
  revalidatePath('/encartes');
  return { ok: true, publicado: r.publicado, msg: publicar ? 'Encarte no ar.' : publicar === false ? 'Encarte fora do ar.' : 'Salvo.' };
}

export async function novaLoja(_: string, f: FormData): Promise<string> {
  const s = await requireSession(EDITA), nome = str(f, 'nome').slice(0, 80), endereco = str(f, 'endereco').slice(0, 200);
  if (!nome || !endereco) return 'Escreva o nome e o endereço da loja.';
  // link do Google Maps ou "lat, lon" no lugar do endereço também vale
  const m = endereco.match(/@?(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/), p = m ? { lat: Number(m[1]), lon: Number(m[2]) } : await coordenadas(endereco);
  await db.insert(S).values({ orgId: s.org, nome, endereco, lat: p?.lat ?? null, lon: p?.lon ?? null });
  revalidatePath('/encartes');
  return p ? `${nome} cadastrada e localizada no mapa.` : `${nome} cadastrada, mas não achei o endereço no mapa. A rota funciona pelo texto; para calcular a distância, cadastre de novo com rua, número, cidade e UF.`;
}
export async function removerLoja(f: FormData) {
  const s = await requireSession(EDITA);
  await db.delete(S).where(and(eq(S.id, str(f, 'id')), eq(S.orgId, s.org)));
  revalidatePath('/encartes');
}
export async function baixarCupom(_: { ok: boolean; msg: string } | null, f: FormData) {
  const s = await requireSession(EDITA), r = await usarCupom(s.org, str(f, 'codigo'), str(f, 'loja') || null);
  revalidatePath('/encartes');
  return r;
}
