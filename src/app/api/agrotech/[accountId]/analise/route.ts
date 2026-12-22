import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { db, schema } from '@/db';
import { getSession } from '@/lib/auth';
import { analisar, parecerBasico } from '@/lib/agrotech/analyst';
import { fonteIa } from '@/lib/ia/fonte';
import { dossieDaConta } from '@/lib/agrotech/service';

export const maxDuration = 300;

/** Análise do Agrotech em streaming (texto Markdown). Sem IA configurada (ver lib/ia/fonte.ts), devolve o parecer das regras do motor. */
export async function POST(req: Request, { params }: { params: Promise<{ accountId: string }> }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'Entre no NEXO para usar o Agrotech.' }, { status: 401 });
  const { accountId } = await params;
  const exemplo = new URL(req.url).searchParams.has('exemplo');
  let ctx;
  try { ctx = await dossieDaConta(s.org, accountId, { exemplo }); } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
  const { account, row, dossier } = ctx;
  const [m] = account.ibge ? await db.select().from(schema.municipalities).where(eq(schema.municipalities.ibge, account.ibge)) : [];
  const conta = { nome: account.name, cultura: account.culture, areaHa: account.areaHa, municipio: m ? `${m.name}/${m.uf}` : null };
  const enc = new TextEncoder();

  const fonte = fonteIa();
  if (fonte === 'regras') {
    return new Response(parecerBasico(dossier, conta), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'x-agrotech-model': 'regras' } });
  }

  const [ia, chave] = fonte === 'claude' ? ['Claude', 'ANTHROPIC_API_KEY'] : ['freellmapi', 'FREELLMAPI_API_KEY'];
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      let texto = '';
      try {
        const it = analisar(dossier, conta);
        let r = await it.next();
        while (!r.done) { texto += r.value; c.enqueue(enc.encode(r.value)); r = await it.next(); }
        if (row) await db.update(schema.agrotechDossiers).set({ analysis: texto, analysisModel: r.value.model }).where(eq(schema.agrotechDossiers.id, row.id));
      } catch (e) {
        const msg = e instanceof Anthropic.AuthenticationError ? `chave do ${ia} inválida (${chave}).`
          : e instanceof Anthropic.RateLimitError ? `limite de uso do ${ia} atingido; tente em instantes.`
          : e instanceof Anthropic.APIError ? `erro ${e.status ?? 'de conexão'} na API do ${ia}.`
          : e instanceof Error ? e.message : String(e);
        c.enqueue(enc.encode(`\n\n_Agrotech: ${msg}_\n\n${texto ? '' : parecerBasico(dossier, conta)}`));
      } finally { c.close(); }
    },
  });
  return new Response(body, { headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store', 'x-agrotech-model': fonte } });
}
