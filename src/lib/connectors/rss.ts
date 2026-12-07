import Parser from 'rss-parser';
import type { ListeningCtx, SignalInput } from './types';

/** Feeds RSS públicos de portais agro. Lista editável por organização em connections.config.feeds. */
export const FEEDS_PADRAO = [
  'https://www.canalrural.com.br/feed/',
  'https://www.noticiasagricolas.com.br/rss/',
  'https://www.agrolink.com.br/rss/noticias.xml',
  'https://www.cnabrasil.org.br/rss',
];

export async function rss(ctx: ListeningCtx): Promise<SignalInput[]> {
  const parser = new Parser({ timeout: 20000, headers: { 'user-agent': 'nexo-platform/0.1' } });
  const feeds = (ctx.config.feeds as string[] | undefined) ?? FEEDS_PADRAO;
  const terms = ctx.topics.map((t) => t.toLowerCase());
  const out: SignalInput[] = [];
  for (const url of feeds) {
    try {
      const f = await parser.parseURL(url);
      for (const it of f.items) {
        const text = `${it.title ?? ''} ${it.contentSnippet ?? ''}`;
        const topic = terms.find((t) => text.toLowerCase().includes(t));
        const pub = it.isoDate ? new Date(it.isoDate) : new Date();
        if (!topic || pub < ctx.since) continue;
        out.push({ externalId: it.guid ?? it.link ?? text.slice(0, 80), url: it.link, author: f.title, title: it.title, body: (it.contentSnippet ?? it.title ?? '').slice(0, 2000), topic, publishedAt: pub });
      }
    } catch (e) {
      console.warn('RSS falhou', url, (e as Error).message);
    }
  }
  return out;
}
