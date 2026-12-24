'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { baseMudou } from '@/lib/contatos/cache';
import { salvarPessoa } from '@/lib/consumo/pessoas';
import { CLASSES, QUANDO, anoValido, itens, lerSegmento, segmentoParaQuery } from '@/lib/consumo/regras';
import { e164 } from '@/lib/broadcast/twilio';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const EDITA = ['admin', 'sdr'] as ('admin' | 'sdr')[];

export async function novaPessoa(f: FormData) {
  const s = await requireSession(EDITA), nome = str(f, 'nome').slice(0, 200), telefone = str(f, 'telefone'), email = str(f, 'email');
  if (!nome) redirect('/audiencias?aviso=nome');
  if (telefone && !e164(telefone)) redirect('/audiencias?aviso=celular');
  const origem = str(f, 'origem').slice(0, 160), autoriza = (k: string) => f.get(k) === 'on' && !!origem;
  const { id } = await salvarPessoa(s.org, { nome, telefone, email, cidade: str(f, 'cidade').slice(0, 120) || undefined, ano: anoValido(str(f, 'ano')) ?? undefined, whatsapp: autoriza('whatsapp'), rcs: autoriza('rcs'), emailOk: autoriza('emailOk'), origem: origem || `Cadastro manual por ${s.name}` });
  redirect(`/audiencias/${id}`);
}

/** Perfil "Gosta, Quer, Para quando". Vale para consumidor e para decisor (B2B). */
export async function salvarPerfil(f: FormData) {
  const s = await requireSession(EDITA), id = str(f, 'contato'), P = schema.contactProfiles;
  const [c] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.id, id), eq(schema.contacts.orgId, s.org)));
  if (!c) return;
  const v = {
    gosta: itens(str(f, 'gosta')), quer: str(f, 'quer').slice(0, 300) || null, quando: QUANDO.find(([k]) => k === str(f, 'quando'))?.[0] ?? null, updatedAt: new Date(),
    ...(f.has('ano') ? { anoNascimento: anoValido(str(f, 'ano')), classe: CLASSES.find((x) => x === str(f, 'classe')) ?? null } : {}),
  };
  await db.insert(P).values({ contactId: id, orgId: s.org, ...v }).onConflictDoUpdate({ target: P.contactId, set: v });
  if (f.has('cidade')) await db.update(schema.contacts).set({ cidade: str(f, 'cidade').slice(0, 120) || null, uf: str(f, 'uf').toUpperCase().match(/^[A-Z]{2}$/)?.[0] ?? null }).where(eq(schema.contacts.id, id));
  revalidatePath(`/audiencias/${id}`); revalidatePath(`/contatos/${c.accountId}`);
}

/** Autorizações por canal. Ligar exige dizer como a pessoa autorizou; "não quer receber nada" desliga tudo. */
export async function salvarAutorizacoes(f: FormData) {
  const s = await requireSession(EDITA), id = str(f, 'contato'), P = schema.contactProfiles;
  const [c] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.id, id), eq(schema.contacts.orgId, s.org)));
  if (!c) return;
  const [p] = await db.select().from(P).where(eq(P.contactId, id)), agora = new Date(), sair = str(f, 'acao') === 'sair', origem = str(f, 'origem').slice(0, 160);
  const quer = (k: string, tinha: boolean) => !sair && f.get(k) === 'on' && (tinha || !!origem);
  const wa = quer('whatsapp', c.whatsappOptIn) && !!c.phone, sms = quer('rcs', c.smsOptIn) && !!c.phone, em = quer('emailOk', !!p?.emailOptIn) && !!c.email;
  await db.update(schema.contacts).set({ whatsappOptIn: wa, smsOptIn: sms, ...(sms && !c.smsOptIn ? { smsOptInAt: agora, smsOptInSource: origem } : !sms && c.smsOptIn ? { smsOptInSource: `retirado por ${s.name} em ${agora.toISOString()}` } : {}) }).where(eq(schema.contacts.id, id));
  const v = { emailOptIn: em, updatedAt: agora, ...(sair ? { saiuEm: agora } : wa || sms || em ? { saiuEm: null } : {}), ...(origem && !sair ? { consentAt: agora, consentSource: origem } : {}) };
  await db.insert(P).values({ contactId: id, orgId: s.org, ...v }).onConflictDoUpdate({ target: P.contactId, set: v });
  await db.insert(schema.activities).values({ orgId: s.org, accountId: c.accountId, userId: s.uid, kind: 'sistema', body: sair ? `${c.name}: todos os canais retirados a pedido` : `${c.name}: autorizações WhatsApp ${wa ? 'sim' : 'não'}, RCS/SMS ${sms ? 'sim' : 'não'}, e-mail ${em ? 'sim' : 'não'}${origem ? ` (${origem})` : ''}` });
  revalidatePath(`/audiencias/${id}`); revalidatePath('/broadcast');
}

/** Pedido de exclusão (LGPD): apaga só consumidor, uma pessoa por vez. */
export async function excluirPessoa(f: FormData) {
  const s = await requireSession(EDITA), id = str(f, 'contato');
  const [c] = await db.select({ id: schema.contacts.id }).from(schema.contacts).innerJoin(schema.accounts, eq(schema.accounts.id, schema.contacts.accountId)).where(and(eq(schema.contacts.id, id), eq(schema.contacts.orgId, s.org), eq(schema.accounts.type, 'consumidor')));
  if (c && f.get('confirmo') === 'on') { await db.delete(schema.contacts).where(eq(schema.contacts.id, id)); baseMudou(s.org); redirect('/audiencias?aviso=excluida'); }
}

export async function salvarSegmento(f: FormData) {
  const s = await requireSession(EDITA), nome = str(f, 'nome').slice(0, 80), filtro = segmentoParaQuery(lerSegmento(str(f, 'filtro')));
  if (!nome) return;
  const G = schema.audienceSegments;
  await db.insert(G).values({ orgId: s.org, nome, filtro }).onConflictDoUpdate({ target: [G.orgId, G.nome], set: { filtro } });
  revalidatePath('/audiencias');
}
export async function removerSegmento(f: FormData) {
  const s = await requireSession(EDITA), G = schema.audienceSegments;
  await db.delete(G).where(and(eq(G.id, str(f, 'id')), eq(G.orgId, s.org)));
  revalidatePath('/audiencias');
}
