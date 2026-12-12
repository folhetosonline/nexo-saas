'use client';
import { useEffect, useState } from 'react';

type Cont = { pequeno: number; medio: number; grande: number; total: number; semArea?: number };
type Resp = { tipo: 'car' | 'censo'; unidade: string; fonte: { nome: string; url: string; urlMf?: string }; consultadoEm: string; brasil: Cont; ufs: ({ uf: string } & Cont)[]; faltando: { uf: string }[] };

const n = (v: number) => v.toLocaleString('pt-BR');
const pct = (v: number, t: number) => (t ? `${((v / t) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '');
const PORTES = [
  ['pequeno', 'Pequeno porte', 'até 4 módulos fiscais', 'var(--green, #9BE15D)'],
  ['medio', 'Médio porte', 'de 4 a 15 módulos fiscais', 'var(--gold, #F5B544)'],
  ['grande', 'Grande porte', 'acima de 15 módulos fiscais', 'var(--red, #F2665A)'],
] as const;

/** Contador da base de produtores rurais do Brasil por porte, com dados reais do CAR (consultados no servidor, cache de 1 dia). */
export function BaseProdutores() {
  const [d, setD] = useState<Resp | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    fetch('/api/dados-reais/produtores').then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? `erro ${r.status}`); if (vivo) setD(j); })
      .catch((e) => vivo && setErro(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, []);
  const b = d?.brasil;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h2>Base de produtores rurais do Brasil, por porte</h2>
      <p className="muted" style={{ marginTop: -4 }}>
        {d?.tipo === 'censo'
          ? 'Estabelecimentos agropecuários do Censo Agropecuário 2017 (IBGE), classificados pelo módulo fiscal de cada município (INCRA): pequeno até 4 módulos, médio de 4 a 15, grande acima de 15 (Lei 8.629/1993). Dados reais e oficiais.'
          : 'Imóveis rurais inscritos no Cadastro Ambiental Rural, classificados pelo tamanho em módulos fiscais (Lei 8.629/1993). Dados reais e públicos, atualizados uma vez por dia.'}
      </p>
      <div className="grid g4" style={{ marginTop: 10 }}>
        {PORTES.map(([k, l, f, c]) => (
          <div key={k} className="card kpi" style={{ borderTop: `3px solid ${c}` }}>
            <span>{l}</span><b>{b ? n(b[k]) : erro ? '–' : '…'}</b><small>{f}{b ? ` · ${pct(b[k], b.total)}` : ''}</small>
          </div>
        ))}
        <div className="card kpi hi"><span>Total na base</span><b>{b ? n(b.total) : erro ? '–' : '…'}</b><small>{d?.tipo === 'censo' ? `estabelecimentos${b?.semArea ? `, com ${n(b.semArea)} sem área` : ''}` : 'imóveis rurais (sem cancelados)'}</small></div>
      </div>
      {erro && <p className="muted" style={{ marginTop: 10 }}>Não foi possível consultar o SICAR agora ({erro}). O contador tenta de novo na próxima visita.</p>}
      {d && (
        <details style={{ marginTop: 12 }}>
          <summary className="muted" style={{ cursor: 'pointer' }}>Ver por estado ({d.ufs.length} UFs)</summary>
          <table style={{ marginTop: 8 }}><thead><tr><th>UF</th><th className="n">Pequeno</th><th className="n">Médio</th><th className="n">Grande</th><th className="n">Total</th></tr></thead>
            <tbody>{d.ufs.map((u) => <tr key={u.uf}><td>{u.uf}</td><td className="n">{n(u.pequeno)}</td><td className="n">{n(u.medio)}</td><td className="n">{n(u.grande)}</td><td className="n">{n(u.total)}</td></tr>)}</tbody>
          </table>
          {d.faltando.length > 0 && <p className="muted">Sem resposta do SICAR nesta consulta: {d.faltando.map((x) => x.uf).join(', ')}.</p>}
        </details>
      )}
      {d?.tipo === 'censo' ? (
        <p className="muted" style={{ marginTop: 10, fontSize: 12 }}>
          Fontes: <a href={d.fonte.url} target="_blank" rel="noreferrer">IBGE, Censo Agropecuário 2017, tabela 6754</a> e <a href={d.fonte.urlMf} target="_blank" rel="noreferrer">INCRA, módulo fiscal por município</a>.
          Faixas de área que cruzam o limite de 4 ou 15 módulos são divididas em proporção. O CAR ao vivo (SICAR) não respondeu, por isso o painel mostra o Censo.
        </p>
      ) : (
        <p className="muted" style={{ marginTop: 10, fontSize: 12 }}>
          Fonte: <a href="https://www.car.gov.br/publico/imoveis/index" target="_blank" rel="noreferrer">SICAR, Cadastro Ambiental Rural (Serviço Florestal Brasileiro)</a>, imóveis do tipo rural (IRU).
          {d && ` Consultado em ${new Date(d.consultadoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`} Um produtor pode ter mais de um imóvel no CAR.
        </p>
      )}
    </div>
  );
}
