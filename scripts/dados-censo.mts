/**
 * Gera public/dados/censo-municipios.json no build: dados REAIS por município para o mapa.
 * - IBGE, Censo Agropecuário 2017 (SIDRA, tabela 6754): número e área dos estabelecimentos por grupo de área total.
 * - INCRA, Índices Básicos 2013: módulo fiscal de cada município (PDF oficial, lido aqui mesmo).
 * - Coordenadas da sede municipal: IBGE, pelo conjunto aberto kelvins/municipios-brasileiros.
 * Pequeno até 4 módulos fiscais, médio de 4 a 15, grande acima de 15. Faixas que cruzam o limite são divididas em proporção linear.
 * Se alguma fonte não responder, o build segue e mantém o arquivo anterior (ou o mapa fica sem a camada).
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'public/dados/censo-municipios.json';
const PDF = 'https://www.gov.br/incra/pt-br/acesso-a-informacao/indices_basicos_2013_por_municipio.pdf/@@download/file';
const COORD = 'https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/csv/municipios.csv';
const UFS: Record<string, string> = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
const G: Record<number, [number, number]> = { 111543: [0, 0.1], 111544: [0.1, 0.2], 111545: [0.2, 0.5], 111546: [0.5, 1], 111547: [1, 2], 111548: [2, 3], 111549: [3, 4], 111550: [4, 5], 111551: [5, 10], 111552: [10, 20], 111553: [20, 50], 111554: [50, 100], 111555: [100, 200], 111556: [200, 500], 111557: [500, 1000], 111558: [1000, 2500], 41139: [2500, 10000], 40645: [10000, Infinity] };

async function get(url: string, as: 'json' | 'text' | 'buf', tries = 3): Promise<any> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'nexo-platform/0.1' }, signal: AbortSignal.timeout(90_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} em ${new URL(url).host}`);
      return as === 'json' ? r.json() : as === 'text' ? r.text() : new Uint8Array(await r.arrayBuffer());
    } catch (e) { last = e; await new Promise((ok) => setTimeout(ok, 2000 * (i + 1))); }
  }
  throw last;
}

async function modulosFiscais() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: await get(PDF, 'buf'), useSystemFonts: true, isEvalSupported: false }).promise;
  const mf = new Map<string, number>();
  for (let pg = 1; pg <= doc.numPages; pg++) {
    const t = await (await doc.getPage(pg)).getTextContent();
    const rows = new Map<number, [number, string][]>();
    for (const it of t.items as { str: string; transform: number[] }[]) {
      const s = it.str.trim(); if (!s) continue;
      const y = Math.round(it.transform[5]); if (!rows.has(y)) rows.set(y, []);
      rows.get(y)!.push([Math.round(it.transform[4]), s]);
    }
    for (const r of rows.values()) {
      const code = r.find(([x, s]) => x < 60 && /^\d{7}$/.test(s)); if (!code) continue;
      const m = r.find(([x, s]) => x >= 276 && x <= 296 && /^\d+(,\d+)?$/.test(s)); if (!m) continue;
      mf.set(code[1], Number(m[1].replace(',', '.')));
    }
  }
  return mf;
}

async function coordenadas() {
  const csv = (await get(COORD, 'text')) as string;
  const out = new Map<string, { nome: string; lat: number; lon: number }>();
  for (const l of csv.split('\n').slice(1)) {
    const c = l.split(','); if (c.length < 6) continue;
    out.set(c[0], { nome: c[1], lat: Number(c[2]), lon: Number(c[3]) });
  }
  return out;
}

type Acc = { n: [number, number, number]; a: [number, number, number]; semArea: number; total: number; area: number };
async function censo(mf: Map<string, number>) {
  const acc = new Map<string, Acc>();
  for (const cuf of Object.keys(UFS)) {
    const url = `https://apisidra.ibge.gov.br/values/t/6754/n6/in%20n3%20${cuf}/v/183,184/p/all/c829/46302/c221/111195/c12517/113601/c220/all?formato=json`;
    const rows = (await get(url, 'json')) as Record<string, string>[];
    for (const row of rows.slice(1)) {
      const ib = row.D1C, g = Number(row.D7C), v = /^\d+(\.\d+)?$/.test(row.V) ? Number(row.V) : 0, isArea = row.D2C === '184';
      if (!acc.has(ib)) acc.set(ib, { n: [0, 0, 0], a: [0, 0, 0], semArea: 0, total: 0, area: 0 });
      const o = acc.get(ib)!;
      if (g === 110085) { if (isArea) o.area = v; else o.total = v; continue; }
      if (g === 111560) { if (!isArea) o.semArea = v; continue; }
      const b = G[g], m = mf.get(ib); if (!b || !m) continue;
      const [lo, hi] = b, T1 = 4 * m, T2 = 15 * m, cl = (x: number) => Math.max(0, Math.min(1, x));
      const fp = hi === Infinity ? (lo < T1 ? 1 : 0) : cl((T1 - lo) / (hi - lo));
      const fg = hi === Infinity ? (lo >= T2 ? 1 : 0) : cl((hi - T2) / (hi - lo));
      const f = [fp, Math.max(0, 1 - fp - fg), fg];
      const alvo = isArea ? o.a : o.n;
      for (let k = 0; k < 3; k++) alvo[k] += v * f[k];
    }
    process.stdout.write(`${UFS[cuf]} `);
  }
  return acc;
}

try {
  const t0 = Date.now();
  const [mf, coord] = await Promise.all([modulosFiscais(), coordenadas()]);
  if (mf.size < 5000) throw new Error(`módulos fiscais lidos do PDF do INCRA: só ${mf.size}`);
  const acc = await censo(mf);
  // [ibge, nome, uf, lon, lat, mf, pequeno, médio, grande, sem área, total, área ha pequeno, médio, grande]
  const rows: (string | number)[][] = [];
  for (const [ib, o] of acc) {
    const c = coord.get(ib); if (!c) continue;
    rows.push([Number(ib), c.nome, UFS[ib.slice(0, 2)], c.lon, c.lat, mf.get(ib) ?? 0, ...o.n.map(Math.round), o.semArea, o.total, ...o.a.map(Math.round)]);
  }
  const soma = rows.reduce((a, r) => a + (r[10] as number), 0);
  mkdirSync('public/dados', { recursive: true });
  writeFileSync(OUT, JSON.stringify({
    fonte: 'IBGE, Censo Agropecuário 2017 (tabela 6754) + INCRA, módulo fiscal (Índices Básicos 2013)', geradoEm: new Date().toISOString(),
    colunas: ['ibge', 'nome', 'uf', 'lon', 'lat', 'mf', 'pequeno', 'medio', 'grande', 'semArea', 'total', 'areaPequeno', 'areaMedio', 'areaGrande'], rows,
  }));
  console.log(`\ndados-censo: ${rows.length} municípios, ${soma} estabelecimentos, ${mf.size} módulos fiscais, ${Math.round((Date.now() - t0) / 1000)} s`);
} catch (e) {
  console.warn('\ndados-censo: fonte indisponível, build segue sem atualizar a camada do mapa:', e instanceof Error ? `${e.message}${e.cause ? ` (${String((e.cause as Error).message ?? e.cause)})` : ''}` : e);
}
