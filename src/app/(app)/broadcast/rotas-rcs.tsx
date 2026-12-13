'use client';
import { useEffect, useState } from 'react';
import type { Contato, Passo } from '@/lib/broadcast/canais';
import { ROTAS, rotasDisponiveis, tarifaPorDisparo, type EstadoRota } from '@/lib/broadcast/rotas';
import { EnvioReal } from './envio-real';

/** Lê as chaves liga/desliga das rotas (uma vez por página). */
export function useRotas() {
  const [rotas, setRotas] = useState<EstadoRota[] | null>(null), [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/broadcast/rotas', { cache: 'no-store' }).then(async (r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); setRotas((await r.json()).rotas); })
      .catch((e) => setErro(e instanceof Error ? e.message : String(e)));
  }, []);
  return { rotas, erro };
}

export function ChipsRotas({ rotas, canal }: { rotas: EstadoRota[]; canal: 'rcs' | 'whatsapp' }) {
  return (
    <p className="note bc-rotas">Rotas de {canal === 'rcs' ? 'RCS' : 'WhatsApp'}: {rotas.filter((r) => r.canal === canal).map((r) => (
      <span key={r.id} className={`bc-rota ${r.ligada && r.configurada ? 'ok' : r.ligada ? 'rC' : 'muted'}`}>{r.ligada ? '●' : '○'} {r.nome} {r.ligada ? (r.aviso ?? (r.configurada ? 'ligada' : 'ligada, falta configurar')) : 'desligada'}</span>))}
      {' '}<a href="/integracoes#rotas">ligar ou desligar</a></p>
  );
}

/** Envio real do passo de RCS pela rota escolhida (Twilio ou Vonage). Só aparecem as rotas ligadas e prontas. */
export function RotasRcs(props: { passo: Passo; alvo: Contato[]; vendedor: string; podeEnviar: boolean; bloqueado: boolean }) {
  const { rotas, erro } = useRotas();
  const disp = rotas ? rotasDisponiveis(rotas, 'rcs') : [];
  const [sel, setSel] = useState<string | null>(null);
  if (erro) return <p className="rD note">Não deu para ler as rotas de envio: {erro}</p>;
  if (!rotas) return <p className="muted note">Carregando rotas…</p>;
  const atual = disp.find((r) => r.id === sel) ?? disp[0];
  return (
    <div className="bc-real">
      <ChipsRotas rotas={rotas} canal="rcs" />
      {!atual && <p className="note">Nenhuma rota de RCS ligada e pronta. Ligue a Twilio ou a Vonage em <a href="/integracoes#rotas">Integrações › Rotas de envio</a>.</p>}
      {disp.length > 1 && <div className="row" role="radiogroup" aria-label="Sair por">
        <span className="note">Sair por:</span>{disp.map((r) => <button key={r.id} role="radio" aria-checked={r.id === atual?.id} className={`sm ${r.id === atual?.id ? 'pri' : ''}`} onClick={() => setSel(r.id)}>{r.nome}</button>)}</div>}
      {atual && <EnvioReal key={atual.id} {...props} api={atual.api} nome={atual.nome} ancora={ROTAS[atual.id].ancora}
        tarifa={atual.id === 'twilio-rcs' ? tarifaPorDisparo('twilio-rcs', { rico: true }) : undefined} />}
    </div>
  );
}
