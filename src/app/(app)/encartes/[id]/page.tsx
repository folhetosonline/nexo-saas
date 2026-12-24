import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { renderSVG } from 'uqr';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { appUrl } from '@/lib/app-url';
import { detalhes, lojasDe, minutos, numerosDosEncartes } from '@/lib/encarte/dados';
import { Bar, dt, Head, num } from '@/components/ui';
import { duplicarEncarte } from '../actions';
import { Editor } from './editor';

export default async function EncarteTela({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession(), { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [e] = await db.select().from(schema.encartes).where(and(eq(schema.encartes.id, id), eq(schema.encartes.orgId, s.org)));
  if (!e) notFound();
  const [mapa, det, lojas] = await Promise.all([numerosDosEncartes(s.org, [id]), detalhes(s.org, id), lojasDe(s.org)]), n = mapa.get(id)!, c = e.conteudo;
  const url = `${appUrl() ?? ''}/e/${e.slug}`, qr = renderSVG(url, { border: 2 }), edita = s.role === 'admin' || s.role === 'sdr';
  const por = (t: string) => det.alvos.filter((a) => a.tipo === t), max = (l: { n: number }[]) => Math.max(1, ...l.map((x) => x.n)), produtos = por('produto'), rotas = por('rota'), resgates = por('resgate');
  const loja = (x: string) => lojas.find((l) => l.id === x)?.nome ?? 'Loja não informada';
  return (
    <>
      <Head title={c.nome} sub={`Vale até ${dt(`${c.validade}T12:00:00-03:00`)}.${e.isSample ? ' Dados de exemplo.' : ''}`}>
        <Link className="btn" href="/encartes">Voltar</Link>
        {edita && <form action={duplicarEncarte}><input type="hidden" name="id" value={e.id} /><button>Duplicar</button></form>}
        <a className="btn" href={`/e/${e.slug}`} target="_blank" rel="noreferrer">Ver como cliente</a>
      </Head>
      <div className="grid g2">
        <Editor id={e.id} inicial={c} publicadoInicial={e.publicado} url={url} edita={edita} />
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card"><h2>Para imprimir ou enviar</h2>
            <div className="qr" role="img" aria-label="QR code do encarte" dangerouslySetInnerHTML={{ __html: qr }} />
            <p><code className="k">{url}</code></p>
            <div className="row"><a className="btn sm" download={`qr-${e.slug}.svg`} href={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`}>Baixar QR code</a>
              <a className="btn sm" href={`https://wa.me/?text=${encodeURIComponent(`${c.titulo}: ${url}`)}`} target="_blank" rel="noreferrer">Enviar no WhatsApp</a><Link className="btn sm" href={`/broadcast?encarte=${e.id}`}>Usar no Broadcast</Link></div>
            {!e.publicado && <p className="note">O link começa a funcionar para os clientes quando você publicar.</p>}</div>
          <div className="card"><h2>Resultado</h2>
            {n.visitas ? <>
              <table><tbody>
                <tr><td>Visitas</td><td className="n">{num(n.visitas)}</td></tr><tr><td>Tempo assistido</td><td className="n">{minutos(n.segundos)}{n.assistiram ? `, média de ${minutos(Math.round(n.segundos / n.assistiram))}` : ''}</td></tr>
                <tr><td>Cliques em ofertas</td><td className="n">{num(n.cliques)}</td></tr><tr><td>Usaram a realidade aumentada</td><td className="n">{num(n.ra)}</td></tr>
                <tr><td>Abriram a rota</td><td className="n">{num(n.rotas)}</td></tr><tr><td>Autorizaram receber ofertas</td><td className="n">{num(n.cadastros)}</td></tr>
                <tr><td>Cupons entregues</td><td className="n">{num(n.cupons)} ({num(n.perto)} perto da loja, {num(n.longe)} longe)</td></tr><tr><td>Cupons usados na loja</td><td className="n">{num(n.usados)}</td></tr></tbody></table>
              {produtos.length > 0 && <><h3 style={{ marginTop: 16 }}>Ofertas mais tocadas</h3>{produtos.slice(0, 10).map((p) => <Bar key={p.alvo} label={c.produtos.find((x) => x.id === p.alvo)?.nome ?? 'Oferta removida'} value={p.n} max={max(produtos)} text={num(p.n)} />)}</>}
              {rotas.length > 0 && <><h3 style={{ marginTop: 16 }}>Rotas por loja</h3>{rotas.map((p) => <Bar key={p.alvo} label={loja(p.alvo)} value={p.n} max={max(rotas)} text={num(p.n)} color="var(--blue)" />)}</>}
              {resgates.length > 0 && <><h3 style={{ marginTop: 16 }}>Visitas com cupom por loja</h3>{resgates.map((p) => <Bar key={p.alvo} label={loja(p.alvo)} value={p.n} max={max(resgates)} text={num(p.n)} color="var(--green)" />)}</>}
            </> : <p className="muted">Tempo assistido, cliques, rotas e cupons aparecem aqui depois da primeira visita.</p>}
            <p className="note">A posição do cliente é usada só no celular dele, para achar a loja. Ela não chega ao NEXO.</p></div>
        </div>
      </div>
    </>
  );
}
