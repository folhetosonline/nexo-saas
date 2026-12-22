import 'server-only';
import { cookies } from 'next/headers';
import { COOKIE_MODULO, ehModulo, type ModuloId } from './modulos';

/** Módulo escolhido no hub (o middleware garante o cookie nas telas do app). */
export async function moduloAtual(): Promise<ModuloId> {
  const v = (await cookies()).get(COOKIE_MODULO)?.value;
  return ehModulo(v) ? v : 'agro';
}
