import 'server-only';
import { and, eq, gte, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getWeights, indexMap } from '@/lib/services';
import { producerScore, regionalScore } from '@/lib/engines/score';
import { propensao, type Propensao } from '@/lib/engines/propensao';
import type { Contato } from './canais';
import { e164 } from './twilio';

export type Linha = { contato: Contato; prop: Propensao; podeEnviar: boolean; motivoNao: string | null; telefone: string | null };

/** Todos os contatos da organização com a propensão a consórcio, do mais quente ao mais frio. Conta sem decisor entra como linha da própria conta. */
export async function rankear(org: string): Promise<Linha[]> {
  const contas = await db.select({ a: schema.accounts, muni: schema.municipalities.name, uf: schema.municipalities.uf })
    .from(schema.accounts).leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .where(and(eq(schema.accounts.orgId, org), eq(schema.accounts.type, 'produtor'))).limit(3000);
  const ids = contas.map((c) => c.a.id);
  if (!ids.length) return [];
  const desde = new Date(Date.now() - 30 * 864e5);
  const [cts, ops, acts, w, idx] = await Promise.all([
    db.select().from(schema.contacts).where(inArray(schema.contacts.accountId, ids)),
    db.select({ accountId: schema.opportunities.accountId, stage: schema.opportunities.stage, product: schema.opportunities.product }).from(schema.opportunities).where(inArray(schema.opportunities.accountId, ids)),
    db.select({ accountId: schema.activities.accountId, body: schema.activities.body }).from(schema.activities).where(and(eq(schema.activities.orgId, org), gte(schema.activities.at, desde))),
    getWeights(org),
    indexMap([...new Set(contas.map((c) => c.a.ibge).filter((x): x is number => x != null))]),
  ]);
  const etapa = new Map<string, string>();
  for (const o of ops) if (o.product === 'consorcio' || !etapa.has(o.accountId)) etapa.set(o.accountId, o.stage);
  const nAct = new Map<string, number>(), resp = new Set<string>();
  for (const a of acts) {
    if (!a.accountId) continue;
    nAct.set(a.accountId, (nAct.get(a.accountId) ?? 0) + 1);
    if (/^Resposta RCS|pediu simulação pelo link|abriu o link/i.test(a.body)) resp.add(a.accountId);
  }
  const out: Linha[] = [];
  for (const { a, muni, uf } of contas) {
    const reg = a.ibge != null ? regionalScore(idx.get(a.ibge) ?? {}, w) : null;
    const credito = producerScore(reg, a.own, a.carStatus);
    const base = { empresa: a.name, contaId: a.id, tipo: a.type, municipio: muni, uf, cultura: a.culture, areaHa: a.areaHa, etapa: etapa.get(a.id) ?? null, optOut: a.optOut };
    const meus = cts.filter((c) => c.accountId === a.id);
    const linhas: Contato[] = meus.length
      ? meus.map((c) => ({ ...base, id: c.id, nome: c.name, cargo: c.role, email: c.email, telefone: c.phone, whatsappOptIn: c.whatsappOptIn, smsOptIn: c.smsOptIn }))
      : [{ ...base, id: `conta-${a.id}`, nome: a.name, cargo: null, email: null, telefone: null, whatsappOptIn: false, smsOptIn: false }];
    for (const c of linhas) {
      const tel = e164(c.telefone);
      const prop = propensao({ areaHa: a.areaHa, cultura: a.culture, uf, carStatus: a.carStatus, scoreCredito: reg == null && !a.own ? null : credito, etapa: c.etapa, interacoes30d: nAct.get(a.id) ?? 0, respondeu: resp.has(a.id), smsOptIn: !!c.smsOptIn, whatsappOptIn: c.whatsappOptIn, optOut: a.optOut });
      const motivoNao = a.optOut ? 'conta com opt-out' : c.id.startsWith('conta-') ? 'sem decisor cadastrado' : !tel ? 'sem celular' : !c.smsOptIn ? 'sem opt-in de SMS/RCS' : null;
      out.push({ contato: c, prop, podeEnviar: !motivoNao, motivoNao, telefone: tel });
    }
  }
  return out.sort((x, y) => y.prop.score - x.prop.score);
}
