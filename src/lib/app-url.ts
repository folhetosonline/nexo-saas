/**
 * Endereço público do site (webhooks da Twilio/Vonage, links e imagens dos cards).
 * Em produção na Vercel usa o domínio de produção que a própria Vercel informa (VERCEL_PROJECT_PRODUCTION_URL),
 * para que um APP_URL digitado errado não mande as respostas para outro site. Fora disso, vale o APP_URL.
 */
export function appUrl(): string | undefined {
  const prod = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined;
  const u = prod ? `https://${prod}` : process.env.APP_URL;
  return u ? u.replace(/\/$/, '') : undefined;
}
