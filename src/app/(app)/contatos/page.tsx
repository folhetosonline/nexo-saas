import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { accountsWithScores } from '@/lib/services';
import { Head, Score, stageLabel, brl } from '@/components/ui';
import { addAccount } from '../actions';

export default async function Contatos({ searchParams }: { searchParams: Promise<{ t?: string; q?: string; cnpj?: string }> }) {
  const s = await requireSession();
  const { t = 'todos', q = '', cnpj: cnpjNovo = '' } = await searchParams;
  const rows = (await accountsWithScores(s.org))
    .filter((r) => t === 'todos' || r.account.type === t)
    .filter((r) => !q || `${r.account.name} ${r.muni?.name ?? ''} ${r.account.culture ?? ''} ${r.account.cnpj ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.fit - a.fit);
  return (
    <>
      <Head title="Contatos e contas" sub="Produtores de 200 a 3.000 ha (Módulo 1) e instituições financeiras (Módulo 2), ordenados por aderência ao ICP. Informe o CNPJ e a Receita Federal completa o cadastro.">
        <form className="row"><input name="q" defaultValue={q} placeholder="Buscar conta, município, CNPJ" aria-label="Buscar" /><select name="t" defaultValue={t} aria-label="Tipo"><option value="todos">Todos</option><option value="produtor">Produtores</option><option value="instituicao">Instituições</option></select><button>Filtrar</button></form>
      </Head>
      <div className="grid g2">
        <div className="card scroll">
          {rows.length ? <table><thead><tr><th>Conta</th><th>Município</th><th>Origem</th><th className="n">ICP fit</th><th className="n">Score</th><th>Etapa</th><th className="n">Valor</th></tr></thead><tbody>
            {rows.map((r) => <tr key={r.account.id}>
              <td><Link href={`/contatos/${r.account.id}`}>{r.account.name}</Link>{r.account.isSample && <span className="pill" style={{ marginLeft: 6 }}>exemplo</span>}<br /><span className="muted">{r.account.type === 'produtor' ? `${r.account.areaHa ?? '?'} ha · ${r.account.culture ?? 'cultura?'}` : `carteira ${brl((r.account.ruralPortfolioMi ?? 0) * 1e6)}`}</span></td>
              <td>{r.muni ? `${r.muni.name}/${r.muni.uf}` : '—'}</td><td className="muted">{r.account.source}</td>
              <td className="n">{r.fit}</td><td className="n"><Score s={r.score} /></td><td>{stageLabel(r.opp?.stage)}</td><td className="n">{brl(r.opp?.value)}</td></tr>)}
          </tbody></table> : <p className="muted">Nenhuma conta ainda. Cadastre ao lado, converta um sinal do listening ou receba leads por webhook.</p>}
        </div>
        <form className="card" action={addAccount}>
          <h2>Nova conta</h2>
          <div className="f"><label htmlFor="type">Tipo</label><select id="type" name="type"><option value="produtor">Produtor (consórcio)</option><option value="instituicao">Instituição financeira (Agro-Sense)</option></select></div>
          <div className="f"><label htmlFor="cnpj">CNPJ (enriquece pela Receita Federal)</label><input id="cnpj" name="cnpj" inputMode="numeric" defaultValue={cnpjNovo.replace(/\D/g, '').slice(0, 14)} autoFocus={!!cnpjNovo} /></div>
          <div className="f"><label htmlFor="name">Nome (opcional com CNPJ)</label><input id="name" name="name" /></div>
          <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="areaHa">Área (ha)</label><input id="areaHa" name="areaHa" type="number" /></div><div className="f" style={{ flex: 1 }}><label htmlFor="culture">Cultura</label><input id="culture" name="culture" placeholder="Soja/milho" /></div></div>
          <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="carStatus">CAR</label><select id="carStatus" name="carStatus"><option value="desconhecido">Não verificado</option><option value="ativo">Ativo</option><option value="pendente">Pendente</option><option value="cancelado">Cancelado</option></select></div><div className="f" style={{ flex: 1 }}><label htmlFor="ibge">Município (código IBGE)</label><input id="ibge" name="ibge" type="number" /></div></div>
          <div className="f"><label htmlFor="ruralPortfolioMi">Carteira rural (R$ Mi, instituições)</label><input id="ruralPortfolioMi" name="ruralPortfolioMi" type="number" step="0.1" /></div>
          <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="contactName">Decisor</label><input id="contactName" name="contactName" /></div><div className="f" style={{ flex: 1 }}><label htmlFor="contactRole">Cargo</label><input id="contactRole" name="contactRole" /></div></div>
          <div className="f"><label htmlFor="email">E-mail corporativo</label><input id="email" name="email" type="email" /></div>
          <div className="f"><label htmlFor="phone">Celular do decisor</label><input id="phone" name="phone" type="tel" inputMode="tel" placeholder="(65) 99999-0000" /></div>
          <label className="muted row"><input type="checkbox" name="optin" style={{ minHeight: 0 }} /> Opt-in de WhatsApp registrado</label>
          <label className="muted row"><input type="checkbox" name="smsOptin" style={{ minHeight: 0 }} /> Opt-in de SMS/RCS registrado (o decisor autorizou receber mensagens neste celular)</label>
          <div className="f"><label htmlFor="source">Origem do dado (LGPD)</label><input id="source" name="source" placeholder="Ex.: feira, indicação de cooperativa, Sales Navigator (manual)" required /></div>
          <button className="pri">Cadastrar e enriquecer</button>
        </form>
      </div>
    </>
  );
}
