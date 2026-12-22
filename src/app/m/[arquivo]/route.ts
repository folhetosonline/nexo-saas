import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { EXT } from '@/lib/broadcast/arquivo';

const M = schema.broadcastMedia, PEDACO = 1024 * 1024, INTEIRO = 4 * 1024 * 1024; // até 4 MB cabe numa resposta só na Vercel, com content-length

/** Foto ou vídeo do broadcast, sem login. Sai em pedaços para passar do limite de resposta da Vercel e aceita Range (o iPhone exige para vídeo). */
export async function GET(req: Request, { params }: { params: Promise<{ arquivo: string }> }) {
  const [, id, ext] = (await params).arquivo.match(/^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(mp4|jpg|png)$/) ?? [];
  const [m] = id ? await db.select({ mime: M.mime, tamanho: M.tamanho }).from(M).where(and(eq(M.id, id), eq(M.pronta, true))) : [];
  if (!m || EXT[m.mime] !== ext) return new Response('Arquivo não encontrado', { status: 404 });
  const h: Record<string, string> = { 'content-type': m.mime, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=86400' };
  const r = req.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/), parcial = !!r && !!(r[1] || r[2]);
  let de = 0, ate = m.tamanho - 1;
  if (parcial) {
    if (r[1]) { de = Number(r[1]); if (r[2]) ate = Math.min(ate, Number(r[2])); } else de = Math.max(0, m.tamanho - Number(r[2]));
    if (de > ate) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${m.tamanho}` } });
    h['content-range'] = `bytes ${de}-${ate}/${m.tamanho}`;
  }
  h['content-length'] = String(ate - de + 1);
  const ler = async (pos: number, n: number) => (await db.select({ b: sql<Buffer>`substring(${M.bytes} from ${pos + 1}::int for ${n}::int)` }).from(M).where(eq(M.id, id)))[0]?.b;
  const status = parcial ? 206 : 200;
  if (ate - de < INTEIRO) return new Response(new Uint8Array(await ler(de, ate - de + 1)), { status, headers: h });
  let pos = de;
  const corpo = new ReadableStream<Uint8Array>({
    async pull(c) {
      if (pos > ate) return c.close();
      const b = await ler(pos, Math.min(PEDACO, ate - pos + 1));
      if (!b?.length) return c.error(new Error('arquivo removido'));
      pos += b.length; c.enqueue(new Uint8Array(b));
    },
  });
  return new Response(corpo, { status, headers: h });
}
