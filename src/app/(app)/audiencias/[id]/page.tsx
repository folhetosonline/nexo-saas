import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, desc, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { CANAIS_CDP, ENGAJAMENTO, nivelEngajamento } from '@/lib/consumo/regras';
import { rotuloEvento } from '@/lib/encarte/regras';
import { dt, dth, Head } from '@/components/ui';
import { excluirPessoa, salvarAutorizacoes } from '../actions';
import { PerfilPessoa } from '../perfil';

export default async function Pessoa({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession(), { id } = await params, C = schema.contacts, V = schema.encarteEvents, edita = s.role === 'admin' || s.role === 'sdr';
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [r] = await db.select({ c: C, p: schema.contactProfiles }).from(C).innerJoin(schema.accounts, eq(schema.accounts.id, C.accountId)).leftJoin(schema.contactProfiles, eq(schema.contactProfiles.contactId, C.id)).where(and(eq(C.id, id), eq(C.orgId, s.org), eq(schema.accounts.type, 'consumidor')));
  if (!r) notFound();
  const { c, p } = r;
  const [eventos, envios] = await Promise.all([
    db.select({ v: V, e: schema.encartes.conteudo }).from(V).innerJoin(schema.encartes, eq(schema.encartes.id, V.encarteId)).where(and(eq(V.orgId, s.org), eq(V.contactId, id))).orderBy(desc(V.createdAt)).limit(40),
    db.select().from(schema.broadcastMessages).where(and(eq(schema.broadcastMessages.orgId, s.org), eq(schema.broadcastMessages.contactId, id))).orderBy(desc(schema.broadcastMessages.createdAt)).limit(20),
  ]);
  const fone = c.phone?.replace(/\D/g, ''), oi = encodeURIComponent(`Olá, ${c.name.split(' ')[0]}! `), tem: Record<string, boolean> = { whatsapp: c.whatsappOptIn, rcs: c.smsOptIn, email: !!p?.emailOptIn }, pode: Record<string, boolean> = { whatsapp: !!fone, rcs: !!fone, email: !!c.email };
  const eng = ENGAJAMENTO.find(([k]) => k === nivelEngajamento(p?.engajamento ?? 0, p?.ultimoEngajamento ?? null))![1];
  return (
    <>
      <Head title={c.name} sub={<>{[c.phone, c.email, [c.cidade, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ') || 'Sem celular nem e-mail'}<br />Origem: {c.source}, em {dt(c.createdAt)}</>}>
        <Link className="btn" href="/audiencias">Voltar</Link>
        {tem.whatsapp && fone && <a className="btn pri" href={`https://wa.me/${fone}?text=${oi}`} target="_blank" rel="noreferrer">Abrir WhatsApp</a>}
        {tem.rcs && fone && <a className="btn" href={`sms:+${fone}?body=${oi}`}>Abrir SMS</a>}
        {tem.email && c.email && <a className="btn" href={`mailto:${c.email}?body=${oi}`}>Escrever e-mail</a>}
      </Head>
      <div className="grid g2e">
        <div className="card"><h2>Gosta, quer, para quando</h2><PerfilPessoa contato={c.id} nome={c.name} p={p} consumidor={{ cidade: c.cidade, uf: c.uf }} /></div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <form className="card" action={salvarAutorizacoes}><h2>Autorizações</h2><input type="hidden" name="contato" value={c.id} />
            {p?.saiuEm && <p className="rD">Pediu para não receber nada em {dt(p.saiuEm)}.</p>}
            {CANAIS_CDP.map(([k, l]) => <label className="aceite" key={k}><input type="checkbox" name={k === 'email' ? 'emailOk' : k} defaultChecked={tem[k]} disabled={!pode[k]} /> {l}{!pode[k] && ` (falta ${k === 'email' ? 'o e-mail' : 'o celular'})`}</label>)}
            <div className="f"><label htmlFor="origem">Como autorizou (para ligar um canal)</label><input id="origem" name="origem" maxLength={160} placeholder="Ex.: assinou a ficha na loja" /></div>
            {p?.consentSource && <p className="note">Último registro: {p.consentSource}, em {dth(p.consentAt)}.</p>}
            {edita && <div className="row"><button className="pri">Salvar autorizações</button><button name="acao" value="sair">Não quer receber nada</button></div>}</form>
          <div className="card"><h2>Engajamento: {eng}</h2>
            {eventos.length ? <table><tbody>{eventos.map(({ v, e }) => <tr key={v.id}><td>{rotuloEvento(v.tipo, v.valor, e.produtos.find((x) => x.id === v.alvo)?.nome)}<br /><span className="note">{e.nome}</span></td><td className="n">{dth(v.createdAt)}</td></tr>)}</tbody></table> : <p className="muted">Ainda não abriu nenhum Encarte Vivo identificado.</p>}
            {envios.length > 0 && <><h3 style={{ marginTop: 14 }}>Mensagens enviadas</h3><table><tbody>{envios.map((m) => <tr key={m.id}><td>{m.canal ?? 'mensagem'} · {m.status}</td><td className="n">{dth(m.createdAt)}</td></tr>)}</tbody></table></>}</div>
          {edita && <details className="card"><summary style={{ cursor: 'pointer' }}>Excluir esta pessoa (pedido de LGPD)</summary><form action={excluirPessoa}><input type="hidden" name="contato" value={c.id} /><label className="aceite"><input type="checkbox" name="confirmo" required /> Apagar nome, contatos, perfil e autorizações. Não dá para desfazer.</label><button>Excluir</button></form></details>}
        </div>
      </div>
    </>
  );
}
