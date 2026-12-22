/**
 * Clientes atendidos com a plataforma NEXO. O cliente ativo troca a marca no menu; a base de contatos e as conexões
 * continuam as mesmas para todos. Cliente novo: acrescente uma entrada aqui e o logotipo em public/clientes/.
 */
export const COOKIE_CLIENTE = 'nexo_cliente';

type Cliente = { nome: string; descricao: string; logo: { src: string; largura: number; altura: number } | null };
export const CLIENTES = {
  nexo: { nome: 'NEXO', descricao: 'Sem marca de cliente.', logo: null },
  ademicon: { nome: 'Ademicon', descricao: 'Consórcio e investimento.', logo: { src: '/clientes/ademicon.svg', largura: 850, altura: 185 } },
} as const satisfies Record<string, Cliente>;
export type ClienteId = keyof typeof CLIENTES;
export const CLIENTE_IDS = Object.keys(CLIENTES) as ClienteId[];
export const ehCliente = (v: unknown): v is ClienteId => typeof v === 'string' && Object.hasOwn(CLIENTES, v);
export const clienteDe = (id: ClienteId): Cliente => CLIENTES[id];
