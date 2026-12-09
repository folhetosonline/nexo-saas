import 'server-only';
import { fromUrl, type GeoTIFF } from 'geotiff';
import { encode } from 'fast-png';
import { CLASSES } from './mapbiomas-classes';

/**
 * Uso e cobertura da terra do MapBiomas Brasil (Coleção 10, 30 m, anual de 2019 a 2024), lido por faixa de bytes
 * dos COGs públicos espelhados pelo WRI no Source Cooperative (CC BY-SA 4.0, sem chave). Identifica soja, cana, arroz,
 * algodão, outras temporárias, café, citrus, dendê, outras perenes, pastagem, silvicultura e mosaico de usos.
 */
export const ANOS_USO = [2019, 2020, 2021, 2022, 2023, 2024];
const url = (ano: number) => `https://data.source.coop/tristangruppwri/mapbiomas/mapbiomas-brazil/mapbiomas_brazil_${ano}/mapbiomas_brazil_${ano}.tif`;
const RES = 0.0002694945852358564; // graus por pixel (~30 m)

const cache = new Map<number, Promise<GeoTIFF>>();
const tiff = (ano: number) => { let t = cache.get(ano); if (!t) { t = fromUrl(url(ano)); t.catch(() => cache.delete(ano)); cache.set(ano, t); } return t; };

const RGBA = (() => {
  const t = new Uint8Array(256 * 4);
  for (const c of Object.values(CLASSES)) {
    const h = c.cor;
    t.set([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), c.grupo === 'natural' ? 150 : 235], c.id * 4);
  }
  return t;
})();

/** Tile XYZ colorido pela legenda oficial do MapBiomas. Vegetação nativa fica mais transparente para destacar o uso agrícola. */
export async function tileUso(ano: number, z: number, x: number, y: number) {
  const lon = (px: number) => (px / 2 ** z) * 360 - 180;
  const lat = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / 2 ** z))) * 180) / Math.PI;
  const w = lon(x), e = lon(x + 1), n = lat(y), s = lat(y + 1);
  const S = 256;
  const r = (await (await tiff(ano)).readRasters({ bbox: [w, s, e, n], width: S, height: S, resampleMethod: 'nearest', interleave: true })) as unknown as Uint8Array;
  const out = new Uint8Array(S * S * 4);
  for (let py = 0; py < S; py++) {
    const la = lat(y + (py + 0.5) / S);
    const sy = Math.min(S - 1, Math.max(0, Math.floor(((n - la) / (n - s)) * S)));
    for (let px = 0; px < S; px++) {
      const v = r[sy * S + px];
      if (!v) continue;
      out.set(RGBA.subarray(v * 4, v * 4 + 4), (py * S + px) * 4);
    }
  }
  return encode({ width: S, height: S, data: out, channels: 4 });
}

function inRing(lon: number, lat: number, ring: [number, number][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export type Composicao = { id: number; nome: string; grupo: string; ha: number; pct: number }[];

/** Área de cada classe dentro do polígono, na resolução nativa de 30 m. */
export async function composicao(ring: [number, number][], ano: number): Promise<Composicao> {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const w = Math.min(...xs), e = Math.max(...xs), s = Math.min(...ys), n = Math.max(...ys);
  const W = Math.max(1, Math.ceil((e - w) / RES)), H = Math.max(1, Math.ceil((n - s) / RES));
  if (W * H > 4_000_000) throw new Error('Área grande demais para uma leitura: divida o polígono.');
  const r = (await (await tiff(ano)).readRasters({ bbox: [w, s, e, n], width: W, height: H, resampleMethod: 'nearest', interleave: true })) as unknown as Uint8Array;
  const latMid = (n + s) / 2, pxHa = (RES * 111320 * Math.cos((latMid * Math.PI) / 180) * RES * 110574) / 1e4;
  const cont = new Map<number, number>(); let total = 0;
  for (let py = 0; py < H; py++) {
    const la = n - (py + 0.5) * ((n - s) / H);
    for (let px = 0; px < W; px++) {
      const lo = w + (px + 0.5) * ((e - w) / W);
      if (!inRing(lo, la, ring)) continue;
      const v = r[py * W + px]; if (!v) continue;
      cont.set(v, (cont.get(v) ?? 0) + 1); total++;
    }
  }
  return [...cont].map(([id, k]) => ({ id, nome: CLASSES[id]?.nome ?? `Classe ${id}`, grupo: CLASSES[id]?.grupo ?? 'outro', ha: Math.round(k * pxHa * 10) / 10, pct: Math.round((k / total) * 1000) / 10 }))
    .sort((a, b) => b.ha - a.ha);
}
