/**
 * Consórcio em Ondas (Módulo 1). Premissas padrão da planilha NEXO:
 * carta R$ 1 Mi, 100 meses, taxa de administração 16%, fundo de reserva 2%, soja R$ 140/sc, margem 18 sc/ha.
 * Valores em moeda constante (Res. BCB nº 285: correção setorial, sem juros compostos).
 */
export type ConsorcioInput = {
  carta: number; ondas: number; prazoMeses: number; taxaAdm: number; fundoReserva: number;
  precoSaca: number; margemScHa: number; jurosComparado: number; anosComparado: number; areaHa?: number;
};

export const CONSORCIO_PADRAO: ConsorcioInput = {
  carta: 1_000_000, ondas: 3, prazoMeses: 100, taxaAdm: 16, fundoReserva: 2,
  precoSaca: 140, margemScHa: 18, jurosComparado: 12.5, anosComparado: 8,
};

export function simularConsorcio(p: ConsorcioInput) {
  const parcela = (p.carta * (1 + p.taxaAdm / 100 + p.fundoReserva / 100)) / p.prazoMeses;
  const anual = parcela * 12;
  const ondaAnos = p.prazoMeses / 12;
  const i = p.jurosComparado / 100;
  const pmt = (p.carta * i) / (1 - (1 + i) ** -p.anosComparado);
  const anos = Math.ceil(ondaAnos) + p.ondas;
  const consorcio: number[] = [], financiamento: number[] = [];
  for (let y = 0; y < anos; y++) {
    let c = 0, f = 0;
    for (let w = 0; w < p.ondas; w++) {
      if (y >= w && y < w + ondaAnos) c += anual * Math.min(1, w + ondaAnos - y);
      if (y >= w && y < w + p.anosComparado) f += pmt;
    }
    consorcio.push(round(c)); financiamento.push(round(f));
  }
  const media6 = (a: number[]) => a.slice(0, 6).reduce((s, x) => s + x, 0) / Math.min(6, a.length);
  const valorHa = p.precoSaca * p.margemScHa;
  const haConsorcio = media6(consorcio) / valorHa;
  const haFinanciamento = media6(financiamento) / valorHa;
  const pico = Math.max(...consorcio);
  return {
    parcelaMensal: round(parcela), parcelaAnual: round(anual), picoMensal: round(pico / 12),
    custoTotalConsorcio: round(p.carta * p.ondas * (1 + p.taxaAdm / 100)),
    custoTotalFinanciamento: round(pmt * p.anosComparado * p.ondas),
    desembolsoAnual: { consorcio, financiamento },
    esforcoHaAno: { consorcio: round(haConsorcio, 1), financiamento: round(haFinanciamento, 1) },
    reducaoEsforco: round(1 - haConsorcio / haFinanciamento, 3),
    picoSobreArea: p.areaHa ? round(pico / valorHa / p.areaHa, 3) : null,
    receitaNexo: { originacao3pct: round(p.carta * p.ondas * 0.03), saasMensal: 450 },
  };
}

const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d;
