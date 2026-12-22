import { NextResponse } from 'next/server';
import { safeEqual } from '@/lib/crypto';
import { deliverPending } from '@/lib/webhooks/outbound';
import { rodarTodos } from '@/lib/prospeccao/servico';
import { refreshActiveMunicipalities, runAllListening } from '@/lib/jobs';

export const maxDuration = 300;

/** Chamado pelo Vercel Cron (Authorization: Bearer CRON_SECRET) ou por qualquer agendador externo. */
export async function GET(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const auth = req.headers.get('authorization') ?? '';
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  const { job } = await params;
  const started = Date.now();
  const result =
    job === 'listening' ? await runAllListening()
    : job === 'dados-publicos' ? await refreshActiveMunicipalities()
    : job === 'webhooks' ? await deliverPending()
    : job === 'prospeccao' ? await rodarTodos()
    : null;
  if (result === null) return NextResponse.json({ error: 'job desconhecido' }, { status: 404 });
  return NextResponse.json({ job, ms: Date.now() - started, result });
}
