'use client';
import { DIMENSIONS } from '@/lib/engines/score';
import { CONSORCIO_PADRAO } from '@/lib/engines/consorcio';
import { CATEGORIAS, PESOS_CREDITO } from '@/lib/engines/credito';
import { brl, produtorById, RATING_COR } from '../lib/produtores';
import { selecionarProdutor } from '../map/MapView';
import { set } from '../store';
import { Section, Stat } from './ui';

const n1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const STATUS = { liberada: ['Liberada', 'bg-accent/15 text-accent'], condicionada: ['Condicionada', 'bg-white/5 text-fg-2'], bloqueada: ['Bloqueada', 'bg-danger/15 text-danger'] } as const;

function Barra({ rotulo, valor, peso, fonte }: { rotulo: string; valor: number; peso: number; fonte: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs"><span className="text-fg-2">{rotulo} <span className="text-fg-3">· peso {peso}%</span></span><span className="num font-medium text-fg">{n1(valor)}</span></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-accent/80" style={{ width: `${Math.max(0, Math.min(100, valor))}%` }} /></div>
      <div className="mt-0.5 text-2xs text-fg-3">{fonte}</div>
    </div>
  );
}

/** Inspetor do produtor: score de crédito NEXO, teto e ondas, com a conta aberta. */
export function ProducerPanel({ id }: { id: string }) {
  const p = produtorById(id);
  if (!p) return <p className="px-4 text-xs text-fg-3">Produtor não encontrado.</p>;
  const c = p.credito, idx = p.muni.idx as Record<string, number>;
  return (<>
    <div className="px-4 pb-2 text-xs text-fg-3">{p.culture} · {p.areaHa.toLocaleString('pt-BR')} ha · {p.municipio}/{p.uf}{p.noMapa ? '' : ' · posição pelo município'}</div>
    <div className="grid grid-cols-3 gap-2 px-4 pb-3">
      <Stat label="Score de crédito" value={<span className="flex items-center gap-1.5">{n1(c.score)}<span className="grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-canvas" style={{ background: RATING_COR[c.rating] }}>{c.rating}</span></span>} />
      <Stat label="Teto de crédito" value={c.teto ? brl(c.teto) : '—'} sub={`${c.ondas.length} onda${c.ondas.length === 1 ? '' : 's'}`} />
      <Stat label="Liberado agora" value={c.liberadoAgora ? brl(c.liberadoAgora) : 'R$ 0'} tone={c.liberadoAgora ? 'good' : 'warn'} />
    </div>
    <div className="px-4 pb-3 text-2xs text-fg-3">Sinal que orientou as cartas: “{p.note}”</div>
    {c.motivo && <div className="mx-4 mb-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">{c.motivo}</div>}

    <Section title="Ondas de liberação" right={<span className="text-2xs text-fg-3">Consórcio em Ondas · carta {brl(CONSORCIO_PADRAO.carta)}</span>}>
      {c.ondas.length ? <ol className="space-y-1.5">{c.ondas.map((o) => (
        <li key={o.n} className="rounded-lg border border-line px-2.5 py-2">
          <div className="flex items-center gap-2 text-xs"><span className="num font-semibold text-fg">Onda {o.n}</span><span className="num text-fg-3">safra {o.safra}</span><span className="num ml-auto text-fg">{brl(o.valor)}</span><span className={`rounded px-1.5 text-2xs ${STATUS[o.status][1]}`}>{STATUS[o.status][0]}</span></div>
          <div className="mt-1 text-xs text-fg">{CATEGORIAS[o.categoria].nome} <span className="text-2xs text-fg-3">· {CATEGORIAS[o.categoria].tipo}</span></div>
          <div className="text-2xs text-fg-3">Ex.: {CATEGORIAS[o.categoria].exemplo}</div>
          <div className="mt-0.5 text-2xs text-fg-3">Gatilho: {o.gatilho}</div>
        </li>))}</ol> : <p className="text-2xs text-fg-3">Sem ondas: {c.motivo}</p>}
    </Section>

    <Section title="Como o score foi formado">
      <div className="space-y-2.5">
        <Barra rotulo="Agro-Sense do produtor" valor={c.componentes.agrosense} peso={PESOS_CREDITO.agrosense} fonte={`Financeiro e região de ${p.municipio} (rating ${p.rating}) + NDVI ${p.own.ndvi}, dívida ${p.own.div} e jurídico ${p.own.jur} da conta`} />
        <Barra rotulo="Clima" valor={c.componentes.clima} peso={PESOS_CREDITO.clima} fonte="Índice climático do município: Open-Meteo, INMET e ZARC" />
        <Barra rotulo="Solo" valor={c.componentes.solo.total} peso={PESOS_CREDITO.solo} fonte={`${p.solo.classe} (aptidão ${c.componentes.solo.aptidao}) · declividade ${n1(p.solo.declivPct)}% · ${p.solo.consolidadaPct}% de área agrícola consolidada`} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-x-2 gap-y-1">{DIMENSIONS.map((d) => (
        <div key={d.id} className="text-2xs"><span className="text-fg-3">{d.label}</span> <span className="num text-fg-2">{idx[d.id]}</span></div>))}</div>
    </Section>

    <Section title="Como o teto foi calculado">
      <dl className="num space-y-1 text-xs">
        <div className="flex justify-between"><dt className="text-fg-3">Margem anual ({p.areaHa.toLocaleString('pt-BR')} ha × {CONSORCIO_PADRAO.margemScHa} sc/ha × R$ {CONSORCIO_PADRAO.precoSaca})</dt><dd className="text-fg">{brl(c.margemAnual)}</dd></div>
        <div className="flex justify-between"><dt className="text-fg-3">Comprometimento máximo (rating {c.rating})</dt><dd className="text-fg">{Math.round(c.comprometimento * 100)}%</dd></div>
        <div className="flex justify-between"><dt className="text-fg-3">Capacidade de pagamento por ano</dt><dd className="text-fg">{brl(c.capacidadeAnual)}</dd></div>
        <div className="flex justify-between"><dt className="text-fg-3">Parcela anual por onda</dt><dd className="text-fg">{brl(c.parcelaAnualPorOnda)}</dd></div>
        <div className="flex justify-between border-t border-line pt-1"><dt className="text-fg-2">Ondas que cabem (máx. 5)</dt><dd className="font-semibold text-accent">{c.ondas.length} → {brl(c.teto)}</dd></div>
      </dl>
      {p.value > 0 && <p className="mt-2 text-2xs text-fg-3">Proposta em andamento no pipeline: {brl(p.value)} ({p.value <= c.teto ? 'dentro do teto' : 'acima do teto'}).</p>}
    </Section>

    <Section title="Ações">
      <div className="grid grid-cols-2 gap-1.5">
        <button className="ctl h-8 justify-center text-xs" onClick={() => selecionarProdutor(p.id)}>Centralizar no mapa</button>
        <button className="ctl h-8 justify-center text-xs" onClick={() => set({ source: 'agrosense' })}>Consultar fontes</button>
      </div>
      <p className="mt-2 text-2xs text-fg-3">Dados de exemplo calculados com as mesmas fórmulas do app. Com a conta real, os números vêm do CRM, do satélite e das fontes públicas.</p>
    </Section>
  </>);
}
