import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { dossieDaConta } from '@/lib/agrotech/service';

export const maxDuration = 60;

/** Dossiê Agrotech da conta (sessão do app). ?forcar=1 refaz as consultas; ?exemplo=1 usa as séries de exemplo. */
export async function GET(req: Request, { params }: { params: Promise<{ accountId: string }> }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'Entre no NEXO para consultar o Agrotech.' }, { status: 401 });
  const { accountId } = await params;
  const q = new URL(req.url).searchParams;
  try {
    const { dossier, row } = await dossieDaConta(s.org, accountId, { forcar: q.has('forcar'), exemplo: q.has('exemplo') });
    return NextResponse.json({ dossier, analysis: row?.analysis ?? null, analysisModel: row?.analysisModel ?? null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
