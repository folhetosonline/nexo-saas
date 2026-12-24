'use client';
import { useEffect, useRef, useState } from 'react';
import { midiaDe } from '@/lib/broadcast/canais';
import { CORES, MAX_PRODUTOS, lerOfertas, type Conteudo, type Produto } from '@/lib/encarte/regras';
import { MUDOU, subir, useMidias } from '../../broadcast/escolher-midia';
import { salvarEncarte } from '../actions';

const NOMES_COR: Record<string, string> = { '#C8102E': 'Vermelho', '#0B6B3A': 'Verde', '#0A4DA2': 'Azul', '#E06A00': 'Laranja', '#6A2C91': 'Roxo', '#1F2937': 'Grafite' };
const novoId = () => Math.random().toString(36).slice(2, 10);

function Enviar({ tipo, rotulo, onPronto, onErro }: { tipo: 'foto' | 'video'; rotulo: string; onPronto: (ref: string) => void; onErro: (m: string) => void }) {
  const arq = useRef<HTMLInputElement>(null), [pct, setPct] = useState<number | null>(null);
  const enviar = async (f?: File) => {
    if (!f) return;
    setPct(0);
    try { const m = await subir(f, tipo, setPct); window.dispatchEvent(new Event(MUDOU)); onPronto(m.ref); } catch (e) { onErro(e instanceof Error ? e.message : String(e)); }
    setPct(null);
  };
  return <><button type="button" className="sm" disabled={pct != null} onClick={() => arq.current?.click()}>{pct != null ? `Enviando ${pct}%` : rotulo}</button>
    <input ref={arq} type="file" hidden accept={tipo === 'video' ? 'video/mp4' : 'image/jpeg,image/png'} aria-label={rotulo} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ''; }} /></>;
}

export function Editor({ id, inicial, publicadoInicial, url, edita }: { id: string; inicial: Conteudo; publicadoInicial: boolean; url: string; edita: boolean }) {
  const [c, setC] = useState(inicial), [publicado, setPublicado] = useState(publicadoInicial), [lista, setLista] = useState(''), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [ocupado, setOcupado] = useState(false), [mudou, setMudou] = useState(false);
  const midias = useMidias().filter((m) => m.tipo === 'video');
  const up = (x: Partial<Conteudo>) => { setC((a) => ({ ...a, ...x })); setMudou(true); setMsg(null); }, cupom = (x: Partial<Conteudo['cupom']>) => up({ cupom: { ...c.cupom, ...x } });
  const produto = (pid: string, x: Partial<Produto>) => up({ produtos: c.produtos.map((p) => (p.id === pid ? { ...p, ...x } : p)) }), erro = (t: string) => setMsg({ ok: false, t });
  useEffect(() => { if (!mudou) return; const avisa = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', avisa); return () => window.removeEventListener('beforeunload', avisa); }, [mudou]);
  const colar = () => {
    const novas = lerOfertas(lista);
    if (!novas.length) return erro('Escreva uma oferta por linha, por exemplo: Café 500 g; 14,90; 18,90');
    const cabem = MAX_PRODUTOS - c.produtos.length; up({ produtos: [...c.produtos, ...novas.slice(0, cabem).map((p) => ({ ...p, id: novoId() }))] }); setLista('');
    setMsg(novas.length > cabem ? { ok: false, t: `Entraram ${cabem}. O limite é de ${MAX_PRODUTOS} ofertas.` } : { ok: true, t: `${novas.length} ofertas adicionadas. Salve para guardar.` });
  };
  const salvar = async (publicar?: boolean) => {
    setOcupado(true);
    try { const r = await salvarEncarte(id, c, publicar); setMsg({ ok: r.ok, t: r.msg }); if (r.ok) { setMudou(false); if (r.publicado != null) setPublicado(r.publicado); } } catch { erro('A conexão caiu. O que você escreveu continua na tela: tente salvar de novo.'); }
    setOcupado(false);
  };
  const campo = (k: 'nome' | 'marca' | 'titulo' | 'chamada', rotulo: string, max: number) => <div className="f"><label htmlFor={k}>{rotulo}</label><input id={k} value={c[k]} maxLength={max} onChange={(e) => up({ [k]: e.target.value })} /></div>;
  return (
    <fieldset disabled={!edita} style={{ border: 0, padding: 0, margin: 0 }} className="grid">
      <div className="card"><h2>1. Ofertas</h2>
        <div className="f"><label htmlFor="lista">Cole a lista, uma oferta por linha</label><textarea id="lista" value={lista} onChange={(e) => setLista(e.target.value)} placeholder={'Café torrado 500 g; 14,90; 18,90; mercearia\nPicanha R$ 69,90/kg'} /><span className="note">Nome; preço; preço anterior; categoria. Os dois últimos são opcionais.</span></div>
        <button type="button" onClick={colar} disabled={!lista.trim()}>Adicionar ofertas</button>
        {c.produtos.map((p, i) => <div key={p.id} className="oferta-linha"><div className="row" style={{ alignItems: 'end' }}>
          {p.foto && <img src={midiaDe(p.foto, 'foto') ?? ''} alt="" />}
          <div className="f" style={{ flex: 2 }}><label htmlFor={`n-${p.id}`}>Oferta {i + 1}</label><input id={`n-${p.id}`} value={p.nome} maxLength={80} onChange={(e) => produto(p.id, { nome: e.target.value })} /></div>
          <div className="f"><label htmlFor={`p-${p.id}`}>Preço</label><input id={`p-${p.id}`} value={p.preco} maxLength={40} onChange={(e) => produto(p.id, { preco: e.target.value })} /></div>
          <div className="f"><label htmlFor={`d-${p.id}`}>Preço anterior</label><input id={`d-${p.id}`} value={p.de ?? ''} maxLength={40} onChange={(e) => produto(p.id, { de: e.target.value || undefined })} /></div>
          <div className="f"><label htmlFor={`c-${p.id}`}>Categoria</label><input id={`c-${p.id}`} value={p.categoria ?? ''} maxLength={40} onChange={(e) => produto(p.id, { categoria: e.target.value || undefined })} /></div>
          {c.video && <div className="f" style={{ maxWidth: 120 }}><label htmlFor={`s-${p.id}`}>Segundo do vídeo</label><input id={`s-${p.id}`} type="number" min={0} max={600} value={p.aos ?? ''} onChange={(e) => produto(p.id, { aos: e.target.value ? Number(e.target.value) : undefined })} /></div>}</div>
          <div className="row" style={{ marginTop: 8 }}><Enviar tipo="foto" rotulo={p.foto ? 'Trocar foto' : 'Enviar foto'} onPronto={(foto) => produto(p.id, { foto })} onErro={erro} />{p.foto && <button type="button" className="sm" onClick={() => produto(p.id, { foto: undefined })}>Tirar foto</button>}
            <button type="button" className="sm" aria-label={`Remover ${p.nome}`} onClick={() => up({ produtos: c.produtos.filter((x) => x.id !== p.id) })}>Remover</button></div></div>)}
      </div>
      <div className="card"><h2>2. Aparência</h2>
        <div className="grid g2e">{campo('marca', 'Nome da loja', 60)}{campo('titulo', 'Título', 80)}</div>{campo('chamada', 'Frase de abertura', 200)}
        <div className="grid g2e"><div className="f"><label htmlFor="validade">Vale até</label><input id="validade" type="date" value={c.validade} onChange={(e) => up({ validade: e.target.value })} /></div>
          <div className="f"><label htmlFor="cor">Cor</label><select id="cor" value={c.cor} onChange={(e) => up({ cor: e.target.value })}>{CORES.map((x) => <option key={x} value={x}>{NOMES_COR[x]}</option>)}</select></div></div>
        <div className="f"><label htmlFor="video">Vídeo</label><div className="row"><select id="video" value={c.video ?? ''} style={{ flex: 1, minWidth: 160 }} onChange={(e) => up({ video: e.target.value || undefined })}><option value="">Montado sozinho com as ofertas</option>{midias.map((m) => <option key={m.ref} value={m.ref}>{m.nome}</option>)}{c.video && !midias.some((m) => m.ref === c.video) && <option value={c.video}>Vídeo enviado</option>}</select>
          <Enviar tipo="video" rotulo="Enviar meu vídeo" onPronto={(video) => up({ video })} onErro={erro} /></div></div>
        {campo('nome', 'Nome para achar na lista (o cliente não vê)', 80)}
        <div className="f"><label htmlFor="priv">Contato para privacidade (opcional)</label><input id="priv" value={c.privacidade ?? ''} maxLength={300} placeholder="Ex.: privacidade@sualoja.com.br" onChange={(e) => up({ privacidade: e.target.value || undefined })} /></div>
      </div>
      <div className="card"><h2>3. Cupom</h2>
        <label className="aceite"><input type="checkbox" checked={c.cupom.ligado} onChange={(e) => cupom({ ligado: e.target.checked })} /> Oferecer cupom no encarte</label>
        {c.cupom.ligado && <><div className="f"><label htmlFor="cp-perto">Para quem está perto da loja (vale só hoje)</label><input id="cp-perto" value={c.cupom.perto} maxLength={120} onChange={(e) => cupom({ perto: e.target.value })} /></div>
          <div className="f"><label htmlFor="cp-longe">Para quem está longe (vale até amanhã)</label><input id="cp-longe" value={c.cupom.longe} maxLength={120} onChange={(e) => cupom({ longe: e.target.value })} /></div>
          <div className="f"><label htmlFor="cp-padrao">Para quem não informa a localização (vale até o fim do encarte)</label><input id="cp-padrao" value={c.cupom.padrao} maxLength={120} onChange={(e) => cupom({ padrao: e.target.value })} /></div>
          <div className="f" style={{ maxWidth: 220 }}><label htmlFor="cp-raio">Perto quer dizer até quantos km</label><input id="cp-raio" type="number" min={0.1} max={50} step={0.1} value={c.cupom.raioKm} onChange={(e) => cupom({ raioKm: Number(e.target.value) })} /></div></>}
      </div>
      {edita && <div className="card row" style={{ position: 'sticky', bottom: 10, zIndex: 2 }}>
        {publicado ? <><button type="button" className="pri" disabled={ocupado} onClick={() => salvar()}>{ocupado ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={ocupado} onClick={() => salvar(false)}>Tirar do ar</button></>
          : <><button type="button" className="pri" disabled={ocupado} onClick={() => salvar(true)}>{ocupado ? 'Publicando' : 'Publicar'}</button><button type="button" disabled={ocupado} onClick={() => salvar()}>Salvar rascunho</button></>}
        <span role="status" className={msg ? (msg.ok ? 'ok' : 'rD') : 'muted'}>{msg ? <>{msg.t} {msg.ok && publicado && <a href={url} target="_blank" rel="noreferrer">Abrir</a>}</> : mudou ? 'Há mudanças por salvar.' : publicado ? 'No ar.' : 'Rascunho.'}</span></div>}
    </fieldset>
  );
}
