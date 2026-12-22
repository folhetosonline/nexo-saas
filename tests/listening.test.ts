import { describe, expect, it, vi } from 'vitest';
import { contemTermo, lerSinal, type Oferta, type SinalLido } from '@/lib/engines/listening';

const agora = Date.parse('2026-12-22T12:00:00Z');
const oferta: Oferta = { id: '1', modulo: 'agro', nome: 'Consórcio de máquinas', termos: ['consórcio', 'trator', 'hipoteca'], pergunta: 'Como vocês renovam a frota hoje?' };
const sinal = (x: Partial<SinalLido> = {}): SinalLido => ({ connector: 'reddit', externalId: 'a', author: 'r/agro', title: null, topic: 'consórcio agro', comments: 0, publishedAt: new Date(agora - 5 * 864e5), body: 'Preciso trocar o trator. O banco pediu hipoteca e demorou 90 dias.', ...x });

describe('leitura comercial do sinal', () => {
  it('compara termo inteiro, sem acento e com plural', () => {
    expect(contemTermo('Grupo de CONSORCIOS rurais', 'consórcio')).toBe(true);
    expect(contemTermo('bombeiro', 'bom')).toBe(false);
    expect(contemTermo('texto', '')).toBe(false);
    expect(contemTermo('c++ (novo)', '(novo)')).toBe(true);
  });
  it('cita dor e intenção com o trecho original', () => {
    const l = lerSinal(sinal(), [oferta], [], agora);
    expect(l.intencao).toBe('Preciso trocar o trator.');
    expect(l.dor).toBe('O banco pediu hipoteca e demorou 90 dias.');
    expect(l.gancho).toContain('“O banco pediu hipoteca e demorou 90 dias.”');
    expect(l.gancho).toContain('Como vocês renovam a frota hoje?');
  });
  it('não lê negação como dor ou intenção', () => {
    const l = lerSinal(sinal({ body: 'Não quero consórcio. Foi tudo sem problema.' }), [oferta], [], agora);
    expect([l.dor, l.intencao]).toEqual([null, null]);
  });
  it('notícia e vídeo não têm dor nem intenção de comprador, e valem menos', () => {
    const pessoa = lerSinal(sinal(), [oferta], [], agora);
    for (const x of [{ connector: 'rss' }, { connector: 'youtube', externalId: 'video:1' }]) {
      const l = lerSinal(sinal(x), [oferta], [], agora);
      expect([l.origem, l.dor, l.intencao]).toEqual(['publicação', null, null]);
      expect(l.prioridade!).toBeLessThan(pessoa.prioridade!);
    }
  });
  it('a prioridade é a soma das partes e respeita os máximos', () => {
    const l = lerSinal(sinal({ body: 'Preciso de consórcio para trator sem hipoteca', comments: 500 }), [oferta], ['Diretora Comercial'], agora);
    expect(l.partes.map((p) => p.pontos)).toEqual([35, 25, 20, 20]);
    expect(l.prioridade).toBe(100);
  });
  it('sem oferta não inventa nota; sem termo da oferta não pontua', () => {
    expect(lerSinal(sinal(), [], [], agora).prioridade).toBeNull();
    expect(lerSinal(sinal({ body: 'Chuva no fim de semana', comments: 300 }), [oferta], [], agora).prioridade).toBe(0);
  });
});

describe('RSS', () => {
  it('devolve o tópico como foi cadastrado, para o sinal cair no módulo certo', async () => {
    const { default: Parser } = await import('rss-parser');
    const espia = vi.spyOn(Parser.prototype, 'parseURL').mockResolvedValue({ title: 'Portal', items: [{ guid: '1', title: 'Varejo acelera credito rural', isoDate: '2026-12-20T00:00:00Z' }] } as never);
    const { rss } = await import('@/lib/connectors/rss');
    const r = await rss({ topics: ['Crédito Rural'], since: new Date(0), config: { feeds: ['https://exemplo.invalid/rss'] } });
    expect(r[0].topic).toBe('Crédito Rural');
    espia.mockRestore();
  });
});
