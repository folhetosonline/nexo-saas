'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { MIDIAS, preencher, type Contato } from '@/lib/broadcast/canais';
import type { Criterio } from '@/lib/engines/propensao';
import { OBJETIVOS, type Objetivo } from '@/lib/broadcast/objetivos';

export type Row = {
  id: string; nome: string; cargo: string | null; empresa: string; municipio: string | null; uf: string | null; cultura: string | null; areaHa: number | null; etapa: string | null; tipo: 'produtor' | 'instituicao';
  score: number; faixa: 'quente' | 'morno' | 'frio'; criterios: Criterio[]; carta: number; bem: string; parcela: number; podeEnviar: boolean; motivoNao: string | null; tel: string | null;
};
type Camp = { id?: string; nome: string; formato: 'texto' | 'card'; titulo: string; texto: string; midia: string; botoes: string; cta: string; destino: string };
type CampSalva = Camp & { id: string; slug: string; url: string; midiaUrl: string | null; createdAt: string; stats: { enviados: number; entregues: number; lidas: number; rcs: number; sms: number; falhas: number; aberturas: number; interesses: number } };
type Rem = { id: string; nome: string; principal: boolean; rcs: boolean; testes: string[] };
type Sug = { titulo: string; texto: string; botoes: string[]; formato: 'texto' | 'card'; dicas: string[]; fonte: 'claude' | 'regras'; erro?: string };

const n = (v: number) => v.toLocaleString('pt-BR');
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const FX: Record<Row['faixa'], string> = { quente: 'rA', morno: 'rC', frio: 'neutro' };
const VARS = ['primeiro_nome', 'municipio', 'cultura', 'area', 'carta', 'bem', 'parcela', 'vendedor', 'link'];
const LOTE = 50;
const NOVA: Camp = { nome: '', formato: 'card', titulo: '{{bem}} sem hipotecar a fazenda', texto: '{{primeiro_nome}}, produtores de {{cultura}} em {{municipio}} estão trocando financiamento por consórcio: {{carta}} para {{bem}}, parcela de {{parcela}}/mês e garantia no próprio bem. Posso te mandar a simulação?', midia: 'maquinario', botoes: 'Quero a simulação\nAgora não', cta: 'Quero uma simulação', destino: '' };

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
  return j as T;
}

/** Texto como o contato vai ver: variáveis do contato e da oferta preenchidas. */
function render(t: string, r: Row | undefined, vendedor: string, link: string) {
  if (!r) return t;
  const c: Contato = { id: r.id, nome: r.nome, cargo: r.cargo, empresa: r.empresa, contaId: '', tipo: r.tipo, municipio: r.municipio, uf: r.uf, cultura: r.cultura, areaHa: r.areaHa, etapa: r.etapa, email: null, telefone: null, whatsappOptIn: false, optOut: false };
  return preencher(t.replace(/\{\{\s*carta\s*\}\}/g, brl(r.carta)).replace(/\{\{\s*bem\s*\}\}/g, r.bem).replace(/\{\{\s*parcela\s*\}\}/g, brl(r.parcela)).replace(/\{\{\s*link\s*\}\}/g, link), c, vendedor);
}

export function Maquina({ rows, pesos, vendedor, podeEnviar }: { rows: Row[]; pesos: Record<string, number>; vendedor: string; podeEnviar: boolean }) {
  // ---------- ranking ----------
  const [faixa, setFaixa] = useState(''), [uf, setUf] = useState(''), [soOpt, setSoOpt] = useState(false), [q, setQ] = useState(''), [aberto, setAberto] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set()), [limite, setLimite] = useState(100);
  const ufs = useMemo(() => [...new Set(rows.map((r) => r.uf).filter(Boolean))].sort() as string[], [rows]);
  const vis = useMemo(() => rows.filter((r) => (!faixa || r.faixa === faixa) && (!uf || r.uf === uf) && (!soOpt || r.podeEnviar)
    && (!q || `${r.nome} ${r.empresa} ${r.municipio} ${r.cultura}`.toLowerCase().includes(q.toLowerCase()))), [rows, faixa, uf, soOpt, q]);
  const cont = useMemo(() => ({ quente: rows.filter((r) => r.faixa === 'quente').length, morno: rows.filter((r) => r.faixa === 'morno').length, opt: rows.filter((r) => r.podeEnviar).length, quenteOpt: rows.filter((r) => r.faixa === 'quente' && r.podeEnviar).length }), [rows]);
  const marcar = (id: string) => setSel((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const selecionados = rows.filter((r) => sel.has(r.id)), enviaveis = selecionados.filter((r) => r.podeEnviar);

  // ---------- campanha ----------
  const [camp, setCamp] = useState<Camp>(NOVA), [link, setLink] = useState<string | null>(null), [salvas, setSalvas] = useState<CampSalva[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [ocupado, setOcupado] = useState(false);
  const up = (p: Partial<Camp>) => { setCamp((c) => ({ ...c, ...p })); setMsg(null); };
  const [midiaModo, setMidiaModo] = useState<'lib' | 'propria' | 'nenhuma'>('lib');
  const carregarSalvas = useCallback(() => api<{ campanhas: CampSalva[] }>('/api/campanhas').then((j) => setSalvas(j.campanhas)).catch(() => {}), []);
  const [rems, setRems] = useState<Rem[]>([]), [rem, setRem] = useState(''), [numTeste, setNumTeste] = useState('');
  useEffect(() => { carregarSalvas(); api<{ remetentes: Rem[] }>('/api/broadcast/rcs').then((j) => setRems(j.remetentes ?? [])).catch(() => {}); }, [carregarSalvas]);

  const salvar = async (): Promise<string> => {
    const j = await api<{ id: string; url: string }>('/api/campanhas', { ...camp, nome: camp.nome || camp.titulo.replace(/\{\{.*?\}\}/g, '').trim() || 'Campanha', midia: midiaModo === 'nenhuma' ? '' : camp.midia });
    setCamp((c) => ({ ...c, id: j.id })); setLink(j.url); carregarSalvas(); return j.id;
  };
  const rodar = async (fn: () => Promise<string>) => { setOcupado(true); setMsg(null); try { setMsg({ ok: true, t: await fn() }); } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); } setOcupado(false); };
  const [confirma, setConfirma] = useState<null | 'massa' | string>(null);
  const [prog, setProg] = useState<string | null>(null);
  const enviar = (modo: 'teste' | 'contatos', ids: string[] = []) => rodar(async () => {
    const id = await salvar();
    if (modo === 'teste') { const r = await api<{ enviados: number; resultado: { erro?: string }[] }>(`/api/campanhas/${id}/enviar`, { modo, senderId: rem || undefined, numeroTeste: numTeste.trim() || undefined }); const f = r.resultado.filter((x) => x.erro); if (f.length) throw new Error(f.map((x) => x.erro).join('; ')); return `Teste enviado para ${r.enviados} número(s). Confira no celular.`; }
    let ok = 0, erros: string[] = [];
    for (let i = 0; i < ids.length; i += LOTE) {
      setProg(`Enviando ${Math.min(i + LOTE, ids.length)} de ${ids.length}…`);
      const r = await api<{ enviados: number; resultado: { erro?: string }[] }>(`/api/campanhas/${id}/enviar`, { modo, contatoIds: ids.slice(i, i + LOTE), senderId: rem || undefined, confirmar: true });
      ok += r.enviados; erros = erros.concat(r.resultado.filter((x) => x.erro).map((x) => x.erro!));
    }
    setProg(null); setConfirma(null); carregarSalvas();
    return `${ok} mensagem(ns) aceita(s) pela Twilio.${erros.length ? ` ${erros.length} com erro: ${[...new Set(erros)].slice(0, 3).join('; ')}` : ' Acompanhe entregas, aberturas do link e pedidos de simulação em Campanhas, abaixo.'}`;
  }).finally(() => setProg(null));

  // ---------- IA ----------
  const [obj, setObj] = useState<Objetivo>('primeiro'), [pedido, setPedido] = useState(''), [sug, setSug] = useState<Sug | null>(null), [iaOcupada, setIaOcupada] = useState(false), [iaErro, setIaErro] = useState<string | null>(null);
  const pedirIa = async () => {
    setIaOcupada(true); setIaErro(null);
    try { setSug(await api<Sug>('/api/campanhas/ia', { objetivo: obj, formato: camp.formato, titulo: camp.titulo, texto: camp.texto, pedido, contatoIds: selecionados.map((r) => r.id) })); }
    catch (e) { setIaErro(e instanceof Error ? e.message : String(e)); }
    setIaOcupada(false);
  };

  const amostra = selecionados[0] ?? vis.find((r) => r.podeEnviar) ?? vis[0];
  const linkPrev = link ? `${link}?r=…` : 'https://…/o/…';
  const midiaUrl = midiaModo === 'nenhuma' ? '' : MIDIAS[camp.midia] ? MIDIAS[camp.midia].poster : camp.midia;
  const cartaoRcs = camp.formato === 'card';
  const nTexto = render(camp.texto, amostra, vendedor, linkPrev).length;

  return (
    <div className="bc mv">
      <div className="grid g4">
        <div className="card kpi hi"><span>Quentes (70+)</span><b>{n(cont.quente)}</b><small>{n(cont.quenteOpt)} já com opt-in</small></div>
        <div className="card kpi"><span>Mornos (50–69)</span><b>{n(cont.morno)}</b><small>de {n(rows.length)} contatos de produtores</small></div>
        <div className="card kpi"><span>Podem receber agora</span><b>{n(cont.opt)}</b><small>celular válido + opt-in de SMS/RCS</small></div>
        <div className="card kpi"><span>Selecionados</span><b>{n(sel.size)}</b><small>{n(enviaveis.length)} com opt-in</small></div>
      </div>

      <div className="grid mv-main" style={{ marginTop: 14 }}>
        <div className="card scroll">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Quem tem mais chance de comprar consórcio</h2>
            <details className="note"><summary>Como a nota é calculada</summary>
              <p style={{ maxWidth: 420 }}>Nota de 0 a 100, soma de 7 critérios: porte da área ({pesos.porte}), saúde de crédito do Agro-Sense ({pesos.credito}), momento no pipeline ({pesos.momento}), cultura que renova máquina e silo ({pesos.cultura}), engajamento nos últimos 30 dias ({pesos.engajamento}), região foco ({pesos.regiao}) e CAR ({pesos.car}). A carta sugerida é a que deixa a parcela em cerca de 15% da margem anual da área (soja a R$ 140/sc, 18 sc/ha). Clique numa linha para ver o motivo de cada ponto.</p></details></div>
          <div className="row" style={{ marginTop: 8 }}>
            <select value={faixa} onChange={(e) => setFaixa(e.target.value)} aria-label="Faixa"><option value="">Todas as faixas</option><option value="quente">Quentes</option><option value="morno">Mornos</option><option value="frio">Frios</option></select>
            <select value={uf} onChange={(e) => setUf(e.target.value)} aria-label="UF"><option value="">Todas as UFs</option>{ufs.map((u) => <option key={u}>{u}</option>)}</select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, fazenda, município, cultura" aria-label="Buscar" style={{ flex: 1, minWidth: 160 }} />
            <label className="muted row" style={{ gap: 6 }}><input type="checkbox" checked={soOpt} onChange={(e) => setSoOpt(e.target.checked)} style={{ minHeight: 0 }} />Só com opt-in</label>
          </div>
          <div className="row" style={{ marginTop: 6, gap: 6 }}>
            <button className="sm" onClick={() => setSel(new Set(rows.filter((r) => r.faixa === 'quente' && r.podeEnviar).map((r) => r.id)))}>Selecionar quentes com opt-in</button>
            <button className="sm" onClick={() => setSel(new Set(vis.filter((r) => r.podeEnviar).slice(0, LOTE).map((r) => r.id)))}>Top {LOTE} da lista com opt-in</button>
            {sel.size > 0 && <button className="sm" onClick={() => setSel(new Set())}>Limpar seleção</button>}
          </div>
          <table style={{ marginTop: 8 }}><thead><tr><th></th><th>#</th><th>Contato</th><th>Local · lavoura</th><th>Nota</th><th>Oferta sugerida</th><th>Pode receber?</th></tr></thead>
            <tbody>{vis.slice(0, limite).map((r, i) => (<Fragment key={r.id}>
              <tr className={sel.has(r.id) ? 'bc-sel' : ''}>
                <td><input type="checkbox" checked={sel.has(r.id)} onChange={() => marcar(r.id)} aria-label={`Selecionar ${r.nome}`} style={{ minHeight: 0 }} /></td>
                <td className="n note">{i + 1}</td>
                <td style={{ cursor: 'pointer' }} onClick={() => setAberto(aberto === r.id ? null : r.id)}><b>{r.nome}</b>{r.nome !== r.empresa && <><br /><span className="note">{r.empresa}</span></>}</td>
                <td className="note">{r.municipio ?? '—'}{r.uf ? `/${r.uf}` : ''}<br />{r.areaHa ? `${n(r.areaHa)} ha` : 'área ?'} · {r.cultura ?? 'cultura ?'}</td>
                <td style={{ cursor: 'pointer', minWidth: 110 }} onClick={() => setAberto(aberto === r.id ? null : r.id)}><div className="mv-nota"><i style={{ width: `${r.score}%` }} className={FX[r.faixa]} /></div><span className={FX[r.faixa]}><b>{r.score}</b> {r.faixa}</span></td>
                <td className="note">{brl(r.carta)} · {r.bem}<br />{brl(r.parcela)}/mês</td>
                <td className="note">{r.podeEnviar ? <span className="ok">sim · {r.tel}</span> : <span className="rC">{r.motivoNao}</span>}
                  {r.podeEnviar && podeEnviar && <><br /><button className="sm" style={{ marginTop: 4 }} onClick={() => setConfirma(r.id)}>Enviar só para ele</button></>}</td>
              </tr>
              {aberto === r.id && <tr><td colSpan={7}><div className="mv-crit">{r.criterios.map((c) => <div key={c.id}><span>{c.rotulo}</span><div className="tr"><i style={{ width: `${(c.pontos / c.max) * 100}%` }} /></div><b>{c.pontos}/{c.max}</b><small>{c.motivo}</small></div>)}
                {!r.podeEnviar && r.motivoNao !== 'conta com opt-out' && <p className="note">Para enviar, abra a ficha da conta, cadastre o celular e registre o opt-in de SMS/RCS.</p>}</div></td></tr>}
            </Fragment>))}</tbody></table>
          {vis.length > limite && <button className="sm" style={{ marginTop: 8 }} onClick={() => setLimite(limite + 200)}>Mostrar mais ({n(vis.length - limite)})</button>}
          {!vis.length && <p className="muted">Nenhum contato com esses filtros.</p>}
        </div>

        <div className="mv-dir">
          <div className="card">
            <h2>Mensagem</h2>
            <div className="f"><label htmlFor="mv-nome">Nome da campanha (interno)</label><input id="mv-nome" value={camp.nome} onChange={(e) => up({ nome: e.target.value })} placeholder="Ex.: Colheitadeira MT dezembro" /></div>
            <div className="f"><label>Formato</label><div className="row" style={{ gap: 6 }}>
              {(['card', 'texto'] as const).map((f) => <button key={f} className="sm" aria-pressed={camp.formato === f} style={camp.formato === f ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined} onClick={() => up({ formato: f })}>{f === 'card' ? 'Criativo (card rico)' : 'Somente texto + link'}</button>)}</div>
              <p className="note">{cartaoRcs ? 'Card com imagem ou vídeo, título, texto, sugestões e o botão “Ver a oferta” com o link rastreável. Sem RCS, sai SMS curto.' : 'Texto com o link rastreável ({{link}}); se não escrever {{link}}, ele vai no fim. Funciona igual em RCS e SMS.'}</p></div>
            {cartaoRcs && <div className="f"><label htmlFor="mv-tit">Título do card</label><input id="mv-tit" value={camp.titulo} onChange={(e) => up({ titulo: e.target.value })} maxLength={200} /></div>}
            <div className="f"><label htmlFor="mv-txt" className="row" style={{ justifyContent: 'space-between' }}><span>Texto</span><span className={`bc-cont ${nTexto > (cartaoRcs ? 1500 : 900) ? 'rD' : ''}`}>{n(nTexto)} / {cartaoRcs ? '1.500' : '900'}</span></label>
              <textarea id="mv-txt" rows={6} value={camp.texto} onChange={(e) => up({ texto: e.target.value })} /></div>
            <div className="row bc-vars"><span className="note">Variáveis:</span>{VARS.filter((v) => cartaoRcs ? v !== 'link' : true).map((v) => <button key={v} className="sm" onClick={() => up({ texto: `${camp.texto}{{${v}}}` })}>{`{{${v}}}`}</button>)}</div>
            <div className="f"><label>Mídia</label>
              <div className="row" style={{ gap: 6 }}>{([['lib', 'Biblioteca'], ['propria', 'Minha imagem ou vídeo'], ['nenhuma', 'Sem mídia']] as const).map(([k, l]) => <button key={k} className="sm" aria-pressed={midiaModo === k} style={midiaModo === k ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined} onClick={() => { setMidiaModo(k); if (k === 'lib' && !MIDIAS[camp.midia]) up({ midia: 'maquinario' }); if (k === 'propria' && MIDIAS[camp.midia]) up({ midia: '' }); }}>{l}</button>)}</div>
              {midiaModo === 'lib' && <select value={camp.midia} onChange={(e) => up({ midia: e.target.value })} style={{ marginTop: 6 }} aria-label="Mídia da biblioteca">{Object.entries(MIDIAS).map(([k, m]) => <option key={k} value={k}>{m.nome}</option>)}</select>}
              {midiaModo === 'propria' && <><input value={camp.midia} onChange={(e) => up({ midia: e.target.value.trim() })} placeholder="https://.../criativo.jpg ou .mp4" style={{ marginTop: 6, width: '100%' }} aria-label="Link da mídia" />
                <p className="note">Link público https terminado em .jpg, .png, .gif ou .mp4 (até 5 MB para imagem). Dá para subir no Google Drive com link público direto, no Canva (exportar e copiar link) ou no seu site.</p></>}
            </div>
            {cartaoRcs && <div className="f"><label htmlFor="mv-bt">Sugestões de resposta (até 3, uma por linha, 20 caracteres)</label><textarea id="mv-bt" rows={3} value={camp.botoes} onChange={(e) => up({ botoes: e.target.value })} style={{ minHeight: 64 }} /></div>}
            <details><summary className="note">Página da oferta (o link)</summary>
              <div className="f"><label htmlFor="mv-cta">Texto do botão da página</label><input id="mv-cta" value={camp.cta} onChange={(e) => up({ cta: e.target.value })} maxLength={40} /></div>
              <div className="f"><label htmlFor="mv-dest">Depois do clique, levar para (opcional)</label><input id="mv-dest" value={camp.destino} onChange={(e) => up({ destino: e.target.value.trim() })} placeholder="https://wa.me/55... ou https://seusite.com.br" /></div>
            </details>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="sm" disabled={ocupado || !podeEnviar} onClick={() => rodar(async () => { await salvar(); return 'Campanha salva. O link já pode ser compartilhado.'; })}>Salvar e gerar link</button>
              {camp.id && <button className="sm" onClick={() => { setCamp(NOVA); setLink(null); setMidiaModo('lib'); }}>Nova campanha</button>}
            </div>
            {link && <div className="mv-link"><code className="k">{link}</code><button className="sm" onClick={() => navigator.clipboard?.writeText(link)}>Copiar</button><a className="sm" href={link} target="_blank" rel="noreferrer">Abrir</a></div>}
            {link && <p className="note">Este é o link geral para compartilhar onde quiser. Nas mensagens, cada contato recebe o seu próprio link, para a gente saber quem abriu e quem pediu simulação.</p>}
          </div>

          <div className="card" style={{ marginTop: 14 }}>
            <h2>IA de vendas</h2>
            <p className="note">Escreve a mensagem para o público selecionado ({selecionados.length ? `${n(selecionados.length)} contatos` : 'sem seleção: usa quentes e mornos'}) e diz o que deve dar mais resultado, com base no ranking e nos resultados das suas campanhas.</p>
            <div className="row"><select value={obj} onChange={(e) => setObj(e.target.value as Objetivo)} aria-label="Objetivo" style={{ flex: 1 }}>{(Object.keys(OBJETIVOS) as Objetivo[]).map((k) => <option key={k} value={k}>{OBJETIVOS[k]}</option>)}</select></div>
            <input value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Algum pedido? Ex.: mais curto, falar de silo, tom mais formal" style={{ width: '100%', marginTop: 6 }} aria-label="Pedido para a IA" />
            <button className="sm pri" style={{ marginTop: 6 }} disabled={iaOcupada} onClick={pedirIa}>{iaOcupada ? 'Pensando…' : camp.texto ? 'Melhorar minha mensagem com IA' : 'Escrever com IA'}</button>
            {iaErro && <p className="rD note">{iaErro}</p>}
            {sug && (<div className="mv-sug">
              {sug.fonte === 'regras' && <p className="note rC">{sug.erro ? 'A IA não respondeu agora; ' : 'Sem chave de IA no servidor; '}sugestão pelos modelos testados.</p>}
              {sug.titulo && <p style={{ margin: '6px 0 2px' }}><b>{sug.titulo}</b></p>}
              <p style={{ margin: '2px 0', whiteSpace: 'pre-wrap' }}>{sug.texto}</p>
              {sug.botoes.length > 0 && <p className="note">Sugestões: {sug.botoes.join(' · ')}</p>}
              <button className="sm" onClick={() => { up({ titulo: sug.titulo || camp.titulo, texto: sug.texto, botoes: sug.botoes.join('\n') || camp.botoes, formato: sug.formato }); }}>Usar esta mensagem</button>
              <h3 style={{ margin: '10px 0 4px', fontSize: 14 }}>O que deve dar mais resultado</h3>
              <ul className="mv-dicas">{sug.dicas.map((d) => <li key={d}>{d}</li>)}</ul>
            </div>)}
          </div>
        </div>

        <div className="mv-prev">
          <div className="card">
            <h2>Prévia {amostra ? <span className="note">para {amostra.nome}</span> : null}</h2>
            <div className="bc-phone rcs">
              <div className="bc-ph-top"><span className="bc-av" style={{ background: '#1B5E3B' }}>N</span><div><b>NEXO Crédito Agro <span className="bc-ver">✔ verificado</span></b><small>RCS</small></div></div>
              <div className="bc-ph-body">
                <div className="bc-chip">Hoje</div>
                {cartaoRcs ? (<div className="bc-b out mv-card">
                  {midiaUrl && (/\.mp4(\?|$)/i.test(midiaUrl) ? <video src={midiaUrl} muted autoPlay loop playsInline /> : <img src={midiaUrl} alt="" />)}
                  {camp.titulo && <b style={{ display: 'block', margin: '6px 0 2px' }}>{render(camp.titulo, amostra, vendedor, linkPrev)}</b>}
                  <span style={{ whiteSpace: 'pre-wrap' }}>{render(camp.texto, amostra, vendedor, linkPrev)}{'\n\n'}Responda SAIR para não receber.</span>
                </div>) : (<div className="bc-b out">{midiaUrl && <img src={midiaUrl} alt="" style={{ width: '100%', borderRadius: 6, marginBottom: 4 }} />}<span style={{ whiteSpace: 'pre-wrap' }}>{render(camp.texto.includes('{{link}}') ? camp.texto : `${camp.texto}\n{{link}}`, amostra, vendedor, linkPrev)}{'\n\n'}Responda SAIR para não receber.</span></div>)}
                {cartaoRcs && <button className="bc-qr">🔗 Ver a oferta</button>}
                {cartaoRcs && camp.botoes.split('\n').map((b) => b.trim()).filter(Boolean).slice(0, 3).map((b) => <button key={b} className="bc-qr">↩ {b}</button>)}
              </div>
            </div>
          </div>

          <div className="card" style={{ marginTop: 14 }}>
            <h2>Enviar</h2>
            {!podeEnviar ? <p className="note">Seu perfil só visualiza. Envio é para administradores e SDRs.</p> : !rems.length ? <p className="note">Nenhum remetente. Cadastre em <a href="/integracoes#remetentes">Integrações › Remetentes</a>.</p> : (<>
              {rems.length > 1 && <div className="f"><label htmlFor="mv-rem">Remetente</label><select id="mv-rem" value={rem} onChange={(e) => setRem(e.target.value)}>{rems.map((r) => <option key={r.id} value={r.principal ? '' : r.id}>{r.nome}{r.principal ? ' (principal)' : ''}{r.rcs ? '' : ' · só SMS por enquanto'}</option>)}</select></div>}
              <div className="f"><label htmlFor="mv-numteste">Celular para o teste</label><div className="row"><input id="mv-numteste" type="tel" inputMode="tel" value={numTeste} onChange={(e) => setNumTeste(e.target.value)} placeholder={(rems.find((r) => (rem ? r.id === rem : r.principal)) ?? rems[0])?.testes.join(', ') || '(65) 99999-0000'} style={{ flex: 1, minWidth: 150 }} />
                <button className="sm" disabled={ocupado} onClick={() => enviar('teste')}>Enviar teste</button></div></div>
              <p className="note" style={{ marginTop: 8 }}>Para uma pessoa: use “Enviar só para ele” na lista. Para muitas: selecione e dispare (lotes de {LOTE}).</p>
              {confirma === null && <button className="sm pri" disabled={ocupado || !enviaveis.length} onClick={() => setConfirma('massa')}>Disparar para {n(enviaveis.length)} selecionado(s) com opt-in</button>}
              {confirma && (() => { const alvo = confirma === 'massa' ? enviaveis : rows.filter((r) => r.id === confirma); return (
                <div className="bc-confirma" role="alertdialog" aria-label="Confirmar envio">
                  <p style={{ margin: '0 0 6px' }}>Enviar agora para {alvo.length === 1 ? alvo[0].nome : `${n(alvo.length)} celulares`} de verdade? Não dá para desfazer.</p>
                  {selecionados.length > enviaveis.length && confirma === 'massa' && <p className="note rC">{n(selecionados.length - enviaveis.length)} selecionado(s) ficam de fora por falta de celular ou opt-in.</p>}
                  <div className="row"><button className="sm pri" disabled={ocupado} onClick={() => enviar('contatos', alvo.map((r) => r.id))}>{ocupado ? prog ?? 'Enviando…' : 'Sim, enviar'}</button><button className="sm" disabled={ocupado} onClick={() => setConfirma(null)}>Cancelar</button></div>
                </div>); })()}
            </>)}
            {msg && <p className={msg.ok ? 'ok note' : 'rD note'} role="status">{msg.t}</p>}
          </div>
        </div>
      </div>

      <div className="card scroll" style={{ marginTop: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Campanhas</h2><button className="sm" onClick={carregarSalvas}>Atualizar</button></div>
        {salvas.length ? <table style={{ marginTop: 8 }}><thead><tr><th>Campanha</th><th>Formato</th><th className="n">Enviadas</th><th className="n">Entregues</th><th className="n">RCS / SMS</th><th className="n">Abriram o link</th><th className="n">Pediram simulação</th><th>Link</th><th></th></tr></thead>
          <tbody>{salvas.map((c) => <tr key={c.id}><td><b>{c.nome}</b><br /><span className="note">{new Date(c.createdAt).toLocaleDateString('pt-BR')}</span></td><td className="note">{c.formato === 'card' ? 'Criativo' : 'Texto + link'}</td>
            <td className="n">{n(c.stats.enviados)}</td><td className="n">{n(c.stats.entregues)} <span className="note">{pct(c.stats.entregues, c.stats.enviados)}</span></td><td className="n">{n(c.stats.rcs)} / {n(c.stats.sms)}</td>
            <td className="n">{n(c.stats.aberturas)} <span className="note">{pct(c.stats.aberturas, c.stats.entregues)}</span></td><td className="n rA">{n(c.stats.interesses)}</td>
            <td><a className="note" href={c.url} target="_blank" rel="noreferrer">{c.url.replace(/^https?:\/\//, '')}</a></td>
            <td><button className="sm" onClick={() => { setCamp({ id: c.id, nome: c.nome, formato: c.formato, titulo: c.titulo, texto: c.texto, midia: c.midiaUrl ?? '', botoes: c.botoes, cta: c.cta, destino: c.destino ?? '' }); setMidiaModo(!c.midiaUrl ? 'nenhuma' : MIDIAS[c.midiaUrl] ? 'lib' : 'propria'); setLink(c.url); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Editar e reenviar</button></td></tr>)}</tbody></table>
          : <p className="muted">Nenhuma campanha ainda. Monte a mensagem e clique em “Salvar e gerar link”.</p>}
      </div>
    </div>
  );
}
