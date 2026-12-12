/** Objetivos da IA de vendas (módulo sem dependências, usado também no navegador). */
export type Objetivo = 'primeiro' | 'simulacao' | 'reativar' | 'onda';
export const OBJETIVOS: Record<Objetivo, string> = {
  primeiro: 'Primeiro contato: apresentar o Consórcio em Ondas',
  simulacao: 'Convidar para uma simulação personalizada',
  reativar: 'Reativar quem não respondeu',
  onda: 'Próxima onda para quem já é cliente',
};
