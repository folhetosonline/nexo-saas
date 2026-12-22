'use server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { NIVEIS, SETORES, type Nivel } from '@/lib/contatos/classificar';
import { ehTipo } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { lerRespostaIa, reescrever, sugerirAgente, temIa } from '@/lib/prospeccao/ia';
import { CANAIS_PASSO, CONDICOES, MODELOS, PERFIL_VAZIO, REGRAS, SINAL_IDS, type CanalPasso, type Condicao, type Passo, type Perfil, type SinalId } from '@/lib/prospeccao/motor';
import * as srv from '@/lib/prospeccao/servico';

const EQUIPE = ['admin', 'sdr', 'analista'] as const;
const sessao = () => requireSession([...EQUIPE]);
const str = (f: FormData, k: string, max = 4000) => String(f.get(k) ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const linhas = (f: FormData, k: string, max = 20) => [...new Set(str(f, k).split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean))].slice(0, max);
const marcados = (f: FormData, k: string) => f.getAll(k).map(String);

async function avisar(msg: string) {
  (await cookies()).set('nexo_flash', msg, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 10, path: '/' });
}
const link = (v: string) => (/^https:\/\/[^\s]+\.[^\s]+$/.test(v) ? v : null);

/** Cria o agente (pausado) a partir da descrição, dos clientes ganhos ou em branco, e abre a tela para revisar. */
export async function criarAgente(f: FormData) {
  const s = await sessao(), modulo = await moduloAtual(), partida = str(f, 'partida');
  let perfil: Perfil = PERFIL_VAZIO, nome = str(f, 'nome', 80) || 'Novo agente', oferta = str(f, 'descricao', 300), concorrentes: string[] = [];
  if (partida === 'ia') {
    const bruto = str(f, 'site', 300), site = bruto ? link(/^https?:\/\//.test(bruto) ? bruto.replace(/^http:/, 'https:') : `https://${bruto}`) : null;
    if (bruto && !site) { await avisar('✕ Endereço do site inválido. Use algo como www.suaempresa.com.br.'); redirect('/prospeccao/agente/novo'); }
    if (!oferta && !site) { await avisar('✕ Descreva o que vocês vendem ou informe o site.'); redirect('/prospeccao/agente/novo'); }
    if (temIa()) try { ({ nome, oferta, perfil, concorrentes } = await sugerirAgente(modulo, { descricao: str(f, 'descricao'), site: site ?? undefined })); await avisar('✓ Perfil sugerido pela IA. Revise antes de ativar.'); }
    catch (e) { console.error('prospeccao: sugestão de perfil', e); await avisar('✕ A IA não conseguiu montar o perfil agora. Preencha abaixo ou tente de novo em outro agente.'); }
    else await avisar('Sem a chave ANTHROPIC_API_KEY no servidor, o perfil fica em branco para você preencher.');
  } else if (partida === 'clientes') {
    const r = await srv.perfilDosClientes(s.org, modulo);
    if (!r) { await avisar('✕ Ainda não há oportunidade ganha neste módulo para servir de modelo.'); redirect('/prospeccao/agente/novo'); }
    perfil = r.perfil; nome = 'Parecidos com clientes';
    await avisar(`✓ Perfil montado com ${r.contas} ${r.contas === 1 ? 'conta ganha' : 'contas ganhas'}. Complete a oferta e revise.`);
  }
  const a = await srv.criarAgente(s.org, modulo, { name: nome, oferta, agenda: null, perfil, sinais: SINAL_IDS, concorrentes, passos: MODELOS.consultiva.passos, modo: 'achar', aprovacao: 'todas', limiteDia: 20 }, s.uid);
  redirect(`/prospeccao/agente/${a.id}`);
}

const PASSOS_MAX = 8;
function lerPassos(f: FormData): Passo[] {
  const out: Passo[] = [];
  for (let i = 0; i < PASSOS_MAX; i++) {
    const canal = str(f, `p${i}.canal`), texto = str(f, `p${i}.texto`), se = str(f, `p${i}.se`);
    if (!Object.hasOwn(CANAIS_PASSO, canal) || !texto) continue;
    out.push({ canal: canal as CanalPasso, espera: Math.min(90, Math.max(0, Math.round(Number(str(f, `p${i}.espera`)) || 0))), se: Object.hasOwn(CONDICOES, se) ? se as Condicao : 'sempre', ...(canal === 'email' ? { assunto: str(f, `p${i}.assunto`, 200) } : {}), texto });
  }
  return out;
}

/* O campo escondido nunca se chama "id": com um campo assim, o React perde o name/value do botão clicado. */
export async function salvarAgente(f: FormData) {
  const s = await sessao(), id = str(f, 'agente'), ag = await srv.agente(s.org, id);
  if (!ag) redirect('/prospeccao?aba=agentes');
  const setores = SETORES as readonly string[], agenda = str(f, 'agenda', 300);
  const perfil: Perfil = {
    tipos: marcados(f, 'tipos').filter(ehTipo), setores: marcados(f, 'setores').filter((x) => setores.includes(x)), niveis: marcados(f, 'niveis').filter((n): n is Nivel => NIVEIS.some(([k]) => k === n)),
    cargos: linhas(f, 'cargos'), ufs: linhas(f, 'ufs', 27).map((u) => u.toUpperCase()).filter((u) => /^[A-Z]{2}$/.test(u)), excluir: linhas(f, 'excluir', 40),
    obrigatorias: REGRAS.map(([r]) => r).filter((r) => str(f, `obr.${r}`) === '1'),
  };
  const modelo = str(f, 'modelo'), trocar = str(f, 'acao') === 'modelo' && Object.hasOwn(MODELOS, modelo), passos = trocar ? MODELOS[modelo].passos : lerPassos(f);
  const oferta = str(f, 'oferta', 300).replace(/\.$/, ''), ativar = str(f, 'acao') === 'ativar';
  const falta = !oferta ? 'Diga o que vocês oferecem.' : !passos.length ? 'A sequência precisa de pelo menos um toque.' : agenda && !link(agenda) ? 'O link da agenda precisa começar com https://.' : null;
  await srv.salvarAgente(s.org, id, {
    name: str(f, 'name', 80) || ag.name, oferta: oferta || ag.oferta, agenda: link(agenda), perfil, sinais: marcados(f, 'sinais').filter((x): x is SinalId => (SINAL_IDS as string[]).includes(x)), concorrentes: linhas(f, 'concorrentes'),
    passos: passos.length ? passos : ag.passos, modo: str(f, 'modo') === 'abordar' ? 'abordar' : 'achar', aprovacao: str(f, 'aprovacao') === 'primeira' ? 'primeira' : 'todas', limiteDia: Math.min(200, Math.max(1, Math.round(Number(str(f, 'limiteDia')) || 20))),
    ...(ativar && !falta ? { status: 'ativo' as const } : {}),
  });
  if (falta) await avisar(`✕ ${falta} O restante foi salvo.`);
  else if (ativar) { const r = await srv.rodarAgente((await srv.agente(s.org, id))!); await avisar(`✓ Agente ativo. ${r.texto}`); redirect(`/prospeccao?agente=${id}`); }
  else await avisar(trocar ? `✓ Sequência trocada pelo modelo “${MODELOS[modelo].nome}”.` : '✓ Agente salvo.');
  redirect(`/prospeccao/agente/${id}`);
}

export async function alternarAgente(f: FormData) {
  const s = await sessao(), ag = await srv.agente(s.org, str(f, 'agente'));
  if (!ag) return;
  if (ag.status === 'pausado' && !ag.oferta) { await avisar('✕ Preencha a oferta antes de ativar.'); redirect(`/prospeccao/agente/${ag.id}`); }
  await srv.salvarAgente(s.org, ag.id, { status: ag.status === 'ativo' ? 'pausado' : 'ativo' });
  revalidatePath('/prospeccao');
}
export async function buscarAgora(f: FormData) {
  const s = await sessao(), ag = await srv.agente(s.org, str(f, 'agente'));
  if (!ag) return;
  await avisar(`${ag.name}: ${(await srv.rodarAgente(ag)).texto}`);
  revalidatePath('/prospeccao');
}

/* ---------- Leads e mensagens ---------- */
const atualizar = (leadId?: string) => { revalidatePath('/prospeccao'); if (leadId) revalidatePath(`/prospeccao/lead/${leadId}`); };

export async function acaoLead(f: FormData) {
  const s = await sessao(), id = str(f, 'lead'), acao = str(f, 'acao');
  if (acao === 'iniciar') await srv.iniciarSequencia(s.org, id);
  else if (acao === 'descartar') await srv.descartar(s.org, id);
  else if (acao === 'pipeline') await srv.levarAoPipeline(s.org, id, s.uid);
  else if (acao === 'conectou' || acao === 'desconectou') await srv.marcarConexao(s.org, id, acao === 'conectou');
  atualizar(id);
}

export async function acaoMensagem(f: FormData) {
  const s = await sessao(), id = str(f, 'msg'), leadId = str(f, 'lead'), acao = str(f, 'acao');
  const d = { assunto: str(f, 'assunto', 200) || null, texto: str(f, 'texto') };
  if (acao === 'aprovar') { if (d.texto) await srv.aprovarMensagem(s.org, id, s.uid, d); }
  else if (acao === 'salvar') { if (d.texto) await srv.editarMensagem(s.org, id, d); }
  else if (acao === 'enviada') await srv.marcarEnviada(s.org, id, s.uid);
  else if (acao === 'pular') await srv.pularMensagem(s.org, id, s.uid);
  else if (acao === 'editar') { const m = (await srv.mensagensDoLead(s.org, leadId)).find((x) => x.id === id); if (m) await srv.editarMensagem(s.org, id, { texto: m.texto }); }
  else if (acao === 'ia') {
    const x = await srv.lead(s.org, leadId), hist = await srv.mensagensDoLead(s.org, leadId), m = hist.find((y) => y.id === id);
    if (x && m) try { await srv.editarMensagem(s.org, id, await reescrever(x, { ...m, ...d, texto: d.texto || m.texto }, hist)); }
    catch (e) { console.error('prospeccao: reescrever', e); await avisar('✕ A IA não respondeu. O rascunho continua como estava.'); }
  }
  atualizar(leadId);
}

export async function responder(f: FormData) {
  const s = await sessao(), id = str(f, 'lead'), texto = str(f, 'texto'), x = await srv.lead(s.org, id);
  if (!x || !texto) return;
  let leitura: srv.Leitura | undefined;
  if (temIa()) try { leitura = await lerRespostaIa(x, await srv.mensagensDoLead(s.org, id), texto); } catch (e) { console.error('prospeccao: ler resposta', e); }
  const canal = str(f, 'canal');
  await srv.registrarResposta(s.org, id, texto, s.uid, Object.hasOwn(CANAIS_PASSO, canal) ? canal : 'email', leitura);
  atualizar(id);
}
