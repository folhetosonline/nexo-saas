import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { Head } from '@/components/ui';
import { rankear } from '@/lib/broadcast/ranking';
import { PESOS } from '@/lib/engines/propensao';
import { Maquina, type Row } from './maquina';
import '../broadcast.css';

export const metadata = { title: 'Máquina de vendas · Broadcast · NEXO' };
export const maxDuration = 60;

export default async function Vendas() {
  const s = await requireSession();
  const rank = await rankear(s.org);
  const rows: Row[] = rank.map((l) => ({
    id: l.contato.id, nome: l.contato.nome, cargo: l.contato.cargo, empresa: l.contato.empresa, municipio: l.contato.municipio, uf: l.contato.uf, cultura: l.contato.cultura, areaHa: l.contato.areaHa, etapa: l.contato.etapa,
    score: l.prop.score, faixa: l.prop.faixa, criterios: l.prop.criterios, carta: l.prop.cartaSugerida, bem: l.prop.bem, parcela: l.prop.parcelaSugerida,
    podeEnviar: l.podeEnviar, motivoNao: l.motivoNao, tel: l.telefone ? l.telefone.replace(/^(\+\d{4})\d+(\d{4})$/, '$1•••••$2') : null, tipo: l.contato.tipo,
  }));
  return (
    <>
      <Head title="Máquina de vendas" sub="Quem tem mais chance de comprar consórcio, a mensagem (criativo ou texto com link) e o envio real por RCS com SMS de reserva, para uma pessoa ou para muitas. Só recebe quem deu opt-in." />
      <p className="note" style={{ marginTop: -6 }}><Link href="/broadcast">← Réguas e simulação</Link> · <Link href="/integracoes#remetentes">Remetentes</Link></p>
      <Maquina rows={rows} pesos={PESOS} vendedor={s.name?.split(' ')[0] || 'consultor NEXO'} podeEnviar={s.role === 'admin' || s.role === 'sdr'} />
    </>
  );
}
