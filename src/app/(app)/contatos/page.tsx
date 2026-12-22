import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { getWeights, indexMap } from '@/lib/services';
import { icpFit, temIcp } from '@/lib/engines/icp';
import { producerScore, regionalScore } from '@/lib/engines/score';
import { CATEGORIAS_CONTA, MODULOS, TIPOS_CONTA } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { empresas, facetas, lerFiltros, paraQuery, pessoas, POR_PAGINA, QUALQUER_PROF, SEM_SETOR, temFiltro, totais, type Filtros, type Params } from '@/lib/contatos/base';
import { NIVEIS } from '@/lib/contatos/classificar';
import { brl, Head, num, Score, stageLabel } from '@/components/ui';
import { FormFiltros } from './filtros';

export const metadata = { title: 'Base de contatos · NEXO' };
const TEM = [['email', 'E-mail'], ['telefone', 'Telefone'], ['linkedin', 'LinkedIn']] as const;

function Opcoes({ nome, titulo, itens, marcados, aberto }: { nome: string; titulo: string; itens: readonly (readonly [valor: string, rotulo: string, n?: number])[]; marcados: string[]; aberto?: boolean }) {
  return (
    <details open={aberto || marcados.length > 0}>
      <summary>{titulo}{marcados.length > 0 && <span className="pill">{marcados.length}</span>}</summary>
      <div className="ops">{itens.map(([v, l, n]) => <label key={v}><input type="checkbox" name={nome} value={v} defaultChecked={marcados.includes(v)} /><span>{l}</span>{n != null && <small>{num(n)}</small>}</label>)}
        {!itens.length && <p className="note">Nada para filtrar aqui.</p>}</div>
    </details>
  );
}

export default async function Contatos({ searchParams }: { searchParams: Promise<Params> }) {
  const s = await requireSession(), sp = await searchParams, modulo = await moduloAtual();
  if (typeof sp.cnpj === 'string') redirect(`/contatos/nova?cnpj=${encodeURIComponent(sp.cnpj)}`);
  const f = lerFiltros(sp), aba = sp.aba === 'empresas' ? 'empresas' : 'pessoas', abaQ: Record<string, string> = aba === 'empresas' ? { aba } : {};
  const saude = modulo === 'hcp' || f.prof.length + f.esp.length + f.est.length > 0;
  const [tot, fac] = await Promise.all([totais(s.org, f), facetas(s.org, f, saude)]);
  const total = tot[aba], paginas = Math.max(1, Math.ceil(total / POR_PAGINA)), pg = Math.min(paginas, Math.max(1, Math.trunc(Number(sp.pg)) || 1));
  const url = (x: Partial<Filtros>, extra: Record<string, string> = {}) => `/contatos?${paraQuery({ ...f, ...x }, { ...abaQ, ...extra })}`;
  const doModulo = [...MODULOS[modulo].tipos], soModulo = f.cat.length === doModulo.length && doModulo.every((t) => f.cat.includes(t));
  const nomeSetor = (v: string | null) => (v == null || v === SEM_SETOR ? 'Não classificado' : v);
  const chips: [string, string][] = [
    ...(['q', 'empresa', 'cargo'] as const).filter((k) => f[k]).map((k): [string, string] => [`${{ q: 'Busca', empresa: 'Empresa', cargo: 'Cargo' }[k]}: ${f[k]}`, url({ [k]: '' })]),
    ...f.cat.map((v): [string, string] => [CATEGORIAS_CONTA[v].nome, url({ cat: f.cat.filter((x) => x !== v) })]),
    ...f.setor.map((v): [string, string] => [nomeSetor(v), url({ setor: f.setor.filter((x) => x !== v) })]),
    ...f.nivel.map((v): [string, string] => [NIVEIS.find((n) => n[0] === v)![1], url({ nivel: f.nivel.filter((x) => x !== v) })]),
    ...f.uf.map((v): [string, string] => [v, url({ uf: f.uf.filter((x) => x !== v) })]),
    ...(['prof', 'esp', 'est'] as const).flatMap((k) => f[k].map((v): [string, string] => [v === QUALQUER_PROF ? 'Profissionais de saúde' : v, url({ [k]: f[k].filter((x) => x !== v) })])),
    ...f.tem.map((v): [string, string] => [`Com ${TEM.find((x) => x[0] === v)![1]}`, url({ tem: f.tem.filter((x) => x !== v) })]),
    ...(f.real ? [['Sem exemplos', url({ real: false })] as [string, string]] : []),
  ];
  // Opções de saúde: as mais comuns primeiro; uma já marcada nunca some da lista.
  const deSaude = (k: 'prof' | 'esp' | 'est') => [...[...fac[k]].filter(([v]) => v).map(([v, n]) => [v!, v!, n] as const), ...f[k].filter((v) => !fac[k].has(v)).map((v) => [v, v === QUALQUER_PROF ? 'Qualquer profissão' : v, undefined] as const)].slice(0, 120);
  const setores = [...fac.setor].filter(([v]) => v != null).map(([v, n]) => [v!, v!, n] as const);
  for (const v of f.setor) if (v !== SEM_SETOR && !fac.setor.has(v)) setores.push([v, v, 0]);
  if (fac.setor.has(null)) setores.push([SEM_SETOR, 'Não classificado', fac.setor.get(null)!]);

  return (
    <>
      <Head title="Base de contatos" sub="Uma base só para todos os módulos do NEXO. Filtre por categoria, empresa, cargo e setor.">
        {s.role !== 'cliente' && <><Link className="btn" href="/contatos/importar">Importar planilha</Link>
          <a className="btn" href={`/api/contatos/exportar?${paraQuery(f)}`}>Exportar CSV</a></>}
        <Link className="btn pri" href="/contatos/nova">Nova conta</Link>
      </Head>
      <div className="base">
        <FormFiltros query={paraQuery(f, abaQ)}>
          {aba === 'empresas' && <input type="hidden" name="aba" value="empresas" />}
          <div className="f"><label htmlFor="q">Buscar</label><input id="q" name="q" type="search" defaultValue={f.q} placeholder="Nome, e-mail ou CNPJ" /></div>
          <div className="f"><label htmlFor="empresa">Empresa</label><input id="empresa" name="empresa" type="search" defaultValue={f.empresa} /></div>
          <div className="f"><label htmlFor="cargo">Cargo</label><input id="cargo" name="cargo" type="search" defaultValue={f.cargo} placeholder="Ex.: diretor comercial" /></div>
          <button className="sm">Aplicar texto</button>
          <Opcoes nome="cat" titulo="Categoria" aberto marcados={f.cat} itens={TIPOS_CONTA.map((t) => [t, CATEGORIAS_CONTA[t].nome, fac.cat.get(t) ?? 0] as const)} />
          <Opcoes nome="setor" titulo="Setor" aberto marcados={f.setor} itens={setores} />
          {saude && <>
            <Opcoes nome="prof" titulo="Profissão de saúde" aberto marcados={f.prof} itens={deSaude('prof')} />
            <Opcoes nome="esp" titulo="Especialidade" marcados={f.esp} itens={deSaude('esp')} />
            <Opcoes nome="est" titulo="Tipo de estabelecimento" marcados={f.est} itens={deSaude('est')} /></>}
          <Opcoes nome="nivel" titulo="Nível do cargo" marcados={f.nivel} itens={['c-level', 'diretoria', 'gerencia', 'coordenacao', 'analista', 'sem-cargo'].map((v) => [v, NIVEIS.find((n) => n[0] === v)![1], fac.nivel.get(v as never) ?? 0] as const)} />
          <Opcoes nome="uf" titulo="Estado" marcados={f.uf} itens={[...fac.uf].filter(([v]) => v).map(([v, n]) => [v!, v!, n] as const)} />
          <Opcoes nome="tem" titulo="Dados disponíveis" marcados={f.tem} itens={TEM} />
          <label className="ops1"><input type="checkbox" name="real" value="1" defaultChecked={f.real} /><span>Esconder dados de exemplo</span></label>
        </FormFiltros>
        <section aria-label="Resultados">
          <div className="abas">
            <Link href={`/contatos?${paraQuery(f)}`} aria-current={aba === 'pessoas' ? 'page' : undefined}>Pessoas <b>{num(tot.pessoas)}</b></Link>
            <Link href={`/contatos?${paraQuery(f, { aba: 'empresas' })}`} aria-current={aba === 'empresas' ? 'page' : undefined}>Empresas <b>{num(tot.empresas)}</b></Link>
            <Link className="btn sm" href={url({ cat: soModulo ? [] : doModulo })} aria-pressed={soModulo}>{soModulo ? 'Ver a base inteira' : `Só ${MODULOS[modulo].nome}`}</Link>
          </div>
          {chips.length > 0 && <div className="row chips">{chips.map(([l, h]) => <Link key={l} className="pill" href={h} aria-label={`Tirar filtro ${l}`}>{l} <span aria-hidden>×</span></Link>)}<Link className="muted" href={`/contatos?${new URLSearchParams(abaQ)}`}>Limpar filtros</Link></div>}
          {total ? <div className="card scroll">{aba === 'pessoas' ? <TabelaPessoas org={s.org} f={f} pg={pg} /> : <TabelaEmpresas org={s.org} f={f} pg={pg} />}</div>
            : <div className="card vazio">{temFiltro(f) ? <><h2>Ninguém com esses filtros</h2><p className="muted">Tire um filtro acima ou <Link href="/contatos">veja a base inteira</Link>.</p></>
              : <><h2>A base está vazia</h2><p className="muted">Importe a planilha de contatos ou cadastre a primeira conta. Leads por webhook e sinais do listening também entram aqui.</p><Link className="btn pri" href="/contatos/importar">Importar planilha</Link></>}</div>}
          {paginas > 1 && <nav className="row pag" aria-label="Páginas">
            {pg > 1 ? <Link className="btn sm" href={url({}, { pg: String(pg - 1) })}>Anterior</Link> : <span />}
            <span className="muted">{num((pg - 1) * POR_PAGINA + 1)} a {num(Math.min(total, pg * POR_PAGINA))} de {num(total)}</span>
            {pg < paginas ? <Link className="btn sm" href={url({}, { pg: String(pg + 1) })}>Próxima</Link> : <span />}</nav>}
        </section>
      </div>
    </>
  );
}

async function TabelaPessoas({ org, f, pg }: { org: string; f: Filtros; pg: number }) {
  const rows = await pessoas(org, f, pg);
  return (
    <table><thead><tr><th>Nome</th><th>Empresa</th><th>Categoria e setor</th><th>Local</th><th>Contato</th></tr></thead><tbody>
      {rows.map((c) => <tr key={c.id}>
        <td><b>{c.nome}</b>{c.exemplo && !c.nome.includes('(exemplo)') && <span className="pill" style={{ marginLeft: 6 }}>exemplo</span>}<br /><span className="muted">{c.cargo ?? c.profissao ?? 'Cargo não informado'}</span>{c.profissao && <><br /><span className="note">{[c.cargo && c.cargo !== c.profissao && c.profissao, ...(c.especialidades ?? []).slice(0, 3), c.registro && `${c.conselho} ${c.registro}`].filter(Boolean).join(' · ')}</span></>}</td>
        <td><Link href={`/contatos/${c.contaId}`}>{c.empresa}</Link></td>
        <td>{CATEGORIAS_CONTA[c.tipo].nome}<br /><span className="muted">{c.setor ?? 'Setor não classificado'}</span></td>
        <td>{[c.municipio, c.uf].filter(Boolean).join('/') || '—'}</td>
        <td className="ct">{c.optOut ? <span className="rD">Pediu para não ser contatado</span> : <>
          {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}{c.telefone && <a href={`tel:${c.telefone.replace(/[^\d+]/g, '')}`}>{c.telefone}</a>}{c.linkedin && <a href={c.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>}
          {!c.email && !c.telefone && (c.telefoneEmpresa || c.emailEmpresa) && <><span className="note">Do local de atendimento:</span>{c.telefoneEmpresa && <a href={`tel:${c.telefoneEmpresa.replace(/[^\d+]/g, '')}`}>{c.telefoneEmpresa}</a>}{c.emailEmpresa && <a href={`mailto:${c.emailEmpresa}`}>{c.emailEmpresa}</a>}</>}
          {!c.email && !c.telefone && !c.linkedin && !c.telefoneEmpresa && !c.emailEmpresa && <span className="muted">Sem dados de contato</span>}</>}<span className="note">{c.fonte}</span></td></tr>)}
    </tbody></table>
  );
}

async function TabelaEmpresas({ org, f, pg }: { org: string; f: Filtros; pg: number }) {
  const rows = await empresas(org, f, pg);
  const ibges = [...new Set(rows.flatMap((r) => r.conta.ibge ?? []))];
  const [w, idx] = await Promise.all([getWeights(org), ibges.length ? indexMap(ibges) : new Map<number, Record<string, number>>()]);
  return (
    <table><thead><tr><th>Empresa</th><th>Categoria e setor</th><th>Local</th><th className="n">Contatos</th><th className="n">ICP fit</th><th className="n">Score</th><th>Etapa</th><th className="n">Valor</th></tr></thead><tbody>
      {rows.map(({ conta: a, ...r }) => {
        const icp = temIcp(a) && (a.ibge || a.areaHa || a.ruralPortfolioMi) ? a : null, reg = a.ibge ? regionalScore(idx.get(a.ibge) ?? {}, w) : null, uf = r.ufMunicipio ?? a.uf;
        return <tr key={a.id}>
          <td><Link href={`/contatos/${a.id}`}>{a.name}</Link>{a.isSample && !a.name.includes('(exemplo)') && <span className="pill" style={{ marginLeft: 6 }}>exemplo</span>}
            {(a.areaHa || a.ruralPortfolioMi) ? <><br /><span className="muted">{a.areaHa ? `${num(a.areaHa)} ha${a.culture ? ` · ${a.culture}` : ''}` : `carteira ${brl(a.ruralPortfolioMi! * 1e6)}`}</span></> : null}</td>
          <td>{CATEGORIAS_CONTA[a.type].nome}<br /><span className="muted">{a.tipoEstabelecimento ?? a.setor ?? 'Setor não classificado'}</span></td>
          <td>{[r.municipio, uf].filter(Boolean).join('/') || '—'}</td><td className="n">{num(r.contatos)}</td>
          <td className="n">{icp ? icpFit({ ...icp, uf }, reg) : '—'}</td><td className="n">{icp ? <Score s={producerScore(reg, a.own, a.carStatus)} /> : '—'}</td>
          <td>{stageLabel(r.etapa)}</td><td className="n">{r.valor ? brl(r.valor) : '—'}</td></tr>;
      })}
    </tbody></table>
  );
}
