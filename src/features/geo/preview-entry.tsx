/** Entrada da prévia estática (sem Next): monta o HUD direto no #root. */
import { createRoot } from 'react-dom/client';
import { GeoApp } from './GeoApp';
createRoot(document.getElementById('root')!).render(<GeoApp cliente="nexo" />);
