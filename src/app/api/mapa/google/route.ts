import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { http } from '@/lib/http';

/**
 * Sessão da Map Tiles API do Google (imagem de satélite 2D). A chave vai para o navegador dentro da URL dos tiles,
 * como em qualquer mapa do Google: restrinja-a no Google Cloud ao domínio do app e só à Map Tiles API.
 */
let cache: { session: string; exp: number } | null = null;

export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: 'sem sessão' }, { status: 401 });
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return NextResponse.json({ ativo: false, motivo: 'Defina GOOGLE_MAPS_API_KEY com a Map Tiles API ativada.' });
  try {
    if (!cache || cache.exp < Date.now() + 3600_000) {
      const r = await http<{ session: string; expiry: string }>(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mapType: 'satellite', language: 'pt-BR', region: 'BR' }),
      });
      cache = { session: r.session, exp: Number(r.expiry) * 1000 };
    }
    return NextResponse.json({ ativo: true, tiles: `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${cache.session}&key=${key}` }, { headers: { 'cache-control': 'private, max-age=3600' } });
  } catch (e) {
    return NextResponse.json({ ativo: false, motivo: e instanceof Error ? e.message : String(e) });
  }
}
