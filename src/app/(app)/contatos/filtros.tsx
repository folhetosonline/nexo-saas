'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';

/** Formulário de filtros: marcar uma opção já aplica; texto aplica com Enter ou no botão. Funciona também sem JavaScript (GET). */
export function FormFiltros({ query, children, acao = '/contatos', rotulo = 'Filtrar contatos' }: { query: string; acao?: string; rotulo?: string; children: React.ReactNode }) {
  const router = useRouter(), ref = useRef<HTMLFormElement>(null), [pendente, inicia] = useTransition(), [aberto, setAberto] = useState(false);
  const aplicar = () => {
    const u = new URLSearchParams();
    for (const [k, v] of new FormData(ref.current!)) if (typeof v === 'string' && v.trim()) u.append(k, v.trim());
    inicia(() => router.push(`${acao}?${u}`, { scroll: false }));
  };
  // chips, "limpar" e botão voltar mudam a URL por fora: os campos acompanham
  useEffect(() => {
    const u = new URLSearchParams(query);
    for (const el of ref.current?.elements ?? []) {
      if (!(el instanceof HTMLInputElement) || !el.name || el.type === 'hidden') continue;
      if (el.type === 'checkbox') el.checked = u.getAll(el.name).includes(el.value); else el.value = u.get(el.name) ?? '';
    }
  }, [query]);
  return (
    <form ref={ref} action={acao} className="card filtros" aria-label="Filtros da base" aria-busy={pendente}
      onSubmit={(e) => { e.preventDefault(); aplicar(); }} onChange={(e) => { if ((e.target as HTMLInputElement).type === 'checkbox') aplicar(); }}>
      <button type="button" className="abre" aria-expanded={aberto} aria-controls="filtros-corpo" onClick={() => setAberto(!aberto)}>{aberto ? 'Fechar filtros' : rotulo}</button>
      <div id="filtros-corpo" className="corpo" data-aberto={aberto}>{children}</div>
    </form>
  );
}
