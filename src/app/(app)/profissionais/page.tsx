import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { QUALQUER_PROF, resumoSaude } from '@/lib/contatos/base';
import { Bar, Head, num } from '@/components/ui';

export const metadata = { title: 'Profissionais de saúde · NEXO' };

type Linha = { v: string | null; n: number };
type Filtro = 'prof' | 'esp' | 'uf' | 'est';
const base = (k: Filtro, v: string) => `/contatos?${new URLSearchParams({ ...(k === 'uf' || k === 'esp' ? { prof: QUALQUER_PROF } : {}), [k]: v, ...(k === 'est' ? { aba: 'empresas' } : {}) })}`;

function Quadro({ titulo, linhas, filtro, vazio }: { titulo: string; linhas: Linha[]; filtro: Filtro; vazio: string }) {
  const max = Math.max(1, ...linhas.map((x) => x.n));
  return (
    <div className="card"><h2>{titulo}</h2>
      {linhas.length ? linhas.map(({ v, n }) => <Bar key={v ?? ''} label={v ? <Link href={base(filtro, v)}>{v}</Link> : 'Não informado'} value={n} max={max} text={num(n)} color="var(--blue)" />)
        : <p className="muted">{vazio}</p>}
    </div>
  );
}

export default async function Profissionais() {
  const s = await requireSession(), r = await resumoSaude(s.org);
  const pct = (v: number) => (r.n ? `${num((v / r.n) * 100, 1)}% dos profissionais` : 'nenhum profissional ainda');
  return (
    <>
      <Head title="Profissionais de saúde" sub="Quem está na base por profissão, especialidade e estado. Clique em um item para abrir a lista já filtrada.">
        {s.role !== 'cliente' && <Link className="btn" href="/contatos/importar">Importar planilha</Link>}
        <Link className="btn pri" href="/contatos/nova">Nova conta</Link>
      </Head>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card kpi hi"><span>Profissionais de saúde</span><b>{num(r.n)}</b><small>em {num(r.profissoes.length)} profissões</small></div>
        <div className="card kpi"><span>Com registro no conselho</span><b>{num(r.registro)}</b><small>{pct(r.registro)}</small></div>
        <div className="card kpi"><span>Com e-mail ou telefone</span><b>{num(r.contato)}</b><small>{pct(r.contato)}, próprio ou do local</small></div>
        <div className="card kpi"><span>Empresas e estabelecimentos</span><b>{num(r.estabelecimentos)}</b><small><Link href="/contatos?cat=saude&aba=empresas">abrir a lista</Link></small></div>
      </div>
      <div className="grid g2e">
        <Quadro titulo="Por profissão" linhas={r.profissoes} filtro="prof" vazio="Nenhum profissional de saúde na base. Importe uma planilha com a coluna Profissão, Conselho ou Especialidade." />
        <Quadro titulo="Especialidades com mais profissionais" linhas={r.especialidades} filtro="esp" vazio="Nenhuma especialidade informada." />
        <Quadro titulo="Por estado" linhas={r.ufs} filtro="uf" vazio="Nenhum estado informado." />
        <Quadro titulo="Estabelecimentos por tipo" linhas={r.tipos} filtro="est" vazio="Nenhum estabelecimento com tipo informado." />
      </div>
    </>
  );
}
