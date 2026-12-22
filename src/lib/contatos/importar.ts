import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '@/db';
import { sha256 } from '../crypto';
import { baseMudou } from './cache';
import { tipoDoSetor } from './classificar';
import { PROFISSOES, SEM_VINCULO, SETOR_SAUDE, TIPOS_ESTABELECIMENTO, type Profissao } from './saude';

const t = (n: number) => z.string().trim().min(1).max(n).optional();
export const Lote = z.object({
  origem: z.string().trim().min(3).max(120),
  linhas: z.array(z.object({
    nome: z.string().trim().min(1).max(601), cargo: t(300), empresa: t(300), setor: t(120), uf: z.string().regex(/^[A-Z]{2}$/).optional(), email: t(200), telefone: t(60),
    linkedin: z.string().url().regex(/^https?:\/\//i).max(300).optional(), cnpj: z.string().regex(/^\d{14}$/).optional(), fonte: t(120), id: t(120),
    profissao: z.enum(PROFISSOES as [Profissao, ...Profissao[]]).optional(), especialidades: z.array(z.string().trim().min(1).max(120)).max(12).optional(), conselho: t(12), registro: t(30), cidade: t(120),
    cnes: z.string().regex(/^\d{7}$/).optional(), tipoEstabelecimento: z.enum(TIPOS_ESTABELECIMENTO as [string, ...string[]]).optional(),
  })).min(1).max(1000),
});
export const SEM_EMPRESA = 'Sem empresa informada';
/** Profissional de saúde sem empresa vai para uma conta do módulo HCP; os demais, para a conta geral. */
const nomeDaConta = (l: { empresa?: string; profissao?: string }) => l.empresa ?? (l.profissao ? SEM_VINCULO : SEM_EMPRESA);
const chave = (s: string) => s.trim().toLowerCase();

/**
 * Grava um lote na base única. Não cria oportunidade nem dispara webhook (seriam milhares de uma vez) e nunca marca opt-in.
 * Reimportar o mesmo arquivo atualiza os contatos (externalId) e só completa campos vazios da empresa.
 */
export async function importarLote(orgId: string, { origem, linhas }: z.infer<typeof Lote>) {
  const total = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'importar:' + orgId}))`);
    // 1. empresas do lote
    const novas = new Map<string, { nome: string; setor?: string; uf?: string; cnpj?: string; cidade?: string; cnes?: string; tipoEstabelecimento?: string }>();
    for (const l of linhas) {
      const nome = nomeDaConta(l), a = novas.get(chave(nome)), setor = l.setor ?? (l.cnes || l.tipoEstabelecimento || !l.empresa && l.profissao ? SETOR_SAUDE : undefined);
      if (!a) novas.set(chave(nome), { nome, setor, ...(l.empresa ? { uf: l.uf, cnpj: l.cnpj, cidade: l.cidade, cnes: l.cnes, tipoEstabelecimento: l.tipoEstabelecimento } : {}) });
      else if (l.empresa) { a.setor ??= setor; a.uf ??= l.uf; a.cnpj ??= l.cnpj; a.cnes ??= l.cnes; a.tipoEstabelecimento ??= l.tipoEstabelecimento; }
    }
    const nomeKey = sql<string>`lower(${schema.accounts.name})`;
    const cnpjs = [...novas.values()].flatMap((x) => x.cnpj ?? []);
    const achadas = await tx.select({ id: schema.accounts.id, k: nomeKey, cnpj: schema.accounts.cnpj, setor: schema.accounts.setor, uf: schema.accounts.uf, cnes: schema.accounts.cnes, tipoEstabelecimento: schema.accounts.tipoEstabelecimento }).from(schema.accounts)
      .where(and(eq(schema.accounts.orgId, orgId), cnpjs.length ? sql`(${inArray(nomeKey, [...novas.keys()])} or ${inArray(schema.accounts.cnpj, cnpjs)})` : inArray(nomeKey, [...novas.keys()])));
    const porNome = new Map(achadas.map((a) => [a.k, a])), porCnpj = new Map(achadas.filter((a) => a.cnpj).map((a) => [a.cnpj!, a]));
    const idDa = new Map<string, string>(), criar: (typeof schema.accounts.$inferInsert)[] = [], chavesCriar: string[] = [], cnpjUsado = new Set<string>();
    for (const [k, e] of novas) {
      const ex = (e.cnpj && porCnpj.get(e.cnpj)) || porNome.get(k);
      if (ex) {
        idDa.set(k, ex.id);
        if ((!ex.setor && e.setor) || (!ex.uf && e.uf) || (!ex.cnes && e.cnes) || (!ex.tipoEstabelecimento && e.tipoEstabelecimento)) await tx.update(schema.accounts).set({
          setor: ex.setor ?? e.setor, uf: ex.uf ?? e.uf, cnes: ex.cnes ?? e.cnes, tipoEstabelecimento: ex.tipoEstabelecimento ?? e.tipoEstabelecimento, updatedAt: new Date(),
          ...(!ex.setor && e.setor ? { type: sql`case when ${schema.accounts.type} = 'outros' then ${tipoDoSetor(e.setor)}::account_type else ${schema.accounts.type} end` } : {}),
        }).where(eq(schema.accounts.id, ex.id));
        continue;
      }
      const cnpj = e.cnpj && !cnpjUsado.has(e.cnpj) ? e.cnpj : null; if (cnpj) cnpjUsado.add(cnpj);
      criar.push({ orgId, type: tipoDoSetor(e.setor), name: e.nome, setor: e.setor ?? null, uf: e.uf ?? null, cidade: e.cidade ?? null, cnes: e.cnes ?? null, tipoEstabelecimento: e.tipoEstabelecimento ?? null, cnpj, source: origem }); chavesCriar.push(k);
    }
    if (criar.length) (await tx.insert(schema.accounts).values(criar).returning({ id: schema.accounts.id })).forEach((r, i) => idDa.set(chavesCriar[i], r.id));

    // 2. contatos
    const vals = new Map<string, typeof schema.contacts.$inferInsert>();
    for (const l of linhas) {
      const externalId = l.id ? `id:${l.id}` : 'h:' + sha256((l.registro && `${l.conselho}:${l.registro}`) ?? l.linkedin ?? l.email ?? `${chave(l.nome)}|${chave(l.empresa ?? '')}`).slice(0, 32);
      vals.set(externalId, { orgId, accountId: idDa.get(chave(nomeDaConta(l)))!, externalId, name: l.nome, role: l.cargo ?? null, email: l.email ?? null, phone: l.telefone ?? null, linkedin: l.linkedin ?? null,
        profissao: l.profissao ?? null, especialidades: l.especialidades ?? null, conselho: l.conselho ?? null, registro: l.registro ?? null, ...(l.profissao ? { uf: l.uf ?? null, cidade: l.cidade ?? null } : {}), source: l.fonte ? `${origem} · ${l.fonte}` : origem });
    }
    const x = (c: string) => sql.raw(`excluded.${c}`), ct = schema.contacts;
    const r = await tx.insert(ct).values([...vals.values()]).onConflictDoUpdate({
      target: [ct.orgId, ct.externalId],
      set: { name: x('name'), accountId: x('account_id'), role: sql`coalesce(excluded.role, ${ct.role})`, email: sql`coalesce(excluded.email, ${ct.email})`, phone: sql`coalesce(excluded.phone, ${ct.phone})`, linkedin: sql`coalesce(excluded.linkedin, ${ct.linkedin})`,
        profissao: sql`coalesce(excluded.profissao, ${ct.profissao})`, especialidades: sql`coalesce(excluded.especialidades, ${ct.especialidades})`, conselho: sql`coalesce(excluded.conselho, ${ct.conselho})`, registro: sql`coalesce(excluded.registro, ${ct.registro})`,
        uf: sql`coalesce(excluded.uf, ${ct.uf})`, cidade: sql`coalesce(excluded.cidade, ${ct.cidade})` },
    }).returning({ novo: sql<boolean>`(xmax = 0)` });
    const novos = r.filter((y) => y.novo).length;
    return { novos, atualizados: r.length - novos, repetidos: linhas.length - r.length, empresas: criar.length };
  });
  baseMudou(orgId);
  return total;
}
