import type { schema } from '@/db';
import { CLASSES, QUANDO, nomeQuando } from '@/lib/consumo/regras';
import { salvarPerfil } from './actions';

type P = typeof schema.contactProfiles.$inferSelect;
/** Gosta, Quer, Para quando: o que a pessoa publica ou autoriza. Usado no consumidor e nos decisores da empresa. */
export function PerfilPessoa({ contato, nome, p, consumidor }: { contato: string; nome: string; p?: P | null; consumidor?: { cidade: string | null; uf: string | null } }) {
  const id = (k: string) => `${k}-${contato}`, resumo = [p?.gosta.length && `Gosta de ${p.gosta.join(', ')}`, p?.quer && `Quer: ${p.quer}`, nomeQuando(p?.quando)].filter(Boolean).join(' · ');
  const form = (
    <form action={salvarPerfil}><input type="hidden" name="contato" value={contato} />
      <div className="f"><label htmlFor={id('gosta')}>Gosta (temas, separados por vírgula)</label><input id={id('gosta')} name="gosta" defaultValue={p?.gosta.join(', ')} /></div>
      <div className="f"><label htmlFor={id('quer')}>Quer (a necessidade, nas palavras da pessoa)</label><input id={id('quer')} name="quer" maxLength={300} defaultValue={p?.quer ?? ''} /></div>
      <div className="f"><label htmlFor={id('quando')}>Para quando</label><select id={id('quando')} name="quando" defaultValue={p?.quando ?? ''}><option value="">Não informado</option>{QUANDO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      {consumidor && <div className="grid g2e"><div className="f"><label htmlFor={id('ano')}>Ano de nascimento</label><input id={id('ano')} name="ano" inputMode="numeric" maxLength={4} defaultValue={p?.anoNascimento ?? ''} /></div>
        <div className="f"><label htmlFor={id('classe')}>Classe</label><select id={id('classe')} name="classe" defaultValue={p?.classe ?? ''}><option value="">Não informada</option>{CLASSES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div className="f"><label htmlFor={id('cidade')}>Cidade</label><input id={id('cidade')} name="cidade" defaultValue={consumidor.cidade ?? ''} /></div><div className="f"><label htmlFor={id('uf')}>UF</label><input id={id('uf')} name="uf" maxLength={2} defaultValue={consumidor.uf ?? ''} /></div></div>}
      <button className="sm">Salvar perfil</button><p className="note">Registre só o que a pessoa publicou ou autorizou (LGPD).</p>
    </form>);
  return consumidor ? form : <details style={{ marginTop: 6 }}><summary className="muted" style={{ cursor: 'pointer' }}>{resumo || `O que ${nome.split(' ')[0]} gosta, quer e para quando`}</summary>{form}</details>;
}
