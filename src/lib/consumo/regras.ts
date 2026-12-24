/** Regras do CDP que servem na tela e no servidor: faixas, engajamento e leitura do segmento pela URL. */
export const CLASSES = ['A', 'B', 'C', 'D', 'E'] as const;
export const IDADES = [['18-24', '18 a 24 anos', 18, 24], ['25-34', '25 a 34 anos', 25, 34], ['35-44', '35 a 44 anos', 35, 44], ['45-59', '45 a 59 anos', 45, 59], ['60+', '60 anos ou mais', 60, 130]] as const;
export const QUANDO = [['agora', 'Agora'], ['mes', 'Neste mês'], ['trimestre', 'Nos próximos 3 meses'], ['evento', 'Em um evento'], ['cargo', 'Entrou em cargo novo'], ['orcamento', 'Orçamento aprovado'], ['expansao', 'Está em expansão'], ['perto', 'Está perto da loja']] as const;
export const nomeQuando = (q: string | null | undefined) => QUANDO.find(([k]) => k === q)?.[1] ?? null;
export const ENGAJAMENTO = [['alto', 'Alto'], ['medio', 'Médio'], ['baixo', 'Baixo'], ['sem', 'Sem interação']] as const;
export const CANAIS_CDP = [['whatsapp', 'WhatsApp'], ['rcs', 'RCS e SMS'], ['email', 'E-mail']] as const;
export type NivelEngajamento = (typeof ENGAJAMENTO)[number][0];

/** Pontos por ação no Encarte Vivo. A soma para em 100. */
export const PONTOS: Record<string, number> = { cadastro: 20, produto: 5, ra: 10, rota: 20, cupom: 15, resgate: 40 };
export const DIAS_ATIVO = 90;
export function nivelEngajamento(pontos: number, ultimo: Date | null, agora = Date.now()): NivelEngajamento {
  if (!ultimo || pontos <= 0) return 'sem';
  if (agora - ultimo.getTime() > DIAS_ATIVO * 864e5) return 'baixo';
  return pontos >= 60 ? 'alto' : pontos >= 20 ? 'medio' : 'baixo';
}

export type Segmento = { q: string; idade: string[]; classe: string[]; cidade: string[]; eng: string[]; canal: string[]; quando: string[]; gosta: string[] };
const LISTAS = ['idade', 'classe', 'cidade', 'eng', 'canal', 'quando', 'gosta'] as const;
type Entrada = Record<string, string | string[] | undefined>;
const validos: Partial<Record<(typeof LISTAS)[number], readonly string[]>> = { idade: IDADES.map((x) => x[0]), classe: CLASSES, eng: ENGAJAMENTO.map((x) => x[0]), canal: CANAIS_CDP.map((x) => x[0]), quando: QUANDO.map((x) => x[0]) };
export function lerSegmento(p: Entrada | URLSearchParams | string): Segmento {
  const u = typeof p === 'string' ? new URLSearchParams(p) : p;
  const v = (k: string) => (u instanceof URLSearchParams ? u.getAll(k) : ([] as string[]).concat(u[k] ?? [])).map((x) => x.trim().slice(0, 120)).filter(Boolean).slice(0, 40);
  const s = { q: v('q')[0] ?? '' } as Segmento;
  for (const k of LISTAS) s[k] = v(k).filter((x) => !validos[k] || validos[k]!.includes(x));
  return s;
}
export function segmentoParaQuery(s: Segmento) {
  const u = new URLSearchParams();
  if (s.q) u.set('q', s.q);
  for (const k of LISTAS) for (const x of s[k]) u.append(k, x);
  return u.toString();
}

/** Lista digitada: "churrasco, vinhos; pets" vira itens únicos. */
export const itens = (t: string) => [...new Set(t.split(/[,;\n]/).map((x) => x.trim().toLowerCase().slice(0, 60)).filter(Boolean))].slice(0, 20);
export function anoValido(v: unknown, hoje = new Date()): number | null {
  const n = Number(String(v ?? '').match(/\d{4}/)?.[0]), idade = hoje.getFullYear() - n;
  return n && idade >= 0 && idade <= 120 ? n : null;
}
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const sim = (v: string | undefined) => /^(s|sim|true|1|x|yes|y|ok|aceito|autorizado)$/.test(semAcento(v ?? ''));

export type LinhaPessoa = { nome: string; telefone?: string; email?: string; ano?: number; classe?: string; cidade?: string; uf?: string; gosta?: string[]; quer?: string; whatsapp?: boolean; rcs?: boolean; emailOk?: boolean };
const COLUNAS: Record<keyof LinhaPessoa, string[]> = {
  nome: ['nome', 'nome completo', 'cliente', 'name'], telefone: ['celular', 'telefone', 'whatsapp', 'fone', 'phone'], email: ['email', 'e-mail'], ano: ['nascimento', 'data de nascimento', 'ano de nascimento', 'ano'],
  classe: ['classe', 'classe social'], cidade: ['cidade', 'municipio'], uf: ['uf', 'estado'], gosta: ['gosta', 'interesses', 'preferencias', 'temas'], quer: ['quer', 'necessidade', 'procura'],
  whatsapp: ['autoriza whatsapp', 'opt-in whatsapp', 'optin whatsapp', 'aceita whatsapp'], rcs: ['autoriza sms', 'autoriza rcs', 'opt-in sms', 'optin sms', 'aceita sms'], emailOk: ['autoriza e-mail', 'autoriza email', 'opt-in e-mail', 'opt-in email', 'aceita e-mail', 'aceita email'],
};
export const MODELO_CSV = 'Nome;Celular;E-mail;Nascimento;Classe;Cidade;UF;Gosta;Autoriza WhatsApp;Autoriza SMS;Autoriza e-mail\n';
/** Planilha de clientes. Sem coluna de autorização, a pessoa entra sem permissão de envio. */
export function lerPessoas(linhas: string[][]): { pessoas: LinhaPessoa[]; semNome: number; colunas: string[] } {
  const cab = (linhas[0] ?? []).map(semAcento), onde = {} as Partial<Record<keyof LinhaPessoa, number>>;
  for (const k of Object.keys(COLUNAS) as (keyof LinhaPessoa)[]) { const i = cab.findIndex((c) => COLUNAS[k].includes(c)); if (i >= 0) onde[k] = i; }
  const pessoas: LinhaPessoa[] = []; let semNome = 0;
  for (const l of linhas.slice(1)) {
    const v = (k: keyof LinhaPessoa) => (onde[k] == null ? '' : (l[onde[k]!] ?? '').trim().slice(0, 300)) || undefined;
    const nome = v('nome'); if (!nome) { semNome++; continue; }
    const email = v('email')?.toLowerCase(), classe = v('classe')?.toUpperCase().match(/\b([A-E])\d?\b/)?.[1], uf = v('uf')?.toUpperCase();
    pessoas.push({ nome, telefone: v('telefone'), email: email && /^\S+@\S+\.\S+$/.test(email) ? email : undefined, ano: anoValido(v('ano')) ?? undefined, classe, cidade: v('cidade'), uf: uf && /^[A-Z]{2}$/.test(uf) ? uf : undefined,
      gosta: v('gosta') ? itens(v('gosta')!) : undefined, quer: v('quer'), whatsapp: sim(v('whatsapp')), rcs: sim(v('rcs')), emailOk: sim(v('emailOk')) });
  }
  return { pessoas, semNome, colunas: Object.keys(onde) };
}
