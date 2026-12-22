import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLIENTE_IDS, clienteDe, ehCliente } from '@/lib/clientes';

describe('clientes', () => {
  it('todo logotipo cadastrado existe em public/', () => {
    for (const c of CLIENTE_IDS) { const { logo } = clienteDe(c); if (logo) expect(existsSync(`public${logo.src}`)).toBe(true); }
  });
  it('só aceita cliente cadastrado', () => {
    expect(ehCliente('ademicon')).toBe(true);
    for (const v of ['outro', 'toString', '', null, undefined]) expect(ehCliente(v)).toBe(false);
  });
});
