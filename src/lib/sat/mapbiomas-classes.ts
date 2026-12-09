/** Legenda do MapBiomas Brasil, Coleção 10: id do pixel, nome, grupo e cor oficial. Compartilhada por servidor e mapa. */
export type Grupo = 'lavoura' | 'pecuaria' | 'silvicultura' | 'mosaico' | 'natural' | 'agua' | 'nao-vegetado';
export const CLASSES: Record<number, { id: number; nome: string; grupo: Grupo; cor: string; busca: string[] }> = {
  3: { id: 3, nome: 'Formação florestal', grupo: 'natural', cor: '#1f8d49', busca: ['floresta', 'mata'] },
  4: { id: 4, nome: 'Formação savânica (cerrado)', grupo: 'natural', cor: '#7dc975', busca: ['cerrado', 'savana'] },
  5: { id: 5, nome: 'Mangue', grupo: 'natural', cor: '#04381d', busca: ['mangue'] },
  6: { id: 6, nome: 'Floresta alagável', grupo: 'natural', cor: '#007785', busca: ['floresta alagavel', 'varzea'] },
  49: { id: 49, nome: 'Restinga arbórea', grupo: 'natural', cor: '#02d659', busca: ['restinga'] },
  11: { id: 11, nome: 'Campo alagado e área pantanosa', grupo: 'natural', cor: '#519799', busca: ['brejo', 'pantano', 'varzea'] },
  12: { id: 12, nome: 'Formação campestre', grupo: 'natural', cor: '#d6bc74', busca: ['campo nativo', 'campestre'] },
  29: { id: 29, nome: 'Afloramento rochoso', grupo: 'natural', cor: '#ffaa5f', busca: ['rocha'] },
  50: { id: 50, nome: 'Restinga herbácea', grupo: 'natural', cor: '#ad5100', busca: ['restinga'] },
  32: { id: 32, nome: 'Apicum', grupo: 'natural', cor: '#fc8114', busca: ['apicum'] },
  15: { id: 15, nome: 'Pastagem', grupo: 'pecuaria', cor: '#edde8e', busca: ['pastagem', 'pasto', 'pecuaria', 'gado', 'boi', 'bovino'] },
  39: { id: 39, nome: 'Soja', grupo: 'lavoura', cor: '#f5b3c8', busca: ['soja', 'graos', 'grãos'] },
  20: { id: 20, nome: 'Cana', grupo: 'lavoura', cor: '#db7093', busca: ['cana', 'cana-de-acucar', 'acucar', 'etanol'] },
  40: { id: 40, nome: 'Arroz', grupo: 'lavoura', cor: '#c71585', busca: ['arroz'] },
  62: { id: 62, nome: 'Algodão', grupo: 'lavoura', cor: '#ff69b4', busca: ['algodao', 'algodão'] },
  41: { id: 41, nome: 'Outras lavouras temporárias (milho, feijão, trigo…)', grupo: 'lavoura', cor: '#f54ca9', busca: ['milho', 'feijao', 'feijão', 'trigo', 'sorgo', 'girassol', 'mandioca', 'temporaria'] },
  46: { id: 46, nome: 'Café', grupo: 'lavoura', cor: '#d68fe2', busca: ['cafe', 'café'] },
  47: { id: 47, nome: 'Citrus', grupo: 'lavoura', cor: '#9932cc', busca: ['citrus', 'laranja', 'limao'] },
  35: { id: 35, nome: 'Dendê', grupo: 'lavoura', cor: '#9065d0', busca: ['dende', 'dendê', 'palma'] },
  48: { id: 48, nome: 'Outras lavouras perenes', grupo: 'lavoura', cor: '#e6ccff', busca: ['perene', 'cacau', 'fruticultura', 'banana'] },
  9: { id: 9, nome: 'Silvicultura', grupo: 'silvicultura', cor: '#7a5900', busca: ['eucalipto', 'pinus', 'silvicultura', 'floresta plantada'] },
  21: { id: 21, nome: 'Mosaico de usos', grupo: 'mosaico', cor: '#ffefc3', busca: ['mosaico', 'agropecuaria'] },
  23: { id: 23, nome: 'Praia, duna e areal', grupo: 'nao-vegetado', cor: '#ffa07a', busca: ['praia'] },
  24: { id: 24, nome: 'Área urbanizada', grupo: 'nao-vegetado', cor: '#d4271e', busca: ['urbano', 'cidade'] },
  30: { id: 30, nome: 'Mineração', grupo: 'nao-vegetado', cor: '#9c0027', busca: ['mineracao'] },
  75: { id: 75, nome: 'Usina fotovoltaica', grupo: 'nao-vegetado', cor: '#c12100', busca: ['solar'] },
  25: { id: 25, nome: 'Outras áreas não vegetadas', grupo: 'nao-vegetado', cor: '#db4d4f', busca: [] },
  33: { id: 33, nome: 'Rio, lago e oceano', grupo: 'agua', cor: '#2532e4', busca: ['rio', 'lago', 'agua'] },
  31: { id: 31, nome: 'Aquicultura', grupo: 'agua', cor: '#091077', busca: ['aquicultura', 'peixe', 'piscicultura', 'tilapia'] },
};

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Classes do MapBiomas que respondem a um termo de busca ("milho" → outras temporárias; "gado" → pastagem). */
export const classesPorTermo = (q: string) => {
  const t = sem(q.trim());
  if (t.length < 3) return [];
  return Object.values(CLASSES).filter((c) => sem(c.nome).split(/[^a-z0-9]+/).some((w) => w.startsWith(t)) || c.busca.some((b) => sem(b).startsWith(t) || t.startsWith(sem(b))));
};
export const CULTURAS_FILTRO = [39, 41, 20, 62, 40, 46, 47, 35, 48, 15, 9, 21] as const;
