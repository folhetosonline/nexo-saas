'use client';
import { useState } from 'react';
import type { Passo } from '@/lib/broadcast/canais';
import { MAX_DIRETRIZES, MAX_TESTE, type Destinatario } from '@/lib/broadcast/teste';
import { Retorno, lerJson } from './retorno';

/** Teste sem a base: digita os nomes e celulares que vão receber e as diretrizes da mensagem. Ninguém vira contato no NEXO. */
export function TesteSemBase({ linhas, onLinhas, diretrizes, onDiretrizes, passo, podeEscrever, onTexto }: { linhas: Destinatario[]; onLinhas: (l: Destinatario[]) => void; diretrizes: string; onDiretrizes: (t: string) => void; passo: Passo | null; podeEscrever: boolean; onTexto: (t: Partial<Passo>) => void }) {
  const [ocupado, setOcupado] = useState(false), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [abertos, setAbertos] = useState(false);
  const up = (i: number, p: Partial<Destinatario>) => onLinhas(linhas.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const carrossel = passo?.formato === 'carrossel';
  const escrever = async () => {
    if (!passo) return setMsg({ ok: false, t: 'Escolha um passo da régua primeiro.' });
    if (!diretrizes.trim()) return setMsg({ ok: false, t: 'Escreva as diretrizes primeiro.' });
    setOcupado(true); setMsg(null);
    try {
      const r = await fetch('/api/broadcast/mensagem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passo, diretrizes }) }), j = await lerJson(r);
      if (!r.ok) setMsg({ ok: false, t: j.error ?? `Erro ${r.status}` });
      else { onTexto(j); setMsg({ ok: true, t: `Texto do passo D${passo.dia} escrito. Confira e ajuste antes de enviar.${passo.canal === 'whatsapp' ? ' No WhatsApp, este texto precisa virar um template aprovado.' : ''}` }); }
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); }
    setOcupado(false);
  };
  return (<>
    <p className="note" style={{ margin: '0 0 6px' }}>Digite quem vai receber o teste. Estas pessoas não entram na base. Use só números de quem autorizou.</p>
    <div className="bc-teste">{linhas.map((l, i) => (
      <div key={i}>
        <div className="row">
          <input value={l.nome} onChange={(e) => up(i, { nome: e.target.value })} placeholder="Nome" aria-label={`Nome ${i + 1}`} maxLength={80} />
          <input type="tel" inputMode="tel" value={l.celular} onChange={(e) => up(i, { celular: e.target.value })} placeholder="(65) 99999-0000" aria-label={`Celular ${i + 1}`} maxLength={30} />
          <button className="sm" onClick={() => onLinhas(linhas.length > 1 ? linhas.filter((_, j) => j !== i) : [{ nome: '', celular: '' }])} aria-label={`Remover ${l.nome || `linha ${i + 1}`}`}>Remover</button>
        </div>
        {abertos && <div className="row">
          <input value={l.empresa ?? ''} onChange={(e) => up(i, { empresa: e.target.value })} placeholder="Empresa" aria-label={`Empresa ${i + 1}`} maxLength={120} />
          <input value={l.municipio ?? ''} onChange={(e) => up(i, { municipio: e.target.value })} placeholder="Município" aria-label={`Município ${i + 1}`} maxLength={80} />
          <input value={l.uf ?? ''} onChange={(e) => up(i, { uf: e.target.value.toUpperCase() })} placeholder="UF" aria-label={`UF ${i + 1}`} maxLength={2} className="bc-uf" />
          <input value={l.cultura ?? ''} onChange={(e) => up(i, { cultura: e.target.value })} placeholder="Cultura" aria-label={`Cultura ${i + 1}`} maxLength={40} />
          <input type="number" min={0} value={l.areaHa ?? ''} onChange={(e) => up(i, { areaHa: e.target.value ? Number(e.target.value) : null })} placeholder="Área (ha)" aria-label={`Área em hectares ${i + 1}`} />
        </div>}
      </div>))}
    </div>
    <div className="row" style={{ marginTop: 6 }}>
      <button className="sm" disabled={linhas.length >= MAX_TESTE} onClick={() => onLinhas([...linhas, { nome: '', celular: '' }])}>+ Pessoa</button>
      <button className="sm" aria-expanded={abertos} onClick={() => setAbertos((v) => !v)}>{abertos ? 'Ocultar dados extras' : 'Empresa, município e cultura'}</button>
      <span className="note">até {MAX_TESTE} por teste</span>
    </div>
    <div className="f"><label htmlFor="bc-diretrizes">Diretrizes da mensagem e do agente</label>
      <textarea id="bc-diretrizes" rows={3} maxLength={MAX_DIRETRIZES} value={diretrizes} onChange={(e) => onDiretrizes(e.target.value)} placeholder="Exemplo: falar de colheitadeira, tom direto, convidar para uma conversa de 20 minutos, não citar preço." style={{ minHeight: 70 }} />
      <div className="row" style={{ marginTop: 6 }}><button className="sm" disabled={ocupado || !podeEscrever || carrossel} title={carrossel ? 'No carrossel, escreva o texto de cada card à mão' : undefined} onClick={escrever}>{ocupado ? 'Escrevendo…' : 'Escrever o texto do passo'}</button>
        <span className="note">{carrossel ? 'No carrossel, escreva o texto de cada card à mão.' : 'O agente da prévia também segue estas diretrizes.'}</span></div></div>
    <Retorno msg={msg} />
  </>);
}
