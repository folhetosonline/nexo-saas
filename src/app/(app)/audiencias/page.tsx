import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { POR_PAGINA, facetasDo, numerosDo, pessoasDo, segmentosDe, type Pessoa } from '@/lib/consumo/pessoas';
import { CANAIS_CDP, CLASSES, ENGAJAMENTO, IDADES, QUANDO, lerSegmento, nivelEngajamento, nomeQuando, segmentoParaQuery } from '@/lib/consumo/regras';
import { Head, num } from '@/components/ui';
import { FormFiltros } from '../contatos/filtros';
import { novaPessoa, removerSegmento, salvarSegmento } from './actions';

export const metadata = { title: 'CDP e Audiências · NEXO' };
const AVISOS: Record<string, string> = { nome: 'Escreva o nome da pessoa.', celular: 'O celular precisa ter DDD e 9 dígitos, por exemplo (11) 98765-4321.', excluida: 'Pessoa excluída da base.' };

function Opcoes({ nome, titulo, itens, marcados, aberto }: { nome: string; titulo: string; itens: readonly (readonly [string, string, number?])[]; marcados: string[]; aberto?: boolean }) {
  return <details open={aberto || marcados.length > 0}><summary>{titulo}{marcados.length > 0 && <span className="pill">{marcados.length}</span>}</summary>
    <div className="ops">{itens.length ? itens.map(([v, l, n]) => <label key={v}><input type="checkbox" name={nome} value={v} defaultChecked={marcados.includes(v)} /><span>{l}</span>{n != null && <small>{num(n)}</small>}</label>) : <p className="note">Aparece quando houver pessoas com esse dado.</p>}</div></details>;
}
const canais = (p: Pessoa) => p.saiuEm ? <span className="rD">Não quer receber</span> : [p.whatsapp && p.telefone && 'WhatsApp', p.rcs && p.telefone && 'RCS e SMS', p.emailOk && p.email && 'E-mail'].filter(Boolean).join(', ') || <span className="muted">Sem autorização</span>;

export default async function Audiencias({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireSession(), par = await searchParams, seg = lerSegmento(par), q = segmentoParaQuery(seg), pagina = Math.max(1, Number(par.p) || 1), edita = s.role === 'admin' || s.role === 'sdr';
  const [n, lista, f, salvos] = await Promise.all([numerosDo(s.org, seg), pessoasDo(s.org, seg, pagina), facetasDo(s.org, seg), segmentosDe(s.org)]);
  const atual = salvos.find((g) => g.filtro === q), pag = (p: number) => `/audiencias?${q ? `${q}&` : ''}p=${p}`, paginas = Math.ceil(n.n / POR_PAGINA);
  const aviso = typeof par.aviso === 'string' ? AVISOS[par.aviso] : undefined, ano = new Date().getFullYear();
  return (
    <>
      <Head title="Pessoas e segmentos" sub="Cada consumidor aparece uma vez só, com a origem e as autorizações registradas. Marque os filtros para montar o público e use no Broadcast.">
        {edita && <Link className="btn" href="/audiencias/importar">Importar planilha</Link>}
        <Link className="btn pri" href={atual ? `/broadcast?seg=${atual.id}` : '/broadcast'}>{atual ? `Falar com “${atual.nome}”` : 'Falar com todos'}</Link>
      </Head>
      {aviso && <div className="warn" role="status">{aviso}</div>}
      <div className="grid g4 kpis" style={{ marginBottom: 14 }}>
        <div className="card kpi hi"><span>{q ? 'Pessoas neste público' : 'Pessoas na base'}</span><b>{num(n.n)}</b><small>sem repetir celular nem e-mail</small></div>
        <div className="card kpi"><span>Recebem WhatsApp</span><b>{num(n.whatsapp)}</b><small>autorizaram e têm celular</small></div>
        <div className="card kpi"><span>Recebem RCS e SMS</span><b>{num(n.rcs)}</b><small>autorizaram e têm celular</small></div>
        <div className="card kpi"><span>Recebem e-mail</span><b>{num(n.email)}</b><small>autorizaram e têm e-mail</small></div>
      </div>
      {salvos.length > 0 && <div className="row chips" aria-label="Públicos salvos"><Link className="pill" href="/audiencias" aria-current={!q ? 'page' : undefined}>Todos</Link>
        {salvos.map((g) => <Link key={g.id} className="pill" style={g.id === atual?.id ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined} href={`/audiencias?${g.filtro}`} aria-current={g.id === atual?.id ? 'page' : undefined}>{g.nome}</Link>)}</div>}
      <div className="base">
        <FormFiltros query={q} acao="/audiencias" rotulo="Montar público">
          <div className="f"><label htmlFor="q">Buscar</label><input id="q" name="q" type="search" defaultValue={seg.q} placeholder="Nome, celular ou interesse" /></div>
          <Opcoes nome="idade" titulo="Idade" aberto marcados={seg.idade} itens={IDADES.map(([k, l]) => [k, l, f.idade.get(k) ?? 0])} />
          <Opcoes nome="classe" titulo="Classe" aberto marcados={seg.classe} itens={CLASSES.map((c) => [c, `Classe ${c}`, f.classe.get(c) ?? 0])} />
          <Opcoes nome="cidade" titulo="Cidade" aberto marcados={seg.cidade} itens={[...f.cidade].flatMap(([c, v]) => (c ? [[c, c, v] as const] : []))} />
          <Opcoes nome="eng" titulo="Engajamento" aberto marcados={seg.eng} itens={ENGAJAMENTO.map(([k, l]) => [k, l, f.eng.get(k) ?? 0])} />
          <Opcoes nome="canal" titulo="Autorizou receber por" marcados={seg.canal} itens={CANAIS_CDP} />
          <Opcoes nome="gosta" titulo="Gosta de" marcados={seg.gosta} itens={[...new Set([...f.gosta.map((g) => g.v), ...seg.gosta])].map((v) => [v, v, f.gosta.find((g) => g.v === v)?.n])} />
          <Opcoes nome="quando" titulo="Para quando" marcados={seg.quando} itens={QUANDO} />
        </FormFiltros>
        <div className="grid" style={{ alignContent: 'start' }}>
          {q && edita && <div className="card row" style={{ justifyContent: 'space-between' }}>
            {atual ? <><span>Público salvo: <b>{atual.nome}</b>. Ele se atualiza sozinho quando entra gente nova.</span><form action={removerSegmento}><input type="hidden" name="id" value={atual.id} /><button className="sm">Excluir público</button></form></>
              : <form action={salvarSegmento} className="row" style={{ flex: 1 }}><input type="hidden" name="filtro" value={q} /><input name="nome" required maxLength={80} placeholder="Nome do público, ex.: Famílias da zona sul" aria-label="Nome do público" style={{ flex: 1, minWidth: 200 }} /><button className="pri">Salvar público</button></form>}
            <Link href="/audiencias">Limpar filtros</Link></div>}
          <div className="card scroll">
            {lista.length ? <table><thead><tr><th>Pessoa</th><th>Perfil</th><th>Gosta, quer, para quando</th><th>Engajamento</th><th>Autorizou</th></tr></thead><tbody>
              {lista.map((p) => { const eng = nivelEngajamento(p.engajamento ?? 0, p.ultimo); return <tr key={p.id}>
                <td><Link href={`/audiencias/${p.id}`}><b>{p.nome}</b></Link><br /><span className="muted">{p.telefone ?? p.email ?? 'Sem contato'}</span></td>
                <td>{[p.ano && `${ano - p.ano} anos`, p.classe && `classe ${p.classe}`].filter(Boolean).join(', ') || <span className="muted">Não informado</span>}<br /><span className="muted">{[p.cidade, p.uf].filter(Boolean).join('/')}</span></td>
                <td>{p.gosta?.join(', ')}{p.quer && <><br /><span className="muted">Quer: {p.quer}{p.quando ? ` (${nomeQuando(p.quando)?.toLowerCase()})` : ''}</span></>}</td>
                <td><span className={`pill ${eng === 'alto' ? 'ok' : eng === 'medio' ? 'rC' : ''}`}>{ENGAJAMENTO.find(([k]) => k === eng)![1]}</span></td><td>{canais(p)}</td></tr>; })}
            </tbody></table>
              : <div className="vazio"><h2>{q ? 'Ninguém com esses filtros' : 'A base de consumidores está vazia'}</h2><p className="muted">{q ? 'Tire um filtro para ampliar o público.' : 'Importe a planilha de clientes ou publique um Encarte Vivo: quem se cadastra nele entra aqui com a autorização registrada.'}</p>
                {q ? <Link className="btn" href="/audiencias">Limpar filtros</Link> : <div className="row"><Link className="btn pri" href="/audiencias/importar">Importar planilha</Link><Link className="btn" href="/encartes">Criar Encarte Vivo</Link></div>}</div>}
            {paginas > 1 && <div className="row pag"><span className="muted">Página {pagina} de {num(paginas)}</span><span className="row">{pagina > 1 && <Link className="btn sm" href={pag(pagina - 1)}>Anterior</Link>}{pagina < paginas && <Link className="btn sm" href={pag(pagina + 1)}>Próxima</Link>}</span></div>}
          </div>
          {edita && <details className="card"><summary style={{ cursor: 'pointer', fontWeight: 600 }}>Cadastrar uma pessoa</summary>
            <form action={novaPessoa}>
              <div className="grid g2e"><div className="f"><label htmlFor="np-nome">Nome</label><input id="np-nome" name="nome" required maxLength={200} /></div><div className="f"><label htmlFor="np-tel">Celular com DDD</label><input id="np-tel" name="telefone" type="tel" inputMode="tel" /></div>
                <div className="f"><label htmlFor="np-email">E-mail</label><input id="np-email" name="email" type="email" /></div><div className="f"><label htmlFor="np-cidade">Cidade</label><input id="np-cidade" name="cidade" /></div></div>
              <Autorizacoes /><button className="pri">Cadastrar</button>
            </form></details>}
        </div>
      </div>
    </>
  );
}
function Autorizacoes() {
  return <><div className="row">{CANAIS_CDP.map(([k, l]) => <label className="aceite" key={k}><input type="checkbox" name={k === 'email' ? 'emailOk' : k} /> Autorizou {l}</label>)}</div>
    <div className="f"><label htmlFor="np-origem">Como autorizou</label><input id="np-origem" name="origem" maxLength={160} placeholder="Ex.: ficha do clube de ofertas, 10/12" /><span className="note">Sem isto, a pessoa entra sem permissão de envio.</span></div></>;
}
