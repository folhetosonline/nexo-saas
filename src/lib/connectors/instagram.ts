import { http } from '../http';
import { contemTermo } from '../engines/listening';
import type { ListeningCtx, SignalInput } from './types';

/** Instagram Graph API: comentários nas mídias da conta profissional própria (igUserId em config, token de página). */
export async function instagram(ctx: ListeningCtx): Promise<SignalInput[]> {
  const token = ctx.secret, ig = ctx.config.igUserId as string | undefined;
  if (!token || !ig) throw new Error('Conecte a conta profissional do Instagram');
  const media = await http<{ data: { id: string; caption?: string; permalink: string; timestamp: string; comments_count: number }[] }>(
    `https://graph.facebook.com/v23.0/${ig}/media?fields=id,caption,permalink,timestamp,comments_count&limit=20&access_token=${token}`,
  );
  const out: SignalInput[] = [];
  for (const m of media.data.filter((x) => x.comments_count > 0)) {
    const c = await http<{ data: { id: string; text: string; timestamp: string; like_count?: number }[] }>(
      `https://graph.facebook.com/v23.0/${m.id}/comments?fields=id,text,timestamp,like_count&limit=50&access_token=${token}`,
    );
    for (const cm of c.data) {
      const at = new Date(cm.timestamp);
      if (at < ctx.since) continue;
      out.push({ externalId: cm.id, url: m.permalink, author: 'Comentário na conta própria', title: (m.caption ?? '').slice(0, 120), body: cm.text, topic: ctx.topics.find((t) => contemTermo(cm.text, t)), publishedAt: at, likes: cm.like_count ?? 0 });
    }
  }
  return out;
}
