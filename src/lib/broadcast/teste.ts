import type { Contato } from './canais';

/** Teste sem a base: pessoas digitadas na hora, que não são gravadas como contato. */
export type Destinatario = { nome: string; celular: string; empresa?: string; municipio?: string; uf?: string; cultura?: string; areaHa?: number | null };
export const MAX_TESTE = 10;
export const MAX_DIRETRIZES = 1500;
export const ehDigitado = (id: string) => id === 'teste' || id.startsWith('digitado-');

/** Linhas com algo digitado (a linha em branco do formulário não conta). */
export const preenchidos = (l: Destinatario[]) => l.filter((d) => d.nome.trim() || d.celular.trim());

const txt = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

/** Contato temporário a partir do que foi digitado. O que ficou em branco usa o texto neutro de preencher(). */
export function contatoDigitado(d: Destinatario, i: number, to?: string): Contato {
  const area = Number(d.areaHa);
  return {
    id: `digitado-${i}`, nome: txt(d.nome, 80), cargo: null, empresa: txt(d.empresa, 120) || 'sua empresa', contaId: '', tipo: 'produtor',
    municipio: txt(d.municipio, 80) || null, uf: txt(d.uf, 2).toUpperCase() || null, cultura: txt(d.cultura, 40) || null, areaHa: Number.isFinite(area) && area > 0 ? area : null,
    etapa: null, email: null, telefone: to ?? (txt(d.celular, 30) || null), whatsappOptIn: true, optOut: false, smsOptIn: true,
  };
}

/** Confere a lista digitada. `normalizar` devolve o celular em E.164 ou null. */
export function lerDestinatarios(lista: unknown, normalizar: (t: string) => string | null): { alvos: { to: string; contato: Contato }[]; erro: string | null } {
  const falha = (erro: string) => ({ alvos: [], erro });
  if (!Array.isArray(lista) || !lista.length) return falha('Digite pelo menos um nome e um celular para o teste.');
  if (lista.length > MAX_TESTE) return falha(`O teste vai para no máximo ${MAX_TESTE} números por vez.`);
  const alvos: { to: string; contato: Contato }[] = [], vistos = new Set<string>();
  for (const [i, d] of (lista as Destinatario[]).entries()) {
    const nome = txt(d?.nome, 80), to = normalizar(txt(d?.celular, 30));
    if (!nome) return falha(`Linha ${i + 1}: falta o nome.`);
    if (!to) return falha(`${nome}: celular inválido. Use DDD e número, por exemplo (65) 99999-0000. Telefone fixo não recebe.`);
    if (vistos.has(to)) return falha(`${nome}: este celular está repetido na lista.`);
    vistos.add(to); alvos.push({ to, contato: contatoDigitado(d, i, to) });
  }
  return { alvos, erro: null };
}

/** Variáveis de template que valem para uma pessoa só (reunião, simulação): quem dispara digita o valor, então não servem para um lote. */
export const VARS_INDIVIDUAIS = ['bem', 'valor_carta', 'prazo', 'data_reuniao', 'hora_reuniao'];
