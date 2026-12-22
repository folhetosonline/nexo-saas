import { NextResponse } from 'next/server';
import { requireApiKey } from '@/lib/auth';
import { appUrl } from '@/lib/app-url';
import { atenderMcp } from '@/lib/prospeccao/mcp';

export const maxDuration = 60;

/** Servidor MCP do NEXO (Streamable HTTP, sem sessão). Mesma chave da API REST: Authorization: Bearer nexo_... */
export async function POST(req: Request) {
  const origem = req.headers.get('origin');
  if (origem && origem !== new URL(req.url).origin && origem !== appUrl()) return NextResponse.json({ error: 'Origem não permitida' }, { status: 403 });
  const k = await requireApiKey();
  if (!k) return NextResponse.json({ error: 'Envie Authorization: Bearer nexo_...' }, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } });
  let corpo: unknown;
  try { corpo = await req.json(); } catch { return NextResponse.json({ jsonrpc: '2.0', error: { code: -32700, message: 'JSON inválido' } }, { status: 400 }); }
  const r = await atenderMcp(k.orgId, corpo, req.headers);
  return r.corpo === undefined ? new NextResponse(null, { status: r.status }) : NextResponse.json(r.corpo, { status: r.status });
}
const nao = () => new NextResponse(null, { status: 405, headers: { Allow: 'POST' } });
export { nao as GET, nao as DELETE };
