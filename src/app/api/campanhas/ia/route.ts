import { NextResponse } from 'next/server';
import { eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { rankear } from '@/lib/broadcast/ranking';
import { OBJETIVOS, sugerir, type Historico, type Objetivo, type Segmento } from '@/lib/broadcast/ia';

export const maxDuration = 60;
const top = (xs: (string | null | undefined)[], n = 4) => [...xs.filter(Boolean).reduce((m, x) => m.set(x!, (m.get(x!) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, n);
const mediana = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/** Sugestão de mensagem e orientações para o público escolhido, com base no ranking e nos resultados das campanhas anteriores. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { objetivo?: Objetivo; formato?: 'texto' | 'card'; titulo?: string; texto?: string; pedido?: string; contatoIds?: string[] };
  const objetivo: Objetivo = b.objetivo && b.objetivo in OBJETIVOS ? b.objetivo : 'primeiro';
  const rank = await rankear(s.org);
  const ids = new Set(b.contatoIds ?? []);
  const pub = ids.size ? rank.filter((l) => ids.has(l.contato.id)) : rank.filter((l) => l.prop.score >= 50);
  const segmento: Segmento = {
    total: pub.length, comOptIn: pub.filter((l) => l.podeEnviar).length, quentes: pub.filter((l) => l.prop.faixa === 'quente').length, mornos: pub.filter((l) => l.prop.faixa === 'morno').length,
    culturas: top(pub.map((l) => l.contato.cultura?.toLowerCase())), ufs: top(pub.map((l) => l.contato.uf)), bens: top(pub.map((l) => l.prop.bem), 3),
    areaMediana: mediana(pub.map((l) => l.contato.areaHa ?? 0).filter(Boolean)), cartaMediana: mediana(pub.map((l) => l.prop.cartaSugerida)),
  };
  const cs = await db.select({ id: schema.campaigns.id, formato: schema.campaigns.formato }).from(schema.campaigns).where(eq(schema.campaigns.orgId, s.org));
  let historico: Historico = [];
  if (cs.length) {
    const ids2 = cs.map((c) => c.id), fmt = new Map(cs.map((c) => [c.id, c.formato]));
    const [ms, evs] = await Promise.all([
      db.select({ id: schema.broadcastMessages.campaignId, status: schema.broadcastMessages.status, canal: schema.broadcastMessages.canal, n: sql<number>`count(*)::int` }).from(schema.broadcastMessages).where(inArray(schema.broadcastMessages.campaignId, ids2)).groupBy(schema.broadcastMessages.campaignId, schema.broadcastMessages.status, schema.broadcastMessages.canal),
      db.select({ id: schema.campaignEvents.campaignId, tipo: schema.campaignEvents.tipo, n: sql<number>`count(*)::int` }).from(schema.campaignEvents).where(inArray(schema.campaignEvents.campaignId, ids2)).groupBy(schema.campaignEvents.campaignId, schema.campaignEvents.tipo),
    ]);
    historico = ['texto', 'card'].map((f) => {
      const m = ms.filter((x) => fmt.get(x.id!) === f), e = evs.filter((x) => fmt.get(x.id) === f), sm = (fn: (x: typeof m[number]) => boolean) => m.filter(fn).reduce((t, x) => t + x.n, 0);
      return { formato: f, enviados: sm((x) => x.status !== 'erro'), entregues: sm((x) => x.status === 'delivered' || x.status === 'read'), rcs: sm((x) => x.canal === 'rcs'), sms: sm((x) => x.canal === 'sms'), aberturas: e.filter((x) => x.tipo === 'abriu').reduce((t, x) => t + x.n, 0), interesses: e.filter((x) => x.tipo === 'interesse').reduce((t, x) => t + x.n, 0) };
    }).filter((x) => x.enviados > 0);
  }
  const r = await sugerir({ objetivo, formato: b.formato === 'card' ? 'card' : 'texto', rascunho: { titulo: String(b.titulo ?? ''), texto: String(b.texto ?? '') }, pedido: String(b.pedido ?? ''), segmento, historico });
  return NextResponse.json({ ...r, segmento });
}
