'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Contato, Passo } from '@/lib/broadcast/canais';
import { RCS_REAL, errosEnvioReal } from '@/lib/broadcast/envio';

type Estado = {
  configurado: boolean; appUrl: boolean; podeEnviar: boolean; testes: string[];
  remetentes: { id: string; nome: string; principal: boolean; rcs: boolean; testes: string[] }[];
  elegiveis: { id: string; nome: string; empresa: string; para: string }[];
  ultimos: { id: string; para: string; teste: boolean; status: string; canal: string | null; erro: string | null; quando: string }[];
};
const ST: Record<string, [string, string]> = {
  enviando: ['enviando', 'neutro'], accepted: ['na fila', 'neutro'], queued: ['na fila', 'neutro'], sending: ['enviando', 'neutro'], sent: ['enviada', 'rC'],
  delivered: ['entregue', 'ok'], read: ['lida', 'ok'], undelivered: ['não entregue', 'rD'], failed: ['falhou', 'rD'], erro: ['erro', 'rD'],
};
const hora = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Disparo real do passo de RCS pela Twilio: teste para os números cadastrados ou envio para contatos com opt-in. */
export function EnvioReal({ passo, alvo, vendedor, podeEnviar, bloqueado }: { passo: Passo; alvo: Contato[]; vendedor: string; podeEnviar: boolean; bloqueado: boolean }) {
  const [st, setSt] = useState<Estado | null>(null), [erroCarga, setErroCarga] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [confirmando, setConfirmando] = useState(false), [rem, setRem] = useState(''), [numTeste, setNumTeste] = useState('');
  const carregar = useCallback(async () => {
    try { const r = await fetch('/api/broadcast/rcs', { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); setSt(await r.json()); setErroCarga(null); }
    catch (e) { setErroCarga(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const idsAlvo = useMemo(() => new Set(alvo.map((c) => c.id)), [alvo]);
  const destino = (st?.elegiveis ?? []).filter((x) => idsAlvo.has(x.id)).slice(0, RCS_REAL.lote);
  const errosReal = errosEnvioReal(passo);
  const testesDoRem = (st?.remetentes.find((r) => (rem ? r.id === rem : r.principal)) ?? st?.remetentes[0])?.testes ?? st?.testes ?? [];
  const travado = !podeEnviar || !st?.configurado || bloqueado || errosReal.length > 0 || ocupado;

  const enviar = async (modo: 'teste' | 'contatos') => {
    setOcupado(true); setMsg(null);
    try {
      const r = await fetch('/api/broadcast/rcs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passo, modo, vendedor, senderId: rem || undefined, numeroTeste: modo === 'teste' && numTeste.trim() ? numTeste.trim() : undefined, confirmar: modo === 'contatos', contatoIds: destino.map((x) => x.id) }) });
      const j = await r.json();
      if (!r.ok) setMsg({ ok: false, t: j.error ?? `Erro ${r.status}` });
      else { const falhas = (j.resultado as { status: string; erro?: string; para: string }[]).filter((x) => x.status === 'erro');
        setMsg({ ok: !falhas.length, t: `${j.enviados} mensagem(ns) aceita(s) pela Twilio.${falhas.length ? ` ${falhas.length} com erro: ${falhas.map((f) => `${f.para} (${f.erro})`).join('; ')}` : ' Acompanhe abaixo se chegou por RCS ou SMS.'}` }); }
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); }
    setOcupado(false); setConfirmando(false); carregar();
  };

  return (
    <div className="bc-real">
      <h3>Envio real (Twilio)</h3>
      {erroCarga && <p className="rD note">Não deu para ler o estado do envio: {erroCarga}</p>}
      {!st && !erroCarga && <p className="muted note">Carregando…</p>}
      {st && !st.configurado && <p className="note">Nenhum remetente cadastrado. Adicione um número em <a href="/integracoes#remetentes">Integrações › Remetentes</a>.</p>}
      {st?.configurado && (<>
        <p className="note">Sai como card RCS com remetente verificado; sem RCS no aparelho, a Twilio manda SMS de até {RCS_REAL.smsMax} caracteres. Toda mensagem leva “{RCS_REAL.optout}”.</p>
        {!podeEnviar && <p className="rC note">Seu perfil só visualiza. Disparo real é para administradores e SDRs.</p>}
        {errosReal.map((e) => <p key={e} className="rD note">✕ {e}</p>)}
        {st.remetentes.length > 1 && <div className="f"><label htmlFor="bc-rem">Enviar pelo remetente</label><select id="bc-rem" value={rem} onChange={(e) => setRem(e.target.value)}>{st.remetentes.map((r) => <option key={r.id} value={r.principal ? '' : r.id}>{r.nome}{r.principal ? ' (principal)' : ''}{r.rcs ? '' : ' · só SMS por enquanto'}</option>)}</select></div>}
        <div className="f" style={{ marginTop: 6 }}><label htmlFor="bc-numteste">Celular para o teste</label>
          <div className="row"><input id="bc-numteste" type="tel" inputMode="tel" value={numTeste} onChange={(e) => setNumTeste(e.target.value)} placeholder={testesDoRem.length ? `vazio = ${testesDoRem.join(', ')}` : '(65) 99999-0000'} style={{ flex: 1, minWidth: 160 }} />
            <button className="sm" disabled={travado || (!numTeste.trim() && !testesDoRem.length)} onClick={() => enviar('teste')}>Enviar teste</button></div>
          <p className="note" style={{ margin: '4px 0 0' }}>Digite qualquer celular seu (com DDD). Se deixar vazio, vai para os números de teste do remetente.</p></div>
        <p className="note" style={{ marginTop: 8 }}>{destino.length} contato(s) deste público têm celular com opt-in de SMS/RCS{destino.length === RCS_REAL.lote ? ` (máximo de ${RCS_REAL.lote} por disparo)` : ''}. Registre o opt-in na ficha de cada contato.</p>
        {destino.length > 0 && (!confirmando
          ? <button className="sm pri" disabled={travado} onClick={() => setConfirmando(true)}>Disparar para {destino.length} contato(s)</button>
          : <div className="bc-confirma" role="alertdialog" aria-label="Confirmar disparo">
              <p style={{ margin: '0 0 6px' }}>Enviar agora para {destino.length} celular(es) de verdade? Não dá para desfazer.</p>
              <p className="note" style={{ margin: '0 0 6px' }}>{destino.slice(0, 8).map((d) => `${d.nome} (${d.para})`).join(' · ')}{destino.length > 8 ? ` e mais ${destino.length - 8}` : ''}</p>
              <div className="row"><button className="sm pri" disabled={travado} onClick={() => enviar('contatos')}>{ocupado ? 'Enviando…' : 'Sim, disparar'}</button><button className="sm" onClick={() => setConfirmando(false)} disabled={ocupado}>Cancelar</button></div>
            </div>)}
      </>)}
      {msg && <p className={msg.ok ? 'ok note' : 'rD note'} role="status">{msg.t}</p>}
      {st && st.ultimos.length > 0 && (<>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}><b style={{ fontSize: 13 }}>Últimos envios</b><button className="sm" onClick={carregar}>Atualizar</button></div>
        <table style={{ marginTop: 4 }}><tbody>{st.ultimos.map((m) => { const [rot, cls] = ST[m.status] ?? [m.status, 'neutro']; return (
          <tr key={m.id}><td className="n">{hora(m.quando)}</td><td>{m.para}{m.teste ? ' · teste' : ''}</td><td>{m.canal === 'rcs' ? 'RCS' : m.canal === 'sms' ? 'SMS' : '—'}</td><td className={cls}>{rot}{m.erro ? ` · ${m.erro.slice(0, 80)}` : ''}</td></tr>); })}</tbody></table>
      </>)}
    </div>
  );
}
