/** Carteira FICTÍCIA do módulo Retail e Indústria: todo nome leva "(exemplo)" e os e-mails usam o domínio reservado .invalid. */
type Etapa = 'pesquisa' | 'qualificada' | 'proposta' | 'ganha' | 'perdida';
export type ContaRetail = { nome: string; tipo: 'varejo' | 'industria'; setor: string; uf: string; etapa: Etapa; valor: number; nota: string; contatos: [nome: string, cargo: string][] };
const V = 'Varejo e e-commerce', B = 'Bens de consumo e alimentos', M = 'Indústria e manufatura';

export const CARTEIRA_RETAIL: ContaRetail[] = [
  { nome: 'Supermercados Vila Aurora', tipo: 'varejo', setor: V, uf: 'SP', etapa: 'proposta', valor: 180000, nota: 'Rede regional de supermercados avaliando novos fornecedores.', contatos: [['Helena Bastos', 'Diretora Comercial'], ['Ivo Sampaio', 'Gerente de Compras']] },
  { nome: 'Atacado Serra Clara', tipo: 'varejo', setor: V, uf: 'MG', etapa: 'qualificada', valor: 95000, nota: 'Atacarejo com expansão prevista para o interior.', contatos: [['Dário Fontes', 'Sócio'], ['Lívia Queiroz', 'Coordenadora de Marketing']] },
  { nome: 'Farmácias Bem Perto', tipo: 'varejo', setor: V, uf: 'PR', etapa: 'pesquisa', valor: 0, nota: 'Rede de farmácias de bairro.', contatos: [['Caio Meireles', 'Gerente de Operações']] },
  { nome: 'Casa & Obra Horizonte', tipo: 'varejo', setor: V, uf: 'GO', etapa: 'qualificada', valor: 62000, nota: 'Materiais de construção com loja física e on-line.', contatos: [['Renata Lobo', 'Head de E-commerce'], ['Otávio Reis', 'Diretor Financeiro']] },
  { nome: 'Moda Litoral', tipo: 'varejo', setor: V, uf: 'SC', etapa: 'ganha', valor: 48000, nota: 'Rede de vestuário, contrato assinado.', contatos: [['Bianca Torres', 'CEO']] },
  { nome: 'Eletro Capital', tipo: 'varejo', setor: V, uf: 'DF', etapa: 'perdida', valor: 70000, nota: 'Adiou o projeto por orçamento.', contatos: [['Gustavo Pires', 'Gerente de Trade Marketing']] },
  { nome: 'Laticínios Campo Belo', tipo: 'industria', setor: B, uf: 'MG', etapa: 'proposta', valor: 240000, nota: 'Fabricante de laticínios com distribuição no Sudeste.', contatos: [['Sônia Prates', 'Diretora Industrial'], ['Marcelo Viana', 'Gerente de Vendas']] },
  { nome: 'Bebidas Rio Doce', tipo: 'industria', setor: B, uf: 'ES', etapa: 'qualificada', valor: 130000, nota: 'Indústria de bebidas buscando novos canais de venda.', contatos: [['Paula Rezende', 'CMO'], ['Igor Dantas', 'Analista de Inteligência de Mercado']] },
  { nome: 'Massas Dona Lena', tipo: 'industria', setor: B, uf: 'RS', etapa: 'pesquisa', valor: 0, nota: 'Fabricante de massas e biscoitos.', contatos: [['Fábio Kern', 'Gerente de Suprimentos']] },
  { nome: 'Embalagens Nova Era', tipo: 'industria', setor: M, uf: 'SP', etapa: 'proposta', valor: 210000, nota: 'Embalagens plásticas para alimentos.', contatos: [['Teresa Camargo', 'Presidente'], ['Nilo Barreto', 'Supervisor de Produção']] },
  { nome: 'Metalúrgica Três Pontes', tipo: 'industria', setor: M, uf: 'SP', etapa: 'qualificada', valor: 88000, nota: 'Peças estampadas para linha branca.', contatos: [['Vera Lins', 'Coordenadora de Qualidade']] },
  { nome: 'Têxtil Vale do Sol', tipo: 'industria', setor: M, uf: 'CE', etapa: 'pesquisa', valor: 0, nota: 'Tecelagem e confecção para grandes redes.', contatos: [['Jonas Freire', 'Diretor de Operações'], ['Amanda Sales', 'Assistente Comercial']] },
];
export const emailExemplo = (nome: string) => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '.') + '@exemplo.invalid';
