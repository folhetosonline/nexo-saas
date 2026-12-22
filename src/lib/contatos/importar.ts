import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '@/db';
import { sha256 } from '../crypto';
import { tipoDoSetor } from './classificar';

const t = (n: number) => z.string().trim().min(1).max(n).optional();
export const Lote = z.object({
  origem: z.string().trim().min(3).max(120),
  linhas: z.array(z.object({
    nome: z.string().trim().min(1).max(601), cargo: t(300), empresa: t(300), setor: t(120), uf: z.string().regex(/^[A-Z]{2}$/).optional(), email: t(200), telefone: t(60),
    linkedin: z.string().url().regex(/^https?:\/\//i).max(300).optional(), cnpj: z.string().regex(/^\d{14}$/).optional(), fonte: t(120), id: t(120),
  })).min(1).max(1000),
});
export const SEM_EMPRESA = 'Sem empresa informada';
const chave = (s: string) => s.trim().toLowerCase();

/**
 * Grava um lote na base única. Não cria oportunidade nem dispara webhook (seriam milhares de uma vez) e nunca marca opt-in.
 * Reimportar o mesmo arquivo atualiza os contatos (externalId) e só completa campos vazios da empresa.
 */
export async function importarLote(orgId: string, { origem, linhas }: z.infer<typeof Lote>) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'importar:' + orgId}))`);
    // 1. empresas do lote
    const novas = new Map<string, { nome: string; setor?: string; uf?: string; cnpj?: string }>();
    for (const l of linhas) {
      const nome = l.empresa ?? SEM_EMPRESA, a = novas.get(chave(nome));
      if (!a) novas.set(chave(nome), { nome, ...(l.empresa ? { setor: l.setor, uf: l.uf, cnpj: l.cnpj } : {}) });
      else if (l.empresa) { a.setor ??= l.setor; a.uf ??= l.uf; a.cnpj ??= l.cnpj; }
    }
    const nomeKey = sql<string>`lower(${schema.accounts.name})`;
    const cnpjs = [...novas.values()].flatMap((x) => x.cnpj ?? []);
    const achadas = await tx.select({ id: schema.accounts.id, k: nomeKey, cnpj: schema.accounts.cnpj, setor: schema.accounts.setor, uf: schema.accounts.uf }).from(schema.accounts)
      .where(and(eq(schema.accounts.orgId, orgId), cnpjs.length ? sql`(${inArray(nomeKey, [...novas.keys()])} or ${inArray(schema.accounts.cnpj, cnpjs)})` : inArray(nomeKey, [...novas.keys()])));
    const porNome = new Map(achadas.map((a) => [a.k, a])), porCnpj = new Map(achadas.filter((a) => a.cnpj).map((a) => [a.cnpj!, a]));
    const idDa = new Map<string, string>(), criar: (typeof schema.accounts.$inferInsert)[] = [], chavesCriar: string[] = [], cnpjUsado = new Set<string>();
    for (const [k, e] of novas) {
      const ex = (e.cnpj && porCnpj.get(e.cnpj)) || porNome.get(k);
      if (ex) {
        idDa.set(k, ex.id);
        if ((!ex.setor && e.setor) || (!ex.uf && e.uf)) await tx.update(schema.accounts).set({
          setor: ex.setor ?? e.setor, uf: ex.uf ?? e.uf, updatedAt: new Date(),
          ...(!ex.setor && e.setor ? { type: sql`case when ${schema.accounts.type} = 'outros' then ${tipoDoSetor(e.setor)}::account_type else ${schema.accounts.type} end` } : {}),
        }).where(eq(schema.accounts.id, ex.id));
        continue;
      }
      const cnpj = e.cnpj && !cnpjUsado.has(e.cnpj) ? e.cnpj : null; if (cnpj) cnpjUsado.add(cnpj);
      criar.push({ orgId, type: tipoDoSetor(e.setor), name: e.nome, setor: e.setor ?? null, uf: e.uf ?? null, cnpj, source: origem }); chavesCriar.push(k);
    }
    if (criar.length) (await tx.insert(schema.accounts).values(criar).returning({ id: schema.accounts.id })).forEach((r, i) => idDa.set(chavesCriar[i], r.id));

    // 2. contatos
    const vals = new Map<string, typeof schema.contacts.$inferInsert>();
    for (const l of linhas) {
      const externalId = l.id ? `id:${l.id}` : 'h:' + sha256(l.linkedin ?? l.email ?? `${chave(l.nome)}|${chave(l.empresa ?? '')}`).slice(0, 32);
      vals.set(externalId, { orgId, accountId: idDa.get(chave(l.empresa ?? SEM_EMPRESA))!, externalId, name: l.nome, role: l.cargo ?? null, email: l.email ?? null, phone: l.telefone ?? null, linkedin: l.linkedin ?? null, source: l.fonte ? `${origem} · ${l.fonte}` : origem });
    }
    const x = (c: string) => sql.raw(`excluded.${c}`), ct = schema.contacts;
    const r = await tx.insert(ct).values([...vals.values()]).onConflictDoUpdate({
      target: [ct.orgId, ct.externalId],
      set: { name: x('name'), accountId: x('account_id'), role: sql`coalesce(excluded.role, ${ct.role})`, email: sql`coalesce(excluded.email, ${ct.email})`, phone: sql`coalesce(excluded.phone, ${ct.phone})`, linkedin: sql`coalesce(excluded.linkedin, ${ct.linkedin})` },
    }).returning({ novo: sql<boolean>`(xmax = 0)` });
    const novos = r.filter((y) => y.novo).length;
    return { novos, atualizados: r.length - novos, repetidos: linhas.length - r.length, empresas: criar.length };
  });
}
