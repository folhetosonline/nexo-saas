'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Retorno, lerJson } from './retorno';
import type { Contato, Passo } from '@/lib/broadcast/canais';
import { RCS_REAL, errosEnvioReal, linkDe } from '@/lib/broadcast/envio';
import { brl } from '@/lib/broadcast/rotas';
import type { Destinatario } from '@/lib/broadcast/teste';

type Estado = {
  configurado: boolean; appUrl: boolean; remetenteRcs?: boolean | null; tarifa?: number | null; podeEnviar: boolean; testes: string[];
  elegiveis: { id: string; nome: string; empresa: string; para: string }[];
  ultimos: { id: string; para: string; teste: boolean; status: string; canal: string | null; erro: string | null; quando: string }[];
};
const ST: Record<string, [string, string]> = {
  enviando: ['enviando', 'neutro'], accepted: ['na fila', 'neutro'], queued: ['na fila', 'neutro'], sending: ['enviando', 'neutro'], sent: ['enviada', 'rC'],
  delivered: ['entregue', 'ok'], read: ['lida', 'ok'], undelivered: ['não entregue', 'rD'], failed: ['falhou', 'rD'], erro: ['erro', 'rD'],
};
const hora = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Disparo real do passo de RCS pela Twilio: teste para os números cadastrados ou envio para contatos com opt-in. */
export function EnvioReal({ digitados, passo, alvo, vendedor, podeEnviar, bloqueado, api = '/api/broadcast/rcs', nome = 'Twilio', ancora = 'twilio', tarifa }: { digitados: Destinatario[] | null; passo: Passo; alvo: Contato[]; vendedor: string; podeEnviar: boolean; bloqueado: boolean; api?: string; nome?: string; ancora?: string; tarifa?: number | null }) {
  const [st, setSt] = useState<Estado | null>(null), [erroCarga, setErroCarga] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [confirmando, setConfirmando] = useState(false), [numTeste, setNumTeste] = useState('');
  const carregar = useCallback(async () => {
    try { const r = await fetch(api, { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); setSt(await r.json()); setErroCarga(null); }
    catch (e) { setErroCarga(e instanceof Error ? e.message : String(e)); }
  }, [api]);
  useEffect(() => { setSt(null); carregar(); }, [carregar]);

  const idsAlvo = useMemo(() => new Set(alvo.map((c) => c.id)), [alvo]);
  const destino = (st?.elegiveis ?? []).filter((x) => idsAlvo.has(x.id)).slice(0, RCS_REAL.lote);
  const errosReal = errosEnvioReal(passo);
  // canal real das últimas entregas: se tudo saiu por SMS, o vídeo e os botões não chegaram
  const comCanal = (st?.ultimos ?? []).filter((m) => m.canal), soSms = comCanal.length > 0 && comCanal.every((m) => m.canal === 'sms');
  const temVideo = passo.formato === 'midia' || passo.formato === 'carrossel';
  const motivo = (modo: 'teste' | 'contatos') => !podeEnviar ? 'Seu perfil só visualiza. Disparo real é para administradores e SDRs.' : !st?.configurado ? `${nome} ainda não conectada ou desligada. Veja Integrações.` : bloqueado ? 'Corrija os avisos do passo acima antes de enviar.' : errosReal.length ? errosReal[0] : modo === 'teste' && digitados ? (digitados.length ? null : 'Digite o nome e o celular no quadro Público, em “Teste sem a base”.') : modo === 'teste' && !numTeste.trim() && !st.testes.length ? 'Digite o celular para o teste (com DDD).' : null;
  const clicar = (modo: 'teste' | 'contatos', depois: () => void) => { const m = motivo(modo); if (m) setMsg({ ok: false, t: m }); else depois(); };

  const enviar = async (modo: 'teste' | 'contatos') => {
    setOcupado(true); setMsg(null);
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passo, modo, vendedor, ...(modo === 'teste' ? (digitados ? { destinatarios: digitados } : { numeroTeste: numTeste.trim() || undefined }) : {}), confirmar: modo === 'contatos', contatoIds: modo === 'contatos' ? destino.map((x) => x.id) : undefined }) });
      const j = await lerJson(r);
      if (!r.ok) setMsg({ ok: false, t: j.error ?? `Erro ${r.status}` });
      else { const falhas = (j.resultado as { status: string; erro?: string; para: string }[]).filter((x) => x.status === 'erro');
        setMsg({ ok: !falhas.length, t: `${j.enviados} mensagem(ns) aceita(s) pela ${nome}.${falhas.length ? ` ${falhas.length} com erro: ${falhas.map((f) => `${f.para} (${f.erro})`).join('; ')}` : ' Acompanhe abaixo se chegou por RCS ou SMS.'}` }); }
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); }
    setOcupado(false); setConfirmando(false); carregar();
  };

  return (
    <div className="bc-real">
      <h3>Envio real ({nome})</h3>
      {erroCarga && <p className="rD note">Não deu para ler o estado do envio: {erroCarga}</p>}
      {!st && !erroCarga && <p className="muted note">Carregando…</p>}
      {st && !st.configurado && <p className="note">{nome} ainda não conectada ou desligada. Veja em <a href={`/integracoes#${ancora}`}>Integrações</a>.</p>}
      {st?.configurado && (<>
        <p className="note">{st.remetenteRcs === false ? '' : `Sai como card RCS com remetente verificado; sem RCS no aparelho, a ${nome} manda SMS de até ${RCS_REAL.smsMax} caracteres. `}Toda mensagem leva “{RCS_REAL.optout}”.</p>
        {(st.remetenteRcs === false || (st.remetenteRcs == null && soSms)) && <p className="rC note">⚠ {st.remetenteRcs === false ? `A ${nome} está sem remetente RCS aprovado` : `Os últimos envios pela ${nome} chegaram por SMS`}, então {temVideo || linkDe(passo) ? `${temVideo ? 'o vídeo' : 'a foto'} e os botões não aparecem: a pessoa recebe um SMS com o link` : 'o card e os botões não aparecem: a pessoa recebe só o SMS'}. Para sair como card, o remetente RCS precisa ser aprovado e vinculado na {nome}.</p>}
        {!podeEnviar && <p className="rC note">Seu perfil só visualiza. Disparo real é para administradores e SDRs.</p>}
        {errosReal.map((e) => <p key={e} className="rD note">✕ {e}</p>)}
        {digitados ? (<div className="f" style={{ marginTop: 6 }}><label>Teste sem a base</label>
          <button className="sm pri" disabled={ocupado} onClick={() => clicar('teste', () => enviar('teste'))}>{ocupado ? 'Enviando…' : `Enviar teste para ${digitados.length} número(s) digitado(s)`}</button>
          <p className="note" style={{ margin: '4px 0 0' }}>{digitados.length ? digitados.map((d) => d.nome || d.celular).join(', ') : 'Digite os nomes e celulares no quadro Público'}. Ninguém da base recebe.</p></div>) : (<>
        <div className="f" style={{ marginTop: 6 }}><label htmlFor="bc-numteste">Celular para o teste</label>
          <div className="row"><input id="bc-numteste" type="tel" inputMode="tel" value={numTeste} onChange={(e) => setNumTeste(e.target.value)} placeholder={st.testes.length ? `vazio = ${st.testes.join(', ')}` : '(65) 99999-0000'} style={{ flex: 1, minWidth: 160 }} />
            <button className="sm" disabled={ocupado} onClick={() => clicar('teste', () => enviar('teste'))}>{ocupado ? 'Enviando…' : 'Enviar teste'}</button></div>
          <p className="note" style={{ margin: '4px 0 0' }}>Digite qualquer celular seu (com DDD). Se deixar vazio, vai para os números de teste salvos em Integrações.</p></div>
        <p className="note" style={{ marginTop: 8 }}>{destino.length} contato(s) deste público têm celular com opt-in de SMS/RCS{destino.length === RCS_REAL.lote ? ` (máximo de ${RCS_REAL.lote} por disparo)` : ''}. Registre o opt-in na ficha de cada contato.</p>
        {(() => { const t = tarifa ?? st.tarifa ?? null; return <p className="note bc-custo"><b>Custo estimado:</b> {t == null ? `sem preço cadastrado (digite o do seu contrato em Integrações › ${nome})` : `${brl(t)} por disparo · ${brl(t * destino.length)} para ${destino.length} contato(s)`}</p>; })()}
        {destino.length > 0 && (!confirmando
          ? <button className="sm pri" disabled={ocupado} onClick={() => clicar('contatos', () => setConfirmando(true))}>Disparar para {destino.length} contato(s)</button>
          : <div className="bc-confirma" role="alertdialog" aria-label="Confirmar disparo">
              <p style={{ margin: '0 0 6px' }}>Enviar agora para {destino.length} celular(es) de verdade? Não dá para desfazer.</p>
              <p className="note" style={{ margin: '0 0 6px' }}>{destino.slice(0, 8).map((d) => `${d.nome} (${d.para})`).join(' · ')}{destino.length > 8 ? ` e mais ${destino.length - 8}` : ''}</p>
              <div className="row"><button className="sm pri" disabled={ocupado} onClick={() => clicar('contatos', () => enviar('contatos'))}>{ocupado ? 'Enviando…' : 'Sim, disparar'}</button><button className="sm" onClick={() => setConfirmando(false)} disabled={ocupado}>Cancelar</button></div>
            </div>)}
        </>)}
      </>)}
      <Retorno ocupado={ocupado} msg={msg} />
      {st && st.ultimos.length > 0 && (<>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}><b style={{ fontSize: 13 }}>Últimos envios</b><button className="sm" onClick={carregar}>Atualizar</button></div>
        <table style={{ marginTop: 4 }}><tbody>{st.ultimos.map((m) => { const [rot, cls] = ST[m.status] ?? [m.status, 'neutro']; return (
          <tr key={m.id}><td className="n">{hora(m.quando)}</td><td>{m.para}{m.teste ? ' · teste' : ''}</td><td>{m.canal === 'rcs' ? 'RCS' : m.canal === 'sms' ? 'SMS' : '—'}</td><td className={cls}>{rot}{m.erro ? ` · ${m.erro}` : ''}</td></tr>); })}</tbody></table>
      </>)}
    </div>
  );
}
