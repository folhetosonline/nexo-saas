'use client';
import dynamic from 'next/dynamic';
import '@/features/geo/geo.css';

// MapLibre precisa de window/WebGL: carrega só no navegador.
export const GeoMap = dynamic(() => import('@/features/geo/GeoApp').then((m) => m.GeoApp), {
  ssr: false,
  loading: () => <div className="fixed inset-0 grid place-items-center bg-canvas text-sm text-fg-3">Carregando mapa…</div>,
});
