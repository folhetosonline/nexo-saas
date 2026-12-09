'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NexoWordmark } from '@/components/NexoWordmark';

const GROUPS: [string, [string, string, string][]][] = [
  ['Operação', [['/visao', '', 'Visão geral'], ['/mapa', 'GEO', 'Mapa de talhões']]],
  ['Sales Intelligence', [['/contatos', 'SYS/01', 'Contatos e contas'], ['/pipeline', 'SYS/03', 'Pipeline'], ['/listening', 'SYS/04', 'Social Listening'], ['/reunioes', 'SYS/06', 'Cadências e reuniões'], ['/broadcast', 'SYS/07', 'Broadcast']]],
  ['Crédito agro', [['/consorcio', 'M1', 'Consórcio em Ondas'], ['/agro-sense', 'M2', 'Agro-Sense Score'], ['/agrotech', 'IA', 'Agrotech'], ['/faturamento', 'R$', 'Produtos e faturamento']]],
  ['Plataforma', [['/integracoes', 'API', 'Integrações e webhooks'], ['/configuracoes', '', 'Configurações']]],
];

export function Nav({ name, org }: { name: string; org: string }) {
  const p = usePathname();
  return (
    <nav className="side" aria-label="Módulos">
      <a href="/visao" className="brand nexo-brand" aria-label="nexo, ir para a visão geral"><NexoWordmark width={116} /><small>Sales Intelligence · Agro</small></a>
      {GROUPS.map(([g, items]) => (
        <div key={g} style={{ display: 'contents' }}>
          <div className="grp">{g}</div>
          {items.map(([href, code, label]) => (
            href === '/mapa'
              ? <a key={href} href={href}><code>{code}</code>{label}</a> /* recarga completa: o mapa usa outra folha de estilo */
              : <Link key={href} href={href} className={p.startsWith(href) ? 'on' : ''}><code>{code}</code>{label}</Link>
          ))}
        </div>
      ))}
      <div className="me">{name} · {org}<form action="/api/auth/logout" method="post"><button className="sm" style={{ marginTop: 8 }}>Sair</button></form></div>
    </nav>
  );
}
