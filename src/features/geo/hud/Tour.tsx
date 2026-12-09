'use client';
import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, X, ShieldCheck, Target, MessageSquareWarning, Percent, Network, Database, Sprout, Landmark } from 'lucide-react';
import { NdviChart, ChuvaSafras, TEMA_HUD } from '@/features/agrotech/charts';
import { getAgrotech, loadAgrotech, useAgrotech } from './agrotech';
import { FARMS, FIELDS, SAT_DATES, ndvi, sampleField } from '../lib/data';
import { T0, T1, hhmm } from '../lib/sim';
import { demoStory } from '@/lib/demo-story';
import { CONSORCIO_PADRAO } from '@/lib/engines/consorcio';
import { CATEGORIAS } from '@/lib/engines/credito';
import { brl as brlCurto, RATING_COR } from '../lib/produtores';
import { DEMO_INSTITUTIONS } from '@/lib/demo-data';
import type { SourceKey } from './SourceModal';
import { camera, flyToField, orbit, queueAt } from '../map/MapView';
import { getState, lastClear, set, setLeft, setRight, useStore } from '../store';

type Ctx = { after: (ms: number, fn: () => void) => void };
type Panel = 'publico' | 'reclamacoes' | 'credito' | 'teto' | 'agrotech' | 'juros' | 'distribuicao';
type Step = { id: string; kicker: string; title: string; body: string; metrics: () => [string, string][]; dur: number; enter: (c: Ctx) => void; panel?: Panel; source?: SourceKey };

let story: ReturnType<typeof demoStory> | null = null;
const S = () => (story ??= demoStory());
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const mi = (v: number) => `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
const n1 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const AURORA: [number, number] = [-55.745, -12.526];
const auroraHa = () => FIELDS.filter((f) => f.farmId === 'aurora').reduce((s, f) => s + f.ha, 0);
const totalHa = () => FIELDS.reduce((s, f) => s + f.ha, 0);
function weakest() {
  const d = SAT_DATES[lastClear()].date;
  const rows = FIELDS.filter((f) => f.farmId === 'aurora').map((f) => ({ f, v: sampleField(f, (x, y) => ndvi(x, y, d), 12).mean }));
  const avg = rows.reduce((s, r) => s + r.v * r.f.ha, 0) / rows.reduce((s, r) => s + r.f.ha, 0);
  const w = rows.sort((a, b) => a.v - b.v)[0];
  return { field: w.f, v: w.v, gap: (1 - w.v / avg) * 100 };
}
function peakQueue() {
  for (let t = T0; t <= T1; t++) if (queueAt(t) >= 3) return t;
  for (let t = T0; t <= T1; t++) if (queueAt(t) >= 2) return t;
  return 14 * 60;
}

/** Roteiro de 7 cenas, na voz de um engenheiro de vendas. Câmera e camadas mudam sozinhas. */
export const STEPS: Step[] = [
  { id: 'territorio', source: 'sentinel', kicker: 'VISÃO DO TERRITÓRIO', title: 'Cada hectare da carteira, numa tela só.',
    body: 'Duas fazendas no médio-norte de Mato Grosso, 14 talhões monitorados a cada passagem do satélite. O que o agrônomo vê, o gerente de crédito vê, com a mesma régua.',
    metrics: () => [['ÁREA', `${totalHa().toLocaleString('pt-BR')} ha`], ['TALHÕES', String(FIELDS.length)], ['REVISITA', '5 dias']], dur: 10000,
    enter: ({ after }) => { setLeft({ layer: 'satelite', index: 'ndvi' }); set({ split: false, terrain: false, selection: null, dateIdx: lastClear() }); camera({ center: [-55.84, -12.79], zoom: 11, pitch: 0, bearing: 0, duration: 2200 }); after(4200, () => camera({ center: AURORA, zoom: 12.6, pitch: 35, bearing: -12, duration: 3800 })); } },
  { id: 'publico', source: 'agrosense', kicker: 'PÚBLICO-ALVO · AGRO-SENSE REGIONAL', title: 'Onde está o cliente certo.',
    body: 'O Agro-Sense cruza comércio exterior, endividamento, inadimplência, satélite, clima e processos por município. Sorriso lidera os 11 municípios-foco do ICP. É ali que a Santa Aurora está, e é por ali que a carteira começa.',
    metrics: () => { const s = S(); return [['LÍDER', `${s.ranking[0].name} ${n1(s.ranking[0].score)}`], ['FIT ICP', `${s.aurora.fit}/100`], ['PIPELINE', mi(s.pipeline)]]; }, dur: 14000, panel: 'publico',
    enter: () => { setLeft({ layer: 'satelite', index: 'ndvi' }); set({ split: false, terrain: false, selection: null }); camera({ center: [-55.73, -12.56], zoom: 11.9, pitch: 25, bearing: 0, duration: 2200 }); } },
  { id: 'reclamacoes', source: 'listening', kicker: 'SOCIAL LISTENING · O QUE O PRODUTOR DIZ', title: 'A dor não é falta de crédito. É o jeito do crédito.',
    body: 'O Social Listening agrupa o que o produtor publica. Os temas com mais engajamento são a hipoteca da terra como garantia, os juros fora do Plano Safra e a fila do Moderfrota. É exatamente o espaço do Consórcio em Ondas.',
    metrics: () => { const c = S().complaints.filter((x) => x.neg > 0); return [['TEMA Nº 1', c[0].topic], ['COMENTÁRIOS', String(c[0].comments)], ['NEGATIVOS', `${c.reduce((s, x) => s + x.neg, 0)} de ${S().complaints.reduce((s, x) => s + x.posts, 0)}`]]; }, dur: 14000, panel: 'reclamacoes',
    enter: () => { set({ selection: null }); camera({ center: [-55.752, -12.53], zoom: 12.4, pitch: 45, bearing: -20, duration: 3500 }); } },
  { id: 'vigor', source: 'sentinel', kicker: 'SATÉLITE · NDVI 10 m', title: 'O problema aparece aqui antes de aparecer no balanço.',
    body: 'Índice de vigor pixel a pixel, com rampa fixa: verde escuro é lavoura forte, laranja é estresse. O sistema já separou o talhão mais fraco e sugere visita técnica nos pontos de baixo vigor.',
    metrics: () => { const w = weakest(); return [['TALHÃO CRÍTICO', w.field.name.replace('Talhão ', '')], ['NDVI', w.v.toFixed(2)], ['ABAIXO DA MÉDIA', `${w.gap.toFixed(0)}%`]]; }, dur: 13000,
    enter: ({ after }) => { setLeft({ layer: 'satelite', index: 'ndvi' }); set({ split: false, terrain: false, dateIdx: Math.max(0, lastClear() - 5) }); camera({ center: AURORA, zoom: 13.5, pitch: 0, bearing: 0 });
      [1, 2, 3, 4, 5].forEach((k) => after(700 + k * 650, () => set({ dateIdx: Math.max(0, lastClear() - 5 + k) })));
      after(5200, () => { const w = weakest(); set({ selection: { type: 'field', id: w.field.id } }); flyToField(w.field.id); }); } },
  { id: 'historico', source: 'sentinel', kicker: 'COMPARAÇÃO LADO A LADO', title: 'O histórico que o formulário não mostra.',
    body: 'À esquerda, a lavoura hoje. À direita, o mapa de colheita da safra 23/24, a do veranico. As manchas fracas se repetem no mesmo lugar: é risco estrutural do solo, não azar de um ano.',
    metrics: () => [['SAFRAS', '3'], ['FONTE', 'monitor de colheita'], ['ARRASTE', 'o divisor']], dur: 12000,
    enter: ({ after }) => { set({ selection: null, terrain: false, splitPos: 0.5 }); setLeft({ layer: 'satelite', index: 'ndvi' }); setRight({ layer: 'colheita', yieldYear: 2023 }); set({ split: true }); camera({ center: AURORA, zoom: 13.6, pitch: 0, bearing: 0 });
      after(4500, () => set({ splitPos: 0.32 })); after(6500, () => set({ splitPos: 0.68 })); after(8500, () => set({ splitPos: 0.5 })); } },
  { id: 'relevo', source: 'sentinel', kicker: 'RELEVO · TERRENO 3D', title: 'Terreno real, em três dimensões.',
    body: 'Altimetria com curvas a cada 2 metros. Baixadas seguram água no veranico e rendem mais; encostas pedem plantio em nível e pesam no risco de erosão. Isso entra direto no score.',
    metrics: () => [['CURVAS', '2 m'], ['EXAGERO', '4×'], ['FONTE', 'MDE']], dur: 12000,
    enter: ({ after }) => { set({ split: false, selection: null }); setLeft({ layer: 'relevo' }); set({ terrain: true }); after(300, () => camera({ center: AURORA, zoom: 13.2, pitch: 64, bearing: -35, duration: 2400 })); after(2900, () => orbit(true)); } },
  { id: 'logistica', kicker: 'OPERAÇÃO DE COLHEITA', title: 'Cada máquina, cada caminhão, cada minuto.',
    body: 'Três colheitadeiras, quatro caminhões e uma moega. No pico da tarde a moega vira gargalo: caminhões parados na fila e colheitadeira esperando. O sistema alerta e indica a correção antes de a colheita atrasar.',
    metrics: () => { const t = peakQueue(); return [['PICO DA FILA', hhmm(t)], ['NA FILA', `${queueAt(t)} caminhões`], ['AÇÃO', '2ª moega 14h–17h']]; }, dur: 14000,
    enter: ({ after }) => { const t = peakQueue(); set({ split: false, terrain: false, selection: null, time: Math.max(T0, t - 70), playing: false }); setLeft({ layer: 'logistica' });
      after(1600, () => set({ playing: true })); after(4100, () => set({ playing: false, time: t, selection: { type: 'poi', id: 'arm-aurora' } })); } },
  { id: 'credito', source: 'agrosense', kicker: 'DO TALHÃO AO CRÉDITO · AGRO-SENSE DO PRODUTOR', title: 'O mapa alimenta o score que o comitê usa.',
    body: 'O NDVI que você acabou de ver entra na conta da Santa Aurora no CRM. Somado ao índice de Sorriso, ao endividamento e ao jurídico, vira o rating do produtor, com a mesma fórmula da tela Agro-Sense.',
    metrics: () => { const a = S().aurora; return [['SCORE', n1(a.score)], ['RATING', a.rating], ['NDVI DO MAPA', `${a.own.ndvi}/100`]]; }, dur: 15000, panel: 'credito',
    enter: () => { set({ split: false, terrain: false, selection: null, playing: false }); setLeft({ layer: 'satelite', index: 'ndvi' }); set({ dateIdx: lastClear() }); camera({ center: [-55.752, -12.527], zoom: 13.1, pitch: 40, bearing: -10 }); } },
  { id: 'teto', source: 'agrosense', kicker: 'SCORE DE CRÉDITO · TETO EM ONDAS', title: 'Cada produtor no mapa, com quanto pode receber.',
    body: 'O score junta o Agro-Sense (financeiro, satélite e região) com o clima e o solo da fazenda. A margem da área diz quantas ondas de consórcio cabem. A primeira sai na aprovação; as seguintes só quando o satélite e o cadastro confirmam.',
    metrics: () => { const c = S().aurora.credito; return [['SCORE', `${n1(c.score)} ${c.rating}`], ['TETO', brlCurto(c.teto)], ['LIBERADO AGORA', brlCurto(c.liberadoAgora)]]; }, dur: 16000, panel: 'teto',
    enter: () => { set({ split: false, terrain: false, selection: null, playing: false }); setLeft({ layer: 'satelite', index: 'ndvi' }); camera({ center: [-55.83, -12.78], zoom: 9.6, pitch: 0, bearing: 0 }); } },
  { id: 'agrotech', source: 'agrotech', kicker: 'AGROTECH · IA ANALÍTICA DO AGRICULTOR', title: 'Seis anos de lavoura, lidos em segundos.',
    body: 'O Agrotech cruza clima diário da NASA, vigor por satélite a cada passagem e a produtividade oficial do IBGE desde 2020. Mede veranicos, calor no enchimento de grãos e o pico de vigor de cada safra, liga o NDVI à produtividade e escreve o parecer para a visita e para o comitê. Cada número tem fonte.',
    metrics: () => { const a = getAgrotech().d; if (!a) return [['SCORE AGROTECH', '…'], ['HISTÓRICO', '…'], ['PIOR VERANICO', '…']]; const f = a.safras.filter((x) => !x.parcial); const p = [...f].sort((x, y) => y.veranicoMax - x.veranicoMax)[0]; return [['SCORE AGROTECH', `${a.score.total}/100`], ['HISTÓRICO', `${f.length} safras`], ['PIOR VERANICO', p ? `${p.veranicoMax} d · ${p.safra}` : '—']]; }, dur: 16000, panel: 'agrotech',
    enter: () => { loadAgrotech(); set({ split: false, terrain: false, selection: null }); setLeft({ layer: 'satelite', index: 'ndvi' }); set({ dateIdx: lastClear() }); camera({ center: [-55.745, -12.526], zoom: 12.9, pitch: 35, bearing: -6, duration: 2800 }); } },
  { id: 'juros', source: 'consorcio', kicker: 'CONSÓRCIO EM ONDAS · JUROS', title: 'Sem juros compostos e sem hipoteca da fazenda.',
    body: 'A proposta da Santa Aurora no pipeline é de R$ 3 milhões: três ondas de R$ 1 milhão. No consórcio, a parcela é a carta mais a taxa de administração, dividida pelo prazo. Comparando com um financiamento a 12,5% ao ano, a diferença aparece no bolso e em hectares.',
    metrics: () => { const c = S().consorcio; return [['PARCELA', brl(c.parcelaMensal)], ['ECONOMIA', mi(c.custoTotalFinanciamento - c.custoTotalConsorcio)], ['ESFORÇO', `-${n1(c.reducaoEsforco * 100)}%`]]; }, dur: 15000, panel: 'juros',
    enter: () => { setLeft({ layer: 'colheita', yieldYear: 2025 }); camera({ center: [-55.745, -12.526], zoom: 13.3, pitch: 30, bearing: 8 }); } },
  { id: 'distribuicao', source: 'distribuicao', kicker: 'REDE DE DISTRIBUIÇÃO · IA', title: 'O agro puxa o investimento. A rede decide quem capta.',
    body: 'Cooperativas, FIDCs e securitizadoras procuram lastro agro com risco medido. A NEXO entrega a elas produtores qualificados por IA, com cadência de SDR e score atualizado a cada imagem. O banco ganha visão de cada hectare da carteira e controle sobre o que antes era só declaração.',
    metrics: () => [['PARCEIROS', String(DEMO_INSTITUTIONS.length)], ['CARTEIRA RURAL', `R$ ${DEMO_INSTITUTIONS.reduce((t, i) => t + i[2], 0).toLocaleString('pt-BR')} mi`], ['PIPELINE', mi(S().pipeline)]], dur: 15000, panel: 'distribuicao',
    enter: () => { set({ split: false, terrain: false, selection: null }); setLeft({ layer: 'satelite', index: 'ndvi' }); camera({ center: [-55.745, -12.53], zoom: 12.2, pitch: 30, bearing: -12, duration: 3200 }); } },
  { id: 'fechamento', kicker: 'NEXO', title: 'Visão de cada hectare. Controle de cada real.',
    body: 'Satélite, colheita, logística, score, IA Agrotech e consórcio numa plataforma ligada a fontes públicas (Sentinel-2, NASA POWER, IBGE, BCB, Comex Stat, DataJud) e ao CRM do parceiro. Implantação por carteira, começando pelos municípios onde o banco ou a cooperativa já opera.',
    metrics: () => [['MUNICÍPIOS-FOCO', String(S().ranking.length)], ['HECTARES NO MAPA', totalHa().toLocaleString('pt-BR')], ['PIPELINE', mi(S().pipeline)]], dur: 11000,
    enter: () => { set({ split: false, terrain: false, selection: null }); setLeft({ layer: 'satelite', index: 'ndvi' }); set({ dateIdx: lastClear() }); camera({ center: [-55.745, -12.53], zoom: 12.6, pitch: 20, bearing: 0, duration: 3000 }); } },
];

export function startTour() { orbit(false); loadAgrotech(); set({ tour: 0, tourAuto: true, sidebar: false, help: false, palette: false, playing: false }); }
export function endTour() { orbit(false); set({ tour: null, playing: false, split: false, terrain: false, selection: null, sidebar: true }); }
export function stepTour(d: number) {
  const s = getState(); if (s.tour === null) return;
  const n = s.tour + d;
  if (n < 0) return;
  if (n >= STEPS.length) { endTour(); return; }
  set({ tour: n });
}

function PanelShell({ icon, kicker, title, children }: { icon: React.ReactNode; kicker: string; title: string; children: React.ReactNode }) {
  return (
    <div className="hud geo-rise pointer-events-auto w-[360px] p-4">
      <div className="flex items-center gap-2 font-mono text-[11px] tracking-wide text-fg-3">{icon}{kicker}</div>
      <div className="mt-1 text-sm font-medium">{title}</div>
      {children}
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-2"><span className="flex-1 text-[10px] text-fg-3">Mesmos dados de exemplo e mesmos cálculos do app.</span>
        <button className="ctl h-7 border border-accent/50 px-2 text-xs text-accent" onClick={() => { const st = getState(); const k = st.tour !== null ? STEPS[st.tour].source : undefined; if (k) set({ source: k, tourAuto: false }); }}><Database size={12} />Consultar fonte</button></div>
    </div>
  );
}
const tone = (v: number) => (v >= 68 ? '#9BE15D' : v >= 55 ? '#F5B544' : '#F2665A');
function Bar({ label, value, max = 100, right, i = 0, hi = false }: { label: string; value: number; max?: number; right: string; i?: number; hi?: boolean }) {
  return (
    <li className="geo-rise" style={{ animationDelay: `${0.1 + i * 0.07}s` }}>
      <div className="flex justify-between text-xs"><span className={hi ? 'font-medium text-fg' : 'text-fg-2'}>{label}</span><span className="num text-fg">{right}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-white/8"><div className="h-1.5 rounded-full" style={{ width: `${(value / max) * 100}%`, background: hi ? '#9BE15D' : tone(value) }} /></div>
    </li>
  );
}

function PublicoPanel() {
  const s = S();
  return (
    <PanelShell icon={<Target size={13} className="text-accent" />} kicker="AGRO-SENSE · RANKING REGIONAL" title="Municípios-foco do ICP, pelo índice regional">
      <ul className="mt-3 space-y-1.5">{s.ranking.map((r, i) => <Bar key={r.ibge} i={i} label={`${i + 1}. ${r.name}/${r.uf}`} value={r.score} right={`${n1(r.score)} · ${r.rating}`} hi={r.ibge === s.aurora.ibge} />)}</ul>
      <p className="mt-3 text-2xs leading-relaxed text-fg-3">Pesos: inadimplência {s.weights.inad}, endividamento {s.weights.endiv}, satélite {s.weights.sat}, comex {s.weights.comex}, clima {s.weights.clima}, jurídico {s.weights.jur}. ICP: 200 a 3.000 ha, grãos, CAR regular.</p>
    </PanelShell>
  );
}
function ReclamacoesPanel() {
  const c = S().complaints, max = Math.max(...c.map((x) => x.comments));
  return (
    <PanelShell icon={<MessageSquareWarning size={13} className="text-warn" />} kicker="SOCIAL LISTENING · TEMAS" title="Principais reclamações, por engajamento">
      <ul className="mt-3 space-y-2">{c.map((x, i) => <Bar key={x.topic} i={i} label={x.topic} value={x.comments} max={max} right={`${x.comments} coment. · ${x.posts} post${x.posts > 1 ? 's' : ''}`} hi={false} />)}</ul>
      <p className="mt-3 text-2xs leading-relaxed text-fg-3">Fontes públicas: RSS de notícias, YouTube e Reddit. Sem raspagem do LinkedIn; só a página da própria empresa.</p>
    </PanelShell>
  );
}
function CreditoPanel() {
  const s = S(), a = s.aurora, m = a.muni;
  const o = 0.4 * a.own.ndvi + 0.35 * a.own.div + 0.25 * a.own.jur;
  return (
    <PanelShell icon={<ShieldCheck size={13} className="text-accent" />} kicker="AGRO-SENSE · PRODUTOR" title="Agropecuária Santa Aurora · Sorriso/MT">
      <div className="mt-3 flex items-end gap-3">
        <div className="num text-[44px] font-semibold leading-none">{n1(a.score)}</div>
        <div className="mb-1 rounded-md bg-accent px-2 py-0.5 text-sm font-bold text-accent-ink">{a.rating}</div>
        <div className="mb-1 ml-auto text-right text-2xs text-fg-3">{a.areaHa.toLocaleString('pt-BR')} ha · CAR {a.carStatus}<div className="text-fg-2">fit ICP {a.fit}</div></div>
      </div>
      <div className="mt-3 font-mono text-[10px] tracking-wide text-fg-3">REGIONAL · SORRISO {n1(m.score)}</div>
      <ul className="mt-1.5 space-y-1.5">{s.dimensions.map((d, i) => <Bar key={d.id} i={i} label={`${d.label} (peso ${s.weights[d.id]})`} value={m.idx[d.id]} right={String(m.idx[d.id])} />)}</ul>
      <div className="mt-3 font-mono text-[10px] tracking-wide text-fg-3">PRÓPRIO DO PRODUTOR · {n1(o)}</div>
      <ul className="mt-1.5 space-y-1.5">
        <Bar i={6} label="NDVI hist. (do mapa)" value={a.own.ndvi} right={String(a.own.ndvi)} hi />
        <Bar i={7} label="Endividamento" value={a.own.div} right={String(a.own.div)} />
        <Bar i={8} label="Jurídico" value={a.own.jur} right={String(a.own.jur)} />
      </ul>
      <p className="num mt-3 rounded-md bg-surface-2/70 px-2 py-1.5 font-mono text-[10.5px] text-fg-2">0,4 × {n1(m.score)} + 0,6 × {n1(o)} = {n1(a.score)} → {a.rating}</p>
    </PanelShell>
  );
}
function TetoPanel() {
  const s = S(), a = s.aurora, c = a.credito;
  const st = { liberada: 'text-accent', condicionada: 'text-fg-2', bloqueada: 'text-danger' } as const;
  return (
    <PanelShell icon={<Landmark size={13} className="text-accent" />} kicker="SCORE NEXO · TETO EM ONDAS" title="Agropecuária Santa Aurora · Sorriso/MT">
      <div className="mt-3 flex items-end gap-3">
        <div className="num text-[44px] font-semibold leading-none">{n1(c.score)}</div>
        <div className="mb-1 rounded-md px-2 py-0.5 text-sm font-bold text-accent-ink" style={{ background: RATING_COR[c.rating] }}>{c.rating}</div>
        <div className="mb-1 ml-auto text-right"><div className="num text-xl font-semibold text-accent">{brlCurto(c.teto)}</div><div className="text-2xs text-fg-3">teto em {c.ondas.length} ondas</div></div>
      </div>
      <ul className="mt-3 space-y-1.5">
        <Bar i={0} label="Agro-Sense do produtor (peso 60)" value={c.componentes.agrosense} right={n1(c.componentes.agrosense)} />
        <Bar i={1} label="Clima de Sorriso (peso 20)" value={c.componentes.clima} right={String(c.componentes.clima)} />
        <Bar i={2} label={`Solo: ${a.solo.classe} (peso 20)`} value={c.componentes.solo.total} right={String(c.componentes.solo.total)} hi />
      </ul>
      <p className="num mt-3 rounded-md bg-surface-2/70 px-2 py-1.5 font-mono text-[10.5px] text-fg-2">{a.areaHa.toLocaleString('pt-BR')} ha × {CONSORCIO_PADRAO.margemScHa} sc × R$ {CONSORCIO_PADRAO.precoSaca} × {Math.round(c.comprometimento * 100)}% = {brlCurto(c.capacidadeAnual)}/ano ÷ {brlCurto(c.parcelaAnualPorOnda)} por onda = {c.ondas.length} ondas</p>
      <ol className="mt-2 space-y-1">{c.ondas.map((o, i) => (
        <li key={o.n} className="geo-rise flex items-center gap-2 text-xs" style={{ animationDelay: `${0.3 + i * 0.12}s` }}>
          <span className="num w-14 text-fg">Onda {o.n}</span><span className="truncate text-fg-2">{CATEGORIAS[o.categoria].nome}</span><span className="num text-fg-3">{o.safra}</span><span className={`ml-auto ${st[o.status]}`}>{o.status}</span>
        </li>))}</ol>
      <div className="mt-2 text-2xs text-fg-3">Busque qualquer produtor na barra do topo do mapa (atalho /).</div>
    </PanelShell>
  );
}
function AgrotechPanel() {
  const { d, status, erro } = useAgrotech();
  if (!d) return <PanelShell icon={<Sprout size={13} className="text-accent" />} kicker="AGROTECH · CONSULTANDO" title="NASA POWER, satélite e IBGE PAM…"><div className="mt-3 h-24 animate-pulse rounded-md bg-surface-2/70" /></PanelShell>;
  const f = d.safras;
  return (
    <PanelShell icon={<Sprout size={13} className="text-accent" />} kicker={`AGROTECH · ${status === 'real' ? 'DADOS DAS FONTES' : 'SÉRIES DE EXEMPLO'}`} title={`${d.local.nome.replace(' (exemplo)', '')} · ${n1(d.periodo.anos)} anos`}>
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-md border border-accent/40 bg-accent/10 py-1.5"><div className="num text-lg font-semibold text-accent">{d.score.total}</div><div className="text-[10px] text-fg-3">score Agrotech</div></div>
        <div className="rounded-md border border-line bg-surface-2/70 py-1.5"><div className="num text-lg font-semibold">{d.medias.produtividadeSoja != null ? n1(d.medias.produtividadeSoja) : '—'}</div><div className="text-[10px] text-fg-3">sc/ha município</div></div>
        <div className="rounded-md border border-line bg-surface-2/70 py-1.5"><div className="num text-lg font-semibold">{d.estimativaAtual ? n1(d.estimativaAtual.scHa) : '—'}</div><div className="text-[10px] text-fg-3">{d.estimativaAtual ? `estimado ${d.estimativaAtual.safra}` : 'sem estimativa'}</div></div>
      </div>
      <div className="mt-3 font-mono text-[10px] tracking-wide text-fg-3">NDVI · PICO DE CADA SAFRA</div>
      <div className="mt-1"><NdviChart d={d} t={TEMA_HUD} w={340} h={130} /></div>
      <div className="mt-2 font-mono text-[10px] tracking-wide text-fg-3">CHUVA OUT–MAR (MM) · MAIOR VERANICO (DIAS) · MÉDIA {d.medias.chuvaMm.toLocaleString('pt-BR')} MM</div>
      <div className="mt-6"><ChuvaSafras safras={f} media={d.medias.chuvaMm} t={TEMA_HUD} h={84} compacto /></div>
      {d.alertas.slice(0, 2).map((a, i) => <p key={i} className={`mt-2 text-2xs leading-relaxed ${a.nivel === 'alto' ? 'text-danger' : 'text-warn'}`}>{a.texto}</p>)}
      {status === 'exemplo' && <p className="mt-2 text-[10px] text-fg-3">Séries de exemplo{erro ? ' (fontes indisponíveis nesta tela)' : ''}. No app, os mesmos gráficos usam NASA POWER, MODIS/Sentinel-2 e IBGE.</p>}
    </PanelShell>
  );
}
function JurosPanel() {
  const s = S(), c = s.consorcio, p = s.premissas;
  const yrs = c.desembolsoAnual.consorcio.length, maxv = Math.max(...c.desembolsoAnual.consorcio, ...c.desembolsoAnual.financiamento);
  return (
    <PanelShell icon={<Percent size={13} className="text-accent" />} kicker="CONSÓRCIO EM ONDAS · SIMULAÇÃO PADRÃO" title={`3 ondas de ${mi(p.carta)} · ${p.prazoMeses} meses · adm. ${p.taxaAdm}% + FR ${p.fundoReserva}%`}>
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <div className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1.5"><div className="font-mono text-[10px] text-fg-3">CONSÓRCIO</div><div className="num text-sm font-semibold">{mi(c.custoTotalConsorcio)}</div><div className="num text-2xs text-fg-2">{brl(c.parcelaMensal)}/mês por carta</div></div>
        <div className="rounded-md border border-line bg-surface-2/70 px-2 py-1.5"><div className="font-mono text-[10px] text-fg-3">FINANCIAMENTO {String(p.jurosComparado).replace('.', ',')}% A.A.</div><div className="num text-sm font-semibold">{mi(c.custoTotalFinanciamento)}</div><div className="num text-2xs text-fg-2">Price, {p.anosComparado} anos</div></div>
      </div>
      <div className="mt-3 font-mono text-[10px] tracking-wide text-fg-3">DESEMBOLSO ANUAL</div>
      <div className="mt-1 flex h-24 items-end gap-1" aria-label="Desembolso anual consórcio versus financiamento">
        {Array.from({ length: yrs }, (_, y) => (
          <div key={y} className="flex flex-1 items-end gap-[2px]">
            <div className="geo-rise flex-1 rounded-t-sm bg-accent" style={{ height: `${(c.desembolsoAnual.consorcio[y] / maxv) * 92}px`, animationDelay: `${y * 0.04}s` }} />
            <div className="geo-rise flex-1 rounded-t-sm bg-info/70" style={{ height: `${(c.desembolsoAnual.financiamento[y] / maxv) * 92}px`, animationDelay: `${y * 0.04}s` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-3 text-2xs text-fg-3"><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-accent" />consórcio</span><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-info/70" />financiamento</span><span className="ml-auto">anos 1–{yrs}</span></div>
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
        <div><div className="num text-sm font-semibold">{n1(c.esforcoHaAno.consorcio)}</div><div className="text-[10px] text-fg-3">ha/ano consórcio</div></div>
        <div><div className="num text-sm font-semibold">{n1(c.esforcoHaAno.financiamento)}</div><div className="text-[10px] text-fg-3">ha/ano financ.</div></div>
        <div><div className="num text-sm font-semibold text-accent">-{n1(c.reducaoEsforco * 100)}%</div><div className="text-[10px] text-fg-3">esforço em área</div></div>
      </div>
      <p className="mt-2 text-2xs leading-relaxed text-fg-3">Esforço = desembolso médio dos 6 primeiros anos ÷ margem de {p.margemScHa} sc/ha × R$ {p.precoSaca}/sc. Garantia: alienação fiduciária do próprio bem, sem hipoteca da terra.</p>
    </PanelShell>
  );
}
function DistribuicaoPanel() {
  const s = S(), carteira = DEMO_INSTITUTIONS.reduce((t, i) => t + i[2], 0);
  const SHORT = ['Cooperativa', 'FIDC agro', 'Securitizadora'];
  const nodes = DEMO_INSTITUTIONS.map(([, , pm], i) => ({ n: SHORT[i] ?? `Parceiro ${i + 1}`, pm, a: -150 + i * 60 }));
  const prods = s.producers.map((p, i) => ({ n: p.name.replace(' (exemplo)', ''), r: p.rating, a: 20 + i * 28 }));
  const P = (a: number, r: number) => [150 + r * Math.cos((a * Math.PI) / 180), 120 + r * Math.sin((a * Math.PI) / 180)];
  return (
    <PanelShell icon={<Network size={13} className="text-accent" />} kicker="CAPITAL ↔ NEXO ↔ PRODUTOR" title="Quem financia, quem distribui, quem planta">
      <svg viewBox="0 0 300 240" className="mt-2 w-full" aria-label="Rede de distribuição">
        {nodes.map((x, i) => { const [cx, cy] = P(x.a, 100); return <g key={x.n}><line x1={150} y1={120} x2={cx} y2={cy} stroke="#5AB8F2" strokeOpacity=".5" strokeDasharray="3 3"><animate attributeName="stroke-dashoffset" from="12" to="0" dur="1s" repeatCount="indefinite" /></line><circle cx={cx} cy={cy} r={6 + x.pm / 600} fill="#5AB8F2" fillOpacity=".25" stroke="#5AB8F2" /><text x={cx} y={cy - 11 - x.pm / 600} textAnchor="middle" fontSize="7.5" fill="#B4B7BE">{x.n} · R$ {x.pm.toLocaleString('pt-BR')} mi</text></g>; })}
        {prods.map((x) => { const [cx, cy] = P(x.a, 95); return <g key={x.n}><line x1={150} y1={120} x2={cx} y2={cy} stroke="#9BE15D" strokeOpacity=".45"><animate attributeName="stroke-opacity" values=".2;.7;.2" dur="2.4s" repeatCount="indefinite" /></line><circle cx={cx} cy={cy} r={5} fill="#9BE15D" fillOpacity=".3" stroke="#9BE15D" /><text x={cx} y={cy + 15} textAnchor="middle" fontSize="7" fill="#8A8F98">{x.n.split(' ').slice(-1)[0]} · {x.r}</text></g>; })}
        <circle cx={150} cy={120} r={17} fill="#141518" stroke="#9BE15D" strokeWidth="1.5" /><text x={150} y={123} textAnchor="middle" fontSize="9" fontWeight="700" fill="#e3f8f1">NEXO</text>
        <text x={150} y={146} textAnchor="middle" fontSize="6.5" fill="#9BE15D">IA · SDR · score</text>
      </svg>
      <div className="grid grid-cols-2 gap-1.5 text-xs">
        <div className="rounded-md border border-line px-2 py-1.5"><div className="text-[10px] text-fg-3">capital (parceiros)</div><div className="num font-semibold">R$ {carteira.toLocaleString('pt-BR')} mi</div></div>
        <div className="rounded-md border border-line px-2 py-1.5"><div className="text-[10px] text-fg-3">demanda (pipeline)</div><div className="num font-semibold">{mi(s.pipeline)}</div></div>
      </div>
      <ul className="mt-3 space-y-1 text-xs text-fg-2">
        <li><b className="text-fg">Visão:</b> NDVI, colheita e logística de cada hectare da carteira.</li>
        <li><b className="text-fg">Controle:</b> alerta de vigor e de gargalo antes da parcela vencer.</li>
        <li><b className="text-fg">Distribuição:</b> SDR com IA prioriza pelo fit ICP e pelo score.</li>
      </ul>
    </PanelShell>
  );
}
const PANELS: Record<Panel, () => React.JSX.Element> = { publico: PublicoPanel, reclamacoes: ReclamacoesPanel, credito: CreditoPanel, teto: TetoPanel, agrotech: AgrotechPanel, juros: JurosPanel, distribuicao: DistribuicaoPanel };

/** Painel de narração do tour + engine de cenas (timers e autoavanço). */
export function Tour({ left }: { left: number }) {
  const idx = useStore((s) => s.tour), auto = useStore((s) => s.tourAuto), src = useStore((s) => s.source);
  useAgrotech(); // métricas da cena Agrotech chegam depois da consulta
  const step = idx === null ? null : STEPS[idx];

  useEffect(() => {
    if (!step) return;
    orbit(false); set({ playing: false });
    const timers: ReturnType<typeof setTimeout>[] = [];
    step.enter({ after: (ms, fn) => { timers.push(setTimeout(fn, ms)); } });
    return () => { timers.forEach(clearTimeout); orbit(false); };
  }, [step]);
  useEffect(() => {
    if (!step || !auto || src) return;
    const t = setTimeout(() => stepTour(1), step.dur);
    return () => clearTimeout(t);
  }, [step, auto, src]);

  if (!step || idx === null) return null;
  const metrics = step.metrics();
  return (<>
    <section key={step.id} className="hud geo-rise pointer-events-auto absolute z-30 !bg-surface ![backdrop-filter:none] w-[min(420px,calc(100vw-120px))] overflow-hidden" style={{ left, top: 64 }} aria-live="polite" aria-label="Apresentação guiada">
      <div className="h-0.5 bg-white/5">{auto && <div key={step.id + String(auto)} className="geo-progress h-0.5 bg-accent" style={{ animationDuration: `${step.dur}ms` }} />}</div>
      <div className="p-4">
        <div className="flex items-center justify-between font-mono text-[11px] tracking-wide"><span className="text-accent">CENA {String(idx + 1).padStart(2, '0')}/{String(STEPS.length).padStart(2, '0')} · {step.kicker}</span>
          <button className="ctl h-6 px-1.5" aria-label="Sair da apresentação (Esc)" onClick={endTour}><X size={14} /></button></div>
        <h2 className="mt-2 text-[19px] font-semibold leading-snug">{step.title}</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-fg-2">{step.body}</p>
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {metrics.map(([k, v]) => <button key={k} disabled={!step.source} title={step.source ? 'Consultar a fonte deste número' : undefined} onClick={() => step.source && set({ source: step.source, tourAuto: false })} className="rounded-md border border-line bg-surface-2/70 px-2 py-1.5 text-left transition-colors enabled:hover:border-accent/60"><div className="font-mono text-[10px] tracking-wide text-fg-3">{k}</div><div className="num truncate text-sm font-semibold">{v}</div></button>)}
        </div>
        <div className="mt-3 flex items-center gap-1">
          <button className="ctl h-8 px-2" aria-label="Cena anterior" disabled={idx === 0} onClick={() => stepTour(-1)}><ChevronLeft size={16} /></button>
          <button className="ctl h-8 px-2" aria-label={auto ? 'Pausar avanço automático' : 'Retomar avanço automático'} onClick={() => set({ tourAuto: !auto })}>{auto ? <Pause size={14} /> : <Play size={14} />}</button>
          <button className="ctl h-8 bg-accent px-3 font-medium text-accent-ink hover:bg-accent hover:text-accent-ink" onClick={() => stepTour(1)}>{idx === STEPS.length - 1 ? 'Encerrar' : 'Próxima'}<ChevronRight size={15} /></button>
          {step.source && <button className="ctl h-8 border border-accent/50 px-2 text-xs text-accent" onClick={() => set({ source: step.source, tourAuto: false })}><Database size={13} />Fonte</button>}
          <span className="ml-auto font-mono text-[10px] text-fg-3">← → · ESPAÇO · ESC</span>
        </div>
        <div className="mt-2 text-[10px] text-fg-3">Dados simulados para demonstração.</div>
      </div>
    </section>
    {step.panel && (() => { const P = PANELS[step.panel]; return <div key={`panel-${step.panel}`} className="absolute right-[64px] top-[64px] z-30 max-h-[calc(100vh-150px)] overflow-y-auto rounded-[12px]"><P /></div>; })()}
  </>);
}
