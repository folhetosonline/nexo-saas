/**
 * Tira dados pessoais do texto que sai para provedores gratuitos de IA e os devolve na resposta.
 * Nomes conhecidos viram marcadores ([CONTATO], [EMPRESA]...); e-mail, telefone, CPF e CNPJ são apagados.
 * Não reconhece nomes de terceiros que o contato digite na conversa.
 */
export type Troca = { marcador: string; valores: (string | null | undefined)[]; exibir: string };
export type Mascara = { ocultar(t: string): string; revelar(t: string): string; revelarFluxo(): { push(t: string): string; fim(): string } };

const PADROES: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[E-MAIL]'],
  [/(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/g, '[CNPJ]'],
  [/(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g, '[CPF OU TELEFONE]'],
  [/(?<!\d)(?:\+?55[\s-]?)?\(?\d{2}\)?[\s-]?9?\d{4}[\s-]?\d{4}(?!\d)/g, '[TELEFONE]'],
];
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function criarMascara(trocas: Troca[]): Mascara {
  // Do maior para o menor: "Fazenda João Silva" sai inteira antes de "João".
  const alvos = trocas.flatMap((t) => t.valores.map((v) => ({ v: v?.trim() ?? '', m: `[${t.marcador}]` }))).filter((x) => x.v.length >= 2).sort((a, b) => b.v.length - a.v.length)
    .map((x) => ({ re: new RegExp(`(?<![\\p{L}\\p{N}])${escapar(x.v)}(?![\\p{L}\\p{N}])`, 'giu'), m: x.m }));
  const maior = Math.max(0, ...trocas.map((t) => t.marcador.length + 2));
  const ocultar = (t: string) => {
    let r = t;
    for (const a of alvos) r = r.replace(a.re, a.m);
    for (const [re, m] of PADROES) r = r.replace(re, m);
    return r;
  };
  const revelar = (t: string) => trocas.reduce((r, x) => r.replace(new RegExp(`\\[${escapar(x.marcador)}\\]`, 'gi'), () => x.exibir), t);
  return {
    ocultar, revelar,
    /** Em streaming o marcador pode chegar partido: segura o texto a partir de um "[" ainda aberto. */
    revelarFluxo() {
      let resto = '';
      return {
        push(t) {
          resto += t;
          const i = resto.lastIndexOf('[');
          const corte = i >= 0 && !resto.includes(']', i) && resto.length - i < maior ? i : resto.length;
          const pronto = resto.slice(0, corte); resto = resto.slice(corte);
          return revelar(pronto);
        },
        fim() { const f = revelar(resto); resto = ''; return f; },
      };
    },
  };
}
