import 'server-only';
import { revalidateTag, unstable_cache } from 'next/cache';

/** Contagens da base passam de 1 milhão de linhas: ficam guardadas por organização e são refeitas quando a base muda (ou em 1 hora). */
const tag = (org: string) => `base:${org}`;
export const guardado = <T>(org: string, chave: string[], fn: () => Promise<T>) => unstable_cache(fn, ['base', org, ...chave], { tags: [tag(org)], revalidate: 3600 })();
export function baseMudou(org: string) {
  try { revalidateTag(tag(org)); } catch { /* fora de uma requisição (scripts e testes) não há o que limpar */ }
}
