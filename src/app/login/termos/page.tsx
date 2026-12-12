import type { Metadata } from 'next';
import { NexoWordmark } from '@/components/NexoWordmark';
import '../../globals.css';
import { TERMOS_CONTATO, TERMOS_VERSAO, TERMOS_VERSAO_LABEL } from '@/lib/termos';

export const metadata: Metadata = { title: 'Termos de Uso e Política de Privacidade · NEXO' };

export default function Termos() {
  return (
    <main className="termos">
      <a href="/login" className="brand nexo-brand" style={{ padding: 0, display: 'inline-block', marginBottom: 24 }}><NexoWordmark width={130} /></a>
      <h1>Termos de Uso e Política de Privacidade</h1>
      <p className="muted">Versão {TERMOS_VERSAO} · vigente desde {TERMOS_VERSAO_LABEL}. Ao marcar a caixa de aceite na tela de entrada, você declara que leu e concorda com este documento.</p>

      <nav className="card" aria-label="Sumário">
        <b>Sumário</b>
        <ol>
          <li><a href="#uso">Termos de Uso</a></li>
          <li><a href="#privacidade">Política de Privacidade (LGPD)</a></li>
          <li><a href="#cookies">Cookies</a></li>
          <li><a href="#direitos">Seus direitos e como exercê-los</a></li>
          <li><a href="#alteracoes">Alterações e contato</a></li>
        </ol>
      </nav>

      <section id="uso">
        <h2>1. Termos de Uso</h2>
        <h3>1.1 O que é o NEXO</h3>
        <p>O NEXO é uma plataforma de inteligência comercial para o agronegócio. Reúne sinais de mercado, dados públicos, o score Agro-Sense, simulações de consórcio e ferramentas de relacionamento (contatos, oportunidades, cadências e mensagens). O acesso é dado às empresas clientes e aos usuários que elas cadastram.</p>
        <h3>1.2 Conta e acesso</h3>
        <ul>
          <li>Cada usuário tem login pessoal e intransferível. Guarde a sua senha e avise o administrador da sua empresa se suspeitar de uso indevido.</li>
          <li>A sessão expira em 12 horas. O administrador da empresa decide quem entra e com qual perfil.</li>
          <li>Podemos suspender acessos usados em desacordo com estes termos ou com a lei.</li>
        </ul>
        <h3>1.3 Uso permitido</h3>
        <ul>
          <li>Use o NEXO só para a atividade comercial legítima da sua empresa.</li>
          <li>Não cadastre dados pessoais sem base legal, não envie mensagens a quem pediu para não receber e não use o WhatsApp ou o SMS sem o consentimento (opt-in) do destinatário.</li>
          <li>Não tente copiar o sistema, burlar a segurança, sobrecarregar os servidores nem raspar dados de redes sociais em violação aos termos delas.</li>
          <li>Você é responsável pelo conteúdo que cadastra e pelas mensagens que envia pelo sistema.</li>
        </ul>
        <h3>1.4 Natureza das informações</h3>
        <p>Scores, simulações, mapas e indicadores são estimativas feitas a partir de fontes públicas e de dados informados pela sua empresa. Servem de apoio à decisão e não substituem análise de crédito, laudo técnico ou aconselhamento jurídico ou financeiro. As fontes públicas (IBGE, Banco Central, CAR/SICAR, Receita Federal, entre outras) podem ficar fora do ar ou mudar sem aviso.</p>
        <h3>1.5 Disponibilidade e responsabilidade</h3>
        <p>Trabalhamos para manter o NEXO disponível e seguro, mas podem ocorrer interrupções para manutenção ou por falhas de terceiros. Na medida permitida pela lei, não respondemos por decisões tomadas só com base nas estimativas da plataforma, nem por lucros cessantes.</p>
        <h3>1.6 Propriedade intelectual</h3>
        <p>O software, a marca NEXO e os modelos de score pertencem aos seus titulares. Os dados que a sua empresa cadastra continuam sendo da sua empresa.</p>
      </section>

      <section id="privacidade">
        <h2>2. Política de Privacidade</h2>
        <p>Esta política segue a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018, LGPD).</p>
        <h3>2.1 Quem trata os dados</h3>
        <ul>
          <li><b>Dados dos usuários da plataforma</b> (nome, e-mail, senha, registros de acesso): o NEXO atua como <b>controlador</b>.</li>
          <li><b>Dados de contatos e clientes cadastrados pela sua empresa</b> (produtores, compradores, leads): a sua empresa é a <b>controladora</b> e o NEXO atua como <b>operador</b>, tratando esses dados só conforme as instruções dela.</li>
        </ul>
        <h3>2.2 Quais dados coletamos</h3>
        <ul>
          <li><b>Cadastro:</b> nome, e-mail, empresa, perfil de acesso e senha (guardada só como código cifrado, nunca em texto).</li>
          <li><b>Uso e segurança:</b> data e hora de acesso, endereço IP, navegador e registro do aceite destes termos.</li>
          <li><b>Dados comerciais inseridos pela sua empresa:</b> nome, telefone, e-mail, CNPJ ou CPF, município, propriedade rural, histórico de negociação, preferências de contato (opt-in e opt-out) e a origem de cada dado.</li>
          <li><b>Dados públicos:</b> informações de fontes oficiais e abertas (por exemplo IBGE, Banco Central, CAR/SICAR, Receita Federal, DataJud) e publicações públicas de redes e portais.</li>
        </ul>
        <h3>2.3 Para que usamos e com qual base legal</h3>
        <table>
          <thead><tr><th>Finalidade</th><th>Base legal (LGPD, art. 7º)</th></tr></thead>
          <tbody>
            <tr><td>Criar e manter a sua conta e dar acesso à plataforma</td><td>Execução de contrato (inciso V)</td></tr>
            <tr><td>Segurança, prevenção a fraudes e registros de acesso</td><td>Cumprimento de obrigação legal (II, Marco Civil da Internet) e legítimo interesse (IX)</td></tr>
            <tr><td>Enriquecer cadastros com dados públicos e calcular scores</td><td>Legítimo interesse do controlador (IX), respeitando a finalidade pública do dado (art. 7º, §3º)</td></tr>
            <tr><td>Envio de mensagens por WhatsApp, SMS ou RCS</td><td>Consentimento do destinatário (I), registrado como opt-in</td></tr>
            <tr><td>Consulta ao histórico de crédito (SCR) de um produtor</td><td>Consentimento específico do produtor (I)</td></tr>
            <tr><td>Cookies não essenciais, quando existirem</td><td>Consentimento (I), dado pela barra de cookies</td></tr>
          </tbody>
        </table>
        <h3>2.4 Com quem compartilhamos</h3>
        <p>Não vendemos dados pessoais. Compartilhamos só o necessário com fornecedores que operam a plataforma: hospedagem (Vercel), banco de dados (Neon), envio de mensagens (Twilio) e serviços de consulta de dados públicos. Alguns desses fornecedores guardam dados fora do Brasil; nesses casos a transferência segue o art. 33 da LGPD, com cláusulas contratuais de proteção. Também podemos compartilhar dados por ordem judicial ou exigência legal.</p>
        <h3>2.5 Por quanto tempo guardamos</h3>
        <ul>
          <li>Dados da conta: enquanto o contrato com a sua empresa estiver ativo e, depois, pelo prazo necessário para cumprir obrigações legais.</li>
          <li>Registros de acesso: no mínimo 6 meses, como exige o Marco Civil da Internet (Lei nº 12.965/2014, art. 15).</li>
          <li>Registro de aceite destes termos: enquanto a conta existir, como prova do consentimento.</li>
          <li>Dados cadastrados pela sua empresa: até ela apagá-los ou encerrar o contrato.</li>
        </ul>
        <h3>2.6 Como protegemos</h3>
        <p>Conexão cifrada (HTTPS), senhas com hash bcrypt, tokens e chaves de integração cifrados com AES-256-GCM, sessão em cookie protegido (httpOnly), separação dos dados de cada empresa e acesso por perfil. Em caso de incidente de segurança que possa gerar risco relevante, avisaremos os titulares e a ANPD, como prevê o art. 48 da LGPD.</p>
      </section>

      <section id="cookies">
        <h2>3. Cookies</h2>
        <ul>
          <li><b>Essenciais (sempre ativos):</b> o cookie de sessão que mantém você conectado (<code>nexo_session</code>), um cookie de aviso de curta duração (<code>nexo_flash</code>) e o cookie que guarda a sua escolha sobre cookies (<code>nexo_cookies</code>). Sem eles a plataforma não funciona.</li>
          <li><b>Não essenciais (só com o seu aceite):</b> medição de uso e melhorias. Hoje o NEXO não usa cookies de publicidade. Se você clicar em &quot;Rejeitar&quot; na barra de cookies, nenhum cookie não essencial é gravado.</li>
        </ul>
        <p>Você pode mudar de ideia a qualquer momento <a href="?cookies=rever">reabrindo a barra de cookies</a> ou apagando os cookies no seu navegador.</p>
      </section>

      <section id="direitos">
        <h2>4. Seus direitos (LGPD, art. 18)</h2>
        <p>Você pode pedir, a qualquer momento e sem custo: confirmação de que tratamos seus dados; acesso aos dados; correção de dados incompletos ou errados; anonimização, bloqueio ou eliminação de dados desnecessários; portabilidade; informação sobre com quem compartilhamos; revogação do consentimento; e revisão de decisões tomadas só por tratamento automatizado (art. 20).</p>
        <p>Se os seus dados foram cadastrados por uma empresa cliente do NEXO, o pedido pode ser feito a ela ou a nós, e encaminharemos ao responsável. Respondemos em até 15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD) em <a href="https://www.gov.br/anpd" target="_blank" rel="noreferrer">gov.br/anpd</a>.</p>
      </section>

      <section id="alteracoes">
        <h2>5. Alterações e contato</h2>
        <p>Quando este documento mudar, a versão e a data acima serão atualizadas e pediremos um novo aceite no próximo acesso.</p>
        <p>Encarregado de dados (DPO) e dúvidas sobre privacidade: {TERMOS_CONTATO.includes('@') ? <a href={`mailto:${TERMOS_CONTATO}`}>{TERMOS_CONTATO}</a> : TERMOS_CONTATO}. Para exercer seus direitos, escreva para esse e-mail.</p>
        <p>Foro: comarca do domicílio do usuário, quando consumidor; nos demais casos, o foro indicado no contrato com a sua empresa. Lei aplicável: legislação brasileira.</p>
      </section>

      <p style={{ marginTop: 32 }}><a href="/login" className="btn pri">← Voltar para a entrada</a></p>
    </main>
  );
}
