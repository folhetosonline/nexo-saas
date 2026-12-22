import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { lerFiltros, pessoas, type Params } from '@/lib/contatos/base';
import { celula } from '@/lib/contatos/planilha';
import { CATEGORIAS_CONTA } from '@/lib/modulos';

/** CSV dos contatos do filtro atual (até 20 mil linhas). */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.redirect(new URL('/login', req.url));
  if (s.role === 'cliente') return NextResponse.json({ error: 'Seu perfil não pode exportar contatos.' }, { status: 403 });
  const p: Params = {};
  const u = new URL(req.url).searchParams;
  for (const k of u.keys()) p[k] = u.getAll(k);
  const r = await pessoas(s.org, lerFiltros(p), 1, 20000);
  const linhas = [['Nome', 'Cargo', 'Profissão de saúde', 'Especialidades', 'Conselho', 'Nº do registro', 'Empresa', 'Categoria', 'Setor', 'Cidade', 'UF', 'E-mail', 'Telefone', 'Telefone da empresa', 'E-mail da empresa', 'LinkedIn', 'Origem', 'Não contatar'],
    ...r.map((c) => [c.nome, c.cargo, c.profissao, c.especialidades?.join('; '), c.conselho, c.registro, c.empresa, CATEGORIAS_CONTA[c.tipo].nome, c.setor, c.municipio, c.uf, c.email, c.telefone, c.telefoneEmpresa, c.emailEmpresa, c.linkedin, c.fonte, c.optOut ? 'sim' : ''])];
  return new NextResponse('\uFEFF' + linhas.map((l) => l.map(celula).join(';')).join('\r\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="nexo-contatos.csv"', 'cache-control': 'private, no-store' },
  });
}
