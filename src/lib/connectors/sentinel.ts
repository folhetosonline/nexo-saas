import { http } from '../http';
import { normalize } from '../engines/score';
import type { IndexValue, Muni } from './types';

/**
 * NDVI médio (Sentinel-2 L2A) num quadrado de ~10 km em torno da sede do município, últimos 60 dias,
 * via Statistical API do Copernicus Data Space. Exige SENTINEL_CLIENT_ID/SECRET (conta gratuita).
 */
export async function indiceSatelite(m: Muni): Promise<IndexValue | null> {
  const id = process.env.SENTINEL_CLIENT_ID, secret = process.env.SENTINEL_CLIENT_SECRET;
  if (!id || !secret || m.lat == null || m.lon == null) return null;
  const tok = await http<{ access_token: string }>('https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }).toString(),
  });
  const d = 0.05;
  const to = new Date(), from = new Date(Date.now() - 60 * 864e5);
  const evalscript = `//VERSION=3
function setup(){return{input:[{bands:["B04","B08","SCL","dataMask"]}],output:[{id:"ndvi",bands:1},{id:"dataMask",bands:1}]}}
function evaluatePixel(s){const ok=s.dataMask&&[4,5].includes(s.SCL);return{ndvi:[(s.B08-s.B04)/(s.B08+s.B04)],dataMask:[ok?1:0]}}`;
  const r = await http<{ data: { outputs: { ndvi: { bands: { B0: { stats: { mean: number } } } } } }[] }>('https://sh.dataspace.copernicus.eu/api/v1/statistics', {
    method: 'POST', headers: { Authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json' }, timeoutMs: 60000,
    body: JSON.stringify({
      input: { bounds: { bbox: [m.lon - d, m.lat - d, m.lon + d, m.lat + d] }, data: [{ type: 'sentinel-2-l2a', dataFilter: { maxCloudCoverage: 40 } }] },
      aggregation: { timeRange: { from: from.toISOString(), to: to.toISOString() }, aggregationInterval: { of: 'P60D' }, evalscript, resx: 0.0005, resy: 0.0005 },
    }),
  });
  const mean = r.data[0]?.outputs.ndvi.bands.B0.stats.mean;
  if (mean == null || Number.isNaN(mean)) return null;
  return { dimension: 'sat', value: normalize(mean, 0.15, 0.8), raw: { ndviMedio: mean }, source: 'Sentinel-2 (Copernicus)', refDate: to.toISOString().slice(0, 10) };
}
