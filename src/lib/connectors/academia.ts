import type { ListeningCtx, SignalInput } from './types';

type Obra = { DOI: string; title?: string[]; author?: { given?: string; family?: string }[]; 'container-title'?: string[]; created?: { 'date-time': string }; URL: string; abstract?: string };
const limpo = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

/** Estudos publicados sobre os tópicos, pelo cadastro aberto do Crossref (sem chave e sem custo). */
export async function academia(ctx: ListeningCtx): Promise<SignalInput[]> {
  // estudo demora a circular: olha sempre os últimos 180 dias, e o que já entrou não repete
  const desde = new Date(Math.min(ctx.since.getTime(), Date.now() - 180 * 864e5)).toISOString().slice(0, 10), out: SignalInput[] = [];
  let falhas = 0; // ordem sorteada e teto de tempo: com muitos temas, cada coleta cobre uma parte diferente
  const termos = [...ctx.topics].sort(() => Math.random() - 0.5), ate = Date.now() + 12000;
  for (const topic of termos) {
    if (Date.now() > ate) break;
    try {
      const r = await fetch(`https://api.crossref.org/works?${new URLSearchParams({ 'query.bibliographic': topic, filter: `from-created-date:${desde},type:journal-article`, rows: '20', select: 'DOI,title,author,container-title,created,URL,abstract' })}`, { headers: { 'user-agent': 'nexo-platform/0.1' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`Crossref ${r.status}`);
      const j = (await r.json()) as { message: { items: Obra[] } }, palavras = normal(topic).split(/\s+/).filter((p) => p.length > 3);
      for (const o of j.message.items) {
        const titulo = limpo(o.title?.[0] ?? ''), resumo = limpo(o.abstract ?? ''), tudo = normal(`${titulo} ${resumo}`);
        // a busca do Crossref é ampla: só fica o estudo que cita todas as palavras do tópico
        if (!titulo || !palavras.length || !palavras.every((p) => tudo.includes(p))) continue;
        out.push({ externalId: `doi:${o.DOI}`, url: o.URL, author: [o.author?.[0] && [o.author[0].given, o.author[0].family].filter(Boolean).join(' '), limpo(limpo(o['container-title']?.[0] ?? ''))].filter(Boolean).join(', ') || undefined, title: titulo, body: (resumo || titulo).slice(0, 2000), topic, publishedAt: new Date(o.created?.['date-time'] ?? Date.now()) });
      }
    } catch (e) { falhas++; console.warn('Crossref falhou', topic, (e as Error).message); }
  }
  if (falhas && falhas === termos.length) throw new Error('O Crossref não respondeu. A próxima coleta tenta de novo.');
  return out;
}
const normal = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
