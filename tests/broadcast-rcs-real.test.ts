import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { RCS_REAL, PALAVRAS_SAIR, errosEnvioReal, montarConteudo, valoresPara } from '@/lib/broadcast/envio';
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
    expect(conteudo.card.title).toBe('Consórcio para {{1}}');
    expect(conteudo.card.body).toContain('{{4}}, {{1}}.');
    expect(conteudo.card.body.endsWith(RCS_REAL.optout)).toBe(true);
    expect(conteudo.card.media).toEqual(['https://app.exemplo/broadcast/silos.jpg']);
    expect(conteudo.card.actions.map((a) => a.title)).toEqual(['Quero simular', 'Agora não']);
    expect(valoresPara(nomes, c, 'Ana')).toEqual({ 1: 'Carla', 2: '1.138 ha', 3: 'soja', 4: 'Sorriso' });
  });
  it('SMS de reserva cabe em 160 e leva o SAIR', () => {
    const longo = { ...passo, texto: 'x '.repeat(400) + '{{municipio}}' };
    const { conteudo } = montarConteudo(longo, '');
    expect(conteudo.sms.length).toBeLessThanOrEqual(RCS_REAL.smsMax);
    expect(conteudo.sms).toMatch(/SAIR/);
    expect(conteudo.sms).not.toMatch(/\{\{[^}]*$/);
  });
  it('vídeo usa o mp4 e carrossel é recusado', () => {
    expect(montarConteudo({ ...passo, formato: 'midia', midia: 'frota' }, 'https://a.b').conteudo.card.media).toEqual(['https://a.b/broadcast/frota.mp4']);
    expect(errosEnvioReal({ ...passo, formato: 'carrossel' }).length).toBeGreaterThan(0);
    expect(errosEnvioReal({ ...passo, botoes: 'Uma sugestão comprida demais' })[0]).toMatch(/20/);
    expect(errosEnvioReal(passo)).toEqual([]);
  });
  it('reconhece pedidos de saída', () => {
    for (const t of ['SAIR', 'parar', ' Stop', 'Cancelar por favor']) expect(PALAVRAS_SAIR.test(t)).toBe(true);
    expect(PALAVRAS_SAIR.test('Quero simular')).toBe(false);
  });
});

describe('telefone e assinatura', () => {
  it('normaliza celulares brasileiros', () => {
    expect(e164('(65) 99999-0000')).toBe('+5565999990000');
    expect(e164('+55 65 99999-0000')).toBe('+5565999990000');
    expect(e164('5565999990000')).toBe('+5565999990000');
    expect(e164('123')).toBeNull();
  });
  it('confere X-Twilio-Signature', () => {
    const url = 'https://app.exemplo/api/broadcast/rcs/status?org=1', p = { MessageSid: 'SM1', MessageStatus: 'delivered' };
    const sig = createHmac('sha1', 'tok').update(url + 'MessageSidSM1MessageStatusdelivered').digest('base64');
    expect(assinaturaValida('tok', url, p, sig)).toBe(true);
    expect(assinaturaValida('outro', url, p, sig)).toBe(false);
  });
});

import { propensao, cartaPorArea } from '@/lib/engines/propensao';
import { normalizarCampanha, passoDe } from '@/lib/broadcast/campanha';
import { textoFinal } from '@/lib/broadcast/disparo';
import { regras } from '@/lib/broadcast/ia';

describe('máquina de vendas', () => {
  const base = { areaHa: 1200, cultura: 'Soja', uf: 'MT', carStatus: 'ativo', scoreCredito: 75, etapa: 'qualificada', interacoes30d: 2, respondeu: false, smsOptIn: true, whatsappOptIn: false, optOut: false };
  it('propensão premia porte, crédito e momento e zera opt-out', () => {
    const p = propensao(base);
    expect(p.score).toBeGreaterThanOrEqual(70); expect(p.faixa).toBe('quente');
    expect(p.criterios.reduce((t, c) => t + c.max, 0)).toBe(100);
    expect(propensao({ ...base, areaHa: 30, cultura: 'hortaliças', uf: 'AM', etapa: 'perdida', scoreCredito: 30 }).faixa).toBe('frio');
    expect(propensao({ ...base, optOut: true }).score).toBe(0);
  });
  it('carta sugerida cresce com a área e respeita os limites', () => {
    expect(cartaPorArea(30)).toBe(200_000);
    expect(cartaPorArea(1000)).toBeGreaterThan(cartaPorArea(500));
    expect(cartaPorArea(100_000)).toBe(5_000_000);
  });
  it('valida campanha e mídia própria', () => {
    expect(normalizarCampanha({ texto: 'oi', midia: 'http://x.com/a.jpg' }).erros.join()).toMatch(/https/);
    expect(normalizarCampanha({ texto: 'oi', midia: 'https://x.com/a.jpg' }).erros).toEqual([]);
    expect(normalizarCampanha({ texto: 'oi', formato: 'card' }).erros.join()).toMatch(/título/);
    expect(passoDe(normalizarCampanha({ texto: 'oi', titulo: 't', formato: 'card', midia: 'https://x.com/v.mp4' }).c).formato).toBe('midia');
  });
  it('texto simples leva link do contato, oferta e SAIR', () => {
    const t = textoFinal('{{primeiro_nome}}, {{carta}} para {{bem}}: {{link}}', c, 'Ana', 'https://a/o/x?r=1', { carta: 'R$ 1.000.000', bem: 'silo' });
    expect(t).toBe('Carla, R$ 1.000.000 para silo: https://a/o/x?r=1\n\nResponda SAIR para não receber.');
    expect(textoFinal('Oi', c, 'Ana', 'https://l')).toContain('Oi\nhttps://l');
  });
  it('card de campanha ganha botão com link rastreável', () => {
    const { nomes, conteudo } = montarConteudo(passo, 'https://a', { botaoLink: { titulo: 'Ver a oferta', base: 'https://a/o/x?r=' } });
    expect(conteudo.card.actions[0]).toMatchObject({ type: 'URL', url: `https://a/o/x?r={{${nomes.indexOf('ref') + 1}}}` });
    expect(conteudo.card.actions.length).toBeLessThanOrEqual(4);
  });
  it('IA por regras escreve e orienta', () => {
    const s = regras({ objetivo: 'simulacao', formato: 'texto', historico: [], segmento: { total: 10, comOptIn: 4, quentes: 3, mornos: 5, culturas: [], ufs: [], bens: [], areaMediana: null, cartaMediana: null } });
    expect(s.texto).toContain('{{link}}'); expect(s.dicas.length).toBeGreaterThanOrEqual(3);
  });
});
