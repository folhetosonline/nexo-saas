import { carregarTwilio, assinaturaValida, type TwilioCfg } from '@/lib/broadcast/twilio';
import { safeEqual } from '@/lib/crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lê o POST da Twilio e confere a assinatura com o Auth Token da organização indicada na URL. */
export async function lerTwilio(req: Request): Promise<{ org: string; cfg: TwilioCfg; p: Record<string, string> } | null> {
  const u = new URL(req.url), org = u.searchParams.get('org') ?? '';
  if (!UUID.test(org) || !process.env.APP_URL) return null;
  const cfg = await carregarTwilio(org).catch(() => null);
  if (!cfg) return null;
  const p = Object.fromEntries([...new URLSearchParams(await req.text())].map(([k, v]) => [k, v]));
  const publica = `${process.env.APP_URL.replace(/\/$/, '')}${u.pathname}${u.search}`;
  // Com API Key não temos o Auth Token (que é o que a Twilio usa para assinar): vale a chave secreta da URL.
  if (cfg.apiKeySid) return cfg.cbKey && safeEqual(cfg.cbKey, u.searchParams.get('k') ?? '') ? { org, cfg, p } : null;
  return assinaturaValida(cfg.authToken, publica, p, req.headers.get('x-twilio-signature')) ? { org, cfg, p } : null;
}
