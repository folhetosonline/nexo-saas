import type { CSSProperties } from 'react';
import { dth } from '@/components/ui';
import { ROTAS, TARIFA_DATA, TARIFA_TWILIO_USD, TARIFA_WA, COTACAO_REF, brl, type EstadoRota } from '@/lib/broadcast/rotas';
import { lerSegredo } from '@/lib/broadcast/vonage';
import { lerSegredoWa, nexoPronto, numeroAtual } from '@/lib/broadcast/whatsapp';
import { chaveGlobal, chaveRetorno } from '@/lib/broadcast/retorno';
import { Copiar } from './copiar';
import { Pendente } from './pendente';
import { alternarRotaAction, saveRota, testVonage, testWhatsapp, trocarNumeroWaAction } from '../actions';

type Conn = { connector: string; enabled: boolean; config: Record<string, unknown>; secret: string | null; lastError: string | null; lastRunAt: Date | null } | undefined;
const SEM_AUTO = { autoComplete: 'off', spellCheck: false, 'data-1p-ignore': '', 'data-lpignore': 'true', 'data-form-type': 'other' } as const;
const OCULTO = { WebkitTextSecurity: 'disc' } as CSSProperties;
const hora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Resultado do último Salvar / Salvar e testar, dentro do próprio quadro. */
function Resultado({ c }: { c: Conn }) {
  const t = c?.config?.ultimoTeste as { ok: boolean; aviso?: boolean; msg: string; em: string } | undefined, salvo = c?.config?.salvoEm as string | undefined;
  if (t && (!salvo || t.em >= salvo)) { const cor = t.aviso ? '#B7791F' : t.ok ? '#1E7A4C' : '#C0392B';
    return <div role="status" className={t.aviso ? 'rC' : t.ok ? 'ok' : 'rD'} style={{ margin: '8px 0', padding: 10, borderRadius: 8, border: `2px solid ${cor}`, fontWeight: 600 }}>{t.aviso ? '✓ Conectado, aguardando o agente RCS.' : t.ok ? '✓' : '✕'} Teste de {hora(t.em)}: {t.msg}</div>; }
  if (salvo) return <div role="status" className="ok" style={{ margin: '8px 0', padding: 10, borderRadius: 8, border: '2px solid #1E7A4C', fontWeight: 600 }}>✓ Dados salvos às {hora(salvo)}. Agora clique em “Salvar e testar conexão”.</div>;
  return null;
}

/** Quadro com uma chave liga/desliga por rota. Os broadcasts só saem por rota ligada. */
export function RotasDeEnvio({ rotas }: { rotas: EstadoRota[] }) {
  return (
    <div className="card" id="rotas" style={{ marginBottom: 14 }}>
      <h2>Rotas de envio (por onde os broadcasts saem)</h2>
      <p className="muted">Ligue só as rotas que você quer usar. Com mais de uma rota de RCS ligada, você escolhe a rota em cada disparo no Broadcast. Desligar uma rota não apaga as credenciais.</p>
      <table><tbody>{rotas.map((r) => (
        <tr key={r.id}>
          <td><b>{r.canal === 'rcs' ? 'RCS' : 'WhatsApp'} · {r.nome}</b><br /><span className="note">{ROTAS[r.id].resumo}</span></td>
          <td className={r.ligada ? (r.configurada ? 'ok' : 'rC') : 'muted'}>{r.ligada ? (r.aviso ? `Ligada, ${r.aviso}` : r.configurada ? 'Ligada e pronta' : 'Ligada, falta configurar') : 'Desligada'}{r.problema && r.ligada ? <><br /><span className="note">{r.problema}</span></> : null}</td>
          <td className="n"><form action={alternarRotaAction}><input type="hidden" name="rota" value={r.id} /><input type="hidden" name="ligar" value={r.ligada ? '0' : '1'} />
            <button className={`sm ${r.ligada ? '' : 'pri'}`} role="switch" aria-checked={r.ligada} aria-label={`${r.ligada ? 'Desligar' : 'Ligar'} ${r.nome}`}>{r.ligada ? 'Desligar' : 'Ligar'}</button><Pendente compacto /></form>
            <a className="note" href={`#${ROTAS[r.id].ancora}`}>configurar</a></td>
        </tr>))}</tbody></table>
      <p className="note">Tarifas de referência ({TARIFA_DATA}, sem impostos): WhatsApp marketing {brl(TARIFA_WA.MARKETING)} e utilidade {brl(TARIFA_WA.UTILITY)} por mensagem entregue (Meta, Brasil); Twilio RCS rica US$ {TARIFA_TWILIO_USD.rcsRica} (≈ {brl(TARIFA_TWILIO_USD.rcsRica * COTACAO_REF)}) e SMS US$ {TARIFA_TWILIO_USD.sms}; Vonage RCS sem preço público no Brasil: digite o do seu contrato no quadro da Vonage.</p>
    </div>
  );
}

export function QuadroVonage({ c, base, org, probs, curta }: { c: Conn; base: string; org: string; probs: string[]; /** só esta empresa tem Vonage: usa a URL curta */ curta?: boolean }) {
  const cfg = (c?.config ?? {}) as Record<string, string>, seg = lerSegredo(c?.secret);
  const k = `&k=${chaveRetorno(org, 'vonage')}`;
  return (
    <form action={saveRota} className="card" id="vonage" style={{ marginBottom: 14 }}><input type="hidden" name="connector" value="vonage-rcs" />
      <h2>RCS · Vonage (Messages API, com SMS de reserva)</h2>
      <p className="muted">Segunda rota de RCS, ao lado da Twilio. A Vonage tenta o card RCS e, se o celular não tiver RCS (no Brasil a Vonage atende Android), manda SMS no mesmo pedido. Mesmas regras: só contatos com opt-in de SMS/RCS, PARE tira da lista e VOLTAR devolve.</p>
      <div className={probs.length ? 'rD note' : 'note'} role="status"><b>Situação agora:</b> {probs.length ? <ul style={{ margin: '4px 0 0 18px' }}>{probs.map((p) => <li key={p}>{p}</li>)}</ul> : 'dados completos. Clique em “Salvar e testar conexão” para conferir com a Vonage.'}</div>
      <Resultado c={c} />
      {c?.lastRunAt && <p className="note">Último disparo {dth(c.lastRunAt)}.</p>}
      <div className="bc-confirma" style={{ margin: '8px 0' }}><p className="note" style={{ margin: '0 0 6px' }}><b>Cole estes dois endereços na Application da Vonage</b> (Capabilities › Messages), método POST:</p>
        <Copiar rotulo="Inbound URL" valor={curta ? `${base}/api/broadcast/vonage/entrada?k=${chaveGlobal('vonage')}` : `${base}/api/broadcast/vonage/entrada?org=${org}${k}`} />
        <Copiar rotulo="Status URL" valor={curta ? `${base}/api/broadcast/vonage/status?k=${chaveGlobal('vonage')}` : `${base}/api/broadcast/vonage/status?org=${org}${k}`} /></div>
      <p className="note">No painel da Vonage (dashboard.nexmo.com): 1) copie a <b>API Key</b> e o <b>API Secret</b> no topo; 2) em Applications › Create, ligue “Messages”, clique em “Generate public and private key” e guarde o <b>private.key</b>; 3) cole o <b>Application ID</b>; 4) peça o agente RCS (RBM) do Brasil com o CNPJ 64.483.888/0001-43 e, quando aprovado, vincule-o à Application e cole o <b>Agent ID</b>.</p>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="vg-key">API Key</label><input id="vg-key" name="cfg.apiKey" defaultValue={cfg.apiKey ?? ''} placeholder="ex.: a1b2c3d4" {...SEM_AUTO} /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="vg-sec">API Secret</label><input id="vg-sec" name="seg.apiSecret" type="text" style={OCULTO} {...SEM_AUTO} placeholder={seg.apiSecret ? '•••••• salvo (deixe vazio para manter)' : ''} /></div></div>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="vg-app">Application ID</label><input id="vg-app" name="cfg.applicationId" defaultValue={cfg.applicationId ?? ''} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" {...SEM_AUTO} /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="vg-agent">Agent ID do RCS (remetente)</label><input id="vg-agent" name="cfg.agentId" defaultValue={cfg.agentId ?? ''} placeholder="ID do agente RBM" {...SEM_AUTO} /></div></div>
      <div className="f"><label htmlFor="vg-pk">Chave privada (conteúdo inteiro do private.key)</label><textarea id="vg-pk" name="seg.privateKey" rows={3} style={{ fontFamily: 'monospace', fontSize: 11 }} {...SEM_AUTO} placeholder={seg.privateKey ? '•••••• chave salva (deixe vazio para manter)' : '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----'} /></div>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="vg-sms">Remetente do SMS de reserva (opcional)</label><input id="vg-sms" name="cfg.smsFrom" defaultValue={cfg.smsFrom ?? ''} placeholder="número Vonage, ex.: 5565..." /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="vg-tar">Preço por mensagem do seu contrato (R$)</label><input id="vg-tar" name="cfg.tarifa" defaultValue={cfg.tarifa ?? ''} placeholder="ex.: 0,35" inputMode="decimal" /></div></div>
      <div className="f"><label htmlFor="vg-test">Números de teste (até 5; na Vonage, os celulares de teste precisam estar liberados no agente)</label><input id="vg-test" name="cfg.testNumbers" defaultValue={cfg.testNumbers ?? ''} placeholder="+55 65 99999-0000" /></div>
      <div className="f"><label htmlFor="vg-sig">Signature Secret (recomendado: confere a assinatura dos webhooks)</label><input id="vg-sig" name="seg.signatureSecret" type="text" style={OCULTO} {...SEM_AUTO} placeholder={seg.signatureSecret ? '•••••• salvo (deixe vazio para manter)' : 'Settings › API settings › Signature secret'} /></div>
      <div className="row"><button className="sm">Salvar</button><button className="sm pri" formAction={testVonage}>Salvar e testar conexão</button><span className="note">{c?.enabled === false ? 'Rota desligada: ligue em “Rotas de envio”.' : ''}</span></div>
      <Pendente />
      <Resultado c={c} />
      <p className="note"><a href="https://developer.vonage.com/en/messages/concepts/rcs-coverage" target="_blank" rel="noreferrer">Cobertura de RCS da Vonage</a> · <a href="https://www.vonage.com.br/communications-apis/messages/pricing/" target="_blank" rel="noreferrer">Preços</a></p>
    </form>
  );
}

export function QuadroWhatsapp({ c, base, org, probs }: { c: Conn; base: string; org: string; probs: string[] }) {
  const cfg = (c?.config ?? {}) as Record<string, string>, seg = lerSegredoWa(c?.secret);
  const url = `${base}/api/broadcast/whatsapp/webhook?org=${org}&k=${chaveRetorno(org, 'whatsapp')}`, vt = chaveRetorno(org, 'wa-verify'), numero = numeroAtual(cfg), pronto = nexoPronto(cfg, seg);
  return (<>
    {/* formulário à parte: Enter num campo do quadro continua sendo “Salvar”, nunca troca o número */}
    <form id="wa-numero" action={trocarNumeroWaAction} />
    <form action={saveRota} className="card" id="whatsapp" style={{ marginBottom: 14 }}><input type="hidden" name="connector" value="whatsapp-cloud" />
      <h2>WhatsApp Business · Cloud API da Meta</h2>
      <p className="muted">Disparo com templates aprovados pela Meta, direto na Cloud API (você paga só a tarifa da Meta, sem mensalidade de intermediário). Só recebem contatos com opt-in de WhatsApp; PARE tira da lista na hora. No Broadcast, o passo de WhatsApp mostra os templates, o custo por disparo e o custo total da base.</p>
      <div className={probs.length ? 'rD note' : 'note'} role="status"><b>Situação agora:</b> {probs.length ? <ul style={{ margin: '4px 0 0 18px' }}>{probs.map((p) => <li key={p}>{p}</li>)}</ul> : 'dados completos. Clique em “Salvar e testar conexão” para conferir com a Meta.'}</div>
      <Resultado c={c} />
      {c?.lastRunAt && <p className="note">Último disparo {dth(c.lastRunAt)}.</p>}
      <p className="note">No developers.facebook.com: crie um app do tipo Empresa e adicione o produto WhatsApp. Em WhatsApp › Configuração da API ficam o <b>Phone Number ID</b> e o <b>WABA ID</b>. Para o token permanente: Gerenciador de Negócios › Usuários do sistema › Gerar token, com as permissões whatsapp_business_messaging e whatsapp_business_management. A verificação da empresa usa o CNPJ 64.483.888/0001-43.</p>
      <div className="row" role="group" aria-label="Número de envio" style={{ gap: 6, margin: '8px 0' }}><b style={{ fontSize: 13 }}>Número de envio:</b>
        <button className={`sm ${numero === 'teste' ? 'pri' : ''}`} name="numero" value="teste" aria-pressed={numero === 'teste'} disabled={numero === 'teste'} form="wa-numero">Número de teste</button>
        <button className={`sm ${numero === 'nexo' ? 'pri' : ''}`} name="numero" value="nexo" aria-pressed={numero === 'nexo'} disabled={numero === 'nexo' || !pronto} form="wa-numero">NEXO</button>
        <span className="note">{pronto ? 'Os broadcasts e os templates seguem o número escolhido.' : 'A chave libera quando você salvar os dados do número da NEXO abaixo.'}</span></div>
      <b style={{ fontSize: 13 }}>Número de teste</b>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="wa-pn">Phone Number ID</label><input id="wa-pn" name="cfg.phoneNumberId" defaultValue={cfg.phoneNumberId ?? ''} placeholder="só números" inputMode="numeric" {...SEM_AUTO} /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="wa-waba">WABA ID (conta do WhatsApp Business)</label><input id="wa-waba" name="cfg.wabaId" defaultValue={cfg.wabaId ?? ''} placeholder="só números" inputMode="numeric" {...SEM_AUTO} /></div></div>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="wa-tk">Token de acesso permanente</label><input id="wa-tk" name="seg.token" type="text" style={OCULTO} {...SEM_AUTO} placeholder={seg.token ? '•••••• salvo (deixe vazio para manter)' : 'EAA...'} /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="wa-as">Chave secreta do app (App Secret, recomendado)</label><input id="wa-as" name="seg.appSecret" type="text" style={OCULTO} {...SEM_AUTO} placeholder={seg.appSecret ? '•••••• salvo' : 'Configurações do app › Básico'} /></div></div>
      <b style={{ fontSize: 13 }}>Número da NEXO (preencha quando a Meta liberar)</b>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="wa-npn">Phone Number ID da NEXO</label><input id="wa-npn" name="cfg.nexoPhoneNumberId" defaultValue={cfg.nexoPhoneNumberId ?? ''} placeholder="só números" inputMode="numeric" {...SEM_AUTO} /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="wa-nwaba">WABA ID da NEXO</label><input id="wa-nwaba" name="cfg.nexoWabaId" defaultValue={cfg.nexoWabaId ?? ''} placeholder="só números" inputMode="numeric" {...SEM_AUTO} /></div></div>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="wa-ntk">Token da NEXO (vazio = o mesmo de cima)</label><input id="wa-ntk" name="seg.nexoToken" type="text" style={OCULTO} {...SEM_AUTO} placeholder={seg.nexoToken ? '•••••• salvo (deixe vazio para manter)' : 'EAA...'} /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="wa-nas">Chave secreta do app da NEXO (vazio = a mesma de cima)</label><input id="wa-nas" name="seg.nexoAppSecret" type="text" style={OCULTO} {...SEM_AUTO} placeholder={seg.nexoAppSecret ? '•••••• salvo' : 'só se for outro app'} /></div></div>
      <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="wa-test">Números de teste (até 5)</label><input id="wa-test" name="cfg.testNumbers" defaultValue={cfg.testNumbers ?? ''} placeholder="+55 65 99999-0000" /></div>
        <div className="f" style={{ flex: 1 }}><label htmlFor="wa-tar">Preço por mensagem de marketing (R$, opcional)</label><input id="wa-tar" name="cfg.tarifa" defaultValue={cfg.tarifa ?? ''} placeholder={`vazio = tabela da Meta (${brl(TARIFA_WA.MARKETING)})`} inputMode="decimal" /></div></div>
      {(() => { const ts = Object.values((c?.config?.templateStatus ?? {}) as Record<string, { nome: string; idioma?: string; evento: string; motivo: string | null; em: string }>).sort((x, y) => y.em.localeCompare(x.em)).slice(0, 8); return ts.length ? <div className="note"><b>Avisos da Meta sobre templates:</b><ul style={{ margin: '4px 0 0 18px' }}>{ts.map((t) => <li key={t.nome + t.idioma} className={/APPROVED/.test(t.evento) ? 'ok' : /REJECTED|DISABLED|PAUSED/.test(t.evento) ? 'rD' : ''}>{t.nome} ({t.idioma}): {t.evento === 'APPROVED' ? 'aprovado' : t.evento === 'REJECTED' ? 'recusado' : t.evento === 'PAUSED' ? 'pausado por baixa qualidade' : t.evento === 'DISABLED' ? 'desativado' : t.evento}{t.motivo ? ` · motivo: ${t.motivo}` : ''} · {dth(new Date(t.em))}</li>)}</ul></div> : null; })()}
      <div className="bc-confirma" style={{ margin: '8px 0' }}><p className="note" style={{ margin: '0 0 6px' }}><b>Cole no app da Meta</b>, em WhatsApp › Configuração › Webhook, e assine os campos <b>messages</b>, <b>message_template_status_update</b> e <b>template_category_update</b>:</p>
        <Copiar rotulo="URL de callback" valor={url} />
        <Copiar rotulo="Token de verificação" valor={vt} /></div>
      <div className="row"><button className="sm">Salvar</button><button className="sm pri" formAction={testWhatsapp}>Salvar e testar conexão</button><span className="note">{c?.enabled === false ? 'Rota desligada: ligue em “Rotas de envio”.' : ''}</span></div>
      <Pendente />
      <Resultado c={c} />
      <p className="note"><a href="https://developers.facebook.com/docs/whatsapp/pricing" target="_blank" rel="noreferrer">Preços oficiais da Meta</a> · Crie e escolha templates no próprio Broadcast, no passo de WhatsApp.</p>
    </form>
  </>);
}
