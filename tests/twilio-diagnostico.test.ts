import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/db', () => ({ db: {}, schema: {} }));
import { limparSid, limparToken, porqueSid } from '@/lib/broadcast/twilio';

const AC = 'AC' + 'a1'.repeat(16), MG = 'MG' + '0f'.repeat(16);
describe('diagnóstico da Twilio', () => {
  it('limpa espaços e invisíveis colados junto', () => {
    expect(limparSid(` ${AC}​\n`)).toBe(AC);
    expect(limparSid(`${MG.slice(0, 10)} ${MG.slice(10)}`)).toBe(MG);
    expect(limparToken(' abc def\n')).toBe('abcdef');
  });
  it('aceita SIDs certos', () => { expect(porqueSid(AC, 'Account SID', 'AC')).toBeNull(); expect(porqueSid(MG, 'Messaging Service SID', 'MG')).toBeNull(); });
  it('explica o que foi colado no lugar errado', () => {
    expect(porqueSid('SK' + 'a'.repeat(32), 'Account SID', 'AC')).toMatch(/API Key SID/);
    expect(porqueSid('PN' + 'a'.repeat(32), 'Messaging Service SID', 'MG')).toMatch(/número de telefone/);
    expect(porqueSid(AC, 'Messaging Service SID', 'MG')).toMatch(/outro campo/);
    expect(porqueSid('AC123', 'Account SID', 'AC')).toMatch(/5 caracteres/);
    expect(porqueSid('', 'Account SID', 'AC')).toMatch(/vazio/);
    expect(porqueSid('SK' + 'a'.repeat(32), 'API Key SID', 'SK')).toBeNull();
    expect(porqueSid(AC, 'API Key SID', 'SK')).toMatch(/outro campo/);
  });
});
