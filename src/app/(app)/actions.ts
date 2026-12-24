'use server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { ehTipo, type TipoConta } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { CONSELHO_DA_PROFISSAO, PROFISSOES, TIPOS_ESTABELECIMENTO, especialidadesDe, registroDe } from '@/lib/contatos/saude';
import { baseMudou } from '@/lib/contatos/cache';
import { createAccount, moveStage } from '@/lib/services';
import { encrypt, sha256, token } from '@/lib/crypto';
import { runListening, refreshMunicipality } from '@/lib/jobs';
import { emit, EVENTS, deliverPending } from '@/lib/webhooks/outbound';
import { CONSORCIO_PADRAO, simularConsorcio, type ConsorcioInput } from '@/lib/engines/consorcio';
import { DIMENSIONS } from '@/lib/engines/score';
import { lerSinal } from '@/lib/engines/listening';
import { mudarOfertas, ofertasDe } from '@/lib/ofertas';

/** Mensagem única (segredo recém-criado) em cookie httpOnly de 60 s, nunca na URL. */
async function flash(msg: string) {
  (await cookies()).set('nexo_flash', msg, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 60, path: '/' });
}

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const numOrU = (f: FormData, k: string) => { const v = Number(str(f, k)); return str(f, k) && Number.isFinite(v) ? v : undefined; };

const tipoDe = (f: FormData): TipoConta => { const t = str(f, 'type'); return ehTipo(t) ? t : 'produtor'; };

export async function addAccount(f: FormData) {
  const s = await requireSession();
  const profissao = PROFISSOES.find((p) => p === str(f, 'profissao'));
  const saude = profissao ? { profissao, conselho: CONSELHO_DA_PROFISSAO[profissao], especialidades: especialidadesDe(str(f, 'especialidade')), registro: registroDe(str(f, 'registro'), str(f, 'ufRegistro')) ?? undefined } : {};
  const acc = await createAccount(s.org, {
    type: tipoDe(f), setor: str(f, 'setor') || undefined, uf: str(f, 'uf').toUpperCase().slice(0, 2) || undefined, name: str(f, 'name'), cnpj: str(f, 'cnpj') || undefined,
    areaHa: numOrU(f, 'areaHa'), culture: str(f, 'culture') || undefined, carStatus: str(f, 'carStatus') || undefined,
    ruralPortfolioMi: numOrU(f, 'ruralPortfolioMi'), ibge: numOrU(f, 'ibge'), tipoEstabelecimento: TIPOS_ESTABELECIMENTO.find((t) => t === str(f, 'tipoEstabelecimento')), source: str(f, 'source') || 'Cadastro manual',
    contact: str(f, 'contactName') ? { ...saude, name: str(f, 'contactName'), role: str(f, 'contactRole') || undefined, email: str(f, 'email') || undefined, phone: str(f, 'phone') || undefined, whatsappOptIn: f.get('optin') === 'on', smsOptIn: f.get('smsOptin') === 'on' && !!str(f, 'phone') } : undefined,
  }, s.uid);
  redirect(`/contatos/${acc.id}`);
}

/** Em formulário com botões que levam valor, o campo escondido não pode se chamar "id": o React perde o name/value do botão clicado. */
export async function setStage(f: FormData) {
  const s = await requireSession();
  await moveStage(s.org, str(f, 'opp'), str(f, 'stage') as (typeof schema.stageEnum.enumValues)[number], s.uid);
  revalidatePath('/pipeline'); revalidatePath(`/contatos/${str(f, 'account')}`);
}

export async function updateOpp(f: FormData) {
  const s = await requireSession();
  const next = str(f, 'nextStepAt');
  await db.update(schema.opportunities).set({ value: numOrU(f, 'value') ?? 0, nextStep: str(f, 'nextStep'), nextStepAt: next ? new Date(next + 'T12:00:00-03:00') : null, updatedAt: new Date() })
    .where(and(eq(schema.opportunities.id, str(f, 'id')), eq(schema.opportunities.orgId, s.org)));
  revalidatePath(`/contatos/${str(f, 'account')}`);
}

export async function toggleCadence(f: FormData) {
  const s = await requireSession();
  const [o] = await db.select().from(schema.opportunities).where(and(eq(schema.opportunities.id, str(f, 'id')), eq(schema.opportunities.orgId, s.org)));
  const i = Number(str(f, 'step'));
  const done = o.cadenceDone.includes(i) ? o.cadenceDone.filter((x) => x !== i) : [...o.cadenceDone, i];
  await db.update(schema.opportunities).set({ cadenceDone: done }).where(eq(schema.opportunities.id, o.id));
  if (!o.cadenceDone.includes(i)) await db.insert(schema.activities).values({ orgId: s.org, accountId: o.accountId, opportunityId: o.id, userId: s.uid, kind: str(f, 'kind') || 'nota', body: `Cadência: ${str(f, 'label')}` });
  revalidatePath(`/contatos/${o.accountId}`);
}

export async function addNote(f: FormData) {
  const s = await requireSession();
  await db.insert(schema.activities).values({ orgId: s.org, accountId: str(f, 'account'), userId: s.uid, kind: str(f, 'kind') || 'nota', body: str(f, 'body') });
  revalidatePath(`/contatos/${str(f, 'account')}`);
}

/** Classificação da conta na base única: categoria (define o módulo), setor, UF e opt-out. */
export async function classifyAccount(f: FormData) {
  const s = await requireSession(['admin', 'sdr', 'analista']);
  if (tipoDe(f) === 'consumidor') return;
  await db.update(schema.accounts).set({ type: tipoDe(f), setor: str(f, 'setor') || null, uf: str(f, 'uf').toUpperCase().slice(0, 2) || null, optOut: f.get('optOut') === 'on', updatedAt: new Date() })
    .where(and(eq(schema.accounts.id, str(f, 'id')), eq(schema.accounts.orgId, s.org)));
  baseMudou(s.org);
  revalidatePath(`/contatos/${str(f, 'id')}`);
}

export async function updateOwn(f: FormData) {
  const s = await requireSession();
  await db.update(schema.accounts).set({ own: { ndvi: numOrU(f, 'ndvi'), div: numOrU(f, 'div'), jur: numOrU(f, 'jur') }, carStatus: str(f, 'carStatus'), areaHa: numOrU(f, 'areaHa'), culture: str(f, 'culture') || null, updatedAt: new Date() })
    .where(and(eq(schema.accounts.id, str(f, 'id')), eq(schema.accounts.orgId, s.org)));
  revalidatePath(`/contatos/${str(f, 'id')}`);
}

export async function saveSimulation(f: FormData) {
  const s = await requireSession();
  const input: ConsorcioInput = { ...CONSORCIO_PADRAO };
  for (const k of Object.keys(CONSORCIO_PADRAO) as (keyof ConsorcioInput)[]) { const v = numOrU(f, k); if (v != null) input[k] = v; }
  const accountId = str(f, 'accountId') || null;
  const result = simularConsorcio({ ...input, areaHa: numOrU(f, 'areaHa') });
  const [sim] = await db.insert(schema.simulations).values({ orgId: s.org, accountId, input, result }).returning();
  if (accountId) {
    const value = input.carta * input.ondas;
    const [o] = await db.select().from(schema.opportunities).where(and(eq(schema.opportunities.accountId, accountId), eq(schema.opportunities.orgId, s.org)));
    if (o) {
      await db.update(schema.opportunities).set({ value, updatedAt: new Date() }).where(eq(schema.opportunities.id, o.id));
      if (o.stage === 'pesquisa' || o.stage === 'qualificada') await moveStage(s.org, o.id, 'proposta', s.uid);
    }
  }
  await emit(s.org, 'simulation.created', { id: sim.id, accountId, result });
  redirect(accountId ? `/contatos/${accountId}` : '/consorcio?salvo=1');
}

export async function saveWeights(f: FormData) {
  const s = await requireSession();
  const w = Object.fromEntries(DIMENSIONS.map((d) => [d.id, Math.max(0, Math.min(100, numOrU(f, d.id) ?? 0))]));
  await db.insert(schema.scoreWeights).values({ orgId: s.org, weights: w }).onConflictDoUpdate({ target: schema.scoreWeights.orgId, set: { weights: w, updatedAt: new Date() } });
  revalidatePath('/agro-sense');
}

export async function refreshMuni(f: FormData) {
  await requireSession(['admin', 'analista']);
  const [m] = await db.select().from(schema.municipalities).where(eq(schema.municipalities.ibge, Number(str(f, 'ibge'))));
  if (m) await refreshMunicipality(m);
  revalidatePath('/agro-sense');
}

/* ---------- Listening ---------- */
export async function addTopic(f: FormData) {
  const s = await requireSession();
  const term = str(f, 'term');
  if (term) await db.insert(schema.topics).values({ orgId: s.org, term, modulo: await moduloAtual() }).onConflictDoNothing();
  revalidatePath('/listening');
}
export async function removeTopic(f: FormData) {
  const s = await requireSession();
  await db.delete(schema.topics).where(and(eq(schema.topics.id, str(f, 'id')), eq(schema.topics.orgId, s.org)));
  revalidatePath('/listening');
}
export async function addOferta(f: FormData) {
  const s = await requireSession(), modulo = await moduloAtual();
  const nome = str(f, 'nome').slice(0, 120), termos = [...new Set(str(f, 'termos').split(/[,;\n]/).map((t) => t.trim().slice(0, 80)).filter((t) => t.length >= 3))].slice(0, 30);
  if (nome && termos.length) await mudarOfertas(s.org, (o) => [...o, { id: token(8), modulo, nome, termos, pergunta: str(f, 'pergunta').slice(0, 240) || undefined }]);
  revalidatePath('/listening');
}
export async function removeOferta(f: FormData) {
  const s = await requireSession(), id = str(f, 'id');
  await mudarOfertas(s.org, (o) => o.filter((x) => x.id !== id));
  revalidatePath('/listening');
}
export async function reviewSignal(f: FormData) {
  const s = await requireSession();
  await db.update(schema.signals).set({ sentiment: str(f, 'sentiment') as 'positivo', reviewed: true }).where(and(eq(schema.signals.id, str(f, 'sinal')), eq(schema.signals.orgId, s.org)));
  revalidatePath('/listening');
}
export async function convertSignal(f: FormData) {
  const s = await requireSession();
  const [sig] = await db.select().from(schema.signals).where(and(eq(schema.signals.id, str(f, 'id')), eq(schema.signals.orgId, s.org)));
  const leitura = lerSinal(sig, (await ofertasDe(s.org)).filter((o) => o.modulo === sig.modulo));
  const acc = await createAccount(s.org, {
    type: tipoDe(f), name: str(f, 'name') || `A identificar · ${sig.author ?? sig.connector}`,
    cnpj: str(f, 'cnpj') || undefined, ibge: sig.ibge ?? undefined, source: `Sinal social · ${sig.connector}`, note: `Sinal revisado: ${sig.url ?? ''}\n${sig.body.slice(0, 500)}\n\nRascunho de abordagem (revise antes de usar): ${leitura.gancho}`,
  }, s.uid);
  await db.update(schema.signals).set({ accountId: acc.id, reviewed: true }).where(eq(schema.signals.id, sig.id));
  await emit(s.org, 'signal.converted', { signalId: sig.id, accountId: acc.id });
  redirect(acc.type === 'consumidor' ? `/audiencias?q=${encodeURIComponent(str(f, 'name') || `A identificar · ${sig.author ?? sig.connector}`)}` : `/contatos/${acc.id}`);
}
export async function runConnectorNow(f: FormData) {
  const s = await requireSession(['admin', 'analista']);
  await runListening(s.org, str(f, 'connector'));
  revalidatePath('/listening'); revalidatePath('/integracoes');
}

/* ---------- Integrações ---------- */
export async function saveConnection(f: FormData) {
  const s = await requireSession(['admin']);
  const connector = str(f, 'connector');
  const config: Record<string, unknown> = {};
  const SIDS = new Set(['cfg.accountSid', 'cfg.messagingServiceSid', 'cfg.apiKeySid']);
  for (const [k, v] of f.entries()) if (k.startsWith('cfg.') && String(v).trim()) config[k.slice(4)] = k === 'cfg.feeds' ? String(v).split(/\s+/).filter(Boolean) : SIDS.has(k) ? String(v).replace(/[^A-Za-z0-9]/g, '') : String(v).trim();
  const secret = connector === 'twilio-rcs' ? str(f, 'secret').replace(/[\s\u200B-\u200D\uFEFF\u00A0]/g, '') : str(f, 'secret');
  const [atual] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, connector))).limit(1);
  if (atual?.config?.templates) config.templates = atual.config.templates; // ContentSids já criados na Twilio
  if (connector === 'twilio-rcs') config.cbKey = typeof atual?.config?.cbKey === 'string' ? atual.config.cbKey : token(24); // chave das URLs de retorno (modo API Key)
  await db.insert(schema.connections).values({ orgId: s.org, connector, config, secret: secret ? encrypt(secret) : null, enabled: f.get('enabled') !== 'off', monthlyQuota: numOrU(f, 'quota') ?? 400 })
    .onConflictDoUpdate({ target: [schema.connections.orgId, schema.connections.connector], set: { config, ...(secret ? { secret: encrypt(secret) } : {}), enabled: f.get('enabled') !== 'off', monthlyQuota: numOrU(f, 'quota') ?? 400 } });
  if (connector === 'twilio-rcs') await flash('✓ Dados da Twilio salvos. Clique em “Salvar e testar conexão” para conferir com a Twilio.');
  revalidatePath('/integracoes');
}
export async function createInbound(f: FormData) {
  const s = await requireSession(['admin']);
  await db.insert(schema.inboundSecrets).values({ orgId: s.org, source: str(f, 'source'), token: token(18), secret: token(32) })
    .onConflictDoUpdate({ target: [schema.inboundSecrets.orgId, schema.inboundSecrets.source], set: { token: token(18), secret: token(32) } });
  revalidatePath('/integracoes');
}
export async function addEndpoint(f: FormData) {
  const s = await requireSession(['admin']);
  const url = str(f, 'url');
  if (!/^https:\/\//.test(url)) throw new Error('Use uma URL https');
  const events = f.getAll('events').map(String).filter((e) => e === '*' || (EVENTS as readonly string[]).includes(e));
  await db.insert(schema.webhookEndpoints).values({ orgId: s.org, url, events: events.length ? events : ['*'], secret: 'whsec_' + token(24) });
  revalidatePath('/integracoes');
}
export async function removeEndpoint(f: FormData) {
  const s = await requireSession(['admin']);
  await db.delete(schema.webhookEndpoints).where(and(eq(schema.webhookEndpoints.id, str(f, 'id')), eq(schema.webhookEndpoints.orgId, s.org)));
  revalidatePath('/integracoes');
}
export async function testEndpoint(f: FormData) {
  const s = await requireSession(['admin']);
  const [e] = await db.select().from(schema.webhookEndpoints).where(and(eq(schema.webhookEndpoints.id, str(f, 'id')), eq(schema.webhookEndpoints.orgId, s.org)));
  if (e) { await db.insert(schema.webhookDeliveries).values({ endpointId: e.id, event: 'ping', payload: { event: 'ping', createdAt: new Date().toISOString() } }); await deliverPending(10); }
  revalidatePath('/integracoes');
}
export async function createApiKey(f: FormData) {
  const s = await requireSession(['admin']);
  const raw = 'nexo_' + token(24);
  await db.insert(schema.apiKeys).values({ orgId: s.org, name: str(f, 'name') || 'Chave', prefix: raw.slice(0, 10), hash: sha256(raw) });
  await flash(`Nova chave (copie agora, ela não aparece de novo): ${raw}`);
  redirect('/integracoes#api');
}

/* ---------- Usuários ---------- */
export async function inviteUser(f: FormData) {
  const s = await requireSession(['admin']);
  const pwd = token(9);
  await db.insert(schema.users).values({ orgId: s.org, name: str(f, 'name'), email: str(f, 'email').toLowerCase(), role: (str(f, 'role') || 'sdr') as 'sdr', passwordHash: await bcrypt.hash(pwd, 12) });
  await flash(`Senha temporária de ${str(f, 'email')}: ${pwd} (entregue por canal seguro e peça a troca)`);
  redirect('/configuracoes');
}

/* ---------- Broadcast real (Twilio RCS) ---------- */
/** Salva o que está no formulário da Twilio e já testa a conexão. O resultado fica no próprio quadro (e em lastError). */
export async function testTwilio(f: FormData) {
  try { await saveConnection(f); }
  catch (e) { await flash(`✕ Não deu para salvar: ${e instanceof Error ? e.message : e}`); revalidatePath('/integracoes'); return; }
  const s = await requireSession(['admin']);
  const { carregarTwilio, diagnosticoTwilio, testarConexao } = await import('@/lib/broadcast/twilio');
  let msg: string, ok = false;
  try {
    const probs = await diagnosticoTwilio(s.org);
    const cfg = probs.length ? null : await carregarTwilio(s.org);
    if (!cfg) msg = `Ainda não dá para conectar. ${(probs.length ? probs : ['Confira Account SID (AC...), Auth Token e Messaging Service SID (MG...).']).join(' ')}`;
    else { msg = `Conexão OK: a Twilio respondeu com o Messaging Service “${await testarConexao(cfg)}”. Números de teste: ${cfg.testNumbers.length ? cfg.testNumbers.join(', ') : 'nenhum válido (use +55 DDD número)'}.`; ok = true; }
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    msg = /20003|authenticat|401/i.test(m) ? 'A Twilio não aceitou o Account SID com esse Auth Token. Confira se os dois são da mesma conta (quadro “Account Info” no Console).' : /20404|404/.test(m) ? 'A Twilio não achou esse Messaging Service nesta conta. Confira o SID em Messaging › Services (começa com MG).' : `A Twilio recusou: ${m}`;
  }
  await db.update(schema.connections).set({ lastError: ok ? null : msg }).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, 'twilio-rcs')));
  await flash(`${ok ? '✓' : '✕'} ${msg}`);
  revalidatePath('/integracoes');
}

/** Registra (ou retira) o consentimento de SMS/RCS de um decisor, com data e origem (LGPD). */
export async function setSmsOptIn(f: FormData) {
  const s = await requireSession(['admin', 'sdr']);
  const id = str(f, 'contact'), on = str(f, 'on') === '1';
  const [c] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.id, id), eq(schema.contacts.orgId, s.org))).limit(1);
  if (!c) return;
  if (on && !c.phone) { await flash('Cadastre o celular do decisor antes de registrar o opt-in.'); return; }
  await db.update(schema.contacts).set(on
    ? { smsOptIn: true, smsOptInAt: new Date(), smsOptInSource: str(f, 'origem') || `registrado por ${s.name}` }
    : { smsOptIn: false, smsOptInSource: `retirado por ${s.name} em ${new Date().toISOString()}` }).where(eq(schema.contacts.id, c.id));
  await db.insert(schema.activities).values({ orgId: s.org, accountId: c.accountId, userId: s.uid, kind: 'sistema', body: on ? `Opt-in de SMS/RCS registrado para ${c.name} (${str(f, 'origem') || 'sem origem informada'})` : `Opt-in de SMS/RCS retirado de ${c.name}` });
  revalidatePath(`/contatos/${c.accountId}`); revalidatePath('/broadcast');
}

export async function setPhone(f: FormData) {
  const s = await requireSession(['admin', 'sdr']);
  const id = str(f, 'contact'), phone = str(f, 'phone');
  const [c] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.id, id), eq(schema.contacts.orgId, s.org))).limit(1);
  if (!c) return;
  // trocar o número derruba o opt-in: o consentimento era do número antigo
  await db.update(schema.contacts).set({ phone: phone || null, ...(phone !== (c.phone ?? '') ? { smsOptIn: false } : {}) }).where(eq(schema.contacts.id, c.id));
  revalidatePath(`/contatos/${c.accountId}`);
}

/* ---------- Rotas de envio: chave liga/desliga, Vonage RCS e WhatsApp Cloud API ---------- */
const ROTAS_IDS = ['twilio-rcs', 'vonage-rcs', 'whatsapp-cloud'] as const;
type RotaConn = (typeof ROTAS_IDS)[number];

/** Liga ou desliga uma rota. Só sai broadcast por rota ligada. */
export async function alternarRotaAction(f: FormData) {
  const s = await requireSession(['admin']);
  const id = str(f, 'rota') as RotaConn;
  if (!ROTAS_IDS.includes(id)) return;
  const { alternarRota } = await import('@/lib/broadcast/rotas-estado');
  const ligar = str(f, 'ligar') === '1';
  await alternarRota(s.org, id, ligar);
  await flash(`${ligar ? '✓ Ligada' : '○ Desligada'}: ${id === 'twilio-rcs' ? 'Twilio' : id === 'vonage-rcs' ? 'Vonage' : 'WhatsApp'}. ${ligar ? 'Os broadcasts podem sair por ela.' : 'Nenhum broadcast sai por ela até você ligar de novo.'}`);
  revalidatePath('/integracoes'); revalidatePath('/broadcast');
}

/** Troca o número do WhatsApp: teste da Meta ou NEXO. */
export async function trocarNumeroWaAction(f: FormData) {
  const s = await requireSession(['admin']);
  const numero = str(f, 'numero') === 'nexo' ? 'nexo' : 'teste';
  const { trocarNumeroWa } = await import('@/lib/broadcast/whatsapp');
  const erro = await trocarNumeroWa(s.org, numero);
  await flash(erro ? `✕ ${erro}` : `✓ O WhatsApp agora sai pelo ${numero === 'nexo' ? 'número da NEXO' : 'número de teste'}.`);
  revalidatePath('/integracoes'); revalidatePath('/broadcast');
}

/** Salva Vonage ou WhatsApp. Segredos (API Secret, chave privada, token, app secret) vão juntos, cifrados; campo vazio mantém o salvo. */
export async function saveRota(f: FormData) {
  const s = await requireSession(['admin']);
  const connector = str(f, 'connector') as RotaConn;
  if (connector !== 'vonage-rcs' && connector !== 'whatsapp-cloud') return;
  const { decrypt } = await import('@/lib/crypto');
  const [atual] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, connector))).limit(1);
  const config: Record<string, unknown> = {};
  for (const [k, v] of f.entries()) if (k.startsWith('cfg.') && String(v).trim()) config[k.slice(4)] = String(v).replace(/[​-‍﻿]/g, '').trim();
  if (connector === 'whatsapp-cloud') for (const k of ['phoneNumberId', 'wabaId', 'nexoPhoneNumberId', 'nexoWabaId']) if (config[k]) config[k] = String(config[k]).replace(/\D/g, '');
  config.cbKey = typeof atual?.config?.cbKey === 'string' ? atual.config.cbKey : token(24);
  if (connector === 'whatsapp-cloud') config.verifyToken = typeof atual?.config?.verifyToken === 'string' ? atual.config.verifyToken : token(18);
  // a chave teste/NEXO e os avisos da Meta não estão no formulário: salvar não pode apagá-los
  if (connector === 'whatsapp-cloud') for (const k of ['numero', 'templateStatus']) if (atual?.config?.[k]) config[k] = atual.config[k];
  config.salvoEm = new Date().toISOString(); // mostrado no próprio quadro: “Salvo às …”
  let seg: Record<string, string> = {};
  try { if (atual?.secret) seg = JSON.parse(decrypt(atual.secret)); } catch { seg = {}; }
  for (const [k, v] of f.entries()) if (k.startsWith('seg.') && String(v).trim()) seg[k.slice(4)] = k === 'seg.privateKey' ? String(v).trim() : String(v).replace(/[\s​-‍﻿ ]/g, '');
  const secret = Object.keys(seg).length ? encrypt(JSON.stringify(seg)) : null;
  const enabled = atual ? atual.enabled : false; // rota nova começa desligada: só sai broadcast depois que o dono ligar a chave
  await db.insert(schema.connections).values({ orgId: s.org, connector, config, secret, enabled, monthlyQuota: 0 })
    .onConflictDoUpdate({ target: [schema.connections.orgId, schema.connections.connector], set: { config, secret, lastError: null } });
  revalidatePath('/integracoes'); revalidatePath('/broadcast');
}

/** Salva e testa a Vonage: API Key/Secret (saldo), Application e a chave privada. */
export async function testVonage(f: FormData) {
  try { await saveRota(f); } catch (e) { await flash(`✕ Não deu para salvar: ${e instanceof Error ? e.message : e}`); revalidatePath('/integracoes'); return; }
  const s = await requireSession(['admin']);
  const { carregarVonage, diagnosticoVonage, testarVonage } = await import('@/lib/broadcast/vonage');
  let msg: string, ok = false, aviso = false;
  try {
    const todos = (await diagnosticoVonage(s.org)).filter((p) => !/desligada/.test(p));
    const semAgente = todos.some((p) => /agente RCS/.test(p)), probs = todos.filter((p) => !/agente RCS/.test(p));
    // o teste confere conta, Application e chave mesmo antes de a Vonage aprovar o agente RCS
    const cfg = probs.length ? null : await carregarVonage(s.org, { paraTeste: true });
    if (probs.length || !cfg) msg = `Ainda não dá para conectar. ${probs.join(' ')}`;
    else { const extra = semAgente ? ` Aguardando o Agent ID do RCS, que a Vonage passa depois de aprovar o remetente.${cfg.smsFrom ? ' Enquanto isso, esta rota envia por SMS.' : ' Enquanto isso, para enviar por SMS, preencha o “Remetente do SMS de reserva”.'}` : ''; const r = await testarVonage(cfg); ok = true; aviso = semAgente; msg = `Conexão OK com a Vonage: saldo de ${r.saldo.toFixed(2)} (na moeda da conta), Application “${r.app}”${r.temMessages ? '' : ' (atenção: ative a capacidade Messages nela)'}. Chave privada conferida.${extra}`; }
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    msg = /401|unauthor|invalid credentials/i.test(m) ? 'A Vonage não aceitou a API Key com esse API Secret. Copie os dois de novo em API Settings.' : /404/.test(m) ? 'A Vonage não achou essa Application nesta conta. Confira o Application ID.' : /pkcs8|key|asn1|decode/i.test(m) ? 'A chave privada não pôde ser lida. Cole o conteúdo inteiro do arquivo private.key, com as linhas BEGIN e END.' : `A Vonage recusou: ${m}`;
  }
  const [row] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, 'vonage-rcs'))).limit(1);
  // o resultado fica guardado e aparece dentro do próprio quadro (o aviso do topo da página passa despercebido)
  if (row) await db.update(schema.connections).set({ lastError: ok ? null : msg, config: { ...row.config, ultimoTeste: { ok, aviso, msg, em: new Date().toISOString() } } }).where(eq(schema.connections.id, row.id));
  await flash(`${aviso ? '⚠' : ok ? '✓' : '✕'} ${msg}`);
  revalidatePath('/integracoes');
}

/** Salva e testa o WhatsApp: lê o número na Meta e conta os templates aprovados. */
export async function testWhatsapp(f: FormData) {
  try { await saveRota(f); } catch (e) { await flash(`✕ Não deu para salvar: ${e instanceof Error ? e.message : e}`); revalidatePath('/integracoes'); return; }
  const s = await requireSession(['admin']);
  const { carregarWa, diagnosticoWa, listarTemplates, testarWa } = await import('@/lib/broadcast/whatsapp');
  let msg: string, ok = false;
  try {
    const probs = (await diagnosticoWa(s.org)).filter((p) => !/desligada/.test(p));
    const cfg = probs.length ? null : await carregarWa(s.org, { mesmoDesligada: true });
    if (!cfg) msg = `Ainda não dá para conectar. ${probs.join(' ')}`;
    else {
      const n = await testarWa(cfg), ts = await listarTemplates(cfg);
      ok = true; msg = `Conexão OK com a Meta: número ${n.display_phone_number} (${n.verified_name})${n.quality_rating ? `, qualidade ${n.quality_rating}` : ''}. ${ts.filter((t) => t.status === 'APPROVED').length} template(s) aprovado(s) de ${ts.length}.`;
    }
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    msg = /190|token|OAuth/i.test(m) ? 'A Meta não aceitou o token. Gere um token permanente do Usuário do sistema com as permissões whatsapp_business_messaging e whatsapp_business_management.' : /100|does not exist|Unsupported get/i.test(m) ? 'A Meta não achou esse Phone Number ID ou WABA ID com esse token. Confira os dois em WhatsApp › Configuração da API.' : `A Meta recusou: ${m}`;
  }
  const [row] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, s.org), eq(schema.connections.connector, 'whatsapp-cloud'))).limit(1);
  // o resultado fica guardado e aparece dentro do próprio quadro (o aviso do topo da página passa despercebido)
  if (row) await db.update(schema.connections).set({ lastError: ok ? null : msg, config: { ...row.config, ultimoTeste: { ok, msg, em: new Date().toISOString() } } }).where(eq(schema.connections.id, row.id));
  await flash(`${ok ? '✓' : '✕'} ${msg}`);
  revalidatePath('/integracoes');
}

/** Registra (ou retira) o consentimento de WhatsApp de um decisor (LGPD e política da Meta). */
export async function setWhatsappOptIn(f: FormData) {
  const s = await requireSession(['admin', 'sdr']);
  const id = str(f, 'contact'), on = str(f, 'on') === '1';
  const [c] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.id, id), eq(schema.contacts.orgId, s.org))).limit(1);
  if (!c) return;
  if (on && !c.phone) { await flash('Cadastre o celular do decisor antes de registrar o opt-in.'); return; }
  await db.update(schema.contacts).set({ whatsappOptIn: on }).where(eq(schema.contacts.id, c.id));
  await db.insert(schema.activities).values({ orgId: s.org, accountId: c.accountId, userId: s.uid, kind: 'sistema', body: on ? `Opt-in de WhatsApp registrado para ${c.name} por ${s.name} (${str(f, 'origem') || 'sem origem informada'})` : `Opt-in de WhatsApp retirado de ${c.name} por ${s.name}` });
  revalidatePath(`/contatos/${c.accountId}`); revalidatePath('/broadcast');
}
