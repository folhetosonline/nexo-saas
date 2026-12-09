/**
 * Tiles raster gerados no navegador por protocolos customizados do MapLibre (addProtocol).
 * Em produção, troque estes protocolos por fontes reais: Sentinel-2 (índices), mapas de colheita
 * (shapefile/ISOXML do monitor), MDE (Copernicus DEM / Topodata) e imagem base (Esri/Mapbox).
 */
import maplibregl from 'maplibre-gl';
import { lut, RAMPS, type RampId } from './colormap';
import { cloudAt, elevation, FIELDS, indexFn, ndvi, productivity, SAT_DATES, type IndexId } from './data';
import { pointInRing, tileToLngLat } from './geo';
import { fbm } from './noise';
import { CLASSES } from '@/lib/sat/mapbiomas-classes';

const hex = (h: string, a = 150): [number, number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
const USO = { soja: hex(CLASSES[39].cor), pasto: hex(CLASSES[15].cor), mata: hex(CLASSES[3].cor), cerrado: hex(CLASSES[4].cor), agua: hex(CLASSES[33].cor) };

const S = 256;
type Px = (lon: number, lat: number, px: number, py: number) => [number, number, number, number] | null;

async function render(z: number, x: number, y: number, fn: Px, step = 1): Promise<ArrayBuffer> {
  const cv = new OffscreenCanvas(S, S), ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(S, S), d = img.data;
  const [w, n] = tileToLngLat(x, y, z), [e, s] = tileToLngLat(x + 1, y + 1, z);
  const tw = [w, s, e, n];
  const fields = FIELDS.filter((f) => !(f.bbox[0] > tw[2] || f.bbox[2] < tw[0] || f.bbox[1] > tw[3] || f.bbox[3] < tw[1]));
  for (let py = 0; py < S; py += step) {
    const lat = n + (s - n) * ((py + 0.5) / S);
    for (let px = 0; px < S; px += step) {
      const lon = w + (e - w) * ((px + 0.5) / S);
      const inField = fields.some((f) => lon >= f.bbox[0] && lon <= f.bbox[2] && lat >= f.bbox[1] && lat <= f.bbox[3] && pointInRing([lon, lat], f.ring));
      const c = fn(lon, lat, inField ? 1 : 0, py);
      if (!c) continue;
      for (let oy = 0; oy < step; oy++) for (let ox = 0; ox < step; ox++) {
        const i = ((py + oy) * S + px + ox) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3];
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer();
}

const ramp = (id: RampId, v: number, a = 255): [number, number, number, number] => {
  const r = RAMPS[id], t = lut(id), i = Math.round(Math.max(0, Math.min(1, (v - r.min) / (r.max - r.min))) * 255) * 3;
  return [t[i], t[i + 1], t[i + 2], a];
};
const parse = (url: string) => {
  const u = new URL(url.replace(/^[a-z-]+:\/\//, 'http://t/'));
  const [z, x, y] = u.pathname.split('/').filter(Boolean).map(Number);
  return { z, x, y, q: u.searchParams };
};

let registered = false;
export function registerProtocols() {
  if (registered) return; registered = true;

  // Imagem base pseudo-satélite: cerrado/mata fora dos talhões, solo/soja dentro (data mais recente)
  maplibregl.addProtocol('nexo-base', async (p) => {
    const { z, x, y } = parse(p.url);
    const last = SAT_DATES[SAT_DATES.length - 1].date;
    return { data: await render(z, x, y, (lon, lat, inF) => {
      const t = fbm(lon * 900, lat * 900, 31, 3), big = fbm(lon * 60, lat * 60, 33, 3);
      if (inF) { const v = ndvi(lon, lat, last); const k = (v - 0.15) / 0.75; return [118 - 70 * k + t * 14, 96 - 10 * k + t * 12, 70 - 40 * k + t * 8, 255]; }
      if (big > 0.62) return [64 + t * 20, 74 + t * 18, 48 + t * 10, 255]; // pastagem
      return [30 + t * 18, 46 + t * 20, 30 + t * 12, 255]; // mata/cerrado
    }, z < 11 ? 4 : z < 13 ? 2 : 1) };
  });

  // Uso do solo simulado nas cores do MapBiomas: soja nos talhões, pastagem e vegetação nativa fora
  maplibregl.addProtocol('nexo-uso', async (p) => {
    const { z, x, y } = parse(p.url);
    return { data: await render(z, x, y, (lon, lat, inF) => {
      if (inF) return USO.soja;
      const big = fbm(lon * 60, lat * 60, 33, 3), w = fbm(lon * 140, lat * 140, 41, 2);
      if (w > 0.78) return USO.agua;
      if (big > 0.62) return USO.pasto;
      return fbm(lon * 300, lat * 300, 37, 2) > 0.5 ? USO.mata : USO.cerrado;
    }, z < 11 ? 4 : z < 13 ? 2 : 1) };
  });

  // Índices de satélite por data (com nuvens nas datas nubladas)
  maplibregl.addProtocol('nexo-idx', async (p) => {
    const { z, x, y, q } = parse(p.url);
    const id = (q.get('i') ?? 'ndvi') as IndexId, date = q.get('d') ?? SAT_DATES[SAT_DATES.length - 1].date;
    const sd = SAT_DATES.find((s) => s.date === date) ?? SAT_DATES[SAT_DATES.length - 1];
    const fn = indexFn[id];
    return { data: await render(z, x, y, (lon, lat, inF) => {
      if (!inF) return null;
      const c = ramp(id, fn(lon, lat, date)); const cl = cloudAt(lon, lat, sd);
      if (cl > 0) for (let k = 0; k < 3; k++) c[k] = c[k] + (236 - c[k]) * cl;
      return c;
    }) };
  });

  // Mapa de produtividade (colheita) por ano-safra
  maplibregl.addProtocol('nexo-yield', async (p) => {
    const { z, x, y, q } = parse(p.url);
    const yr = Number(q.get('y') ?? 2025);
    return { data: await render(z, x, y, (lon, lat, inF) => (inF ? ramp('produtividade', productivity(lon, lat, yr)) : null)) };
  });

  // Relevo: hipsometria + curvas de nível a cada 2 m
  maplibregl.addProtocol('nexo-relief', async (p) => {
    const { z, x, y } = parse(p.url);
    const [w, n] = tileToLngLat(x, y, z), [e, s] = tileToLngLat(x + 1, y + 1, z), dx = (e - w) / S, dy = (s - n) / S;
    const step = z >= 15 ? 2 : 5;
    return { data: await render(z, x, y, (lon, lat) => {
      const h = elevation(lon, lat), hr = elevation(lon + dx, lat), hd = elevation(lon, lat + dy);
      const line = Math.floor(h / step) !== Math.floor(hr / step) || Math.floor(h / step) !== Math.floor(hd / step);
      const major = line && Math.floor(h / (step * 5)) !== Math.floor(Math.min(hr, hd) / (step * 5));
      if (major) return [20, 22, 24, 230];
      if (line) return [30, 34, 36, 170];
      return ramp('relevo', h, 200);
    }) };
  });

  // MDE em codificação Terrarium para terreno 3D e sombreamento
  maplibregl.addProtocol('nexo-dem', async (p) => {
    const { z, x, y } = parse(p.url);
    return { data: await render(z, x, y, (lon, lat) => {
      const v = elevation(lon, lat) + 32768;
      return [Math.floor(v / 256), Math.floor(v % 256), Math.floor((v - Math.floor(v)) * 256), 255];
    }, z < 12 ? 2 : 1) };
  });
}
