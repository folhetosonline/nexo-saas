'use client';
import { useEffect, useRef, useState } from 'react';
import { MIDIAS, midiaDe, preencher, type Card, type Contato, type Passo } from '@/lib/broadcast/canais';
import { linkDe, textoSms } from '@/lib/broadcast/envio';
import type { Fala } from '@/lib/broadcast/agente';
import { perfilSimulado, type Msg } from '@/lib/broadcast/simulacao';

const ini = (s: string) => s.replace(' (exemplo)', '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const Txt = ({ t }: { t: string }) => <>{t.split('\n').map((l, i) => <span key={i}>{l}<br /></span>)}</>;
const botoes = (b?: string) => (b ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

/** Prévia fiel de cada canal, com as variáveis preenchidas para o contato escolhido. */
export function Preview({ passo, c, vendedor, conversa, diretrizes = '' }: { passo: Passo; c: Contato; vendedor: string; conversa: Msg[] | null; diretrizes?: string }) {
  const [site, setSite] = useState('');
  useEffect(() => setSite(window.location.origin), []);
  const f = (t?: string) => preencher(t ?? '', c, vendedor);
  const link = linkDe(passo), comMidia = passo.formato === 'midia' || passo.formato === 'foto';
  const pf = perfilSimulado(c), empresa = c.empresa.replace(' (exemplo)', '');
  const [rcsPara, setRcsPara] = useState<string | null>(null), temRcs = pf.rcs || rcsPara === c.id;
  switch (passo.canal) {
    case 'whatsapp': return (
      <div className="bc-phone wa">
        <div className="bc-ph-top"><span className="bc-av" style={{ background: '#0F7B6C' }}>N</span><div><b>NEXO Crédito Agro ✓</b><small>conta comercial oficial</small></div></div>
        <Conversa diretrizes={diretrizes} key={`${passo.id}|${c.id}`} canal="whatsapp" c={c} vendedor={vendedor} seed={conversa}
          abertura={(enviar) => (<>
            <div className="bc-chip">Hoje</div>
            {passo.formato === 'carrossel' ? (<>
              <div className="bc-b out"><small className="bc-tpl">Template · Marketing · carrossel</small><Txt t={f(passo.texto)} /><span className="bc-meta">09:12 ✓✓</span></div>
              <Carrossel cards={passo.cards ?? []} f={f} wa enviar={enviar} />
            </>) : (<>
              <div className={`bc-b out ${comMidia ? 'media' : ''}`}>
                {passo.formato === 'midia' ? <Video id={passo.midia} /> : passo.formato === 'foto' ? <Foto id={passo.midia} /> : null}
                <small className="bc-tpl">Template · Marketing{passo.formato === 'midia' ? ' · vídeo no cabeçalho' : passo.formato === 'foto' ? ' · foto no cabeçalho' : ''}</small><Txt t={f(passo.texto)} />
                <small className="bc-foot">NEXO · responda PARE para não receber</small><span className="bc-meta">09:12 ✓✓</span>
              </div>
              {link && <a className="bc-qr" href={link.url} target="_blank" rel="noreferrer">↗ {link.texto}</a>}
              {botoes(passo.botoes).map((b) => <button key={b} className="bc-qr" onClick={() => enviar(b)}>↩ {b}</button>)}
            </>)}
          </>)}
          rodape={c.telefone && c.whatsappOptIn ? undefined : 'Contato sem opt-in: na régua real este passo é pulado. Aqui você pode testar a conversa mesmo assim.'} />
      </div>);
    case 'rcs': return (
      <div className="bc-phone rcs">
        <div className="bc-ph-top"><span className="bc-av" style={{ background: '#1B5E3B' }}>N</span><div><b>NEXO Crédito Agro <span className="bc-ver">✔ verificado</span></b><small>RCS Business Messaging</small></div></div>
        {temRcs ? (
          <Conversa diretrizes={diretrizes} key={`${passo.id}|${c.id}`} canal="rcs" c={c} vendedor={vendedor} seed={null}
            rodape={pf.rcs ? undefined : 'Este aparelho não tem RCS: na régua real ele recebe o SMS. Prévia de como seria num aparelho com RCS.'}
            abertura={(enviar) => passo.formato === 'carrossel' ? <Carrossel cards={passo.cards ?? []} f={f} enviar={enviar} /> : (<>
              <div className="bc-card">
                {passo.formato === 'midia' ? <Video id={passo.midia} /> : passo.formato === 'foto' ? <Foto id={passo.midia} /> : <div className="bc-card-img">🌾 {c.cultura ?? 'Lavoura'} · {c.municipio ?? ''}</div>}
                <div className="bc-card-t">{f(passo.titulo)}</div>
                <div className="bc-card-d"><Txt t={f(passo.texto)} /></div>
              </div>
              <div className="row" style={{ gap: 6 }}>{link && <a className="bc-sug" href={link.url} target="_blank" rel="noreferrer">↗ {link.texto}</a>}{botoes(passo.botoes).map((b) => <button key={b} className="bc-sug" onClick={() => enviar(b)}>{b}</button>)}</div>
            </>)} />
        ) : (<>
          <div className="bc-ph-body">
            <div className="bc-chip">Aparelho sem RCS: fallback SMS</div>
            <div className="bc-b out sms"><Txt t={textoSms(passo, site, f)} /></div>
          </div>
          <div className="bc-ph-in">{c.telefone ? `Para ${c.telefone} · sem conversa rica no SMS` : 'Sem telefone: o passo é pulado'}
            {' '}<button type="button" className="bc-link" onClick={() => setRcsPara(c.id)}>ver num aparelho com RCS</button></div>
        </>)}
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
        <div className="bc-li-h"><span className="bc-av">{ini(c.nome)}</span><div><b>{c.nome}</b><small>{pf.grau === 1 ? 'Conexão de 1º grau' : 'Ainda não é conexão: na régua real só recebe depois de aceitar o convite'}</small></div></div>
        <Conversa diretrizes={diretrizes} key={`${passo.id}|${c.id}`} canal="li_messenger" c={c} vendedor={vendedor} seed={null} li
          abertura={() => (<><div className="bc-chip">Hoje</div><div className="bc-b out li"><Txt t={f(passo.texto)} /><span className="bc-meta">10:04</span></div></>)} />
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

function Video({ id }: { id?: string }) {
  const src = midiaDe(id, 'video'), m = id ? MIDIAS[id] : undefined;
  if (!src) return <div className="bc-card-img">Escolha um vídeo</div>;
  return <video key={src} className="bc-video" src={src} poster={m?.poster} autoPlay muted loop playsInline aria-label={`Vídeo: ${m?.nome ?? 'enviado por você'}`} />;
}
function Foto({ id }: { id?: string }) {
  const src = midiaDe(id, 'foto');
  if (!src) return <div className="bc-card-img">Escolha uma foto</div>;
  return <img className="bc-video" src={src} alt={`Foto: ${(id && MIDIAS[id]?.nome) || 'enviada por você'}`} />;
}

function Carrossel({ cards, f, wa = false, enviar }: { cards: Card[]; f: (t?: string) => string; wa?: boolean; enviar: (t: string) => void }) {
  return (
    <div className={`bc-car ${wa ? 'wa' : ''}`} role="list" aria-label="Carrossel">
      {cards.map((cd, i) => (
        <div key={i} className="bc-car-card" role="listitem">
          <Video id={cd.midia} />
          {cd.titulo && !wa && <div className="bc-card-t">{f(cd.titulo)}</div>}
          <div className="bc-card-d"><Txt t={f(cd.texto)} /></div>
          <div className="bc-car-bts">{botoes(cd.botoes).map((b) => <button key={b} className={wa ? 'bc-car-wa' : 'bc-sug'} onClick={() => enviar(b)}>{wa ? '↩ ' : ''}{b}</button>)}</div>
        </div>))}
    </div>
  );
}

type Linha = Fala & { hora: string };
const agora = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Conversa interativa no celular: você escreve como o contato e o agente (IA, ou regras sem chave) responde. Nada é enviado. */
function Conversa({ diretrizes, canal, c, vendedor, seed, abertura, rodape, li = false }: { diretrizes: string; canal: 'whatsapp' | 'rcs' | 'li_messenger'; c: Contato; vendedor: string; seed: Msg[] | null; abertura: (enviar: (t: string) => void) => React.ReactNode; rodape?: string; li?: boolean }) {
  const [msgs, setMsgs] = useState<Linha[]>(() => (seed ?? []).map((m) => ({ de: m.de, texto: m.texto, hora: m.hora })));
  const [txt, setTxt] = useState(''), [ocupado, setOcupado] = useState(false), [fim, setFim] = useState(false), [fonte, setFonte] = useState<string | null>(null);
  const corpo = useRef<HTMLDivElement>(null);
  useEffect(() => { corpo.current?.scrollTo({ top: corpo.current.scrollHeight, behavior: 'smooth' }); }, [msgs, ocupado]);
  const enviar = async (t: string) => {
    const texto = t.trim(); if (!texto || ocupado) return;
    const hist = [...msgs, { de: 'contato' as const, texto, hora: agora() }];
    setMsgs(hist); setTxt(''); setOcupado(true);
    try {
      const r = await fetch('/api/broadcast/agente', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ canal, contato: c, vendedor, diretrizes, historico: hist.map(({ de, texto: x }) => ({ de, texto: x })) }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `erro ${r.status}`);
      setMsgs((m) => [...m, ...(j.msgs as Fala[]).map((x) => ({ ...x, hora: agora() }))]); setFim(!!j.encerrado);
      setFonte(j.fonte === 'claude' ? 'IA (Claude)' : `agente por regras${j.erro ? ' · IA indisponível' : ''}`);
    } catch {
      setMsgs((m) => [...m, { de: 'ferramenta', texto: 'Sem servidor nesta prévia: abra a aba Broadcast no app para o agente responder.', hora: agora() }]);
    } finally { setOcupado(false); }
  };
  return (<>
    <div ref={corpo} className={`bc-ph-body ${li ? 'li' : ''}`}>
      {abertura(enviar)}
      {msgs.map((m, i) => m.de === 'ferramenta'
        ? <div key={i} className="bc-tool">⚙ {m.texto}</div>
        : <div key={i} className={`bc-b ${m.de === 'contato' ? 'in' : 'out'} ${m.de === 'humano' ? 'hum' : ''} ${li && m.de !== 'contato' ? 'li' : ''}`}>{m.de === 'agente' && !li && <small className="bc-tpl">Agente NEXO</small>}{m.de === 'humano' && <small className="bc-tpl">{vendedor} (humano)</small>}<Txt t={m.texto} /><span className="bc-meta">{m.hora}{m.de !== 'contato' && canal === 'whatsapp' ? ' ✓✓' : ''}</span></div>)}
      {ocupado && <div className="bc-b out bc-dig" aria-label="Agente digitando"><span /><span /><span /></div>}
    </div>
    {rodape && <div className="bc-ph-note">{rodape}</div>}
    <form className="bc-ph-form" onSubmit={(e) => { e.preventDefault(); enviar(txt); }}>
      <input value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={fim ? 'Conversa encerrada pelo agente' : `Responda como ${c.nome.split(' ')[0]}…`} disabled={ocupado || fim} aria-label="Responder como o contato" />
      <button type="submit" disabled={ocupado || fim || !txt.trim()} aria-label="Enviar">➤</button>
    </form>
    <div className="bc-ph-meta">{fonte ? `Respondido por: ${fonte}` : 'Toque nos botões ou escreva como o contato'} · <button type="button" className="bc-link" onClick={() => { setMsgs([]); setFim(false); setFonte(null); }}>recomeçar</button></div>
  </>);
}
