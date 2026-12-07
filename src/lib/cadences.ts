/** Cadências de prospecção. kind vira o tipo da atividade registrada. */
export const CADENCES = {
  produtor: [
    { d: 0, kind: 'email', label: 'E-mail', text: 'Apresentação curta: crédito sem hipoteca da fazenda, com simulação para o porte e a cultura.' },
    { d: 2, kind: 'ligacao', label: 'Ligação', text: 'Confirmar dor (Moderfrota, garantias) e bem desejado; qualificar área e CAR.' },
    { d: 5, kind: 'email', label: 'Conteúdo', text: 'Enviar o comparativo de esforço em hectares do Módulo 1 para o município.' },
    { d: 9, kind: 'whatsapp', label: 'WhatsApp', text: 'Só com opt-in registrado: convite para conversa com a cooperativa parceira.' },
    { d: 14, kind: 'reuniao', label: 'Reunião', text: 'Visita ou feira com a cooperativa/revenda; levar a proposta de ondas.' },
  ],
  instituicao: [
    { d: 0, kind: 'email', label: 'E-mail', text: 'Estudo regional Agro-Sense do município com maior exposição da carteira.' },
    { d: 3, kind: 'ligacao', label: 'Ligação', text: 'Entender política de crédito, carteira rural e bureaus usados.' },
    { d: 7, kind: 'reuniao', label: 'Reunião', text: 'Demonstração do score por API e desenho do piloto.' },
    { d: 12, kind: 'email', label: 'Proposta', text: 'SaaS + consultas por API + estudos trimestrais.' },
    { d: 20, kind: 'ligacao', label: 'Follow-up', text: 'Ajustes jurídicos/LGPD e cronograma do piloto.' },
  ],
} as const;
