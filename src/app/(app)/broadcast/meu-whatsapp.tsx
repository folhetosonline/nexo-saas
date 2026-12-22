'use client';
import { useEffect, useState } from 'react';
import { midiaDe, preencher, type Contato, type Passo } from '@/lib/broadcast/canais';
import { textoProprio } from '@/lib/broadcast/envio';
import { contatoDigitado, type Destinatario } from '@/lib/broadcast/teste';
import { Retorno } from './retorno';

/** Abre o WhatsApp do próprio usuário com a mensagem pronta. Grátis e sem a Meta: ele confere e toca em enviar, uma pessoa por vez. */
export function MeuWhatsapp({ passo, digitados, vendedor }: { passo: Passo; digitados: Destinatario[] | null; vendedor: string }) {
  const [site, setSite] = useState(''), [arquivo, setArquivo] = useState<File | null>(null), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const caminho = passo.formato === 'midia' ? midiaDe(passo.midia, 'video') : passo.formato === 'foto' ? midiaDe(passo.midia, 'foto') : null;
  useEffect(() => setSite(window.location.origin), []);
  // o arquivo é baixado antes do toque: o celular só abre o compartilhamento logo depois do clique
  useEffect(() => {
    let vivo = true; setArquivo(null);
    if (!caminho || !navigator.canShare || !window.matchMedia('(pointer: coarse)').matches) return;
    fetch(caminho).then((r) => (r.ok ? r.blob() : null)).then((b) => {
      if (!vivo || !b) return;
      const f = new File([b], caminho.split('/').pop()!, { type: b.type });
      if (navigator.canShare({ files: [f] })) setArquivo(f);
    }).catch(() => { /* fica o botão com o link */ });
    return () => { vivo = false; };
  }, [caminho]);
  if (passo.formato === 'carrossel' || !passo.texto.trim()) return null;
  const texto = (c: Contato, comArquivo = false) => textoProprio(passo, site, (t) => preencher(t, c, vendedor), { comArquivo });
  const pessoas = (digitados ?? []).map((d, i) => ({ nome: d.nome || d.celular, fone: d.celular.replace(/\D/g, ''), c: contatoDigitado(d, i) })).filter((p) => p.fone.length >= 10);
  const url = (fone: string, c: Contato) => `https://wa.me/${fone.length <= 11 ? `55${fone}` : fone}?text=${encodeURIComponent(texto(c))}`;
  const compartilhar = async (c: Contato) => {
    if (!arquivo) return;
    const t = texto(c, true);
    // alguns celulares descartam o texto quando vai um arquivo junto: ele fica copiado para colar
    const copia = navigator.clipboard?.writeText(t).then(() => true, () => false);
    try { await navigator.share({ files: [arquivo], text: t }); setMsg({ ok: true, t: (await copia) ? 'Se o texto não foi junto, é só colar: ele já está copiado.' : 'Confira se o texto foi junto com o arquivo.' }); }
    catch (e) { if ((e as Error).name !== 'AbortError') setMsg({ ok: false, t: 'O celular não abriu o compartilhamento. Use o botão com o link.' }); }
  };
  return (
    <div className="f" style={{ marginTop: 12 }}><label>Enviar do meu WhatsApp (grátis)</label>
      <div className="row" style={{ gap: 6 }}>
        {pessoas.map((p, i) => <a key={`${p.fone}-${i}`} className="btn sm" href={url(p.fone, p.c)} target="_blank" rel="noreferrer">Abrir para {p.nome}</a>)}
        {arquivo && pessoas.map((p, i) => <button key={`c-${p.fone}-${i}`} className="sm" onClick={() => compartilhar(p.c)}>Compartilhar {passo.formato === 'foto' ? 'a foto' : 'o vídeo'} com {p.nome}</button>)}
      </div>
      <p className="note" style={{ margin: '4px 0 0' }}>{!pessoas.length ? 'Digite o nome e o celular no quadro Público, em “Teste sem a base”. ' : ''}Abre o seu WhatsApp com a mensagem pronta. Você confere e toca em enviar, uma pessoa por vez. Não passa pela Meta nem tem custo, e a entrega não aparece aqui.</p>
      <Retorno ocupado={false} msg={msg} />
    </div>
  );
}
