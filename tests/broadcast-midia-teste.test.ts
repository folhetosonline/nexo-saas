import { afterEach, describe, expect, it, vi } from 'vitest';
import { contatoDigitado, lerDestinatarios } from '@/lib/broadcast/teste';
import { preencher, type Passo } from '@/lib/broadcast/canais';
import { errosEnvioReal, limparPasso, montarConteudo, textoSms } from '@/lib/broadcast/envio';
import { e164 } from '@/lib/broadcast/twilio';
import { montarVonage } from '@/lib/broadcast/vonage';
import { componentesEnvio, componentesTemplate, criarTemplate, errosCarrossel, formatoTemplate, lacunas, textoTemplate, type Template } from '@/lib/broadcast/whatsapp';
import MODELOS from '@/lib/broadcast/templates-nexo.json';

vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({ db: {}, schema: {} }));
afterEach(() => vi.unstubAllGlobals());

const cards = [{ titulo: 'Trator', texto: 'Carta de R$ 1 mi.', midia: 'maquinario', botoes: 'Simular máquina' }, { titulo: 'Silo', texto: 'Guarde a safra.', midia: 'silos', botoes: 'Simular silo' }];
const car: Passo = { id: 'p2', dia: 2, canal: 'rcs', condicao: 'todos', texto: '', formato: 'carrossel', cards };

describe('carrossel e vídeo no RCS', () => {
  it('Twilio: monta twilio/carousel com os vídeos e o PARE no último card', () => {
    expect(errosEnvioReal(car)).toEqual([]);
    const c = montarConteudo(car, 'https://a.b').conteudo;
    expect(c.card).toBeUndefined();
    expect(c.carousel!.cards.map((x) => x.media)).toEqual(['https://a.b/broadcast/maquinario.mp4', 'https://a.b/broadcast/silos.mp4']);
    expect(c.carousel!.cards[0].body).not.toMatch(/PARE/); expect(c.carousel!.cards[1].body).toMatch(/PARE/);
  });
  it('Vonage: monta os cards', () => expect(montarVonage(car, contatoDigitado({ nome: 'Ana', celular: '' }, 0), 'V', 'https://a.b').cards).toHaveLength(2));
  it('SMS leva o link do vídeo e cabe em 160', () => {
    const t = textoSms({ ...car, formato: 'midia', midia: 'frota', titulo: 'T', texto: 'palavra '.repeat(60) }, 'https://nexo-xi-two.vercel.app', (x) => x);
    expect(t).toContain('https://nexo-xi-two.vercel.app/v/frota'); expect(t).toMatch(/PARE/); expect(t.length).toBeLessThanOrEqual(160);
  });
  it('limparPasso mantém os cards', () => expect(limparPasso(car).cards).toHaveLength(2));
});

describe('teste sem a base', () => {
  it('aceita nome e celular e recusa o resto dizendo a linha', () => {
    const r = lerDestinatarios([{ nome: 'Carla Souza', celular: '(65) 99999-0000', municipio: 'Sorriso' }], e164);
    expect(r.erro).toBeNull(); expect(r.alvos[0].to).toBe('+5565999990000');
    expect(preencher('{{primeiro_nome}} {{municipio}} {{empresa}}', r.alvos[0].contato)).toBe('Carla Sorriso sua empresa');
    expect(lerDestinatarios([{ nome: '', celular: '65999990000' }], e164).erro).toMatch(/Linha 1/);
    expect(lerDestinatarios([{ nome: 'A', celular: '6533330000' }], e164).erro).toMatch(/inválido/);
    expect(lerDestinatarios([{ nome: 'A', celular: '65999990000' }, { nome: 'B', celular: '(65) 99999-0000' }], e164).erro).toMatch(/repetido/);
    expect(lerDestinatarios(Array(11).fill({ nome: 'A', celular: '65999990000' }), e164).erro).toMatch(/10/);
    expect(lerDestinatarios([null], e164).erro).toBeTruthy(); expect(lerDestinatarios([], e164).erro).toBeTruthy();
  });
});

describe('WhatsApp com vídeo e carrossel', () => {
  const novo = { nome: 'n', categoria: 'MARKETING' as const, corpo: 'Olá, {{primeiro_nome}}.', botoes: ['Quero'], rodape: 'Responda PARE', exemplos: { primeiro_nome: 'Carla' } };
  it('template com vídeo troca o cabeçalho de texto pela amostra', () => {
    expect(componentesTemplate({ ...novo, cabecalho: 'x', video: 'silos' }, { silos: 'H' })[0]).toEqual({ type: 'HEADER', format: 'VIDEO', example: { header_handle: ['H'] } });
  });
  it('carrossel: PARE no texto, sem rodapé, e envio card a card', () => {
    const comps = componentesTemplate({ ...novo, cards }, { maquinario: 'H1', silos: 'H2' }) as Template['components'];
    expect(comps.map((c) => c.type)).toEqual(['BODY', 'CAROUSEL']); expect(comps[0].text).toMatch(/PARE/);
    const t = { components: comps, parameter_format: 'NAMED' as const };
    expect(formatoTemplate(t)).toBe('carrossel');
    expect(lacunas(t).map((l) => l.chave)).toEqual(['body:primeiro_nome', 'card0:header:midia', 'card1:header:midia']);
    const v = { 'body:primeiro_nome': 'Carla', 'card0:header:midia': 'id:9', 'card1:header:midia': 'https://x/v.mp4' };
    const env = componentesEnvio(t, v) as { type: string; cards?: { card_index: number; components: { type: string; parameters: unknown[] }[] }[] }[];
    expect(env[1].cards![0].components[0].parameters).toEqual([{ type: 'video', video: { id: '9' } }]);
    expect(env[1].cards![1].components[0].parameters).toEqual([{ type: 'video', video: { link: 'https://x/v.mp4' } }]);
    expect(env[1].cards![1].components[1]).toEqual({ type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'Simular silo' }] });
    expect(textoTemplate(t, v)).toContain('Guarde a safra.');
  });
  it('recusa carrossel que a Meta recusaria', () => {
    expect(errosCarrossel(cards)).toEqual([]);
    expect(errosCarrossel([cards[0], { ...cards[1], botoes: 'A\nB' }]).join()).toMatch(/mesma quantidade/);
    expect(errosCarrossel([cards[0]]).join()).toMatch(/2 a 10/);
  });
  it('sobe a amostra do vídeo antes de criar o template', async () => {
    const pedidos: [string, RequestInit | undefined][] = [];
    vi.stubGlobal('fetch', async (u: string, i?: RequestInit) => {
      pedidos.push([String(u), i]);
      if (u.endsWith('.mp4')) return new Response(new Uint8Array(5), { headers: { 'content-type': 'video/mp4' } });
      return Response.json(u.includes('app?') ? { id: 'APP' } : u.includes('/uploads') ? { id: 'upload:S' } : u.endsWith('upload:S') ? { h: 'HANDLE' } : { id: '1', status: 'PENDING', category: 'MARKETING' });
    });
    await criarTemplate({ phoneNumberId: '1', wabaId: 'W', token: 'T', testNumbers: [], tarifa: null }, { ...novo, video: 'frota' }, 'https://a.b');
    expect(pedidos[2][0]).toContain('/APP/uploads?file_name=frota.mp4&file_length=5&file_type=video%2Fmp4');
    expect((pedidos[3][1]!.headers as Record<string, string>).authorization).toBe('OAuth T');
    expect(String(pedidos[4][1]!.body)).toContain('"header_handle":["HANDLE"]');
  });
  it('modelos da NEXO respeitam os limites da Meta', () => {
    for (const m of MODELOS) {
      expect(m.corpo.length, m.nome).toBeLessThanOrEqual(1024); expect(m.cabecalho.length).toBeLessThanOrEqual(60); m.botoes.forEach((b) => expect(b.length).toBeLessThanOrEqual(25));
      for (const [, v] of m.corpo.matchAll(/\{\{(\w+)\}\}/g)) expect(Object.keys(m.exemplos), m.nome).toContain(v);
    }
  });
});
