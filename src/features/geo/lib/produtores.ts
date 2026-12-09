/**
 * Produtores e empresas no mapa, com o score de crédito e o teto em ondas calculados pelos motores do app
 * (Agro-Sense + clima + solo → creditoProdutor). Fazendas do mapa ficam na sede; as demais, no município (sem polígono do CAR ainda).
 */
import { demoStory } from '@/lib/demo-story';
import { DEMO_MUNIS } from '@/lib/demo-data';
import { FARMS } from './data';

const slug = (s: string) => s.replace(' (exemplo)', '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let cache: ReturnType<typeof montar> | null = null;
function montar() {
  return demoStory().producers.map((p) => {
    const farm = p.mapFarm ? FARMS.find((f) => f.id === p.mapFarm) : undefined;
    const m = DEMO_MUNIS.find((x) => x[0] === p.ibge)!;
    return { ...p, id: slug(p.name), nome: p.name.replace(' (exemplo)', ''), at: (farm ? farm.hq : [m[4], m[3]]) as [number, number], farm, municipio: m[1], uf: m[2], noMapa: !!farm };
  });
}
export const produtores = () => (cache ??= montar());
export type Produtor = ReturnType<typeof produtores>[number];
export const produtorById = (id: string) => produtores().find((p) => p.id === id);
export const RATING_COR: Record<string, string> = { A: '#9BE15D', B: '#5AB8F2', C: '#F5B544', D: '#F2665A', E: '#8A8F98' };
export const brl = (v: number) => v >= 1e6 ? `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : `R$ ${Math.round(v / 1e3).toLocaleString('pt-BR')} mil`;
