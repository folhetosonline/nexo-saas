'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Contato, Passo } from '@/lib/broadcast/canais';
import { ROTAS, rotasDisponiveis, tarifaPorDisparo, type EstadoRota } from '@/lib/broadcast/rotas';
import type { Destinatario } from '@/lib/broadcast/teste';
import { EnvioReal } from './envio-real';
import { lerJson } from './retorno';

/** Lê as chaves liga/desliga das rotas e deixa o administrador mudar a chave sem sair do Broadcast. */
export function useRotas() {
  const [rotas, setRotas] = useState<EstadoRota[] | null>(null), [erro, setErro] = useState<string | null>(null);
  const [podeAlternar, setPode] = useState(false), [mudando, setMudando] = useState<string | null>(null), [erroChave, setErroChave] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/broadcast/rotas', { cache: 'no-store' }).then(async (r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); setRotas(j.rotas); setPode(!!j.podeAlternar); })
      .catch((e) => setErro(e instanceof Error ? e.message : String(e)));
  }, []);
  const mudar = useCallback(async (id: string, corpo: Record<string, unknown>) => {
    setMudando(id); setErroChave(null);
    try {
      const r = await fetch('/api/broadcast/rotas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }), j = await lerJson(r);
      if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
      setRotas(j.rotas);
    } catch (e) { setErroChave(e instanceof Error ? e.message : String(e)); }
    setMudando(null);
  }, []);
  const alternar = (rota: string, ligar: boolean) => mudar(rota, { rota, ligar }), trocarNumero = (numeroWa: 'teste' | 'nexo') => mudar('numero', { numeroWa });
  return { rotas, erro, chave: { podeAlternar, mudando, erroChave, alternar, trocarNumero } };
}

export function ChipsRotas({ rotas, canal, chave }: { rotas: EstadoRota[]; canal: 'rcs' | 'whatsapp'; chave: ReturnType<typeof useRotas>['chave'] }) {
  const num = rotas.find((r) => r.canal === canal && r.numeroWa)?.numeroWa, dourado = { borderColor: 'var(--gold)', color: 'var(--gold)' };
  return (<>
    <p className="note bc-rotas">Rotas de {canal === 'rcs' ? 'RCS' : 'WhatsApp'}: {rotas.filter((r) => r.canal === canal).map((r) => (
      <span key={r.id} className={`bc-rota ${r.ligada && r.configurada ? 'ok' : r.ligada ? 'rC' : 'muted'}`}>{r.ligada ? '●' : '○'} {r.nome} {r.ligada ? (r.aviso ?? (r.configurada ? 'ligada' : 'ligada, falta configurar')) : 'desligada'}
        {chave.podeAlternar && <> · <button type="button" className="bc-link" disabled={chave.mudando === r.id} onClick={() => chave.alternar(r.id, !r.ligada)} aria-label={`${r.ligada ? 'Desligar' : 'Ligar'} ${r.nome}`}>{chave.mudando === r.id ? 'mudando…' : r.ligada ? 'desligar' : 'ligar'}</button></>}</span>))}
      {' '}<a href="/integracoes#rotas">configurar</a></p>
    {num && <div className="row" role="group" aria-label="Número de envio do WhatsApp" style={{ gap: 6, marginBottom: 8 }}><span className="note">Enviar pelo:</span>
      {([['teste', 'Número de teste'], ['nexo', 'NEXO']] as const).map(([id, t]) => <button key={id} className="sm" aria-pressed={num.atual === id} style={num.atual === id ? dourado : undefined} disabled={!chave.podeAlternar || chave.mudando === 'numero' || (id === 'nexo' && !num.nexoPronto)} onClick={() => num.atual !== id && chave.trocarNumero(id)}>{num.atual === id ? '✓ ' : ''}{t}</button>)}
      {!num.nexoPronto && <span className="note">O número da NEXO ainda não está disponível. <a href="/integracoes#whatsapp">Cadastrar</a></span>}</div>}
    {chave.erroChave && <p className="rD note">Não deu para mudar a rota: {chave.erroChave}</p>}
  </>);
}

/** Envio real do passo de RCS pela rota escolhida (Twilio ou Vonage). Só aparecem as rotas ligadas e prontas. */
export function RotasRcs(props: { passo: Passo; alvo: Contato[]; vendedor: string; podeEnviar: boolean; bloqueado: boolean; digitados: Destinatario[] | null }) {
  const { rotas, erro, chave } = useRotas();
  const disp = rotas ? rotasDisponiveis(rotas, 'rcs') : [];
  const [sel, setSel] = useState<string | null>(null);
  if (erro) return <p className="rD note">Não deu para ler as rotas de envio: {erro}</p>;
  if (!rotas) return <p className="muted note">Carregando rotas…</p>;
  const atual = disp.find((r) => r.id === sel) ?? disp[0];
  return (
    <div className="bc-real">
      <ChipsRotas rotas={rotas} canal="rcs" chave={chave} />
      {!atual && <p className="note">Nenhuma rota de RCS ligada e pronta. Ligue a Twilio ou a Vonage em <a href="/integracoes#rotas">Integrações › Rotas de envio</a>.</p>}
      {disp.length > 1 && <div className="row" role="radiogroup" aria-label="Sair por">
        <span className="note">Sair por:</span>{disp.map((r) => <button key={r.id} role="radio" aria-checked={r.id === atual?.id} className={`sm ${r.id === atual?.id ? 'pri' : ''}`} onClick={() => setSel(r.id)}>{r.nome}</button>)}</div>}
      {atual && <EnvioReal key={atual.id} {...props} api={atual.api} nome={atual.nome} ancora={ROTAS[atual.id].ancora}
        tarifa={atual.id === 'twilio-rcs' ? tarifaPorDisparo('twilio-rcs', { rico: true }) : undefined} />}
    </div>
  );
}
