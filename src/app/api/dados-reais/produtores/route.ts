import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { contarUf, FONTE_CAR, panoramaBrasil, UFS, type Uf } from '@/lib/dados-reais/car';
import { CENSO_BRASIL, CENSO_UF, FONTE_CENSO } from '@/lib/dados-reais/censo-agro';

export const maxDuration = 60;
// O GeoServer do SICAR fica no Brasil: a função roda em São Paulo para tentar evitar bloqueio de IP estrangeiro.
export const preferredRegion = 'gru1';

/** Se o SICAR falhou há pouco, não tenta de novo por 1 hora (o painel responde na hora com o Censo). */
let carFalhouEm = 0;
let carErro = '';
const comPrazo = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('o SICAR demorou demais para responder')), ms))]);

function censo(motivo: string) {
  return {
    tipo: 'censo' as const, unidade: 'estabelecimentos agropecuários', fonte: { nome: FONTE_CENSO.nome, url: FONTE_CENSO.url, urlMf: FONTE_CENSO.urlMf },
    consultadoEm: FONTE_CENSO.geradoEm, brasil: CENSO_BRASIL, ufs: CENSO_UF, faltando: [], carIndisponivel: motivo,
  };
}

/** Contador real de produtores por porte. Primeiro tenta o CAR ao vivo; se o SICAR não responder, usa o Censo Agropecuário 2017. */
export async function GET(req: Request) {
  if (!(await getSession())) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const u = new URL(req.url);
  const uf = u.searchParams.get('uf')?.toUpperCase() as Uf | undefined;
  const ibge = Number(u.searchParams.get('ibge')) || undefined;
  const headers = { 'cache-control': 'private, max-age=3600' };
  if (uf) {
    if (!UFS.includes(uf)) return NextResponse.json({ error: 'UF inválida' }, { status: 400 });
    try { return NextResponse.json({ tipo: 'car', fonte: FONTE_CAR, consultadoEm: new Date().toISOString(), uf, ibge, ...(await comPrazo(contarUf(uf, ibge), 15000)) }, { headers }); }
    catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
  }
  if (Date.now() - carFalhouEm < 3600_000) return NextResponse.json(censo(carErro), { headers });
  try {
    const p = await comPrazo(panoramaBrasil(), 12000);
    if (p.ufs.length < 20) throw new Error(p.faltando[0]?.erro ?? 'sem resposta');
    return NextResponse.json({ tipo: 'car', unidade: 'imóveis rurais no CAR', ...p }, { headers });
  } catch (e) {
    carFalhouEm = Date.now();
    const cause = e instanceof Error && e.cause instanceof Error ? ` (${e.cause.message})` : '';
    carErro = (e instanceof Error ? e.message : String(e)) + cause;
    console.error('[dados-reais] SICAR indisponível, usando o Censo Agropecuário 2017:', carErro);
    return NextResponse.json(censo(carErro), { headers });
  }
}
