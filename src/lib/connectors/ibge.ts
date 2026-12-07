import { http } from '../http';

export async function fetchMunicipio(ibge: number) {
  const m = await http<{ id: number; nome: string; microrregiao?: { mesorregiao: { UF: { sigla: string } } }; 'regiao-imediata'?: { 'regiao-intermediaria': { UF: { sigla: string } } } }>(
    `https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${ibge}`,
  );
  const uf = m.microrregiao?.mesorregiao.UF.sigla ?? m['regiao-imediata']?.['regiao-intermediaria'].UF.sigla ?? '';
  return { ibge: m.id, name: m.nome, uf };
}

/** IBGE PAM (SIDRA tabela 5457): área colhida (v/216) e valor da produção (v/215) de soja (c782/40124). */
export async function fetchPamSoja(ibge: number) {
  const rows = await http<Record<string, string>[]>(
    `https://apisidra.ibge.gov.br/values/t/5457/n6/${ibge}/v/215,216/p/last/c782/40124`,
  );
  const out: Record<string, number | string> = {};
  for (const r of rows.slice(1)) out[r['D2N'] ?? r['D3N']] = Number(r.V) || 0;
  return { ano: rows[1]?.['D4N'] ?? rows[1]?.['D3N'] ?? '', valores: out };
}
