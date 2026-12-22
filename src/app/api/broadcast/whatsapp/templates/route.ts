import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { appUrl } from '@/lib/app-url';
import { linkValido, midiaDe, type Card } from '@/lib/broadcast/canais';
import { carregarWa, criarTemplate, errosCarrossel } from '@/lib/broadcast/whatsapp';

export const maxDuration = 60;

/** Cria um template novo na conta da Meta (fica PENDING até a Meta aprovar, normalmente em minutos ou horas). */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s || s.role !== 'admin') return NextResponse.json({ error: 'Só administradores criam templates.' }, { status: 403 });
  const b = await req.json().catch(() => null) as { nome?: string; categoria?: string; cabecalho?: string; corpo?: string; rodape?: string; botoes?: string[]; exemplos?: Record<string, string>; video?: string; foto?: string; link?: { url?: string; texto?: string }; cards?: Card[] } | null;
  const nome = String(b?.nome ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 512);
  const corpo = String(b?.corpo ?? '').trim();
  if (!nome || !corpo) return NextResponse.json({ error: 'Dê um nome e escreva o texto do template.' }, { status: 400 });
  if (corpo.length > 1024) return NextResponse.json({ error: 'O texto passa de 1.024 caracteres.' }, { status: 400 });
  if (/\{\{\s*\d+\s*\}\}/.test(corpo)) return NextResponse.json({ error: 'Use variáveis com nome, como {{primeiro_nome}}, e não {{1}}.' }, { status: 400 });
  if (/^\s*\{\{|\}\}\s*$/.test(corpo)) return NextResponse.json({ error: 'A Meta não aceita texto que começa ou termina com variável. Ponha uma palavra antes e um ponto depois.' }, { status: 400 });
  const cards = Array.isArray(b?.cards) && b.cards.length ? b.cards.slice(0, 11).map((c) => ({ texto: String(c?.texto ?? ''), midia: String(c?.midia ?? ''), botoes: String(c?.botoes ?? '') })) : undefined;
  const video = !cards && b?.video ? String(b.video) : undefined, foto = !cards && !video && b?.foto ? String(b.foto) : undefined, base = appUrl();
  const link = !cards && b?.link?.url ? { url: String(b.link.url).trim(), texto: String(b.link.texto ?? '').trim() } : undefined;
  if (cards) { const e = errosCarrossel(cards); if (e.length) return NextResponse.json({ error: e.join(' ') }, { status: 400 }); }
  if (cards && corpo.length > 1024 - 34) return NextResponse.json({ error: 'No carrossel o texto vai até 990 caracteres, porque a frase de descadastro entra junto.' }, { status: 400 });
  if ((video && !midiaDe(video, 'video')) || (foto && !midiaDe(foto, 'foto'))) return NextResponse.json({ error: 'Escolha o vídeo ou a foto.' }, { status: 400 });
  if (link && (!linkValido(link.url) || !link.texto)) return NextResponse.json({ error: 'O botão do link precisa de um texto e de um endereço https://.' }, { status: 400 });
  if ((video || foto || cards) && !base) return NextResponse.json({ error: 'APP_URL não configurada no servidor.' }, { status: 500 });
  const cfg = await carregarWa(s.org, { mesmoDesligada: true });
  if (!cfg) return NextResponse.json({ error: 'Conecte o WhatsApp em Integrações antes.' }, { status: 409 });
  try {
    const r = await criarTemplate(cfg, { nome, categoria: b?.categoria === 'UTILITY' ? 'UTILITY' : 'MARKETING', cabecalho: b?.cabecalho, corpo, rodape: b?.rodape || 'Responda PARE para não receber.', botoes: (b?.botoes ?? []).map(String).filter(Boolean), exemplos: b?.exemplos ?? {}, video, foto, link, cards }, base ?? '');
    return NextResponse.json({ ok: true, id: r.id, status: r.status, nome });
  } catch (e) { return NextResponse.json({ error: `A Meta recusou: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
}
