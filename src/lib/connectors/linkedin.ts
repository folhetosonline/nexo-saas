import { http } from '../http';
import { contemTermo } from '../engines/listening';
import type { ListeningCtx, SignalInput } from './types';

const V = '202511';
/**
 * LinkedIn Community Management API: posts e comentários da PÁGINA DA PRÓPRIA EMPRESA (organizationUrn em config).
 * Token OAuth 3-legged de um administrador da página (escopos r_organization_social, r_organization_admin).
 * Não há coleta de perfis nem de páginas de terceiros: isso viola os termos do LinkedIn.
 */
export async function linkedin(ctx: ListeningCtx): Promise<SignalInput[]> {
  const token = ctx.secret;
  const org = ctx.config.organizationUrn as string | undefined;
  if (!token || !org) throw new Error('Conecte a página da empresa (token OAuth e organizationUrn)');
  const h = { Authorization: `Bearer ${token}`, 'LinkedIn-Version': V, 'X-Restli-Protocol-Version': '2.0.0' };
  const posts = await http<{ elements: { id: string; commentary?: string; createdAt: number }[] }>(
    `https://api.linkedin.com/rest/posts?q=author&author=${encodeURIComponent(org)}&count=20&sortBy=LAST_MODIFIED`, { headers: h },
  );
  const out: SignalInput[] = [];
  for (const p of posts.elements) {
    const c = await http<{ elements: { id: string; message?: { text: string }; created?: { time: number }; likesSummary?: { totalLikes?: number; aggregatedTotalLikes?: number }; commentsSummary?: { totalFirstLevelComments?: number; aggregatedTotalComments?: number } }[] }>(
      `https://api.linkedin.com/rest/socialActions/${encodeURIComponent(p.id)}/comments?count=50`, { headers: h },
    );
    for (const cm of c.elements) {
      const at = new Date(cm.created?.time ?? p.createdAt);
      if (at < ctx.since || !cm.message?.text) continue;
      out.push({ externalId: cm.id, url: `https://www.linkedin.com/feed/update/${p.id}`, author: 'Comentário na página da empresa', title: (p.commentary ?? '').slice(0, 120), body: cm.message.text, topic: ctx.topics.find((t) => contemTermo(cm.message!.text, t)), publishedAt: at,
        comments: cm.commentsSummary?.aggregatedTotalComments ?? cm.commentsSummary?.totalFirstLevelComments ?? 0, likes: cm.likesSummary?.aggregatedTotalLikes ?? cm.likesSummary?.totalLikes ?? 0 });
    }
  }
  return out;
}
