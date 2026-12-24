import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { CATEGORIAS_CONTA, MODULOS, TIPOS_CONTA, linhaB2C } from '@/lib/modulos';
import { moduloAtual } from '@/lib/modulo-atual';
import { SETORES } from '@/lib/contatos/classificar';
import { ESPECIALIDADES, PROFISSOES, TIPOS_ESTABELECIMENTO } from '@/lib/contatos/saude';
import { Head } from '@/components/ui';
import { addAccount } from '../../actions';

export const metadata = { title: 'Nova conta · NEXO' };

export default async function NovaConta({ searchParams }: { searchParams: Promise<{ cnpj?: string }> }) {
  await requireSession();
  const { cnpj: cnpjNovo = '' } = await searchParams, modulo = await moduloAtual(), agro = modulo === 'agro', hcp = modulo === 'hcp';
  if (linhaB2C(modulo)) redirect('/audiencias');
  const doModulo = MODULOS[modulo].tipos, tipos = [...doModulo, ...TIPOS_CONTA.filter((t) => !doModulo.includes(t) && t !== 'consumidor')];
  return (
    <>
      <Head title="Nova conta" sub="Informe o CNPJ e a Receita Federal completa o cadastro. A conta entra no pipeline na etapa Pesquisa."><Link className="btn" href="/contatos">Voltar</Link></Head>
      <form className="card" style={{ maxWidth: 640 }} action={addAccount}>
        <div className="f"><label htmlFor="type">Categoria</label><select id="type" name="type">{tipos.map((t) => <option key={t} value={t}>{CATEGORIAS_CONTA[t].nome}</option>)}</select></div>
        <div className="f"><label htmlFor="cnpj">CNPJ (enriquece pela Receita Federal)</label><input id="cnpj" name="cnpj" inputMode="numeric" defaultValue={cnpjNovo.replace(/\D/g, '').slice(0, 14)} autoFocus={!!cnpjNovo} /></div>
        <div className="f"><label htmlFor="name">Nome (opcional com CNPJ)</label><input id="name" name="name" /></div>
        <div className="row"><div className="f" style={{ flex: 2 }}><label htmlFor="setor">Setor</label><select id="setor" name="setor" defaultValue=""><option value="">Pela CNAE ou categoria</option>{SETORES.map((x) => <option key={x}>{x}</option>)}</select></div><div className="f" style={{ flex: 1 }}><label htmlFor="uf">UF</label><input id="uf" name="uf" maxLength={2} /></div></div>
        {agro && <>
        <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="areaHa">Área (ha)</label><input id="areaHa" name="areaHa" type="number" /></div><div className="f" style={{ flex: 1 }}><label htmlFor="culture">Cultura</label><input id="culture" name="culture" placeholder="Soja/milho" /></div></div>
        <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="carStatus">CAR</label><select id="carStatus" name="carStatus"><option value="desconhecido">Não verificado</option><option value="ativo">Ativo</option><option value="pendente">Pendente</option><option value="cancelado">Cancelado</option></select></div><div className="f" style={{ flex: 1 }}><label htmlFor="ibge">Município (código IBGE)</label><input id="ibge" name="ibge" type="number" /></div></div>
        <div className="f"><label htmlFor="ruralPortfolioMi">Carteira rural (R$ Mi, instituições)</label><input id="ruralPortfolioMi" name="ruralPortfolioMi" type="number" step="0.1" /></div>
        </>}
        {hcp && <div className="f"><label htmlFor="tipoEstabelecimento">Tipo de estabelecimento</label><select id="tipoEstabelecimento" name="tipoEstabelecimento" defaultValue=""><option value="">Não informado</option>{TIPOS_ESTABELECIMENTO.map((x) => <option key={x}>{x}</option>)}</select></div>}
        <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="contactName">Decisor</label><input id="contactName" name="contactName" /></div><div className="f" style={{ flex: 1 }}><label htmlFor="contactRole">Cargo</label><input id="contactRole" name="contactRole" /></div></div>
        {hcp && <>
        <div className="row"><div className="f" style={{ flex: 1 }}><label htmlFor="profissao">Profissão de saúde</label><select id="profissao" name="profissao" defaultValue=""><option value="">Não é profissional de saúde</option>{PROFISSOES.map((x) => <option key={x}>{x}</option>)}</select></div>
          <div className="f" style={{ flex: 1 }}><label htmlFor="especialidade">Especialidade</label><select id="especialidade" name="especialidade" defaultValue=""><option value="">Não informada</option>{ESPECIALIDADES.map((x) => <option key={x}>{x}</option>)}</select></div></div>
        <div className="row"><div className="f" style={{ flex: 2 }}><label htmlFor="registro">Nº do registro no conselho</label><input id="registro" name="registro" inputMode="numeric" /></div><div className="f" style={{ flex: 1 }}><label htmlFor="ufRegistro">UF do registro</label><input id="ufRegistro" name="ufRegistro" maxLength={2} /></div></div>
        </>}
        <div className="f"><label htmlFor="email">E-mail corporativo</label><input id="email" name="email" type="email" /></div>
        <div className="f"><label htmlFor="phone">Celular do decisor</label><input id="phone" name="phone" type="tel" inputMode="tel" placeholder="(65) 99999-0000" /></div>
        <label className="muted row"><input type="checkbox" name="optin" style={{ minHeight: 0 }} /> Opt-in de WhatsApp registrado</label>
        <label className="muted row"><input type="checkbox" name="smsOptin" style={{ minHeight: 0 }} /> Opt-in de SMS/RCS registrado (o decisor autorizou receber mensagens neste celular)</label>
        <div className="f"><label htmlFor="source">Origem do dado (LGPD)</label><input id="source" name="source" placeholder="Ex.: feira, indicação de cooperativa, Sales Navigator (manual)" required /></div>
        <button className="pri">Cadastrar e enriquecer</button>
      </form>
    </>
  );
}
