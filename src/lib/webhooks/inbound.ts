import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '@/db';
import { TIPOS_CONTA } from '../modulos';
import { createAccount } from '../services';

/** Formato normalizado de lead que qualquer fonte de entrada vira. */
export const LeadIn = z.object({
  externalId: z.string().min(1),
  type: z.enum(TIPOS_CONTA).default('produtor'),
  setor: z.string().optional(),
  company: z.string().min(2),
  cnpj: z.string().optional(),
  contactName: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  whatsappOptIn: z.boolean().default(false),
  areaHa: z.coerce.number().int().positive().optional(),
  culture: z.string().optional(),
  ibge: z.coerce.number().int().optional(),
  note: z.string().optional(),
});
export type LeadIn = z.infer<typeof LeadIn>;

/** Meta Lead Ads entrega field_data [{name, values[]}] depois de buscarmos o lead pelo leadgen_id. */
export function fromMetaFields(id: string, fields: { name: string; values: string[] }[]): LeadIn {
  const f = (n: string) => fields.find((x) => x.name === n)?.values?.[0];
  return LeadIn.parse({
    externalId: id, company: f('company_name') ?? f('empresa') ?? f('full_name') ?? 'Lead Meta',
    contactName: f('full_name'), email: f('email'), phone: f('phone_number'),
    areaHa: f('area_ha') ?? f('hectares'), culture: f('cultura'), whatsappOptIn: f('whatsapp_opt_in') === 'true',
  });
}

/** LinkedIn Lead Sync: respostas {question, answer} já resolvidas pelo integrador. */
export function fromLinkedIn(id: string, answers: Record<string, string>): LeadIn {
  return LeadIn.parse({
    externalId: id, company: answers.companyName ?? answers.company ?? 'Lead LinkedIn',
    contactName: [answers.firstName, answers.lastName].filter(Boolean).join(' ') || undefined,
    email: answers.emailAddress ?? answers.email, phone: answers.phoneNumber, culture: answers.cultura, areaHa: answers.area_ha,
  });
}

/** Grava o evento cru (idempotente por externalId) e cria conta, contato e oportunidade. */
export async function ingestLead(orgId: string, source: string, lead: LeadIn, raw: unknown) {
  const [ev] = await db.insert(schema.inboundEvents).values({ orgId, source, externalId: lead.externalId, payload: raw as object })
    .onConflictDoNothing().returning();
  if (!ev) return { duplicate: true as const };
  try {
    const acc = await createAccount(orgId, {
      type: lead.type, setor: lead.setor, name: lead.company, cnpj: lead.cnpj, areaHa: lead.areaHa, culture: lead.culture, ibge: lead.ibge,
      source: `Webhook · ${source}`,
      contact: lead.contactName ? { name: lead.contactName, email: lead.email, phone: lead.phone, whatsappOptIn: lead.whatsappOptIn } : undefined,
      note: lead.note,
    });
    await db.update(schema.inboundEvents).set({ processedAt: new Date() }).where(eqId(ev.id));
    return { duplicate: false as const, accountId: acc.id };
  } catch (e) {
    await db.update(schema.inboundEvents).set({ error: (e as Error).message }).where(eqId(ev.id));
    throw e;
  }
}

const eqId = (id: string) => eq(schema.inboundEvents.id, id);
