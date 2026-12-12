import 'server-only';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { sha256, token } from '@/lib/crypto';
import type { Session } from '@/lib/session';
import { preencher, type Contato, type Passo } from './canais';
import { montarConteudo, valoresPara } from './envio';
import { TwilioErro, contentSid, e164, enviarMensagem, mascarar, type TwilioCfg } from './twilio';

export type Alvo = { to: string; contato: Contato; accountId: string | null; extras?: Record<string, string> };

/** Contatos que podem receber RCS/SMS de verdade: celular válido, opt-in de SMS/RCS registrado e conta sem opt-out. */
export async function elegiveis(org: string, ids?: string[]): Promise<Alvo[]> {
  if (ids && !ids.length) return [];
  const rows = await db.select({ c: schema.contacts, a: schema.accounts, muni: schema.municipalities.name, uf: schema.municipalities.uf })
    .from(schema.contacts).innerJoin(schema.accounts, eq(schema.contacts.accountId, schema.accounts.id))
    .leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .where(and(eq(schema.contacts.orgId, org), eq(schema.contacts.smsOptIn, true), eq(schema.accounts.optOut, false), ...(ids ? [inArray(schema.contacts.id, ids)] : [])));
  return rows.flatMap(({ c, a, muni, uf }) => {
    const to = e164(c.phone);
    if (!to) return [];
    return [{ to, accountId: a.id, contato: { id: c.id, nome: c.name, cargo: c.role, empresa: a.name, contaId: a.id, tipo: a.type, municipio: muni, uf, cultura: a.culture, areaHa: a.areaHa, etapa: null, email: c.email, telefone: to, whatsappOptIn: c.whatsappOptIn, optOut: false, smsOptIn: true } }];
  });
}

export const contatoTeste = (to: string): Alvo => ({ to, accountId: null, contato: { id: 'teste', nome: 'Teste NEXO', cargo: null, empresa: 'Fazenda Teste', contaId: '', tipo: 'produtor', municipio: 'Lucas do Rio Verde', uf: 'MT', cultura: 'Soja', areaHa: 1000, etapa: null, email: null, telefone: to, whatsappOptIn: false, optOut: false } });

export type Mensagem =
  | { tipo: 'card'; passo: Passo }
  | { tipo: 'texto'; texto: string; mediaUrl?: string };
type Opcoes = { s: Session; cfg: TwilioCfg; alvos: Alvo[]; teste: boolean; msg: Mensagem; vendedor: string; campanha?: { id: string; slug: string; nome: string; botao?: string } };

const SAIR = 'Responda SAIR para não receber.';

/** Dispara uma mensagem para cada alvo pela Twilio e registra tudo em broadcast_messages. {{link}} vira o link rastreável do contato. */
export async function disparar(o: Opcoes) {
  const app = (process.env.APP_URL ?? '').replace(/\/$/, '');
  if (!app) throw new Error('APP_URL não configurada no servidor.');
  const callback = `${app}/api/broadcast/rcs/status?org=${o.s.org}${o.cfg.id ? `&s=${o.cfg.id}` : ''}`;
  const linkDe = (ref: string) => (o.campanha ? `${app}/o/${o.campanha.slug}?r=${ref}` : '');

  let tpl: { sid: string; nomes: string[] } | null = null;
  if (o.msg.tipo === 'card') {
    const { nomes, conteudo } = montarConteudo(o.msg.passo, app, o.campanha ? { botaoLink: { titulo: o.campanha.botao ?? 'Ver a oferta', base: `${app}/o/${o.campanha.slug}?r=` } } : {});
    try { tpl = { sid: await contentSid(o.s.org, o.cfg, sha256(JSON.stringify(conteudo)), conteudo), nomes }; }
    catch (e) { throw new Error(`A Twilio recusou o template: ${e instanceof Error ? e.message : e}`); }
  }
  const passoLog = o.msg.tipo === 'card' ? o.msg.passo : { canal: 'rcs', formato: 'texto-link', texto: o.msg.texto, midia: o.msg.mediaUrl };

  const resultado: { para: string; status: string; erro?: string }[] = [];
  for (const a of o.alvos) {
    const ref = token(6);
    const [m] = await db.insert(schema.broadcastMessages).values({ orgId: o.s.org, contactId: a.contato.id === 'teste' ? null : a.contato.id, userId: o.s.uid, to: a.to, teste: o.teste, passo: passoLog, status: 'enviando', ref, campaignId: o.campanha?.id ?? null, senderId: o.cfg.id }).returning();
    try {
      const link = linkDe(ref);
      const r = tpl
        ? await enviarMensagem(o.cfg, { to: a.to, contentSid: tpl.sid, variaveis: valoresPara(tpl.nomes, a.contato, o.vendedor, { ...a.extras, link, ref }), statusCallback: callback })
        : await enviarMensagem(o.cfg, { to: a.to, body: textoFinal((o.msg as { texto: string }).texto, a.contato, o.vendedor, link, a.extras), mediaUrl: (o.msg as { mediaUrl?: string }).mediaUrl, statusCallback: callback });
      await db.update(schema.broadcastMessages).set({ providerSid: r.sid, status: r.status, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      if (a.accountId) await db.insert(schema.activities).values({ orgId: o.s.org, accountId: a.accountId, userId: o.s.uid, kind: 'sistema', body: `Broadcast enviado para ${a.contato.nome}${o.campanha ? ` · campanha “${o.campanha.nome}”` : ''} (remetente ${o.cfg.nome})` });
      resultado.push({ para: mascarar(a.to), status: r.status });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e), code = e instanceof TwilioErro ? e.code : null;
      await db.update(schema.broadcastMessages).set({ status: 'erro', error: msg.slice(0, 500), errorCode: code, updatedAt: new Date() }).where(eq(schema.broadcastMessages.id, m.id));
      resultado.push({ para: mascarar(a.to), status: 'erro', erro: msg.slice(0, 200) });
    }
  }
  return { enviados: resultado.filter((r) => r.status !== 'erro').length, resultado };
}

/** Texto simples: variáveis preenchidas, link no lugar de {{link}} (ou no fim, se houver campanha) e a frase de descadastro. */
export function textoFinal(t: string, c: Contato, vendedor: string, link: string, extras: Record<string, string> = {}) {
  let x = preencher(t.replace(/\{\{\s*(carta|bem|parcela)\s*\}\}/g, (m, k: string) => extras[k] ?? m), c, vendedor);
  if (link) x = x.includes('{{link}}') ? x.replaceAll('{{link}}', link) : `${x.trim()}\n${link}`;
  else x = x.replaceAll('{{link}}', '');
  return `${x.trim()}\n\n${SAIR}`;
}
