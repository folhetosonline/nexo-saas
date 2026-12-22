import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { RCS_REAL, PALAVRAS_SAIR, PALAVRAS_VOLTAR, errosEnvioReal, montarConteudo, valoresPara } from '@/lib/broadcast/envio';
import type { Contato, Passo } from '@/lib/broadcast/canais';
import { e164, assinaturaValida } from '@/lib/broadcast/twilio';

vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({ db: {}, schema: {} }));

const passo: Passo = { id: 'p', dia: 1, canal: 'rcs', condicao: 'todos', titulo: 'Consórcio para {{primeiro_nome}}', texto: 'Simulação para {{area}} de {{cultura}} em {{municipio}}, {{primeiro_nome}}.', botoes: 'Quero simular\nAgora não', formato: 'texto', midia: 'silos' };
const c: Contato = { id: 'x', nome: 'Carla Antunes', cargo: null, empresa: 'Fazenda Boa Vereda', contaId: 'a', tipo: 'produtor', municipio: 'Sorriso', uf: 'MT', cultura: 'Soja', areaHa: 1138, etapa: null, email: null, telefone: '+5565999990000', whatsappOptIn: false, optOut: false, smsOptIn: true };

describe('RCS real (Twilio)', () => {
  it('numera as variáveis e reaproveita o mesmo número', () => {
    const { nomes, conteudo } = montarConteudo(passo, 'https://app.exemplo');
    expect(nomes).toEqual(['primeiro_nome', 'area', 'cultura', 'municipio']);
    expect(conteudo.card!.title).toBe('Consórcio para {{1}}');
    expect(conteudo.card!.body).toContain('{{4}}, {{1}}.');
    expect(conteudo.card!.body.endsWith(RCS_REAL.optout)).toBe(true);
    expect(conteudo.card!.media).toEqual(['https://app.exemplo/broadcast/silos.jpg']);
    expect(conteudo.card!.actions.map((a) => a.title)).toEqual(['Quero simular', 'Agora não']);
    expect(valoresPara(nomes, c, 'Ana')).toEqual({ 1: 'Carla', 2: '1.138 ha', 3: 'soja', 4: 'Sorriso' });
  });
  it('SMS de reserva cabe em 160 e leva o PARE', () => {
    const longo = { ...passo, texto: 'x '.repeat(400) + '{{municipio}}' };
    const { conteudo } = montarConteudo(longo, '');
    expect(conteudo.sms.length).toBeLessThanOrEqual(RCS_REAL.smsMax);
    expect(conteudo.sms).toMatch(/PARE/);
    expect(conteudo.sms).not.toMatch(/\{\{[^}]*$/);
  });
  it('vídeo usa o mp4 e carrossel é recusado', () => {
    expect(montarConteudo({ ...passo, formato: 'midia', midia: 'frota' }, 'https://a.b').conteudo.card!.media).toEqual(['https://a.b/broadcast/frota.mp4']);
    expect(errosEnvioReal({ ...passo, formato: 'carrossel' }).length).toBeGreaterThan(0);
    expect(errosEnvioReal({ ...passo, botoes: 'Uma sugestão comprida demais' })[0]).toMatch(/20/);
    expect(errosEnvioReal(passo)).toEqual([]);
  });
  it('reconhece pedidos de saída', () => {
    for (const t of ['SAIR', 'parar', ' Stop', 'Cancelar por favor']) expect(PALAVRAS_SAIR.test(t)).toBe(true);
    expect(PALAVRAS_SAIR.test('Quero simular')).toBe(false);
    for (const t of ['PARE', 'VOLTAR', 'entrar']) expect(t === 'PARE' ? PALAVRAS_SAIR.test(t) : PALAVRAS_VOLTAR.test(t)).toBe(true);
  });
});

describe('telefone e assinatura', () => {
  it('normaliza celulares brasileiros', () => {
    expect(e164('(65) 99999-0000')).toBe('+5565999990000');
    expect(e164('+55 65 99999-0000')).toBe('+5565999990000');
    expect(e164('5565999990000')).toBe('+5565999990000');
    expect(e164('123')).toBeNull();
    expect(e164('+55 31 9772-8111')).toBe('+5531997728111'); // celular no formato antigo ganha o 9
    expect(e164('31 3772-8111')).toBeNull(); // fixo não recebe SMS
    expect(e164('031 99772-8111')).toBe('+5531997728111');
    expect(e164('+1 415 555 0100')).toBe('+14155550100');
  });
  it('confere X-Twilio-Signature', () => {
    const url = 'https://app.exemplo/api/broadcast/rcs/status?org=1', p = { MessageSid: 'SM1', MessageStatus: 'delivered' };
    const sig = createHmac('sha1', 'tok').update(url + 'MessageSidSM1MessageStatusdelivered').digest('base64');
    expect(assinaturaValida('tok', url, p, sig)).toBe(true);
    expect(assinaturaValida('outro', url, p, sig)).toBe(false);
  });
});
