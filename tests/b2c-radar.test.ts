import { describe, expect, it } from 'vitest';
import { anoValido, lerPessoas, lerSegmento, nivelEngajamento, segmentoParaQuery } from '@/lib/consumo/regras';
import { codigoCupom, cupomPara, desconto, direcaoDaCamera, lerOfertas, lojaMaisPerto, novoConteudo, preco, rotaAte, vencido, voltaCurta } from '@/lib/encarte/regras';
import { PESOS_PADRAO, lerSinal } from '@/lib/engines/listening';
import { fonteDe, somar100, sugerirPesos, tendencias } from '@/lib/engines/tendencias';
import { MODULOS, MODULO_IDS, moduloDaRota, moduloDoTipo } from '@/lib/modulos';
import { lerCsv } from '@/lib/contatos/planilha';

describe('módulos B2B e B2C', () => {
  it('telas próprias trocam o módulo e o consumidor não aparece nos módulos de empresa', () => {
    expect(moduloDaRota('/audiencias')).toBe('cdp'); expect(moduloDaRota('/encartes/x')).toBe('encarte'); expect(moduloDaRota('/radar')).toBeNull(); expect(moduloDoTipo('consumidor')).toBe('cdp');
    for (const m of MODULO_IDS) expect(MODULOS[m].tipos.includes('consumidor')).toBe(MODULOS[m].linha === 'b2c');
  });
});
describe('CDP', () => {
  it('lê planilha de consumidores e só marca autorização explícita', () => {
    const r = lerPessoas(lerCsv('Nome;Celular;E-mail;Nascimento;Classe;Cidade;UF;Gosta;Autoriza WhatsApp;Autoriza SMS\nAna;(11) 98765-4321;ANA@X.COM;12/03/1990;Classe b2;Osasco;sp;Vinho, queijo;Sim;não\n;11;;;;;;;;\nBeto;;;;;;;;;'));
    expect(r.semNome).toBe(1);
    expect(r.pessoas[0]).toMatchObject({ nome: 'Ana', email: 'ana@x.com', ano: 1990, classe: 'B', uf: 'SP', gosta: ['vinho', 'queijo'], whatsapp: true, rcs: false, emailOk: false });
    expect(r.pessoas[1]).toMatchObject({ nome: 'Beto', whatsapp: false, rcs: false });
  });
  it('segmento vai e volta pela URL e ignora valor inventado', () => {
    const s = lerSegmento('idade=25-34&idade=999&classe=A&classe=Z&cidade=Osasco&q=vinho');
    expect(s).toMatchObject({ idade: ['25-34'], classe: ['A'], cidade: ['Osasco'], q: 'vinho' }); expect(lerSegmento(segmentoParaQuery(s))).toEqual(s);
  });
  it('engajamento esfria depois de 90 dias', () => {
    const d = (n: number) => new Date(Date.now() - n * 864e5);
    expect([nivelEngajamento(80, d(1)), nivelEngajamento(30, d(1)), nivelEngajamento(80, d(120)), nivelEngajamento(0, null)]).toEqual(['alto', 'medio', 'baixo', 'sem']);
    expect(anoValido('1899')).toBeNull();
  });
});
describe('Encarte Vivo', () => {
  it('lê a lista colada de ofertas', () => {
    expect(lerOfertas('Café 500 g; 14,90; R$ 18,90; Mercearia\nPicanha R$ 69,90/kg\nArroz 5 kg; 27.9; mercearia\nSabão; Leve 3 pague 2\n\n')).toEqual([
      { nome: 'Café 500 g', preco: 'R$ 14,90', de: 'R$ 18,90', categoria: 'mercearia' }, { nome: 'Picanha', preco: 'R$ 69,90/kg' }, { nome: 'Arroz 5 kg', preco: 'R$ 27,90', categoria: 'mercearia' }, { nome: 'Sabão', preco: 'Leve 3 pague 2' }]);
    expect(preco('1.299')).toBe('R$ 1.299,00');
  });
  it('perto vale hoje, longe até amanhã, e nada passa da validade', () => {
    const c = { ...novoConteudo('Loja'), validade: '2026-12-30' }, agora = new Date('2026-12-24T23:30:00-03:00');
    expect(cupomPara(c, 'perto', agora).ate.toISOString()).toBe('2026-12-25T02:59:59.000Z'); expect(cupomPara(c, 'longe', agora).ate.toISOString()).toBe('2026-12-26T02:59:59.000Z');
    expect(cupomPara({ ...c, validade: '2026-12-24' }, 'longe', agora).ate.toISOString()).toBe('2026-12-25T02:59:59.000Z'); expect(vencido(c, new Date('2026-12-31T03:00:01Z'))).toBe(true);
  });
  it('acha a loja mais perto e monta a rota mesmo sem coordenada', () => {
    const l = (id: string, lat: number | null, lon: number | null) => ({ id, nome: id, endereco: 'Rua A, 1', lat, lon }), r = lojaMaisPerto({ lat: -23.55, lon: -46.63 }, [l('longe', -22.9, -47.06), l('perto', -23.56, -46.64), l('sem', null, null)])!;
    expect(r.loja.id).toBe('perto'); expect(r.km).toBeGreaterThan(1); expect(r.km).toBeLessThan(2); expect(rotaAte(l('sem', null, null))).toContain('destination=sem%2C+Rua+A%2C+1'); expect(lojaMaisPerto({ lat: 0, lon: 0 }, [])).toBeNull();
  });
  it('a câmera aponta para onde o celular gira', () => {
    expect(direcaoDaCamera(0, 90, 0).yaw).toBeCloseTo(0); expect(direcaoDaCamera(-30, 90, 0).yaw).toBeCloseTo(30); expect(direcaoDaCamera(0, 110, 0).pitch).toBeCloseTo(20); expect(voltaCurta(350)).toBe(-10);
  });
  it('desconto só com preços comparáveis', () => { expect(desconto({ preco: 'R$ 27,90', de: 'R$ 32,90' })).toBe(15); expect(desconto({ preco: 'R$ 1,00/kg', de: 'R$ 2,00/un' })).toBeNull(); expect(desconto({ preco: 'Leve 3', de: 'R$ 2,00' })).toBeNull(); });
  it('código do cupom sem letras que confundem', () => expect(codigoCupom(new Uint8Array(256).map((_, i) => i).slice(0, 6))).toMatch(/^[A-HJKMNP-Z2-9]{6}$/));
});
describe('Radar de tendências', () => {
  const ha = (d: number) => new Date(Date.now() - d * 864e5), sinal = { connector: 'reddit', externalId: 'x', author: 'a', title: null, body: 'Preciso de consórcio para trator', topic: 'consórcio', publishedAt: ha(2), comments: 60 };
  it('compara com o período anterior', () => {
    const t = tendencias([...[1, 2, 3].map((d) => ({ topic: 'pix', publishedAt: ha(d) })), { topic: 'pix', publishedAt: ha(40) }, { topic: 'novo', publishedAt: ha(3) }, { topic: 'velho', publishedAt: ha(90) }], 30);
    expect(t).toEqual([{ tema: 'pix', agora: 3, antes: 1, variacao: 200 }, { tema: 'novo', agora: 1, antes: 0, variacao: null }]); expect([fonteDe('rss'), fonteDe('academia'), fonteDe('youtube')]).toEqual(['web', 'academia', 'redes']);
  });
  it('pesos mudam a prioridade e sempre somam 100', () => {
    const o = [{ id: '1', modulo: 'agro', nome: 'Consórcio', termos: ['consórcio'] }], normal = lerSinal(sinal, o), so = lerSinal(sinal, o, [], Date.now(), { aderencia: 0, momento: 100, decisao: 0, discussao: 0 });
    expect(normal.prioridade).toBe(35 + 25 + 15); expect(so.prioridade).toBe(100); expect(Object.values(somar100({ aderencia: 1, momento: 1, decisao: 1, discussao: 0 })).reduce((a, b) => a + b)).toBe(100); expect(somar100({ aderencia: 0, momento: 0, decisao: 0, discussao: 0 })).toEqual(PESOS_PADRAO);
  });
  it('sugere pesos só com resultado suficiente', () => {
    const l = (p: number[], convertido: boolean) => ({ convertido, l: { partes: p.map((pontos, i) => ({ nome: '', motivo: '', pontos, max: Object.values(PESOS_PADRAO)[i] })) } });
    expect(sugerirPesos([l([35, 0, 0, 0], true)], PESOS_PADRAO)).toBeNull();
    const s = sugerirPesos([...Array(5)].flatMap(() => [l([10, 25, 0, 0], true), l([10, 0, 0, 20], false)]), PESOS_PADRAO)!; expect(s.momento).toBeGreaterThan(25); expect(s.discussao).toBeLessThan(20); expect(Object.values(s).reduce((a, b) => a + b)).toBe(100);
  });
});
