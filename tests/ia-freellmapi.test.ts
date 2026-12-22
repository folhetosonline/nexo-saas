import { afterEach, describe, expect, it, vi } from 'vitest';
import { analisar, pedidoFreellmapi } from '@/lib/agrotech/analyst';
import type { Dossie } from '@/lib/agrotech/types';
import { responder } from '@/lib/broadcast/agente';
import type { Contato } from '@/lib/broadcast/canais';
import { fonteIa } from '@/lib/ia/fonte';
import { criarMascara } from '@/lib/ia/mascara';

const c: Contato = { id: 'x', nome: 'João Pereira', cargo: 'Diretor', empresa: 'Fazenda Boa Vista (exemplo)', contaId: 'y', tipo: 'produtor', municipio: 'Sorriso', uf: 'MT', cultura: 'Soja', areaHa: 3200, etapa: null, email: 'joao@boavista.com.br', telefone: '+55 66 99999-1234', whatsappOptIn: true, optOut: false };
const PESSOAIS = /João|Pereira|Boa Vista|Sorriso|Ricardo|boavista|99999|529\.982/i;

function ligar(respostas: object[]) {
  vi.stubEnv('ANTHROPIC_API_KEY', ''); vi.stubEnv('ANTHROPIC_AUTH_TOKEN', '');
  vi.stubEnv('FREELLMAPI_URL', 'https://ia.exemplo.com/v1/'); vi.stubEnv('FREELLMAPI_API_KEY', 'freellmapi-teste');
  const pedidos: { url: string; corpo: string }[] = [];
  vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
    pedidos.push({ url: String(url), corpo: String(init?.body) });
    const r = respostas.shift();
    return r ? Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'teste', usage: { input_tokens: 1, output_tokens: 1 }, stop_sequence: null, ...r }) : new Response('{}', { status: 400 });
  });
  return pedidos;
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('fonte da IA', () => {
  it('Claude tem prioridade, depois freellmapi, depois regras', () => {
    const f = { FREELLMAPI_URL: 'https://x', FREELLMAPI_API_KEY: 'k' };
    expect(fonteIa({ ...f, ANTHROPIC_API_KEY: 'a' })).toBe('claude');
    expect(fonteIa(f)).toBe('freellmapi');
    expect(fonteIa({ FREELLMAPI_URL: 'https://x' })).toBe('regras');
  });
});

describe('máscara', () => {
  const m = criarMascara([{ marcador: 'CONTATO', valores: ['João Pereira', 'João'], exibir: 'João' }]);
  it('esconde nomes, e-mail, telefone e documentos, e preserva valores', () => {
    const t = m.ocultar('João Pereira, joao@x.com.br, (66) 99999-1234, 529.982.247-25, 11.222.333/0001-81, R$ 1.000.000,00 em 2023/24');
    expect(t).not.toMatch(/João|joao@|99999|529\.982|11\.222/);
    expect(t).toContain('R$ 1.000.000,00 em 2023/24');
  });
  it('não mexe no meio de outra palavra', () => expect(m.ocultar('Joãozinho')).toBe('Joãozinho'));
  it('revela o marcador mesmo partido no streaming', () => {
    const f = m.revelarFluxo();
    expect(['Oi [CON', 'TA', 'TO], veja [1] e [', 'fim'].map((x) => f.push(x)).join('') + f.fim()).toBe('Oi João, veja [1] e [fim');
  });
});

describe('agente do Broadcast pelo freellmapi', () => {
  const historico = [{ de: 'humano' as const, texto: 'Oi João, aqui é o Ricardo.' }, { de: 'contato' as const, texto: 'Sou o João da Fazenda Boa Vista, CPF 529.982.247-25. Qual a parcela?' }];
  it('não manda dados pessoais e devolve os nomes na resposta', async () => {
    const pedidos = ligar([
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'transferir_para_humano', input: { motivo: 'pedido' } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Pronto, [CONTATO]. O [CONSULTOR] fala com a [EMPRESA].' }] },
    ]);
    const r = await responder('whatsapp', c, 'Ricardo Lima', historico);
    expect(r.fonte).toBe('freellmapi');
    expect(r.msgs.at(-1)!.texto).toBe('Pronto, João. O Ricardo Lima fala com a Fazenda Boa Vista.');
    expect(pedidos).toHaveLength(2);
    for (const p of pedidos) { expect(p.url).toBe('https://ia.exemplo.com/v1/messages'); expect(p.corpo).not.toMatch(PESSOAIS); }
  });
  it('cai nas regras quando o freellmapi falha', async () => {
    ligar([]);
    const r = await responder('whatsapp', c, 'Ricardo Lima', historico);
    expect(r.fonte).toBe('regras'); expect(r.erro).toBeTruthy(); expect(r.msgs.length).toBeGreaterThan(0);
  });
});

describe('Agrotech pelo freellmapi', () => {
  const d = { local: { lat: -12.5452, lon: -55.7211, nome: 'Fazenda Boa Vista', ibge: 5107925 }, ndviSerie: [{ d: '2024-01-10', ndvi: 0.81 }], alertas: [{ nivel: 'info', texto: 'Sorriso teve veranico.' }], exemplo: false } as unknown as Dossie;
  it('tira nome, município e coordenadas do dossiê', () => {
    const { prompt, mascara } = pedidoFreellmapi(d, { nome: 'João Pereira', municipio: 'Sorriso/MT', areaHa: 3200 });
    expect(prompt).not.toMatch(PESSOAIS); expect(prompt).not.toMatch(/12\.5452|55\.7211|5107925/);
    expect(prompt).toContain('0.81');
    expect(mascara.revelar('[CONTA]')).toBe('João Pereira');
  });
  it('erro do freellmapi chega à rota, que mostra o parecer das regras', async () => {
    ligar([]);
    await expect(analisar(d, { nome: 'João Pereira' }).next()).rejects.toThrow();
  });
});
