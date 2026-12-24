import type { ConnectorMeta, ListeningCtx, SignalInput } from './types';
import { youtube } from './youtube';
import { academia } from './academia';
import { rss } from './rss';
import { reddit } from './reddit';
import { linkedin } from './linkedin';
import { instagram } from './instagram';

export const LISTENING: Record<string, { meta: ConnectorMeta; run: (c: ListeningCtx) => Promise<SignalInput[]> }> = {
  youtube: { run: youtube, meta: { id: 'youtube', label: 'YouTube', kind: 'listening', env: ['YOUTUBE_API_KEY'], docs: 'https://developers.google.com/youtube/v3', policy: 'Vídeos e comentários públicos via API oficial, dentro da cota diária.' } },
  rss: { run: rss, meta: { id: 'rss', label: 'Portais de notícias (RSS)', kind: 'listening', env: [], docs: 'https://www.rssboard.org/rss-specification', policy: 'Manchetes e resumos publicados em feed pelo próprio portal.' } },
  academia: { run: academia, meta: { id: 'academia', label: 'Estudos (Crossref)', kind: 'listening', env: [], docs: 'https://www.crossref.org/documentation/retrieve-metadata/rest-api/', policy: 'Título, resumo e autores de artigos, no cadastro aberto do Crossref.' } },
  reddit: { run: reddit, meta: { id: 'reddit', label: 'Reddit', kind: 'listening', env: ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET'], docs: 'https://www.reddit.com/dev/api', policy: 'Posts públicos via Data API com OAuth e User-Agent identificado.' } },
  linkedin: { run: linkedin, meta: { id: 'linkedin', label: 'LinkedIn (página própria)', kind: 'listening', env: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'], docs: 'https://learn.microsoft.com/linkedin/marketing/community-management/', policy: 'Só a página da empresa, via Community Management API. Leads do LinkedIn chegam pelo webhook de Lead Gen Forms. Sem raspagem de perfis.' } },
  instagram: { run: instagram, meta: { id: 'instagram', label: 'Instagram (conta própria)', kind: 'listening', env: ['META_APP_ID', 'META_APP_SECRET'], docs: 'https://developers.facebook.com/docs/instagram-platform', policy: 'Comentários nas mídias da conta profissional da empresa.' } },
};

export const PUBLIC_DATA: ConnectorMeta[] = [
  { id: 'brasilapi', label: 'Receita Federal · CNPJ (BrasilAPI)', kind: 'enriquecimento', env: [], docs: 'https://brasilapi.com.br/docs#tag/CNPJ', policy: 'Dados cadastrais públicos. Sócios pessoa física seguem a LGPD.' },
  { id: 'ibge', label: 'IBGE · Localidades e PAM (SIDRA)', kind: 'dados-publicos', env: [], docs: 'https://servicodados.ibge.gov.br/api/docs', policy: 'Público.' },
  { id: 'bcb', label: 'Banco Central · SGS e SICOR', kind: 'dados-publicos', env: [], docs: 'https://dadosabertos.bcb.gov.br/dataset/matrizdadoscreditorural', policy: 'Público. SCR do produtor só com autorização dele, via instituição.' },
  { id: 'comexstat', label: 'ComexStat · MDIC', kind: 'dados-publicos', env: [], docs: 'https://api-comexstat.mdic.gov.br/docs', policy: 'Público.' },
  { id: 'clima', label: 'Open-Meteo (ERA5)', kind: 'dados-publicos', env: [], docs: 'https://open-meteo.com/en/docs/historical-weather-api', policy: 'Público; uso comercial exige plano pago da Open-Meteo.' },
  { id: 'datajud', label: 'DataJud · CNJ', kind: 'dados-publicos', env: ['DATAJUD_API_KEY'], docs: 'https://datajud-wiki.cnj.jus.br/api-publica/', policy: 'Metadados públicos de processos, sem nomes de partes.' },
  { id: 'sentinel', label: 'Sentinel-2 · Copernicus', kind: 'dados-publicos', env: ['SENTINEL_CLIENT_ID', 'SENTINEL_CLIENT_SECRET'], docs: 'https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Statistical.html', policy: 'Imagens abertas do programa Copernicus.' },
];

export const INBOUND: ConnectorMeta[] = [
  { id: 'meta-leads', label: 'Meta Lead Ads (Facebook/Instagram)', kind: 'entrada', env: ['META_APP_SECRET', 'META_VERIFY_TOKEN'], docs: 'https://developers.facebook.com/docs/marketing-api/guides/lead-ads/', policy: 'Leads que preencheram formulário com consentimento.' },
  { id: 'linkedin-leads', label: 'LinkedIn Lead Gen Forms', kind: 'entrada', env: [], docs: 'https://learn.microsoft.com/linkedin/marketing/lead-sync/', policy: 'Leads que preencheram formulário com consentimento.' },
  { id: 'generico', label: 'Formulário / CRM / n8n / Zapier', kind: 'entrada', env: [], docs: '/integracoes', policy: 'Qualquer sistema que envie JSON assinado com HMAC.' },
];

export const missingEnv = (m: ConnectorMeta) => m.env.filter((e) => !process.env[e]);
