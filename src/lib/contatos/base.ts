import 'server-only';
import { and, arrayOverlaps, asc, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@/db';
import { ehTipo, type TipoConta } from '../modulos';
import { guardado } from './cache';
import { SEM_VINCULO } from './saude';
import { NIVEIS, REGRAS_NIVEL, type Nivel } from './classificar';

/** Filtros da base única. Vêm da URL, então um filtro pode ser salvo nos favoritos ou enviado a um colega. */
export type Filtros = { q: string; empresa: string; cargo: string; cat: TipoConta[]; setor: string[]; nivel: Nivel[]; uf: string[]; prof: string[]; esp: string[]; est: string[]; tem: string[]; real: boolean };
export type Params = Record<string, string | string[] | undefined>;
/** Valor do filtro de profissão que significa "qualquer profissional de saúde". */
export const QUALQUER_PROF = 'todas';
export const SEM_SETOR = 'nao-classificado';
const lista = (v: string | string[] | undefined) => (v == null ? [] : Array.isArray(v) ? v : [v]).filter(Boolean).slice(0, 60);
const texto = (v: string | string[] | undefined) => (lista(v)[0] ?? '').trim().slice(0, 120);

export function lerFiltros(p: Params): Filtros {
  return {
    q: texto(p.q), empresa: texto(p.empresa), cargo: texto(p.cargo), cat: lista(p.cat).filter(ehTipo), setor: lista(p.setor),
    nivel: lista(p.nivel).filter((n): n is Nivel => NIVEIS.some(([id]) => id === n)), uf: lista(p.uf), prof: lista(p.prof), esp: lista(p.esp), est: lista(p.est), tem: lista(p.tem).filter((t) => ['email', 'telefone', 'linkedin'].includes(t)), real: texto(p.real) === '1',
  };
}
export function paraQuery(f: Filtros, extra: Record<string, string> = {}) {
  const u = new URLSearchParams();
  for (const k of ['q', 'empresa', 'cargo'] as const) if (f[k]) u.set(k, f[k]);
  for (const k of ['cat', 'setor', 'nivel', 'uf', 'prof', 'esp', 'est', 'tem'] as const) for (const v of f[k]) u.append(k, v);
  if (f.real) u.set('real', '1');
  for (const [k, v] of Object.entries(extra)) u.set(k, v);
  return u.toString();
}
export const temFiltro = (f: Filtros) => paraQuery(f) !== '';

const { accounts: A, contacts: C, municipalities: M, opportunities: O } = schema;
/** UF e cidade: a da pessoa quando informada; senão, a da empresa. */
const UF_CONTA = sql<string | null>`coalesce(${M.uf}, ${A.uf})`, UF = sql<string | null>`coalesce(${C.uf}, ${M.uf}, ${A.uf})`;
const CIDADE = sql<string | null>`case when ${C.cidade} is not null or ${C.uf} is not null then ${C.cidade} else coalesce(${M.name}, ${A.cidade}) end`;
const nivelDe = (cargo: SQL | typeof C.role) => sql<Nivel>`case when coalesce(trim(${cargo}), '') = '' then 'sem-cargo' ${sql.join(REGRAS_NIVEL.map(([n, re]) => sql`when ${cargo} ~* ${re} then ${n}`), sql` `)} else 'analista' end`;
const NIVEL = nivelDe(C.role);
const contem = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

type Faceta = 'cat' | 'setor' | 'nivel' | 'uf' | 'prof' | 'esp' | 'est';
/** Condições do filtro. `menos` deixa uma faceta de fora, para contar as opções dela sem zerar as outras. */
function condicoes(org: string, f: Filtros, aba: 'pessoas' | 'empresas', menos?: Faceta) {
  const c: (SQL | undefined)[] = [eq(A.orgId, org)];
  if (f.empresa) c.push(ilike(A.name, contem(f.empresa)));
  if (f.cat.length && menos !== 'cat') c.push(inArray(A.type, f.cat));
  if (f.setor.length && menos !== 'setor') c.push(or(inArray(A.setor, f.setor), f.setor.includes(SEM_SETOR) ? isNull(A.setor) : undefined));
  if (f.uf.length && menos !== 'uf') c.push(inArray(aba === 'pessoas' ? UF : UF_CONTA, f.uf));
  if (f.est.length && menos !== 'est') c.push(inArray(A.tipoEstabelecimento, f.est));
  if (f.real) c.push(eq(A.isSample, false));
  // condições sobre a pessoa: na aba Empresas viram "tem pelo menos um contato assim"
  const p: (SQL | undefined)[] = [];
  if (f.cargo) p.push(ilike(C.role, contem(f.cargo)));
  if (f.nivel.length && menos !== 'nivel') p.push(inArray(NIVEL, f.nivel));
  if (f.prof.length && menos !== 'prof') p.push(f.prof.includes(QUALQUER_PROF) ? isNotNull(C.profissao) : inArray(C.profissao, f.prof));
  if (f.esp.length && menos !== 'esp') p.push(arrayOverlaps(C.especialidades, f.esp));
  for (const t of f.tem) {
    const daEmpresa = t === 'email' ? A.email : t === 'telefone' ? A.telefone : null, daPessoa = isNotNull(t === 'email' ? C.email : t === 'telefone' ? C.phone : C.linkedin);
    if (!daEmpresa) p.push(daPessoa);
    else if (aba === 'pessoas') p.push(or(daPessoa, isNotNull(daEmpresa)));
    else c.push(or(isNotNull(daEmpresa), sql`exists (select 1 from ${C} where ${C.accountId} = ${A.id} and ${daPessoa})`));
  }
  if (f.q) {
    const l = contem(f.q), d = f.q.replace(/\D/g, '');
    const naConta = [ilike(A.name, l), ilike(M.name, l), ilike(A.culture, l), d.length >= 4 ? sql`regexp_replace(coalesce(${A.cnpj}, ''), '\\D', '', 'g') like ${`%${d}%`}` : undefined];
    const naPessoa = [ilike(C.name, l), ilike(C.role, l), ilike(C.email, l), d.length >= 4 ? ilike(C.registro, `${d}%`) : undefined];
    if (aba === 'pessoas') p.push(or(...naPessoa, ...naConta));
    else c.push(or(...naConta, sql`exists (select 1 from ${C} where ${C.accountId} = ${A.id} and ${or(...naPessoa)})`));
  }
  if (aba === 'pessoas') c.push(eq(C.orgId, org), ...p);
  else if (p.length) c.push(sql`exists (select 1 from ${C} where ${C.accountId} = ${A.id} and ${and(...p)})`);
  return and(...c);
}

export const POR_PAGINA = 50;
export async function pessoas(org: string, f: Filtros, pagina: number, limite = POR_PAGINA) {
  return db.select({
    id: C.id, nome: C.name, cargo: C.role, email: C.email, telefone: C.phone, linkedin: C.linkedin, fonte: C.source, whatsappOptIn: C.whatsappOptIn,
    contaId: A.id, empresa: A.name, telefoneEmpresa: A.telefone, emailEmpresa: A.email, tipo: A.type, setor: A.setor, exemplo: A.isSample, optOut: A.optOut, municipio: CIDADE, uf: UF, profissao: C.profissao, especialidades: C.especialidades, conselho: C.conselho, registro: C.registro,
  }).from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(M, eq(M.ibge, A.ibge))
    .where(condicoes(org, f, 'pessoas')).orderBy(asc(sql`lower(${C.name})`), asc(C.id)).limit(limite).offset((pagina - 1) * limite);
}
export type Pessoa = Awaited<ReturnType<typeof pessoas>>[number];

/** Empresas: primeiro as que já estão no pipeline, depois as com mais contatos. A ordem exige somar a base toda, então fica guardada; os dados de cada linha são lidos na hora. */
export async function empresas(org: string, f: Filtros, pagina: number) {
  const ids = await guardado(org, ['empresas', paraQuery(f), String(pagina)], () => ordemEmpresas(org, f, pagina));
  if (!ids.length) return [];
  const n = sql<number>`(select count(*)::int from ${C} where ${C.accountId} = ${A.id})`;
  const etapa = sql<string | null>`(select ${O.stage}::text from ${O} where ${O.accountId} = ${A.id} order by ${O.updatedAt} desc limit 1)`;
  const valor = sql<number>`(select coalesce(sum(${O.value}), 0)::float from ${O} where ${O.accountId} = ${A.id})`;
  const r = await db.select({ conta: A, municipio: sql<string | null>`coalesce(${M.name}, ${A.cidade})`, ufMunicipio: M.uf, contatos: n, etapa, valor })
    .from(A).leftJoin(M, eq(M.ibge, A.ibge)).where(and(eq(A.orgId, org), inArray(A.id, ids)));
  return ids.flatMap((id) => r.find((x) => x.conta.id === id) ?? []);
}
async function ordemEmpresas(org: string, f: Filtros, pagina: number) {
  const q = db.select({ conta: C.accountId, n: sql<number>`count(*)`.as('n') }).from(C).where(eq(C.orgId, org)).groupBy(C.accountId).as('q');
  const o = db.selectDistinct({ conta: O.accountId }).from(O).where(eq(O.orgId, org)).as('o');
  const r = await db.select({ id: A.id }).from(A).leftJoin(q, eq(q.conta, A.id)).leftJoin(o, eq(o.conta, A.id)).leftJoin(M, eq(M.ibge, A.ibge)).where(condicoes(org, f, 'empresas'))
    .orderBy(desc(sql`${o.conta} is not null`), desc(sql`coalesce(${q.n}, 0)`), asc(sql`lower(${A.name})`), asc(A.id)).limit(POR_PAGINA).offset((pagina - 1) * POR_PAGINA);
  return r.map((x) => x.id);
}

export const totais = (org: string, f: Filtros) => guardado(org, ['totais', paraQuery(f)], () => contarTotais(org, f));
async function contarTotais(org: string, f: Filtros) {
  const [[p], [e]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(M, eq(M.ibge, A.ibge)).where(condicoes(org, f, 'pessoas')),
    db.select({ n: sql<number>`count(*)::int` }).from(A).leftJoin(M, eq(M.ibge, A.ibge)).where(condicoes(org, f, 'empresas')),
  ]);
  return { pessoas: p.n, empresas: e.n };
}

/** Quantas pessoas há em cada opção de filtro, respeitando os outros filtros já marcados. As de saúde só são contadas quando a tela as mostra. */
export async function facetas(org: string, f: Filtros, saude = false) {
  const r = await guardado(org, ['facetas', paraQuery(f), String(saude)], () => contarFacetas(org, f, saude));
  return { cat: new Map(r.cat), setor: new Map(r.setor), nivel: new Map(r.nivel), uf: new Map(r.uf), prof: new Map(r.prof), esp: new Map(r.esp), est: new Map(r.est) };
}
async function contarFacetas(org: string, f: Filtros, saude: boolean) {
  type Par = [string | null, number];
  // Uma leitura só da base: agrupa pelas colunas do filtro e depois soma cada faceta (o nível, que usa regex, roda por cargo distinto e não por pessoa).
  const conta = async (ks: Faceta[], menos?: Faceta) => {
    const g = db.select({ cat: sql<string>`${A.type}::text`.as('cat'), setor: sql<string | null>`${A.setor}`.as('setor'), role: sql<string | null>`${C.role}`.as('role'), uf: sql<string | null>`${UF}`.as('uf'), prof: sql<string | null>`${C.profissao}`.as('prof'), est: sql<string | null>`${A.tipoEstabelecimento}`.as('est'), n: sql<number>`count(*)`.as('n') })
      .from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(M, eq(M.ibge, A.ibge)).where(condicoes(org, f, 'pessoas', menos)).groupBy(sql`1, 2, 3, 4, 5, 6`);
    const col: Record<string, SQL> = { cat: sql`g.cat`, setor: sql`g.setor`, nivel: nivelDe(sql`g.role`), uf: sql`g.uf`, prof: sql`g.prof`, est: sql`g.est` };
    const r = await db.execute<{ k: Faceta; v: string | null; n: number }>(sql`with g as materialized (${g.getSQL()}) ${sql.join(ks.map((k) => sql`select ${sql.raw(`'${k}'`)} k, ${col[k]} v, sum(g.n)::int n from g group by 2`), sql` union all `)} order by n desc, v`);
    return new Map(ks.map((k) => [k, [...r].filter((x) => x.k === k).map((x): Par => [x.v, x.n])]));
  };
  const todas: Faceta[] = saude ? ['cat', 'setor', 'nivel', 'uf', 'prof', 'est'] : ['cat', 'setor', 'nivel', 'uf'];
  const especialidades = async () => (await db.select({ v: sql<string | null>`unnest(${C.especialidades})`, n: sql<number>`count(*)::int` }).from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(M, eq(M.ibge, A.ibge))
    .where(condicoes(org, f, 'pessoas', 'esp')).groupBy(sql`1`).orderBy(sql`2 desc, 1`)).map((x): Par => [x.v, x.n]);
  const livres = todas.filter((k) => !f[k as 'cat'].length), presas = todas.filter((k) => f[k as 'cat'].length);
  const [a, esp, ...b] = await Promise.all([livres.length ? conta(livres) : new Map<Faceta, Par[]>(), saude ? especialidades() : [], ...presas.map((k) => conta([k], k))]);
  const de = (k: Faceta) => a.get(k) ?? b.find((m) => m.has(k))?.get(k) ?? [];
  return { cat: de('cat'), setor: de('setor'), nivel: de('nivel'), uf: de('uf'), prof: de('prof'), esp, est: de('est') };
}

/** Resumo da base inteira, para o hub. */
export const resumo = (org: string) => guardado(org, ['resumo'], () => contarResumo(org));
async function contarResumo(org: string) {
  const n = sql<number>`count(*)::int`;
  const [e, p] = await Promise.all([db.select({ tipo: A.type, n }).from(A).where(eq(A.orgId, org)).groupBy(A.type),
    db.select({ tipo: A.type, n }).from(C).innerJoin(A, eq(A.id, C.accountId)).where(eq(A.orgId, org)).groupBy(A.type)]);
  return e.map((x) => ({ tipo: x.tipo, empresas: x.n, contatos: p.find((y) => y.tipo === x.tipo)?.n ?? 0 }));
}

/** Números do NEXO HCP: profissionais de saúde de toda a base (mesmo quando trabalham em empresa de outro setor) e estabelecimentos do módulo. */
export const resumoSaude = (org: string) => guardado(org, ['saude'], () => contarSaude(org));
async function contarSaude(org: string) {
  const prof = and(eq(C.orgId, org), isNotNull(C.profissao)), n = sql<number>`count(*)::int`;
  const [[total], profissoes, especialidades, ufs, tipos, [estab]] = await Promise.all([
    db.select({ n, registro: sql<number>`count(${C.registro})::int`, contato: sql<number>`count(*) filter (where coalesce(${C.email}, ${C.phone}, ${A.email}, ${A.telefone}) is not null)::int` }).from(C).innerJoin(A, eq(A.id, C.accountId)).where(prof),
    db.select({ v: C.profissao, n }).from(C).where(prof).groupBy(C.profissao).orderBy(desc(n)),
    db.select({ v: sql<string>`unnest(${C.especialidades})`, n }).from(C).where(prof).groupBy(sql`1`).orderBy(sql`2 desc`, sql`1`).limit(12),
    db.select({ v: UF, n }).from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(M, eq(M.ibge, A.ibge)).where(prof).groupBy(sql`1`).orderBy(sql`2 desc`),
    db.select({ v: A.tipoEstabelecimento, n }).from(A).where(and(eq(A.orgId, org), isNotNull(A.tipoEstabelecimento))).groupBy(A.tipoEstabelecimento).orderBy(desc(n)),
    db.select({ n }).from(A).where(and(eq(A.orgId, org), eq(A.type, 'saude'), ne(A.name, SEM_VINCULO))),
  ]);
  return { ...total, profissoes, especialidades, ufs, tipos, estabelecimentos: estab.n };
}
