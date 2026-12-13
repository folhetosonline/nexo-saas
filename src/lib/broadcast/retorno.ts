import 'server-only';
import { createHmac } from 'node:crypto';

/**
 * Chave secreta das URLs de retorno (webhooks) e do token de verificação da Meta, derivada do segredo do servidor.
 * Não depende de nada salvo: o endereço existe desde o primeiro acesso e é sempre o mesmo para a empresa.
 */
export function chaveRetorno(org: string, uso: 'vonage' | 'whatsapp' | 'wa-verify') {
  const seg = process.env.SESSION_SECRET ?? process.env.ENCRYPTION_KEY ?? '';
  if (!seg) throw new Error('SESSION_SECRET não configurada');
  return createHmac('sha256', seg).update(`nexo-retorno:${uso}:${org}`).digest('base64url').slice(0, 24);
}

/** Chave das URLs curtas (sem ?org=), usadas quando há uma única empresa com a rota; a empresa é achada pela conexão. */
export function chaveGlobal(uso: 'vonage') {
  const seg = process.env.SESSION_SECRET ?? process.env.ENCRYPTION_KEY ?? '';
  if (!seg) throw new Error('SESSION_SECRET não configurada');
  return createHmac('sha256', seg).update(`nexo-retorno-global:${uso}`).digest('base64url').slice(0, 24);
}
