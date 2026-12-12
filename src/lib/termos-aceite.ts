import 'server-only';
import { db, schema } from '@/db';
import { TERMOS_VERSAO } from '@/lib/termos';

/** true se o formulário trouxe o aceite marcado da versão vigente. */
export function aceitou(f: FormData) {
  return f.get('aceite') === TERMOS_VERSAO;
}

/** Grava data, versão, IP e navegador do aceite (prova do consentimento). */
export async function registrarAceite(userId: string, req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || null;
  await db.insert(schema.termsAcceptances).values({
    userId, version: TERMOS_VERSAO, ip, userAgent: req.headers.get('user-agent')?.slice(0, 400) ?? null,
  });
}
