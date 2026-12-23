export type SignalInput = {
  externalId: string; url?: string; author?: string; title?: string; body: string;
  topic?: string; publishedAt: Date; comments?: number; likes?: number; raw?: unknown;
};

export type ListeningCtx = { topics: string[]; since: Date; config: Record<string, unknown>; secret?: string | null };

export type IndexValue = { dimension: 'comex' | 'endiv' | 'inad' | 'sat' | 'clima' | 'jur'; value: number; raw: unknown; source: string; refDate: string };
export type Muni = { ibge: number; name: string; uf: string; lat: number | null; lon: number | null };

export type ConnectorMeta = {
  id: string;
  label: string;
  kind: 'dados-publicos' | 'listening' | 'enriquecimento' | 'entrada';
  env: string[]; // variáveis exigidas (vazio = funciona sem chave)
  docs: string;
  policy: string; // o que é permitido coletar
};
