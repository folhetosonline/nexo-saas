import { withKey } from '../../_util';
import { dossieDaConta } from '@/lib/agrotech/service';

export const maxDuration = 60;

/** API pública: dossiê Agrotech (clima, satélite e produtividade de 5+ anos) de uma conta da organização. */
export async function GET(req: Request, { params }: { params: Promise<{ accountId: string }> }) {
  const { accountId } = await params;
  const forcar = new URL(req.url).searchParams.has('forcar');
  return withKey(async (org) => (await dossieDaConta(org, accountId, { forcar })).dossier);
}
