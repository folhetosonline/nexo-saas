import type { ModuloId } from '../modulos';
import type { Passo } from './canais';

/** Réguas prontas. Textos usam {{variáveis}} preenchidas por contato. */
export const REGUAS: { id: string; nome: string; descricao: string; publico: 'produtor' | 'instituicao' | ''; /** sem módulo = aparece em todos */ modulo?: ModuloId; passos: Passo[] }[] = [
  {
    id: 'produtor-omni', nome: 'Produtor · Consórcio em Ondas (omnicanal)', publico: 'produtor', modulo: 'agro',
    descricao: 'Abre no WhatsApp com quem deu opt-in, reforça por RCS e e-mail, aquece no LinkedIn e fecha com o agente.',
    passos: [
      { id: 'p1', dia: 0, canal: 'whatsapp', condicao: 'todos', formato: 'midia', midia: 'maquinario', texto: 'Olá, {{primeiro_nome}}! Aqui é {{vendedor}}, da NEXO. Ajudamos produtores de {{municipio}} a trocar máquina e armazenar sem hipotecar a fazenda, com consórcio em ondas. Posso te mandar uma simulação para {{area}} de {{cultura}}?', botoes: 'Quero a simulação\nAgora não' },
      { id: 'p2', dia: 1, canal: 'rcs', condicao: 'sem_resposta', formato: 'carrossel', cards: [
        { titulo: 'Colheitadeira e trator', texto: 'Carta de R$ 1 mi em 100 meses, sem juros compostos e sem hipotecar a fazenda.', midia: 'maquinario', botoes: 'Simular máquina\nFalar com consultor' },
        { titulo: 'Silos e armazém', texto: 'Armazene a safra de {{area}} e venda na melhor hora. Uma onda por safra.', midia: 'silos', botoes: 'Simular silo' },
        { titulo: 'Frota de caminhões', texto: 'Graneleiros para escoar a colheita de {{municipio}}. Garantia no próprio bem.', midia: 'frota', botoes: 'Simular frota' },
      ], titulo: 'Colheitadeira sem hipoteca da fazenda', texto: '{{primeiro_nome}}, uma carta de R$ 1 milhão em 100 meses, sem juros compostos. Uma onda por safra: a parcela não empilha. Toque para ver a simulação da {{empresa}}.', botoes: 'Ver simulação\nFalar com consultor\nNão tenho interesse' },
      { id: 'p3', dia: 3, canal: 'email', condicao: 'sem_resposta', assunto: '{{empresa}}: quanto da margem vai para máquina?', texto: 'Olá, {{primeiro_nome}},\n\nFizemos a conta para {{area}} em {{municipio}}: com o consórcio em ondas, o esforço anual cai para poucos hectares de margem, sem juros compostos e sem dar a fazenda em garantia.\n\nSe fizer sentido, respondo com a simulação completa para a {{empresa}}.\n\n{{vendedor}}\nNEXO\n\nSe não quiser receber estes e-mails, é só clicar em descadastrar abaixo.' },
      { id: 'p4', dia: 4, canal: 'li_comentario', condicao: 'todos', texto: 'Ótimo ponto sobre a safra em {{municipio}}, {{primeiro_nome}}. A janela de plantio deste ano está exigindo muito planejamento de máquinas.' },
      { id: 'p5', dia: 6, canal: 'li_convite', condicao: 'nao_conectado', texto: '{{primeiro_nome}}, acompanho a {{cultura}} em {{municipio}} e trabalho com crédito para produtor sem hipoteca da fazenda. Vamos nos conectar?' },
      { id: 'p6', dia: 10, canal: 'li_messenger', condicao: 'conectado', texto: 'Obrigado por aceitar, {{primeiro_nome}}! Montei uma simulação de consórcio em ondas para {{area}}. Posso te mandar por aqui ou prefere WhatsApp?' },
      { id: 'p7', dia: 14, canal: 'li_inmail', condicao: 'nao_conectado', assunto: '{{empresa}}: máquina nova sem hipotecar a fazenda', texto: '{{primeiro_nome}}, tentei contato por outros canais. Em uma frase: consórcio em ondas, uma carta por safra, sem juros compostos. Se fizer sentido, 20 minutos esta semana?' },
    ],
  },
  {
    id: 'instituicao-li', nome: 'Instituição · Agro-Sense (LinkedIn primeiro)', publico: 'instituicao', modulo: 'agro',
    descricao: 'Post com o estudo regional, comentário e convite para quem decide crédito, InMail para quem não aceitar e e-mail com o estudo.',
    passos: [
      { id: 'i1', dia: 0, canal: 'li_post', condicao: 'todos', texto: 'Onde está o risco da carteira rural em 2027? Cruzamos satélite (NDVI), clima, endividamento e processos de 11 municípios do Centro-Oeste e do Matopiba. O resultado: inadimplência e vigor da lavoura andam juntos 6 meses antes do balanço. Estudo completo nos comentários. #agro #credito' },
      { id: 'i2', dia: 1, canal: 'li_comentario', condicao: 'todos', texto: '{{primeiro_nome}}, ótima análise. Temos visto o mesmo em {{municipio}}: o satélite antecipa o que o balanço só mostra meses depois.' },
      { id: 'i3', dia: 2, canal: 'li_convite', condicao: 'nao_conectado', texto: '{{primeiro_nome}}, publiquei um estudo sobre risco da carteira rural por município, com satélite e dados do BCB. Acho que conversa com o trabalho da {{empresa}}. Vamos nos conectar?' },
      { id: 'i4', dia: 6, canal: 'li_messenger', condicao: 'conectado', texto: 'Obrigado pela conexão, {{primeiro_nome}}. Posso te mandar o recorte do estudo para os municípios onde a {{empresa}} tem mais exposição?' },
      { id: 'i5', dia: 8, canal: 'li_inmail', condicao: 'nao_conectado', assunto: 'Score de risco por município para a {{empresa}}', texto: '{{primeiro_nome}}, fizemos o Agro-Sense para a região de {{municipio}}: satélite, clima, endividamento e jurídico num score que sai por API. Faz sentido uma demonstração de 20 minutos?' },
      { id: 'i6', dia: 10, canal: 'email', condicao: 'sem_resposta', assunto: 'Estudo Agro-Sense · {{municipio}}', texto: 'Olá, {{primeiro_nome}},\n\nSegue o estudo regional com os indicadores de {{municipio}}/{{uf}} e a metodologia do score.\n\nSe quiser, mostro em 20 minutos como ele entra na política de crédito da {{empresa}}.\n\n{{vendedor}} · NEXO\n\nPara não receber mais, use o link de descadastro abaixo.' },
    ],
  },
  {
    id: 'retail-decisor', nome: 'Varejo e Indústria · Decisor (e-mail primeiro)', publico: '', modulo: 'retail',
    descricao: 'E-mail curto, convite no LinkedIn e retomada por mensagem com quem aceitar.',
    passos: [
      { id: 'r1', dia: 0, canal: 'email', condicao: 'todos', assunto: '{{empresa}}: uma pergunta rápida', texto: 'Olá, {{primeiro_nome}},\n\nSou {{vendedor}}, da NEXO. Trabalhamos com inteligência comercial para varejo e indústria: reunimos numa base só as empresas, os decisores e os sinais de mercado de cada setor.\n\nVocê é a pessoa certa na {{empresa}} para falar sobre isso?\n\n{{vendedor}}\nNEXO\n\nPara não receber mais, use o link de descadastro abaixo.' },
      { id: 'r2', dia: 2, canal: 'li_convite', condicao: 'nao_conectado', texto: '{{primeiro_nome}}, trabalho com inteligência comercial para varejo e indústria e acompanho a {{empresa}}. Vamos nos conectar?' },
      { id: 'r3', dia: 6, canal: 'li_messenger', condicao: 'conectado', texto: 'Obrigado pela conexão, {{primeiro_nome}}. Faz sentido uma conversa de 20 minutos sobre como a {{empresa}} encontra novos clientes hoje?' },
      { id: 'r4', dia: 9, canal: 'email', condicao: 'sem_resposta', assunto: 'Re: {{empresa}}', texto: 'Olá, {{primeiro_nome}},\n\nRetomo só para saber se o assunto cabe agora ou se é melhor eu voltar no próximo trimestre.\n\n{{vendedor}}\nNEXO\n\nPara não receber mais, use o link de descadastro abaixo.' },
    ],
  },
  {
    id: 'hcp-decisor', nome: 'Saúde · Profissional ou unidade (e-mail primeiro)', publico: '', modulo: 'hcp',
    descricao: 'E-mail curto, convite no LinkedIn e retomada com quem não respondeu. Sem falar de medicamento.',
    passos: [
      { id: 'h1', dia: 0, canal: 'email', condicao: 'todos', assunto: '{{primeiro_nome}}, uma pergunta rápida', texto: 'Olá, {{primeiro_nome}},\n\nSou {{vendedor}}, da NEXO. Falo com profissionais e unidades de saúde para entender como escolhem fornecedores e parceiros.\n\nVocê é a pessoa certa para essa conversa, ou prefere me indicar alguém da administração?\n\n{{vendedor}}\nNEXO\n\nPara não receber mais, use o link de descadastro abaixo.' },
      { id: 'h2', dia: 3, canal: 'li_convite', condicao: 'nao_conectado', texto: '{{primeiro_nome}}, trabalho com profissionais e unidades de saúde e gostaria de acompanhar o seu trabalho. Vamos nos conectar?' },
      { id: 'h3', dia: 7, canal: 'li_messenger', condicao: 'conectado', texto: 'Obrigado pela conexão, {{primeiro_nome}}. Qual é o melhor horário para uma conversa de 15 minutos, fora do atendimento?' },
      { id: 'h4', dia: 12, canal: 'email', condicao: 'sem_resposta', assunto: 'Re: uma pergunta rápida', texto: 'Olá, {{primeiro_nome}},\n\nRetomo só para saber se o assunto cabe agora ou se é melhor eu voltar em outro momento.\n\n{{vendedor}}\nNEXO\n\nPara não receber mais, use o link de descadastro abaixo.' },
    ],
  },
  ...(['cdp', 'encarte'] as const).map((modulo) => ({
    id: `${modulo}-ofertas`, nome: 'Consumidor · Ofertas da semana (WhatsApp, RCS e e-mail)', publico: '' as const, modulo,
    descricao: 'Começa no WhatsApp, reforça por RCS (com SMS de reserva) e fecha no e-mail. Cada canal só vai para quem autorizou.',
    passos: [
      { id: 'c1', dia: 0, canal: 'whatsapp', condicao: 'todos', formato: 'texto', texto: 'Olá, {{primeiro_nome}}! As ofertas da semana já estão no ar. Toque para ver os preços, pegar o seu cupom e achar a loja mais perto. Para sair da lista, responda PARE.', botoes: 'Quero ver\nAgora não' },
      { id: 'c2', dia: 2, canal: 'rcs', condicao: 'sem_resposta', formato: 'texto', titulo: 'Seu cupom ainda está valendo', texto: '{{primeiro_nome}}, o encarte da semana termina logo. Veja as ofertas e use o cupom na loja. Para sair, responda PARE.', botoes: 'Ver ofertas\nAgora não' },
      { id: 'c3', dia: 4, canal: 'email', condicao: 'sem_resposta', assunto: '{{primeiro_nome}}, últimos dias das ofertas', texto: 'Olá, {{primeiro_nome}},\n\nSeparamos as ofertas da semana e um cupom para você usar na loja mais perto.\n\nAté logo!\n\nPara não receber mais, use o link de descadastro abaixo.' },
    ] satisfies Passo[],
  })),
  { id: 'vazia', nome: 'Régua em branco', publico: '', descricao: 'Comece do zero.', passos: [] },
];

/** Texto de partida de um passo novo de WhatsApp: sem ele o passo nasce vazio e não dá para testar. */
export const WHATSAPP_INICIAL: Record<ModuloId, Pick<Passo, 'texto' | 'botoes' | 'formato' | 'midia'>> = {
  agro: { texto: 'Olá, {{primeiro_nome}}! Aqui é {{vendedor}}, da NEXO. Ajudamos produtores a trocar máquina e armazenar sem hipotecar a fazenda, com consórcio em ondas. Posso te mandar uma simulação?', botoes: 'Quero a simulação\nAgora não', formato: 'midia', midia: 'maquinario' },
  retail: { texto: 'Olá, {{primeiro_nome}}! Aqui é {{vendedor}}, da NEXO. Reunimos numa base só as empresas, os decisores e os sinais de mercado de cada setor do varejo e da indústria. Posso te mostrar em 20 minutos?', botoes: 'Quero ver\nAgora não', formato: 'texto' },
  hcp: { texto: 'Olá, {{primeiro_nome}}! Aqui é {{vendedor}}, da NEXO. Trabalhamos com inteligência comercial para a área da saúde. Posso te mostrar em 20 minutos?', botoes: 'Quero ver\nAgora não', formato: 'texto' },
  cdp: { texto: 'Olá, {{primeiro_nome}}! As ofertas da semana já estão no ar. Quer ver os preços e pegar o seu cupom?', botoes: 'Quero ver\nAgora não', formato: 'texto' },
  encarte: { texto: 'Olá, {{primeiro_nome}}! O encarte da semana já está no ar. Quer ver as ofertas e pegar o seu cupom?', botoes: 'Quero ver\nAgora não', formato: 'texto' },
};
