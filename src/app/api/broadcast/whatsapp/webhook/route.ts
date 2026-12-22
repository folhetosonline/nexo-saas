import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { safeEqual } from '@/lib/crypto';
import { PALAVRAS_SAIR, PALAVRAS_VOLTAR } from '@/lib/broadcast/envio';
import { e164 } from '@/lib/broadcast/twilio';
import { CONECTOR_WA, assinaturaMetaValida, carregarWa, enviarTextoWa, explicarErroWa } from '@/lib/broadcast/whatsapp';
import { registrarResposta } from '@/lib/broadcast/rotas-estado';
import { chaveRetorno } from '@/lib/broadcast/retorno';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WA_SAIU = 'NEXO: pronto, você saiu e não vai receber mais mensagens nossas por aqui. Se mudar de ideia, responda VOLTAR.';
const WA_VOLTOU = 'NEXO: você voltou a receber nossas mensagens. Para sair a qualquer momento, responda PARE.';

async function conexao(org: string) {
  if (!UUID.test(org)) return null;
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, org), eq(schema.connections.connector, CONECTOR_WA))).limit(1);
  return c ?? null;
}

/** Verificação do webhook pela Meta (hub.challenge). */
export async function GET(req: Request) {
  const u = new URL(req.url), c = await conexao(u.searchParams.get('org') ?? '');
  const vt = c ? chaveRetorno(c.orgId, 'wa-verify') : '';
  if (u.searchParams.get('hub.mode') === 'subscribe' && vt && safeEqual(vt, u.searchParams.get('hub.verify_token') ?? '')) return new NextResponse(u.searchParams.get('hub.challenge') ?? '', { status: 200 });
  return new NextResponse('token inválido', { status: 403 });
}

type StatusTemplate = { event?: string; message_template_id?: number; message_template_name?: string; message_template_language?: string; reason?: string; new_category?: string; previous_category?: string };
type Valor = { metadata?: { phone_number_id?: string }; statuses?: { id: string; status: string; errors?: { code: number; title?: string; message?: string }[] }[]; messages?: { from: string; type: string; text?: { body: string }; button?: { text: string }; interactive?: { button_reply?: { title: string } } }[] };

/** Status de entrega (sent, delivered, read, failed) e respostas. PARE tira o opt-in de WhatsApp na hora; VOLTAR devolve. */
export async function POST(req: Request) {
  const u = new URL(req.url), org = u.searchParams.get('org') ?? '';
  const corpo = await req.text();
  // os dois números (teste e NEXO) usam este endereço: um status que chega depois da troca de chave ainda é aceito
  const cfgs = UUID.test(org) ? (await Promise.all((['teste', 'nexo'] as const).map((numero) => carregarWa(org, { mesmoDesligada: true, numero }).catch(() => null)))).filter((x) => x !== null) : [];
  const cfg = cfgs[0];
  if (!cfg) return new NextResponse('desconhecido', { status: 403 });
  const segredos = cfgs.flatMap((x) => x.appSecret ?? []);
  const okAssinatura = segredos.length ? segredos.some((k) => assinaturaMetaValida(k, corpo, req.headers.get('x-hub-signature-256'))) : !!cfg.cbKey && safeEqual(cfg.cbKey, u.searchParams.get('k') ?? '');
  if (!okAssinatura) return new NextResponse('assinatura inválida', { status: 403 });
  const p = JSON.parse(corpo || '{}') as { entry?: { changes?: { field?: string; value?: Valor & StatusTemplate }[] }[] };
  const mudancas = (p.entry ?? []).flatMap((e) => e.changes ?? []);
  // aprovação, recusa, pausa ou troca de categoria dos templates: fica guardado na conexão e aparece em Integrações e no Broadcast
  const tpls = mudancas.filter((c) => c.field === 'message_template_status_update' || c.field === 'template_category_update').map((c) => c.value ?? {});
  if (tpls.length) {
    const [row] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, org), eq(schema.connections.connector, CONECTOR_WA))).limit(1);
    if (row) {
      const atual = (row.config?.templateStatus ?? {}) as Record<string, unknown>;
      for (const t of tpls) if (t.message_template_name) atual[`${t.message_template_name}:${t.message_template_language ?? ''}`] = { nome: t.message_template_name, idioma: t.message_template_language, evento: t.event ?? (t.new_category ? `CATEGORIA ${t.previous_category} → ${t.new_category}` : 'ATUALIZADO'), motivo: t.reason && t.reason !== 'NONE' ? t.reason : null, em: new Date().toISOString() };
      await db.update(schema.connections).set({ config: { ...row.config, templateStatus: atual } }).where(eq(schema.connections.id, row.id));
    }
  }
  for (const v of mudancas.filter((c) => !c.field || c.field === 'messages').map((c) => c.value ?? {})) {
    const deQuem = cfgs.find((x) => x.phoneNumberId === v.metadata?.phone_number_id) ?? cfg;
    for (const st of v.statuses ?? []) {
      const err = st.errors?.[0];
      await db.update(schema.broadcastMessages).set({ status: st.status, updatedAt: new Date(), ...(err ? { errorCode: String(err.code), error: explicarErroWa(err.code, err.message ?? err.title ?? '').slice(0, 500) } : {}) })
        .where(and(eq(schema.broadcastMessages.orgId, org), eq(schema.broadcastMessages.providerSid, st.id)));
    }
    for (const m of v.messages ?? []) {
      const de = e164(`+${m.from}`), texto = (m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? '').slice(0, 1000);
      if (!de || !texto) continue;
      const sair = PALAVRAS_SAIR.test(texto), voltar = !sair && PALAVRAS_VOLTAR.test(texto);
      const n = await registrarResposta(org, 'whatsapp', de, texto, sair ? 'sair' : voltar ? 'voltar' : null, 'WhatsApp');
      if (sair || (voltar && n)) await enviarTextoWa(deQuem, de, sair ? WA_SAIU : WA_VOLTOU).catch(() => null);
    }
  }
  return NextResponse.json({ ok: true });
}
