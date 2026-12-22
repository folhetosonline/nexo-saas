'use client';
import { memo, useEffect, useMemo, useState } from 'react';
import { Building2, MapPin, Sprout, Square, UserPlus, X, SlidersHorizontal } from 'lucide-react';
import { FARMS, FIELDS } from '../lib/data';
import { getState, set, setLeft, useStore, type Filtros } from '../store';
import { flyTo, flyToField, selecionarProdutor } from '../map/MapView';
import { produtores } from '../lib/produtores';
import { CLASSES, CULTURAS_FILTRO, classesPorTermo } from '@/lib/sat/mapbiomas-classes';
import { demoProducers, DEMO_MUNIS, DEMO_INSTITUTIONS } from '@/lib/demo-data';

type Conta = { id?: string; name: string; cnpj?: string | null; type: string; culture: string | null; areaHa: number | null; municipio: string | null; uf: string | null };
type Receita = { cnpj: string; razao: string; fantasia: string | null; cnae: string; municipio: string; uf: string; situacao: string };
type Res = {
  contas: Conta[]; fazendas: { id: string; name: string; city: string; center: [number, number] }[];
  talhoes: { id: string; name: string; farmId: string; ha: number; crop: string; variety: string }[];
  culturas: { id: number; nome: string; cor: string; grupo: string }[]; receita: Receita | null; receitaErro?: string | null; local?: boolean;
};

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const UFS = ['MT', 'GO', 'MS', 'BA', 'MA', 'PI', 'TO', 'PR', 'RS', 'SP', 'MG'];
const AREAS = [0, 500, 1000, 3000];
const ativo = (f: Filtros) => !!(f.tipo || f.culturas.length || f.uf || f.areaMin);
const produtorDaConta = (name: string) => produtores().find((p) => sem(name).includes(sem(p.nome)));
const farmDaConta = (name: string) => FARMS.find((f) => sem(name).includes(sem(f.nexoAccount)) || sem(name).includes(sem(f.name)));

/** Fallback sem servidor (prévia): mesma busca sobre os dados de exemplo. */
function buscaLocal(q: string, f: Filtros): Res {
  const t = sem(q.trim()), cult = classesPorTermo(q);
  const muni = (ibge: number) => DEMO_MUNIS.find((m) => m[0] === ibge);
  const casaCultura = (culture: string, ids: number[]) => ids.some((id) => [CLASSES[id].nome.split(' ')[0], ...CLASSES[id].busca].some((b) => sem(culture).includes(sem(b))));
  const contas: Conta[] = [
    ...demoProducers().map((p) => ({ name: p.name, type: 'produtor', culture: p.culture, areaHa: p.areaHa, municipio: muni(p.ibge)?.[1] ?? null, uf: muni(p.ibge)?.[2] ?? null })),
    ...DEMO_INSTITUTIONS.map(([name, ibge]) => ({ name, type: 'instituicao', culture: null as string | null, areaHa: null as number | null, municipio: muni(ibge)?.[1] ?? null, uf: muni(ibge)?.[2] ?? null })),
  ].filter((c) => (!t || sem(`${c.name} ${c.municipio} ${c.culture}`).includes(t) || casaCultura(c.culture ?? '', cult.map((x) => x.id)))
    && (!f.tipo || c.type === f.tipo) && (!f.uf || c.uf === f.uf) && (!f.areaMin || (c.areaHa ?? 0) >= f.areaMin)
    && (!f.culturas.length || casaCultura(c.culture ?? '', f.culturas)));
  const fazendas = t ? FARMS.filter((x) => sem(`${x.name} ${x.city} ${x.nexoAccount}`).includes(t) || (cult.some((c) => c.id === 39))).map((x) => ({ id: x.id, name: x.name, city: x.city, center: x.center })) : [];
  const talhoes = t ? FIELDS.filter((x) => sem(`${x.name} ${x.id} ${x.variety} ${x.crop}`).includes(t)).slice(0, 12).map((x) => ({ id: x.id, name: x.name, farmId: x.farmId, ha: x.ha, crop: x.crop, variety: x.variety })) : [];
  return { contas, fazendas, talhoes, culturas: cult.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, grupo: c.grupo })), receita: null, local: true };
}

function useBusca(q: string, f: Filtros) {
  const [res, setRes] = useState<Res | null>(null), [carregando, setCarregando] = useState(false);
  const key = JSON.stringify([q.trim(), f]);
  useEffect(() => {
    if (!q.trim() && !ativo(f)) { setRes(null); return; }
    const ac = new AbortController();
    const h = setTimeout(async () => {
      setCarregando(true);
      const p = new URLSearchParams({ q: q.trim() });
      if (f.tipo) p.set('tipo', f.tipo); if (f.uf) p.set('uf', f.uf); if (f.areaMin) p.set('areaMin', String(f.areaMin)); if (f.culturas.length) p.set('cultura', f.culturas.join(','));
      try {
        const r = await fetch(`/api/busca?${p}`, { signal: ac.signal });
        if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error(String(r.status));
        setRes(await r.json());
      } catch (e) { if (!ac.signal.aborted) setRes(buscaLocal(q, f)); }
      finally { if (!ac.signal.aborted) setCarregando(false); }
    }, 220);
    return () => { clearTimeout(h); ac.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { res, carregando };
}

const chip = 'ctl h-6 shrink-0 px-2 text-2xs';
export const FiltrosBusca = memo(function FiltrosBusca() {
  const f = useStore((s) => s.filtros), [aberto, setAberto] = useState(false);
  const up = (p: Partial<Filtros>) => set({ filtros: { ...getState().filtros, ...p } });
  const n = (f.tipo ? 1 : 0) + f.culturas.length + (f.uf ? 1 : 0) + (f.areaMin ? 1 : 0);
  return (
    <div className="px-3 pb-2">
      <div className="flex items-center gap-1">
        <button className={chip} aria-expanded={aberto} onClick={() => setAberto(!aberto)}><SlidersHorizontal size={12} />Filtros{n ? <span className="num rounded bg-accent/20 px-1 text-accent">{n}</span> : null}</button>
        {(['', 'produtor', 'instituicao'] as const).map((t) => <button key={t} className={chip} aria-pressed={f.tipo === t} onClick={() => up({ tipo: t })}>{t === '' ? 'Todos' : t === 'produtor' ? 'Produtores' : 'Instituições'}</button>)}
        {n > 0 && <button className="ctl ml-auto h-6 px-1.5" aria-label="Limpar filtros" onClick={() => set({ filtros: { tipo: '', culturas: [], uf: '', areaMin: 0 } })}><X size={12} /></button>}
      </div>
      {aberto && <div className="mt-2 space-y-2 rounded-lg border border-line p-2">
        <div><div className="mb-1 text-2xs text-fg-3">Cultura ou pecuária (detectada por satélite)</div>
          <div className="flex flex-wrap gap-1">{CULTURAS_FILTRO.map((id) => { const c = CLASSES[id], on = f.culturas.includes(id); return (
            <button key={id} className={chip} aria-pressed={on} title={c.nome} onClick={() => up({ culturas: on ? f.culturas.filter((x) => x !== id) : [...f.culturas, id] })}>
              <span className="h-2 w-2 rounded-sm" style={{ background: c.cor }} />{id === 41 ? 'Milho e outras' : id === 15 ? 'Pecuária (pasto)' : c.nome}
            </button>); })}</div></div>
        <div><div className="mb-1 text-2xs text-fg-3">UF</div>
          <div className="flex flex-wrap gap-1"><button className={chip} aria-pressed={!f.uf} onClick={() => up({ uf: '' })}>Todas</button>{UFS.map((u) => <button key={u} className={chip} aria-pressed={f.uf === u} onClick={() => up({ uf: u })}>{u}</button>)}</div></div>
        <div><div className="mb-1 text-2xs text-fg-3">Área mínima</div>
          <div className="flex flex-wrap gap-1">{AREAS.map((a) => <button key={a} className={`${chip} num`} aria-pressed={f.areaMin === a} onClick={() => up({ areaMin: a })}>{a ? `≥ ${a.toLocaleString('pt-BR')} ha` : 'Qualquer'}</button>)}</div></div>
      </div>}
    </div>
  );
});

const H = ({ children }: { children: React.ReactNode }) => <div className="px-2 pb-1 pt-2 text-2xs font-medium uppercase tracking-wide text-fg-3">{children}</div>;
const row = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg';

/** Resultados da busca única: contas (CNPJ, nome), fazendas, talhões, culturas e CNPJ na Receita. */
export const ResultadosBusca = memo(function ResultadosBusca() {
  const q = useStore((s) => s.query), f = useStore((s) => s.filtros);
  const { res, carregando } = useBusca(q, f);
  const total = useMemo(() => res ? res.contas.length + res.fazendas.length + res.talhoes.length + res.culturas.length + (res.receita ? 1 : 0) : 0, [res]);
  if (!res) return null;
  const verUso = (id: number) => { setLeft({ layer: 'uso' }); if (!f.culturas.includes(id)) set({ filtros: { ...f, culturas: [...f.culturas, id] } }); };
  return (
    <div className="border-b border-line px-1.5 pb-2" aria-live="polite">
      {res.receita && <><H>Receita Federal · fora da carteira</H>
        <div className="mx-2 rounded-lg border border-line p-2 text-xs">
          <div className="font-medium text-fg">{res.receita.fantasia || res.receita.razao}</div>
          <div className="text-fg-3">{res.receita.cnpj} · {res.receita.municipio}/{res.receita.uf} · {res.receita.situacao}</div>
          <div className="mt-0.5 text-fg-3">{res.receita.cnae}</div>
          <a href={`/contatos/nova?cnpj=${res.receita.cnpj.replace(/\D/g, '')}`} className="ctl mt-1.5 h-7 w-fit px-2 text-xs"><UserPlus size={13} />Adicionar à carteira</a>
        </div></>}
      {res.contas.length > 0 && <><H>Contas ({res.contas.length})</H>
        {res.contas.slice(0, 8).map((c, i) => { const farm = farmDaConta(c.name); return (
          <div key={c.id ?? i} className="group relative">
            <button className={row} onClick={() => { const pr = produtorDaConta(c.name); if (pr) selecionarProdutor(pr.id); else if (farm) flyTo(farm.center, 12.6); }} title="Ver no mapa, com score e teto de crédito">
              <Building2 size={14} className="shrink-0 text-fg-3" />
              <span className="min-w-0 flex-1"><span className="block truncate">{c.name}</span><span className="block truncate text-2xs text-fg-3">{[c.culture, c.municipio && `${c.municipio}/${c.uf}`, c.areaHa && `${Math.round(c.areaHa).toLocaleString('pt-BR')} ha`].filter(Boolean).join(' · ')}</span></span>
              {farm && <MapPin size={12} className="shrink-0 text-accent" />}
            </button>
            {c.id && <div className="flex gap-1 pb-1 pl-8"><a className="ctl h-6 px-1.5 text-2xs" href={`/contatos/${c.id}`}>CRM</a><a className="ctl h-6 px-1.5 text-2xs" href={`/agrotech?c=${c.id}`}>Agrotech</a></div>}
          </div>); })}</>}
      {res.fazendas.length > 0 && <><H>Fazendas</H>
        {res.fazendas.map((x) => <button key={x.id} className={row} onClick={() => flyTo(x.center, 12.6)}><MapPin size={14} className="text-fg-3" /><span className="truncate">{x.name}</span><span className="ml-auto text-2xs text-fg-3">{x.city}</span></button>)}</>}
      {res.talhoes.length > 0 && <><H>Talhões</H>
        {res.talhoes.map((x) => <button key={x.id} className={row} onClick={() => { set({ selection: { type: 'field', id: x.id } }); flyToField(x.id); }}><Square size={13} className="text-fg-3" /><span className="truncate">{x.name}</span><span className="num ml-auto text-2xs text-fg-3">{x.crop} · {x.ha} ha</span></button>)}</>}
      {res.culturas.length > 0 && <><H>Identificar por satélite</H>
        {res.culturas.map((c) => <button key={c.id} className={row} onClick={() => verUso(c.id)}><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c.cor }} /><span className="truncate">{c.nome}</span><span className="ml-auto flex items-center gap-1 text-2xs text-accent"><Sprout size={12} />ver no mapa</span></button>)}</>}
      {!total && !carregando && <div className="px-2 py-3 text-xs text-fg-3">Nada encontrado{q.trim() ? ` para “${q.trim()}”` : ''}. {res.receitaErro ? 'A Receita não respondeu para esse CNPJ.' : 'Tente o CNPJ completo (14 dígitos) para consultar a Receita.'}</div>}
      <div className="px-2 pt-1 text-2xs text-fg-3">{carregando ? 'Buscando…' : `${total} resultado${total === 1 ? '' : 's'}${res.local ? ' · dados de exemplo' : ''}`}</div>
    </div>
  );
});
