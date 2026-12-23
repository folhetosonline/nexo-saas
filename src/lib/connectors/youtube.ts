import { http } from '../http';
import type { ListeningCtx, SignalInput } from './types';

const API = 'https://www.googleapis.com/youtube/v3';

/** YouTube Data API v3: vídeos públicos em PT-BR por tópico e seus comentários de topo. ~100 unidades de cota por busca. */
export async function youtube(ctx: ListeningCtx): Promise<SignalInput[]> {
  const key = (ctx.secret as string) || process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error('YOUTUBE_API_KEY não configurada');
  const out: SignalInput[] = [];
  for (const topic of ctx.topics) {
    const s = await http<{ items: { id: { videoId: string }; snippet: { title: string; description: string; channelTitle: string; publishedAt: string } }[] }>(
      `${API}/search?part=snippet&type=video&maxResults=10&regionCode=BR&relevanceLanguage=pt&order=date&publishedAfter=${ctx.since.toISOString()}&q=${encodeURIComponent(topic)}&key=${key}`,
    );
    const ids = s.items.map((i) => i.id.videoId).filter(Boolean);
    if (!ids.length) continue;
    const stats = await http<{ items: { id: string; statistics: { commentCount?: string; likeCount?: string } }[] }>(`${API}/videos?part=statistics&id=${ids.join(',')}&key=${key}`);
    const cc = new Map(stats.items.map((v) => [v.id, Number(v.statistics.commentCount ?? 0)]));
    const lk = new Map(stats.items.map((v) => [v.id, Number(v.statistics.likeCount ?? 0)]));
    for (const v of s.items) {
      const id = v.id.videoId;
      out.push({ externalId: `video:${id}`, url: `https://www.youtube.com/watch?v=${id}`, author: v.snippet.channelTitle, title: v.snippet.title, body: v.snippet.description || v.snippet.title, topic, publishedAt: new Date(v.snippet.publishedAt), comments: cc.get(id) ?? 0, likes: lk.get(id) ?? 0 });
      if ((cc.get(id) ?? 0) === 0) continue;
      try {
        const c = await http<{ items: { id: string; snippet: { topLevelComment: { snippet: { textOriginal: string; authorDisplayName: string; publishedAt: string; likeCount: number } }; totalReplyCount: number } }[] }>(
          `${API}/commentThreads?part=snippet&maxResults=20&order=relevance&videoId=${id}&key=${key}`,
        );
        for (const t of c.items) {
          const sn = t.snippet.topLevelComment.snippet;
          out.push({ externalId: `comment:${t.id}`, url: `https://www.youtube.com/watch?v=${id}&lc=${t.id}`, author: sn.authorDisplayName, title: v.snippet.title, body: sn.textOriginal, topic, publishedAt: new Date(sn.publishedAt), comments: t.snippet.totalReplyCount, likes: sn.likeCount ?? 0 });
        }
      } catch { /* comentários desativados no vídeo */ }
    }
  }
  return out;
}
