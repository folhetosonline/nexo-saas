import { carregarTwilio, assinaturaValida, type TwilioCfg } from '@/lib/broadcast/twilio';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lê o POST da Twilio e confere a assinatura com o Auth Token da organização indicada na URL. */
export async function lerTwilio(req: Request): Promise<{ org: string; cfg: TwilioCfg; p: Record<string, string> } | null> {
  const u = new URL(req.url), org = u.searchParams.get('org') ?? '';
  if (!UUID.test(org) || !process.env.APP_URL) return null;
  const sid = u.searchParams.get('s');
  const cfg = await carregarTwilio(org, sid && UUID.test(sid) ? sid : null).catch(() => null);
  if (!cfg) return null;
  const p = Object.fromEntries([...new URLSearchParams(await req.text())].map(([k, v]) => [k, v]));
  const publica = `${process.env.APP_URL.replace(/\/$/, '')}${u.pathname}${u.search}`;
  return assinaturaValida(cfg.authToken, publica, p, req.headers.get('x-twilio-signature')) ? { org, cfg, p } : null;
}
