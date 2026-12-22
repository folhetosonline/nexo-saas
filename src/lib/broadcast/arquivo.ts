/** Regras dos arquivos enviados pelo usuário. Servem na tela (antes de enviar) e no servidor (que confere pelo conteúdo). */
export const ARQUIVO = { foto: 5 * 1024 * 1024, video: 16 * 1024 * 1024, parte: 3 * 1024 * 1024, porEmpresa: 30 };
export type TipoArquivo = { mime: 'image/jpeg' | 'image/png' | 'video/mp4'; ext: 'jpg' | 'png' | 'mp4' };
const tem = (b: Uint8Array, em: number, t: string) => [...t].every((c, i) => b[em + i] === c.charCodeAt(0));

/** Tipo pelo começo do arquivo, nunca pelo nome. */
export function tipoDoArquivo(b: Uint8Array): TipoArquivo | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && tem(b, 1, 'PNG')) return { mime: 'image/png', ext: 'png' };
  if (tem(b, 4, 'ftyp') && !tem(b, 8, 'qt') && !tem(b, 8, 'hei') && !tem(b, 8, 'mif') && !tem(b, 8, 'avif')) return { mime: 'video/mp4', ext: 'mp4' };
  return null;
}
/** Vídeo em HEVC (padrão do iPhone) não abre no WhatsApp nem em boa parte dos Androids. */
export const ehHevc = (b: Buffer) => b.includes('hvc1') || b.includes('hev1');
export const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4' };
