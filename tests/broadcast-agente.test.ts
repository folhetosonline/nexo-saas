import { describe, expect, it } from 'vitest';
import { validar, type Contato } from '@/lib/broadcast/canais';
import { responderRegras } from '@/lib/broadcast/agente';

const c: Contato = { id: 'c1', nome: 'João Silva', cargo: 'Produtor', empresa: 'Fazenda Boa Vista', contaId: 'a1', tipo: 'produtor', municipio: 'Sorriso', uf: 'MT', cultura: 'Soja', areaHa: 1200, etapa: 'pesquisa', email: 'j@x.com', telefone: '+55 65 99999-0000', whatsappOptIn: true, optOut: false };
const fala = (texto: string) => [{ de: 'contato' as const, texto }];

describe('agente por regras', () => {
  it('simula parcela quando pedem valor', () => {
    const r = responderRegras('whatsapp', c, 'Ana', fala('Quanto fica a parcela de uma colheitadeira de 2 milhões?'));
    expect(r.msgs.some((m) => m.de === 'ferramenta' && m.texto.startsWith('simular_consorcio'))).toBe(true);
    expect(r.msgs.at(-1)!.texto).toMatch(/R\$/);
    expect(r.encerrado).toBe(false);
  });
  it('agenda reunião com dia citado', () => {
    const r = responderRegras('rcs', c, 'Ana', fala('Pode ser quinta 10h'));
    expect(r.msgs.some((m) => m.texto.startsWith('agendar_reuniao'))).toBe(true);
    expect(r.msgs.at(-1)!.texto).toMatch(/10h/);
  });
  it('respeita opt-out e encerra', () => {
    const r = responderRegras('whatsapp', c, 'Ana', fala('Pare de mandar mensagem'));
    expect(r.encerrado).toBe(true);
    expect(r.msgs.some((m) => m.texto.startsWith('registrar_optout'))).toBe(true);
  });
  it('transfere para humano', () => {
    const r = responderRegras('li_messenger', c, 'Ana', fala('Quero falar com uma pessoa'));
    expect(r.encerrado).toBe(true);
  });
});

describe('templates de mídia', () => {
  const amostra = [c];
  it('carrossel precisa de 2 a 10 cards', () => {
    const v = validar({ id: 'x', dia: 0, canal: 'rcs', condicao: 'todos', texto: '', formato: 'carrossel', cards: [{ titulo: 'A', texto: 'a', midia: 'silos' }] }, amostra);
    expect(v.erros.join()).toMatch(/2/);
  });
  it('card de WhatsApp acima de 160 caracteres é bloqueado', () => {
    const card = { texto: 'a'.repeat(161), midia: 'silos', botoes: 'Quero' };
    const v = validar({ id: 'x', dia: 0, canal: 'whatsapp', condicao: 'todos', texto: 'Oi {{primeiro_nome}}', formato: 'carrossel', cards: [card, { ...card, texto: 'ok' }] }, amostra);
    expect(v.erros.join()).toMatch(/160/);
  });
});
