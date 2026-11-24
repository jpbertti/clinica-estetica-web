/**
 * Comprime/redimensiona uma imagem no navegador via <canvas> (sem libs externas).
 * Reduz o lado maior para `maxDim` px e exporta WebP com `quality` (JPEG se o navegador
 * não souber gerar WebP). Fotos de celular têm vários MB; aqui caem para poucas centenas de KB.
 */
/**
 * Cache dos uploads no Storage: 1 ano. Todo arquivo enviado ganha nome novo
 * (data e hora no nome), então trocar a foto nunca reaproveita um nome em cache.
 */
export const CACHE_UPLOAD = '31536000';

export async function compressImage(file: File, maxDim = 1600, quality = 0.82): Promise<Blob> {
  const dataUrl = await readAsDataURL(file);
  const img = await loadImage(dataUrl);

  let { width, height } = img;
  const maior = Math.max(width, height);
  if (maior > maxDim) {
    const escala = maxDim / maior;
    width = Math.round(width * escala);
    height = Math.round(height * escala);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível processar a imagem.');
  ctx.drawImage(img, 0, 0, width, height);

  const webp = await toBlob(canvas, 'image/webp', quality);
  // Navegador sem codificador WebP devolve PNG: aí vai JPEG.
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await toBlob(canvas, 'image/jpeg', quality);
  if (!jpeg) throw new Error('Falha ao gerar a imagem.');
  return jpeg;
}

/** Tipos que o canvas não deve mexer (vetor ou animação). */
const MANTER = new Set(['image/svg+xml', 'image/gif']);

/**
 * Prepara uma imagem para upload: reduz para `maxDim` e converte para WebP.
 * Devolve um File com nome e tipo novos (ex.: foto.jpg -> foto.webp). Se não for
 * imagem, for SVG/GIF, falhar ou ficar maior que o original, devolve o arquivo original.
 */
export async function otimizarImagem(file: File, maxDim = 1600, quality = 0.82): Promise<File> {
  if (!file.type.startsWith('image/') || MANTER.has(file.type)) return file;
  try {
    const blob = await compressImage(file, maxDim, quality);
    if (blob.size >= file.size) return file;
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    const base = file.name.replace(/\.[^.]+$/, '') || 'imagem';
    return new File([blob], `${base}.${ext}`, { type: blob.type, lastModified: Date.now() });
  } catch {
    return file;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function readAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler o arquivo.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
    img.src = src;
  });
}
