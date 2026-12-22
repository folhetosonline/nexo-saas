import { describe, expect, it } from 'vitest';
import { setorPorCnae, tipoDoSetor } from '@/lib/contatos/classificar';
import { acharCabecalho, lerCsv, mapear, normalizar } from '@/lib/contatos/planilha';
import { ESPECIALIDADES, conselhoDe, especialidadesDe, profissaoDe, registroDe, tipoEstabelecimentoDe } from '@/lib/contatos/saude';
import { MODULOS, moduloDaRota, moduloDoTipo, produtoDoTipo } from '@/lib/modulos';

const ler = (t: string) => { const l = lerCsv(t), h = acharCabecalho(l), m = mapear(l[h]); return l.slice(h + 1).map((x) => normalizar(x, m)); };

describe('NEXO HCP', () => {
  it('setor e CNAE de saúde caem no módulo HCP', () => {
    expect(tipoDoSetor(setorPorCnae('8610101'))).toBe('saude');
    expect(moduloDoTipo('saude')).toBe('hcp');
    expect(MODULOS.hcp.tipos).toEqual(['saude']);
    expect(produtoDoTipo('saude')).toBe('hcp');
    expect(moduloDaRota('/profissionais')).toBe('hcp');
  });
  it.each([['Médico Hematologista', 'Médico'], ['MEDICO CARDIOLOGISTA', 'Médico'], ['Dra. Médica', 'Médico'], ['Consultora de RH - Psicóloga', 'Psicólogo'], ['Cirurgião-Dentista', 'Cirurgião-dentista'], ['Cirurgião Dentista - Clínico Geral', 'Cirurgião-dentista'],
    ['Cirurgiã plástica', 'Médico'], ['Registered Nurse', 'Enfermeiro'], ['Técnica de Enfermagem', 'Técnico de enfermagem'], ['Médica veterinária', 'Médico-veterinário'], ['Farmacêutico(a)', 'Farmacêutico'],
    ['Diretor(a) médico(a)', null], ['Gerente de Compras de Medicamentos', null], ['Executivo (Prescricao medica e Varejo)', null], ['Clinical Director', null], ['', null]])('profissão: %s → %s', (t, p) => expect(profissaoDe(t)).toBe(p));
  it('especialidades: várias, com CBO, sem repetir, e sem apagar o que não conhece', () => {
    expect(especialidadesDe('Médico cardiologista; CARDIOLOGIA; Clínica Médica')).toEqual(['Cardiologia', 'Clínica médica']);
    expect(especialidadesDe('Cirurgião dentista - ortodontista / Radiologia Odontológica')).toEqual(['Ortodontia', 'Radiologia odontológica e imaginologia']);
    expect(especialidadesDe('Neurocirurgia | Medicina do Sono')).toEqual(['Neurocirurgia', 'Medicina do Sono']);
    expect(especialidadesDe('Médico')).toEqual([]);
  });
  it.each([['MEDICO CLINICO', 'Clínica médica'], ['MEDICO PEDIATRA', 'Pediatria'], ['MEDICO DA ESTRATEGIA DE SAUDE DA FAMILIA', 'Medicina de família e comunidade'], ['MEDICO GINECOLOGISTA E OBSTETRA', 'Ginecologia e obstetrícia'], ['MEDICO RESIDENTE', undefined],
    ['MEDICO EM RADIOLOGIA E DIAGNOSTICO POR IMAGEM', 'Radiologia e diagnóstico por imagem'], ['CIRURGIAO DENTISTA  CLINICO GERAL', undefined], ['CIRURGIAODENTISTA DA ESTRATEGIA DE SAUDE DA FAMILIA', undefined], ['CIRURGIAO DENTISTA  ENDODONTISTA', 'Endodontia'], ['Cirurgiã plástica', 'Cirurgia plástica']])('CBO: %s → %s', (t, e) => {
    expect(especialidadesDe(t)).toEqual(e ? [e] : []);
    expect(profissaoDe(t)).toBe(/dentista/i.test(t) ? 'Cirurgião-dentista' : 'Médico');
  });
  it('todo nome da lista oficial é reconhecido como ele mesmo', () => { for (const e of ESPECIALIDADES) expect(especialidadesDe(e), e).toEqual([e]); });
  it('conselho, registro e tipo de estabelecimento', () => {
    expect([conselhoDe('CRM-SP'), conselhoDe('Conselho Regional de Odontologia'), conselhoDe('CRMV'), conselhoDe('xyz')]).toEqual(['CRM', 'CRO', 'CRMV', null]);
    expect([registroDe('123.456', 'sp'), registroDe('12345/RJ'), registroDe('12345'), registroDe('')]).toEqual(['123456-SP', '12345-RJ', '12345', null]);
    expect(tipoEstabelecimentoDe('Unidade Movel De Nivel Pre-Hospitalar Na Area De Urgencia')).toBe('Pronto atendimento');
    expect(['HOSPITAL GERAL', 'CLINICA/CENTRO DE ESPECIALIDADE', 'CONSULTORIO ISOLADO', 'UNIDADE DE APOIO DIAGNOSE E TERAPIA (SADT ISOLADO)', 'Tenda', ''].map(tipoEstabelecimentoDe)).toEqual(['Hospital', 'Clínica', 'Consultório', 'Diagnóstico e laboratório', 'Outro estabelecimento', null]);
  });
  it('lê a planilha de profissionais de saúde', () => {
    expect(ler('ID / Origem;Nome completo;UF;Cidade(s);Especialidade(s) / CBO;Conselho;Nº Registro;UF Registro;Telefone(s);E-mail(s);Estabelecimento(s);CNES;Fontes\n1;Ana Teste;SP;Campinas;Cardiologia;CRM;12345;SP;;a@x.com; Clínica X;123;CNES\n2;Beto Teste;RJ;Niterói;Cirurgião dentista;CRO;;;;;;;CNES')).toMatchObject([
      { id: '1', nome: 'Ana Teste', uf: 'SP', cidade: 'Campinas', profissao: 'Médico', especialidades: ['Cardiologia'], conselho: 'CRM', registro: '12345-SP', email: 'a@x.com', empresa: 'Clínica X', cnes: '0000123' },
      { profissao: 'Cirurgião-dentista', conselho: 'CRO', registro: undefined, empresa: undefined }]);
  });
  it('planilha com coluna CRM dispensa profissão e conselho; quem não é da saúde fica sem profissão', () => {
    expect(ler('Nome;CRM\nAna;CRM/SP 123456')).toMatchObject([{ profissao: 'Médico', conselho: 'CRM', registro: '123456-SP' }]);
    expect(ler('Nome;Cargo\nAna;Diretora Comercial')[0]).not.toHaveProperty('profissao');
  });
});
