import { describe, expect, it, vi } from 'vitest';
import { createHmac, generateKeyPairSync } from 'node:crypto';
import type { Contato, Passo } from '@/lib/broadcast/canais';
import { TARIFA_WA, custoBase, lerValor, rotasDisponiveis, tarifaPorDisparo, type EstadoRota } from '@/lib/broadcast/rotas';
import { limparChave, montarVonage, problemasVonage } from '@/lib/broadcast/vonage';
import { assinaturaMetaValida, componentesEnvio, lacunas, nexoPronto, numeroAtual, problemasWa, textoTemplate, type Template } from '@/lib/broadcast/whatsapp';

vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({ db: {}, schema: {} }));

const c: Contato = { id: 'x', nome: 'Carla Antunes', cargo: null, empresa: 'Fazenda Boa Vereda', contaId: 'a', tipo: 'produtor', municipio: 'Sorriso', uf: 'MT', cultura: 'Soja', areaHa: 1138, etapa: null, email: null, telefone: '+5565999990000', whatsappOptIn: true, optOut: false, smsOptIn: true };

describe('rotas e custo', () => {
  it('WhatsApp marketing usa a tabela da Meta e o total multiplica pela base', () => {
    expect(tarifaPorDisparo('whatsapp-cloud', { categoria: 'MARKETING' })).toBe(TARIFA_WA.MARKETING);
    expect(tarifaPorDisparo('whatsapp-cloud', { categoria: 'UTILITY' })).toBe(0.035);
    expect(custoBase(0.3217, 1000).total).toBe(321.7);
    expect(tarifaPorDisparo('vonage-rcs')).toBeNull();
    expect(tarifaPorDisparo('vonage-rcs', { override: 0.4 })).toBe(0.4);
  });
  it('lê preço digitado em português', () => {
    expect(lerValor('R$ 0,35')).toBe(0.35); expect(lerValor('1.234,50')).toBe(1234.5); expect(lerValor('')).toBeNull(); expect(lerValor('abc')).toBeNull();
  });
  it('só sai por rota ligada e pronta', () => {
    const e: EstadoRota[] = [
      { id: 'twilio-rcs', nome: 'Twilio', canal: 'rcs', api: '', ligada: false, configurada: true },
      { id: 'vonage-rcs', nome: 'Vonage', canal: 'rcs', api: '', ligada: true, configurada: true },
      { id: 'whatsapp-cloud', nome: 'WA', canal: 'whatsapp', api: '', ligada: true, configurada: false },
    ];
    expect(rotasDisponiveis(e, 'rcs').map((r) => r.id)).toEqual(['vonage-rcs']);
    expect(rotasDisponiveis(e, 'whatsapp')).toEqual([]);
  });
});

describe('Vonage', () => {
  const passo: Passo = { id: 'p', dia: 1, canal: 'rcs', condicao: 'todos', titulo: 'Consórcio para {{primeiro_nome}}', texto: 'Carta para {{area}} em {{municipio}}.', botoes: 'Quero simular\nAgora não', formato: 'texto', midia: 'silos' };
  it('monta o card já preenchido, com PARE e SMS de até 160', () => {
    const m = montarVonage(passo, c, 'Ana', 'https://app.exemplo/');
    expect(m.titulo).toBe('Consórcio para Carla');
    expect(m.texto).toMatch(/1\.138 ha em Sorriso\.\n\nResponda PARE/);
    expect(m.media).toBe('https://app.exemplo/broadcast/silos.jpg');
    expect(m.sugestoes).toEqual([{ type: 'reply', text: 'Quero simular', postback_data: 'b1' }, { type: 'reply', text: 'Agora não', postback_data: 'b2' }]);
    const longo = montarVonage({ ...passo, texto: 'palavra '.repeat(100) }, c, 'Ana', '');
    expect(longo.sms.length).toBeLessThanOrEqual(160); expect(longo.sms).toMatch(/PARE/);
  });
  it('aceita a chave privada colada sem quebras e diz o que falta', () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const achatada = pem.replace(/\n/g, ' ');
    expect(limparChave(achatada)).toBe(pem);
    expect(problemasVonage({}, {}, true).length).toBe(5);
    expect(problemasVonage({ apiKey: 'k', applicationId: '11111111-2222-3333-4444-555555555555', agentId: 'nexo' }, { apiSecret: 's', privateKey: pem }, true)).toEqual([]);
    expect(problemasVonage({ apiKey: 'k', applicationId: '11111111-2222-3333-4444-555555555555', agentId: 'nexo' }, { apiSecret: 's', privateKey: pem }, false)[0]).toMatch(/desligada/);
  });
});

describe('WhatsApp templates', () => {
  const t: Template = { id: '1', name: 'oferta', status: 'APPROVED', category: 'MARKETING', language: 'pt_BR', parameter_format: 'NAMED', components: [
    { type: 'HEADER', format: 'IMAGE' },
    { type: 'BODY', text: 'Olá {{primeiro_nome}}, carta para {{municipio}}.' },
    { type: 'FOOTER', text: 'Responda PARE para não receber.' },
    { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Quero simular' }, { type: 'URL', text: 'Ver oferta', url: 'https://x/o/{{1}}' }] },
  ] };
  it('acha as lacunas: mídia, variáveis e fim do link', () => {
    expect(lacunas(t).map((l) => l.chave)).toEqual(['header:midia', 'body:primeiro_nome', 'body:municipio', 'button:1']);
  });
  it('monta os componentes do envio com nomes', () => {
    const v = { 'header:midia': 'https://x/a.jpg', 'body:primeiro_nome': 'Carla', 'body:municipio': 'Sorriso', 'button:1': 'abc' };
    expect(componentesEnvio(t, v)).toEqual([
      { type: 'header', parameters: [{ type: 'image', image: { link: 'https://x/a.jpg' } }] },
      { type: 'body', parameters: [{ type: 'text', parameter_name: 'primeiro_nome', text: 'Carla' }, { type: 'text', parameter_name: 'municipio', text: 'Sorriso' }] },
      { type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: 'abc' }] },
    ]);
    expect(textoTemplate(t, v)).toContain('Olá Carla, carta para Sorriso.');
  });
  it('posicional não leva parameter_name', () => {
    const p = { ...t, parameter_format: 'POSITIONAL' as const, components: [{ type: 'BODY' as const, text: 'Oi {{1}}' }] };
    expect(componentesEnvio(p, { 'body:1': 'Carla' })).toEqual([{ type: 'body', parameters: [{ type: 'text', text: 'Carla' }] }]);
  });
  it('confere a assinatura da Meta e diz o que falta', () => {
    const corpo = '{"a":1}', sig = `sha256=${createHmac('sha256', 'seg').update(corpo).digest('hex')}`;
    expect(assinaturaMetaValida('seg', corpo, sig)).toBe(true);
    expect(assinaturaMetaValida('outro', corpo, sig)).toBe(false);
    expect(problemasWa({}, {}, true).length).toBe(3);
  });
});

describe('chave do número de WhatsApp (teste ou NEXO)', () => {
  const teste = { phoneNumberId: '1234567', wabaId: '7654321' }, nexo = { ...teste, nexoPhoneNumberId: '1111111', nexoWabaId: '2222222' };
  it('só libera a NEXO com os dados dela, e o token pode ser o mesmo', () => {
    expect(nexoPronto(teste, { token: 't' })).toBe(false);
    expect(nexoPronto(nexo, { token: 't' })).toBe(true);
    expect(nexoPronto(nexo, {})).toBe(false);
  });
  it('sem escolha vale o de teste; com NEXO incompleta não cai no de teste em silêncio', () => {
    expect(numeroAtual(teste)).toBe('teste');
    expect(problemasWa(teste, { token: 't' }, true)).toEqual([]);
    expect(problemasWa({ ...teste, numero: 'nexo' }, { token: 't' }, true).join()).toMatch(/NEXO/);
    expect(problemasWa({ ...nexo, numero: 'nexo' }, { token: 't' }, true)).toEqual([]);
  });
});
