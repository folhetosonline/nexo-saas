import Anthropic from '@anthropic-ai/sdk';

/**
 * De onde vem a IA do NEXO:
 * - claude: ANTHROPIC_API_KEY definida. Sempre tem prioridade.
 * - freellmapi: sem chave do Claude, com FREELLMAPI_URL e FREELLMAPI_API_KEY (ver infra/freellmapi). Recebe só texto
 *   sem dados pessoais (ver mascara.ts), porque os provedores gratuitos podem guardar o que recebem.
 * - regras: nenhuma das duas. As telas respondem com as regras do motor.
 */
export type FonteIa = 'claude' | 'freellmapi' | 'regras';
type Env = Record<string, string | undefined>;

export function fonteIa(env: Env = process.env): FonteIa {
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) return 'claude';
  if (env.FREELLMAPI_URL && env.FREELLMAPI_API_KEY) return 'freellmapi';
  return 'regras';
}

/** O freellmapi fala o protocolo de mensagens da Anthropic, então o cliente é o mesmo com outro endereço. Ele já tenta outros provedores quando um falha. */
export function clienteFreellmapi(timeout: number, env: Env = process.env) {
  return new Anthropic({ baseURL: env.FREELLMAPI_URL!.trim().replace(/\/+$/, '').replace(/\/v1$/, ''), apiKey: env.FREELLMAPI_API_KEY!.trim(), authToken: null, maxRetries: 0, timeout });
}
/** "auto" deixa o roteador escolher entre os provedores com chave cadastrada. */
export const modeloFreellmapi = (env: Env = process.env) => env.FREELLMAPI_MODELO?.trim() || 'auto';
