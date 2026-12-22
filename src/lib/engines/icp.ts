/** ICP da planilha NEXO: 200–3.000 ha, grãos/fibras/cana/pecuária, CO/Sul/SE/Matopiba, CAR regular. */
export const UF_FOCO = ['MT', 'GO', 'MS', 'DF', 'PR', 'RS', 'SC', 'SP', 'MG', 'BA', 'MA', 'TO', 'PI'];
export const CULTURAS_FOCO = ['soja', 'milho', 'algodão', 'algodao', 'cana', 'pecuária', 'pecuaria', 'bovino'];
/** CNAEs de produção agro relevantes (Receita Federal). */
export const CNAE_AGRO = ['0111', '0112', '0113', '0115', '0119', '0151', '0161', '0163'];

/** O ICP da planilha só cobre produtor e instituição; as outras categorias ficam sem nota (null), não com uma nota inventada. */
export const temIcp = <T extends { type: string }>(a: T): a is T & { type: 'produtor' | 'instituicao' } => a.type === 'produtor' || a.type === 'instituicao';

export function icpFit(a: { type: 'produtor' | 'instituicao'; areaHa?: number | null; culture?: string | null; uf?: string | null; carStatus?: string | null; ruralPortfolioMi?: number | null }, regional: number | null) {
  const r = regional ?? 50;
  if (a.type === 'instituicao') return Math.round(40 + Math.min(40, (a.ruralPortfolioMi ?? 0) / 60) + 0.2 * r);
  const ha = a.areaHa ?? 0;
  const cult = (a.culture ?? '').toLowerCase();
  return Math.round(
    (ha >= 200 && ha <= 3000 ? 30 : ha > 0 ? 10 : 0) +
    (CULTURAS_FOCO.some((c) => cult.includes(c)) ? 20 : 0) +
    (a.uf && UF_FOCO.includes(a.uf) ? 15 : 0) +
    (a.carStatus === 'ativo' ? 15 : 0) +
    0.2 * r,
  );
}
