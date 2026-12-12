/**
 * Dados REAIS do Censo Agropecuário 2017 (IBGE, SIDRA tabela 6754: estabelecimentos por grupos de área total),
 * classificados em pequeno, médio e grande pelo módulo fiscal de cada município (INCRA, Índices Básicos 2013).
 * Pequeno: até 4 módulos fiscais; médio: de 4 a 15; grande: acima de 15 (Lei 8.629/1993).
 * Como o IBGE publica faixas em hectares, um grupo que cruza o limite de 4 ou 15 módulos é dividido em proporção linear
 * dentro da faixa. Produtores sem área (por exemplo apicultores e extrativistas) ficam em coluna própria.
 * Totais conferidos com o total do Censo: 5.073.324 estabelecimentos (Fernando de Noronha não tem módulo fiscal e fica de fora da divisão).
 * Gerado em 12/12/2026 a partir das duas fontes oficiais.
 */
export const FONTE_CENSO = {
  nome: 'IBGE, Censo Agropecuário 2017 (tabela 6754) + INCRA, módulo fiscal por município',
  url: 'https://sidra.ibge.gov.br/tabela/6754',
  urlMf: 'https://www.gov.br/incra/pt-br/acesso-a-informacao/indices_basicos_2013_por_municipio.pdf',
  geradoEm: '2026-12-12T04:20:00Z',
};

// UF: pequeno, médio, grande, sem área, total de estabelecimentos, municípios
const RAW = `RO:84285,5357,1490,306,91438,52 AC:34683,1980,422,271,37356,22 AM:75583,1867,391,3119,80959,62 RR:15293,894,442,218,16846,15 PA:261314,12040,4219,4126,281699,144 AP:7726,433,157,191,8507,16 TO:53378,6912,2749,769,63808,139 MA:194120,6445,1711,17489,219765,217 PI:231560,4536,1176,8329,245601,224 CE:364656,5072,989,23613,394330,184 RN:59536,2590,767,559,63452,167 PB:157615,3160,881,1562,163218,223 PE:275059,3502,866,2251,281688,185 AL:95858,1322,606,756,98542,102 SE:90797,1557,388,533,93275,75 BA:733573,17527,5721,6026,762848,416 MG:548899,43881,12524,2253,607557,853 ES:100420,5610,1356,628,108014,78 RJ:58438,4906,1747,133,65224,91 SP:157334,20426,10088,772,188620,640 PR:269209,24177,10835,933,305154,399 SC:167422,11678,3389,577,183066,295 RS:323655,27436,13102,901,365094,497 MS:52062,8877,10023,202,71164,79 MT:98912,10792,8729,246,118679,141 GO:119467,22037,10402,268,152174,246 DF:3996,693,551,6,5246,1`;

export type LinhaCenso = { uf: string; pequeno: number; medio: number; grande: number; semArea: number; total: number; municipios: number };
export const CENSO_UF: LinhaCenso[] = RAW.split(' ').map((s) => {
  const [uf, r] = s.split(':'); const [pequeno, medio, grande, semArea, total, municipios] = r.split(',').map(Number);
  return { uf, pequeno, medio, grande, semArea, total, municipios };
}).sort((a, b) => b.total - a.total);

export const CENSO_BRASIL = CENSO_UF.reduce((a, x) => ({ pequeno: a.pequeno + x.pequeno, medio: a.medio + x.medio, grande: a.grande + x.grande, semArea: a.semArea + x.semArea, total: a.total + x.total }),
  { pequeno: 0, medio: 0, grande: 0, semArea: 0, total: 0 });
