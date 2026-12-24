import '../globals.css';
import { eq } from 'drizzle-orm';
import { NexoWordmark } from '@/components/NexoWordmark';
import { num } from '@/components/ui';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { resumo } from '@/lib/contatos/base';
import { CATEGORIAS_CONTA, LINHAS, MODULOS, MODULO_IDS, TIPOS_CONTA, type TipoConta } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';

const EMPRESAS = TIPOS_CONTA.filter((t) => t !== 'consumidor'); // a conta dos consumidores não é uma empresa
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Escolha o módulo · NEXO' };

export default async function Hub() {
  const s = await requireSession();
  const [[o], r, atual] = await Promise.all([db.select().from(schema.organizations).where(eq(schema.organizations.id, s.org)), resumo(s.org), moduloAtual()]);
  const soma = (tipos: readonly TipoConta[], k: 'contatos' | 'empresas') => r.filter((x) => tipos.includes(x.tipo)).reduce((a, x) => a + x[k], 0);
  return (
    <div className="hub">
      <header className="row"><span className="nexo-brand"><NexoWordmark width={132} /></span>
        <div className="row muted"><span>{s.name} · {o?.name}</span><form action="/api/auth/logout" method="post"><button className="sm">Sair</button></form></div></header>
      <h1>Qual módulo você quer abrir?</h1>
      {LINHAS.map(([linha, titulo, sub]) => <section key={linha} className="hub-linha" aria-labelledby={`hub-${linha}`}>
        <h2 id={`hub-${linha}`}>{titulo}</h2><p className="muted">{sub}</p>
      <div className="hub-mods">
        {MODULO_IDS.filter((m) => MODULOS[m].linha === linha).map((m) => { const x = MODULOS[m]; return (
          <form key={m} action="/api/modulo" method="post"><button name="modulo" value={m} style={{ '--cor': x.cor } as React.CSSProperties}>
            <b className="t">{x.nome}</b><span className="d">{x.descricao}</span>
            <span className="l">{x.recursos.map((f) => <span key={f}>{f}</span>)}</span>
            <span className="p"><span>{x.linha === 'b2c' ? `${num(soma(x.tipos, 'contatos'))} consumidores na base` : `${num(soma(x.tipos, 'contatos'))} contatos em ${num(soma(x.tipos, 'empresas'))} empresas`}</span><span className="go">Abrir <span aria-hidden>→</span></span></span>
          </button></form>); })}
      </div>
      </section>)}
      <section className="card hub-base" aria-labelledby="hub-base-t">
        <div><h2 id="hub-base-t">Base de contatos única</h2><p className="muted">{num(soma(TIPOS_CONTA, 'contatos'))} contatos em {num(soma(EMPRESAS, 'empresas'))} empresas, disponíveis em todos os módulos.</p>
          <div className="row">{TIPOS_CONTA.filter((t) => soma([t], 'empresas')).map((t) => <span className="pill" key={t}>{CATEGORIAS_CONTA[t].plural}: {num(soma([t], 'contatos'))}</span>)}</div></div>
        <form action="/api/modulo" method="post"><input type="hidden" name="ir" value="base" /><button name="modulo" value={atual}>Ver todos os contatos</button></form>
      </section>
    </div>
  );
}
