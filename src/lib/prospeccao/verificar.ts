import 'server-only';
import { resolveMx } from 'node:dns/promises';
import { verificar } from './motor';
import type { LeadCompleto } from './servico';

/** Consulta só o domínio no DNS; o endereço da pessoa não sai daqui. */
async function dominioRecebe(email: string | null): Promise<boolean | null> {
  const dominio = email?.split('@')[1]?.trim();
  if (!dominio || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(dominio)) return null;
  let t: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([resolveMx(dominio).then((r) => r.some((m) => m.exchange && m.exchange !== '.')), new Promise<null>((ok) => { t = setTimeout(() => ok(null), 2000); })]);
  } catch (e) { return ['ENODATA', 'ENOTFOUND'].includes((e as NodeJS.ErrnoException).code ?? '') ? false : null; } finally { clearTimeout(t); }
}
export const verificarContato = async (c: LeadCompleto['contato']) => verificar({ email: c.email, telefone: c.phone, linkedin: c.linkedin }, await dominioRecebe(c.email));
