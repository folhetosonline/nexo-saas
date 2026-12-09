import { describe, expect, it } from 'vitest';
import { validar, type Contato } from '@/lib/broadcast/canais';
import { REGUAS } from '@/lib/broadcast/reguas';
import { simular } from '@/lib/broadcast/simulacao';

const mk = (i: number, p: Partial<Contato> = {}): Contato => ({ id: `c${i}`, nome: `Contato ${i} Silva`, cargo: 'Diretor', empresa: `Fazenda ${i}`, contaId: `a${i}`, tipo: 'produtor', municipio: 'Sorriso', uf: 'MT', cultura: 'Soja', areaHa: 1200, etapa: 'pesquisa', email: `c${i}@x.com`, telefone: '+55 65 99999-0000', whatsappOptIn: i % 2 === 0, optOut: false, ...p });
const publico = Array.from({ length: 120 }, (_, i) => mk(i));

describe('broadcast', () => {
  it('modelos prontos passam nos limites dos canais', () => {
    for (const r of REGUAS) for (const p of r.passos) expect(validar(p, publico).erros).toEqual([]);
  });
  it('convite acima de 300 caracteres é bloqueado', () => {
    const v = validar({ id: 'x', dia: 0, canal: 'li_convite', condicao: 'nao_conectado', texto: 'a'.repeat(301) }, publico);
    expect(v.erros.join()).toMatch(/300/);
  });
  it('simulação respeita opt-in, opt-out e é determinística', () => {
    const pub = [...publico, mk(999, { optOut: true })];
    const a = simular(REGUAS[0].passos, pub), b = simular(REGUAS[0].passos, pub);
    expect(a.totais).toEqual(b.totais);
    const wa = a.porPasso.find((p) => p.canal === 'whatsapp')!;
    expect(wa.pulados['sem opt-in de WhatsApp']).toBeGreaterThan(0);
    expect(a.porContato.find((x) => x.contato.id === 'c999')!.eventos).toEqual([]);
    // Messenger só para conexões
    for (const x of a.porContato) for (const e of x.eventos.filter((e) => e.canal === 'li_messenger' && e.tipo === 'enviado')) expect(x.perfil.grau === 1 || x.eventos.some((y) => y.tipo === 'aceitou' && y.dia <= e.dia)).toBe(true);
    expect(a.totais.reunioes).toBeGreaterThan(0);
  });
});
