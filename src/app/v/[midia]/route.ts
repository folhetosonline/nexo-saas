import { NextResponse } from 'next/server';
import { MIDIAS } from '@/lib/broadcast/canais';

/** Link curto do vídeo, usado no SMS de reserva: /v/maquinario abre o mp4 no celular. */
export async function GET(req: Request, { params }: { params: Promise<{ midia: string }> }) {
  const { midia } = await params;
  const m = Object.hasOwn(MIDIAS, midia) ? MIDIAS[midia] : undefined;
  return m ? NextResponse.redirect(new URL(m.video, req.url), 302) : new NextResponse('Vídeo não encontrado', { status: 404 });
}
