import { describe, expect, it } from 'vitest';
import { nivelDoCargo, setorPorCnae, tipoDoSetor } from '@/lib/contatos/classificar';
import { acharCabecalho, celula, lerCsv, mapear, normalizar } from '@/lib/contatos/planilha';
import { CARTEIRA_RETAIL } from '@/lib/demo-retail';
import { MODULOS, moduloDaRota } from '@/lib/modulos';

const ler = (t: string) => { const l = lerCsv(t), h = acharCabecalho(l), m = mapear(l[h]); return l.slice(h + 1).map((x) => normalizar(x, m)); };

describe('módulos', () => {
  it('rota exclusiva troca o módulo; rota comum não', () => {
    expect(moduloDaRota('/mapa')).toBe('agro');
    expect(moduloDaRota('/consorcio/x')).toBe('agro');
    expect(moduloDaRota('/contatos')).toBeNull();
    expect(moduloDaRota('/mapas')).toBeNull();
  });
  it('exemplos de Retail caem na categoria do próprio setor e do módulo', () => {
    for (const c of CARTEIRA_RETAIL) { expect(tipoDoSetor(c.setor)).toBe(c.tipo); expect(MODULOS.retail.tipos).toContain(c.tipo); }
  });
});

describe('planilha de contatos', () => {
  it('lê o formato da planilha do NEXO', () => {
    expect(ler('id,nome,cargo,grupo,setor,regiao,fontes\n7,Ana Teste,"Diretora, Compras",Loja X,Varejo e e-commerce,Sudeste · RJ,linkedin\n8,Beto Teste,,Y,Não classificada,Não informado,hubspot'))
      .toMatchObject([{ id: '7', nome: 'Ana Teste', cargo: 'Diretora, Compras', empresa: 'Loja X', setor: 'Varejo e e-commerce', uf: 'RJ' }, { nome: 'Beto Teste', cargo: undefined, setor: undefined, uf: undefined }]);
  });
  it('lê a exportação do LinkedIn com aviso antes do cabeçalho', () => {
    expect(ler('Notes:\n"When exporting your connection data, some emails are missing"\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nAna,Teste,https://www.linkedin.com/in/ana-teste,ANA@x.com,Loja X,CEO,01 Jan 2026'))
      .toMatchObject([{ nome: 'Ana Teste', email: 'ana@x.com', empresa: 'Loja X', cargo: 'CEO', linkedin: 'https://www.linkedin.com/in/ana-teste' }]);
  });
  it('aceita ponto e vírgula, quebra dentro de aspas e descarta linha sem nome e link inválido', () => {
    expect(ler('Nome;Empresa;LinkedIn\r\nAna;"Loja ""X""\nFilial";javascript:alert(1)\r\n;Loja Z;\r\n')).toEqual([expect.objectContaining({ empresa: 'Loja "X" Filial', linkedin: undefined }), null]);
  });
  it('exportação não vira fórmula no Excel', () => {
    expect(celula('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(celula('+55 11 90000-0000')).toBe('+55 11 90000-0000');
    expect(celula(null)).toBe('');
  });
});

describe('classificação', () => {
  it.each([['Sócio-diretor', 'c-level'], ['CEO & Founder', 'c-level'], ['Vice-presidente Comercial', 'diretoria'], ['Diretora de Marketing', 'diretoria'], ['Head of Growth', 'diretoria'], ['Gerente de Compras', 'gerencia'],
    ['Coordenadora de RH', 'coordenacao'], ['Assistente da Diretoria', 'analista'], ['Product Owner', 'analista'], ['Director', 'diretoria'], ['Engenheiro', 'analista'], ['', 'sem-cargo']])('%s → %s', (c, n) => expect(nivelDoCargo(c)).toBe(n));
  it('setor pela CNAE', () => {
    expect(setorPorCnae('4711302')).toBe('Varejo e e-commerce');
    expect(setorPorCnae('0115600')).toBe('Produção rural');
    expect(setorPorCnae(null)).toBeNull();
    expect(tipoDoSetor('Telecom')).toBe('outros');
  });
});
