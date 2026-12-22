import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { temIa } from '@/lib/prospeccao/ia';
import { Flash, Head } from '@/components/ui';
import { Pendente } from '../../../integracoes/pendente';
import { criarAgente } from '../../actions';

export const metadata = { title: 'Novo agente · NEXO' };
export const maxDuration = 300;

export default async function NovoAgente() {
  await requireSession(['admin', 'sdr', 'analista']);
  const ia = temIa();
  return (
    <>
      <Head title="Novo agente" sub="Escolha um ponto de partida. O agente nasce pausado para você revisar antes de procurar alguém."><Link className="btn" href="/prospeccao?aba=agentes">Voltar</Link></Head>
      <Flash />
      <div className="grid g2">
        <form action={criarAgente} className="card"><h2>{ia ? 'Descreva o que vocês vendem' : 'Começar do zero'}</h2>
          <div className="f"><label htmlFor="descricao">O que vocês vendem e para quem</label><textarea id="descricao" name="descricao" maxLength={4000} placeholder="Ex.: consórcio de máquinas agrícolas para produtores de soja no Mato Grosso" /></div>
          {ia && <div className="f"><label htmlFor="site">Site da empresa (opcional)</label><input id="site" name="site" inputMode="url" placeholder="www.suaempresa.com.br" /></div>}
          <p className="muted">{ia ? 'A IA lê a descrição e o site e sugere setores, cargos e estados.' : 'Você preenche o perfil na próxima tela. Com a chave ANTHROPIC_API_KEY no servidor, a IA sugere o perfil a partir do site.'}</p>
          <button className="pri" name="partida" value={ia ? 'ia' : 'zero'}>{ia ? 'Sugerir perfil' : 'Criar agente'}</button><Pendente compacto />
        </form>
        <form action={criarAgente} className="card"><h2>Parecidos com quem já comprou</h2>
          <p className="muted">Usa os setores, estados e níveis de cargo mais comuns nas oportunidades ganhas deste módulo.</p>
          <button name="partida" value="clientes">Usar clientes ganhos</button><Pendente compacto />
        </form>
      </div>
    </>
  );
}
