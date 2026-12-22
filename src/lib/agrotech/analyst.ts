import Anthropic from '@anthropic-ai/sdk';
import { clienteFreellmapi, fonteIa, modeloFreellmapi } from '@/lib/ia/fonte';
import { criarMascara } from '@/lib/ia/mascara';
import type { Dossie } from './types';

export const AGROTECH_MODEL = 'claude-opus-5-5';

const SYSTEM = `Você é o Agrotech, analista agronômico e de crédito rural da plataforma NEXO. Escreve para o gerente comercial que vai visitar o produtor e para o comitê de crédito.

Regras:
- Use só os números do dossiê em JSON. Não invente dados, preços, nomes ou eventos. Quando algo faltar, diga que falta e qual fonte resolveria.
- O dossiê traz séries de 5 anos ou mais de clima diário (NASA POWER ou Open-Meteo ERA5), vigor da lavoura por satélite (NDVI de Sentinel-2 ou MODIS) e produtividade oficial do município (IBGE PAM). Cite a fonte de cada número na primeira vez que ele aparecer.
- A produtividade do IBGE é do município, não da fazenda. O NDVI é da área da fazenda. Deixe essa diferença clara sempre que comparar os dois.
- A safra marcada como parcial está em curso: trate os números dela como parciais.
- Se exemplo for true, abra com uma linha dizendo que a análise usa séries de exemplo do modo demonstração.
- Português do Brasil, frases completas, tom direto de consultor. Sem jargão desnecessário. Números com vírgula decimal.

Formato, em Markdown, nesta ordem:
## Parecer em uma frase
## O que os 5 anos mostram
Tabela curta por safra (safra, chuva out–mar, maior veranico, NDVI de pico, produtividade do município) e 3 a 5 leituras.
## Riscos para a próxima safra
Do mais grave ao menos grave, cada um com o número que o sustenta.
## Capacidade de pagamento e crédito
Como o histórico afeta o fluxo de caixa. Compare, sem inventar valores, o Consórcio em Ondas (parcela fixa, sem juros compostos, garantia no próprio bem) com financiamento a juros variáveis, e sugira em que meses concentrar a parcela, alinhados à colheita mostrada pelo NDVI.
## O que confirmar na visita
3 a 5 perguntas ou checagens de campo.`;

export type ContextoConta = { nome: string; cultura?: string | null; areaHa?: number | null; municipio?: string | null };

export function promptUsuario(d: Dossie, c: ContextoConta) {
  // Série de NDVI resumida para caber no contexto sem perder a forma: um ponto por mês.
  const porMes = new Map<string, number[]>();
  for (const p of d.ndviSerie) porMes.set(p.d.slice(0, 7), [...(porMes.get(p.d.slice(0, 7)) ?? []), p.ndvi]);
  const ndviMensal = [...porMes].map(([m, v]) => [m, Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 1000) / 1000]);
  const { ndviSerie: _omit, ...resto } = d;
  return `Conta: ${c.nome}${c.cultura ? ` · cultura ${c.cultura}` : ''}${c.areaHa ? ` · ${c.areaHa} ha` : ''}${c.municipio ? ` · ${c.municipio}` : ''}

Dossiê Agrotech (JSON):
${JSON.stringify({ ...resto, ndviMensal })}`;
}

/** Faz a análise com a IA configurada, em streaming, e devolve os pedaços de texto conforme chegam. */
export async function* analisar(d: Dossie, c: ContextoConta): AsyncGenerator<string, { model: string }> {
  return yield* fonteIa() === 'freellmapi' ? analisarFreellmapi(d, c) : analisarClaude(d, c);
}

/** O que sai para o freellmapi: sem o nome da conta, sem o local exato (nome, coordenadas) e sem o município. */
export function pedidoFreellmapi(d: Dossie, c: ContextoConta) {
  const mascara = criarMascara([{ marcador: 'CONTA', valores: [c.nome, d.local.nome], exibir: c.nome }, { marcador: 'MUNICÍPIO', valores: [c.municipio, c.municipio?.split('/')[0]], exibir: c.municipio ?? 'município' }]);
  const { local: _local, ...resto } = d;
  const prompt = mascara.ocultar(promptUsuario(resto as Dossie, { ...c, municipio: null }));
  return { mascara, prompt: `${prompt}\n\nRefira-se à conta sempre como [CONTA] e ao município como [MUNICÍPIO], com os colchetes.` };
}

async function* analisarFreellmapi(d: Dossie, c: ContextoConta): AsyncGenerator<string, { model: string }> {
  const { mascara, prompt } = pedidoFreellmapi(d, c);
  const stream = clienteFreellmapi(240_000).messages.stream({ model: modeloFreellmapi(), max_tokens: 8000, system: SYSTEM, messages: [{ role: 'user', content: prompt }] });
  const fluxo = mascara.revelarFluxo();
  let vazio = true;
  for await (const ev of stream) {
    if (ev.type !== 'content_block_delta' || ev.delta.type !== 'text_delta') continue;
    const t = fluxo.push(ev.delta.text);
    if (t) { vazio = false; yield t; }
  }
  const resto = fluxo.fim();
  if (resto) { vazio = false; yield resto; }
  const final = await stream.finalMessage();
  if (vazio) throw new Error('o modelo gratuito não devolveu texto.');
  if (final.stop_reason === 'max_tokens') yield '\n\n_A análise passou do tamanho máximo e foi cortada._';
  return { model: `freellmapi:${final.model}` };
}

async function* analisarClaude(d: Dossie, c: ContextoConta): AsyncGenerator<string, { model: string }> {
  const client = new Anthropic();
  const stream = client.beta.messages.stream({
    model: AGROTECH_MODEL,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content: promptUsuario(d, c) }],
  });
  for await (const ev of stream) {
    if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield ev.delta.text;
  }
  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') yield '\n\n_A análise foi interrompida pelo modelo. Tente de novo ou revise os dados da conta._';
  if (final.stop_reason === 'max_tokens') yield '\n\n_A análise passou do tamanho máximo e foi cortada._';
  return { model: final.model };
}

/** Parecer sem IA, só com as regras do motor: usado quando não há IA configurada. */
export function parecerBasico(d: Dossie, c: ContextoConta) {
  const f = d.safras.filter((s) => !s.parcial);
  const n = (x: number | null, k = 0) => (x == null ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: k, minimumFractionDigits: k }));
  const linhas = f.map((s) => `| ${s.safra} | ${n(s.chuvaMm)} mm | ${s.veranicoMax} dias | ${n(s.ndviPico, 2)} | ${s.produtividadeSoja == null ? (d.estimativaAtual?.safra === s.safra ? `${n(d.estimativaAtual.scHa, 1)} sc/ha (estimativa)` : 'sem dado') : `${n(s.produtividadeSoja, 1)} sc/ha`} |`);
  return `${d.exemplo ? '_Séries de exemplo do modo demonstração._\n\n' : ''}## Parecer em uma frase
${c.nome} tem score Agrotech ${d.score.total} de 100 em ${n(d.periodo.anos, 1)} anos de histórico.

## O que os ${Math.floor(d.periodo.anos)} anos mostram
| Safra | Chuva out–mar | Maior veranico | NDVI de pico | Soja no município |
|---|---|---|---|---|
${linhas.join('\n')}

${d.score.componentes.map((x) => `- **${x.rotulo}:** ${x.valor}/100, ${x.leitura}.`).join('\n')}

## Alertas
${d.alertas.length ? d.alertas.map((a) => `- ${a.texto}`).join('\n') : '- Nenhum alerta.'}

_Parecer gerado pelas regras do motor. Configure ANTHROPIC_API_KEY ou o freellmapi para a análise completa do Agrotech._`;
}
