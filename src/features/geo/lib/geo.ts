export type LngLat = [number, number];
export type Ring = LngLat[];

export function pointInRing([x, y]: LngLat, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function bbox(ring: Ring): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of ring) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c, d];
}

/** Área aproximada em hectares (projeção equiretangular local). */
export function areaHa(ring: Ring) {
  const lat0 = (ring.reduce((s, p) => s + p[1], 0) / ring.length) * Math.PI / 180;
  const kx = 111320 * Math.cos(lat0), ky = 110540;
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * kx * ring[i + 1][1] * ky - ring[i + 1][0] * kx * ring[i][1] * ky;
  return Math.abs(s / 2) / 1e4;
}

export const centroid = (ring: Ring): LngLat => { const n = ring.length - 1; return [ring.slice(0, n).reduce((s, p) => s + p[0], 0) / n, ring.slice(0, n).reduce((s, p) => s + p[1], 0) / n]; };

export function distKm(a: LngLat, b: LngLat) {
  const R = 6371, dLat = (b[1] - a[1]) * Math.PI / 180, dLon = (b[0] - a[0]) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * Math.PI / 180) * Math.cos(b[1] * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function lineLength(line: LngLat[]) { let s = 0; for (let i = 1; i < line.length; i++) s += distKm(line[i - 1], line[i]); return s; }

/** Ponto a uma fração (0..1) do comprimento da linha. */
export function along(line: LngLat[], f: number): LngLat {
  const total = lineLength(line); let target = Math.max(0, Math.min(1, f)) * total;
  for (let i = 1; i < line.length; i++) {
    const d = distKm(line[i - 1], line[i]);
    if (target <= d) { const u = d ? target / d : 0; return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * u, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * u]; }
    target -= d;
  }
  return line[line.length - 1];
}

export function rect(cx: number, cy: number, w: number, h: number, rot = 0, jitter = 0, seed = 1): Ring {
  const c = Math.cos(rot), s = Math.sin(rot), j = (i: number) => (Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453 % 1) * jitter;
  const pts: LngLat[] = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y], i) => [cx + (x + j(i)) * c - (y + j(i + 4)) * s, cy + (x + j(i)) * s + (y + j(i + 4)) * c]);
  return [...pts, pts[0]];
}

export function circle(cx: number, cy: number, rKm: number, n = 48): Ring {
  const kx = 1 / (111.32 * Math.cos(cy * Math.PI / 180)), ky = 1 / 110.54;
  const pts: LngLat[] = [...Array(n)].map((_, i) => [cx + Math.cos((i / n) * 2 * Math.PI) * rKm * kx, cy + Math.sin((i / n) * 2 * Math.PI) * rKm * ky]);
  return [...pts, pts[0]];
}

export function tileToLngLat(x: number, y: number, z: number): LngLat {
  const n = 2 ** z, lon = (x / n) * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180 / Math.PI;
  return [lon, lat];
}
