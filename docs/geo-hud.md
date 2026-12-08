# HUD geoespacial · arquitetura e design system

Rota: `/mapa` (protegida por sessão). Prévia estática: `bash scripts/build-geo-preview.sh dist/geo-preview`.

## Análise do repositório (antes do HUD)
- Next.js 15 (App Router, server actions), React 19, TypeScript, Drizzle + Postgres, sem Tailwind: `globals.css` em CSS puro, layout de app com sidebar fixa (SYS/01…).
- Nenhuma camada de mapa nem dados geoespaciais por talhão; Agro-Sense trabalha por município (IBGE).
- Decisão: o HUD vive isolado em `src/features/geo/` com Tailwind v4 próprio (`geo.css`), para não alterar as telas existentes. `globals.css` passou a ser importado só pelo grupo `(app)` e pelo login.

## Componentes
```
src/features/geo/
  GeoApp.tsx            shell 100vw×100vh + atalhos globais
  store.ts              store externo (useSyncExternalStore): painéis assinam fatias; o mapa nunca re-renderiza por React
  map/MapView.tsx       MapLibre GL; 1 instância por lado do split, câmeras sincronizadas
  lib/tiles.ts          protocolos nexo-* (base, índices, produtividade, relevo, DEM terrarium) gerados no navegador
  lib/data.ts           fazendas, safras, talhões, datas Sentinel-2, campos raster (mock determinístico)
  lib/sim.ts            simulação minuto a minuto da colheita (3 colheitadeiras, 4 caminhões, 2 bitrens, 1 moega)
  lib/colormap.ts       rampas fixas (NDVI, NDRE, NDMI, produtividade, altitude)
  hud/Sidebar.tsx       Fazendas › Safras › Talhões, busca instantânea, NDVI e tendência de 10 dias
  hud/LayerDock.tsx     [1] Satélite [2] Colheita [3] Relevo [4] Logística + sub-opções + Split + 3D
  hud/Inspector.tsx     painel direito contextual: talhão, máquina, rota, armazém
  hud/Timeline.tsx      datas de satélite (nuvens) · safras · 06:00–21:00 da colheita com alertas
  hud/Legend.tsx        legenda fixa por lado
  hud/CommandPalette.tsx  ⌘K (cmdk)
  hud/Controls.tsx      zoom/norte, status da frota, divisor do split, ajuda de atalhos
```
Produção: trocar `lib/data.ts`/`lib/tiles.ts` por tiles reais (Sentinel Hub/Copernicus já conectado no SaaS, `NEXT_PUBLIC_BASEMAP_URL` para imagem base) e telemetria de máquinas (ISOBUS / APIs de fabricantes) mantendo a mesma interface.

## Tokens
| Token | Valor | Uso |
|---|---|---|
| `canvas` | #0B0C0E | fundo do app |
| `surface` | #141518 (82% + blur 14px nos painéis `.hud`) | painéis flutuantes |
| `surface-2` / `surface-3` | #1B1C20 / #24262B | cartões, estado ativo |
| `line` / `line-strong` | branco 10% / 16% | bordas 1px |
| `fg` / `fg-2` / `fg-3` | #ECEDEF / #B4B7BE / #8A8F98 | texto (AA sobre surface) |
| `accent` | #9BE15D | vigor, seleção, ação primária |
| `info` / `warn` / `danger` | #5AB8F2 / #F5B544 / #F2665A | em rota, atenção, gargalo |
| raios | 12px painel, 8px controle | |
| tipo | Inter 11/12/13/14, números tabulares | |

## Atalhos
1–4 camadas · ⌘K paleta · [ painel · S split · T 3D · ←/→ data ou hora · espaço reproduzir · N norte · +/− zoom · ? ajuda · Esc fechar.
