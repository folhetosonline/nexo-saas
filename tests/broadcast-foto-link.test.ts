import { afterEach, describe, expect, it, vi } from 'vitest';
import { contatoDigitado } from '@/lib/broadcast/teste';
import { linkValido, midiaDe, validar, type Passo } from '@/lib/broadcast/canais';
import { errosEnvioReal, errosLivre, limparPasso, montarConteudo, textoSms } from '@/lib/broadcast/envio';
import { montarVonage } from '@/lib/broadcast/vonage';
import { ehHevc, tipoDoArquivo } from '@/lib/broadcast/arquivo';
import { componentesTemplate, formatoTemplate, mensagemLivre } from '@/lib/broadcast/whatsapp';

vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({ db: {}, schema: {} }));
afterEach(() => vi.unstubAllGlobals());

const U = '0b8f0c1e-1111-4222-8333-444455556666', FOTO = `m/${U}.jpg`, VIDEO = `m/${U}.mp4`, B = 'https://a.b', ana = contatoDigitado({ nome: 'Ana Lima', celular: '' }, 0);
const rcs: Passo = { id: 'p', dia: 0, canal: 'rcs', condicao: 'todos', titulo: 'Oferta', texto: 'Oi {{primeiro_nome}}', botoes: 'Quero\nDepois', formato: 'foto', midia: FOTO, link: 'https://site.com.br/x', linkTexto: 'Ver site' };
const wa: Passo = { ...rcs, canal: 'whatsapp' };

describe('mídia e link', () => {
  it('só aceita mídia do NEXO ou enviada, do tipo certo', () => {
    expect(midiaDe('silos', 'foto')).toBe('/broadcast/silos.jpg'); expect(midiaDe(FOTO, 'foto')).toBe(`/${FOTO}`); expect(midiaDe(VIDEO, 'video')).toBe(`/${VIDEO}`);
    for (const x of [FOTO, '../x.mp4', 'https://mal.com/a.mp4', '__proto__', undefined]) expect(midiaDe(x, 'video')).toBeNull();
  });
  it('link do botão precisa ser https de verdade', () => {
    expect(linkValido('https://site.com.br/x?a=1')).toBe(true);
    for (const x of ['http://site.com', 'javascript:alert(1)', 'https://a:b@site.com', 'https://local', '', undefined]) expect(linkValido(x)).toBe(false);
    expect(validar({ ...rcs, link: 'site.com' }, []).erros.join()).toMatch(/https/);
    expect(validar({ ...rcs, linkTexto: '' }, []).erros.join()).toMatch(/texto do botão/);
    expect(validar(rcs, []).erros).toEqual([]);
  });
  it('limparPasso mantém link e mídia', () => expect(limparPasso(rcs)).toMatchObject({ formato: 'foto', midia: FOTO, link: rcs.link, linkTexto: 'Ver site' }));
  it('reconhece o arquivo pelo conteúdo', () => {
    const b = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
    expect(tipoDoArquivo(b('\xff\xd8\xff\xe0'))?.ext).toBe('jpg'); expect(tipoDoArquivo(b('\x89PNG\r\n'))?.ext).toBe('png'); expect(tipoDoArquivo(b('\0\0\0\x20ftypisom'))?.ext).toBe('mp4');
    expect(tipoDoArquivo(b('\0\0\0\x20ftypqt  '))).toBeNull(); expect(tipoDoArquivo(b('\0\0\0\x20ftypheic'))).toBeNull(); expect(tipoDoArquivo(b('<html>'))).toBeNull();
    expect(ehHevc(Buffer.from('xxhvc1xx'))).toBe(true); expect(ehHevc(Buffer.from('xxavc1xx'))).toBe(false);
  });
});
describe('RCS', () => {
  it('Twilio: card com a foto e o botão que abre o site antes das respostas', () => {
    const card = montarConteudo(rcs, B).conteudo.card!;
    expect(card.media).toEqual([`${B}/${FOTO}`]);
    expect(card.actions[0]).toEqual({ type: 'URL', title: 'Ver site', url: rcs.link }); expect(card.actions.slice(1).map((a) => a.title)).toEqual(['Quero', 'Depois']);
    expect(montarConteudo({ ...rcs, formato: 'midia', midia: VIDEO }, B).conteudo.card!.media).toEqual([`${B}/${VIDEO}`]);
  });
  it('link conta no limite de botões', () => expect(errosEnvioReal({ ...rcs, botoes: 'a\nb\nc\nd' }).join()).toMatch(/3 sugestões/));
  it('Vonage: open_url', () => expect(JSON.stringify(montarVonage(rcs, ana, 'V', B))).toContain('"type":"open_url","text":"Ver site"'));
  it('SMS leva o link do site', () => { const t = textoSms({ ...rcs, texto: 'palavra '.repeat(50) }, B, (x) => x); expect(t).toContain(rcs.link); expect(t).toMatch(/PARE/); expect(t.length).toBeLessThanOrEqual(160); });
});
describe('WhatsApp', () => {
  it('mensagem livre com foto e link', () => expect(mensagemLivre(wa, ana, 'V', B)).toMatchObject({ type: 'interactive', interactive: { type: 'cta_url', header: { type: 'image', image: { link: `${B}/${FOTO}` } }, body: { text: 'Oi Ana' }, action: { name: 'cta_url', parameters: { display_text: 'Ver site', url: rcs.link } } } }));
  it('mensagem livre com vídeo: botões de resposta, ou legenda com PARE', () => {
    const v = { ...wa, formato: 'midia' as const, midia: VIDEO, link: '' };
    expect(mensagemLivre(v, ana, 'V', B)).toMatchObject({ interactive: { type: 'button', header: { type: 'video' } } });
    const s = mensagemLivre({ ...v, botoes: '' }, ana, 'V', B) as { type: string; video: { link: string; caption: string } };
    expect(s.type).toBe('video'); expect(s.video.caption).toMatch(/^Oi Ana[\s\S]*PARE/);
    expect(mensagemLivre({ ...v, formato: 'texto', botoes: '' }, ana, 'V', B)).toMatchObject({ type: 'text' });
  });
  it('carrossel e mais de 3 botões não saem livres', () => { expect(errosLivre({ ...wa, formato: 'carrossel' })).toHaveLength(1); expect(errosLivre({ ...wa, link: '', botoes: '1\n2\n3\n4' })).toHaveLength(1); expect(errosLivre(wa)).toEqual([]); });
  it('template com foto no cabeçalho e botão de link', () => {
    const cs = componentesTemplate({ nome: 'n', categoria: 'MARKETING', corpo: 'Oi {{primeiro_nome}}', botoes: ['Quero'], foto: FOTO, link: { url: rcs.link!, texto: 'Ver site' }, exemplos: { primeiro_nome: 'Ana' } } as never, { [FOTO]: 'H' }) as { type: string; format?: string; buttons?: { type: string }[] }[];
    expect(cs.find((c) => c.type === 'HEADER')).toMatchObject({ format: 'IMAGE', example: { header_handle: ['H'] } });
    expect(cs.find((c) => c.type === 'BUTTONS')!.buttons!.map((b) => b.type)).toEqual(['URL', 'QUICK_REPLY']);
    expect(formatoTemplate({ components: cs } as never)).toBe('foto');
  });
});
describe('enviar do próprio WhatsApp', () => {
  it('texto com o link da mídia e do site; sem o da mídia quando o arquivo vai junto', async () => {
    const { textoProprio } = await import('@/lib/broadcast/envio'), f = () => 'Oi Ana';
    expect(textoProprio(wa, B, f)).toBe(`Oi Ana\n\nFoto: ${B}/${FOTO}\n\nVer site: ${rcs.link}`);
    expect(textoProprio({ ...wa, formato: 'midia', midia: 'silos', link: '' }, B, f)).toBe(`Oi Ana\n\nVídeo: ${B}/v/silos`);
    expect(textoProprio(wa, B, f, { comArquivo: true })).toBe(`Oi Ana\n\nVer site: ${rcs.link}`);
  });
});
describe('passo de WhatsApp pronto', () => {
  it('todo módulo tem um texto de partida que passa na validação', async () => {
    const { WHATSAPP_INICIAL } = await import('@/lib/broadcast/reguas');
    for (const x of Object.values(WHATSAPP_INICIAL)) expect(validar({ id: 'n', dia: 0, canal: 'whatsapp', condicao: 'todos', ...x }, []).erros).toEqual([]);
  });
  it('aviso de tamanho diz quanto o texto chega a ter', () => expect(validar({ id: 'e', dia: 0, canal: 'email', condicao: 'todos', assunto: 'x'.repeat(63), texto: 'descadastre-se' }, []).avisos.join()).toMatch(/chega a 63/));
});
