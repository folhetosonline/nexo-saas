import type { Metadata, Viewport } from 'next';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { midiaDe } from '@/lib/broadcast/canais';
import { encartePorSlug, lojasDe } from '@/lib/encarte/dados';
import { vencido } from '@/lib/encarte/regras';
import './encarte.css';
import { Vivo } from './vivo';

export const dynamic = 'force-dynamic';
type P = { params: Promise<{ slug: string }> };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

/** Publicado: qualquer pessoa. Rascunho: só quem está logado na empresa dona, como prévia. */
async function ler(slug: string) {
  const e = await encartePorSlug(slug);
  if (!e) return null;
  if (e.publicado) return { e, previa: false };
  return (await getSession())?.org === e.orgId ? { e, previa: true } : null;
}
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const r = await ler((await params).slug);
  if (!r) return { title: 'Encarte fora do ar', robots: { index: false } };
  const c = r.e.conteudo, foto = c.produtos.map((p) => midiaDe(p.foto, 'foto')).find(Boolean);
  return { title: `${c.titulo} · ${c.marca}`, description: c.chamada, robots: { index: false }, openGraph: { title: `${c.titulo} · ${c.marca}`, description: c.chamada, ...(foto ? { images: [foto] } : {}) } };
}

export default async function Pagina({ params }: P) {
  const r = await ler((await params).slug);
  if (!r) return <main className="ev ev-fora"><h1>Este encarte não está no ar</h1><p>Peça o link novo à loja.</p></main>;
  const { e, previa } = r, c = e.conteudo;
  const [lojas, [org]] = await Promise.all([lojasDe(e.orgId), db.select({ nome: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, e.orgId))]);
  const { nome: _interno, ...publico } = c;
  return <Vivo slug={e.slug} previa={previa} vencido={vencido(c)} exemplo={e.isSample} empresa={e.isSample ? c.marca : org?.nome ?? c.marca} lojas={lojas.filter((l) => l.nome.includes('(exemplo)') === e.isSample)} c={{ ...publico, video: midiaDe(c.video, 'video') ?? undefined, produtos: c.produtos.map((p) => ({ ...p, foto: midiaDe(p.foto, 'foto') ?? undefined })) }} />;
}
