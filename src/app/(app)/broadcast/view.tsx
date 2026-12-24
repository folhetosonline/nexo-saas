'use client';
import { useEffect, useMemo, useState } from 'react';
import './broadcast.css';
import { CANAIS, CONDICOES, FORMATOS, LIMITES, LIMITES_MIDIA, LINK_MAX, MIDIAS, ORDEM_CANAIS, VARIAVEIS, midiaDe, preencher, validar, type CanalId, type Card, type Condicao, type Contato, type Formato, type Passo } from '@/lib/broadcast/canais';
import { CATEGORIAS_CONTA, MODULOS, type ModuloId, type TipoConta } from '@/lib/modulos';
import { REGUAS as TODAS, WHATSAPP_INICIAL } from '@/lib/broadcast/reguas';
import { perfilSimulado, simular, type Simulacao } from '@/lib/broadcast/simulacao';
import { Preview } from './preview';
import { RotasRcs } from './rotas-rcs';
import { EnvioWhatsapp } from './envio-whatsapp';
import { EscolherMidia } from './escolher-midia';
import { MeuWhatsapp } from './meu-whatsapp';
import { TesteSemBase } from './teste-sem-base';
import { contatoDigitado, preenchidos, type Destinatario } from '@/lib/broadcast/teste';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const n = (v: number) => v.toLocaleString('pt-BR');
const novoId = () => Math.random().toString(36).slice(2, 8);
type Salva = { id: string; nome: string; passos: Passo[] };
const LS = 'nexo.broadcast.reguas';

export function BroadcastView({ publico, vendedor, podeEnviar, modulo, linkPronto }: { modulo: ModuloId; /** Encarte Vivo no ar: vira o botão dos passos prontos do consumidor. */ linkPronto?: string | null; publico: Contato[]; vendedor: string; podeEnviar: boolean }) {
  const REGUAS = useMemo(() => TODAS.filter((r) => !r.modulo || r.modulo === modulo).map((r) => (linkPronto && r.modulo ? { ...r, passos: r.passos.map((p) => (p.canal === 'whatsapp' || p.canal === 'rcs' ? { ...p, link: linkPronto, linkTexto: 'Ver o encarte' } : p.canal === 'email' ? { ...p, texto: p.texto.replace('\n\nAté logo!', `\n\n${linkPronto}\n\nAté logo!`) } : p)) } : r)), [modulo, linkPronto]);
  // público
  const [tipo, setTipo] = useState<'' | TipoConta>(modulo === 'agro' ? 'produtor' : '');
  const [uf, setUf] = useState(''), [etapa, setEtapa] = useState(''), [q, setQ] = useState('');
  const ufs = useMemo(() => [...new Set(publico.map((c) => c.uf).filter(Boolean))].sort() as string[], [publico]);
  // teste sem a base: nomes e celulares digitados aqui, que não viram contato
  const [semBase, setSemBase] = useState(false), [linhas, setLinhas] = useState<Destinatario[]>([{ nome: '', celular: '' }]), [diretrizes, setDiretrizes] = useState('');
  const digitados = useMemo(() => (semBase ? preenchidos(linhas) : null), [semBase, linhas]);
  const alvo = useMemo(() => digitados ? digitados.filter((d) => d.nome.trim()).map((d, i) => contatoDigitado(d, i)) : publico.filter((c) => (!tipo || c.tipo === tipo) && (!uf || c.uf === uf) && (!etapa || c.etapa === etapa)
    && (!q || `${c.nome} ${c.empresa} ${c.municipio} ${c.cultura}`.toLowerCase().includes(q.toLowerCase()))), [publico, tipo, uf, etapa, q, digitados]);
  const cobertura = useMemo(() => {
    const at = alvo.filter((c) => !c.optOut), pf = at.map(perfilSimulado);
    return { ativos: at.length, optout: alvo.length - at.length, email: at.filter((c) => c.email).length, wa: at.filter((c) => c.telefone && c.whatsappOptIn).length, tel: at.filter((c) => c.telefone).length, rcs: pf.filter((p) => p.rcs).length, li: pf.filter((p) => p.linkedin).length, con: pf.filter((p) => p.grau === 1).length };
  }, [alvo]);

  // régua
  const [salvas, setSalvas] = useState<Salva[]>([]);
  useEffect(() => { try { setSalvas(JSON.parse(localStorage.getItem(LS) ?? '[]')); } catch { /* sem réguas salvas */ } }, []);
  const [nome, setNome] = useState(REGUAS[0].nome);
  const [passos, setPassos] = useState<Passo[]>(REGUAS[0].passos);
  const [selPasso, setSelPasso] = useState<string | null>(REGUAS[0].passos[0]?.id ?? null);
  const [smsFallback, setSmsFallback] = useState(true);
  const [sim, setSim] = useState<Simulacao | null>(null);
  const [selContato, setSelContato] = useState<string | null>(null);
  const passo = passos.find((p) => p.id === selPasso) ?? null;
  const amostra = alvo.slice(0, 200);
  const validacoes = useMemo(() => Object.fromEntries(passos.map((p) => [p.id, validar(p, amostra)])), [passos, amostra]);
  const ligados = passos.filter((p) => !p.desligado);
  const bloqueios = ligados.filter((p) => validacoes[p.id]?.erros.length).length;
  const contatoPrev = alvo.find((c) => c.id === selContato) ?? alvo.find((c) => !c.optOut) ?? (semBase ? contatoDigitado({ nome: 'Contato de teste', celular: '' }, 0) : publico[0]);

  const carregar = (id: string) => {
    const r = REGUAS.find((x) => x.id === id), s = salvas.find((x) => x.id === id);
    const ps = (r?.passos ?? s?.passos ?? []).map((p) => ({ ...p }));
    setPassos(ps); setNome(r?.nome ?? s?.nome ?? ''); setSelPasso(ps[0]?.id ?? null); setSim(null);
    if (r?.publico !== undefined) setTipo(r.publico);
  };
  const salvar = () => {
    const id = `s-${novoId()}`, nova = [...salvas.filter((s) => s.nome !== nome), { id, nome: nome || 'Régua sem nome', passos }];
    setSalvas(nova); localStorage.setItem(LS, JSON.stringify(nova));
  };
  const up = (id: string, p: Partial<Passo>) => { setPassos((ps) => ps.map((x) => (x.id === id ? { ...x, ...p } : x))); setSim(null); };
  const add = (canal: CanalId) => {
    const dia = passos.length ? Math.max(...passos.map((p) => p.dia)) + 2 : 0, id = novoId();
    const base: Passo = { id, dia, canal, condicao: canal === 'li_messenger' ? 'conectado' : canal === 'li_convite' ? 'nao_conectado' : passos.length ? 'sem_resposta' : 'todos', texto: '' };
    if (canal === 'whatsapp') Object.assign(base, WHATSAPP_INICIAL[modulo]);
    if (canal === 'li_convite') base.texto = '{{primeiro_nome}}, acompanho a {{cultura}} em {{municipio}}. Vamos nos conectar?';
    setPassos([...passos, base]); setSelPasso(id); setSim(null);
  };
  /** Abre o passo de WhatsApp: escolhe o que já existe (ligando se preciso) ou cria um com texto pronto. */
  const irParaWhatsapp = () => {
    const p = passos.find((x) => x.canal === 'whatsapp' && !x.desligado) ?? passos.find((x) => x.canal === 'whatsapp');
    if (!p) return add('whatsapp');
    if (p.desligado) up(p.id, { desligado: false });
    setSelPasso(p.id);
  };
  const remover = (id: string) => { setPassos(passos.filter((p) => p.id !== id)); if (selPasso === id) setSelPasso(null); setSim(null); };
  /** Liga ou desliga o canal inteiro: os passos ficam na régua, mas não simulam nem enviam enquanto desligados. */
  const alternarCanal = (canal: CanalId) => {
    const desligar = passos.some((p) => p.canal === canal && !p.desligado);
    setPassos((ps) => ps.map((p) => (p.canal === canal ? { ...p, desligado: desligar } : p))); setSim(null);
  };
  const rodar = () => { const s = simular(ligados, alvo, { vendedor, smsFallback }); setSim(s); setSelContato(s.porContato.find((x) => x.conversa)?.contato.id ?? s.porContato[0]?.contato.id ?? null); };

  return (
    <div className="bc">
      <div className="bc-sim" role="note"><b>Simulação + RCS real.</b> “Simular régua” não envia nada. Passos de RCS têm envio de verdade pela Twilio ou pela Vonage (com SMS de reserva), e passos de WhatsApp pela Cloud API da Meta com templates aprovados, sempre só para quem tem opt-in e só pelas rotas ligadas em Integrações. E-mail e LinkedIn seguem em simulação.</div>

      <div className="grid bc-top">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Público</h2>
            <div className="row" style={{ gap: 6 }}>{([[false, 'Base de contatos'], [true, 'Teste sem a base']] as const).map(([v, t]) => <button key={t} className="sm" aria-pressed={semBase === v} style={semBase === v ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined} onClick={() => { setSemBase(v); setSim(null); setSelContato(null); if (v && passo?.canal !== 'whatsapp' && passo?.canal !== 'rcs') irParaWhatsapp(); }}>{t}</button>)}</div>
          </div>
          {semBase ? (<><TesteSemBase linhas={linhas} onLinhas={(l) => { setLinhas(l); setSim(null); }} diretrizes={diretrizes} onDiretrizes={setDiretrizes} passo={passo} podeEscrever={podeEnviar} onTexto={(t) => passo && up(passo.id, t)} />
            {passo?.canal === 'whatsapp' && !passo.desligado ? <MeuWhatsapp passo={passo} digitados={linhas} vendedor={vendedor} />
              : <button className="sm" style={{ marginTop: 10 }} onClick={irParaWhatsapp}>Enviar pelo WhatsApp</button>}</>) : (<>
          <div className="row">
            <select value={tipo} onChange={(e) => { setTipo(e.target.value as typeof tipo); setSim(null); }} aria-label="Tipo de conta"><option value="">Todos os tipos</option>{MODULOS[modulo].tipos.map((t) => <option key={t} value={t}>{CATEGORIAS_CONTA[t].plural}</option>)}</select>
            <select value={uf} onChange={(e) => { setUf(e.target.value); setSim(null); }} aria-label="UF"><option value="">Todas as UFs</option>{ufs.map((u) => <option key={u}>{u}</option>)}</select>
            <select value={etapa} onChange={(e) => { setEtapa(e.target.value); setSim(null); }} aria-label="Etapa"><option value="">Qualquer etapa</option>{['pesquisa', 'qualificada', 'proposta', 'ganha', 'perdida'].map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <input value={q} onChange={(e) => { setQ(e.target.value); setSim(null); }} placeholder="Nome, empresa, município, cultura" aria-label="Buscar no público" style={{ flex: 1, minWidth: 180 }} />
          </div>
          <div className="bc-cob">
            <div><b>{n(cobertura.ativos)}</b><span>contatos ativos</span></div>
            <div><b>{n(cobertura.wa)}</b><span>WhatsApp com opt-in</span></div>
            <div><b>{n(cobertura.rcs)}</b><span>com RCS (est.)</span></div>
            <div><b>{n(cobertura.email)}</b><span>com e-mail</span></div>
            <div><b>{n(cobertura.li)}</b><span>no LinkedIn (est.)</span></div>
            <div><b>{n(cobertura.con)}</b><span>já conectados</span></div>
          </div>
          {cobertura.optout > 0 && <p className="note">{n(cobertura.optout)} conta(s) com opt-out ficam de fora de todas as réguas.</p>}
          </>)}
        </div>
        <div className="card">
          <h2>Régua</h2>
          <div className="row">
            <select onChange={(e) => carregar(e.target.value)} defaultValue={REGUAS[0].id} aria-label="Carregar régua">
              <optgroup label="Modelos">{REGUAS.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</optgroup>
              {salvas.length > 0 && <optgroup label="Salvas neste navegador">{salvas.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</optgroup>}
            </select>
            <input value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome da régua" style={{ flex: 1, minWidth: 160 }} />
            <button className="sm" onClick={salvar}>Salvar</button>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>{REGUAS.find((r) => r.nome === nome)?.descricao ?? `${passos.length} passos em ${passos.length ? Math.max(...passos.map((p) => p.dia)) + 1 : 0} dias.`}</p>
          <div className="row" style={{ marginTop: 6 }}>
            <label className="muted row" style={{ gap: 6 }}><input type="checkbox" checked={smsFallback} onChange={(e) => { setSmsFallback(e.target.checked); setSim(null); }} style={{ minHeight: 0 }} />Sem RCS no aparelho, enviar SMS</label>
            <button className="pri" style={{ marginLeft: 'auto' }} disabled={!ligados.length || !alvo.length || bloqueios > 0} onClick={rodar} title={bloqueios ? 'Corrija os passos marcados em vermelho' : undefined}>▶ Simular régua com {n(alvo.length)} contatos</button>
          </div>
          {bloqueios > 0 && <p className="rD" style={{ fontSize: 13, margin: '6px 0 0' }}>{bloqueios} passo(s) passam do limite do canal. Corrija para simular.</p>}
        </div>
      </div>

      <div className="grid bc-main">
        <div className="card bc-passos">
          <h2>Passos</h2>
          <ol>
            {[...passos].sort((a, b) => a.dia - b.dia).map((p) => { const c = CANAIS[p.canal], v = validacoes[p.id], r = sim?.porPasso.find((x) => x.passo === p.id); return (
              <li key={p.id} className={`${p.id === selPasso ? 'on' : ''} ${p.desligado ? 'bc-off' : ''}`}>
                <button className="bc-passo" onClick={() => setSelPasso(p.id)}>
                  <span className="bc-dia">D{p.dia}</span>
                  <span className="bc-canal" style={{ background: c.cor }}>{c.curto}</span>
                  <span className="bc-cond">{p.desligado ? 'Desativado' : CONDICOES[p.condicao]}</span>
                  {p.desligado ? null : v?.erros.length ? <span className="rD">●</span> : v?.avisos.length ? <span className="rC">●</span> : null}
                  {r && <span className="bc-mini">{n(r.enviados)} env · {n(r.respostas)} resp</span>}
                </button>
                <button className="sm" onClick={() => up(p.id, { desligado: !p.desligado })} aria-label={`${p.desligado ? 'Ativar' : 'Desativar'} passo D${p.dia} ${c.curto}`}>{p.desligado ? 'Ativar' : 'Desativar'}</button>
              </li>); })}
          </ol>
          <div className="bc-add">
            <span className="note">Canais da régua: clique para ativar ou desativar</span>
            <div className="row">{ORDEM_CANAIS.map((id) => { const meus = passos.filter((p) => p.canal === id), on = meus.some((p) => !p.desligado), nomeC = CANAIS[id].curto; return !meus.length
              ? <button key={id} className="sm" onClick={() => add(id)} aria-label={`Adicionar ${nomeC}`}>+ {nomeC}</button>
              : <span key={id} className="bc-chave"><button className="sm" aria-pressed={on} title={on ? `Desativar ${nomeC}` : `Ativar ${nomeC}`} style={on ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined} onClick={() => alternarCanal(id)}>{on ? '✓' : '○'} {nomeC}</button><button className="sm" onClick={() => add(id)} aria-label={`Adicionar outro passo de ${nomeC}`} title={`Outro passo de ${nomeC}`}>+</button></span>; })}</div>
          </div>
        </div>

        <div className="card">
          {passo ? <Editor passo={passo} v={validacoes[passo.id]} amostra={contatoPrev} onChange={(p) => up(passo.id, p)} onRemove={() => remover(passo.id)} /> : <p className="muted">Escolha ou adicione um passo.</p>}
          {passo?.desligado && <p className="rC note" style={{ marginTop: 14 }}>Passo desativado: não entra na simulação nem no envio. <button type="button" className="bc-link" onClick={() => up(passo.id, { desligado: false })}>Ativar de novo</button></p>}
          {passo?.canal === 'rcs' && !passo.desligado && <RotasRcs digitados={digitados} passo={passo} alvo={alvo} vendedor={vendedor} podeEnviar={podeEnviar} bloqueado={(validacoes[passo.id]?.erros.length ?? 0) > 0} />}
          {passo?.canal === 'whatsapp' && !passo.desligado && <EnvioWhatsapp modulo={modulo} digitados={digitados} passo={passo} alvo={alvo} vendedor={vendedor} podeEnviar={podeEnviar} />}
        </div>

        <div className="card bc-prev-card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Prévia</h2>
            <select value={contatoPrev?.id ?? ''} onChange={(e) => setSelContato(e.target.value)} aria-label="Contato da prévia" style={{ maxWidth: 220 }}>
              {alvo.slice(0, 300).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.nome !== c.empresa ? ` · ${c.empresa}` : ''}</option>)}
            </select>
          </div>
          {passo && contatoPrev ? <Preview diretrizes={semBase ? diretrizes : ''} passo={passo} c={contatoPrev} vendedor={vendedor} conversa={sim?.porContato.find((x) => x.contato.id === contatoPrev.id)?.conversa ?? null} /> : <p className="muted">Sem contato no público.</p>}
        </div>
      </div>

      {sim && <Resultado sim={sim} passos={passos} sel={selContato} onSel={setSelContato} />}
    </div>
  );
}

function Editor({ passo, v, amostra, onChange, onRemove }: { passo: Passo; v: { erros: string[]; avisos: string[] }; amostra?: Contato; onChange: (p: Partial<Passo>) => void; onRemove: () => void }) {
  const c = CANAIS[passo.canal];
  const len = (t?: string) => (amostra ? preencher(t ?? '', amostra).length : (t ?? '').length);
  const Cont = ({ t, max, rec }: { t?: string; max: number; rec?: number }) => { const l = len(t); return <span className={`bc-cont ${l > max ? 'rD' : rec && l > rec ? 'rC' : ''}`}>{n(l)} / {n(max)}</span>; };
  return (<>
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <h2 style={{ margin: 0 }}><span className="bc-canal" style={{ background: c.cor }}>{c.curto}</span> {c.nome}</h2>
      <button className="sm" onClick={onRemove} aria-label="Remover passo">Remover</button>
    </div>
    <p className="note" style={{ margin: '6px 0 0' }}>Requer {c.requisito}. {c.regra}</p>
    <div className="row" style={{ marginTop: 10 }}>
      <label className="f" style={{ margin: 0 }}><label>Dia</label><input type="number" min={0} max={90} value={passo.dia} onChange={(e) => onChange({ dia: Math.max(0, Number(e.target.value)) })} style={{ width: 80 }} /></label>
      <label className="f" style={{ margin: 0, flex: 1 }}><label>Para quem</label>
        <select value={passo.condicao} onChange={(e) => onChange({ condicao: e.target.value as Condicao })}>{(Object.keys(CONDICOES) as Condicao[]).map((k) => <option key={k} value={k}>{CONDICOES[k]}</option>)}</select></label>
    </div>
    {FORMATOS[passo.canal] && (
      <div className="f"><label>Formato</label>
        <div className="row" style={{ gap: 6 }}>{FORMATOS[passo.canal]!.map((fm) => <button key={fm.id} className="sm" aria-pressed={(passo.formato ?? 'texto') === fm.id} style={(passo.formato ?? 'texto') === fm.id ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined}
          onClick={() => onChange({ formato: fm.id as Formato, ...((fm.id === 'midia' || fm.id === 'foto') && !midiaDe(passo.midia, fm.id === 'foto' ? 'foto' : 'video') ? { midia: 'maquinario' } : {}), ...(fm.id === 'foto' && !passo.linkTexto ? { linkTexto: 'Abrir o site' } : {}), ...(fm.id === 'carrossel' && !passo.cards?.length ? { cards: CARDS_PADRAO.map((x) => ({ ...x })) } : {}) })}>{fm.nome}</button>)}</div>
      </div>)}
    {passo.formato === 'midia' && <EscolherMidia key={`${passo.id}-v`} tipo="video" valor={passo.midia} onChange={(midia) => onChange({ midia })} rotulo={`Vídeo curto (MP4 de até ${LIMITES_MIDIA.whatsapp.videoMB} MB)`} />}
    {passo.formato === 'foto' && <EscolherMidia key={`${passo.id}-f`} tipo="foto" valor={passo.midia} onChange={(midia) => onChange({ midia })} rotulo="Foto (JPG ou PNG)" />}
    {FORMATOS[passo.canal] && passo.formato !== 'carrossel' && (
      <div className="row">
        <div className="f" style={{ flex: '2 1 200px' }}><label htmlFor="bc-link">Link do botão{passo.formato === 'foto' ? '' : ' (opcional)'}</label><input id="bc-link" type="url" inputMode="url" value={passo.link ?? ''} onChange={(e) => onChange({ link: e.target.value, ...(passo.linkTexto == null ? { linkTexto: 'Abrir o site' } : {}) })} placeholder="https://www.seusite.com.br" /></div>
        <div className="f" style={{ flex: '1 1 140px' }}><label htmlFor="bc-linktexto">Texto do botão (até {LINK_MAX.texto})</label><input id="bc-linktexto" value={passo.linkTexto ?? ''} maxLength={LINK_MAX.texto} onChange={(e) => onChange({ linkTexto: e.target.value })} placeholder="Abrir o site" /></div>
      </div>)}
    {passo.formato === 'carrossel' && <CardsEditor canal={passo.canal as 'whatsapp' | 'rcs'} cards={passo.cards ?? []} onChange={(cards) => onChange({ cards })} />}
    {c.campos.filter((f) => !(passo.formato === 'carrossel' && (passo.canal === 'rcs' || f.id === 'botoes'))).map((f) => {
      if (f.id === 'botoes') return (
        <div className="f" key={f.id}><label>{f.rotulo}</label><textarea rows={3} value={passo.botoes ?? ''} onChange={(e) => onChange({ botoes: e.target.value })} style={{ minHeight: 70 }} /></div>);
      const val = f.id === 'assunto' ? passo.assunto : f.id === 'titulo' ? passo.titulo : passo.texto;
      const set = (t: string) => onChange(f.id === 'assunto' ? { assunto: t } : f.id === 'titulo' ? { titulo: t } : { texto: t });
      const big = f.id === 'texto';
      return (
        <div className="f" key={f.id}>
          <label className="row" style={{ justifyContent: 'space-between' }}><span>{f.rotulo}</span><Cont t={val} max={f.max} rec={f.recomendado} /></label>
          {big ? <textarea rows={passo.canal === 'li_convite' ? 4 : 8} value={val ?? ''} onChange={(e) => set(e.target.value)} /> : <input value={val ?? ''} onChange={(e) => set(e.target.value)} />}
        </div>);
    })}
    <div className="row bc-vars"><span className="note">Variáveis:</span>{VARIAVEIS.map((x) => <button key={x} className="sm" onClick={() => onChange({ texto: `${passo.texto}{{${x}}}` })}>{`{{${x}}}`}</button>)}</div>
    {passo.canal === 'li_convite' && <p className="note">Limite rígido do LinkedIn: 300 caracteres com as variáveis já preenchidas. O contador usa o contato da prévia; a validação usa o maior do público.</p>}
    {v.erros.map((e) => <p key={e} className="rD" style={{ fontSize: 13, margin: '4px 0' }}>✕ {e}</p>)}
    {v.avisos.map((e) => <p key={e} className="rC" style={{ fontSize: 13, margin: '4px 0' }}>! {e}</p>)}
  </>);
}

const CARDS_PADRAO: Card[] = [
  { titulo: 'Colheitadeira e trator', texto: 'Carta de R$ 1 mi em 100 meses, sem juros compostos.', midia: 'maquinario', botoes: 'Simular máquina' },
  { titulo: 'Silos e armazém', texto: 'Armazene a safra e venda na melhor hora.', midia: 'silos', botoes: 'Simular silo' },
  { titulo: 'Frota de caminhões', texto: 'Graneleiros para escoar a colheita.', midia: 'frota', botoes: 'Simular frota' },
];
function CardsEditor({ canal, cards, onChange }: { canal: 'whatsapp' | 'rcs'; cards: Card[]; onChange: (c: Card[]) => void }) {
  const L = LIMITES_MIDIA[canal], up = (i: number, p: Partial<Card>) => onChange(cards.map((c, j) => (j === i ? { ...c, ...p } : c)));
  return (
    <div className="f"><label>Cards do carrossel ({cards.length} de {L.cardsMin}–{L.cardsMax}; {canal === 'whatsapp' ? `texto até ${L.cardTexto}, ${L.cardBotoes} botões por card, mesma mídia em todos` : `título até ${LIMITES_MIDIA.rcs.cardTitulo}, até ${L.cardBotoes} sugestões`})</label>
      <div className="bc-cards">{cards.map((cd, i) => (
        <div key={i} className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}><b style={{ fontSize: 13 }}>Card {i + 1}</b><button className="sm" onClick={() => onChange(cards.filter((_, j) => j !== i))} disabled={cards.length <= L.cardsMin}>Remover</button></div>
          <div className="row" style={{ marginTop: 6 }}>
            <select value={cd.midia} onChange={(e) => up(i, { midia: e.target.value })} aria-label={`Vídeo do card ${i + 1}`}>{Object.entries(MIDIAS).map(([id, m]) => <option key={id} value={id}>🎬 {m.nome}</option>)}</select>
            {canal === 'rcs' && <input value={cd.titulo ?? ''} onChange={(e) => up(i, { titulo: e.target.value })} placeholder="Título" aria-label={`Título do card ${i + 1}`} style={{ flex: 1 }} />}
          </div>
          <textarea rows={2} value={cd.texto} onChange={(e) => up(i, { texto: e.target.value })} aria-label={`Texto do card ${i + 1}`} style={{ marginTop: 6, minHeight: 56 }} />
          <input value={(cd.botoes ?? '').replace(/\n/g, ' | ')} onChange={(e) => up(i, { botoes: e.target.value.split('|').map((x) => x.trim()).join('\n') })} placeholder="Botões separados por |" aria-label={`Botões do card ${i + 1}`} style={{ marginTop: 6, width: '100%' }} />
        </div>))}
      </div>
      {cards.length < L.cardsMax && <button className="sm" style={{ marginTop: 8 }} onClick={() => onChange([...cards, { titulo: 'Novo card', texto: '', midia: 'maquinario', botoes: '' }])}>+ Card</button>}
    </div>
  );
}

const ST_COR: Record<string, string> = { 'reunião agendada': 'rA', 'com vendedor': 'rA', respondeu: 'rC', 'opt-out': 'rD', 'fora da régua': 'rD', 'concluiu sem resposta': 'neutro', 'em régua': 'neutro' };
function Resultado({ sim, passos, sel, onSel }: { sim: Simulacao; passos: Passo[]; sel: string | null; onSel: (id: string) => void }) {
  const t = sim.totais, [filtro, setFiltro] = useState('');
  const linhas = sim.porContato.filter((x) => !filtro || x.status === filtro);
  const det = sim.porContato.find((x) => x.contato.id === sel);
  const semanas = Object.entries(sim.limites.convitesSemana);
  return (<>
    <div className="grid g4" style={{ marginTop: 14 }}>
      <div className="card kpi"><span>Alcançados</span><b>{n(t.alcancados)}</b><small>{pct(t.alcancados, t.ativos)} dos {n(t.ativos)} ativos</small></div>
      <div className="card kpi"><span>Responderam</span><b>{n(t.responderam)}</b><small>{pct(t.responderam, t.alcancados)} dos alcançados</small></div>
      <div className="card kpi hi"><span>Reuniões agendadas</span><b>{n(t.reunioes)}</b><small>+ {n(t.vendedor)} passadas ao vendedor pelo agente</small></div>
      <div className="card kpi"><span>Opt-out</span><b>{n(t.optouts)}</b><small>saem de todas as réguas · {sim.duracao + 1} dias de régua</small></div>
    </div>
    <div className="card scroll" style={{ marginTop: 14 }}>
      <h2>Funil por passo</h2>
      <table><thead><tr><th>Dia</th><th>Canal</th><th>Para quem</th><th className="n">Elegíveis</th><th className="n">Enviados</th><th className="n">Entregues</th><th className="n">Abertos/lidos</th><th className="n">Respostas</th><th className="n">Positivas</th><th>Não enviados (motivo)</th></tr></thead>
        <tbody>{sim.porPasso.map((r) => { const p = passos.find((x) => x.id === r.passo)!; return (
          <tr key={r.passo}><td>D{r.dia}</td><td><span className="bc-canal" style={{ background: CANAIS[r.canal].cor }}>{CANAIS[r.canal].curto}</span></td><td className="muted">{CONDICOES[p.condicao]}</td>
            <td className="n">{n(r.elegiveis)}</td><td className="n">{n(r.enviados)}</td><td className="n">{n(r.entregues)}</td><td className="n">{n(r.abertos)} <span className="note">{pct(r.abertos, r.entregues)}</span></td><td className="n">{n(r.respostas)} <span className="note">{pct(r.respostas, r.entregues)}</span></td><td className="n">{n(r.positivas)}</td>
            <td className="note">{Object.entries(r.pulados).map(([m, k]) => `${m}: ${k}`).join(' · ') || '—'}</td></tr>); })}</tbody></table>
      <p className="note" style={{ marginTop: 8 }}>Limites usados: {sim.limites.inmails}/{LIMITES.inmailMes} créditos de InMail · convites por semana {semanas.length ? semanas.map(([w, k]) => `S${Number(w) + 1}: ${k}/${LIMITES.convitesSemana}`).join(', ') : '0'}. Taxas de abertura e resposta são premissas por canal; troque pelas reais depois do primeiro envio.</p>
    </div>
    <div className="grid bc-res" style={{ marginTop: 14 }}>
      <div className="card scroll">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Contatos</h2>
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar por desfecho"><option value="">Todos os desfechos</option>{['reunião agendada', 'com vendedor', 'respondeu', 'concluiu sem resposta', 'opt-out', 'fora da régua'].map((s) => <option key={s}>{s}</option>)}</select></div>
        <table style={{ marginTop: 8 }}><thead><tr><th>Contato</th><th>Empresa</th><th>Último toque</th><th>Desfecho</th></tr></thead>
          <tbody>{linhas.slice(0, 200).map((x) => { const u = [...x.eventos].reverse().find((e) => e.tipo !== 'pulado'); return (
            <tr key={x.contato.id} className={x.contato.id === sel ? 'bc-sel' : ''} onClick={() => onSel(x.contato.id)} style={{ cursor: 'pointer' }}>
              <td>{x.contato.nome}{x.conversa && <span className="pill" style={{ marginLeft: 6 }}>agente</span>}</td><td className="muted">{x.contato.empresa}</td>
              <td className="muted">{u ? `D${u.dia} ${CANAIS[u.canal as CanalId]?.curto ?? 'Agente'} · ${u.detalhe}` : '—'}</td><td className={ST_COR[x.status]}>{x.status}</td></tr>); })}</tbody></table>
        {linhas.length > 200 && <p className="note">Mostrando 200 de {n(linhas.length)}.</p>}
      </div>
      <div className="card">
        {det ? (<>
          <h2>{det.contato.nome}</h2>
          <p className="muted" style={{ marginTop: -4 }}>{det.contato.empresa} · {det.contato.municipio ?? 'sem município'}{det.contato.uf ? `/${det.contato.uf}` : ''} · LinkedIn {det.perfil.linkedin ? `${det.perfil.grau}º grau` : 'não encontrado'} · {det.perfil.rcs ? 'RCS ativo' : 'sem RCS'}</p>
          <ol className="bc-tl">{det.eventos.map((e, i) => (
            <li key={i} className={`t-${e.tipo}`}><span className="bc-dia">D{e.dia} {e.hora}</span><span className="bc-canal" style={{ background: e.canal === 'agente' ? '#25D366' : CANAIS[e.canal].cor }}>{e.canal === 'agente' ? 'Agente' : CANAIS[e.canal].curto}</span><span>{e.detalhe}</span></li>))}
          </ol>
          {det.conversa && <p className="note">A conversa do agente aparece na prévia ao escolher este contato e um passo de WhatsApp.</p>}
        </>) : <p className="muted">Escolha um contato para ver a linha do tempo.</p>}
      </div>
    </div>
  </>);
}
