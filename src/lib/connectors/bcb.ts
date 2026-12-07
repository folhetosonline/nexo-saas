import { http } from '../http';
import { normalize } from '../engines/score';
import type { IndexValue, Muni } from './types';

/**
 * SGS 21148: inadimplência PF, crédito rural total (%). 21136: PJ, crédito rural total.
 * É série nacional: serve de linha de base; o ajuste por UF vem do SCR.data (lote mensal) quando importado.
 */
export async function inadimplenciaRural(): Promise<{ pf: number; pj: number; data: string }> {
  const get = (s: number) => http<{ data: string; valor: string }[]>(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${s}/dados/ultimos/1?formato=json`);
  const [pf, pj] = await Promise.all([get(21148), get(21136)]);
  return { pf: Number(pf[0].valor), pj: Number(pj[0].valor), data: pf[0].data };
}

/** SICOR (Matriz de Dados do Crédito Rural) via Olinda: valor contratado no município no ano. */
export async function creditoRuralMunicipio(m: Muni, ano: number) {
  const base = 'https://olinda.bcb.gov.br/olinda/servico/SICOR/versao/v2/odata/CusteioInvestimentoComercialIndustrialSemFiltros';
  const filter = encodeURIComponent(`cdMunicipio eq '${m.ibge}' and AnoEmissao eq '${ano}'`);
  const r = await http<{ value: { VlCusteio?: number; VlInvestimento?: number; VlComercializacao?: number; VlIndustrializacao?: number }[] }>(
    `${base}?$format=json&$top=10000&$filter=${filter}`, { timeoutMs: 45000 },
  );
  const total = r.value.reduce((s, x) => s + (x.VlCusteio ?? 0) + (x.VlInvestimento ?? 0) + (x.VlComercializacao ?? 0) + (x.VlIndustrializacao ?? 0), 0);
  return { ano, total, linhas: r.value.length };
}

export async function indicesBcb(m: Muni, valorProducao: number | null): Promise<IndexValue[]> {
  const out: IndexValue[] = [];
  const inad = await inadimplenciaRural();
  // 0% → 100 pontos, 8% ou mais → 0 pontos
  out.push({ dimension: 'inad', value: normalize((inad.pf + inad.pj) / 2, 0, 8, true), raw: inad, source: 'BCB SGS 21148/21136', refDate: inad.data });
  const ano = new Date().getFullYear() - 1;
  try {
    const c = await creditoRuralMunicipio(m, ano);
    if (valorProducao && valorProducao > 0) {
      const ratio = c.total / (valorProducao * 1000); // PAM vem em mil reais
      out.push({ dimension: 'endiv', value: normalize(ratio, 0.2, 1.5, true), raw: { ...c, valorProducao, ratio }, source: 'BCB SICOR + IBGE PAM', refDate: String(ano) });
    }
  } catch (e) {
    console.warn('SICOR indisponível', m.ibge, (e as Error).message);
  }
  return out;
}
