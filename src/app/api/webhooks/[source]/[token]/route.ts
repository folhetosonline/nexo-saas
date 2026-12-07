import { NextResponse } from 'next/server';
import { createHmac } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { decrypt, hmacSign, safeEqual } from '@/lib/crypto';
import { http } from '@/lib/http';
import { LeadIn, fromLinkedIn, fromMetaFields, ingestLead } from '@/lib/webhooks/inbound';

type P = { params: Promise<{ source: string; token: string }> };

async function resolve(source: string, token: string) {
  const [s] = await db.select().from(schema.inboundSecrets).where(and(eq(schema.inboundSecrets.token, token), eq(schema.inboundSecrets.source, source)));
  return s ?? null;
}

/** Verificação de assinatura do webhook da Meta (hub.challenge). */
export async function GET(req: Request, { params }: P) {
  const { source, token } = await params;
  const s = await resolve(source, token);
  const u = new URL(req.url);
  if (s && source === 'meta-leads' && u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === process.env.META_VERIFY_TOKEN) {
    return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  return NextResponse.json({ error: 'não encontrado' }, { status: 404 });
}

export async function POST(req: Request, { params }: P) {
  const { source, token } = await params;
  const s = await resolve(source, token);
  if (!s) return NextResponse.json({ error: 'não encontrado' }, { status: 404 });
  const raw = await req.text();

  try {
    if (source === 'meta-leads') {
      const sig = req.headers.get('x-hub-signature-256') ?? '';
      const app = process.env.META_APP_SECRET;
      if (!app || !safeEqual(sig, 'sha256=' + createHmac('sha256', app).update(raw).digest('hex'))) return NextResponse.json({ error: 'assinatura inválida' }, { status: 401 });
      const body = JSON.parse(raw) as { entry?: { changes?: { field: string; value: { leadgen_id: string } }[] }[] };
      const [conn] = await db.select().from(schema.connections).where(and(eq(schema.connections.orgId, s.orgId), eq(schema.connections.connector, 'meta-leads')));
      if (!conn?.secret) return NextResponse.json({ error: 'token da página não configurado' }, { status: 409 });
      const pageToken = decrypt(conn.secret);
      const results = [];
      for (const e of body.entry ?? []) for (const c of e.changes ?? []) {
        if (c.field !== 'leadgen') continue;
        const lead = await http<{ id: string; field_data: { name: string; values: string[] }[] }>(`https://graph.facebook.com/v23.0/${c.value.leadgen_id}?access_token=${pageToken}`);
        results.push(await ingestLead(s.orgId, source, fromMetaFields(lead.id, lead.field_data), lead));
      }
      return NextResponse.json({ ok: true, results });
    }

    // Demais fontes: assinatura HMAC própria (X-Nexo-Timestamp + X-Nexo-Signature), janela de 5 minutos.
    const ts = req.headers.get('x-nexo-timestamp') ?? '';
    const sig = (req.headers.get('x-nexo-signature') ?? '').replace(/^sha256=/, '');
    if (!ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300 || !safeEqual(sig, hmacSign(s.secret, raw, ts))) {
      return NextResponse.json({ error: 'assinatura inválida' }, { status: 401 });
    }
    const body = JSON.parse(raw);
    const lead = source === 'linkedin-leads' ? fromLinkedIn(String(body.id ?? body.leadId), body.answers ?? body) : LeadIn.parse(body);
    const r = await ingestLead(s.orgId, source, lead, body);
    return NextResponse.json({ ok: true, ...r }, { status: r.duplicate ? 200 : 201 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
