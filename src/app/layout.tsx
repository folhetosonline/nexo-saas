import type { Metadata } from 'next';
import { CookieBar } from '@/components/CookieBar';

export const metadata: Metadata = { title: 'NEXO · Sales Intelligence', description: 'Crédito agro, score Agro-Sense e inteligência comercial' };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&display=swap" />
      </head>
      <body>{children}<CookieBar /></body>
    </html>
  );
}
