'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClienteSwitcher } from '@/components/ClienteSwitcher';
import { ModuloSwitcher } from '@/components/ModuloSwitcher';
import { NexoWordmark } from '@/components/NexoWordmark';
import type { ClienteId } from '@/lib/clientes';
import { MODULOS, type ModuloId } from '@/lib/modulos';

export function Nav({ name, org, modulo, cliente }: { name: string; org: string; modulo: ModuloId; cliente: ClienteId }) {
  const p = usePathname();
  return (
    <nav className="side" aria-label={MODULOS[modulo].nome}>
      <a href="/hub" className="brand nexo-brand" aria-label="nexo, ir para o hub de módulos"><NexoWordmark width={116} /></a>
      <div className="mod"><ClienteSwitcher atual={cliente} /></div>
      <div className="mod"><ModuloSwitcher atual={modulo} /></div>
      {MODULOS[modulo].menu.map(([g, items]) => (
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
