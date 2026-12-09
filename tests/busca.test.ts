import { describe, expect, it } from 'vitest';
import { classesPorTermo, CULTURAS_FILTRO, CLASSES } from '@/lib/sat/mapbiomas-classes';

describe('busca por cultura', () => {
  it('liga termos do produtor às classes do MapBiomas', () => {
    expect(classesPorTermo('soja').map((c) => c.id)).toContain(39);
    expect(classesPorTermo('milho').map((c) => c.id)).toContain(41);
    expect(classesPorTermo('gado').map((c) => c.id)).toEqual([15]);
    expect(classesPorTermo('algodão').map((c) => c.id)).toContain(62);
    expect(classesPorTermo('so')).toEqual([]);
  });
  it('filtros só usam classes existentes', () => {
    for (const id of CULTURAS_FILTRO) expect(CLASSES[id]).toBeTruthy();
  });
});
