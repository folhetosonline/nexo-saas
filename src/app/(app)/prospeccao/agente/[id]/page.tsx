import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { NIVEIS, SETORES } from '@/lib/contatos/classificar';
import { CATEGORIAS_CONTA, MODULOS, ehModulo } from '@/lib/modulos';
import { CANAIS_PASSO, CONDICOES, MODELOS, REGRAS, SINAIS, SINAL_IDS, VARIAVEIS, type Regra } from '@/lib/prospeccao/motor';
import { agente } from '@/lib/prospeccao/servico';
import { Flash, Head } from '@/components/ui';
import { Pendente } from '../../../integracoes/pendente';
import { salvarAgente } from '../../actions';

export const metadata = { title: 'Agente de prospecção · NEXO' };
export const maxDuration = 120;

const Opcoes = ({ nome, itens, marcados }: { nome: string; itens: readonly (readonly [string, string, string?])[]; marcados: readonly string[] }) => (
  <div className="ops">{itens.map(([v, l, d]) => <label key={v}><input type="checkbox" name={nome} value={v} defaultChecked={marcados.includes(v)} /><span>{l}{d && <><br /><span className="note">{d}</span></>}</span></label>)}</div>
);

export default async function EditarAgente({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession(['admin', 'sdr', 'analista']), { id } = await params;
  const a = /^[0-9a-f-]{36}$/i.test(id) ? await agente(s.org, id) : null;
  if (!a || !ehModulo(a.modulo)) notFound();
  const p = a.perfil, passos = [...a.passos, ...Array.from({ length: Math.max(0, Math.min(2, 8 - a.passos.length)) }, () => null)];
  const Forca = ({ r }: { r: Regra }) => { const n = REGRAS.find(([k]) => k === r)![1]; return <select name={`obr.${r}`} defaultValue={p.obrigatorias.includes(r) ? '1' : '0'} aria-label={`Peso da regra ${n}`} className="sm"><option value="1">Obrigatório</option><option value="0">Preferência</option></select>; };
  return (
    <>
      <Head title={a.name} sub={`${MODULOS[a.modulo].nome} · ${a.status === 'ativo' ? 'ativo, procura todos os dias' : 'pausado'}. Regra obrigatória elimina quem não atende; preferência só soma pontos.`}><Link className="btn" href="/prospeccao?aba=agentes">Voltar</Link></Head>
      <Flash />
      <form action={salvarAgente}><input type="hidden" name="agente" value={a.id} />
        <div className="grid g2e">
          <div className="grid" style={{ alignContent: 'start' }}>
            <div className="card"><h2>Oferta</h2>
              <div className="f"><label htmlFor="name">Nome do agente</label><input id="name" name="name" required maxLength={80} defaultValue={a.name} /></div>
              <div className="f"><label htmlFor="oferta">Complete a frase: “trabalhamos com…”</label><textarea id="oferta" name="oferta" maxLength={300} defaultValue={a.oferta} placeholder="consórcio de máquinas agrícolas com a garantia no próprio bem" /></div>
              <div className="f"><label htmlFor="agenda">Link da agenda (opcional)</label><input id="agenda" name="agenda" type="url" defaultValue={a.agenda ?? ''} placeholder="https://" /></div>
            </div>
            <div className="card"><h2>Quem procurar</h2>
              <h3>Categoria</h3><Opcoes nome="tipos" itens={MODULOS[a.modulo].tipos.map((t) => [t, CATEGORIAS_CONTA[t].nome] as const)} marcados={p.tipos} />
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}><h3>Setor</h3><Forca r="setores" /></div><Opcoes nome="setores" itens={SETORES.map((x) => [x, x] as const)} marcados={p.setores} />
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}><h3>Nível do cargo</h3><Forca r="niveis" /></div><Opcoes nome="niveis" itens={NIVEIS} marcados={p.niveis} />
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}><h3><label htmlFor="cargos">Cargo contém</label></h3><Forca r="cargos" /></div><div className="f"><input id="cargos" name="cargos" defaultValue={p.cargos.join(', ')} placeholder="compras, comercial" /></div>
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}><h3><label htmlFor="ufs">Estados</label></h3><Forca r="ufs" /></div><div className="f"><input id="ufs" name="ufs" defaultValue={p.ufs.join(', ')} placeholder="MT, GO, SP" /></div>
              <div className="f"><label htmlFor="excluir">Não trazer se a empresa ou o cargo tiver</label><input id="excluir" name="excluir" defaultValue={p.excluir.join(', ')} placeholder="estágio, nome de cliente atual" /></div>
              <p className="note">Campo vazio não filtra. Quem pediu para não ser contatado nunca entra.</p>
            </div>
          </div>
          <div className="grid" style={{ alignContent: 'start' }}>
            <div className="card"><h2>Sinais de compra</h2><p className="muted">Quem tem sinal sobe na lista. O sinal perde metade da força a cada três semanas.</p>
              <Opcoes nome="sinais" itens={SINAL_IDS.map((k) => [k, SINAIS[k].nome, SINAIS[k].descricao] as const)} marcados={a.sinais} />
              <div className="f"><label htmlFor="concorrentes">Concorrentes para acompanhar no listening</label><input id="concorrentes" name="concorrentes" defaultValue={a.concorrentes.join(', ')} /></div></div>
            <div className="card"><h2>Como trabalhar</h2>
              <div className="f"><label htmlFor="modo">O que o agente faz</label><select id="modo" name="modo" defaultValue={a.modo}><option value="achar">Só encontra as pessoas</option><option value="abordar">Encontra e já prepara a abordagem</option></select></div>
              <div className="f"><label htmlFor="aprovacao">Aprovação das mensagens</label><select id="aprovacao" name="aprovacao" defaultValue={a.aprovacao}><option value="todas">Aprovo cada mensagem</option><option value="primeira">Aprovo só a primeira de cada pessoa</option></select></div>
              <div className="f"><label htmlFor="limiteDia">Pessoas novas por dia</label><input id="limiteDia" name="limiteDia" type="number" min={1} max={200} defaultValue={a.limiteDia} /></div></div>
          </div>
        </div>
        <div className="card" style={{ marginTop: 14 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}><h2>Sequência</h2><div className="row"><select name="modelo" aria-label="Modelo de sequência">{Object.entries(MODELOS).map(([k, m]) => <option key={k} value={k}>{m.nome}: {m.descricao}</option>)}</select><button className="sm" name="acao" value="modelo" formNoValidate>Usar modelo</button></div></div>
          <p className="muted">Uma resposta encerra a sequência. Canal que a pessoa não tem é pulado, e WhatsApp só com opt-in. Variáveis: {VARIAVEIS.map((v) => `{{${v}}}`).join(' ')}. Frase com variável vazia sai do texto.</p>
          {passos.map((x, i) => <fieldset key={i} style={{ border: 0, borderTop: '1px solid var(--line)', margin: 0, padding: '12px 0' }}><legend className="note" style={{ float: 'left', width: '100%', marginBottom: 6 }}>{x ? `Toque ${i + 1}` : `Toque ${i + 1} (opcional)`}</legend>
            <div className="row" style={{ clear: 'both' }}><select name={`p${i}.canal`} defaultValue={x?.canal ?? ''} aria-label={`Canal do toque ${i + 1}`}><option value="">Sem toque</option>{Object.entries(CANAIS_PASSO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <label className="muted row">Esperar <input name={`p${i}.espera`} type="number" min={0} max={90} defaultValue={x?.espera ?? 3} style={{ width: 76 }} /> dias</label>
              <select name={`p${i}.se`} defaultValue={x?.se ?? 'sempre'} aria-label={`Condição do toque ${i + 1}`}>{Object.entries(CONDICOES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input name={`p${i}.assunto`} defaultValue={x?.assunto ?? ''} placeholder="Assunto (só e-mail)" aria-label={`Assunto do toque ${i + 1}`} style={{ flex: 1, minWidth: 220 }} /></div>
            <textarea name={`p${i}.texto`} defaultValue={x?.texto ?? ''} aria-label={`Texto do toque ${i + 1}`} rows={x?.canal === 'email' ? 7 : 3} style={{ marginTop: 8 }} /></fieldset>)}
        </div>
        <div className="row" style={{ marginTop: 14 }}><button className="pri" name="acao" value="salvar">Salvar</button>{a.status !== 'ativo' && <button name="acao" value="ativar">Salvar, ativar e buscar</button>}<Pendente compacto /></div>
      </form>
    </>
  );
}
