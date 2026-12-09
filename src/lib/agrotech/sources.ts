import { http } from '../http';
import type { DiaClima, PontoNdvi, Produtividade } from './types';

/**
 * Fontes do Agrotech. Todas têm histórico de 5 anos ou mais:
 * - NASA POWER (sem chave, desde 1981): chuva, temperatura e radiação diárias por ponto.
 * - Open-Meteo ERA5 (sem chave, desde 1940): reserva do clima, já traz ET0 FAO-56. Uso comercial pede plano pago.
 * - MODIS MOD13Q1 via ORNL DAAC (sem chave, desde 2000): NDVI de 250 m a cada 16 dias.
 * - Sentinel-2 L2A via Copernicus (chave gratuita, desde 2017): NDVI de 10 m sobre o polígono da fazenda.
 * - IBGE PAM / SIDRA tabela 1612 (sem chave): produtividade oficial de soja e milho por município.
 */

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const compact = (s: string) => s.replaceAll('-', '');

export async function climaNasaPower(lat: number, lon: number, inicio: string, fim: string): Promise<DiaClima[]> {
  const url = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=PRECTOTCORR,T2M_MAX,T2M_MIN,ALLSKY_SFC_SW_DWN&community=AG&longitude=${lon}&latitude=${lat}&start=${compact(inicio)}&end=${compact(fim)}&format=JSON`;
  const r = await http<{ properties: { parameter: Record<string, Record<string, number>> } }>(url, { timeoutMs: 60000 });
  const p = r.properties.parameter;
  const out: DiaClima[] = [];
  for (const k of Object.keys(p.PRECTOTCORR ?? {})) {
    const v = (x: number | undefined) => (x == null || x <= -999 ? null : x);
    const chuva = v(p.PRECTOTCORR[k]), tmax = v(p.T2M_MAX?.[k]), tmin = v(p.T2M_MIN?.[k]);
    if (chuva == null || tmax == null || tmin == null) continue;
    out.push({ d: `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`, chuva, tmax, tmin, et0: null, rad: v(p.ALLSKY_SFC_SW_DWN?.[k]) });
  }
  return out;
}

export async function climaOpenMeteo(lat: number, lon: number, inicio: string, fim: string): Promise<DiaClima[]> {
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${inicio}&end_date=${fim}&daily=precipitation_sum,temperature_2m_max,temperature_2m_min,et0_fao_evapotranspiration,shortwave_radiation_sum&timezone=America%2FSao_Paulo`;
  const r = await http<{ daily: { time: string[]; precipitation_sum: (number | null)[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[]; et0_fao_evapotranspiration: (number | null)[]; shortwave_radiation_sum: (number | null)[] } }>(url, { timeoutMs: 60000 });
  const d = r.daily;
  return d.time.flatMap((t, i) => {
    const chuva = d.precipitation_sum[i], tmax = d.temperature_2m_max[i], tmin = d.temperature_2m_min[i];
    if (chuva == null || tmax == null || tmin == null) return [];
    return [{ d: t, chuva, tmax, tmin, et0: d.et0_fao_evapotranspiration[i], rad: d.shortwave_radiation_sum[i] }];
  });
}

/** NDVI MODIS de 250 m (mediana dos pixels num quadrado de ~2 km). O serviço aceita até 10 datas por pedido. */
export async function ndviModis(lat: number, lon: number, inicio: string): Promise<PontoNdvi[]> {
  const base = 'https://modis.ornl.gov/rst/api/v1/MOD13Q1';
  const { dates } = await http<{ dates: { modis_date: string; calendar_date: string }[] }>(`${base}/dates?latitude=${lat}&longitude=${lon}`, { timeoutMs: 30000 });
  const want = dates.filter((x) => x.calendar_date >= inicio);
  const lotes: (typeof want)[] = [];
  for (let i = 0; i < want.length; i += 10) lotes.push(want.slice(i, i + 10));
  const out: PontoNdvi[] = [];
  const pega = async (l: typeof want) => {
    const url = `${base}/subset?latitude=${lat}&longitude=${lon}&band=250m_16_days_NDVI&startDate=${l[0].modis_date}&endDate=${l[l.length - 1].modis_date}&kmAboveBelow=1&kmLeftRight=1`;
    const r = await http<{ scale?: string; subset: { calendar_date: string; data: number[] }[] }>(url, { timeoutMs: 45000 });
    const esc = Number(r.scale ?? '0.0001') || 0.0001;
    for (const s of r.subset) {
      const v = s.data.filter((x) => x > -2000).map((x) => x * esc).sort((a, b) => a - b);
      if (v.length >= 3) out.push({ d: s.calendar_date, ndvi: +v[Math.floor(v.length / 2)].toFixed(4) });
    }
  };
  for (let i = 0; i < lotes.length; i += 4) await Promise.all(lotes.slice(i, i + 4).map(pega));
  return out.sort((a, b) => a.d.localeCompare(b.d));
}

/** NDVI Sentinel-2 de 10 m sobre a área da fazenda, em janelas de 10 dias, só pixels de vegetação ou solo sem nuvem. */
export async function ndviSentinel(bbox: [number, number, number, number], inicio: string): Promise<PontoNdvi[] | null> {
  const id = process.env.SENTINEL_CLIENT_ID, secret = process.env.SENTINEL_CLIENT_SECRET;
  if (!id || !secret) return null;
  const tok = await http<{ access_token: string }>('https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }).toString(),
  });
  const evalscript = `//VERSION=3
function setup(){return{input:[{bands:["B04","B08","SCL","dataMask"]}],output:[{id:"ndvi",bands:1},{id:"dataMask",bands:1}]}}
function evaluatePixel(s){const ok=s.dataMask&&[4,5].includes(s.SCL);return{ndvi:[(s.B08-s.B04)/(s.B08+s.B04)],dataMask:[ok?1:0]}}`;
  const out: PontoNdvi[] = [];
  const y0 = Number(inicio.slice(0, 4)), y1 = new Date().getFullYear();
  for (let y = y0; y <= y1; y++) {
    const from = y === y0 ? inicio : `${y}-01-01`, to = y === y1 ? ymd(new Date()) : `${y}-12-31`;
    const r = await http<{ data: { interval: { from: string }; outputs: { ndvi: { bands: { B0: { stats: { mean: number; sampleCount: number; noDataCount: number } } } } } }[] }>('https://sh.dataspace.copernicus.eu/api/v1/statistics', {
      method: 'POST', headers: { Authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json' }, timeoutMs: 90000,
      body: JSON.stringify({
        input: { bounds: { bbox }, data: [{ type: 'sentinel-2-l2a', dataFilter: { maxCloudCoverage: 60 } }] },
        aggregation: { timeRange: { from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` }, aggregationInterval: { of: 'P10D' }, evalscript, resx: 0.0002, resy: 0.0002 },
      }),
    });
    for (const x of r.data) {
      const s = x.outputs.ndvi.bands.B0.stats;
      if (s.mean == null || Number.isNaN(s.mean) || s.noDataCount / Math.max(1, s.sampleCount) > 0.6) continue;
      out.push({ d: x.interval.from.slice(0, 10), ndvi: +s.mean.toFixed(4) });
    }
  }
  return out;
}

/** IBGE PAM (tabela 1612): rendimento médio em kg/ha de soja (2713) e milho em grão (2711). */
export async function produtividadeIbge(ibge: number, anos = 10): Promise<Produtividade[]> {
  const rows = await http<Record<string, string>[]>(`https://apisidra.ibge.gov.br/values/t/1612/n6/${ibge}/v/112/p/last%20${anos}/c81/2711,2713`, { timeoutMs: 30000 });
  const [head, ...data] = rows;
  const col = (prefixo: string) => Object.keys(head).find((k) => /^D\dN$/.test(k) && head[k].startsWith(prefixo));
  const kAno = col('Ano'), kProd = col('Produto');
  if (!kAno || !kProd) return [];
  return data.flatMap((r) => {
    const v = Number(r.V);
    if (!Number.isFinite(v) || v <= 0) return [];
    const cultura = r[kProd].toLowerCase().startsWith('soja') ? 'soja' : 'milho';
    return [{ ano: Number(r[kAno]), cultura, kgHa: v } as Produtividade];
  });
}

export const FONTES = {
  power: { id: 'nasa-power', nome: 'NASA POWER (clima diário)', url: 'https://power.larc.nasa.gov/docs/services/api/', chave: false },
  openmeteo: { id: 'open-meteo', nome: 'Open-Meteo ERA5 (clima diário)', url: 'https://open-meteo.com/en/docs/historical-weather-api', chave: false },
  modis: { id: 'modis', nome: 'MODIS MOD13Q1 · NASA/ORNL (NDVI 250 m)', url: 'https://modis.ornl.gov/data/modis_webservice.html', chave: false },
  sentinel: { id: 'sentinel', nome: 'Sentinel-2 L2A · Copernicus (NDVI 10 m)', url: 'https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Statistical.html', chave: true },
  ibge: { id: 'ibge-pam', nome: 'IBGE PAM · SIDRA 1612 (produtividade)', url: 'https://sidra.ibge.gov.br/tabela/1612', chave: false },
} as const;
