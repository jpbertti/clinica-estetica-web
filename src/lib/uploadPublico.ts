import { supabase } from '@/lib/supabase';
import { CACHE_UPLOAD, otimizarImagem } from '@/features/fotos/utils/compressImage';
import { unwrap } from '@/lib/appError';

/**
 * Upload de imagens nos buckets públicos (item 2.7). O banco só aceita:
 *   - arquivo dentro da pasta da clínica (`{clinica_id}/...`), para a equipe dela,
 *     ou da pasta da própria pessoa (`{user_id}/...`);
 *   - JPG, PNG, WebP ou GIF de até 5 MB (configurado em cada bucket).
 * Sem "bucket reserva": se o envio falha, o erro sobe.
 */
export type BucketPublico = 'perfis' | 'servicos' | 'produtos' | 'promocoes' | 'avaliacoes' | 'clinicas';

export const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const TAMANHO_MAX_IMAGEM = 5 * 1024 * 1024;

const EXTENSOES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export class ImagemInvalidaError extends Error {
  constructor() {
    super('Use uma imagem JPG, PNG, WebP ou GIF de até 5 MB.');
    this.name = 'ImagemInvalidaError';
  }
}

/** A imagem pode ir para um bucket público? */
export const imagemAceita = (f: Pick<File, 'type' | 'size'>): boolean =>
  (TIPOS_IMAGEM as readonly string[]).includes(f.type) && f.size > 0 && f.size <= TAMANHO_MAX_IMAGEM;

/** `{pasta}/{prefixo}_{marca}.{ext}`; a pasta é o id da clínica ou da pessoa. */
export function caminhoPublico(pasta: string, prefixo: string, tipo: string, marca = Date.now()): string {
  if (!/^[0-9a-f-]{36}$/i.test(pasta)) throw new Error('Pasta de upload inválida.');
  const nome = prefixo.replace(/[^a-z0-9_-]/gi, '_') || 'img';
  const sufixo = Math.random().toString(36).slice(2, 8);
  return `${pasta}/${nome}_${marca}_${sufixo}.${EXTENSOES[tipo] ?? 'jpg'}`;
}

/** Id da pessoa logada (pasta das fotos e avatar próprios). */
export async function pastaDoUsuario(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Usuário não autenticado.');
  return id;
}

/**
 * Otimiza, confere e envia a imagem. Devolve a URL pública.
 * `pasta`: id da clínica (imagens da clínica) ou da pessoa logada.
 */
export async function enviarImagemPublica(
  bucket: BucketPublico,
  pasta: string,
  original: File,
  opts: { prefixo: string; maxDim?: number },
): Promise<string> {
  const arquivo = await otimizarImagem(original, opts.maxDim ?? 1200);
  if (!imagemAceita(arquivo)) throw new ImagemInvalidaError();
  const caminho = caminhoPublico(pasta, opts.prefixo, arquivo.type);
  await unwrap(supabase.storage.from(bucket).upload(caminho, arquivo, {
    cacheControl: CACHE_UPLOAD,
    contentType: arquivo.type,
    upsert: false,
  }));
  return supabase.storage.from(bucket).getPublicUrl(caminho).data.publicUrl;
}
