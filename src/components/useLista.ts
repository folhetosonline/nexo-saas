'use client';
import { useEffect, useRef, useState } from 'react';

/** Abre e fecha a lista dos seletores do topo: fecha ao clicar fora e no Esc, que devolve o foco ao botão. */
export function useLista() {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null), botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAberto(false); botao.current?.focus(); } };
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc, true); };
  }, [aberto]);
  return { aberto, setAberto, caixa, botao };
}
