import 'server-only';
import { and, desc, eq, inArray, or, like } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Contato } from './canais';
import { ORDEM_ROTAS, ROTAS, type EstadoRota, type RotaId } from './rotas';
import { carregarTwilio, diagnosticoTwilio, e164 } from './twilio';
import { carregarVonage, diagnosticoVonage } from './vonage';
import { carregarWa, diagnosticoWa, lerSegredoWa, nexoPronto, numeroAtual } from './whatsapp';
import { lerDestinatarios } from './teste';

/** Estado de cada rota para a organização: chave (ligada) e se as credenciais estão completas. */
export async function estadoRotas(orgId: string): Promise<EstadoRota[]> {
  const conns = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, orgId), inArray(schema.connections.connector, ORDEM_ROTAS)));
  return Promise.all(ORDEM_ROTAS.map(async (id) => {
    const c = conns.find((x) => x.connector === id), ligada = c ? c.enabled : id === 'twilio-rcs' && !!process.env.TWILIO_ACCOUNT_SID;
    const pronta = id === 'twilio-rcs' ? !!(await carregarTwilio(orgId).catch(() => null)) : id === 'vonage-rcs' ? !!(await carregarVonage(orgId).catch(() => null)) : !!(await carregarWa(orgId).catch(() => null));
    const probs = pronta ? [] : (await (id === 'twilio-rcs' ? diagnosticoTwilio(orgId) : id === 'vonage-rcs' ? diagnosticoVonage(orgId) : diagnosticoWa(orgId)).catch(() => [] as string[])).filter((p) => !/desligada|Pausado/.test(p));
    // Vonage com conta, Application e chave OK, só esperando a aprovação do agente RCS: não é "falta configurar"
    const semAgente = id === 'vonage-rcs' && !!c && !String((c.config as Record<string, unknown> | null)?.agentId ?? '').trim();
    const soFaltaAgente = semAgente && !pronta && probs.length > 0 && probs.every((p) => /agente RCS/.test(p));
    if (semAgente && (pronta || soFaltaAgente)) {
      const aviso = pronta ? 'conectada, aguardando agente RCS (envia SMS)' : 'conectada, aguardando agente RCS';
      return { id, nome: ROTAS[id].nome, canal: ROTAS[id].canal, api: ROTAS[id].api, ligada, configurada: pronta, aviso, ...(pronta ? {} : { problema: 'Para enviar por SMS enquanto o agente não sai, preencha o “Remetente do SMS de reserva” no quadro da Vonage.' }) };
    }
    return { id, nome: ROTAS[id].nome, canal: ROTAS[id].canal, api: ROTAS[id].api, ligada, configurada: pronta || (!ligada && probs.length === 0 && !!c), ...(probs[0] ? { problema: probs[0] } : {}), ...(id === 'whatsapp-cloud' ? { numeroWa: { atual: numeroAtual(c?.config), nexoPronto: nexoPronto(c?.config, lerSegredoWa(c?.secret)) } } : {}) };
  }));
}

/** Liga ou desliga a rota. Cria a linha da conexão se ainda não existir (sem credenciais). */
export async function alternarRota(orgId: string, id: RotaId, ligar: boolean) {
  await db.insert(schema.connections).values({ orgId, connector: id, enabled: ligar, monthlyQuota: 0 })
    .onConflictDoUpdate({ target: [schema.connections.orgId, schema.connections.connector], set: { enabled: ligar } });
}

/** Contatos que podem receber de verdade: celular válido, consentimento do canal e conta sem opt-out. */
export async function elegiveisCanal(org: string, canal: 'rcs' | 'whatsapp', ids?: string[]) {
  const consent = canal === 'rcs' ? eq(schema.contacts.smsOptIn, true) : eq(schema.contacts.whatsappOptIn, true);
  const rows = await db.select({ c: schema.contacts, a: schema.accounts, muni: schema.municipalities.name, uf: schema.municipalities.uf })
    .from(schema.contacts).innerJoin(schema.accounts, eq(schema.contacts.accountId, schema.accounts.id))
    .leftJoin(schema.municipalities, eq(schema.accounts.ibge, schema.municipalities.ibge))
    .where(and(eq(schema.contacts.orgId, org), consent, eq(schema.accounts.optOut, false), ...(ids ? [inArray(schema.contacts.id, ids)] : [])));
  return rows.flatMap(({ c, a, muni, uf }) => {
    const to = e164(c.phone);
    if (!to) return [];
    const contato: Contato = { id: c.id, nome: c.name, cargo: c.role, empresa: a.name, contaId: a.id, tipo: a.type, municipio: c.cidade ?? muni, uf: c.uf ?? uf, cultura: a.culture, areaHa: a.areaHa, etapa: null, email: c.email, telefone: to, whatsappOptIn: c.whatsappOptIn, optOut: false, smsOptIn: c.smsOptIn };
    return [{ to, contato, accountId: a.id }];
  });
}

export const contatoTeste = (to: string): Contato => ({ id: 'teste', nome: 'Teste NEXO', cargo: null, empresa: 'Fazenda Teste', contaId: '', tipo: 'produtor', municipio: 'Lucas do Rio Verde', uf: 'MT', cultura: 'Soja', areaHa: 1000, etapa: null, email: null, telefone: to, whatsappOptIn: true, optOut: false });

/** Dos números digitados, quais são de contatos da base que pediram para sair deste canal (ou de contas com opt-out). */
async function sairam(org: string, canal: 'rcs' | 'whatsapp', numeros: string[]) {
  const rows = await db.select({ nome: schema.contacts.name, fone: schema.contacts.phone, conta: schema.contacts.accountId, optOut: schema.accounts.optOut, sms: schema.contacts.smsOptIn, fonte: schema.contacts.smsOptInSource, wa: schema.contacts.whatsappOptIn })
    .from(schema.contacts).innerJoin(schema.accounts, eq(schema.contacts.accountId, schema.accounts.id)).where(eq(schema.contacts.orgId, org));
  const fora = new Set<string>();
  for (const r of rows) {
    const to = e164(r.fone);
    if (!to || !numeros.includes(to)) continue;
    if (r.optOut || (!(canal === 'rcs' ? r.sms : r.wa) && r.fonte?.startsWith('pediu para sair')) || (canal === 'rcs' && !r.sms && r.fonte?.startsWith('opt-out'))) { fora.add(to); continue; }
    if (canal === 'whatsapp' && !r.wa) {
      // no WhatsApp a saída fica registrada na linha do tempo da conta: vale o último pedido
      const [u] = await db.select({ body: schema.activities.body }).from(schema.activities)
        .where(and(eq(schema.activities.orgId, org), eq(schema.activities.accountId, r.conta), or(like(schema.activities.body, `${r.nome} pediu para sair do WhatsApp%`), like(schema.activities.body, `${r.nome} pediu para voltar a receber WhatsApp%`))))
        .orderBy(desc(schema.activities.at)).limit(1);
      if (u?.body?.includes('pediu para sair')) fora.add(to);
    }
  }
  return fora;
}

export type Alvo = { to: string; contato: Contato; accountId: string | null };
/** Destinos do teste: lista digitada (nome e celular), um número só, ou os números salvos em Integrações. Nada disso vem da base. */
export async function alvosTeste(org: string, canal: 'rcs' | 'whatsapp', b: { destinatarios?: unknown; numeroTeste?: string }, salvos: string[]): Promise<{ alvos: Alvo[]; erro: string | null }> {
  let alvos: Alvo[];
  if (b.destinatarios !== undefined) {
    const r = lerDestinatarios(b.destinatarios, e164);
    if (r.erro) return { alvos: [], erro: r.erro };
    alvos = r.alvos.map((a) => ({ ...a, accountId: null }));
  } else {
    // número digitado na hora pelo próprio usuário vale como o consentimento dele para o teste
    const digitado = b.numeroTeste ? e164(b.numeroTeste) : null;
    if (b.numeroTeste && !digitado) return { alvos: [], erro: 'Número de teste inválido: precisa ser celular (DDD + 9 dígitos começando com 9), por exemplo (65) 99999-0000. Telefone fixo não recebe.' };
    const nums = digitado ? [digitado] : salvos.slice(0, 5);
    if (!nums.length) return { alvos: [], erro: 'Digite o número para o teste.' };
    alvos = nums.map((to) => ({ to, accountId: null, contato: contatoTeste(to) }));
  }
  const fora = await sairam(org, canal, alvos.map((a) => a.to)), quem = alvos.filter((a) => fora.has(a.to));
  if (quem.length) return { alvos: [], erro: `${quem.map((a) => a.contato.nome).join(', ')}: este número pediu para não receber mensagens. Para testar com ele, a pessoa precisa responder VOLTAR.` };
  return { alvos, erro: null };
}

/** Resposta recebida (RCS/SMS pela Vonage ou WhatsApp): PARE tira o consentimento do canal, VOLTAR devolve, o resto vira atividade. */
export async function registrarResposta(org: string, canal: 'rcs' | 'whatsapp', de: string, texto: string, acao: 'sair' | 'voltar' | null, rotulo: string) {
  const cts = (await db.select().from(schema.contacts).where(eq(schema.contacts.orgId, org))).filter((c) => e164(c.phone) === de);
  const nomeCanal = canal === 'rcs' ? 'RCS/SMS' : 'WhatsApp';
  for (const c of cts) {
    if (acao === 'voltar') await db.update(schema.contacts).set(canal === 'rcs' ? { smsOptIn: true, smsOptInAt: new Date(), smsOptInSource: `opt-in por resposta "${texto.slice(0, 40)}" (${rotulo}) em ${new Date().toISOString()}` } : { whatsappOptIn: true }).where(and(eq(schema.contacts.id, c.id), eq(schema.contacts.orgId, org)));
    if (acao === 'sair') await db.update(schema.contacts).set(canal === 'rcs' ? { smsOptIn: false, smsOptInSource: `opt-out por resposta "${texto.slice(0, 40)}" (${rotulo}) em ${new Date().toISOString()}` } : { whatsappOptIn: false }).where(and(eq(schema.contacts.id, c.id), eq(schema.contacts.orgId, org)));
    await db.insert(schema.activities).values({ orgId: org, accountId: c.accountId, kind: 'sistema', body: acao === 'sair' ? `${c.name} pediu para sair do ${nomeCanal} ("${texto}") · ${rotulo}` : acao === 'voltar' ? `${c.name} pediu para voltar a receber ${nomeCanal} ("${texto}") · ${rotulo}` : `Resposta ${nomeCanal} de ${c.name} (${rotulo}): ${texto}` });
  }
  return cts.length;
}
