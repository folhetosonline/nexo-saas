import { NextResponse } from 'next/server';
import { MSG_SAIU, MSG_VOLTOU, PALAVRAS_SAIR, PALAVRAS_VOLTAR } from '@/lib/broadcast/envio';
import { e164 } from '@/lib/broadcast/twilio';
import { carregarVonage, enviarTextoVonage } from '@/lib/broadcast/vonage';
import { registrarResposta } from '@/lib/broadcast/rotas-estado';
import { lerVonage } from '../_req';

/** Respostas por RCS ou SMS que chegam pela Vonage. PARE tira o opt-in e recebe a confirmação; VOLTAR devolve. */
export async function POST(req: Request) {
  const r = await lerVonage(req);
  if (!r) return new NextResponse('chave inválida', { status: 403 });
  const p = r.p as { from?: string; text?: string; reply?: { title?: string }; button?: { payload?: string; text?: string } };
  const de = e164(`+${String(p.from ?? '').replace(/\D/g, '')}`);
  const texto = String(p.text ?? p.reply?.title ?? p.button?.text ?? '').slice(0, 1000);
  if (!de || !texto) return new NextResponse(null, { status: 204 });
  const sair = PALAVRAS_SAIR.test(texto), voltar = !sair && PALAVRAS_VOLTAR.test(texto);
  const n = await registrarResposta(r.org, 'rcs', de, texto, sair ? 'sair' : voltar ? 'voltar' : null, 'Vonage');
  if (sair || (voltar && n)) {
    const cfg = await carregarVonage(r.org).catch(() => null);
    if (cfg) await enviarTextoVonage(cfg, de, sair ? MSG_SAIU : MSG_VOLTOU).catch(() => null);
  }
  return new NextResponse(null, { status: 204 });
}
