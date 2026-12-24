import 'server-only';
import { and, arrayOverlaps, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@/db';
import { sha256 } from '../crypto';
import { e164 } from '../broadcast/twilio';
import { baseMudou } from '../contatos/cache';
import { DIAS_ATIVO, IDADES, PONTOS, lerSegmento, type LinhaPessoa, type Segmento } from './regras';

const C = schema.contacts, P = schema.contactProfiles, A = schema.accounts;
export const CONTA_CONSUMIDORES = 'Consumidores (pessoas físicas)';

/** Consumidores ficam em `contacts`, como os decisores, sob uma única conta por organização: Broadcast, PARE e exportação valem para todos. */
export async function contaConsumidores(org: string): Promise<string> {
  const onde = and(eq(A.orgId, org), eq(A.type, 'consumidor'));
  const [a] = await db.select({ id: A.id }).from(A).where(onde).orderBy(asc(A.createdAt)).limit(1);
  if (a) return a.id;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'consumidores:' + org}))`);
    const [b] = await tx.select({ id: A.id }).from(A).where(onde).limit(1);
    return b?.id ?? (await tx.insert(A).values({ orgId: org, type: 'consumidor', name: CONTA_CONSUMIDORES, source: 'Criada pelo NEXO para reunir os consumidores' }).returning({ id: A.id }))[0].id;
  });
}

export type NovaPessoa = LinhaPessoa & { quando?: string; origem: string; /** Formulário público: não muda o nome de quem já existe nem reabre canal de quem pediu para sair. */ publico?: boolean };
/** Cria ou completa uma pessoa. O celular (ou, sem ele, o e-mail) identifica: o mesmo consumidor não entra duas vezes. */
export async function salvarPessoa(org: string, p: NovaPessoa): Promise<{ id: string; nova: boolean }> {
  const conta = await contaConsumidores(org), fone = e164(p.telefone), email = p.email?.trim().toLowerCase() || null;
  const r = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'pessoa:' + org + (fone ?? email ?? p.nome.toLowerCase())}))`);
    const achadas = fone || email ? await tx.select().from(C).where(and(eq(C.accountId, conta), or(fone ? eq(C.phone, fone) : undefined, email ? sql`lower(${C.email}) = ${email}` : undefined))).limit(10) : [];
    // celular vale mais que e-mail; e-mail igual com outro celular é outra pessoa (a família divide o e-mail)
    const ex = achadas.find((c) => fone && c.phone === fone) ?? achadas.find((c) => c.email?.toLowerCase() === email && (!fone || !c.phone));
    let podeWa = true, podeSms = true, podeEmail = true;
    if (ex && p.publico) {
      const [perfil] = await tx.select({ saiu: P.saiuEm }).from(P).where(eq(P.contactId, ex.id));
      const [u] = await tx.select({ body: schema.activities.body }).from(schema.activities).where(and(eq(schema.activities.accountId, conta), sql`starts_with(${schema.activities.body}, ${ex.name + ' pediu para '}) and ${schema.activities.body} like '%WhatsApp%'`)).orderBy(desc(schema.activities.at)).limit(1);
      const saiu = !!perfil?.saiu;
      podeWa = !saiu && !u?.body.includes('pediu para sair'); podeSms = !saiu && !/^(opt-out|pediu para sair|retirado)/.test(ex.smsOptInSource ?? ''); podeEmail = !saiu;
    }
    const agora = new Date(), wa = !!p.whatsapp && !!fone && podeWa, sms = !!p.rcs && !!fone && podeSms, em = !!p.emailOk && !!email && podeEmail;
    const consent = { ...(wa ? { whatsappOptIn: true } : {}), ...(sms ? { smsOptIn: true, smsOptInAt: agora, smsOptInSource: p.origem } : {}) };
    let id = ex?.id;
    if (ex) await tx.update(C).set({ name: p.publico ? ex.name : p.nome, phone: ex.phone ?? fone, email: ex.email ?? email, cidade: p.cidade ?? ex.cidade, uf: p.uf ?? ex.uf, ...consent }).where(eq(C.id, ex.id));
    else [{ id }] = await tx.insert(C).values({ orgId: org, accountId: conta, name: p.nome, phone: fone, email, cidade: p.cidade ?? null, uf: p.uf ?? null, externalId: fone || email ? 'c:' + sha256(fone ?? email!).slice(0, 32) : null, source: p.origem, ...consent })
      .onConflictDoUpdate({ target: [C.orgId, C.externalId], set: { cidade: p.cidade ?? sql`${C.cidade}` } }).returning({ id: C.id });
    const algum = wa || sms || em, perfil = { ...(p.ano ? { anoNascimento: p.ano } : {}), ...(p.classe ? { classe: p.classe } : {}), ...(p.quer ? { quer: p.quer } : {}), ...(p.quando ? { quando: p.quando } : {}), ...(em ? { emailOptIn: true } : {}), ...(algum ? { consentAt: agora, consentSource: p.origem, saiuEm: null } : {}), updatedAt: agora };
    const gosta = p.gosta ?? [];
    await tx.insert(P).values({ contactId: id!, orgId: org, gosta, ...perfil })
      .onConflictDoUpdate({ target: P.contactId, set: { ...perfil, ...(gosta.length ? { gosta: sql`(select coalesce(array_agg(distinct x), '{}') from unnest(${P.gosta} || excluded.gosta) x)` } : {}) } });
    return { id: id!, nova: !ex };
  });
  baseMudou(org);
  return r;
}

/** Soma o engajamento de uma ação. Depois de 90 dias parada, a pessoa recomeça do zero. */
export async function engajar(org: string, contato: string, tipo: string) {
  const n = PONTOS[tipo]; if (!n) return;
  await db.insert(P).values({ contactId: contato, orgId: org, engajamento: n, ultimoEngajamento: new Date() })
    .onConflictDoUpdate({ target: P.contactId, set: { engajamento: sql`least(100, ${n} + case when ${P.ultimoEngajamento} > now() - make_interval(days => ${DIAS_ATIVO}) then ${P.engajamento} else 0 end)`, ultimoEngajamento: new Date() } });
}

const contem = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;
const ANO = sql<number>`extract(year from now())::int`;
const NIVEL = sql<string>`case when ${P.ultimoEngajamento} is null or coalesce(${P.engajamento}, 0) <= 0 then 'sem' when ${P.ultimoEngajamento} < now() - make_interval(days => ${DIAS_ATIVO}) then 'baixo' when ${P.engajamento} >= 60 then 'alto' when ${P.engajamento} >= 20 then 'medio' else 'baixo' end`;
const FAIXA = sql<string | null>`case ${sql.join(IDADES.map(([k, , de, ate]) => sql`when ${ANO} - ${P.anoNascimento} between ${de} and ${ate} then ${k}`), sql` `)} end`;
type Faceta = 'idade' | 'classe' | 'cidade' | 'eng';
function onde(org: string, s: Segmento, menos?: Faceta) {
  const canal: Record<string, SQL> = { whatsapp: and(eq(C.whatsappOptIn, true), sql`${C.phone} is not null`)!, rcs: and(eq(C.smsOptIn, true), sql`${C.phone} is not null`)!, email: and(eq(P.emailOptIn, true), sql`${C.email} is not null`)! };
  const d = s.q.replace(/\D/g, '');
  return and(eq(C.orgId, org), eq(A.type, 'consumidor'),
    s.q ? or(ilike(C.name, contem(s.q)), ilike(C.email, contem(s.q)), ilike(P.quer, contem(s.q)), d.length >= 4 ? ilike(C.phone, `%${d}%`) : undefined) : undefined,
    s.idade.length && menos !== 'idade' ? inArray(FAIXA, s.idade) : undefined, s.classe.length && menos !== 'classe' ? inArray(P.classe, s.classe) : undefined,
    s.cidade.length && menos !== 'cidade' ? inArray(C.cidade, s.cidade) : undefined, s.eng.length && menos !== 'eng' ? inArray(NIVEL, s.eng) : undefined,
    s.quando.length ? inArray(P.quando, s.quando) : undefined, s.gosta.length ? arrayOverlaps(P.gosta, s.gosta) : undefined,
    s.canal.length ? and(isNull(P.saiuEm), or(...s.canal.map((k) => canal[k]))) : undefined);
}
const cols = { id: C.id, nome: C.name, telefone: C.phone, email: C.email, cidade: C.cidade, uf: C.uf, fonte: C.source, whatsapp: C.whatsappOptIn, rcs: C.smsOptIn, emailOk: P.emailOptIn, ano: P.anoNascimento, classe: P.classe, gosta: P.gosta, quer: P.quer, quando: P.quando, engajamento: P.engajamento, ultimo: P.ultimoEngajamento, saiuEm: P.saiuEm };
const base = () => db.select(cols).from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(P, eq(P.contactId, C.id)).$dynamic();
export const POR_PAGINA = 50;
export const pessoasDo = (org: string, s: Segmento, pagina = 1, limite = POR_PAGINA) => base().where(onde(org, s)).orderBy(sql`${P.engajamento} desc nulls last`, asc(sql`lower(${C.name})`), asc(C.id)).limit(limite).offset((pagina - 1) * limite);
export type Pessoa = Awaited<ReturnType<typeof pessoasDo>>[number];

export async function numerosDo(org: string, s: Segmento) {
  const n = sql<number>`count(*)::int`, conta = (cond: SQL) => sql<number>`count(*) filter (where ${P.saiuEm} is null and ${cond})::int`;
  const [r] = await db.select({ n, whatsapp: conta(sql`${C.whatsappOptIn} and ${C.phone} is not null`), rcs: conta(sql`${C.smsOptIn} and ${C.phone} is not null`), email: conta(sql`${P.emailOptIn} and ${C.email} is not null`) })
    .from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(P, eq(P.contactId, C.id)).where(onde(org, s));
  return r;
}
export async function facetasDo(org: string, s: Segmento) {
  const por = async (col: SQL | typeof P.classe | typeof C.cidade, k: Faceta) => new Map((await db.select({ v: sql<string | null>`${col}`, n: sql<number>`count(*)::int` }).from(C).innerJoin(A, eq(A.id, C.accountId)).leftJoin(P, eq(P.contactId, C.id)).where(onde(org, s, k)).groupBy(sql`1`).orderBy(sql`2 desc`).limit(60)).map((x) => [x.v, x.n]));
  const [idade, classe, cidade, eng] = await Promise.all([por(FAIXA, 'idade'), por(P.classe, 'classe'), por(C.cidade, 'cidade'), por(NIVEL, 'eng')]);
  const gosta = await db.select({ v: sql<string>`unnest(${P.gosta})`, n: sql<number>`count(*)::int` }).from(P).innerJoin(C, eq(C.id, P.contactId)).innerJoin(A, eq(A.id, C.accountId)).where(and(eq(P.orgId, org), eq(A.type, 'consumidor'))).groupBy(sql`1`).orderBy(sql`2 desc, 1`).limit(12);
  return { idade, classe, cidade, eng, gosta };
}
export const segmentosDe = (org: string) => db.select().from(schema.audienceSegments).where(eq(schema.audienceSegments.orgId, org)).orderBy(asc(schema.audienceSegments.nome));
/** Ids do segmento salvo, para o Broadcast. null = segmento não existe mais. */
export async function idsDoSegmento(org: string, id: string, limite: number) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [g] = await db.select().from(schema.audienceSegments).where(and(eq(schema.audienceSegments.orgId, org), eq(schema.audienceSegments.id, id)));
  return g ? { nome: g.nome, ids: (await pessoasDo(org, lerSegmento(g.filtro), 1, limite)).map((p) => p.id) } : null;
}
