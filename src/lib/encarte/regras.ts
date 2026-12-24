/** Encarte Vivo: conteúdo, leitura da lista de ofertas, proximidade da loja e validade do cupom. Serve na tela pública e no servidor. */
export type Produto = { id: string; nome: string; preco: string; de?: string; categoria?: string; foto?: string; /** Segundo do vídeo em que a oferta aparece (só com vídeo próprio). */ aos?: number };
export type Conteudo = {
  nome: string; marca: string; titulo: string; chamada: string; cor: string; validade: string; // AAAA-MM-DD
  video?: string; produtos: Produto[]; privacidade?: string;
  cupom: { ligado: boolean; padrao: string; perto: string; longe: string; raioKm: number };
};
export type Loja = { id: string; nome: string; endereco: string; lat: number | null; lon: number | null };
export type Oferta = 'perto' | 'longe' | 'padrao';
export const CORES = ['#C8102E', '#0B6B3A', '#0A4DA2', '#E06A00', '#6A2C91', '#1F2937'] as const;
export const MAX_PRODUTOS = 40;

const dia = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const fimDoDia = (iso: string) => new Date(`${iso}T23:59:59-03:00`);
export const diaValido = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(fimDoDia(v).getTime());
export const vencido = (c: Pick<Conteudo, 'validade'>, agora = new Date()) => agora > fimDoDia(c.validade);
export function novoConteudo(marca: string, agora = new Date()): Conteudo {
  return { nome: 'Encarte da semana', marca, titulo: 'Ofertas da semana', chamada: 'Toque nas ofertas para ver o preço e pegue o seu cupom.', cor: CORES[0], validade: dia(new Date(agora.getTime() + 7 * 864e5)), produtos: [],
    cupom: { ligado: true, padrao: '5% de desconto na loja', perto: '10% de desconto para usar hoje', longe: '10% de desconto para usar até amanhã', raioKm: 3 } };
}

/** Uma oferta por linha: "Produto; 9,90; 12,90; categoria". O preço anterior e a categoria são opcionais. */
export function lerOfertas(texto: string): Omit<Produto, 'id'>[] {
  return texto.split('\n').flatMap((l) => {
    const p = l.split(/\s*[;\t|]\s*/).map((x) => x.trim());
    // "Picanha R$ 69,90" também vale
    if (p.length === 1) { const m = p[0].match(/^(.*?\S)[\s:–-]+((?:R\$\s*)?\d[\d.]*,\d{2})(?:\s*(?:\/\s*)?(kg|un|g|l|ml|pct|cx))?$/i); if (m) p.splice(0, 1, m[1], m[2] + (m[3] ? `/${m[3].toLowerCase()}` : '')); }
    if (!p[0]) return [];
    const ehPreco = (x?: string) => !!x && /\d/.test(x);
    const de = ehPreco(p[2]) ? p[2] : undefined, categoria = ehPreco(p[2]) || p[2] === '' ? p[3] : p[2];
    return [{ nome: p[0].slice(0, 80), preco: preco(p[1] ?? ''), ...(de ? { de: preco(de) } : {}), ...(categoria ? { categoria: categoria.toLowerCase().slice(0, 40) } : {}) }];
  }).slice(0, MAX_PRODUTOS);
}
/** "9.9", "9,90" e "R$ 9,90" ficam "R$ 9,90"; texto livre ("Leve 3 pague 2") fica como está. */
export function preco(v: string): string {
  const m = v.trim().match(/^(?:R\$\s*)?(\d[\d.]*)(?:,(\d{1,2}))?(\s*\/\s*\w+)?$/i);
  if (!m) return v.trim().slice(0, 40);
  let int = m[1], cent = m[2];
  if (!cent) { const p = int.match(/^(\d+)\.(\d{1,2})$/); if (p) { int = p[1]; cent = p[2]; } }
  return `R$ ${Number(int.replace(/\./g, '')).toLocaleString('pt-BR')},${(cent ?? '00').padEnd(2, '0')}${(m[3] ?? '').replace(/\s/g, '')}`;
}

export function distanciaKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function lojaMaisPerto(eu: { lat: number; lon: number }, lojas: Loja[]) {
  return lojas.flatMap((l) => (l.lat == null || l.lon == null ? [] : [{ loja: l, km: distanciaKm(eu, { lat: l.lat, lon: l.lon }) }])).sort((a, b) => a.km - b.km)[0] ?? null;
}
/** Rota gratuita: abre o Google Maps do próprio aparelho, sem chave nem cobrança. */
export const rotaAte = (l: Loja) => `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: l.lat != null && l.lon != null ? `${l.lat},${l.lon}` : `${l.nome}, ${l.endereco}` })}`;

/** Perto da loja, a oferta vale hoje; longe, vale até o dia seguinte; sem localização, até o fim do encarte. Nunca passa da validade do encarte. */
export function cupomPara(c: Conteudo, oferta: Oferta, agora = new Date()) {
  const fim = fimDoDia(c.validade), ate = oferta === 'perto' ? fimDoDia(dia(agora)) : oferta === 'longe' ? fimDoDia(dia(new Date(agora.getTime() + 864e5))) : fim;
  return { texto: c.cupom[oferta], ate: ate < fim ? ate : fim };
}
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem I, L, O, 0 e 1, que confundem no caixa
export const codigoCupom = (bytes: Uint8Array) => [...bytes].slice(0, 6).map((b) => LETRAS[b % LETRAS.length]).join('');
export const slugDe = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'encarte';

/** Para onde a câmera de trás aponta (graus), a partir dos ângulos do aparelho. yaw cresce para a direita, pitch para cima. */
export function direcaoDaCamera(alpha: number, beta: number, gamma: number) {
  const r = Math.PI / 180, [a, b, g] = [alpha * r, beta * r, gamma * r];
  const x = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g)), y = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g)), z = -Math.cos(b) * Math.cos(g);
  return { yaw: Math.atan2(x, y) / r, pitch: Math.asin(Math.max(-1, Math.min(1, z))) / r };
}
/** Diferença entre dois ângulos, de -180 a 180. */
export const voltaCurta = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
export const rotuloEvento = (tipo: string, valor: number, produto?: string) => ({ abertura: 'Abriu o encarte', tempo: `Assistiu por ${valor} s`, produto: `Viu a oferta ${produto ?? ''}`.trim(), ra: 'Usou a realidade aumentada', loja: 'Procurou a loja mais perto', rota: 'Abriu a rota até a loja', cupom: 'Pegou o cupom', cadastro: 'Autorizou receber ofertas', resgate: 'Usou o cupom na loja' })[tipo] ?? tipo;
/** Desconto em %, só quando os dois preços são em reais e na mesma unidade. */
export function desconto(p: Pick<Produto, 'preco' | 'de'>): number | null {
  const v = (t?: string) => { const m = t?.match(/^R\$ ([\d.]+),(\d{2})(\/\w+)?$/); return m ? { n: Number(`${m[1].replace(/\./g, '')}.${m[2]}`), un: m[3] ?? '' } : null; };
  const a = v(p.preco), b = v(p.de);
  return a && b && b.n > a.n && (!b.un || a.un === b.un) ? Math.floor((1 - a.n / b.n) * 100) || null : null;
}
