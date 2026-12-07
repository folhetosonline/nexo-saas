import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { requireSession } from '@/lib/auth';
import { Flash, Head } from '@/components/ui';
import { inviteUser } from '../actions';

export default async function Config() {
  const s = await requireSession(['admin']);
  const users = await db.select().from(schema.users).where(eq(schema.users.orgId, s.org));
  return (
    <>
      <Head title="Configurações" sub="Usuários e perfis. SDR trabalha contas e pipeline; analista mexe no score e nas coletas; cliente vê só o que for compartilhado." />
      <Flash />
      <div className="grid g2">
        <div className="card scroll"><h2>Usuários</h2><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th></tr></thead><tbody>{users.map((u) => <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td></tr>)}</tbody></table></div>
        <form action={inviteUser} className="card"><h2>Convidar</h2>
          <div className="f"><label htmlFor="name">Nome</label><input id="name" name="name" required /></div>
          <div className="f"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" required /></div>
          <div className="f"><label htmlFor="role">Perfil</label><select id="role" name="role"><option value="sdr">SDR</option><option value="analista">Analista</option><option value="admin">Admin</option><option value="cliente">Cliente</option></select></div>
          <button className="pri">Criar acesso</button><p className="note">Gera uma senha temporária exibida uma vez nesta tela.</p></form>
      </div>
    </>
  );
}
