'use client';
import { CLIENTE_IDS, clienteDe, type ClienteId } from '@/lib/clientes';
import { useLista } from './useLista';
import css from './ModuloSwitcher.module.css';

/** Aba acima do seletor de módulo: mostra o cliente ativo com o logotipo dele e troca para outro. Usada no menu e no mapa. */
export function ClienteSwitcher({ atual }: { atual: ClienteId }) {
  const { aberto, setAberto, caixa, botao } = useLista();
  return (
    <div className={css.caixa} ref={caixa}>
      <button ref={botao} type="button" className={css.aba} aria-expanded={aberto} aria-controls="clientes-lista" aria-label={`Cliente ativo: ${clienteDe(atual).nome}. Trocar de cliente`} onClick={() => setAberto(!aberto)}>
        <Marca id={atual} />
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {aberto && (
        <form id="clientes-lista" className={css.lista} action="/api/cliente" method="post">
          {CLIENTE_IDS.map((c) => (
            <button key={c} name="cliente" value={c} aria-label={clienteDe(c).nome} aria-current={c === atual || undefined}>
              <span><Marca id={c} /><small>{clienteDe(c).descricao}</small></span>
            </button>
          ))}
        </form>
      )}
    </div>
  );
}

function Marca({ id }: { id: ClienteId }) {
  const { nome, logo } = clienteDe(id);
  // O logotipo mantém as cores originais, por isso fica sobre fundo branco.
  return logo ? <span><img className={css.logo} src={logo.src} width={logo.largura} height={logo.altura} alt={nome} /></span> : <span><b>{nome}</b></span>;
}
