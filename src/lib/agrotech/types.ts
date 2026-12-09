/** Tipos do Agrotech: séries diárias de clima, série de vigor (NDVI) e produtividade oficial. */
export type DiaClima = { d: string; chuva: number; tmax: number; tmin: number; et0: number | null; rad: number | null };
export type PontoNdvi = { d: string; ndvi: number };
export type Produtividade = { ano: number; cultura: 'soja' | 'milho'; kgHa: number };
export type Local = { lat: number; lon: number; bbox?: [number, number, number, number]; ibge?: number | null; nome: string };

export type FonteUso = { id: string; nome: string; url: string; chave: boolean; ok: boolean; erro?: string; registros: number; periodo?: string };

export type Safra = {
  safra: string; // "2023/24"
  anoColheita: number;
  parcial: boolean; // safra em curso: números até a data mais recente
  chuvaMm: number; // out–mar
  inicioChuvas: string | null; // 1º dia a partir de 15/set que abre 5 dias com 30 mm
  atrasoChuvasDias: number | null; // contra a média das safras analisadas
  veranicoMax: number; // maior sequência de dias com < 2 mm entre dez e fev
  diasCalor: number; // dias com máxima ≥ 35 °C entre dez e fev
  et0Mm: number | null;
  balancoMm: number | null; // chuva − ET0, out–mar
  ndviPico: number | null;
  ndviPicoData: string | null;
  ndviMedio: number | null;
  produtividadeSoja: number | null; // sc/ha, IBGE PAM do município
};

export type Dossie = {
  local: Local;
  geradoEm: string;
  periodo: { inicio: string; fim: string; anos: number };
  fontes: FonteUso[];
  safras: Safra[];
  medias: { chuvaMm: number; veranicoMax: number; diasCalor: number; ndviPico: number | null; produtividadeSoja: number | null };
  modelo: { pares: number; a: number; b: number; r: number } | null; // sc/ha = a + b × NDVI de pico
  estimativaAtual: { safra: string; scHa: number; base: string } | null;
  score: { total: number; componentes: { id: string; rotulo: string; valor: number; peso: number; leitura: string }[] };
  alertas: { nivel: 'alto' | 'medio' | 'info'; texto: string }[];
  ndviSerie: PontoNdvi[];
  chuvaMensal: { mes: string; mm: number; normal: number }[];
  exemplo: boolean;
};
