import { CANAIS_PASSO, INTENCOES, SINAIS, temperatura, type CanalPasso, type Evidencia, type Intencao } from '@/lib/prospeccao/motor';
import type { Lead, Mensagem } from '@/lib/prospeccao/servico';
import { dt } from '@/components/ui';
import { Copiar } from '../integracoes/copiar';
import { Pendente } from '../integracoes/pendente';
import { acaoMensagem } from './actions';

export const STATUS: Record<Lead['status'], [string, string]> = {
  novo: ['Novo', ''], em_sequencia: ['Em sequência', 'pendente'], respondeu: ['Respondeu', 'ok'], quente: ['Quer avançar', 'ok'], concluido: ['Sequência concluída', ''], descartado: ['Descartado', ''], saiu: ['Pediu para sair', 'erro'],
};
export const Status = ({ s }: { s: Lead['status'] }) => <span className={`pill ${STATUS[s][1]}`}>{STATUS[s][0]}</span>;
export const canalNome = (c: string) => CANAIS_PASSO[c as CanalPasso] ?? c;

export function Prioridade({ l }: { l: Pick<Lead, 'prioridade' | 'sinal'> }) {
  const t = temperatura(l);
  return <span className={`pill ${t === 'quente' ? 'rA' : t === 'morno' ? 'rC' : ''}`}>{l.prioridade} · {t}</span>;
}
export function Sinais({ v, vazio = 'Sem sinal recente' }: { v: Evidencia[]; vazio?: string }) {
  return v.length ? <>{v.map((e) => <span key={e.sinal} className="pill" title={e.texto} style={{ marginRight: 4 }}>{SINAIS[e.sinal].nome}</span>)}</> : <span className="muted">{vazio}</span>;
}
export const Intencao_ = ({ i }: { i: Intencao | null }) => i && <span className={`pill ${i === 'quente' ? 'ok' : i === 'sair' || i === 'recusou' ? 'erro' : 'revisar'}`}>{INTENCOES[i]}</span>;

type Contato = { name: string; email: string | null; phone: string | null; linkedin: string | null };
/** Onde a pessoa envia: o NEXO abre o canal com o texto pronto, e quem envia é o vendedor. */
function Abrir({ m, c }: { m: Mensagem; c: Contato }) {
  const fone = c.phone?.replace(/\D/g, '') ?? '';
  if (m.canal === 'email' && c.email) return <a className="btn sm pri" href={`mailto:${encodeURIComponent(c.email).replace('%40', '@')}?subject=${encodeURIComponent(m.assunto ?? '')}&body=${encodeURIComponent(m.texto.replace(/\n/g, '\r\n'))}`}>Abrir no e-mail</a>;
  if (m.canal === 'linkedin' && c.linkedin && /^https?:\/\//.test(c.linkedin)) return <a className="btn sm pri" href={c.linkedin} target="_blank" rel="noreferrer">Abrir no LinkedIn</a>;
  if (m.canal === 'ligacao' && fone) return <a className="btn sm pri" href={`tel:+${fone.length <= 11 ? '55' : ''}${fone}`}>Ligar</a>;
  if (m.canal === 'whatsapp' && fone) return <a className="btn sm pri" href={`https://wa.me/${fone.length <= 11 ? '55' : ''}${fone}?text=${encodeURIComponent(m.texto)}`} target="_blank" rel="noreferrer">Abrir no WhatsApp</a>;
  return null;
}

export function EditorMensagem({ m, c, ia }: { m: Mensagem; c: Contato; ia: boolean }) {
  const feito = m.canal === 'ligacao' ? 'Marcar como feita' : 'Marcar como enviada';
  if (m.status === 'aprovada') return (
    <div>
      {m.assunto && <b>{m.assunto}</b>}<p style={{ whiteSpace: 'pre-line' }}>{m.texto}</p>
      {m.canal === 'linkedin' && <Copiar rotulo="Mensagem para colar no LinkedIn" valor={m.texto} />}
      <div className="row"><Abrir m={m} c={c} />
        <form action={acaoMensagem} className="row"><input type="hidden" name="msg" value={m.id} /><input type="hidden" name="lead" value={m.leadId} />
          <button className="sm" name="acao" value="enviada">{feito}</button><button className="sm" name="acao" value="editar">Editar</button><button className="sm" name="acao" value="pular">Pular</button><Pendente compacto /></form></div>
    </div>
  );
  return (
    <form action={acaoMensagem} key={`${m.id}-${m.updatedAt.getTime()}`}><input type="hidden" name="msg" value={m.id} /><input type="hidden" name="lead" value={m.leadId} />
      {m.canal === 'email' && <div className="f"><label htmlFor={`as-${m.id}`}>Assunto</label><input id={`as-${m.id}`} name="assunto" defaultValue={m.assunto ?? ''} /></div>}
      <div className="f"><label htmlFor={`tx-${m.id}`}>{m.canal === 'ligacao' ? 'Roteiro da ligação' : 'Mensagem'}</label><textarea id={`tx-${m.id}`} name="texto" required rows={m.canal === 'email' ? 8 : 4} defaultValue={m.texto} /></div>
      <div className="row"><button className="sm pri" name="acao" value="aprovar">Aprovar</button><button className="sm" name="acao" value="salvar">Salvar rascunho</button>
        {ia && <button className="sm" name="acao" value="ia">Reescrever com IA</button>}<button className="sm" name="acao" value="pular" formNoValidate>Pular</button><Pendente compacto /></div>
    </form>
  );
}
export const Linha = ({ m }: { m: Mensagem }) => <span className="muted">{canalNome(m.canal)}{m.passo != null ? ` · toque ${m.passo + 1}` : ''} · {dt(m.updatedAt)}</span>;
