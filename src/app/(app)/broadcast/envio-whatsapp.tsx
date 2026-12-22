'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Retorno, lerJson } from './retorno';
import { MIDIAS, VARIAVEIS, midiaDe, preencher, validar, type Contato, type Formato, type Passo } from '@/lib/broadcast/canais';
import { VARS_INDIVIDUAIS, type Destinatario } from '@/lib/broadcast/teste';
import type { ModuloId } from '@/lib/modulos';
import MODELOS from '@/lib/broadcast/templates-nexo.json';
import { RCS_REAL, errosLivre, linkDe } from '@/lib/broadcast/envio';
import { TARIFA_DATA, brl, rotasDisponiveis, tarifaPorDisparo } from '@/lib/broadcast/rotas';
import { MeuWhatsapp } from './meu-whatsapp';
import { OpcoesMidia, useMidias } from './escolher-midia';
import { ChipsRotas, useRotas } from './rotas-rcs';

type Lacuna = { chave: string; onde: string; nome: string; tipo: 'texto' | 'imagem' | 'video' | 'documento'; card?: number };
type Comp = { type: string; format?: string; text?: string; buttons?: { type: string; text: string }[]; cards?: { components: Comp[] }[] };
type Tpl = { id: string; name: string; status: string; category: string; language: string; components: Comp[]; lacunas: Lacuna[]; formato: Formato };
type Estado = {
  configurado: boolean; numero: string | null; base: string; podeEnviar: boolean; testes: string[]; tarifa: number | null; templates: Tpl[]; erroTemplates: string | null;
  elegiveis: { id: string; nome: string; empresa: string; para: string }[];
  ultimos: { id: string; para: string; teste: boolean; status: string; erro: string | null; quando: string; template: string | null }[];
};
const ST: Record<string, [string, string]> = { enviando: ['enviando', 'neutro'], accepted: ['aceita', 'neutro'], sent: ['enviada', 'rC'], delivered: ['entregue', 'ok'], read: ['lida', 'ok'], failed: ['falhou', 'rD'], erro: ['erro', 'rD'] };
const CAT: Record<string, string> = { MARKETING: 'marketing', UTILITY: 'utilidade', AUTHENTICATION: 'autenticação' };
const hora = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const NOME_FORMATO: Record<Formato, string> = { texto: 'só texto', midia: 'com vídeo', foto: 'com foto', carrossel: 'carrossel' };
/** Mídia do próprio passo para a lacuna do template: vídeo ou foto do cabeçalho ou do card correspondente. */
const midiaDoPasso = (l: Lacuna, passo: Passo, base: string) => {
  const tipo = l.tipo === 'video' ? 'video' : l.tipo === 'imagem' ? 'foto' : null;
  return !base || !tipo ? '' : `${base}${midiaDe(l.card != null ? passo.cards?.[l.card]?.midia : passo.midia, tipo) ?? midiaDe('maquinario', tipo)}`;
};
const padrao = (l: Lacuna, passo: Passo, base: string) => (l.tipo !== 'texto' ? midiaDoPasso(l, passo, base) : (VARIAVEIS as readonly string[]).includes(l.nome) ? `{{${l.nome}}}` : '');

/** Disparo real do passo de WhatsApp: escolhe o template aprovado, preenche as variáveis e mostra o custo antes de enviar. */
export function EnvioWhatsapp({ modulo, digitados, passo, alvo, vendedor, podeEnviar }: { modulo: ModuloId; digitados: Destinatario[] | null; passo: Passo; alvo: Contato[]; vendedor: string; podeEnviar: boolean }) {
  const { rotas, erro: erroRotas, chave } = useRotas();
  const pronta = rotas ? rotasDisponiveis(rotas, 'whatsapp').length > 0 : false;
  const [st, setSt] = useState<Estado | null>(null), [erroCarga, setErroCarga] = useState<string | null>(null);
  const [tplId, setTplId] = useState(''), [valores, setValores] = useState<Record<string, string>>({});
  const [numTeste, setNumTeste] = useState(''), [ocupado, setOcupado] = useState(false), [confirmando, setConfirmando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [criando, setCriando] = useState(false), [livre, setLivre] = useState(false);

  const carregar = useCallback(async () => {
    try { const r = await fetch('/api/broadcast/whatsapp', { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); setSt(await r.json()); setErroCarga(null); }
    catch (e) { setErroCarga(e instanceof Error ? e.message : String(e)); }
  }, []);
  const numero = rotas?.find((r) => r.numeroWa)?.numeroWa?.atual;
  // cada número tem a própria conta na Meta, com os próprios templates: trocou a chave, relê a lista
  useEffect(() => { if (pronta) { setSt(null); setTplId(''); setMsg(null); setConfirmando(false); carregar(); } }, [pronta, numero, carregar]);

  // primeiro os templates no formato do passo, depois os da NEXO: os de exemplo da Meta ficam por último
  const formato = passo.formato ?? 'texto', base = st?.base ?? '';
  const aprovados = (st?.templates ?? []).filter((t) => t.status === 'APPROVED').map((t) => ({ t, p: (t.formato === formato ? 2 : 0) + (t.name.startsWith('nexo') ? 1 : 0) })).sort((x, y) => y.p - x.p).map((x) => x.t);
  const tpl = aprovados.find((t) => t.id === tplId) ?? aprovados[0];
  const midias = `${formato}|${passo.midia ?? ''}|${(passo.cards ?? []).map((c) => c.midia).join()}`;
  useEffect(() => { if (tpl) setValores((v) => Object.fromEntries(tpl.lacunas.map((l) => { const atual = v[l.chave], doNexo = l.tipo !== 'texto' && (!atual || (!!base && (atual.startsWith(`${base}/broadcast/`) || atual.startsWith(`${base}/m/`)))); return [l.chave, doNexo ? padrao(l, passo, base) : atual ?? padrao(l, passo, base)]; }))); }, [tpl?.id, midias, base]); // eslint-disable-line react-hooks/exhaustive-deps

  const idsAlvo = useMemo(() => new Set(alvo.map((c) => c.id)), [alvo]);
  const destino = (st?.elegiveis ?? []).filter((x) => idsAlvo.has(x.id));
  const tarifa = tpl ? tarifaPorDisparo('whatsapp-cloud', { categoria: tpl.category, override: tpl.category === 'MARKETING' ? st?.tarifa : null }) : null;
  const amostra = alvo.find((c) => c.telefone && c.whatsappOptIn) ?? alvo[0];
  const FMT: Record<string, string> = { VIDEO: '🎬 vídeo', IMAGE: '🖼 imagem', DOCUMENT: '📄 documento' };
  const previa = tpl ? tpl.components.filter((c) => c.type !== 'BUTTONS').map((c) => (c.type === 'CAROUSEL' ? (c.cards ?? []).map((cd, i) => `Card ${i + 1} · 🎬 ${cd.components.find((x) => x.type === 'BODY')?.text ?? ''}`).join('\n') : c.text ?? (c.format && c.format !== 'TEXT' ? FMT[c.format] ?? '' : '')).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n) => { const v = valores[`${c.type.toLowerCase()}:${n}`]; return v ? (amostra ? preencher(v, amostra, vendedor) : v) : `{{${n}}}`; })).filter(Boolean).join('\n\n') : '';
  const faltam = tpl ? tpl.lacunas.filter((l) => !String(valores[l.chave] ?? '').trim()) : [];
  const individual = !!tpl?.lacunas.some((l) => VARS_INDIVIDUAIS.includes(l.nome));
  const semRetorno = (st?.ultimos ?? []).some((m) => m.status === 'accepted' && Date.now() - +new Date(m.quando) > 10 * 60_000);
  const errosDaLivre = livre ? [...new Set([...errosLivre(passo), ...validar(passo, []).erros])] : [], botoesFora = livre && !!linkDe(passo) && !!passo.botoes?.trim();
  const motivo = (modo: 'teste' | 'contatos') => !podeEnviar ? 'Seu perfil só visualiza. Disparo real é para administradores e SDRs.' : !st?.configurado ? 'A rota de WhatsApp está desligada ou sem credenciais. Veja Integrações › WhatsApp.' : livre && errosDaLivre.length ? errosDaLivre[0] : !livre && !tpl ? 'Escolha um template aprovado na lista acima.' : !livre && faltam.length ? `Preencha: ${faltam.map((l) => l.nome).join(', ')}.` : modo === 'contatos' && individual && destino.length > 1 ? 'Este template tem dados de uma pessoa só (reunião ou simulação). Filtre o público e envie para um contato por vez.' : modo === 'teste' && digitados ? (digitados.length ? null : 'Digite o nome e o celular no quadro Público, em “Teste sem a base”.') : modo === 'teste' && !numTeste.trim() && !st.testes.length ? 'Digite o celular para o teste (com DDD).' : null;
  const clicar = (modo: 'teste' | 'contatos', depois: () => void) => { const m = motivo(modo); if (m) setMsg({ ok: false, t: m }); else depois(); };

  const enviar = async (modo: 'teste' | 'contatos') => {
    if (!tpl && !livre) return;
    setOcupado(true); setMsg(null);
    const lotes = modo === 'teste' ? [[]] : Array.from({ length: Math.ceil(destino.length / RCS_REAL.lote) }, (_, i) => destino.slice(i * RCS_REAL.lote, (i + 1) * RCS_REAL.lote).map((d) => d.id));
    let enviados = 0, custo = 0; const falhas: string[] = [];
    try {
      for (const ids of lotes) {
        const r = await fetch('/api/broadcast/whatsapp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(livre ? { livre: true, passo } : { template: tpl!.name, idioma: tpl!.language, valores }), modo, vendedor, ...(modo === 'teste' ? (digitados ? { destinatarios: digitados } : { numeroTeste: numTeste.trim() || undefined }) : {}), confirmar: modo === 'contatos', contatoIds: ids }) });
        const j = await lerJson(r);
        if (!r.ok) { falhas.push(j.error ?? `Erro ${r.status}`); break; }
        enviados += j.enviados; custo += j.custo ?? 0;
        (j.resultado as { status: string; erro?: string; para: string }[]).filter((x) => x.status === 'erro').forEach((f) => falhas.push(`${f.para} (${f.erro})`));
        setMsg({ ok: true, t: `Enviando… ${enviados} aceita(s) até agora.` });
      }
      setMsg({ ok: !falhas.length, t: `${enviados} mensagem(ns) aceita(s) pela Meta${custo ? `, custo estimado ${brl(custo)}` : ''}.${falhas.length ? ` Erros: ${falhas.slice(0, 5).join('; ')}` : livre ? ' Chega só para quem mandou um “oi” para o número nas últimas 24 horas.' : ' Acompanhe abaixo a entrega e a leitura.'}` });
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); }
    setOcupado(false); setConfirmando(false); carregar();
  };

  if (erroRotas) return <p className="rD note">Não deu para ler as rotas de envio: {erroRotas}</p>;
  return (
    <div className="bc-real">
      <MeuWhatsapp passo={passo} digitados={digitados} vendedor={vendedor} />
      <h3>Envio real (WhatsApp · Cloud API da Meta)</h3>
      {rotas && <ChipsRotas rotas={rotas} canal="whatsapp" chave={chave} />}
      {rotas && !pronta && <p className="note">A rota de WhatsApp está desligada ou sem credenciais. Configure em <a href="/integracoes#whatsapp">Integrações › WhatsApp</a> e ligue a chave.</p>}
      {pronta && erroCarga && <p className="rD note">Não deu para ler o estado do WhatsApp: {erroCarga}</p>}
      {pronta && !st && !erroCarga && <p className="muted note">Carregando templates…</p>}
      {st?.erroTemplates && <p className="rD note">A Meta não devolveu os templates: {st.erroTemplates}</p>}
      {st?.configurado && (<>
        <div className="f"><label>Como enviar</label>
          <div className="row" style={{ gap: 6 }}>{([[false, 'Template aprovado'], [true, 'Mensagem livre (24 h)']] as const).map(([v, t]) => <button key={t} className="sm" aria-pressed={livre === v} style={livre === v ? { borderColor: 'var(--gold)', color: 'var(--gold)' } : undefined} onClick={() => { setLivre(v); setMsg(null); setConfirmando(false); }}>{t}</button>)}</div></div>
        {livre ? (<>
          <p className="note" style={{ margin: '0 0 6px' }}>Envia este passo como está na prévia, sem esperar aprovação da Meta. Só chega a quem mandou um “oi” para o número nas últimas 24 horas. Para a base, use um template aprovado.</p>
          <p className="note" style={{ margin: '0 0 6px' }}>{st.numero ? <>Peça para cada pessoa mandar um “oi” antes para <a href={`https://wa.me/${st.numero.replace(/\D/g, '')}?text=oi`} target="_blank" rel="noreferrer">{st.numero}</a>.</> : 'Não consegui ler o número na Meta. Confira o token em Integrações › WhatsApp.'} No número de teste da Meta, os celulares também precisam estar na lista de destinatários.</p>
          {botoesFora && <p className="rC note">⚠ O WhatsApp aceita o botão do link ou os botões de resposta, não os dois. Vai só o do link.</p>}
          {errosDaLivre.map((e) => <p key={e} className="rD note">✕ {e}</p>)}
        </>) : (<>
        <div className="f"><label htmlFor="wa-tpl">Template aprovado</label>
          <div className="row"><select id="wa-tpl" value={tpl?.id ?? ''} onChange={(e) => setTplId(e.target.value)} style={{ flex: 1 }}>
            {!aprovados.length && <option value="">Nenhum template aprovado ainda</option>}
            {aprovados.map((t) => <option key={t.id} value={t.id}>{t.name} · {CAT[t.category] ?? t.category} · {NOME_FORMATO[t.formato]} · {t.language}</option>)}</select>
            <button className="sm" onClick={() => setCriando((v) => !v)} aria-expanded={criando}>{criando ? 'Fechar' : 'Criar template'}</button></div>
          {(st.templates.length - aprovados.length) > 0 && <p className="note" style={{ margin: '4px 0 0' }}>Aguardando a Meta: {st.templates.filter((t) => t.status !== 'APPROVED').map((t) => `${t.name} (${t.status === 'PENDING' ? 'em análise' : t.status === 'REJECTED' ? 'recusado' : t.status.toLowerCase()})`).join(', ')}.</p>}</div>
        {tpl && tpl.formato !== formato && <p className="rC note">⚠ Este passo é {formato === 'texto' ? 'de texto' : formato === 'carrossel' ? 'um carrossel' : NOME_FORMATO[formato]}, mas o template escolhido é {NOME_FORMATO[tpl.formato]}. No WhatsApp sai o que está no template. {formato !== 'texto' ? 'Clique em “Criar template” para mandar um igual a este passo para a aprovação da Meta.' : ''}</p>}
        {criando && <CriarTemplate modulo={modulo} passo={passo} onCriado={() => { setCriando(false); carregar(); }} />}
        {tpl && (<>
          {tpl.lacunas.map((l) => <div className="f" key={l.chave}><label htmlFor={`wa-${l.chave}`}>{l.tipo === 'texto' ? `Variável “${l.nome}” (${l.onde === 'body' ? 'texto' : l.onde === 'header' ? 'cabeçalho' : 'botão'})` : `Link público da ${l.tipo === 'imagem' ? 'imagem' : l.tipo === 'video' ? 'vídeo' : 'documento'} ${l.card != null ? `do card ${l.card + 1}` : 'do cabeçalho'}`}</label>
            {l.tipo === 'video' && base && <select value={Object.values(MIDIAS).some((m) => valores[l.chave] === `${base}${m.video}`) ? valores[l.chave] : ''} onChange={(e) => setValores((v) => ({ ...v, [l.chave]: e.target.value }))} aria-label={`Vídeo ${l.card != null ? `do card ${l.card + 1}` : 'do cabeçalho'}`} style={{ marginBottom: 6 }}>{Object.entries(MIDIAS).map(([id, m]) => <option key={id} value={`${base}${m.video}`}>{m.nome}</option>)}<option value="">Outro link</option></select>}
            <input id={`wa-${l.chave}`} value={valores[l.chave] ?? ''} onChange={(e) => setValores((v) => ({ ...v, [l.chave]: e.target.value }))} placeholder={l.tipo === 'texto' ? 'texto fixo ou {{primeiro_nome}}, {{municipio}}, {{cultura}}…' : 'https://...'} /></div>)}
          {tpl.lacunas.some((l) => l.tipo === 'texto') && <p className="note" style={{ margin: 0 }}>Use as variáveis do Broadcast: {VARIAVEIS.map((v) => `{{${v}}}`).join(' ')}.</p>}
          <div className="bc-wa-previa"><span className="note">Prévia{amostra ? ` para ${amostra.nome}` : ''}:</span><pre style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0', fontFamily: 'inherit', fontSize: 13 }}>{previa}</pre>
            {tpl.components.find((c) => c.type === 'BUTTONS')?.buttons?.map((b) => <span key={b.text} className="bc-rota">{b.text}</span>)}</div>
          <div className="bc-custo-box" role="status">
            <b>Custo ({CAT[tpl.category] ?? tpl.category}, tabela da Meta para o Brasil, {TARIFA_DATA}):</b>
            <div>{tarifa == null ? 'sem preço' : `${brl(tarifa)} por disparo`} · <b>{tarifa == null ? '—' : brl(tarifa * (digitados ?? destino).length)}</b> para {digitados ? `${digitados.length} número(s) digitado(s)` : `${destino.length.toLocaleString('pt-BR')} contato(s) deste público com opt-in de WhatsApp`}</div>
            {!digitados && <span className="note">{alvo.length.toLocaleString('pt-BR')} no público; só recebem os {destino.length.toLocaleString('pt-BR')} com celular e opt-in. A Meta cobra por mensagem entregue, então o valor final tende a ser um pouco menor. Sem impostos.</span>}
          </div>
        </>)}
        </>)}
        {!podeEnviar && <p className="rC note">Seu perfil só visualiza. Disparo real é para administradores e SDRs.</p>}
        {!livre && faltam.length > 0 && <p className="rD note">Preencha: {faltam.map((l) => l.nome).join(', ')}.</p>}
        {digitados ? (<div className="f" style={{ marginTop: 6 }}><label>Teste sem a base</label>
          <button className="sm pri" disabled={ocupado} onClick={() => clicar('teste', () => enviar('teste'))}>{ocupado ? 'Enviando…' : `Enviar teste para ${digitados.length} número(s) digitado(s)`}</button>
          <p className="note" style={{ margin: '4px 0 0' }}>{digitados.length ? digitados.map((d) => d.nome || d.celular).join(', ') : 'Digite os nomes e celulares no quadro Público'}. Ninguém da base recebe.</p></div>) : (<>
        <div className="f" style={{ marginTop: 6 }}><label htmlFor="wa-numteste">Celular para o teste</label>
          <div className="row"><input id="wa-numteste" type="tel" inputMode="tel" value={numTeste} onChange={(e) => setNumTeste(e.target.value)} placeholder={st.testes.length ? `vazio = ${st.testes.join(', ')}` : '(65) 99999-0000'} style={{ flex: 1, minWidth: 160 }} />
            <button className="sm" disabled={ocupado} onClick={() => clicar('teste', () => enviar('teste'))}>{ocupado ? 'Enviando…' : 'Enviar teste'}</button></div></div>
        {!livre && destino.length > 0 && (!confirmando
          ? <button className="sm pri" disabled={ocupado} onClick={() => clicar('contatos', () => setConfirmando(true))}>Disparar para {destino.length} contato(s){tarifa != null ? ` · ${brl(tarifa * destino.length)}` : ''}</button>
          : <div className="bc-confirma" role="alertdialog" aria-label="Confirmar disparo">
              <p style={{ margin: '0 0 6px' }}>Enviar agora o template “{tpl?.name}” para {destino.length} WhatsApp(s) de verdade{tarifa != null ? `, custo estimado de ${brl(tarifa * destino.length)}` : ''}? Não dá para desfazer.</p>
              <p className="note" style={{ margin: '0 0 6px' }}>{destino.slice(0, 8).map((d) => `${d.nome} (${d.para})`).join(' · ')}{destino.length > 8 ? ` e mais ${destino.length - 8}` : ''}{destino.length > RCS_REAL.lote ? ` · sai em lotes de ${RCS_REAL.lote}` : ''}</p>
              <div className="row"><button className="sm pri" disabled={ocupado} onClick={() => clicar('contatos', () => enviar('contatos'))}>{ocupado ? 'Enviando…' : 'Sim, disparar'}</button><button className="sm" onClick={() => setConfirmando(false)} disabled={ocupado}>Cancelar</button></div>
            </div>)}
        {!livre && destino.length === 0 && <p className="note">Ninguém deste público tem opt-in de WhatsApp. Registre o opt-in na ficha de cada contato.</p>}
        </>)}
      </>)}
      <Retorno ocupado={ocupado} msg={msg} />
      {semRetorno && <p className="rC note">⚠ Há envios que a Meta aceitou mas não confirmou a entrega. Confira o webhook em <a href="/integracoes#whatsapp">Integrações › WhatsApp</a>.</p>}
      {st && st.ultimos.length > 0 && (<>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}><b style={{ fontSize: 13 }}>Últimos envios</b><button className="sm" onClick={carregar}>Atualizar</button></div>
        <table style={{ marginTop: 4 }}><tbody>{st.ultimos.map((m) => { const [rot, cls] = ST[m.status] ?? [m.status, 'neutro']; return (
          <tr key={m.id}><td className="n">{hora(m.quando)}</td><td>{m.para}{m.teste ? ' · teste' : ''}</td><td>{m.template ?? '—'}</td><td className={cls}>{rot}{m.erro ? ` · ${m.erro}` : ''}</td></tr>); })}</tbody></table>
      </>)}
    </div>
  );
}

/** Cria um template na Meta a partir do texto do passo. As variáveis do Broadcast viram variáveis com nome no template. */
function CriarTemplate({ modulo, passo, onCriado }: { modulo: ModuloId; passo: Passo; onCriado: () => void }) {
  const midias = useMidias(), midiaPasso = passo.formato === 'midia' ? `video:${passo.midia ?? 'maquinario'}` : passo.formato === 'foto' ? `foto:${passo.midia ?? 'maquinario'}` : '';
  const [nome, setNome] = useState(`nexo_${passo.id}`.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40));
  const [categoria, setCategoria] = useState<'MARKETING' | 'UTILITY'>('MARKETING');
  const [cabecalho, setCabecalho] = useState(''), [corpo, setCorpo] = useState(passo.texto), [botoes, setBotoes] = useState(passo.botoes ?? 'Quero simular\nFalar com consultor');
  const [modelo, setModelo] = useState(''), [midia, setMidia] = useState(midiaPasso), [link, setLink] = useState(passo.link ?? ''), [linkTexto, setLinkTexto] = useState(passo.linkTexto ?? 'Abrir o site'), [carrossel, setCarrossel] = useState(passo.formato === 'carrossel');
  const [ocupado, setOcupado] = useState(false), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const modelos = MODELOS.filter((m) => m.modulo === 'todos' || m.modulo === modulo);
  const usar = (id: string) => {
    const m = modelos.find((x) => x.nome === id); setModelo(id); setMsg(null);
    if (!m) { setNome(`nexo_${passo.id}`.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40)); setCategoria('MARKETING'); setCabecalho(''); setCorpo(passo.texto); setBotoes(passo.botoes ?? ''); setMidia(midiaPasso); setCarrossel(passo.formato === 'carrossel'); return; }
    setNome(m.nome); setCategoria(m.categoria as 'MARKETING'); setCabecalho(m.cabecalho); setCorpo(m.corpo); setBotoes(m.botoes.join('\n')); setMidia(m.videoSugerido ? `video:${m.videoSugerido}` : ''); setCarrossel(false);
  };
  const exemplos: Record<string, string> = { nome: 'Carla Antunes', primeiro_nome: 'Carla', empresa: 'Fazenda Boa Vereda', cargo: 'proprietária', municipio: 'Sorriso', uf: 'MT', cultura: 'soja', area: '1.200 ha', vendedor: 'Ana', ...(modelos.find((m) => m.nome === modelo)?.exemplos as Record<string, string> | undefined) };
  const criar = async () => {
    setOcupado(true); setMsg(null);
    try {
      const r = await fetch('/api/broadcast/whatsapp/templates', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome, categoria, cabecalho: midia || carrossel ? '' : cabecalho, corpo, ...(carrossel ? { cards: passo.cards } : { ...(midia ? { [midia.split(':')[0]]: midia.split(':')[1] } : {}), ...(link.trim() ? { link: { url: link.trim(), texto: linkTexto.trim() } } : {}) }), botoes: botoes.split('\n').map((b) => b.trim()).filter(Boolean).slice(0, 3), exemplos }) });
      const j = await lerJson(r);
      if (!r.ok) setMsg({ ok: false, t: j.error ?? `Erro ${r.status}` }); else { setMsg({ ok: true, t: `Template “${j.nome}” enviado para a Meta (${j.status === 'APPROVED' ? 'já aprovado' : 'em análise'}). Ele aparece na lista quando for aprovado.` }); setTimeout(onCriado, 1500); }
    } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }); }
    setOcupado(false);
  };
  return (
    <div className="bc-confirma">
      <div className="row"><div className="f" style={{ flex: '1 1 180px' }}><label htmlFor="ct-mod">Começar de</label><select id="ct-mod" value={modelo} onChange={(e) => usar(e.target.value)}><option value="">Texto deste passo</option>{modelos.map((m) => <option key={m.nome} value={m.nome}>{m.nome}</option>)}</select></div>
        <div className="f" style={{ flex: '1 1 180px' }}><label htmlFor="ct-vid">Vídeo ou foto</label><select id="ct-vid" value={carrossel ? 'carrossel' : midia} onChange={(e) => { setCarrossel(e.target.value === 'carrossel'); setMidia(e.target.value === 'carrossel' ? '' : e.target.value); }}><option value="">Sem vídeo nem foto</option><optgroup label="Vídeo"><OpcoesMidia tipo="video" midias={midias} prefixo="video:" /></optgroup><optgroup label="Foto"><OpcoesMidia tipo="foto" midias={midias} prefixo="foto:" /></optgroup>{!!passo.cards?.length && <option value="carrossel">Carrossel deste passo ({passo.cards.length} cards)</option>}</select></div></div>
      <div className="row"><div className="f" style={{ flex: '1 1 180px' }}><label htmlFor="ct-nome">Nome (minúsculas e _)</label><input id="ct-nome" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
        <div className="f" style={{ flex: '1 1 180px' }}><label htmlFor="ct-cat">Categoria</label><select id="ct-cat" value={categoria} onChange={(e) => setCategoria(e.target.value as 'MARKETING')}><option value="MARKETING">Marketing (oferta)</option><option value="UTILITY">Utilidade (aviso de algo já contratado)</option></select></div></div>
      {!midia && !carrossel && <div className="f"><label htmlFor="ct-cab">Cabeçalho (opcional, até 60)</label><input id="ct-cab" value={cabecalho} maxLength={60} onChange={(e) => setCabecalho(e.target.value)} /></div>}
      <div className="f"><label htmlFor="ct-corpo">Texto ({corpo.length} de 1.024; use {'{{primeiro_nome}}'}, {'{{municipio}}'}…)</label><textarea id="ct-corpo" rows={4} value={corpo} onChange={(e) => setCorpo(e.target.value)} /></div>
      {!carrossel && <div className="f"><label htmlFor="ct-bt">Botões de resposta (até 3, um por linha, até 25 caracteres)</label><textarea id="ct-bt" rows={2} value={botoes} onChange={(e) => setBotoes(e.target.value)} /></div>}
      {!carrossel && <div className="row"><div className="f" style={{ flex: '2 1 180px' }}><label htmlFor="ct-link">Link do botão (opcional)</label><input id="ct-link" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.seusite.com.br" /></div>
        <div className="f" style={{ flex: '1 1 140px' }}><label htmlFor="ct-linkt">Texto do botão</label><input id="ct-linkt" value={linkTexto} maxLength={20} onChange={(e) => setLinkTexto(e.target.value)} /></div></div>}
      <p className="note" style={{ margin: '0 0 6px' }}>A frase “Responda PARE para não receber.” vai junto.{carrossel ? ' Os textos, vídeos e botões dos cards vêm do passo.' : ''} Ofertas de consórcio entram como Marketing; a Meta pode reclassificar.</p>
      <button className="sm pri" disabled={ocupado} onClick={() => (!nome.trim() || !corpo.trim() ? setMsg({ ok: false, t: 'Preencha o nome e o texto do template.' }) : criar())}>{ocupado ? 'Enviando…' : 'Enviar para aprovação da Meta'}</button>
      <Retorno ocupado={ocupado} msg={msg} />
    </div>
  );
}
