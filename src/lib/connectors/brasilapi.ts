import { http } from '../http';

/** Receita Federal via BrasilAPI (dados públicos do CNPJ). */
export type CnpjInfo = {
  cnpj: string; razao_social: string; nome_fantasia: string | null; cnae_fiscal: number; cnae_fiscal_descricao: string;
  codigo_municipio_ibge: number | null; municipio: string; uf: string; descricao_situacao_cadastral: string;
  qsa?: { nome_socio: string; qualificacao_socio: string }[];
};

export async function fetchCnpj(cnpj: string): Promise<CnpjInfo> {
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) throw new Error('CNPJ precisa ter 14 dígitos');
  return http<CnpjInfo>(`https://brasilapi.com.br/api/cnpj/v1/${digits}`);
}
