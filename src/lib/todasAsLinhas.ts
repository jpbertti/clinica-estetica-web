import { AppError } from '@/lib/appError';

/** Limite de linhas por resposta da API (max_rows do PostgREST). */
export const BLOCO = 1000;

type Pagina<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Lê a lista inteira em blocos de 1.000. Sem isso a API corta a lista sem
 * avisar. A consulta precisa de uma ordem fixa (termine com `.order('id')`),
 * senão um bloco pode repetir ou pular linhas do outro.
 */
export async function todasAsLinhas<T>(pagina: (de: number, ate: number) => Pagina<T>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += BLOCO) {
    const { data, error } = await pagina(de, de + BLOCO - 1);
    if (error) throw AppError.de(error);
    const bloco = data ?? [];
    linhas.push(...bloco);
    if (bloco.length < BLOCO) return linhas;
  }
}
