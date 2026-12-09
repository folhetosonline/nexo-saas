import { normalize } from '../engines/score';
import type { DiaClima, Dossie, FonteUso, Local, PontoNdvi, Produtividade, Safra } from './types';

/**
 * Motor do Agrotech: transforma séries brutas em indicadores por safra (calendário da soja no Centro-Oeste:
 * plantio a partir de setembro, colheita até abril). Puro e determinístico: a IA só interpreta o que sai daqui.
 */

const SACA = 60; // kg
const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const br = (x: number, d = 1) => x.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d });
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const doy = (d: string) => { const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); return Math.floor((t - Date.UTC(+d.slice(0, 4), 0, 0)) / 864e5); };

/** ET0 de Hargreaves (mm/dia) quando a fonte não traz ET0 FAO-56. */
export function et0Hargreaves(lat: number, d: string, tmax: number, tmin: number) {
  const J = doy(d), phi = (lat * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * J) / 365), dec = 0.409 * Math.sin((2 * Math.PI * J) / 365 - 1.39);
  const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(dec))));
  const ra = ((24 * 60) / Math.PI) * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
  return Math.max(0, 0.0023 * ((tmax + tmin) / 2 + 17.8) * Math.sqrt(Math.max(0, tmax - tmin)) * ra * 0.408);
}

const entre = <T extends { d: string }>(xs: T[], a: string, b: string) => xs.filter((x) => x.d >= a && x.d <= b);

function maiorSequenciaSeca(dias: DiaClima[]) {
  let best = 0, cur = 0;
  for (const x of dias) { cur = x.chuva < 2 ? cur + 1 : 0; best = Math.max(best, cur); }
  return best;
}

/** Início das chuvas: 1º dia, a partir de 15/set, que abre 5 dias com 30 mm ou mais (descarta a chuva do caju). */
function inicioDasChuvas(dias: DiaClima[]) {
  for (let i = 4; i < dias.length; i++) {
    const s = dias.slice(i - 4, i + 1).reduce((a, x) => a + x.chuva, 0);
    if (s >= 30) return dias[i - 4].d;
  }
  return null;
}

export function safras(clima: DiaClima[], ndvi: PontoNdvi[], prod: Produtividade[], lat: number): Safra[] {
  if (!clima.length) return [];
  const ultimo = clima[clima.length - 1].d, primeiro = clima[0].d;
  const y0 = +primeiro.slice(0, 4) + (primeiro.slice(5) > '09-01' ? 1 : 0);
  const y1 = ultimo >= `${ultimo.slice(0, 4)}-10-01` ? +ultimo.slice(0, 4) : +ultimo.slice(0, 4) - 1;
  const out: Safra[] = [];
  for (let y = y0; y <= y1; y++) {
    const parcial = ultimo < `${y + 1}-03-31`;
    const est = entre(clima, `${y}-10-01`, `${y + 1}-03-31`);
    const ver = entre(clima, `${y}-12-01`, `${y + 1}-02-28`);
    const et = est.map((x) => x.et0 ?? et0Hargreaves(lat, x.d, x.tmax, x.tmin));
    const chuva = est.reduce((a, x) => a + x.chuva, 0);
    const et0 = et.reduce((a, b) => a + b, 0);
    const nd = entre(ndvi, `${y}-10-01`, `${y + 1}-04-30`);
    const pico = nd.reduce<PontoNdvi | null>((m, x) => (!m || x.ndvi > m.ndvi ? x : m), null);
    const soja = prod.find((p) => p.cultura === 'soja' && p.ano === y + 1);
    out.push({
      safra: `${y}/${String(y + 1).slice(2)}`, anoColheita: y + 1, parcial,
      chuvaMm: Math.round(chuva),
      inicioChuvas: inicioDasChuvas(entre(clima, `${y}-09-15`, `${y}-12-31`)), atrasoChuvasDias: null,
      veranicoMax: maiorSequenciaSeca(ver),
      diasCalor: ver.filter((x) => x.tmax >= 35).length,
      et0Mm: est.length ? Math.round(et0) : null,
      balancoMm: est.length ? Math.round(chuva - et0) : null,
      ndviPico: pico ? r3(pico.ndvi) : null, ndviPicoData: pico?.d ?? null,
      ndviMedio: nd.length ? r3(mean(nd.map((x) => x.ndvi))) : null,
      produtividadeSoja: soja ? r1(soja.kgHa / SACA) : null,
    });
  }
  const completas = out.filter((s) => !s.parcial && s.inicioChuvas);
  const mediaInicio = mean(completas.map((s) => doy(s.inicioChuvas!) + (doy(s.inicioChuvas!) < 180 ? 365 : 0)));
  for (const s of out) if (s.inicioChuvas && completas.length) {
    const d = doy(s.inicioChuvas) + (doy(s.inicioChuvas) < 180 ? 365 : 0);
    s.atrasoChuvasDias = Math.round(d - mediaInicio);
  }
  return out;
}

/** Regressão linear simples sc/ha = a + b·NDVI de pico, com o r de Pearson. */
export function ajuste(pares: [number, number][]) {
  if (pares.length < 4) return null;
  const xs = pares.map((p) => p[0]), ys = pares.map((p) => p[1]);
  const mx = mean(xs), my = mean(ys), sx = sd(xs), sy = sd(ys);
  if (!sx || !sy) return null;
  const cov = mean(pares.map(([x, y]) => (x - mx) * (y - my)));
  const b = cov / (sx * sx), a = my - b * mx, r = cov / (sx * sy);
  return { pares: pares.length, a: r1(a), b: r1(b), r: Math.round(r * 100) / 100 };
}

/** Inclinação por passo (mínimos quadrados) de uma série em ordem. */
export function inclinacao(ys: number[]) {
  if (ys.length < 3) return 0;
  const xs = ys.map((_, i) => i), mx = mean(xs), my = mean(ys);
  const num = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0), den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  return den ? num / den : 0;
}

export function montarDossie(input: { local: Local; clima: DiaClima[]; ndvi: PontoNdvi[]; prod: Produtividade[]; fontes: FonteUso[]; exemplo?: boolean; agora?: Date }): Dossie {
  const { local, clima, ndvi, prod, fontes } = input;
  const ss = safras(clima, ndvi, prod, local.lat);
  const fechadas = ss.filter((s) => !s.parcial);
  const m = (k: keyof Safra) => mean(fechadas.map((s) => s[k]).filter((x): x is number => typeof x === 'number'));
  const temNdvi = fechadas.some((s) => s.ndviPico != null), temProd = fechadas.some((s) => s.produtividadeSoja != null);
  const medias = {
    chuvaMm: Math.round(m('chuvaMm')), veranicoMax: r1(m('veranicoMax')), diasCalor: r1(m('diasCalor')),
    ndviPico: temNdvi ? r3(m('ndviPico')) : null, produtividadeSoja: temProd ? r1(m('produtividadeSoja')) : null,
  };

  const pares = fechadas.filter((s) => s.ndviPico != null && s.produtividadeSoja != null).map((s) => [s.ndviPico!, s.produtividadeSoja!] as [number, number]);
  const modelo = ajuste(pares);
  const alvo = [...fechadas].reverse().find((s) => s.ndviPico != null && s.produtividadeSoja == null);
  const estimativaAtual = modelo && alvo && modelo.r >= 0.4
    ? { safra: alvo.safra, scHa: r1(modelo.a + modelo.b * alvo.ndviPico!), base: `NDVI de pico ${br(alvo.ndviPico!, 2)} e ajuste com ${modelo.pares} safras (r = ${br(modelo.r, 2)})` }
    : null;

  // Score Agrotech: 0 a 100, maior = lavoura mais estável e menos exposta ao clima.
  const picos = fechadas.map((s) => s.ndviPico).filter((x): x is number => x != null);
  const cvNdvi = picos.length >= 3 ? sd(picos) / mean(picos) : null;
  const chuvas = fechadas.map((s) => s.chuvaMm);
  const cvChuva = chuvas.length >= 3 ? sd(chuvas) / mean(chuvas) : null;
  const fracVeranico = fechadas.length ? fechadas.filter((s) => s.veranicoMax >= 15).length / fechadas.length : 0;
  const tend = inclinacao(picos);
  const comp = [
    { id: 'vigor', rotulo: 'Estabilidade do vigor (NDVI)', peso: 30, valor: cvNdvi == null ? 50 : normalize(cvNdvi, 0.02, 0.15, true), leitura: cvNdvi == null ? 'sem série de NDVI suficiente' : `variação de ${Math.round(cvNdvi * 100)}% no pico entre safras` },
    { id: 'veranico', rotulo: 'Exposição a veranico', peso: 25, valor: Math.round((1 - fracVeranico) * 100), leitura: `${Math.round(fracVeranico * 100)}% das safras com seca de 15 dias ou mais entre dez e fev` },
    { id: 'calor', rotulo: 'Calor no enchimento de grãos', peso: 15, valor: normalize(medias.diasCalor, 0, 20, true), leitura: `${br(medias.diasCalor)} dias por safra com máxima de 35 °C ou mais` },
    { id: 'chuva', rotulo: 'Regularidade da chuva', peso: 15, valor: cvChuva == null ? 50 : normalize(cvChuva, 0.05, 0.35, true), leitura: cvChuva == null ? 'histórico curto' : `chuva de out a mar varia ${Math.round(cvChuva * 100)}% entre safras` },
    { id: 'tendencia', rotulo: 'Tendência do vigor', peso: 15, valor: normalize(tend, -0.02, 0.02), leitura: `${tend >= 0 ? '+' : '−'}${br(Math.abs(tend), 3)} de NDVI de pico por safra` },
  ];
  const total = Math.round(comp.reduce((a, c) => a + c.valor * c.peso, 0) / comp.reduce((a, c) => a + c.peso, 0));

  const alertas: Dossie['alertas'] = [];
  const atual = ss.find((s) => s.parcial);
  if (atual?.atrasoChuvasDias != null && atual.atrasoChuvasDias >= 10) alertas.push({ nivel: 'alto', texto: `Safra ${atual.safra}: chuvas começaram ${atual.atrasoChuvasDias} dias depois da média, o que empurra o plantio e aperta a janela do milho safrinha.` });
  if (atual && atual.veranicoMax >= 12) alertas.push({ nivel: 'medio', texto: `Safra ${atual.safra}: já houve ${atual.veranicoMax} dias seguidos sem chuva útil desde dezembro.` });
  const pior = [...fechadas].sort((a, b) => b.veranicoMax - a.veranicoMax)[0];
  if (pior && pior.veranicoMax >= 15) alertas.push({ nivel: 'medio', texto: `Pior veranico do histórico: ${pior.veranicoMax} dias na safra ${pior.safra}.` });
  const ultima = fechadas[fechadas.length - 1];
  if (ultima?.ndviPico != null && medias.ndviPico != null && ultima.ndviPico < medias.ndviPico - 0.05) alertas.push({ nivel: 'medio', texto: `Pico de vigor da safra ${ultima.safra} (${br(ultima.ndviPico, 2)}) ficou abaixo da média (${br(medias.ndviPico, 2)}).` });
  if (modelo && modelo.r < 0.4) alertas.push({ nivel: 'info', texto: `O NDVI explica pouco da produtividade municipal (r = ${br(modelo.r, 2)}): a estimativa por satélite não foi usada.` });
  if (!temNdvi) alertas.push({ nivel: 'info', texto: 'Sem série de satélite: a análise de vigor não entra no score.' });

  // Chuva mensal dos últimos 12 meses contra a normal do próprio histórico.
  const porMes = new Map<string, number>();
  for (const x of clima) porMes.set(x.d.slice(0, 7), (porMes.get(x.d.slice(0, 7)) ?? 0) + x.chuva);
  const meses = [...porMes.keys()].sort();
  const ult12 = meses.slice(-13, -1).length === 12 ? meses.slice(-13, -1) : meses.slice(-12);
  const chuvaMensal = ult12.map((mes) => {
    const mm = mes.slice(5), hist = meses.filter((k) => k.slice(5) === mm && k !== mes).map((k) => porMes.get(k)!);
    return { mes, mm: Math.round(porMes.get(mes)!), normal: Math.round(mean(hist)) };
  });

  return {
    local, geradoEm: (input.agora ?? new Date()).toISOString(),
    periodo: { inicio: clima[0]?.d ?? '', fim: clima[clima.length - 1]?.d ?? '', anos: Math.round(((+new Date(clima[clima.length - 1]?.d ?? 0)) - +new Date(clima[0]?.d ?? 0)) / 3.156e10 * 10) / 10 },
    fontes, safras: ss, medias, modelo, estimativaAtual,
    score: { total, componentes: comp },
    alertas, ndviSerie: ndvi, chuvaMensal, exemplo: !!input.exemplo,
  };
}
