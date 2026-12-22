import { NextResponse } from 'next/server';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { ARQUIVO, EXT, ehHevc, tipoDoArquivo } from '@/lib/broadcast/arquivo';

export const maxDuration = 60;
const M = schema.broadcastMedia, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const falha = (error: string, status = 400) => NextResponse.json({ error }, { status });
const ref = (m: { id: string; mime: string }) => `m/${m.id}.${EXT[m.mime]}`;
async function podeEditar() { const s = await getSession(); return s && (s.role === 'admin' || s.role === 'sdr') ? s : null; }

/** Fotos e vídeos já enviados pela empresa. */
export async function GET() {
  const s = await getSession();
  if (!s) return falha('sem sessão', 401);
  const l = await db.select({ id: M.id, nome: M.nome, mime: M.mime }).from(M).where(and(eq(M.orgId, s.org), eq(M.pronta, true))).orderBy(desc(M.createdAt));
  return NextResponse.json({ midias: l.map((m) => ({ ref: ref(m), nome: m.nome, tipo: m.mime === 'video/mp4' ? 'video' : 'foto' })) });
}

/** Recebe o arquivo em partes (a Vercel limita cada pedido a 4,5 MB). A primeira parte cria, as seguintes completam (?id=...&de=<posição>). */
export async function POST(req: Request) {
  const s = await podeEditar();
  if (!s) return falha('Só administradores e SDRs enviam fotos e vídeos.', 403);
  const q = new URL(req.url).searchParams, parte = Buffer.from(await req.arrayBuffer());
  if (!parte.length || parte.length > ARQUIVO.parte) return falha('Parte do arquivo vazia ou grande demais.');
  let id = q.get('id') ?? '', tamanho: number;
  if (!id) {
    const tipo = tipoDoArquivo(parte); tamanho = Number(q.get('tamanho'));
    if (!tipo) return falha('Formato não aceito. Use foto JPG ou PNG, ou vídeo MP4.');
    const max = tipo.ext === 'mp4' ? ARQUIVO.video : ARQUIVO.foto;
    if (!Number.isInteger(tamanho) || tamanho < parte.length || tamanho > max) return falha(`O arquivo passa de ${max / 1048576} MB.`);
    await db.delete(M).where(and(eq(M.orgId, s.org), eq(M.pronta, false), sql`${M.createdAt} < now() - interval '1 hour'`)); // envios que pararam no meio
    const [{ n }] = await db.select({ n: count() }).from(M).where(eq(M.orgId, s.org));
    if (n >= ARQUIVO.porEmpresa) return falha(`Já há ${ARQUIVO.porEmpresa} arquivos. Exclua um para enviar outro.`);
    [{ id }] = await db.insert(M).values({ orgId: s.org, nome: (q.get('nome') ?? 'arquivo').slice(0, 120), mime: tipo.mime, tamanho, bytes: parte }).returning({ id: M.id });
  } else {
    if (!UUID.test(id)) return falha('pedido inválido');
    // só emenda na posição certa: parte repetida ou fora de ordem não estraga o arquivo
    const [r] = await db.update(M).set({ bytes: sql`${M.bytes} || ${parte}` })
      .where(and(eq(M.id, id), eq(M.orgId, s.org), eq(M.pronta, false), sql`octet_length(${M.bytes}) = ${Number(q.get('de')) || 0}`, sql`octet_length(${M.bytes}) + ${parte.length} <= ${M.tamanho}`)).returning({ tamanho: M.tamanho });
    if (!r) return falha('O envio se perdeu no caminho. Tente de novo.', 409);
    tamanho = r.tamanho;
  }
  const [m] = await db.select().from(M).where(and(eq(M.id, id), eq(M.orgId, s.org)));
  if (m.bytes.length < tamanho) return NextResponse.json({ id, recebido: m.bytes.length });
  if (m.mime === 'video/mp4' && ehHevc(m.bytes)) {
    await db.delete(M).where(eq(M.id, id));
    return falha('Este vídeo está em HEVC (padrão do iPhone), que não abre em muitos celulares. Exporte em MP4 H.264. No iPhone: Ajustes › Câmera › Formatos › Mais Compatível, e grave de novo.');
  }
  await db.update(M).set({ pronta: true }).where(eq(M.id, id));
  return NextResponse.json({ id, midia: { ref: ref(m), nome: m.nome, tipo: m.mime === 'video/mp4' ? 'video' : 'foto' } });
}

export async function DELETE(req: Request) {
  const s = await podeEditar();
  if (!s) return falha('Só administradores e SDRs excluem fotos e vídeos.', 403);
  const id = (new URL(req.url).searchParams.get('ref') ?? '').replace(/^m\//, '').replace(/\.\w+$/, '');
  if (!UUID.test(id)) return falha('pedido inválido');
  await db.delete(M).where(and(eq(M.id, id), eq(M.orgId, s.org)));
  return NextResponse.json({ ok: true });
}
