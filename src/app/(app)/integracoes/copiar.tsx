'use client';
import { useState } from 'react';

/** Endereço em destaque, com botão Copiar. */
export function Copiar({ rotulo, valor }: { rotulo: string; valor: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="f" style={{ marginBottom: 6 }}>
      <label>{rotulo}</label>
      <div className="row"><input readOnly value={valor} onFocus={(e) => e.currentTarget.select()} style={{ flex: 1, fontFamily: 'monospace', fontSize: 12 }} aria-label={rotulo} />
        <button type="button" className="sm pri" onClick={async () => { try { await navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 2000); } catch { setOk(false); } }}>{ok ? 'Copiado ✓' : 'Copiar'}</button></div>
    </div>
  );
}
