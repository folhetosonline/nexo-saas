import { notFound } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { MIDIAS } from '@/lib/broadcast/canais';
import { CONSORCIO_PADRAO } from '@/lib/engines/consorcio';
import { Acao } from './acao';
import '../../globals.css';
import './oferta.css';

export const dynamic = 'force-dynamic';

/** Texto da página pública: sem dados do contato (o link pode ser repassado), variáveis viram termos neutros. */
const neutro = (t: string) => t
  .replace(/\{\{\s*(primeiro_nome|nome)\s*\}\}/g, 'produtor').replace(/\{\{\s*empresa\s*\}\}/g, 'sua fazenda').replace(/\{\{\s*municipio\s*\}\}/g, 'sua região')
  .replace(/\{\{\s*cultura\s*\}\}/g, 'sua lavoura').replace(/\{\{\s*area\s*\}\}/g, 'sua área').replace(/\{\{\s*carta\s*\}\}/g, 'uma carta sob medida').replace(/\{\{\s*bem\s*\}\}/g, 'máquina, silo ou frota')
  .replace(/\{\{\s*parcela\s*\}\}/g, 'parcelas que cabem na safra').replace(/\{\{\s*vendedor\s*\}\}/g, 'nosso consultor').replace(/\{\{\s*link\s*\}\}/g, '').replace(/\{\{\s*\w+\s*\}\}/g, '');

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [c] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.slug, slug)).limit(1);
  return { title: c ? `${neutro(c.titulo || c.nome)} · NEXO Crédito Agro` : 'NEXO Crédito Agro', robots: { index: false } };
}

export default async function Oferta({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ r?: string }> }) {
  const [{ slug }, { r }] = await Promise.all([params, searchParams]);
  const [c] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.slug, slug)).limit(1);
  if (!c) notFound();
  const lib = c.midiaUrl ? MIDIAS[c.midiaUrl] : undefined, url = lib ? lib.video : c.midiaUrl;
  const video = !!url && /\.mp4(\?|$)/i.test(url);
  return (
    <main className="of">
      <header className="of-top"><span className="of-av">N</span><div><b>NEXO Crédito Agro</b><small>Consórcio em Ondas</small></div></header>
      <article className="of-card">
        {url && (video ? <video src={url} poster={lib?.poster} autoPlay muted loop playsInline /> : <img src={url} alt="" />)}
        <div className="of-body">
          {c.titulo && <h1>{neutro(c.titulo)}</h1>}
          {neutro(c.texto).split('\n').filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
          <ul className="of-pontos">
            <li>Sem juros compostos: taxa de administração de {CONSORCIO_PADRAO.taxaAdm}% em {CONSORCIO_PADRAO.prazoMeses} meses</li>
            <li>A garantia é o próprio bem, não a fazenda</li>
            <li>Cartas em ondas, uma por safra, para as parcelas não se acumularem</li>
          </ul>
          <Acao slug={slug} r={r ?? null} cta={c.cta} />
        </div>
      </article>
      <p className="of-rod">Você recebeu este link da NEXO. Para não receber mais mensagens, responda SAIR na conversa.</p>
    </main>
  );
}
