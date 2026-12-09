'use client';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { brl, produtores, RATING_COR } from '../lib/produtores';
import { selecionarProdutor } from '../map/MapView';

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Busca de produtores e empresas no topo do mapa: centraliza no produtor e abre score e teto de crédito. Atalho: / */
export const BuscaProdutor = memo(function BuscaProdutor() {
  const [q, setQ] = useState(''), [aberto, setAberto] = useState(false), [ativo, setAtivo] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const lista = useMemo(() => {
    const t = sem(q.trim()), dig = q.replace(/\D/g, '');
    return produtores().filter((p) => !t || sem(`${p.nome} ${p.municipio} ${p.uf} ${p.culture} ${p.farm?.name ?? ''}`).includes(t) || (dig.length >= 4 && (p as { cnpj?: string }).cnpj?.replace(/\D/g, '').includes(dig)))
      .sort((a, b) => b.credito.score - a.credito.score);
  }, [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); ref.current?.focus(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  const escolher = (id: string) => { selecionarProdutor(id); setAberto(false); ref.current?.blur(); };
  return (
    <div className="pointer-events-auto relative w-[min(440px,100%)]">
      <label className="hud flex h-10 items-center gap-2 px-3 focus-within:border-accent/60">
        <Search size={15} className="text-accent" />
        <input ref={ref} value={q} onChange={(e) => { setQ(e.target.value); setAtivo(0); setAberto(true); }} onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((a) => Math.min(lista.length - 1, a + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((a) => Math.max(0, a - 1)); }
            else if (e.key === 'Enter' && lista[ativo]) escolher(lista[ativo].id);
            else if (e.key === 'Escape') { setAberto(false); ref.current?.blur(); }
          }}
          placeholder="Buscar produtor ou empresa: nome, CNPJ, município, cultura" aria-label="Buscar produtor ou empresa" role="combobox" aria-expanded={aberto} aria-controls="busca-produtor-lista"
          className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3" />
        {q ? <button className="ctl h-6 px-1" aria-label="Limpar" onMouseDown={(e) => e.preventDefault()} onClick={() => setQ('')}><X size={13} /></button> : <span className="kbd">/</span>}
      </label>
      {aberto && (
        <ul id="busca-produtor-lista" role="listbox" className="hud absolute left-0 right-0 top-12 max-h-[52vh] overflow-y-auto p-1">
          <li className="flex px-2.5 pb-1 pt-1.5 text-2xs uppercase tracking-wide text-fg-3"><span>Produtores e empresas</span><span className="ml-auto">score · teto</span></li>
          {lista.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === ativo}>
              <button onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(p.id)} onMouseEnter={() => setAtivo(i)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left ${i === ativo ? 'bg-surface-3' : ''}`}>
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-canvas" style={{ background: RATING_COR[p.credito.rating] }}>{p.credito.rating}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm text-fg">{p.nome}</span><span className="block truncate text-2xs text-fg-3">{p.culture} · {p.areaHa.toLocaleString('pt-BR')} ha · {p.municipio}/{p.uf}</span></span>
                <span className="text-right"><span className="num block text-xs text-fg">{p.credito.score.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</span><span className={`num block text-2xs ${p.credito.teto ? 'text-accent' : 'text-fg-3'}`}>{p.credito.teto ? brl(p.credito.teto) : 'sem oferta'}</span></span>
              </button>
            </li>
          ))}
          {!lista.length && <li className="px-2.5 py-3 text-xs text-fg-3">Nenhum produtor com “{q}”. Para CNPJ fora da carteira, use a busca do painel à esquerda.</li>}
        </ul>
      )}
    </div>
  );
});
