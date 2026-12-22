import 'server-only';
import { cookies } from 'next/headers';
import { COOKIE_CLIENTE, ehCliente, type ClienteId } from './clientes';

/** Cliente escolhido no seletor do menu. Sem escolha, vale a própria NEXO. */
export async function clienteAtual(): Promise<ClienteId> {
  const v = (await cookies()).get(COOKIE_CLIENTE)?.value;
  return ehCliente(v) ? v : 'nexo';
}
