import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { getWeights, indexMap } from '@/lib/services';
import { DIMENSIONS, producerScore, rating, regionalScore } from '@/lib/engines/score';
import { icpFit, temIcp } from '@/lib/engines/icp';
import { SETORES } from '@/lib/contatos/classificar';
import { CATEGORIAS_CONTA, PRODUTOS, TIPOS_CONTA } from '@/lib/modulos';
import { CADENCES, cadenciaDe } from '@/lib/cadences';
import { Bar, brl, dt, dth, Head, Score, STAGES } from '@/components/ui';
import { PerfilPessoa } from '../../audiencias/perfil';
import { addNote, classifyAccount, setPhone, setSmsOptIn, setStage, setWhatsappOptIn, toggleCadence, updateOpp, updateOwn } from '../../actions';

export default async function Conta({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const { id } = await params;
  const [row] = await db.select({ a: schema.accounts, m: schema.municipalities }).from(schema.accounts)
    .leftJoin(schema.municipalities, eq(schema.municipalities.ibge, schema.accounts.ibge))
    .where(and(eq(schema.accounts.id, id), eq(schema.accounts.orgId, s.org)));
  if (!row) notFound();
  if (row.a.type === 'consumidor') redirect('/audiencias');
  const { a, m } = row;
  const [opp] = await db.select().from(schema.opportunities).where(eq(schema.opportunities.accountId, id));
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.accountId, id)).orderBy(schema.contacts.name).limit(100);
  const perfis = contacts.length ? await db.select().from(schema.contactProfiles).where(inArray(schema.contactProfiles.contactId, contacts.map((c) => c.id))) : [];
  const acts = await db.select().from(schema.activities).where(eq(schema.activities.accountId, id)).orderBy(desc(schema.activities.at)).limit(30);
  const sims = await db.select().from(schema.simulations).where(eq(schema.simulations.accountId, id)).orderBy(desc(schema.simulations.createdAt)).limit(3);
  const signals = await db.select().from(schema.signals).where(eq(schema.signals.accountId, id));
  const idx = a.ibge ? (await indexMap([a.ibge])).get(a.ibge) ?? {} : {};
  const reg = a.ibge ? regionalScore(idx, await getWeights(s.org)) : null;
  const score = producerScore(reg, a.own, a.carStatus);
  const cad = CADENCES[cadenciaDe(a.type)];
  const icp = temIcp(a) ? a : null, uf = m?.uf ?? a.uf;
  const receita = (a.enrichment as { receita?: { razao_social: string; cnae_fiscal_descricao: string; descricao_situacao_cadastral: string; qsa?: { nome_socio: string; qualificacao_socio: string }[] } } | null)?.receita;

  return (
    <>
      <Head title={a.name} sub={<>{m ? `${m.name}/${m.uf}` : [a.cidade, a.uf].filter(Boolean).join('/') || 'Local não informado'} · {CATEGORIAS_CONTA[a.type].nome} · {a.setor ?? 'setor não classificado'}{a.tipoEstabelecimento && ` · ${a.tipoEstabelecimento}`}{a.cnes && ` · CNES ${a.cnes}`} · origem: {a.source}{a.isSample && ' · dado de exemplo'}</>}>
        <Link className="btn" href="/contatos">Voltar</Link>
        {a.type === 'produtor' && <Link className="btn pri" href={`/consorcio?conta=${a.id}`}>Simular consórcio</Link>}
      </Head>
      <div className="grid gside">
        <div className="grid" style={{ alignContent: 'start' }}>
          {icp && <div className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}><div><div className="big">{rating(score)}</div><span className="muted">score {Math.round(score)} · ICP fit {icpFit({ ...icp, uf }, reg)}</span></div><Score s={reg} /></div>
            <h3 style={{ marginTop: 14 }}>Regional ({m?.name ?? '—'})</h3>
            {DIMENSIONS.map((d) => <Bar key={d.id} label={d.label} value={idx[d.id] ?? 0} max={100} text={idx[d.id] ?? '—'} color={(idx[d.id] ?? 100) < 55 ? 'var(--red)' : undefined} />)}
            {a.type === 'produtor' && <form action={updateOwn} style={{ marginTop: 12 }}>
              <input type="hidden" name="id" value={a.id} />
              <h3>Dados do produtor</h3>
              <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="ndvi">NDVI hist. (0–100)</label><input id="ndvi" name="ndvi" type="number" min={0} max={100} defaultValue={a.own?.ndvi} /></div><div className="f" style={{ flex: 1 }}><label htmlFor="div">Endivid. (0–100)</label><input id="div" name="div" type="number" min={0} max={100} defaultValue={a.own?.div} /></div><div className="f" style={{ flex: 1 }}><label htmlFor="jur">Jurídico (0–100)</label><input id="jur" name="jur" type="number" min={0} max={100} defaultValue={a.own?.jur} /></div></div>
              <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="areaHa">Área (ha)</label><input id="areaHa" name="areaHa" type="number" defaultValue={a.areaHa ?? ''} /></div><div className="f" style={{ flex: 1 }}><label htmlFor="culture">Cultura</label><input id="culture" name="culture" defaultValue={a.culture ?? ''} /></div><div className="f" style={{ flex: 1 }}><label htmlFor="carStatus">CAR</label><select id="carStatus" name="carStatus" defaultValue={a.carStatus ?? 'desconhecido'}><option value="desconhecido">Não verificado</option><option value="ativo">Ativo</option><option value="pendente">Pendente</option><option value="cancelado">Cancelado</option></select></div></div>
              <button className="sm" style={{ marginTop: 8 }}>Salvar</button>
              <p className="note">Endividamento do produtor vem do SCR apenas com autorização dele, via instituição parceira.</p>
            </form>}
          </div>}
          <form action={classifyAccount} className="card"><h2>Classificação na base</h2>
            <input type="hidden" name="id" value={a.id} />
            <div className="f"><label htmlFor="cl-type">Categoria</label><select id="cl-type" name="type" defaultValue={a.type}>{TIPOS_CONTA.filter((t) => t !== 'consumidor').map((t) => <option key={t} value={t}>{CATEGORIAS_CONTA[t].nome}</option>)}</select></div>
            <div className="row"><div className="f" style={{ flex: 2 }}><label htmlFor="cl-setor">Setor</label><select id="cl-setor" name="setor" defaultValue={a.setor ?? ''}><option value="">Não classificado</option>{[...new Set([...(a.setor ? [a.setor] : []), ...SETORES])].map((x) => <option key={x}>{x}</option>)}</select></div>
              <div className="f" style={{ flex: 1 }}><label htmlFor="cl-uf">UF</label><input id="cl-uf" name="uf" maxLength={2} defaultValue={a.uf ?? m?.uf ?? ''} /></div></div>
            <label className="muted row"><input type="checkbox" name="optOut" defaultChecked={a.optOut} style={{ minHeight: 0 }} /> Pediu para não ser contatado (opt-out)</label>
            <button className="sm" style={{ marginTop: 8 }}>Salvar classificação</button></form>
          {receita && <div className="card"><h2>Receita Federal</h2><p className="muted">{receita.razao_social}<br />{receita.cnae_fiscal_descricao}<br />Situação: {receita.descricao_situacao_cadastral}</p>
            {receita.qsa?.length ? <p className="muted">Sócios: {receita.qsa.map((q) => `${q.nome_socio} (${q.qualificacao_socio})`).join('; ')}</p> : null}</div>}
          <div className="card"><h2>Contatos</h2>{(a.telefone || a.email || a.endereco) && <p className="muted">{[a.telefone, a.email, a.endereco].filter(Boolean).join(' · ')}</p>}{contacts.length === 100 && <p className="note">Mostrando os 100 primeiros. <Link href={`/contatos?empresa=${encodeURIComponent(a.name)}`}>Ver todos na base</Link></p>}{contacts.length ? contacts.map((c) => <div key={c.id} style={{ marginBottom: 12 }}><p style={{ margin: 0 }}>{c.name}<br /><span className="muted">{c.role ?? c.profissao} {c.registro && `· ${c.conselho} ${c.registro}`} {c.email && `· ${c.email}`} {c.whatsappOptIn && '· WhatsApp com opt-in'}</span></p>
            <form action={setPhone} className="row" style={{ marginTop: 4 }}><input type="hidden" name="contact" value={c.id} /><input name="phone" type="tel" inputMode="tel" defaultValue={c.phone ?? ''} placeholder="Celular" aria-label={`Celular de ${c.name}`} style={{ flex: 1 }} /><button className="sm">Salvar celular</button></form>
            {c.smsOptIn
              ? <form action={setSmsOptIn} className="row" style={{ marginTop: 4 }}><input type="hidden" name="contact" value={c.id} /><input type="hidden" name="on" value="0" /><span className="ok note">SMS/RCS com opt-in{c.smsOptInAt ? ` desde ${dt(c.smsOptInAt)}` : ''}{c.smsOptInSource ? ` · ${c.smsOptInSource}` : ''}</span><button className="sm">Retirar opt-in</button></form>
              : <form action={setSmsOptIn} className="row" style={{ marginTop: 4 }}><input type="hidden" name="contact" value={c.id} /><input type="hidden" name="on" value="1" /><input name="origem" placeholder="Como autorizou (ex.: formulário da feira 10/12)" aria-label="Origem do opt-in" style={{ flex: 1 }} required /><button className="sm" disabled={!c.phone}>Registrar opt-in SMS/RCS</button></form>}
            {c.whatsappOptIn
              ? <form action={setWhatsappOptIn} className="row" style={{ marginTop: 4 }}><input type="hidden" name="contact" value={c.id} /><input type="hidden" name="on" value="0" /><span className="ok note">WhatsApp com opt-in</span><button className="sm">Retirar opt-in WhatsApp</button></form>
              : <form action={setWhatsappOptIn} className="row" style={{ marginTop: 4 }}><input type="hidden" name="contact" value={c.id} /><input type="hidden" name="on" value="1" /><input name="origem" placeholder="Como autorizou o WhatsApp" aria-label="Origem do opt-in de WhatsApp" style={{ flex: 1 }} required /><button className="sm" disabled={!c.phone}>Registrar opt-in WhatsApp</button></form>}
            <PerfilPessoa contato={c.id} nome={c.name} p={perfis.find((x) => x.contactId === c.id)} />
          </div>) : <p className="muted">Nenhum decisor cadastrado.</p>}</div>
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>
          {opp && <div className="card">
            <h2>Oportunidade · {PRODUTOS[opp.product] ?? opp.product}</h2>
            <form action={setStage} className="row"><input type="hidden" name="opp" value={opp.id} /><input type="hidden" name="account" value={a.id} />
              {STAGES.map(([k, l]) => <button key={k} name="stage" value={k} className={`sm ${opp.stage === k ? 'pri' : ''}`}>{l}</button>)}</form>
            <form action={updateOpp} className="row" style={{ marginTop: 10, alignItems: 'end' }}><input type="hidden" name="id" value={opp.id} /><input type="hidden" name="account" value={a.id} />
              <div className="f"><label htmlFor="value">Valor (R$)</label><input id="value" name="value" type="number" defaultValue={opp.value} /></div>
              <div className="f" style={{ flex: 1 }}><label htmlFor="nextStep">Próximo passo</label><input id="nextStep" name="nextStep" defaultValue={opp.nextStep ?? ''} /></div>
              <div className="f"><label htmlFor="nextStepAt">Data</label><input id="nextStepAt" name="nextStepAt" type="date" defaultValue={opp.nextStepAt?.toISOString().slice(0, 10) ?? ''} /></div>
              <button className="sm">Salvar</button></form>
            <h3 style={{ marginTop: 14 }}>Cadência</h3>
            {cad.map((c, i) => <form key={i} action={toggleCadence} className="row" style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
              <input type="hidden" name="id" value={opp.id} /><input type="hidden" name="step" value={i} /><input type="hidden" name="kind" value={c.kind} /><input type="hidden" name="label" value={c.label} />
              <button className="sm" aria-pressed={opp.cadenceDone.includes(i)} disabled={a.optOut || (c.kind === 'whatsapp' && !contacts.some((x) => x.whatsappOptIn))}>{opp.cadenceDone.includes(i) ? '✓' : 'Fazer'}</button>
              <b style={{ color: 'var(--gold)', width: 36 }}>D{c.d}</b><span style={{ flex: 1 }}><b>{c.label}.</b> <span className="muted">{c.text}</span></span></form>)}
            {a.optOut && <p className="rD">Conta com opt-out: cadência bloqueada.</p>}
          </div>}
          {sims.length > 0 && <div className="card"><h2>Simulações salvas</h2>{sims.map((x) => { const r = x.result as { parcelaMensal: number; esforcoHaAno: { consorcio: number; financiamento: number } }; const inp = x.input as { carta: number; ondas: number }; return <p key={x.id} className="muted">{dt(x.createdAt)}: {inp.ondas} × {brl(inp.carta)} · parcela {brl(r.parcelaMensal)} · {r.esforcoHaAno.consorcio} ha/ano vs {r.esforcoHaAno.financiamento} no financiamento</p>; })}</div>}
          {signals.length > 0 && <div className="card"><h2>Sinais de origem</h2>{signals.map((g) => <p key={g.id} className="muted">{g.connector} · {dt(g.publishedAt)}: {g.body.slice(0, 200)} {g.url && <a href={g.url} target="_blank" rel="noreferrer">fonte</a>}</p>)}</div>}
          <div className="card"><h2>Atividades</h2>
            <form action={addNote} className="row"><input type="hidden" name="account" value={a.id} /><select name="kind" aria-label="Tipo"><option value="nota">Nota</option><option value="ligacao">Ligação</option><option value="email">E-mail</option><option value="reuniao">Reunião</option></select><input name="body" required placeholder="O que aconteceu" style={{ flex: 1 }} aria-label="Descrição" /><button className="sm">Registrar</button></form>
            {acts.map((x) => <p key={x.id} style={{ margin: '10px 0 0' }}><span className="pill">{x.kind}</span> <span className="muted">{dth(x.at)}</span><br />{x.body}</p>)}
          </div>
        </div>
      </div>
    </>
  );
}
