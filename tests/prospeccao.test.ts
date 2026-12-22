import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/prospeccao/servico', () => ({ editarMensagem: async () => false }));
vi.mock('@/lib/prospeccao/verificar', () => ({}));
import { contemTermo, lerResposta, MODELOS, PERFIL_VAZIO, possiveisNomes, pontuar, preencher, proximoPasso, temasDoTexto, temperatura, verificar, type Candidato, type Evidencia, type Perfil } from '@/lib/prospeccao/motor';
import { atenderMcp, FERRAMENTAS, VERSAO_ATUAL } from '@/lib/prospeccao/mcp';

const agora = new Date('2026-12-22T12:00:00Z'), ha = (d: number) => new Date(agora.getTime() - d * 864e5).toISOString();
const ana: Candidato = { contatoId: 'c', contaId: 'a', nome: 'Ana Lima', cargo: 'Diretora de Compras', empresa: 'Rede Boa Vista', tipo: 'varejo', setor: 'Varejo e e-commerce', uf: 'SP', email: 'ana@x.com', telefone: '11999990000', linkedin: null, whatsappOptIn: false };
const perfil: Perfil = { ...PERFIL_VAZIO, setores: ['Varejo e e-commerce'], niveis: ['diretoria'], ufs: ['RJ'], obrigatorias: ['setores'] };
const ev = (sinal: Evidencia['sinal'], dias: number): Evidencia => ({ sinal, texto: 'x', em: ha(dias) });

describe('nota', () => {
  it('regra obrigatória elimina, preferência só tira pontos', () => {
    const n = pontuar(ana, perfil, [], agora)!;
    expect(n.motivos.map((m) => [m.regra, m.ok])).toEqual([['setores', true], ['niveis', true], ['ufs', false]]);
    expect(n.fit).toBeLessThan(100);
    expect(pontuar(ana, { ...perfil, obrigatorias: ['ufs'] }, [], agora)).toBeNull();
    expect(pontuar(ana, { ...perfil, excluir: ['boa vista'] }, [], agora)).toBeNull();
    expect(pontuar(ana, { ...perfil, tipos: ['industria'] }, [], agora)).toBeNull();
  });
  it('sinal recente sobe a prioridade, antigo perde força e nunca abaixa a nota', () => {
    const base = pontuar(ana, perfil, [], agora)!, novo = pontuar(ana, perfil, [ev('formulario', 1)], agora)!, velho = pontuar(ana, perfil, [ev('formulario', 42)], agora)!;
    expect(novo.prioridade).toBeGreaterThan(velho.prioridade);
    expect(velho.prioridade).toBeGreaterThanOrEqual(base.prioridade);
    expect(temperatura(novo)).toBe('quente');
    expect(pontuar(ana, perfil, [ev('formulario', 1), ev('formulario', 2)], agora)!.sinal).toBe(novo.sinal);
  });
});

describe('sinais no listening', () => {
  it('reconhece temas e concorrente como palavra inteira', () => {
    expect(temasDoTexto('Rede inaugura nova loja em Campinas', false)).toEqual(['expansao']);
    expect(temasDoTexto('Prefere a Acme hoje', true, ['Acme'])).toEqual(['concorrente', 'dor']);
    expect(temasDoTexto('Texto comum', false)).toEqual(['citada']);
    expect(contemTermo('compramos macmed', 'acme')).toBe(false);
  });
  it('acha nome de empresa no meio do texto', () => {
    expect(possiveisNomes('Ontem a Rede Boa Vista abriu vagas.')).toContain('rede boa vista');
    expect(possiveisNomes('Ontem choveu')).not.toContain('ontem');
  });
});

describe('sequência', () => {
  const semNada = { email: null, telefone: null, linkedin: null, whatsappOptIn: false, conectou: false };
  it('pula canal ausente, WhatsApp sem opt-in e condição não atendida', () => {
    const c = MODELOS.consultiva.passos, l = MODELOS.linkedin.passos;
    expect(proximoPasso(c, 0, semNada)).toBeNull();
    expect(proximoPasso(c, 3, { ...semNada, telefone: '1', email: 'a@b.co' })).toBe(4);
    expect(proximoPasso(c, 3, { ...semNada, telefone: '1', whatsappOptIn: true })).toBe(3);
    expect(proximoPasso(l, 1, { ...semNada, linkedin: 'x', email: 'a@b.co', conectou: true })).toBe(1);
    expect(proximoPasso(l, 1, { ...semNada, linkedin: 'x', email: 'a@b.co' })).toBe(2);
  });
  it('tira a frase inteira quando a variável está vazia', () => {
    const v = { primeiro_nome: 'Ana', empresa: 'Rede', cargo: '', setor: '', oferta: 'software', sinal: '', vendedor: 'Bia', agenda: '' };
    const t = preencher(MODELOS.consultiva.passos[0].texto, v);
    expect(t).toContain('Olá, Ana.'); expect(t).not.toMatch(/\{\{|Vi este ponto/);
    for (const m of Object.values(MODELOS)) for (const p of m.passos) expect(preencher(p.texto, v)).not.toBe('');
  });
});

it('lê a intenção da resposta', () => {
  const casos: [string, string][] = [['Por favor, me remova da lista', 'sair'], ['Não me mande mais mensagens. Quero parar', 'sair'], ['Sair', 'sair'], ['Não tenho interesse', 'recusou'], ['Fale com o Carlos', 'indicou'], ['Agora não, só no ano que vem', 'adiou'], ['Já temos fornecedor', 'objecao'], ['Vamos marcar uma reunião', 'quente'], ['Como funciona?', 'pergunta'], ['Ok', 'neutro']];
  for (const [t, i] of casos) expect([t, lerResposta(t)]).toEqual([t, i]);
});

it('verifica contato', () => {
  const v = (c: Partial<Parameters<typeof verificar>[0]>, mx: boolean | null = true) => verificar({ email: null, telefone: null, linkedin: null, ...c }, mx).map((x) => x.estado);
  expect(v({ email: 'ana@x.com', telefone: '+55 (11) 99999-0000', linkedin: 'https://www.linkedin.com/in/ana' })).toEqual(['ok', 'ok', 'ok']);
  expect(v({ email: 'contato@x.com', telefone: '123' })).toEqual(['atencao', 'atencao', 'falta']);
  expect(v({ email: 'ana@x.com' }, false)[0]).toBe('atencao');
});

describe('servidor MCP', () => {
  const meta = (v = VERSAO_ATUAL) => ({ _meta: { 'io.modelcontextprotocol/protocolVersion': v } });
  const chamar = (method: string, params: object = {}, h: Record<string, string> = {}) => atenderMcp('org', { jsonrpc: '2.0', id: 1, method, params }, new Headers(h)) as Promise<{ status: number; corpo: { result?: Record<string, unknown>; error?: { code: number } } }>;
  const H = (m: string, n?: string) => ({ 'mcp-protocol-version': VERSAO_ATUAL, 'mcp-method': m, ...(n ? { 'mcp-name': n } : {}) });
  it('atende a revisão atual e a anterior', async () => {
    const d = await chamar('server/discover', meta(), H('server/discover'));
    expect(d.corpo.result).toMatchObject({ resultType: 'complete', cacheScope: 'private' });
    expect((await chamar('initialize', { protocolVersion: '2025-06-18' })).corpo.result).toMatchObject({ protocolVersion: '2025-06-18' });
    expect(await atenderMcp('org', { jsonrpc: '2.0', method: 'notifications/initialized' }, new Headers())).toEqual({ status: 202 });
  });
  it('recusa versão desconhecida, cabeçalho trocado e método inexistente', async () => {
    expect(await chamar('tools/list', meta('2030-01-01'))).toMatchObject({ status: 400, corpo: { error: { code: -32022 } } });
    expect(await chamar('tools/list', meta(), H('tools/call'))).toMatchObject({ status: 400, corpo: { error: { code: -32020 } } });
    expect(await chamar('x/y', meta(), H('x/y'))).toMatchObject({ status: 404, corpo: { error: { code: -32601 } } });
  });
  it('não oferece ferramenta para aprovar, enviar ou ativar', () => {
    expect(FERRAMENTAS.map((f) => f.nome).filter((n) => /aprov|envi|ativ|disc|marcar/.test(n))).toEqual([]);
  });
  it('argumento inválido vira erro legível da ferramenta', async () => {
    const r = await chamar('tools/call', { name: 'nexo_ver_lead', arguments: { lead_id: "1' or 1=1" } });
    expect(r.corpo.result).toMatchObject({ isError: true });
  });
});
