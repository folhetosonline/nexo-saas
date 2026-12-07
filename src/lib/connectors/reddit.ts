import { http } from '../http';
import type { ListeningCtx, SignalInput } from './types';

/** Reddit Data API (OAuth client credentials). Respeita o User-Agent exigido pelos termos. */
export async function reddit(ctx: ListeningCtx): Promise<SignalInput[]> {
  const id = process.env.REDDIT_CLIENT_ID, secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) throw new Error('REDDIT_CLIENT_ID/SECRET não configurados');
  const ua = 'web:nexo-platform:0.1 (listening agro)';
  const tok = await http<{ access_token: string }>('https://www.reddit.com/api/v1/access_token', {
    method: 'POST', body: 'grant_type=client_credentials',
    headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded', 'user-agent': ua },
  });
  const out: SignalInput[] = [];
  for (const topic of ctx.topics) {
    const r = await http<{ data: { children: { data: { id: string; title: string; selftext: string; permalink: string; subreddit: string; created_utc: number; num_comments: number } }[] } }>(
      `https://oauth.reddit.com/search?q=${encodeURIComponent(topic)}&sort=new&limit=25&t=month`,
      { headers: { Authorization: `Bearer ${tok.access_token}`, 'user-agent': ua } },
    );
    for (const { data: p } of r.data.children) {
      const at = new Date(p.created_utc * 1000);
      if (at < ctx.since) continue;
      out.push({ externalId: p.id, url: `https://www.reddit.com${p.permalink}`, author: `r/${p.subreddit}`, title: p.title, body: p.selftext || p.title, topic, publishedAt: at, comments: p.num_comments });
    }
  }
  return out;
}
