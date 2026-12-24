import { PESOS_PADRAO, type Leitura, type Pesos } from './listening';

/** Radar de tendências: de onde veio cada sinal, o que cresceu e o que o resultado sugere mudar nos pesos. Contas simples, sem IA. */
export const FONTES = [['web', 'Web', 'O que os portais noticiam.'], ['redes', 'Redes sociais', 'O que as pessoas perguntam, reclamam e comentam.'], ['academia', 'Academia', 'O que os estudos mostram.']] as const;
export type Fonte = (typeof FONTES)[number][0];
export const fonteDe = (conector: string): Fonte => (conector === 'rss' ? 'web' : conector === 'academia' ? 'academia' : 'redes');

export type Tendencia = { tema: string; agora: number; antes: number; variacao: number | null };
/** Compara o período com o anterior. `variacao` é null quando o tema não aparecia antes. */
export function tendencias(sinais: { topic: string | null; publishedAt: Date }[], dias: number, agora = Date.now()): Tendencia[] {
  const m = new Map<string, Tendencia>();
  for (const s of sinais) {
    const idade = (agora - s.publishedAt.getTime()) / 864e5;
    if (!s.topic || idade < 0 || idade >= dias * 2) continue;
    const t = m.get(s.topic) ?? { tema: s.topic, agora: 0, antes: 0, variacao: null };
    if (idade < dias) t.agora++; else t.antes++;
    m.set(s.topic, t);
  }
  return [...m.values()].map((t) => ({ ...t, variacao: t.antes ? Math.round(((t.agora - t.antes) / t.antes) * 100) : null })).sort((a, b) => b.agora - a.agora || b.antes - a.antes);
}

export const MINIMO_CONVERTIDOS = 5;
const CHAVES = Object.keys(PESOS_PADRAO) as (keyof Pesos)[];
/** Arredonda para somar exatamente 100. */
export function somar100(p: Pesos): Pesos {
  const total = CHAVES.reduce((a, k) => a + p[k], 0); if (total <= 0) return { ...PESOS_PADRAO };
  const exato = CHAVES.map((k) => (p[k] * 100) / total), base = exato.map(Math.floor); let falta = 100 - base.reduce((a, x) => a + x, 0);
  for (const i of exato.map((x, j) => [x - base[j], j]).sort((a, b) => b[0] - a[0]).map((x) => x[1])) if (falta-- > 0) base[i]++;
  return Object.fromEntries(CHAVES.map((k, i) => [k, base[i]])) as Pesos;
}
/** O que foi mais forte nos sinais que viraram conta ganha peso; o que não separou nada perde. Precisa de 5 convertidos e 5 não convertidos. */
export function sugerirPesos(lidos: { convertido: boolean; l: Pick<Leitura, 'partes'> }[], atual: Pesos): Pesos | null {
  const com = lidos.filter((x) => x.l.partes.length), sim = com.filter((x) => x.convertido), nao = com.filter((x) => !x.convertido);
  if (sim.length < MINIMO_CONVERTIDOS || nao.length < MINIMO_CONVERTIDOS) return null;
  const media = (l: typeof com, i: number) => l.reduce((a, x) => a + (x.l.partes[i].max ? x.l.partes[i].pontos / x.l.partes[i].max : 0), 0) / l.length;
  return somar100(Object.fromEntries(CHAVES.map((k, i) => [k, Math.max(5, atual[k] * (1 + media(sim, i) - media(nao, i)))])) as Pesos);
}
