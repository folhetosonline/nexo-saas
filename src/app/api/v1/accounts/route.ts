import { z } from 'zod';
import { accountsWithScores, createAccount } from '@/lib/services';
import { TIPOS_CONTA } from '@/lib/modulos';
import { rating } from '@/lib/engines/score';
import { withKey } from '../_util';

export const GET = () => withKey(async (org) => (await accountsWithScores(org)).map((r) => ({
  id: r.account.id, type: r.account.type, name: r.account.name, setor: r.account.setor, cnpj: r.account.cnpj, municipio: r.muni ? `${r.muni.name}/${r.muni.uf}` : null,
  areaHa: r.account.areaHa, culture: r.account.culture, fit: r.fit, score: r.score == null ? null : Math.round(r.score), rating: r.score == null ? null : rating(r.score), stage: r.opp?.stage, value: r.opp?.value,
})));

const Body = z.object({
  type: z.enum(TIPOS_CONTA), name: z.string().default(''), cnpj: z.string().optional(), ibge: z.number().int().optional(),
  setor: z.string().optional(), uf: z.string().length(2).optional(), culture: z.string().optional(), areaHa: z.number().int().optional(), ruralPortfolioMi: z.number().optional(), source: z.string().default('API'),
});
export const POST = (req: Request) => withKey(async (org) => createAccount(org, Body.parse(await req.json())));
