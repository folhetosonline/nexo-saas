import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { lojasDe, minutos, numerosDosEncartes } from '@/lib/encarte/dados';
import { vencido } from '@/lib/encarte/regras';
import { dt, Head, num } from '@/components/ui';
import { novoEncarte } from './actions';
import { Lojas, ValidarCupom } from './caixa';

export const metadata = { title: 'Encarte Vivo · NEXO' };

export default async function Encartes() {
  const s = await requireSession(), edita = s.role === 'admin' || s.role === 'sdr';
  const [lista, lojas] = await Promise.all([db.select().from(schema.encartes).where(eq(schema.encartes.orgId, s.org)).orderBy(desc(schema.encartes.createdAt)).limit(60), lojasDe(s.org)]);
  const n = await numerosDosEncartes(s.org, lista.map((e) => e.id)), reais = lista.filter((e) => !e.isSample), somados = reais.length ? reais : lista, soma = (k: 'visitas' | 'segundos' | 'assistiram' | 'cupons' | 'usados' | 'rotas') => somados.reduce((a, e) => a + n.get(e.id)![k], 0);
  return (
    <>
      <Head title="Encartes e lojas" sub="O cliente abre pelo QR code ou pelo link, sem instalar nada: vê as ofertas em vídeo e em realidade aumentada, pega o cupom e abre a rota até a loja.">
        {edita && <form action={novoEncarte}><button className="pri">Novo encarte</button></form>}
      </Head>
      {lista.length > 0 && !reais.length && <p className="note">Números do encarte de exemplo. Eles somem daqui quando você criar o primeiro encarte.</p>}
      <div className="grid g4 kpis" style={{ marginBottom: 14 }}>
        <div className="card kpi hi"><span>Visitas aos encartes</span><b>{num(soma('visitas'))}</b><small>{soma('assistiram') ? `${minutos(Math.round(soma('segundos') / soma('assistiram')))} de tempo médio` : 'sem tempo assistido ainda'}</small></div>
        <div className="card kpi"><span>Rotas até a loja</span><b>{num(soma('rotas'))}</b><small>abertas no mapa do celular</small></div>
        <div className="card kpi"><span>Cupons entregues</span><b>{num(soma('cupons'))}</b><small>um por visita</small></div>
        <div className="card kpi"><span>Cupons usados na loja</span><b>{num(soma('usados'))}</b><small>{soma('cupons') ? `${Math.round((soma('usados') / soma('cupons')) * 100)}% dos entregues` : 'validados no caixa'}</small></div>
      </div>
      <div className="grid g2">
        <div className="card scroll">
          {lista.length ? <table><thead><tr><th>Encarte</th><th>Situação</th><th className="n">Visitas</th><th className="n">Cliques</th><th className="n">Cupons usados</th></tr></thead><tbody>
            {lista.map((e) => { const x = n.get(e.id)!, venceu = vencido(e.conteudo); return <tr key={e.id}><td><Link href={`/encartes/${e.id}`}><b>{e.conteudo.nome}</b></Link>{e.isSample && <> <span className="pill">exemplo</span></>}<br /><span className="muted">{e.conteudo.produtos.length} ofertas, até {dt(`${e.conteudo.validade}T12:00:00-03:00`)}</span></td>
              <td className={!e.publicado ? 'muted' : venceu ? 'rC' : 'ok'}>{!e.publicado ? 'Rascunho' : venceu ? 'Vencido' : 'No ar'}</td><td className="n">{num(x.visitas)}</td><td className="n">{num(x.cliques)}</td><td className="n">{num(x.usados)} de {num(x.cupons)}</td></tr>; })}
          </tbody></table> : <div className="vazio"><h2>Nenhum encarte ainda</h2><p className="muted">Clique em Novo encarte, cole a lista de ofertas da semana e publique. O vídeo é montado sozinho.</p></div>}
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>{edita && <ValidarCupom lojas={lojas} />}<Lojas lojas={lojas} edita={edita} /></div>
      </div>
    </>
  );
}
