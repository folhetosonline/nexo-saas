import type { TipoConta } from '../modulos';

/** Setores usados na base (os mesmos nomes da planilha de contatos do NEXO). */
export const SETORES = [
  'Produção rural', 'Agro e insumos', 'Varejo e e-commerce', 'Bens de consumo e alimentos', 'Indústria e manufatura', 'Finanças e seguros',
  'Logística e transportes', 'Tecnologia e dados', 'Telecom', 'Consultoria e serviços B2B', 'Mídia e publicidade', 'Saúde e farmacêutica',
  'Energia e utilities', 'Imobiliário e construção', 'Educação', 'Setor público e associações', 'Facilities e apoio a edifícios',
] as const;

const TIPO_DO_SETOR: Record<string, TipoConta> = {
  'produção rural': 'produtor', 'agro e insumos': 'agroempresa', 'finanças e seguros': 'instituicao',
  'varejo e e-commerce': 'varejo', 'bens de consumo e alimentos': 'industria', 'indústria e manufatura': 'industria',
  'saúde e farmacêutica': 'saude',
};
export const tipoDoSetor = (setor: string | null | undefined): TipoConta => TIPO_DO_SETOR[(setor ?? '').trim().toLowerCase()] ?? 'outros';

/** Setor pela divisão da CNAE (2 primeiros dígitos). Só onde a correspondência é direta. */
export function setorPorCnae(cnae: string | null | undefined): string | null {
  const d = Number((cnae ?? '').replace(/\D/g, '').padStart(7, '0').slice(0, 2));
  if (!d) return null;
  if (d <= 3) return 'Produção rural';
  if (d >= 10 && d <= 12) return 'Bens de consumo e alimentos';
  if (d === 21) return 'Saúde e farmacêutica';
  if (d >= 13 && d <= 33) return 'Indústria e manufatura';
  if (d === 35) return 'Energia e utilities';
  if (d >= 41 && d <= 43 || d === 68) return 'Imobiliário e construção';
  if (d >= 45 && d <= 47) return 'Varejo e e-commerce';
  if (d >= 49 && d <= 53) return 'Logística e transportes';
  if (d === 61) return 'Telecom';
  if (d === 62 || d === 63) return 'Tecnologia e dados';
  if (d >= 64 && d <= 66) return 'Finanças e seguros';
  if (d === 85) return 'Educação';
  if (d >= 86 && d <= 88) return 'Saúde e farmacêutica';
  return null;
}

/** Nível do cargo, na ordem em que as regras são testadas (regex do Postgres e do JS: por isso sem \b nem \m aqui). */
export const NIVEIS = [
  ['analista', 'Analistas e outros'], ['c-level', 'Sócios e C-level'], ['diretoria', 'Diretoria'], ['gerencia', 'Gerência'], ['coordenacao', 'Coordenação'], ['sem-cargo', 'Sem cargo informado'],
] as const;
export type Nivel = (typeof NIVEIS)[number][0];
const P = (alts: string) => `(^|[^[:alpha:]])(${alts})([^[:alpha:]]|$)`;
export const REGRAS_NIVEL: [Nivel, string][] = [
  ['analista', P('product owner|assistente|assistant|assessora?|estagi[aá]ri[oa]|intern')],
  ['diretoria', P('vp|vice')],
  ['c-level', P('ceo|cfo|cto|coo|cmo|cio|chro|cro|cso|cdo|cbo|cco|chief|presidente?|president|founder|co-?founder|cofundadora?|fundadora?|s[oó]ci[oa]s?|propriet[aá]ri[oa]|owner|partner|don[oa]')],
  ['diretoria', P('diretora?|director|head|superintendente|diretor[(]a[)]')],
  ['gerencia', P('gerente|manager|supervisora?')],
  ['coordenacao', P('coordenadora?|coordinator|l[ií]der|lead')],
];
/** Mesma regra em JS (usada nos testes e na prévia da importação). */
export function nivelDoCargo(cargo: string | null | undefined): Nivel {
  if (!cargo?.trim()) return 'sem-cargo';
  for (const [n, re] of REGRAS_NIVEL) if (new RegExp(re.replaceAll('[:alpha:]', 'a-zà-öø-ÿ'), 'i').test(cargo)) return n;
  return 'analista';
}
