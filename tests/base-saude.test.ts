import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('base de saúde', () => {
  it('unidades do CNES podem dividir o CNPJ, e as demais contas continuam únicas por CNPJ', () => {
    const m = readFileSync('drizzle/0007_base_saude.sql', 'utf8'), s = readFileSync('src/lib/services.ts', 'utf8');
    expect(m).toMatch(/UNIQUE INDEX "acc_org_cnpj".*WHERE "cnes" IS NULL/);
    expect(s).toContain('targetWhere: isNull(schema.accounts.cnes)'); // sem isto o ON CONFLICT não acha o índice parcial
  });
  it('migrações em ordem crescente', () => {
    const w = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')).entries.map((e: { when: number }) => e.when);
    expect(w).toEqual([...w].sort((a, b) => a - b));
  });
});
