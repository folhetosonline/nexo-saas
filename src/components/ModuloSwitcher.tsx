'use client';
import { MODULOS, MODULO_IDS, type ModuloId } from '@/lib/modulos';
import { useLista } from './useLista';
import css from './ModuloSwitcher.module.css';

/** Aba do canto superior esquerdo: mostra o módulo ativo e troca para outro. Usada no menu e no mapa. */
export function ModuloSwitcher({ atual }: { atual: ModuloId }) {
  const { aberto, setAberto, caixa, botao } = useLista();
  return (
    <div className={css.caixa} ref={caixa}>
      <button ref={botao} type="button" className={css.aba} aria-expanded={aberto} aria-controls="modulos-lista" aria-label={`Módulo ativo: ${MODULOS[atual].nome}. Trocar de módulo`} onClick={() => setAberto(!aberto)}>
        <i style={{ background: MODULOS[atual].cor }} aria-hidden /><span>{MODULOS[atual].nome}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {aberto && (
        <form id="modulos-lista" className={css.lista} action="/api/modulo" method="post">
          {MODULO_IDS.map((m) => (
            <button key={m} name="modulo" value={m} aria-current={m === atual || undefined}>
              <i style={{ background: MODULOS[m].cor }} aria-hidden /><span><b>{MODULOS[m].nome}</b><small>{MODULOS[m].descricao}</small></span>
            </button>
          ))}
          <a href="/hub">Ver todos os módulos</a>
        </form>
      )}
    </div>
  );
}
