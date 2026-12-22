import { CONSELHO_DA_PROFISSAO, ESPECIALIDADES, conselhoDe, especialidadesDe, profissaoDe, profissaoDoConselho, registroDe, tipoEstabelecimentoDe } from './saude';

/** Leitura de planilhas de contatos (CSV) no navegador: detecta separador, cabeçalho e colunas. Sem dependências. */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, '');
  const amostra = t.slice(0, 20000).split('\n').slice(0, 20).join('\n');
  const conta = (c: string) => amostra.split(c).length;
  const sep = [',', ';', '\t'].sort((a, b) => conta(b) - conta(a))[0];
  const linhas: string[][] = [];
  let campo = '', linha: string[] = [], aspas = false;
  const fecha = () => { linha.push(campo); campo = ''; };
  const quebra = () => { fecha(); if (linha.some((c) => c.trim())) linhas.push(linha); linha = []; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) { if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
    else if (c === '"' && campo === '') aspas = true;
    else if (c === sep) fecha();
    else if (c === '\n') quebra();
    else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) quebra();
  return linhas;
}

export const CAMPOS = [
  ['nome', 'Nome'], ['sobrenome', 'Sobrenome'], ['cargo', 'Cargo'], ['empresa', 'Empresa'], ['setor', 'Setor'], ['regiao', 'Região ou UF'],
  ['email', 'E-mail'], ['telefone', 'Telefone'], ['linkedin', 'LinkedIn'], ['cnpj', 'CNPJ'], ['fonte', 'Origem'], ['id', 'Id na origem'],
  ['profissao', 'Profissão de saúde'], ['especialidade', 'Especialidade'], ['conselho', 'Conselho'], ['registro', 'Nº do registro'], ['ufRegistro', 'UF do registro'], ['cidade', 'Cidade'], ['cnes', 'CNES'], ['tipoEstabelecimento', 'Tipo de estabelecimento'],
] as const;
export type Campo = (typeof CAMPOS)[number][0];
export type Mapa = Partial<Record<Campo, number>>;
const NOMES: Record<Campo, string[]> = {
  nome: ['nome', 'name', 'first name', 'nome completo', 'full name', 'nome do contato', 'contato', 'primeiro nome'],
  sobrenome: ['last name', 'sobrenome'],
  cargo: ['cargo', 'position', 'title', 'job title', 'funcao', 'headline'],
  empresa: ['empresa', 'grupo', 'company', 'company name', 'grupo economico', 'organizacao', 'razao social', 'conta', 'estabelecimento(s)', 'estabelecimento', 'estabelecimentos', 'nome fantasia'],
  setor: ['setor', 'industry', 'segmento', 'ramo'],
  regiao: ['regiao', 'uf', 'estado', 'state', 'uf_empresa', 'location'],
  email: ['email', 'e-mail', 'email address', 'e-mail corporativo', 'e-mail(s)', 'emails'],
  telefone: ['telefone', 'celular', 'phone', 'whatsapp', 'phone number', 'mobile phone', 'telefone(s)', 'telefones'],
  linkedin: ['linkedin', 'url', 'linkedin url', 'person linkedin url', 'perfil'],
  cnpj: ['cnpj', 'cnpj_empresa'],
  fonte: ['fontes', 'fonte', 'origem', 'source'],
  id: ['id', 'contact id', 'record id', 'id / origem'],
  profissao: ['profissao', 'profissao de saude', 'categoria profissional'],
  especialidade: ['especialidade', 'especialidades', 'especialidade(s)', 'especialidade(s) / cbo', 'cbo', 'specialty'],
  conselho: ['conselho', 'conselho profissional', 'conselho regional'],
  registro: ['no registro', 'n registro', 'numero do registro', 'no do registro', 'registro', 'registro profissional', 'crm', 'cro', 'coren', 'crf'],
  ufRegistro: ['uf registro', 'uf do registro', 'uf crm', 'uf cro', 'uf do conselho'],
  cidade: ['cidade', 'cidade(s)', 'municipio', 'city'],
  cnes: ['cnes', 'codigo cnes'],
  tipoEstabelecimento: ['tipo de estabelecimento', 'tipo estabelecimento', 'tipo de unidade'],
};
const norma = (s: string) => s.replace(/[ºª°]/g, 'o').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function mapear(cab: string[]): Mapa {
  const n = cab.map(norma), m: Mapa = {};
  for (const [campo] of CAMPOS) for (const alias of NOMES[campo]) { const i = n.indexOf(alias); if (i >= 0 && !Object.values(m).includes(i)) { m[campo] = i; break; } }
  return m;
}

/** O cabeçalho pode não ser a primeira linha (a exportação do LinkedIn começa com um aviso). */
export function acharCabecalho(linhas: string[][]): number {
  let melhor = 0, pontos = -1;
  linhas.slice(0, 15).forEach((l, i) => { const p = Object.keys(mapear(l)).length; if (p > pontos) { pontos = p; melhor = i; } });
  return melhor;
}

export type LinhaContato = { nome: string; cargo?: string; empresa?: string; setor?: string; uf?: string; email?: string; telefone?: string; linkedin?: string; cnpj?: string; fonte?: string; id?: string; profissao?: string; especialidades?: string[]; conselho?: string; registro?: string; cidade?: string; cnes?: string; tipoEstabelecimento?: string };
const VAZIOS = new Set(['', 'nao informado', 'nao identificada', 'nao identificado', 'nao classificada', 'nao classificado', 'n/a', '-', 'null']);
const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');

export function normalizar(l: string[], m: Mapa): LinhaContato | null {
  const v = (c: Campo) => { const x = m[c] == null ? '' : (l[m[c]!] ?? '').replace(/\s+/g, ' ').trim(); return VAZIOS.has(norma(x)) ? undefined : x.slice(0, 300); };
  const nome = [v('nome'), v('sobrenome')].filter(Boolean).join(' ');
  if (!nome) return null;
  const uf = v('regiao')?.toUpperCase().split(/[^A-Z]+/).findLast((p) => UFS.includes(p));
  const email = v('email')?.split(/\s*[;|,\n]\s*/)[0].toLowerCase(), link = v('linkedin'), cnpj = v('cnpj')?.replace(/\D/g, '');
  // Várias cidades ou e-mails na mesma célula: vale o primeiro.
  const primeiro = (c: Campo) => v(c)?.split(/\s*[;|\n]\s*/)[0] || undefined;
  const cabRegistro = v('registro'), conselho = conselhoDe(v('conselho')) ?? conselhoDe(cabRegistro?.match(/^[a-z]+/i)?.[0]), cnes = v('cnes')?.replace(/\D/g, '');
  const profissao = profissaoDe(v('profissao')) ?? profissaoDoConselho(conselho) ?? profissaoDe(v('cargo')) ?? profissaoDe(v('especialidade'));
  const especialidades = profissao ? especialidadesDe(v('especialidade') ?? v('cargo')).filter((e) => v('especialidade') || ESPECIALIDADES.includes(e)) : [];
  return {
    ...(profissao ? { profissao, conselho: conselho ?? CONSELHO_DA_PROFISSAO[profissao], registro: registroDe(cabRegistro?.replace(/^[a-z]+(?=[^a-z]*\d)/i, ''), v('ufRegistro')) ?? undefined, ...(especialidades.length ? { especialidades } : {}) } : {}),
    cidade: primeiro('cidade')?.replace(/\s*[/-]\s*[A-Z]{2}$/, ''), cnes: cnes && cnes.length <= 7 ? cnes.padStart(7, '0') : undefined, tipoEstabelecimento: tipoEstabelecimentoDe(v('tipoEstabelecimento')) ?? undefined,
    nome, cargo: v('cargo'), empresa: v('empresa'), setor: v('setor'), uf, telefone: v('telefone'), fonte: v('fonte'), id: v('id'),
    email: email && /^\S+@\S+\.\S+$/.test(email) ? email : undefined,
    linkedin: link && /^https?:\/\/([\w-]+\.)?linkedin\.com\//i.test(link) ? link : undefined,
    cnpj: cnpj?.length === 14 ? cnpj : undefined,
  };
}

/** Célula de CSV: aspas quando preciso e sem virar fórmula ao abrir no Excel. */
export function celula(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^\+\d[\d\s()-]*$/.test(s)) s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
