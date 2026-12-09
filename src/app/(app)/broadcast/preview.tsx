'use client';
import { LIMITES, preencher, type Contato, type Passo } from '@/lib/broadcast/canais';
import { perfilSimulado, type Msg } from '@/lib/broadcast/simulacao';

const ini = (s: string) => s.replace(' (exemplo)', '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const Txt = ({ t }: { t: string }) => <>{t.split('\n').map((l, i) => <span key={i}>{l}<br /></span>)}</>;
const botoes = (b?: string) => (b ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

/** Prévia fiel de cada canal, com as variáveis preenchidas para o contato escolhido. */
export function Preview({ passo, c, vendedor, conversa }: { passo: Passo; c: Contato; vendedor: string; conversa: Msg[] | null }) {
  const f = (t?: string) => preencher(t ?? '', c, vendedor);
  const pf = perfilSimulado(c), empresa = c.empresa.replace(' (exemplo)', '');
  switch (passo.canal) {
    case 'whatsapp': return (
      <div className="bc-phone wa">
        <div className="bc-ph-top"><span className="bc-av" style={{ background: '#0F7B6C' }}>N</span><div><b>NEXO Crédito Agro ✓</b><small>conta comercial oficial</small></div></div>
        <div className="bc-ph-body">
          <div className="bc-chip">Hoje</div>
          <div className="bc-b out"><small className="bc-tpl">Template · Marketing</small><Txt t={f(passo.texto)} /><span className="bc-meta">09:12 ✓✓</span></div>
          {botoes(passo.botoes).map((b) => <div key={b} className="bc-qr">↩ {b}</div>)}
          {conversa ? conversa.map((m, i) => m.de === 'ferramenta'
            ? <div key={i} className="bc-tool">⚙ {m.texto}</div>
            : <div key={i} className={`bc-b ${m.de === 'contato' ? 'in' : 'out'} ${m.de === 'humano' ? 'hum' : ''}`}>{m.de === 'humano' && <small className="bc-tpl">{vendedor} (humano)</small>}{m.de === 'agente' && <small className="bc-tpl">Agente NEXO</small>}<Txt t={m.texto} /><span className="bc-meta">{m.hora}{m.de !== 'contato' ? ' ✓✓' : ''}</span></div>)
            : <div className="bc-tool">Quando {c.nome.split(' ')[0]} responder, a janela de 24 h abre e o agente segue em texto livre (até {LIMITES.waLivre.toLocaleString('pt-BR')} caracteres): simula consórcio, gera proposta, agenda reunião, registra opt-out ou passa ao vendedor. Rode a simulação para ver a conversa.</div>}
        </div>
        <div className="bc-ph-in">{c.telefone && c.whatsappOptIn ? `Para ${c.telefone}` : 'Este contato não tem opt-in: o passo é pulado'}</div>
      </div>);
    case 'rcs': return (
      <div className="bc-phone rcs">
        <div className="bc-ph-top"><span className="bc-av" style={{ background: '#1B5E3B' }}>N</span><div><b>NEXO Crédito Agro <span className="bc-ver">✔ verificado</span></b><small>RCS Business Messaging</small></div></div>
        <div className="bc-ph-body">
          {pf.rcs ? (<>
            <div className="bc-card">
              <div className="bc-card-img">🌾 {c.cultura ?? 'Lavoura'} · {c.municipio ?? ''}</div>
              <div className="bc-card-t">{f(passo.titulo)}</div>
              <div className="bc-card-d"><Txt t={f(passo.texto)} /></div>
            </div>
            <div className="row" style={{ gap: 6, marginTop: 8 }}>{botoes(passo.botoes).map((b) => <span key={b} className="bc-sug">{b}</span>)}</div>
          </>) : (<>
            <div className="bc-chip">Aparelho sem RCS: fallback SMS</div>
            <div className="bc-b out sms"><Txt t={f(`${passo.titulo ?? ''}: ${passo.texto}`).slice(0, LIMITES.smsFallback - 22) + '… nexo.ag/s/x7'} /></div>
          </>)}
        </div>
        <div className="bc-ph-in">{c.telefone ? `Para ${c.telefone}` : 'Sem telefone: o passo é pulado'}</div>
      </div>);
    case 'email': return (
      <div className="bc-mail">
        <div className="bc-mail-h"><div><b>{vendedor} · NEXO</b> <span className="note">&lt;contato@nexo.ag&gt;</span></div><div className="note">para {c.email ?? '(sem e-mail: passo pulado)'}</div><div className="bc-mail-s">{f(passo.assunto)}</div></div>
        <div className="bc-mail-b"><Txt t={f(passo.texto)} /></div>
        <div className="bc-mail-f">NEXO Agro Intelligence · você recebe este e-mail porque {empresa} atua no agro em {c.municipio ?? 'sua região'}. <u>Descadastrar</u> · <u>Preferências</u></div>
      </div>);
    case 'li_post': return (
      <div className="bc-li">
        <div className="bc-li-h"><span className="bc-av sq">N</span><div><b>NEXO Agro Intelligence</b><small>2.418 seguidores · agora · 🌐</small></div></div>
        <div className="bc-li-t"><Txt t={f(passo.texto)} /></div>
        <div className="bc-li-img">Estudo Agro-Sense · risco da carteira rural por município</div>
        <div className="bc-li-a"><span>👍 Gostei</span><span>💬 Comentar</span><span>🔁 Compartilhar</span><span>➤ Enviar</span></div>
      </div>);
    case 'li_comentario': return (
      <div className="bc-li">
        {pf.postRecente ? (<>
          <div className="bc-li-h"><span className="bc-av">{ini(c.nome)}</span><div><b>{c.nome}</b><small>{c.cargo ?? 'Produtor rural'} na {empresa} · 3 d</small></div></div>
          <div className="bc-li-t">Fechamos o plantio de {c.cultura?.toLowerCase() ?? 'soja'} em {c.municipio ?? 'nossa região'} com chuva irregular no início. Equipe segurou firme. 🚜🌱</div>
          <div className="bc-li-a"><span>👍 84</span><span>💬 12 comentários</span></div>
          <div className="bc-li-c"><span className="bc-av sm">{ini(vendedor)}</span><div><b>{vendedor}</b><small>Consultor de crédito agro · NEXO</small><p><Txt t={f(passo.texto)} /></p></div></div>
        </>) : <p className="muted">{c.nome} não tem post recente no LinkedIn (estimado): o passo é pulado para este contato.</p>}
      </div>);
    case 'li_convite': { const nota = f(passo.texto); return (
      <div className="bc-li">
        <div className="bc-li-h"><span className="bc-av">{ini(vendedor)}</span><div><b>{vendedor}</b><small>Consultor de crédito agro · NEXO</small></div></div>
        <div className="bc-inv">
          <div className="note">Convite para {c.nome} · {pf.linkedin ? `${pf.grau}º grau` : 'perfil não encontrado'}</div>
          <p><Txt t={nota} /></p>
          <div className={`bc-cont ${nota.length > 300 ? 'rD' : ''}`}>{nota.length}/300</div>
          <div className="row" style={{ gap: 8 }}><span className="bc-li-btn ghost">Ignorar</span><span className="bc-li-btn">Aceitar</span></div>
        </div>
      </div>); }
    case 'li_messenger': return (
      <div className="bc-li msg">
        <div className="bc-li-h"><span className="bc-av">{ini(c.nome)}</span><div><b>{c.nome}</b><small>{pf.grau === 1 ? 'Conexão de 1º grau' : 'Ainda não é conexão: só recebe depois de aceitar o convite'}</small></div></div>
        <div className="bc-ph-body li"><div className="bc-chip">Hoje</div><div className="bc-b out li"><Txt t={f(passo.texto)} /><span className="bc-meta">10:04</span></div></div>
        <div className="bc-ph-in">Escreva uma mensagem…</div>
      </div>);
    case 'li_inmail': return (
      <div className="bc-li">
        <div className="bc-li-h"><span className="bc-av">{ini(vendedor)}</span><div><b>{vendedor}</b><small>InMail · Sales Navigator</small></div><span className="pill" style={{ marginLeft: 'auto' }}>InMail</span></div>
        <div className="bc-mail-s" style={{ padding: '0 14px' }}>{f(passo.assunto)}</div>
        <div className="bc-li-t"><Txt t={f(passo.texto)} /></div>
        <div className="row" style={{ gap: 8, padding: '0 14px 14px' }}><span className="bc-li-btn">Interessado</span><span className="bc-li-btn ghost">Talvez depois</span><span className="bc-li-btn ghost">Não, obrigado</span></div>
      </div>);
  }
}
