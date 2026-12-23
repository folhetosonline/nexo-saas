import { appUrl } from '@/lib/app-url';
import type { CSSProperties } from 'react';
import { desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { INBOUND, LISTENING, PUBLIC_DATA, missingEnv } from '@/lib/connectors';
import { EVENTS } from '@/lib/webhooks/outbound';
import { diagnosticoTwilio } from '@/lib/broadcast/twilio';
import { estadoRotas } from '@/lib/broadcast/rotas-estado';
import { diagnosticoVonage } from '@/lib/broadcast/vonage';
import { diagnosticoWa } from '@/lib/broadcast/whatsapp';
import { QuadroVonage, QuadroWhatsapp, RotasDeEnvio } from './rotas';
import { Pendente } from './pendente';
import { dth, Flash, Head } from '@/components/ui';
import { addEndpoint, createApiKey, createInbound, removeEndpoint, saveConnection, testEndpoint, testTwilio } from '../actions';

const CFG: Record<string, [string, string][]> = {
  rss: [['feeds', 'Feeds (um por linha)']],
  linkedin: [['organizationUrn', 'URN da página (urn:li:organization:123)']],
  instagram: [['igUserId', 'ID da conta profissional']],
};
const SECRET_LABEL: Record<string, string> = { youtube: 'Chave da API (opcional se definida no servidor)', linkedin: 'Token OAuth do administrador da página', instagram: 'Token de acesso da página', reddit: '', rss: '', 'meta-leads': 'Token da página (para buscar o lead)' };

export default async function Integracoes() {
  const s = await requireSession(['admin', 'analista']);
  const base = appUrl() ?? '';
  const conns = await db.select().from(schema.connections).where(eq(schema.connections.orgId, s.org));
  const inbound = await db.select().from(schema.inboundSecrets).where(eq(schema.inboundSecrets.orgId, s.org));
  const eps = await db.select().from(schema.webhookEndpoints).where(eq(schema.webhookEndpoints.orgId, s.org));
  const deliveries = eps.length ? await db.select().from(schema.webhookDeliveries).where(inArray(schema.webhookDeliveries.endpointId, eps.map((e) => e.id))).orderBy(desc(schema.webhookDeliveries.createdAt)).limit(15) : [];
  const events = await db.select().from(schema.inboundEvents).where(eq(schema.inboundEvents.orgId, s.org)).orderBy(desc(schema.inboundEvents.receivedAt)).limit(10);
  const keys = await db.select().from(schema.apiKeys).where(eq(schema.apiKeys.orgId, s.org));
  const [rotas, vgProbs, waProbs, vgOrgs] = await Promise.all([estadoRotas(s.org), diagnosticoVonage(s.org).catch(() => []), diagnosticoWa(s.org).catch(() => []), db.select({ orgId: schema.connections.orgId }).from(schema.connections).where(eq(schema.connections.connector, 'vonage-rcs')).limit(2)]);
  const twProbs = await diagnosticoTwilio(s.org).catch((e) => [`Erro ao ler a configuração: ${e instanceof Error ? e.message : e}`]);
  return (
    <>
      <Head title="Integrações, APIs e webhooks" sub="Fontes públicas atualizam o score todo dia; listening coleta uma vez por dia; leads entram por webhook; eventos saem assinados para o seu CRM, n8n ou Zapier." />
      <Flash />
      <div className="card scroll" style={{ marginBottom: 14 }}><h2>Dados públicos (Agro-Sense e enriquecimento)</h2>
        <table><thead><tr><th>Fonte</th><th>Uso e limite</th><th>Estado</th></tr></thead><tbody>
          {PUBLIC_DATA.map((m) => { const miss = missingEnv(m); return <tr key={m.id}><td><b>{m.label}</b><br /><a className="note" href={m.docs} target="_blank" rel="noreferrer">documentação</a></td><td className="muted">{m.policy}</td><td className={miss.length ? 'rC' : 'ok'}>{miss.length ? `falta ${miss.join(', ')} no servidor` : 'ativo'}</td></tr>; })}
        </tbody></table></div>

      <div className="grid g2e" style={{ marginBottom: 14 }}>
        {Object.values(LISTENING).map(({ meta }) => { const c = conns.find((x) => x.connector === meta.id); const miss = missingEnv(meta); return (
          <form key={meta.id} action={saveConnection} className="card"><input type="hidden" name="connector" value={meta.id} />
            <h2>{meta.label}</h2><p className="muted">{meta.policy}</p>
            <p className="note">{c?.secret ? 'Credencial salva (cifrada). ' : ''}{miss.length ? `Servidor sem ${miss.join(', ')}. ` : ''}{c?.lastRunAt ? `Última coleta ${dth(c.lastRunAt)}. ` : ''}{c ? `Uso no mês: ${c.usedThisMonth}/${c.monthlyQuota}.` : ''}</p>
            {c?.lastError && <p className="rD note">{c.lastError.slice(0, 200)}</p>}
            {(CFG[meta.id] ?? []).map(([k, l]) => <div className="f" key={k}><label htmlFor={`${meta.id}-${k}`}>{l}</label>{k === 'feeds' ? <textarea id={`${meta.id}-${k}`} name={`cfg.${k}`} defaultValue={((c?.config?.feeds as string[]) ?? []).join('\n')} /> : <input id={`${meta.id}-${k}`} name={`cfg.${k}`} defaultValue={String(c?.config?.[k] ?? '')} />}</div>)}
            {SECRET_LABEL[meta.id] ? <div className="f"><label htmlFor={`${meta.id}-s`}>{SECRET_LABEL[meta.id]}</label><input id={`${meta.id}-s`} name="secret" type="text" style={{ WebkitTextSecurity: 'disc' } as CSSProperties} autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" placeholder={c?.secret ? '•••••• (deixe vazio para manter)' : ''} /></div> : null}
            <div className="row"><div className="f"><label htmlFor={`${meta.id}-q`}>Cota mensal de coletas</label><input id={`${meta.id}-q`} name="quota" type="number" defaultValue={c?.monthlyQuota ?? 400} /></div>
              <select name="enabled" defaultValue={c?.enabled === false ? 'off' : 'on'} aria-label="Ativo"><option value="on">Ativo</option><option value="off">Pausado</option></select><button className="sm pri">Salvar</button><Pendente compacto /></div>
            <p className="note"><a href={meta.docs} target="_blank" rel="noreferrer">Como obter a credencial</a></p>
          </form>); })}
      </div>

      <RotasDeEnvio rotas={rotas} />

      {(() => { const tw = conns.find((x) => x.connector === 'twilio-rcs'), cfg = (tw?.config ?? {}) as Record<string, string>; return (
        <form action={saveConnection} className="card" id="twilio" style={{ marginBottom: 14 }}><input type="hidden" name="connector" value="twilio-rcs" /><input type="hidden" name="quota" value="0" />
          <h2>RCS real · Twilio (com SMS de reserva)</h2>
          <p className="muted">Disparo de verdade do Broadcast. A Twilio tenta RCS com remetente verificado e, se o celular não tiver RCS, entrega SMS. Só recebem contatos com opt-in de SMS/RCS registrado; quem responde PARE (ou SAIR, STOP) sai na hora e VOLTAR volta a receber.</p>
          <p className="note">{tw?.secret ? `${cfg.apiKeySid ? 'API Key Secret' : 'Auth Token'} salvo (cifrado). ` : ''}{tw?.lastRunAt ? `Último disparo ${dth(tw.lastRunAt)}. ` : ''}</p>
          <div className={twProbs.length ? 'rD note' : 'note'} role="status"><b>Situação agora:</b> {twProbs.length ? <ul style={{ margin: '4px 0 0 18px' }}>{twProbs.map((p) => <li key={p}>{p}</li>)}</ul> : 'dados completos (Account SID, Auth Token e Messaging Service salvos). Clique em “Salvar e testar conexão” para confirmar com a Twilio.'}</div>
          {tw?.lastError && <p className="rD note">Último teste: {tw.lastError.slice(0, 300)}</p>}
          <p className="note">Recomendado pela Twilio: use uma <b>API Key</b>. No Console, Account › API keys &amp; tokens › Create API key, tipo Standard; copie o SID (SK...) e o Secret (aparece uma vez só). Se preferir, deixe o API Key SID vazio e use o Auth Token.</p>
          <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="tw-ac">Account SID (AC...)</label><input id="tw-ac" name="cfg.accountSid" defaultValue={cfg.accountSid ?? ''} placeholder="AC..." autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" /></div>
            <div className="f" style={{ flex: 1 }}><label htmlFor="tw-sk">API Key SID (SK...)</label><input id="tw-sk" name="cfg.apiKeySid" defaultValue={cfg.apiKeySid ?? ''} placeholder="SK... (recomendado)" autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" /></div></div>
          <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="tw-tk">API Key Secret (ou Auth Token, se não usar API Key)</label><input id="tw-tk" name="secret" type="text" style={{ WebkitTextSecurity: 'disc' } as CSSProperties} autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" placeholder={tw?.secret ? '•••••• salvo (deixe vazio para manter)' : '32 caracteres'} /></div></div>
          <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="tw-ms">Messaging Service SID (com o remetente RCS e um número de SMS)</label><input id="tw-ms" name="cfg.messagingServiceSid" defaultValue={cfg.messagingServiceSid ?? ''} placeholder="MG..." autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" data-form-type="other" /></div>
            <div className="f" style={{ flex: 1 }}><label htmlFor="tw-fb">Número de SMS de reserva (opcional)</label><input id="tw-fb" name="cfg.fallbackFrom" defaultValue={cfg.fallbackFrom ?? ''} placeholder="+55..." /></div></div>
          <div className="f"><label htmlFor="tw-test">Números de teste (até 5, separados por vírgula; só celulares de quem autorizou receber)</label><input id="tw-test" name="cfg.testNumbers" defaultValue={cfg.testNumbers ?? ''} placeholder="+55 65 99999-0000" /></div>
          <p className="note">No Messaging Service, em Integration, cole em “Send a webhook” (mensagens recebidas): <code className="k">{base}/api/broadcast/rcs/entrada?org={s.org}{cfg.apiKeySid && cfg.cbKey ? `&k=${cfg.cbKey}` : ''}</code>. O status de entrega já vai em cada envio.</p>
          <div className="row"><select name="enabled" defaultValue={tw?.enabled === false ? 'off' : 'on'} aria-label="Ativo"><option value="on">Ativo</option><option value="off">Pausado</option></select><button className="sm">Salvar</button><button className="sm pri" formAction={testTwilio}>Salvar e testar conexão</button></div>
          <Pendente /><Flash />
          <p className="note"><a href="https://www.twilio.com/en-us/guidelines/br/rcs" target="_blank" rel="noreferrer">Requisitos do RCS no Brasil (CNPJ, aprovação da marca e das operadoras)</a></p>
        </form>); })()}

      <QuadroVonage c={conns.find((x) => x.connector === 'vonage-rcs')} base={base} org={s.org} probs={vgProbs} curta={vgOrgs.length <= 1 && vgOrgs.every((x) => x.orgId === s.org)} />
      <QuadroWhatsapp c={conns.find((x) => x.connector === 'whatsapp-cloud')} base={base} org={s.org} probs={waProbs} />

      <div className="card scroll" style={{ marginBottom: 14 }}><h2>Webhooks de entrada (leads)</h2>
        <p className="muted">Cada fonte recebe uma URL própria. Fontes genéricas assinam o corpo com HMAC-SHA256: header <code className="k">X-Nexo-Timestamp</code> e <code className="k">X-Nexo-Signature: sha256=hex(HMAC(segredo, timestamp + &quot;.&quot; + corpo))</code>. A Meta usa a assinatura dela (X-Hub-Signature-256).</p>
        <table><thead><tr><th>Fonte</th><th>URL</th><th>Segredo HMAC</th><th></th></tr></thead><tbody>
          {INBOUND.map((m) => { const x = inbound.find((i) => i.source === m.id); return <tr key={m.id}><td><b>{m.label}</b><br /><span className="note">{m.policy}</span></td>
            <td>{x ? <code className="k">{base}/api/webhooks/{m.id}/{x.token}</code> : <span className="muted">não criado</span>}</td><td>{x ? <code className="k">{x.secret}</code> : '—'}</td>
            <td><form action={createInbound}><input type="hidden" name="source" value={m.id} /><button className="sm">{x ? 'Trocar' : 'Criar URL'}</button><Pendente compacto /></form></td></tr>; })}
        </tbody></table>
        <h3 style={{ marginTop: 12 }}>Últimos recebidos</h3>
        {events.length ? <table><tbody>{events.map((e) => <tr key={e.id}><td>{e.source}</td><td className="muted">{e.externalId}</td><td className={e.error ? 'rD' : e.processedAt ? 'ok' : 'rC'}>{e.error ?? (e.processedAt ? 'processado' : 'pendente')}</td><td className="n">{dth(e.receivedAt)}</td></tr>)}</tbody></table> : <p className="muted">Nada recebido ainda.</p>}
      </div>

      <div className="card scroll" style={{ marginBottom: 14 }}><h2>Webhooks de saída</h2>
        <form action={addEndpoint} className="row"><input name="url" type="url" placeholder="https://seu-crm.com/webhooks/nexo" required style={{ flex: 1 }} aria-label="URL" />
          <select name="events" multiple size={3} aria-label="Eventos" style={{ height: 'auto' }}><option value="*">Todos</option>{EVENTS.map((e) => <option key={e}>{e}</option>)}</select><button className="sm pri">Adicionar endpoint</button><Pendente compacto /></form>
        <table style={{ marginTop: 10 }}><tbody>{eps.map((e) => <tr key={e.id}><td><code className="k">{e.url}</code><br /><span className="note">{e.events.join(', ')}</span></td><td><code className="k">{e.secret}</code></td>
          <td className="n"><form action={testEndpoint} style={{ display: 'inline' }}><input type="hidden" name="id" value={e.id} /><button className="sm">Testar</button><Pendente compacto /></form> <form action={removeEndpoint} style={{ display: 'inline' }}><input type="hidden" name="id" value={e.id} /><button className="sm">Remover</button></form></td></tr>)}</tbody></table>
        <h3 style={{ marginTop: 12 }}>Entregas recentes</h3>
        {deliveries.length ? <table><tbody>{deliveries.map((d) => <tr key={d.id}><td>{d.event}</td><td className={d.status}>{d.status}</td><td className="n">{d.attempts} tentativa(s) {d.lastStatusCode ?? ''}</td><td className="muted">{d.lastError}</td><td className="n">{dth(d.createdAt)}</td></tr>)}</tbody></table> : <p className="muted">Sem entregas.</p>}
      </div>

      <div className="card scroll" id="api"><h2>API REST</h2>
        <p className="muted">Base <code className="k">{base}/api/v1</code> · especificação em <a href="/api/v1/openapi.json">/api/v1/openapi.json</a> · header <code className="k">Authorization: Bearer nexo_...</code></p>
        <p className="muted">Servidor MCP em <code className="k">{base}/api/mcp</code>, com a mesma chave, para assistentes como o Claude consultarem leads, criarem agentes pausados e editarem rascunhos da <a href="/prospeccao">Prospecção</a>. Aprovar e enviar continua com uma pessoa.</p>
        <form action={createApiKey} className="row"><input name="name" placeholder="Nome da chave (ex.: CRM)" aria-label="Nome da chave" /><button className="sm pri">Gerar chave</button><Pendente compacto /></form>
        <table style={{ marginTop: 10 }}><tbody>{keys.map((k) => <tr key={k.id}><td>{k.name}</td><td><code className="k">{k.prefix}…</code></td><td className="n">{k.lastUsedAt ? `usada ${dth(k.lastUsedAt)}` : 'nunca usada'}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
