/** Cadências de prospecção. kind vira o tipo da atividade registrada. */
export const CADENCES = {
  produtor: [
    { d: 0, kind: 'email', label: 'E-mail', text: 'Apresentação curta: crédito sem hipoteca da fazenda, com simulação para o porte e a cultura.' },
    { d: 2, kind: 'ligacao', label: 'Ligação', text: 'Confirmar dor (Moderfrota, garantias) e bem desejado; qualificar área e CAR.' },
    { d: 5, kind: 'email', label: 'Conteúdo', text: 'Enviar o comparativo de esforço em hectares do Módulo 1 para o município.' },
    { d: 9, kind: 'whatsapp', label: 'WhatsApp', text: 'Só com opt-in registrado: convite para conversa com a cooperativa parceira.' },
    { d: 14, kind: 'reuniao', label: 'Reunião', text: 'Visita ou feira com a cooperativa/revenda; levar a proposta de ondas.' },
  ],
  comercial: [
    { d: 0, kind: 'email', label: 'E-mail', text: 'Apresentação curta com um dado do setor da empresa e uma pergunta sobre a prioridade do trimestre.' },
    { d: 3, kind: 'ligacao', label: 'Ligação', text: 'Confirmar quem decide, o orçamento e o prazo; registrar o cargo certo na base.' },
    { d: 7, kind: 'email', label: 'Conteúdo', text: 'Enviar um caso ou estudo do mesmo setor.' },
    { d: 11, kind: 'reuniao', label: 'Reunião', text: 'Demonstração com o decisor e quem vai usar no dia a dia.' },
    { d: 16, kind: 'ligacao', label: 'Follow-up', text: 'Fechar os próximos passos ou combinar quando retomar.' },
  ],
  saude: [
    { d: 0, kind: 'email', label: 'E-mail', text: 'Apresentação curta para a especialidade ou o tipo de unidade, com uma pergunta sobre a rotina de atendimento.' },
    { d: 3, kind: 'ligacao', label: 'Ligação', text: 'Falar com a secretária ou a administração: melhor horário, quem decide e como prefere receber material.' },
    { d: 7, kind: 'email', label: 'Conteúdo', text: 'Enviar material técnico com as referências. Medicamento sob prescrição: só para quem pode prescrever ou dispensar.' },
    { d: 12, kind: 'reuniao', label: 'Visita', text: 'Visita ao consultório ou reunião com o corpo clínico e compras, fora do horário de atendimento.' },
    { d: 18, kind: 'ligacao', label: 'Follow-up', text: 'Tirar dúvidas, combinar o próximo passo ou registrar que não quer mais contato.' },
  ],
  instituicao: [
    { d: 0, kind: 'email', label: 'E-mail', text: 'Estudo regional Agro-Sense do município com maior exposição da carteira.' },
    { d: 3, kind: 'ligacao', label: 'Ligação', text: 'Entender política de crédito, carteira rural e bureaus usados.' },
    { d: 7, kind: 'reuniao', label: 'Reunião', text: 'Demonstração do score por API e desenho do piloto.' },
    { d: 12, kind: 'email', label: 'Proposta', text: 'SaaS + consultas por API + estudos trimestrais.' },
    { d: 20, kind: 'ligacao', label: 'Follow-up', text: 'Ajustes jurídicos/LGPD e cronograma do piloto.' },
  ],
} as const;
export type CadenciaId = keyof typeof CADENCES;
export const NOME_CADENCIA: Record<CadenciaId, string> = { produtor: 'Produtor · Consórcio em Ondas', instituicao: 'Instituição · Agro-Sense', comercial: 'Empresas · Comercial', saude: 'Saúde · Profissionais e estabelecimentos' };
export const cadenciaDe = (tipo: string): CadenciaId => (tipo === 'produtor' || tipo === 'instituicao' || tipo === 'saude' ? tipo : 'comercial');
