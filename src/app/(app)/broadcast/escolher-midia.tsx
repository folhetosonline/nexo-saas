'use client';
import { useEffect, useRef, useState } from 'react';
import { MIDIAS, midiaDe } from '@/lib/broadcast/canais';
import { ARQUIVO, tipoDoArquivo } from '@/lib/broadcast/arquivo';
import { Retorno, lerJson } from './retorno';

export type Midia = { ref: string; nome: string; tipo: 'video' | 'foto' };
const API = '/api/broadcast/midia';
export const MUDOU = 'nexo:midias';

/** Fotos e vídeos enviados pela empresa. Todas as telas que usam a lista se atualizam juntas. */
export function useMidias() {
  const [midias, setMidias] = useState<Midia[]>([]);
  useEffect(() => {
    let vivo = true;
    const ler = () => { fetch(API, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (vivo && j) setMidias(j.midias); }).catch(() => { /* ficam só as mídias do NEXO */ }); };
    ler(); window.addEventListener(MUDOU, ler);
    return () => { vivo = false; window.removeEventListener(MUDOU, ler); };
  }, []);
  return midias;
}
/** Opções de um <select> de mídia: as do NEXO e as enviadas. */
export function OpcoesMidia({ tipo, midias, prefixo = '' }: { tipo: 'video' | 'foto'; midias: Midia[]; prefixo?: string }) {
  return (<>{Object.entries(MIDIAS).map(([id, m]) => <option key={id} value={prefixo + id}>{m.nome}{tipo === 'video' ? ` · ${m.dur} s` : ''}</option>)}
    {midias.filter((m) => m.tipo === tipo).map((m) => <option key={m.ref} value={prefixo + m.ref}>{m.nome}</option>)}</>);
}

/** Foto grande de celular vira JPEG de até 1600 px: chega mais rápido e cabe nos limites dos canais. */
async function reduzir(f: File): Promise<Blob> {
  if (f.size <= 1024 * 1024) return f;
  const img = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d'); if (!x) return f;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob((b) => ok(b ?? f), 'image/jpeg', 0.86));
}
export async function subir(f: File, tipo: 'video' | 'foto', andamento: (pct: number) => void): Promise<Midia> {
  const t = tipoDoArquivo(new Uint8Array(await f.slice(0, 16).arrayBuffer()));
  if (!t || (t.ext === 'mp4') !== (tipo === 'video')) throw new Error(tipo === 'video' ? 'Escolha um vídeo MP4.' : 'Escolha uma foto JPG ou PNG.');
  const b = tipo === 'foto' ? await reduzir(f) : f, max = tipo === 'video' ? ARQUIVO.video : ARQUIVO.foto;
  if (b.size > max) throw new Error(`O arquivo tem ${(b.size / 1048576).toFixed(1).replace('.', ',')} MB. O máximo é ${max / 1048576} MB.`);
  let id = '', de = 0;
  for (;;) {
    const q = id ? `id=${id}&de=${de}` : `tamanho=${b.size}&nome=${encodeURIComponent(f.name)}`;
    const r = await fetch(`${API}?${q}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: b.slice(de, de + ARQUIVO.parte) }), j = await lerJson(r);
    if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
    if (j.midia) return j.midia;
    id = j.id; de = j.recebido; andamento(Math.round((de / b.size) * 100));
  }
}

/** Escolhe um vídeo ou foto do NEXO, ou envia um do aparelho. */
export function EscolherMidia({ tipo, valor, rotulo, onChange }: { tipo: 'video' | 'foto'; valor?: string; rotulo: string; onChange: (ref: string) => void }) {
  const midias = useMidias(), arq = useRef<HTMLInputElement>(null), id = `bc-midia-${tipo}`;
  const [pct, setPct] = useState<number | null>(null), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const propria = !!valor && valor.startsWith('m/') && !!midiaDe(valor, tipo);
  const enviar = async (f?: File) => {
    if (!f) return;
    setMsg(null); setPct(0);
    try { const m = await subir(f, tipo, setPct); window.dispatchEvent(new Event(MUDOU)); onChange(m.ref); setMsg({ ok: true, t: `“${m.nome}” pronto para usar.` }); }
    catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); }
    setPct(null);
  };
  const excluir = async () => {
    const r = await fetch(`${API}?ref=${encodeURIComponent(valor!)}`, { method: 'DELETE' }), j = await lerJson(r);
    if (!r.ok) return setMsg({ ok: false, t: j.error ?? `Erro ${r.status}` });
    window.dispatchEvent(new Event(MUDOU)); onChange('maquinario'); setMsg({ ok: true, t: 'Arquivo excluído.' });
  };
  return (
    <div className="f"><label htmlFor={id}>{rotulo}</label>
      <div className="row"><select id={id} value={valor ?? ''} onChange={(e) => { setMsg(null); onChange(e.target.value); }} style={{ flex: 1, minWidth: 160 }}>
        <OpcoesMidia tipo={tipo} midias={midias} />{propria && !midias.some((m) => m.ref === valor) && <option value={valor}>Arquivo enviado</option>}</select>
        <button className="sm" disabled={pct != null} onClick={() => arq.current?.click()}>{pct != null ? `Enviando… ${pct}%` : tipo === 'video' ? 'Enviar meu vídeo' : 'Enviar minha foto'}</button>
        {propria && <button className="sm" disabled={pct != null} onClick={excluir}>Excluir</button>}</div>
      <input ref={arq} type="file" hidden accept={tipo === 'video' ? 'video/mp4' : 'image/jpeg,image/png'} aria-label={tipo === 'video' ? 'Arquivo de vídeo' : 'Arquivo de foto'} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ''; }} />
      <Retorno ocupado={false} msg={msg} />
    </div>
  );
}
