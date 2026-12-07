/** Classificador léxico PT-BR para o domínio de crédito rural. Abaixo de |0,15| vai para revisão humana. */
const POS = ['bom', 'ótimo', 'otimo', 'excelente', 'faz sentido', 'recomendo', 'contemplad', 'aprovad', 'cresce', 'recorde de safra', 'alívio', 'alivio', 'vale a pena', 'gostei', 'funcionou', 'sem hipoteca'];
const NEG = ['fila', 'corte', 'cortou', 'negad', 'hipoteca', 'juros alto', 'juro alto', 'recuperação judicial', 'recuperacao judicial', 'inadimpl', 'calote', 'prejuízo', 'prejuizo', 'quebra', 'endividad', 'execução', 'execucao', 'atraso', 'seca', 'difícil', 'dificil', 'absurdo', 'piorou'];

export function classify(text: string): { sentiment: 'positivo' | 'negativo' | 'neutro' | 'revisar'; score: number } {
  const t = ` ${text.toLowerCase()} `;
  let p = 0, n = 0;
  for (const w of POS) if (t.includes(w)) p++;
  for (const w of NEG) if (t.includes(w)) n++;
  if (p + n === 0) return { sentiment: 'revisar', score: 0 };
  const score = (p - n) / (p + n);
  if (score >= 0.34) return { sentiment: 'positivo', score };
  if (score <= -0.34) return { sentiment: 'negativo', score };
  return { sentiment: Math.abs(score) < 0.15 ? 'revisar' : 'neutro', score };
}
