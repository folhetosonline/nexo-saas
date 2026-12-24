'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QUANDO } from '@/lib/consumo/regras';
import { desconto, lojaMaisPerto, rotaAte, type Conteudo, type Loja, type Oferta, type Produto } from '@/lib/encarte/regras';
import { Camera } from './camera';

export type Publico = Omit<Conteudo, 'nome'>;
type Cupom = { codigo: string; texto: string; validoAte: string; usado: boolean };
type Perto = { loja: Loja; km: number } | null;
const diaMes = (iso: string) => new Date(`${iso}T12:00:00-03:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });
const km = (v: number) => (v < 1 ? `${Math.round(v * 1000)} m` : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`);

/** Identificador da visita: só desta aba, sem cookie. */
function idDaVisita(slug: string) {
  const k = `encarte:${slug}`, novo = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)));
  try { const v = sessionStorage.getItem(k) ?? novo(); sessionStorage.setItem(k, v); return v; } catch { return novo(); }
}

export function Vivo({ slug, c, lojas, previa, vencido, exemplo, empresa }: { slug: string; c: Publico; lojas: Loja[]; previa: boolean; vencido: boolean; exemplo: boolean; empresa: string }) {
  const visita = useRef(''), api = `/api/encarte/${slug}`;
  const [aberto, setAberto] = useState<Produto | null>(null), [ra, setRa] = useState(false), [perto, setPerto] = useState<Perto>(null), [geo, setGeo] = useState<'' | 'lendo' | 'negada' | 'sem'>('');
  const [cupom, setCupom] = useState<Cupom | null>(null), [pedindo, setPedindo] = useState(false), [erroCupom, setErroCupom] = useState('');
  const enviar = useCallback((eventos: { tipo: string; alvo?: string; valor?: number }[]) => {
    if (previa || !visita.current) return;
    const corpo = JSON.stringify({ visita: visita.current, eventos });
    if (!navigator.sendBeacon?.(api, corpo)) fetch(api, { method: 'POST', body: corpo, keepalive: true }).catch(() => { /* a visita segue sem o registro */ });
  }, [api, previa]);
  useEffect(() => { visita.current = idDaVisita(slug); enviar([{ tipo: 'abertura' }]); }, [slug, enviar]);

  const ver = useCallback((p: Produto) => { setAberto(p); enviar([{ tipo: 'produto', alvo: p.id }]); }, [enviar]);
  const localizar = () => new Promise<Perto>((ok) => {
    if (!navigator.geolocation) { setGeo('sem'); return ok(null); }
    setGeo('lendo');
    navigator.geolocation.getCurrentPosition((g) => {
      const r = lojaMaisPerto({ lat: g.coords.latitude, lon: g.coords.longitude }, lojas); setPerto(r); setGeo(r ? '' : 'sem');
      if (r) enviar([{ tipo: 'loja', alvo: r.loja.id }]);
      ok(r);
    }, () => { setGeo('negada'); ok(null); }, { timeout: 12000, maximumAge: 300000 });
  });
  const comPosicao = lojas.some((l) => l.lat != null);
  const pegar = async (usarLocal: boolean) => {
    setErroCupom(''); setPedindo(true);
    const r = usarLocal ? perto ?? (await localizar()) : null, oferta: Oferta = r ? (r.km <= c.cupom.raioKm ? 'perto' : 'longe') : 'padrao';
    // localização negada não impede o cupom: entra a oferta que vale até o fim do encarte
    if (previa) { setCupom({ codigo: 'PREVIA', texto: c.cupom[oferta], validoAte: `${c.validade}T23:59:59-03:00`, usado: false }); setPedindo(false); return; }
    try {
      const x = await fetch(api, { method: 'POST', body: JSON.stringify({ visita: visita.current, cupom: oferta }) }), j = await x.json();
      if (x.ok) setCupom(j); else setErroCupom(j.error);
    } catch { setErroCupom('Sem conexão. Tente de novo.'); }
    setPedindo(false);
  };
  return (
    <main className="ev" style={{ '--cor': c.cor } as React.CSSProperties}>
      {(previa || vencido || exemplo) && <p className="ev-aviso" role="status">{previa ? 'Prévia. Os clientes só veem depois que você publicar.' : vencido ? `Este encarte valeu até ${diaMes(c.validade)}.` : 'Encarte de exemplo: loja, preços e cupom são fictícios.'}</p>}
      <header><p className="ev-marca">{c.marca}</p><h1>{c.titulo}</h1><p>{c.chamada}</p><p className="ev-vale">Ofertas até {diaMes(c.validade)}</p></header>
      {c.produtos.length > 0 && (c.video ? <Video c={c} ver={ver} enviar={enviar} pausado={!!aberto || ra} /> : <Historia c={c} ver={ver} enviar={enviar} pausado={!!aberto || ra} />)}
      <button className="ev-ra" onClick={() => { setRa(true); enviar([{ tipo: 'ra' }]); }} disabled={!c.produtos.length}><b>Ver em realidade aumentada</b><span>As ofertas aparecem ao seu redor, pela câmera</span></button>

      {c.cupom.ligado && !vencido && <section className="ev-cupom" aria-labelledby="cupom-t"><h2 id="cupom-t">Cupom para usar na loja</h2>
        {cupom ? <div role="status"><p className="ev-codigo">{cupom.codigo}</p><p><b>{cupom.texto}</b></p><p>{cupom.usado ? 'Este cupom já foi usado.' : `Mostre este código no caixa até ${new Date(cupom.validoAte).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' })}.`}</p></div>
          : <>{comPosicao && <><button className="ev-pri" disabled={pedindo} onClick={() => pegar(true)}>{pedindo ? 'Preparando seu cupom' : 'Pegar cupom da loja mais perto'}</button><p className="ev-nota">Usa a sua localização só aqui no celular, para escolher a melhor oferta.</p></>}
            <button className={comPosicao ? 'ev-sec' : 'ev-pri'} disabled={pedindo} onClick={() => pegar(false)}>{comPosicao ? 'Pegar cupom sem localização' : 'Pegar meu cupom'}</button></>}
        {erroCupom && <p role="alert" className="ev-erro">{erroCupom}</p>}</section>}

      {lojas.length > 0 && <section aria-labelledby="lojas-t"><h2 id="lojas-t">{perto ? 'A loja mais perto de você' : 'Nossas lojas'}</h2>
        {comPosicao && !perto && <button className="ev-sec" disabled={geo === 'lendo'} onClick={() => { localizar(); }}>{geo === 'lendo' ? 'Procurando' : 'Achar a mais perto'}</button>}
        {geo === 'negada' && <p className="ev-nota">A localização está desligada para este site. Escolha a loja na lista.</p>}
        {geo === 'sem' && <p className="ev-nota">Não foi possível calcular a distância. Escolha a loja na lista.</p>}
        <ul className="ev-lojas">{[...lojas].sort((a, b) => Number(b.id === perto?.loja.id) - Number(a.id === perto?.loja.id)).map((l) => <li key={l.id}><span><b>{l.nome}</b>{l.id === perto?.loja.id && <em>a {km(perto.km)}</em>}<br />{l.endereco}</span><a href={rotaAte(l)} target="_blank" rel="noreferrer" onClick={() => enviar([{ tipo: 'rota', alvo: l.id }])} aria-label={`Como chegar: ${l.nome}`}>Como chegar</a></li>)}</ul></section>}

      <section aria-labelledby="of-t"><h2 id="of-t">Todas as ofertas</h2><div className="ev-grade">{c.produtos.map((p) => <button key={p.id} onClick={() => ver(p)}><Arte p={p} /><b>{p.nome}</b>{p.de && <s>{p.de}</s>}<strong>{p.preco}</strong></button>)}</div></section>

      {!vencido && <Cadastro api={api} visita={visita} previa={previa} empresa={empresa} />}
      <footer><p>{empresa} registra as visitas, o tempo assistido e os toques neste encarte sem identificar você. Seu nome e contatos só são guardados se você preencher o cadastro.{c.privacidade ? ` Privacidade: ${c.privacidade}` : ''}</p><p>Feito com NEXO Encarte Vivo</p></footer>
      {aberto && <Ficha p={aberto} fechar={() => setAberto(null)} />}
      {ra && <Camera c={c} fechar={() => setRa(false)} tocar={(p) => enviar([{ tipo: 'produto', alvo: p.id }])} />}
    </main>
  );
}

/** Foto da oferta; sem foto, o desconto (ou a inicial do produto) na cor da loja. */
export function Arte({ p }: { p: Produto }) {
  const d = desconto(p);
  return p.foto ? <img className="ev-arte" src={p.foto} alt="" loading="lazy" /> : <span className="ev-arte ev-letra" aria-hidden>{d ? <span><small>menos</small>{d}%</span> : p.nome.trim()[0]?.toUpperCase()}</span>;
}
function Ficha({ p, fechar }: { p: Produto; fechar: () => void }) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => { d.current?.showModal(); }, []);
  return <dialog ref={d} className="ev-ficha" aria-label={p.nome} onClose={fechar} onClick={(e) => { if (e.target === d.current) d.current?.close(); }}><div><Arte p={p} /><h2>{p.nome}</h2>{p.de && <p>De <s>{p.de}</s> por</p>}<p className="ev-preco">{p.preco}</p><button className="ev-pri" onClick={() => d.current?.close()}>Voltar às ofertas</button></div></dialog>;
}

/** Conta só o tempo com a página visível e o vídeo tocando; envia a cada 10 s e ao sair. */
function useTempo(tocando: boolean, enviar: (e: { tipo: string; valor: number }[]) => void) {
  const s = useRef(0), enviado = useRef(0);
  useEffect(() => {
    const manda = () => { if (s.current > enviado.current) { enviado.current = s.current; enviar([{ tipo: 'tempo', valor: s.current }]); } };
    const i = setInterval(() => { if (tocando && document.visibilityState === 'visible') { s.current++; if (s.current % 10 === 0) manda(); } }, 1000), sair = () => { if (document.visibilityState === 'hidden') manda(); };
    document.addEventListener('visibilitychange', sair); window.addEventListener('pagehide', manda);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', sair); window.removeEventListener('pagehide', manda); manda(); };
  }, [tocando, enviar]);
}
type Tela = { c: Publico; ver: (p: Produto) => void; enviar: (e: { tipo: string; alvo?: string; valor?: number }[]) => void; pausado: boolean };

const CENA = 4000;
/** Vídeo montado com as ofertas: uma cena por produto, com toque para abrir, avançar e pausar. */
function Historia({ c, ver, enviar, pausado }: Tela) {
  const [i, setI] = useState(0), [parado, setParado] = useState(false), total = Math.min(c.produtos.length, 12), p = c.produtos[i % total], anda = !parado && !pausado;
  useEffect(() => { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setParado(true); }, []);
  useEffect(() => { if (!anda || total < 2) return; const t = setTimeout(() => setI((x) => (x + 1) % total), CENA); return () => clearTimeout(t); }, [i, anda, total]);
  useTempo(anda, enviar);
  return <section className="ev-video" aria-label="Vídeo das ofertas" data-parado={!anda}>
    <div className="ev-barras" aria-hidden>{c.produtos.slice(0, total).map((x, k) => <i key={x.id} className={k < i ? 'foi' : k === i ? 'vai' : ''}><b key={`${i}-${k}`} /></i>)}</div>
    <button className="ev-cena" key={p.id} onClick={() => ver(p)} aria-label={`${p.nome}, ${p.preco}. Ver oferta`}><Arte p={p} /><span className="ev-cena-t"><span>{p.nome}</span>{p.de && <s>{p.de}</s>}<strong>{p.preco}</strong></span></button>
    <div className="ev-ctl"><button onClick={() => setI((i - 1 + total) % total)}>Anterior</button><button onClick={() => setParado(!parado)}>{parado ? 'Continuar' : 'Pausar'}</button><button onClick={() => setI((i + 1) % total)}>Próxima</button></div>
  </section>;
}
/** Vídeo da loja, com a oferta clicável no segundo marcado (sem marcação, elas se revezam durante o vídeo). */
function Video({ c, ver, enviar, pausado }: Tela) {
  const v = useRef<HTMLVideoElement>(null), [t, setT] = useState(0), [dur, setDur] = useState(0), [toca, setToca] = useState(false);
  const linha = useMemo(() => c.produtos.map((p, i) => ({ p, em: p.aos ?? (dur ? (i * dur) / c.produtos.length : 0) })).sort((a, b) => a.em - b.em), [c.produtos, dur]);
  const atual = [...linha].reverse().find((x) => x.em <= t) ?? linha[0];
  useEffect(() => { if (pausado) v.current?.pause(); }, [pausado]);
  useTempo(toca, enviar);
  return <section className="ev-video" aria-label="Vídeo das ofertas"><video ref={v} src={c.video} controls playsInline muted autoPlay loop onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} onPlay={() => setToca(true)} onPause={() => setToca(false)} />
    {atual && <button className="ev-agora" onClick={() => ver(atual.p)}><span>{atual.p.nome}</span><strong>{atual.p.preco}</strong></button>}</section>;
}

function Cadastro({ api, visita, previa, empresa }: { api: string; visita: React.RefObject<string>; previa: boolean; empresa: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [ocupado, setOcupado] = useState(false);
  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? '').trim();
    if (previa) return setMsg({ ok: true, t: 'Na prévia, o cadastro não é gravado.' });
    setOcupado(true);
    try {
      const r = await fetch(api, { method: 'POST', body: JSON.stringify({ visita: visita.current, cadastro: { nome: v('nome'), telefone: v('telefone'), email: v('email'), quer: v('quer'), ...(v('quando') ? { quando: v('quando') } : {}), whatsapp: f.has('whatsapp'), rcs: f.has('rcs'), emailOk: f.has('emailOk') } }) });
      setMsg(r.ok ? { ok: true, t: 'Pronto! Você vai receber as próximas ofertas.' } : { ok: false, t: (await r.json()).error });
    } catch { setMsg({ ok: false, t: 'Sem conexão. Tente de novo.' }); }
    setOcupado(false);
  };
  if (msg?.ok) return <section className="ev-cad"><h2 role="status">{msg.t}</h2><p>Para parar, responda PARE a qualquer mensagem.</p></section>;
  return <section className="ev-cad" aria-labelledby="cad-t"><h2 id="cad-t">Receba as próximas ofertas</h2><p>É opcional e não muda o seu cupom.</p>
    <form onSubmit={enviar}>
      <label>Nome<input name="nome" required minLength={2} maxLength={120} autoComplete="name" /></label>
      <label>Celular com DDD<input name="telefone" type="tel" inputMode="tel" autoComplete="tel-national" /></label>
      <label>E-mail<input name="email" type="email" autoComplete="email" /></label>
      <label>O que você está procurando? (opcional)<input name="quer" maxLength={300} /></label>
      <label>Para quando? (opcional)<select name="quando" defaultValue=""><option value="">Escolha</option>{QUANDO.filter(([k]) => ['agora', 'mes', 'trimestre', 'evento'].includes(k)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <fieldset><legend>Quero receber ofertas de {empresa} por</legend><label className="ev-op"><input type="checkbox" name="whatsapp" /> WhatsApp</label><label className="ev-op"><input type="checkbox" name="rcs" /> SMS e RCS</label><label className="ev-op"><input type="checkbox" name="emailOk" /> E-mail</label></fieldset>
      <p className="ev-nota">Tenho 18 anos ou mais e autorizo {empresa} a guardar estes dados e as ofertas que toquei para me enviar promoções. Posso sair quando quiser, respondendo PARE.</p>
      <button className="ev-pri" disabled={ocupado}>{ocupado ? 'Enviando' : 'Autorizar e receber'}</button>{msg && <p role="alert" className="ev-erro">{msg.t}</p>}
    </form></section>;
}
