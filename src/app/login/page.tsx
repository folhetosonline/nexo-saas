import { NexoWordmark } from '@/components/NexoWordmark';
import '../globals.css';
import { sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { TERMOS_VERSAO } from '@/lib/termos';

function Aceite() {
  return (
    <label className="aceite">
      <input type="checkbox" name="aceite" value={TERMOS_VERSAO} required />
      <span>Li e aceito os <a href="/login/termos" target="_blank" rel="noreferrer">Termos de Uso e a Política de Privacidade</a>, inclusive o tratamento dos meus dados conforme a LGPD.</span>
    </label>
  );
}

export const dynamic = 'force-dynamic';

export default async function Login({ searchParams }: { searchParams: Promise<{ erro?: string; cadastro?: string }> }) {
  const sp = await searchParams;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users);
  const signup = n === 0 || sp.cadastro === '1';
  return (
    <div className="login">
      <section className="l">
        <div className="brand nexo-brand" style={{ padding: 0, marginBottom: 28 }}><NexoWordmark width={150} /><small>Hub de soluções</small></div>
        <h1>Contexto para cada oportunidade.</h1>
        <p className="muted" style={{ maxWidth: '46ch', fontSize: 16 }}>Agro, Varejo e Indústria, Saúde, CDP e Audiências e Encarte Vivo no mesmo acesso, com uma única base de contatos.</p>
      </section>
      <section className="r">
        {signup ? (
          <form action="/api/auth/signup" method="post" className="grid">
            <h2>Criar o workspace</h2>
            <div className="f"><label htmlFor="org">Empresa</label><input id="org" name="org" required /></div>
            <div className="f"><label htmlFor="name">Seu nome</label><input id="name" name="name" required /></div>
            <div className="f"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" required /></div>
            <div className="f"><label htmlFor="password">Senha (mínimo 10 caracteres)</label><input id="password" name="password" type="password" minLength={10} required /></div>
            <Aceite />
            {sp.erro && <p className="rD">{sp.erro === 'termos' ? 'Para continuar, marque o aceite dos Termos de Uso e da Política de Privacidade.' : 'Confira os dados.'}</p>}
            <button className="pri">Criar workspace</button>
          </form>
        ) : (
          <form action="/api/auth/login" method="post" className="grid">
            <h2>Entrar</h2>
            <div className="f"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
            <div className="f"><label htmlFor="password">Senha</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
            <Aceite />
            {sp.erro && <p className="rD">{sp.erro === 'termos' ? 'Para continuar, marque o aceite dos Termos de Uso e da Política de Privacidade.' : sp.erro === 'fechado' ? 'Cadastro fechado: peça um convite ao administrador.' : 'E-mail ou senha incorretos.'}</p>}
            <button className="pri">Entrar no workspace →</button>
          </form>
        )}
        <p className="note">Acesso protegido no servidor. Sessão expira em 12 horas. <a href="/login/termos">Termos e Privacidade</a></p>
      </section>
    </div>
  );
}
