import 'server-only';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Contato } from './canais';
import { ORDEM_ROTAS, ROTAS, type EstadoRota, type RotaId } from './rotas';
import { carregarTwilio, diagnosticoTwilio, e164 } from './twilio';
import { carregarVonage, diagnosticoVonage } from './vonage';
import { carregarWa, diagnosticoWa } from './whatsapp';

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
    return { id, nome: ROTAS[id].nome, canal: ROTAS[id].canal, api: ROTAS[id].api, ligada, configurada: pronta || (!ligada && probs.length === 0 && !!c), ...(probs[0] ? { problema: probs[0] } : {}) };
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
    const contato: Contato = { id: c.id, nome: c.name, cargo: c.role, empresa: a.name, contaId: a.id, tipo: a.type, municipio: muni, uf, cultura: a.culture, areaHa: a.areaHa, etapa: null, email: c.email, telefone: to, whatsappOptIn: c.whatsappOptIn, optOut: false, smsOptIn: c.smsOptIn };
    return [{ to, contato, accountId: a.id }];
  });
}

export const contatoTeste = (to: string): Contato => ({ id: 'teste', nome: 'Teste NEXO', cargo: null, empresa: 'Fazenda Teste', contaId: '', tipo: 'produtor', municipio: 'Lucas do Rio Verde', uf: 'MT', cultura: 'Soja', areaHa: 1000, etapa: null, email: null, telefone: to, whatsappOptIn: true, optOut: false });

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
