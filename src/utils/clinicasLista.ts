// Regras da lista de clínicas (busca e ordem por nota), separadas para teste.

/**
 * Nota para ordenar "Mais bem avaliadas": média ponderada pelo número de
 * avaliações (como nas lojas de apps). Assim, um 5,0 com uma avaliação não
 * passa à frente de um 4,9 com cem. Sem avaliação vai para o fim.
 */
const PESO_PADRAO = 5;
const NOTA_PADRAO = 4;
export function notaParaOrdenar(r: { nota: number | null; avaliacoes: number } | undefined): number {
  if (!r || r.nota == null || r.avaliacoes === 0) return -1;
  return (r.nota * r.avaliacoes + NOTA_PADRAO * PESO_PADRAO) / (r.avaliacoes + PESO_PADRAO);
}

/** Busca sem acento e sem diferença de maiúscula. */
export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Nota com uma casa decimal, no formato do idioma (4,8 em português). */
export const formatarNota = (nota: number, lang: string) =>
  nota.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
