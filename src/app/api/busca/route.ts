import { and, eq, ilike, inArray, or, sql, gte, type SQL } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db, schema } from '@/db';
import { MODULOS } from '@/lib/modulos';
import { getSession } from '@/lib/auth';
import { fetchCnpj } from '@/lib/connectors/brasilapi';
import { FARMS, FIELDS } from '@/features/geo/lib/data';
import { CLASSES, classesPorTermo } from '@/lib/sat/mapbiomas-classes';

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Busca única do mapa e do ⌘K: CNPJ, nome do produtor ou instituição, fazenda, talhão, município ou cultura.
 * Filtros: tipo, cultura (classe MapBiomas), UF e área mínima. CNPJ fora da carteira é consultado na Receita (BrasilAPI).
 */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const q = (p.get('q') ?? '').trim(), digits = q.replace(/\D/g, '');
  const tipo = p.get('tipo'), uf = p.get('uf'), areaMin = Number(p.get('areaMin') ?? 0);
  const cultura = (p.get('cultura') ?? '').split(',').map(Number).filter((n) => CLASSES[n]);

  // o mapa é do NEXO Agro: a busca não traz varejo e indústria da base única
  const conds: SQL[] = [eq(schema.accounts.orgId, s.org), inArray(schema.accounts.type, [...MODULOS.agro.tipos])];
  if (tipo === 'produtor' || tipo === 'instituicao') conds.push(eq(schema.accounts.type, tipo));
  if (uf) conds.push(eq(schema.municipalities.uf, uf.toUpperCase()));
  if (areaMin > 0) conds.push(gte(schema.accounts.areaHa, areaMin));
  const termoCultura = classesPorTermo(q);
  if (q) {
    const like = `%${q}%`;
    const alts: SQL[] = [ilike(schema.accounts.name, like), ilike(schema.municipalities.name, like), ilike(schema.accounts.culture, like)];
    if (digits.length >= 4) alts.push(sql`regexp_replace(coalesce(${schema.accounts.cnpj}, ''), '\\D', '', 'g') like ${'%' + digits + '%'}`);
    for (const c of termoCultura) for (const b of [c.nome.split(' ')[0], ...c.busca]) alts.push(ilike(schema.accounts.culture, `%${b}%`));
    conds.push(or(...alts)!);
  }
  if (cultura.length) {
    const alts: SQL[] = [];
    for (const id of cultura) {
      alts.push(sql`${schema.accounts.enrichment}->'uso' @> ${JSON.stringify([id])}::jsonb`);
      for (const b of [CLASSES[id].nome.split(' ')[0], ...CLASSES[id].busca.slice(0, 3)]) alts.push(ilike(schema.accounts.culture, `%${b}%`));
    }
    conds.push(or(...alts)!);
  }
  const contas = await db.select({ id: schema.accounts.id, name: schema.accounts.name, cnpj: schema.accounts.cnpj, type: schema.accounts.type, culture: schema.accounts.culture, areaHa: schema.accounts.areaHa, municipio: schema.municipalities.name, uf: schema.municipalities.uf, isSample: schema.accounts.isSample })
    .from(schema.accounts).leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge)).where(and(...conds)).limit(30);

  const t = sem(q);
  const fazendas = q ? FARMS.filter((f) => sem(`${f.name} ${f.city} ${f.nexoAccount}`).includes(t) || FIELDS.some((x) => x.farmId === f.id && termoCultura.some((c) => sem(c.nome).startsWith(sem(x.crop))))).map((f) => ({ id: f.id, name: f.name, city: f.city, center: f.center })) : [];
  const talhoes = q ? FIELDS.filter((f) => sem(`${f.name} ${f.id} ${f.variety} ${f.crop}`).includes(t)).slice(0, 12).map((f) => ({ id: f.id, name: f.name, farmId: f.farmId, ha: f.ha, crop: f.crop, variety: f.variety })) : [];

  let receita: null | { cnpj: string; razao: string; fantasia: string | null; cnae: string; municipio: string; uf: string; situacao: string; ibge: number | null } = null, receitaErro: string | null = null;
  if (digits.length === 14 && !contas.some((c) => c.cnpj?.replace(/\D/g, '') === digits)) {
    try {
      const r = await fetchCnpj(digits);
      receita = { cnpj: r.cnpj, razao: r.razao_social, fantasia: r.nome_fantasia, cnae: r.cnae_fiscal_descricao, municipio: r.municipio, uf: r.uf, situacao: r.descricao_situacao_cadastral, ibge: r.codigo_municipio_ibge };
    } catch (e) { receitaErro = e instanceof Error ? e.message : String(e); }
  }
  return NextResponse.json({ contas, fazendas, talhoes, culturas: termoCultura.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, grupo: c.grupo })), receita, receitaErro });
}
