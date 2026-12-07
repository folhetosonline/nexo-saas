import { z } from 'zod';
import { db, schema } from '@/db';
import { CONSORCIO_PADRAO, simularConsorcio } from '@/lib/engines/consorcio';
import { emit } from '@/lib/webhooks/outbound';
import { withKey } from '../_util';

const Body = z.object({
  carta: z.number().positive().default(CONSORCIO_PADRAO.carta), ondas: z.number().int().min(1).max(10).default(CONSORCIO_PADRAO.ondas),
  prazoMeses: z.number().int().min(12).max(240).default(CONSORCIO_PADRAO.prazoMeses), taxaAdm: z.number().min(0).max(40).default(CONSORCIO_PADRAO.taxaAdm),
  fundoReserva: z.number().min(0).max(10).default(CONSORCIO_PADRAO.fundoReserva), precoSaca: z.number().positive().default(CONSORCIO_PADRAO.precoSaca),
  margemScHa: z.number().positive().default(CONSORCIO_PADRAO.margemScHa), jurosComparado: z.number().positive().default(CONSORCIO_PADRAO.jurosComparado),
  anosComparado: z.number().int().min(1).max(20).default(CONSORCIO_PADRAO.anosComparado), areaHa: z.number().positive().optional(),
  accountId: z.string().uuid().optional(),
});

export const POST = (req: Request) => withKey(async (org) => {
  const { accountId, ...input } = Body.parse(await req.json());
  const result = simularConsorcio(input);
  const [sim] = await db.insert(schema.simulations).values({ orgId: org, accountId, input, result }).returning();
  await emit(org, 'simulation.created', { id: sim.id, accountId, result });
  return { id: sim.id, input, result };
});
