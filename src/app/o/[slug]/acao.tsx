'use client';
import { useEffect, useState } from 'react';

/** Registra a abertura (no navegador, para não contar a prévia do link) e o pedido de simulação. */
export function Acao({ slug, r, cta }: { slug: string; r: string | null; cta: string }) {
  const [feito, setFeito] = useState(false), [ocupado, setOcupado] = useState(false);
  const post = (tipo: string) => fetch(`/api/o/${slug}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ r, tipo }) }).then((x) => x.json()).catch(() => ({}));
  useEffect(() => { post('abriu'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (feito) return <p className="of-ok" role="status">Pronto! Um consultor da NEXO vai falar com você em breve com a simulação.</p>;
  return <button className="of-cta" disabled={ocupado} onClick={async () => { setOcupado(true); const j = await post('interesse'); setFeito(true); if (j.destino) window.location.href = j.destino; }}>{cta}</button>;
}
