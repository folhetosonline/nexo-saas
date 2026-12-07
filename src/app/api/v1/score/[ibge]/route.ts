import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getWeights } from '@/lib/services';
import { DIMENSIONS, rating, regionalScore } from '@/lib/engines/score';
import { withKey } from '../../_util';

/** Score Agro-Sense de um município (código IBGE). Produto do Módulo 2 para instituições financeiras. */
export const GET = (_: Request, { params }: { params: Promise<{ ibge: string }> }) => withKey(async (org) => {
  const ibge = Number((await params).ibge);
  const [m] = await db.select().from(schema.municipalities).where(eq(schema.municipalities.ibge, ibge));
  if (!m) throw new Error('Município sem dados. Cadastre uma conta nele ou aguarde a próxima atualização.');
  const rows = await db.select().from(schema.municipalIndex).where(eq(schema.municipalIndex.ibge, ibge));
  const idx = Object.fromEntries(rows.map((r) => [r.dimension, r.value]));
  const s = regionalScore(idx, await getWeights(org));
  return {
    municipio: m, score: s == null ? null : Math.round(s), rating: s == null ? null : rating(s),
    dimensoes: DIMENSIONS.map((d) => { const r = rows.find((x) => x.dimension === d.id); return { id: d.id, label: d.label, valor: r?.value ?? null, fonte: r?.source, referencia: r?.refDate, exemplo: r?.isSample ?? null }; }),
  };
});
