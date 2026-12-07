import { http } from '../http';
import { normalize } from '../engines/score';
import type { IndexValue, Muni } from './types';

/** Tribunais estaduais por UF (alias da API pública DataJud). */
const TJ: Record<string, string> = {
  AC: 'tjac', AL: 'tjal', AM: 'tjam', AP: 'tjap', BA: 'tjba', CE: 'tjce', DF: 'tjdft', ES: 'tjes', GO: 'tjgo', MA: 'tjma',
  MG: 'tjmg', MS: 'tjms', MT: 'tjmt', PA: 'tjpa', PB: 'tjpb', PE: 'tjpe', PI: 'tjpi', PR: 'tjpr', RJ: 'tjrj', RN: 'tjrn',
  RO: 'tjro', RR: 'tjrr', RS: 'tjrs', SC: 'tjsc', SE: 'tjse', SP: 'tjsp', TO: 'tjto',
};
/** Classes TPU: 129 = Recuperação Judicial; 12154 = Execução de Título Extrajudicial. */
const CLASSES = [129, 12154];

/**
 * A API pública não expõe nomes de partes: contamos processos por classe e comarca (código IBGE do órgão julgador)
 * nos últimos 12 meses. Exige DATAJUD_API_KEY (chave pública divulgada pelo CNJ, que pode ser trocada).
 */
export async function indiceJuridico(m: Muni): Promise<IndexValue | null> {
  const key = process.env.DATAJUD_API_KEY;
  const tj = TJ[m.uf];
  if (!key || !tj) return null;
  const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const r = await http<{ hits: { total: { value: number } } }>(`https://api-publica.datajud.cnj.jus.br/api_publica_${tj}/_search`, {
    method: 'POST',
    headers: { Authorization: `APIKey ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      size: 0, track_total_hits: true,
      query: { bool: { must: [
        { terms: { 'classe.codigo': CLASSES } },
        { term: { 'orgaoJulgador.codigoMunicipioIBGE': m.ibge } },
        { range: { dataAjuizamento: { gte: since } } },
      ] } },
    }),
  });
  const n = r.hits.total.value;
  return { dimension: 'jur', value: normalize(n, 0, 120, true), raw: { processos12m: n, classes: CLASSES, tribunal: tj }, source: 'DataJud (CNJ)', refDate: since };
}
