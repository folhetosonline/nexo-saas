import { http } from '../http';
import { normalize } from '../engines/score';
import type { IndexValue, Muni } from './types';

/** ComexStat (MDIC): exportações FOB do município nos últimos 12 meses fechados. */
export async function exportacoesMunicipio(m: Muni) {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth() - 2, 1); // ComexStat publica com ~1 mês de defasagem
  const from = new Date(to.getFullYear() - 1, to.getMonth() + 1, 1);
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const body = {
    flow: 'export', monthDetail: false,
    period: { from: ym(from), to: ym(to) },
    filters: [{ filter: 'city', values: [m.ibge] }],
    details: ['city'], metrics: ['metricFOB'],
  };
  const r = await http<{ data?: { list?: { metricFOB?: string | number }[] } }>('https://api-comexstat.mdic.gov.br/cities', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, timeoutMs: 45000,
  });
  const fob = (r.data?.list ?? []).reduce((s, x) => s + Number(x.metricFOB ?? 0), 0);
  return { from: ym(from), to: ym(to), fobUsd: fob };
}

export async function indiceComex(m: Muni): Promise<IndexValue> {
  const e = await exportacoesMunicipio(m);
  // escala log: US$ 1 mi → 0, US$ 2 bi → 100
  const v = normalize(Math.log10(Math.max(1, e.fobUsd)), 6, Math.log10(2e9));
  return { dimension: 'comex', value: v, raw: e, source: 'ComexStat/MDIC', refDate: e.to };
}
