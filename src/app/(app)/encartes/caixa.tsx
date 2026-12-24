'use client';
import { useActionState } from 'react';
import type { Loja } from '@/lib/encarte/regras';
import { baixarCupom, novaLoja, removerLoja } from './actions';

export function ValidarCupom({ lojas }: { lojas: Loja[] }) {
  const [r, agir, ocupado] = useActionState(baixarCupom, null);
  return <form action={agir} className="card"><h2>Validar cupom no caixa</h2>
    <div className="row"><input name="codigo" required autoComplete="off" autoCapitalize="characters" maxLength={12} placeholder="Código do cliente" aria-label="Código do cupom" style={{ flex: 1, minWidth: 150, textTransform: 'uppercase', letterSpacing: '.08em' }} />
      {lojas.length > 0 && <select name="loja" aria-label="Loja" defaultValue={lojas[0].id}>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>}
      <button className="pri" disabled={ocupado}>{ocupado ? 'Conferindo' : 'Validar'}</button></div>
    {r && <p role="status" className={r.ok ? 'ok' : 'rD'}>{r.msg}</p>}</form>;
}
export function Lojas({ lojas, edita }: { lojas: Loja[]; edita: boolean }) {
  const [msg, agir, ocupado] = useActionState(novaLoja, '');
  return <div className="card"><h2>Lojas</h2>
    {lojas.length ? <table><tbody>{lojas.map((l) => <tr key={l.id}><td><b>{l.nome}</b><br /><span className="muted">{l.endereco}</span>{l.lat == null && <><br /><span className="rC note">Sem posição no mapa: a rota abre pelo endereço.</span></>}</td>
      <td className="n">{edita && <form action={removerLoja}><input type="hidden" name="id" value={l.id} /><button className="sm" aria-label={`Remover ${l.nome}`}>Remover</button></form>}</td></tr>)}</tbody></table> : <p className="muted">Cadastre as lojas para o encarte mostrar a mais perto e a rota.</p>}
    {edita && <form action={agir}><div className="f"><label htmlFor="lj-nome">Nome da loja</label><input id="lj-nome" name="nome" required maxLength={80} /></div>
      <div className="f"><label htmlFor="lj-end">Endereço com cidade e UF</label><input id="lj-end" name="endereco" required maxLength={200} placeholder="Av. Paulista, 1000, São Paulo, SP" /></div>
      <button disabled={ocupado}>{ocupado ? 'Localizando' : 'Adicionar loja'}</button>{msg && <p role="status" className="muted">{msg}</p>}</form>}
    <p className="note">Localização dos endereços: OpenStreetMap.</p></div>;
}
