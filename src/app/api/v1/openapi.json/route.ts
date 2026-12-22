import { NextResponse } from 'next/server';

const spec = {
  openapi: '3.1.0',
  info: { title: 'NEXO API', version: '1.0.0', description: 'Contas, oportunidades, sinais, score Agro-Sense e simulador de consórcio. Autenticação: Bearer nexo_...' },
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
  security: [{ bearer: [] }],
  paths: {
    '/api/v1/accounts': { get: { summary: 'Lista contas com ICP fit e rating' }, post: { summary: 'Cria conta (enriquece pelo CNPJ) e oportunidade' } },
    '/api/v1/opportunities': { get: { summary: 'Lista oportunidades' } },
    '/api/v1/opportunities/{id}': { patch: { summary: 'Muda etapa e/ou valor; dispara opportunity.stage_changed' } },
    '/api/v1/signals': { get: { summary: 'Sinais de social listening, com dor e intenção citadas e prioridade 0–100 (não é probabilidade de compra)', parameters: [{ name: 'dias', in: 'query', schema: { type: 'integer' } }] } },
    '/api/v1/score/{ibge}': { get: { summary: 'Score Agro-Sense do município' } },
    '/api/v1/consorcio': { post: { summary: 'Simula o Consórcio em Ondas' } },
  },
  'x-webhooks': {
    eventos: ['account.created', 'opportunity.created', 'opportunity.stage_changed', 'signal.created', 'signal.converted', 'score.updated', 'simulation.created', 'lead.replied', 'lead.hot'],
    assinatura: 'Header X-Nexo-Signature: sha256=HMAC_SHA256(secret, `${X-Nexo-Timestamp}.${corpo}`)',
  },
};
export const GET = () => NextResponse.json(spec);
