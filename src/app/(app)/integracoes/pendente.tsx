'use client';
import { useFormStatus } from 'react-dom';
/** Dentro de um formulário: mostra “enviando…” logo abaixo dos botões enquanto o servidor responde. O resultado aparece em seguida, no próprio quadro. */
export function Pendente({ texto = 'Salvando e conferindo… aguarde, o resultado aparece aqui.', compacto = false }: { texto?: string; compacto?: boolean }) {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return compacto ? <span role="status" aria-live="polite" className="rC note"> ⏳ aguarde…</span>
    : <div role="status" aria-live="polite" className="rC" style={{ margin: '8px 0', padding: 10, borderRadius: 8, border: '2px solid #B7791F', fontWeight: 600 }}>⏳ {texto}</div>;
}
