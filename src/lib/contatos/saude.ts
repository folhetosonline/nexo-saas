/**
 * Nomenclatura do NEXO HCP (Health Care Professionals). Base: as 14 categorias de nível superior da Resolução CNS 287/1998, as especialidades
 * médicas do CFM, as odontológicas do CFO e os tipos de unidade do CNES agrupados. É a lista que a importação, os filtros e a tela do módulo usam.
 */
export const SETOR_SAUDE = 'Saúde e farmacêutica';
/** Conta que recebe quem não informa onde atende, para o profissional aparecer no módulo HCP mesmo assim. */
export const SEM_VINCULO = 'Profissionais de saúde sem vínculo informado';

/** Tira acento e caixa; o resto da comparação usa sempre o texto assim. */
export const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Profissão, conselho e regra de reconhecimento (sobre o texto plano). A ordem importa: a primeira que casar vale. */
const REGRAS_PROFISSAO = [
  ['Médico-veterinário', 'CRMV', /^(medic[oa][ -]veterinari[oa]|veterinari[oa]|veterinarian)/],
  ['Cirurgião-dentista', 'CRO', /^(cirurgi[ao]o?[ -]?dentista|dentista|odontolog(o|a|ista)|dentist|ortodontista|implantodontista|endodontista|periodontista|odontopediatra)/],
  ['Técnico de enfermagem', 'COREN', /^(tecnic[oa]|auxiliar)( de| em)? enfermagem/],
  ['Enfermeiro', 'COREN', /^(enfermeir[oa]|registered nurse|nurse)/],
  ['Farmacêutico', 'CRF', /^(farmaceutic[oa]|pharmacist)/],
  ['Fisioterapeuta', 'CREFITO', /^(fisioterapeuta|physiotherapist|physical therapist)/],
  ['Terapeuta ocupacional', 'CREFITO', /^(terapeuta ocupacional|occupational therapist)/],
  ['Psicólogo', 'CRP', /^(psicolog[oa]|neuropsicolog[oa]|(clinical )?psychologist)/],
  ['Nutricionista', 'CRN', /^(nutricionista|nutritionist|dietitian)/],
  ['Fonoaudiólogo', 'CRFa', /^fonoaudiolog[oa]/],
  ['Biomédico', 'CRBM', /^biomedic[oa]/],
  ['Biólogo', 'CRBio', /^(biolog[oa]|biologist)/],
  ['Profissional de educação física', 'CREF', /^(profissional|professora?) de educacao fisica/],
  ['Assistente social', 'CRESS', /^(assistente social|social worker)/],
  ['Médico', 'CRM', /^((medic[oa]|physician)( |$)|cirurgi(ao|a)( |$)|(cardiolog|dermatolog|ginecolog|neurolog|oftalmolog|oncolog|urolog|radiolog|hematolog|endocrinolog|gastroenterolog|pneumolog|reumatolog|nefrolog|infectolog|mastolog|anestesiolog|nutrolog|patolog)(o|a|ista)( |$)|(pediatra|psiquiatra|ortopedista|anestesista|otorrinolaringologista|geriatra|obstetra)( |$))/],
] as const satisfies readonly (readonly [string, string, RegExp])[];
export type Profissao = (typeof REGRAS_PROFISSAO)[number][0];
export const PROFISSOES: Profissao[] = ['Médico', 'Cirurgião-dentista', ...REGRAS_PROFISSAO.map(([p]) => p).filter((p) => p !== 'Médico' && p !== 'Cirurgião-dentista')];
export const CONSELHO_DA_PROFISSAO = Object.fromEntries(REGRAS_PROFISSAO.map(([p, c]) => [p, c])) as Record<Profissao, string>;
export const CONSELHOS = [...new Set(REGRAS_PROFISSAO.map(([, c]) => c))] as string[];

/**
 * Profissão a partir de uma coluna de profissão ou do cargo. Só reconhece quando a profissão abre o texto ou um trecho dele
 * ("Consultora de RH - Psicóloga"): "Diretor médico" e "Prescrição médica" ficam sem profissão, porque o cargo não prova o registro.
 */
export function profissaoDe(texto: string | null | undefined): Profissao | null {
  for (const t of plano(texto ?? '').replace(/\((a|o)\)/g, '').split(/\s*[|,;/·•]\s*|\s+[-–]\s+/)) {
    const s = t.replace(/^(dr|dra)\.? /, '');
    for (const [p, , re] of REGRAS_PROFISSAO) if (re.test(s)) return p;
  }
  return null;
}
/** "CRM", "CRM-SP" ou "Conselho Regional de Medicina" para a sigla usada na base. */
export function conselhoDe(texto: string | null | undefined): string | null {
  const s = plano(texto ?? '');
  if (!s) return null;
  const sigla = s.match(/^[a-z]+/)?.[0];
  const direto = CONSELHOS.find((c) => c.toLowerCase() === sigla);
  if (direto) return direto;
  return s.includes('veterinaria') ? 'CRMV' : s.includes('biomedicina') ? 'CRBM' : s.includes('medicina') ? 'CRM' : s.includes('odontologia') ? 'CRO' : s.includes('enfermagem') ? 'COREN' : s.includes('farmacia') ? 'CRF' : s.includes('psicologia') ? 'CRP' : s.includes('fisioterapia') ? 'CREFITO' : null;
}
export const profissaoDoConselho = (c: string | null | undefined): Profissao | null => (c === 'CREFITO' || c === 'COREN' ? null : REGRAS_PROFISSAO.find(([, x]) => x === c)?.[0] ?? null);

/** Especialidades médicas (CFM) e odontológicas (CFO), com o começo de palavra que identifica cada uma no texto plano. */
const ULTIMA_ODONTO = 'Saúde coletiva';
const REGRAS_ESPECIALIDADE: readonly (readonly [string, RegExp])[] = [
  // odontologia primeiro: "radiologia odontológica" não é radiologia médica
  ['Cirurgia e traumatologia bucomaxilofacial', /cirurgi\w*( e traumatolog\w*)? buco/], ['Cirurgia estética orofacial', /cirurgi\w* estetica oro/], ['Dentística', /\bdentistica/], ['Disfunção temporomandibular e dor orofacial', /temporo-?mandibular/],
  ['Endodontia', /\bendodont/], ['Estomatologia', /\bestomatolog/], ['Harmonização orofacial', /harmonizacao oro-?facial/], ['Implantodontia', /\bimplantodont/], ['Odontogeriatria', /\bodontogeriatr/],
  ['Odontologia do esporte', /odontolog\w* do esporte/], ['Odontologia do trabalho', /odontolog\w* do trabalho/], ['Odontologia legal', /odontolog\w*[ -]legal|odontolegista/], ['Odontologia para pacientes com necessidades especiais', /necessidades especiais/],
  ['Odontopediatria', /\bodontopediatr/], ['Ortodontia', /\bortodont/], ['Ortopedia funcional dos maxilares', /ortoped\w* funcional/], ['Patologia oral e maxilofacial', /patolog\w* (oral|buco)/], ['Periodontia', /\bperiodont/],
  ['Prótese bucomaxilofacial', /protes\w* buco|protesista buco/], ['Prótese dentária', /protes\w* dentari|\bprotesista/], ['Radiologia odontológica e imaginologia', /radiolog\w* odontolog/], ['Saúde coletiva', /saude coletiva/],
  // medicina: as compostas antes das simples
  ['Medicina de emergência', /medic\w* de emergencia|emergencista/], ['Medicina de família e comunidade', /familia e comunidade|medic\w* de familia|saude da familia|estrategia de saude/], ['Medicina de tráfego', /trafego/], ['Medicina do trabalho', /medic\w* do trabalho/], ['Medicina esportiva', /medic\w* (esportiv|do esporte)/],
  ['Medicina física e reabilitação', /medic\w* fisic|fisiatra/], ['Medicina intensiva', /medic\w* intensiv|intensivista/], ['Medicina legal e perícia médica', /medic\w* legal|legista|pericia medica/], ['Medicina nuclear', /medic\w* nuclear|nuclearista/], ['Medicina preventiva e social', /preventiv\w*( e social)?|sanitarista/],
  ['Cirurgia cardiovascular', /cirurgi\w* (cardiovascular|cardiac\w*)/], ['Cirurgia da mão', /cirurgi\w* da mao/], ['Cirurgia de cabeça e pescoço', /cabeca e pescoco/], ['Cirurgia do aparelho digestivo', /cirurgi\w* (do )?aparelho digestivo/], ['Cirurgia oncológica', /cirurgi\w* oncologic/],
  ['Cirurgia pediátrica', /cirurgi\w* pediatric/], ['Cirurgia plástica', /cirurgi\w* plastic/], ['Cirurgia torácica', /cirurgi\w* toracic/], ['Cirurgia vascular', /cirurgi\w* vascular/], ['Cirurgia geral', /cirurgi\w* geral/], ['Neurocirurgia', /\bneurocirurgi/],
  ['Alergia e imunologia', /\balerg|\bimunolog/], ['Anestesiologia', /\banestesi/], ['Angiologia', /\bangiolog/], ['Cardiologia', /\bcardiolog/], ['Clínica médica', /clinica medica|medic\w* clinic\w*|clinic\w* geral/], ['Coloproctologia', /proctolog/], ['Dermatologia', /\bdermatolog/],
  ['Endocrinologia e metabologia', /\bendocrinolog/], ['Endoscopia', /\bendoscop/], ['Gastroenterologia', /\bgastroenterolog/], ['Genética médica', /\bgenetic/], ['Geriatria', /\bgeriatr/], ['Ginecologia e obstetrícia', /\bginecolog|\bobstetr/], ['Hematologia e hemoterapia', /\bhematolog|\bhemoterap/],
  ['Infectologia', /\binfectolog/], ['Mastologia', /\bmastolog/], ['Nefrologia', /\bnefrolog/], ['Neurologia', /\bneurolog/], ['Nutrologia', /\bnutrolog/], ['Oftalmologia', /\boftalmolog/], ['Oncologia clínica', /\b(onco|cancero)log/], ['Ortopedia e traumatologia', /\bortoped/], ['Otorrinolaringologia', /\botorrino/],
  ['Patologia clínica e medicina laboratorial', /patolog\w* clinic|laboratorial/], ['Patologia', /\bpatolog|anatomopatolog/], ['Pediatria', /\bpediatr/], ['Pneumologia', /\bpneumolog/], ['Psiquiatria', /\bpsiquiatr/], ['Radioterapia', /\bradioterap/], ['Radiologia e diagnóstico por imagem', /\bradiolog|diagnostico por imagem/],
  ['Reumatologia', /\breumatolog/], ['Urologia', /\burolog/], ['Acupuntura', /\bacupuntur/], ['Homeopatia', /\bhomeopat/],
];
const REGRAS_ODONTO = REGRAS_ESPECIALIDADE.slice(0, REGRAS_ESPECIALIDADE.findIndex(([e]) => e === ULTIMA_ODONTO) + 1);
export const ESPECIALIDADES = REGRAS_ESPECIALIDADE.map(([e]) => e).sort((a, b) => a.localeCompare(b, 'pt-BR'));

/** Uma ou várias especialidades. Texto que não está na lista oficial fica como veio (não some nem é adivinhado); "Médico" sozinho não é especialidade. */
export function especialidadesDe(texto: string | null | undefined): string[] {
  const out = new Set<string>();
  for (const parte of (texto ?? '').split(/\s*[;|/\n]\s*|,\s+/)) {
    const bruto = parte.replace(/^[\d.\-–\s]+/, '').replace(/\s+/g, ' ').trim(), s = plano(bruto);
    if (!s) continue;
    // "Cirurgião-dentista clínico geral" ou "da estratégia de saúde da família" não é especialidade médica.
    const profissao = profissaoDe(s), achada = (profissao === 'Cirurgião-dentista' ? REGRAS_ODONTO : REGRAS_ESPECIALIDADE).find(([, re]) => re.test(s))?.[0];
    if (achada) out.add(achada);
    else if (!/^(generalista|nao informad[oa]|nao se aplica|n\/a)$/.test(s) && !profissao) out.add(bruto.slice(0, 120));
  }
  return [...out].slice(0, 12);
}

/** Tipos de estabelecimento: os do CNES reunidos em grupos que servem para prospectar. */
const REGRAS_TIPO: readonly (readonly [string, RegExp])[] = [
  ['Pronto atendimento', /pre-?hospitalar/], ['Hospital', /hospital|maternidade/], ['Pronto atendimento', /pronto[ -](atendimento|socorro)|\bupa\b|\bsamu\b|urgencia|emergencia/], ['Atenção psicossocial', /psicossocial|\bcaps\b/],
  ['Unidade básica de saúde', /unidade basica|centro de saude|posto de saude|saude da familia|\bubs\b/], ['Diagnóstico e laboratório', /diagnos|laborator|imagem|sadt/], ['Farmácia', /farmacia|drogaria/],
  ['Policlínica', /policlinica/], ['Clínica', /clinica|centro de especialidade|ambulatorio/], ['Consultório', /consultorio/], ['Atenção domiciliar', /domiciliar|home care/],
  ['Operadora e cooperativa', /operadora|cooperativa|plano de saude/], ['Gestão e vigilância em saúde', /secretaria|\bgestao|vigilancia|regulacao/],
];
export const OUTRO_TIPO = 'Outro estabelecimento';
export const TIPOS_ESTABELECIMENTO = [...new Set([...REGRAS_TIPO.map(([t]) => t), OUTRO_TIPO])];
export function tipoEstabelecimentoDe(texto: string | null | undefined): string | null {
  const s = plano(texto ?? '');
  return s ? REGRAS_TIPO.find(([, re]) => re.test(s))?.[0] ?? OUTRO_TIPO : null;
}

/** Registro como "123456-SP". A UF pode vir junto do número, do conselho ou em coluna própria. */
export function registroDe(numero: string | null | undefined, uf?: string | null): string | null {
  const d = (numero ?? '').replace(/(?<=\d)\.(?=\d)/g, '').match(/\d{2,}/)?.[0];
  if (!d) return null;
  const u = uf?.trim().toUpperCase() || numero!.toUpperCase().match(/(?:^|[^A-Z])([A-Z]{2})(?![A-Z])/)?.[1];
  return u && /^[A-Z]{2}$/.test(u) ? `${d}-${u}` : d;
}
