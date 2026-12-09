'use client';
import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap, type RasterTileSource, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { FIELDS, POIS, SAT_DATES, fieldById } from '../lib/data';
import { MACHINES, ROUTES, T0, type SimResult } from '../lib/sim';
import { registerProtocols } from '../lib/tiles';
import { getState, set, subscribe, type State, type View } from '../store';
import { getSim } from '../sim-cache';
import { brl, produtorById, produtores, RATING_COR } from '../lib/produtores';

/* Registro dos mapas montados, para sincronizar câmera no split e voar até seleções. */
const maps = new Map<'left' | 'right', MLMap>();
let syncing = false;

export function flyToField(id: string) {
  const f = fieldById(id); const m = maps.get('left');
  if (!f || !m) return;
  m.fitBounds([[f.bbox[0], f.bbox[1]], [f.bbox[2], f.bbox[3]]], { padding: { top: 80, bottom: 160, left: getState().sidebar ? 340 : 80, right: 400 }, duration: 700, maxZoom: 16 });
}
export function flyTo(center: [number, number], zoom = 14.5) { maps.get('left')?.flyTo({ center, zoom, duration: 700 }); }
/** Seleciona um produtor ou empresa: abre o score e o teto de crédito no inspetor e voa até a fazenda (ou o município). */
export function selecionarProdutor(id: string) {
  const p = produtorById(id); if (!p) return;
  set({ selection: { type: 'producer', id } });
  maps.get('left')?.flyTo({ center: p.farm ? p.farm.center : p.at, zoom: p.farm ? 12.4 : 10.5, pitch: 0, bearing: 0, duration: 2200, essential: true });
}
export function zoomBy(d: number) { const m = maps.get('left'); m?.easeTo({ zoom: m.getZoom() + d, duration: 200 }); }
export function resetNorth() { maps.get('left')?.easeTo({ bearing: 0, pitch: getState().terrain ? 60 : 0, duration: 300 }); }

/** Câmera cinematográfica (tour e paleta). */
export function camera(o: { center?: [number, number]; zoom?: number; pitch?: number; bearing?: number; duration?: number }) {
  maps.get('left')?.flyTo({ ...o, duration: o.duration ?? 1800, essential: true });
}
let orbitRaf = 0;
/** Giro lento em torno do centro (cena 3D do tour). Para ao primeiro toque do usuário. */
export function orbit(on: boolean) {
  cancelAnimationFrame(orbitRaf);
  const m = maps.get('left');
  if (!on || !m) return;
  const tick = () => { m.setBearing(m.getBearing() + 0.07); orbitRaf = requestAnimationFrame(tick); };
  orbitRaf = requestAnimationFrame(tick);
}
/** Caminhões na fila da moega num dado minuto. */
export const queueAt = (t: number) => { const sim = getSim(), k = Math.max(0, t - T0); return MACHINES.filter((x) => sim.frames[x.id][k]?.status === 'na fila').length; };

const BASE_URL = process.env.NEXT_PUBLIC_BASEMAP_URL; // ex.: tiles de satélite reais em produção

const fc = <G,>(features: G[]) => ({ type: 'FeatureCollection' as const, features });
const fieldsGeo = fc(FIELDS.map((f, i) => ({ type: 'Feature' as const, id: i, properties: { id: f.id, name: f.name, ha: f.ha }, geometry: { type: 'Polygon' as const, coordinates: [f.ring] } })));
const routesGeo = fc(ROUTES.map((r, i) => ({ type: 'Feature' as const, id: i, properties: { id: r.id, kind: r.kind }, geometry: { type: 'LineString' as const, coordinates: r.line } })));
const poisGeo = fc(POIS.map((p, i) => ({ type: 'Feature' as const, id: i, properties: { id: p.id, kind: p.kind, name: p.name }, geometry: { type: 'Point' as const, coordinates: p.at } })));

function machinesGeo(sim: SimResult, t: number) {
  const k = Math.max(0, Math.min(t - T0, sim.frames.H1.length - 1));
  return fc(MACHINES.map((m, i) => { const f = sim.frames[m.id][k]; return { type: 'Feature' as const, id: i, properties: { id: m.id, kind: m.kind, status: f.status, label: m.id }, geometry: { type: 'Point' as const, coordinates: f.pos } }; }));
}

const idxTiles = (v: View, date: string, live = getState().live.sat) => [live ? `/api/sat/tile/${v.index}/${date}/{z}/{x}/{y}` : `nexo-idx://{z}/{x}/{y}?i=${v.index}&d=${date}`];
/** Fundo: satélite do Google quando ligado, senão URL própria ou a base simulada. */
function baseSource(google: string | null) {
  const raster = (tiles: string[], max: number) => ({ type: 'raster' as const, tiles, tileSize: 256, maxzoom: max, minzoom: 9 });
  if (google) return { ...raster([google], 20), attribution: '<b>Google</b> · Imagens © Google' };
  return BASE_URL ? { ...raster([BASE_URL], 19), attribution: 'Imagem base' } : { ...raster(['nexo-base://{z}/{x}/{y}'], 16), attribution: 'Base simulada · dados mockados' };
}
function swapBase(m: MLMap, google: string | null) {
  if (!m.getLayer('base')) return;
  const paint = { 'raster-opacity': 1, 'raster-saturation': google ? -0.15 : -0.25, 'raster-brightness-max': google ? 0.9 : 0.85 };
  m.removeLayer('base'); m.removeSource('base');
  m.addSource('base', baseSource(google));
  m.addLayer({ id: 'base', type: 'raster', source: 'base', paint }, 'hillshade');
}
const yieldTiles = (v: View) => [`nexo-yield://{z}/{x}/{y}?y=${v.yieldYear}`];
/** Uso do solo: MapBiomas pelo servidor; na prévia sem servidor, uma versão simulada coerente com a base. */
const usoTiles = (v: View, server = getState().live.server) => [server ? `/api/sat/uso/tile/${v.usoAno}/{z}/{x}/{y}` : `nexo-uso://{z}/{x}/{y}`];

function style(v: View, s: State): StyleSpecification {
  const date = SAT_DATES[s.dateIdx].date;
  const raster = (tiles: string[], max = 16) => ({ type: 'raster' as const, tiles, tileSize: 256, maxzoom: max, minzoom: 9 });
  return {
    version: 8,
    sources: {
      base: baseSource(s.live.google),
      idx: raster(idxTiles(v, date)),
      yield: raster(yieldTiles(v)),
      uso: { ...raster(usoTiles(v, s.live.server)), attribution: s.live.server ? 'Uso do solo: MapBiomas (CC BY-SA)' : '' },
      relief: raster(['nexo-relief://{z}/{x}/{y}']),
      dem: { type: 'raster-dem', tiles: ['nexo-dem://{z}/{x}/{y}'], tileSize: 256, encoding: 'terrarium', maxzoom: 14, minzoom: 9 },
      fields: { type: 'geojson', data: fieldsGeo },
      routes: { type: 'geojson', data: routesGeo },
      pois: { type: 'geojson', data: poisGeo },
      machines: { type: 'geojson', data: machinesGeo(getSim(), s.time) },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#1F2B1F' } },
      { id: 'base', type: 'raster', source: 'base', paint: { 'raster-opacity': 1, 'raster-saturation': -0.25, 'raster-brightness-max': 0.85 } },
      { id: 'hillshade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.25, 'hillshade-shadow-color': '#000000', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#000000' } },
      { id: 'idx', type: 'raster', source: 'idx', paint: { 'raster-opacity': 0.95, 'raster-fade-duration': 120 } },
      { id: 'yield', type: 'raster', source: 'yield', paint: { 'raster-opacity': 0.95, 'raster-fade-duration': 120 } },
      { id: 'uso', type: 'raster', source: 'uso', paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 120 } },
      { id: 'relief', type: 'raster', source: 'relief', paint: { 'raster-opacity': 0.85 } },
      { id: 'fields-fill', type: 'fill', source: 'fields', paint: { 'fill-color': '#9BE15D', 'fill-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 0.08, ['boolean', ['feature-state', 'hover'], false], 0.05, 0] } },
      { id: 'fields-line', type: 'line', source: 'fields', paint: { 'line-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#9BE15D', '#ECEDEF'], 'line-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 1, 0.55], 'line-width': ['case', ['boolean', ['feature-state', 'selected'], false], 2.5, 1.1] } },
      { id: 'routes-casing', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0B0C0E', 'line-width': 7, 'line-opacity': 0.7 } },
      { id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'kind'], 'expedição', '#5AB8F2', '#F5B544'], 'line-width': ['case', ['boolean', ['feature-state', 'selected'], false], 5, 3], 'line-dasharray': [2, 1.2] } },
      { id: 'pois', type: 'circle', source: 'pois', paint: { 'circle-radius': 9, 'circle-color': '#141518', 'circle-stroke-color': ['match', ['get', 'kind'], 'armazem', '#F5B544', '#5AB8F2'], 'circle-stroke-width': 3 } },
      { id: 'machines-halo', type: 'circle', source: 'machines', paint: { 'circle-radius': 15, 'circle-color': '#9BE15D', 'circle-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 0.25, 0] } },
      { id: 'machines', type: 'circle', source: 'machines', paint: {
        'circle-radius': ['match', ['get', 'kind'], 'colheitadeira', 7.5, 6],
        'circle-color': ['match', ['get', 'status'], 'colhendo', '#9BE15D', 'em rota', '#5AB8F2', 'retornando', '#5AB8F2', 'carregando', '#ECEDEF', 'descarregando', '#ECEDEF', 'na fila', '#F2665A', 'aguardando caminhão', '#F2665A', '#8A8F98'],
        'circle-stroke-color': '#0B0C0E', 'circle-stroke-width': 2 } },
    ].map((l) => (ALL.includes(l.id) ? { ...l, layout: { ...('layout' in l ? l.layout : {}), visibility: visibleIn(v).has(l.id) ? 'visible' : 'none' } } : l)) as StyleSpecification['layers'],
  };
}

const VIS: Record<View['layer'], string[]> = {
  satelite: ['idx'], colheita: ['yield'], relevo: ['relief'], uso: ['uso'], logistica: ['routes-casing', 'routes', 'pois', 'machines-halo', 'machines'],
};
const ALL = ['idx', 'yield', 'uso', 'relief', 'routes-casing', 'routes', 'pois', 'machines-halo', 'machines'];
function visibleIn(v: View) {
  const on = new Set(VIS[v.layer]);
  on.add('pois'); // armazém sempre visível como referência
  return on;
}
/** Enquadramento da operação de colheita (talhões A4–A6, armazém e terminal). */
const FLEET_VIEW = { center: [-55.717, -12.53] as [number, number], zoom: 13.25 };

function applyView(m: MLMap, v: View, s: State, prev?: { v: View; s: State }) {
  const on = visibleIn(v);
  for (const id of ALL) m.setLayoutProperty(id, 'visibility', on.has(id) ? 'visible' : 'none');
  m.setPaintProperty('hillshade', 'hillshade-exaggeration', v.layer === 'relevo' ? 0.6 : 0.2);
  m.setPaintProperty('base', 'raster-saturation', v.layer === 'logistica' ? -0.6 : -0.25);
  const date = SAT_DATES[s.dateIdx].date;
  if (!prev || prev.v.index !== v.index || prev.s.dateIdx !== s.dateIdx || prev.s.live.sat !== s.live.sat) (m.getSource('idx') as RasterTileSource).setTiles(idxTiles(v, date, s.live.sat));
  if (!prev || prev.v.yieldYear !== v.yieldYear) (m.getSource('yield') as RasterTileSource).setTiles(yieldTiles(v));
  if (!prev || prev.v.usoAno !== v.usoAno || prev.s.live.server !== s.live.server) (m.getSource('uso') as RasterTileSource).setTiles(usoTiles(v, s.live.server));
}

type SelHold = { cur: { src: string; id: number } | null };
function applySelection(m: MLMap, sel: State['selection'], h: SelHold) {
  if (h.cur) m.setFeatureState({ source: h.cur.src, id: h.cur.id }, { selected: false });
  h.cur = null;
  if (!sel) return;
  const map = { field: ['fields', FIELDS.findIndex((f) => f.id === sel.id)], machine: ['machines', MACHINES.findIndex((x) => x.id === sel.id)], route: ['routes', ROUTES.findIndex((r) => r.id === sel.id)], poi: ['pois', POIS.findIndex((p) => p.id === sel.id)] } as const;
  if (sel.type === 'producer') return;
  const [src, id] = map[sel.type];
  if (id >= 0) { m.setFeatureState({ source: src, id }, { selected: true }); h.cur = { src, id }; }
}

export function MapView({ side }: { side: 'left' | 'right' }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    registerProtocols();
    const s0 = getState(), v0 = side === 'left' ? s0.left : s0.right;
    const other = maps.get(side === 'left' ? 'right' : 'left');
    const m = new maplibregl.Map({
      container: el.current!, style: style(v0, s0), attributionControl: BASE_URL ? { compact: true } : false,
      center: other?.getCenter() ?? [-55.768, -12.527], zoom: other?.getZoom() ?? 13.4, pitch: other?.getPitch() ?? 0, bearing: other?.getBearing() ?? 0,
      minZoom: 3.5, maxZoom: 18.5, maxBounds: [[-76, -35], [-32, 7]], fadeDuration: 0, maxPitch: 75,
    });
    maps.set(side, m);
    let prev: { v: View; s: State } | undefined;
    let markers: maplibregl.Marker[] = [];
    const prodMarkers: maplibregl.Marker[] = [];
    const hold: SelHold = { cur: null };

    // 'style.load' chega antes de 'load' (que espera todos os tiles): o HUD responde desde o primeiro quadro
    m.once('style.load', () => {
      const s = getState(); applyView(m, side === 'left' ? s.left : s.right, s); applySelection(m, s.selection, hold);
      if (s.terrain) m.setTerrain({ source: 'dem', exaggeration: 4 });
      prev = { v: side === 'left' ? s.left : s.right, s };
      // rótulos dos talhões como marcadores HTML leves (sem depender de glyphs remotos)
      markers = FIELDS.map((f) => {
        const d = document.createElement('div');
        d.className = 'pointer-events-none rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-sm';
        d.textContent = f.name.replace('Talhão ', '');
        return new maplibregl.Marker({ element: d }).setLngLat(f.center).addTo(m);
      });
      const toggleLabels = () => markers.forEach((mk) => { mk.getElement().style.display = m.getZoom() >= 13.2 && getState()[side].layer !== 'logistica' ? '' : 'none'; });
      m.on('zoom', toggleLabels); toggleLabels();
      // produtores e empresas: pino com rating e teto de crédito; clique abre o score no inspetor
      if (side === 'left') for (const p of produtores()) {
        const d = document.createElement('button');
        d.type = 'button'; d.className = 'geo-prod'; d.dataset.id = p.id;
        d.setAttribute('aria-label', `${p.nome}: rating ${p.credito.rating}, teto ${brl(p.credito.teto)}`);
        d.innerHTML = `<span class="geo-prod-r" style="background:${RATING_COR[p.credito.rating]}">${p.credito.rating}</span><span class="geo-prod-n">${p.nome}</span><span class="geo-prod-v">${p.credito.teto ? brl(p.credito.teto) : 'sem oferta'}</span>`;
        d.addEventListener('click', (ev) => { ev.stopPropagation(); selecionarProdutor(p.id); });
        prodMarkers.push(new maplibregl.Marker({ element: d, anchor: 'bottom' }).setLngLat(p.at).addTo(m));
      }
      const marcarProd = () => { const s = getState(); prodMarkers.forEach((mk) => { const el = mk.getElement(); el.dataset.sel = String(s.selection?.type === 'producer' && s.selection.id === el.dataset.id); }); };
      subscribe(marcarProd); marcarProd();
    });

    // clique: máquina > rota > armazém > talhão
    m.on('click', (e) => {
      const hit = (layers: string[]) => m.queryRenderedFeatures(e.point, { layers: layers.filter((l) => m.getLayoutProperty(l, 'visibility') !== 'none') })[0];
      const f = hit(['machines']) ?? hit(['routes']) ?? hit(['pois']) ?? hit(['fields-fill']);
      if (!f) { set({ selection: null }); return; }
      const type = f.layer.id === 'machines' ? 'machine' : f.layer.id === 'routes' ? 'route' : f.layer.id === 'pois' ? 'poi' : 'field';
      set({ selection: { type, id: String(f.properties.id) } });
    });
    // sonda do cursor (telemetria no rodapé), no máximo 1 atualização por quadro
    let probeRaf = 0;
    if (side === 'left') {
      m.on('mousemove', (e) => { cancelAnimationFrame(probeRaf); probeRaf = requestAnimationFrame(() => set({ cursor: [e.lngLat.lng, e.lngLat.lat] })); });
      m.on('mouseout', () => { cancelAnimationFrame(probeRaf); set({ cursor: null }); });
      m.on('mousedown', () => orbit(false));
      m.on('touchstart', () => orbit(false));
    }
    // alerta pulsante na moega quando há fila (modo Logística)
    const pingEl = document.createElement('div');
    pingEl.className = 'geo-ping'; pingEl.setAttribute('aria-hidden', 'true');
    const ping = new maplibregl.Marker({ element: pingEl }).setLngLat(POIS[0].at).addTo(m);
    const updatePing = () => { const s = getState(), v = side === 'left' ? s.left : s.right, q = queueAt(s.time); pingEl.style.display = v.layer === 'logistica' && q >= 2 ? '' : 'none'; pingEl.dataset.level = q >= 3 ? 'danger' : 'warn'; };
    updatePing();
    let hovered: number | null = null;
    m.on('mousemove', 'fields-fill', (e) => {
      const id = e.features?.[0]?.id as number | undefined;
      if (hovered !== null) m.setFeatureState({ source: 'fields', id: hovered }, { hover: false });
      if (id != null) { m.setFeatureState({ source: 'fields', id }, { hover: true }); hovered = id; }
      m.getCanvas().style.cursor = 'pointer';
    });
    m.on('mouseleave', 'fields-fill', () => { if (hovered !== null) m.setFeatureState({ source: 'fields', id: hovered }, { hover: false }); hovered = null; m.getCanvas().style.cursor = ''; });
    for (const l of ['machines', 'routes', 'pois']) { m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer'; }); m.on('mouseleave', l, () => { m.getCanvas().style.cursor = ''; }); }

    // sincroniza câmera com o outro lado do split
    m.on('move', () => {
      if (syncing) return; const o = maps.get(side === 'left' ? 'right' : 'left'); if (!o) return;
      syncing = true; o.jumpTo({ center: m.getCenter(), zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() }); syncing = false;
    });

    // reage ao store sem re-render React
    const unsub = subscribe(() => {
      if (!m.isStyleLoaded() && !prev) return;
      const s = getState(), v = side === 'left' ? s.left : s.right;
      if (!prev) return;
      if (prev.v !== v || prev.s.dateIdx !== s.dateIdx || prev.s.live.sat !== s.live.sat || prev.s.live.server !== s.live.server) applyView(m, v, s, prev);
      if (prev.s.live.google !== s.live.google) { swapBase(m, s.live.google); applyView(m, v, s); }
      if (prev.s.time !== s.time) (m.getSource('machines') as GeoJSONSource).setData(machinesGeo(getSim(), s.time));
      if (prev.s.time !== s.time || prev.v.layer !== v.layer) updatePing();
      if (prev.s.selection !== s.selection) applySelection(m, s.selection, hold);
      if (prev.s.terrain !== s.terrain) {
        if (s.terrain) { m.setTerrain({ source: 'dem', exaggeration: 4 }); if (side === 'left') m.easeTo({ pitch: 62, bearing: -20, duration: 600 }); }
        else { m.setTerrain(null); if (side === 'left') m.easeTo({ pitch: 0, bearing: 0, duration: 400 }); }
      }
      if (prev.v.layer !== v.layer) {
        m.fire('zoom');
        if (side === 'left' && v.layer === 'logistica') m.flyTo({ ...FLEET_VIEW, duration: 800 });
      }
      prev = { v, s };
    });
    return () => { unsub(); cancelAnimationFrame(probeRaf); if (side === 'left') orbit(false); ping.remove(); markers.forEach((x) => x.remove()); maps.delete(side); m.remove(); };
  }, [side]);
  // posição inline: o CSS do MapLibre (.maplibregl-map{position:relative}) vence utilitários em @layer
  return <div ref={el} style={{ position: "absolute", inset: 0 }} aria-label={side === 'left' ? 'Mapa principal' : 'Mapa de comparação'} role="region" />;
}
