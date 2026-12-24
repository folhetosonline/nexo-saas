'use client';
import Link from 'next/link';
import { useState } from 'react';
import { MODELO_CSV, lerPessoas, type LinhaPessoa } from '@/lib/consumo/regras';
import { lerCsv } from '@/lib/contatos/planilha';

const LOTE = 100, n = (v: number) => v.toLocaleString('pt-BR');
type Lida = { arquivo: string; pessoas: LinhaPessoa[]; semNome: number };
export function ImportarPessoas() {
  const [lida, setLida] = useState<Lida | null>(null), [origem, setOrigem] = useState(''), [feitas, setFeitas] = useState<number | null>(null), [fim, setFim] = useState<{ novas: number; atualizadas: number } | null>(null), [erro, setErro] = useState('');
  const abrir = async (f?: File) => {
    if (!f) return;
    setErro(''); setFim(null);
    if (/\.xlsx?$/i.test(f.name)) return setErro('Este é um arquivo do Excel. No Excel, use Arquivo, Salvar como, CSV, e escolha o arquivo salvo.');
    const buf = await f.arrayBuffer(); let texto = new TextDecoder('utf-8').decode(buf);
    if (texto.includes('\uFFFD')) texto = new TextDecoder('windows-1252').decode(buf);
    const r = lerPessoas(lerCsv(texto));
    if (!r.colunas.includes('nome')) return setErro('Não achei a coluna Nome na primeira linha. Baixe o modelo para comparar.');
    if (!r.pessoas.length) return setErro('A planilha não tem nenhuma pessoa com nome.');
    setLida({ arquivo: f.name, pessoas: r.pessoas, semNome: r.semNome }); setOrigem(((n) => (n.length < 3 ? 'Planilha de clientes' : n))(f.name.replace(/\.\w+$/, '').trim()));
  };
  const importar = async () => {
    if (!lida) return;
    setErro(''); setFeitas(0); const soma = { novas: 0, atualizadas: 0 };
    for (let i = 0; i < lida.pessoas.length; i += LOTE) {
      const r = await fetch('/api/audiencias/importar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origem, pessoas: lida.pessoas.slice(i, i + LOTE) }) }).catch(() => null), j = await r?.json().catch(() => null);
      if (!r?.ok) { setErro(`${j?.error ?? 'A conexão caiu.'} ${n(i)} pessoas já entraram. Importar de novo não duplica.`); setFeitas(null); return; }
      soma.novas += j.novas; soma.atualizadas += j.atualizadas; setFeitas(Math.min(lida.pessoas.length, i + LOTE));
    }
    setFeitas(null); setFim(soma); setLida(null);
  };
  const com = (k: 'whatsapp' | 'rcs' | 'emailOk') => n(lida!.pessoas.filter((p) => p[k]).length);
  return (
    <div className="card" style={{ maxWidth: 720 }}>
      <div className="f"><label htmlFor="arq">Planilha em CSV</label><input id="arq" type="file" accept=".csv,text/csv,.txt,.xlsx,.xls" style={{ paddingTop: 8 }} onChange={(e) => { abrir(e.target.files?.[0]); }} /></div>
      <p className="note">Colunas aceitas: nome, celular, e-mail, nascimento, classe, cidade, UF, gosta e autorizações. <a download="modelo-consumidores.csv" href={`data:text/csv;charset=utf-8,%EF%BB%BF${encodeURIComponent(MODELO_CSV)}`}>Baixar modelo</a></p>
      {erro && <p className="rD" role="alert">{erro}</p>}
      {lida && <><h2>{n(lida.pessoas.length)} pessoas em {lida.arquivo}</h2>
        <p className="muted">Autorizaram WhatsApp: {com('whatsapp')}. RCS e SMS: {com('rcs')}. E-mail: {com('emailOk')}.{lida.semNome > 0 && ` ${n(lida.semNome)} linhas sem nome ficam de fora.`} Quem não tem autorização entra na base, mas não recebe mensagens.</p>
        <div className="f"><label htmlFor="ori">De onde vêm estas pessoas</label><input id="ori" value={origem} maxLength={120} onChange={(e) => setOrigem(e.target.value)} placeholder="Ex.: clube de ofertas da loja centro" /></div>
        <button className="pri" disabled={feitas != null || origem.trim().length < 3} onClick={importar}>{feitas != null ? `Importando ${n(feitas)} de ${n(lida.pessoas.length)}` : `Importar ${n(lida.pessoas.length)} pessoas`}</button></>}
      {fim && <div role="status"><h2>Importação concluída</h2><p>{n(fim.novas)} pessoas novas e {n(fim.atualizadas)} que já existiam foram completadas.</p><Link className="btn pri" href="/audiencias">Ver audiências</Link></div>}
    </div>
  );
}
