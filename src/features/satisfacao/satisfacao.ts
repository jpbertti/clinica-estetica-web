// Satisfação nas avaliações (12.5). A avaliação de 1 a 5 estrelas é a
// pesquisa de satisfação da clínica.
//
// Índice de satisfação = % de nota 5 − % de notas 1 a 3 (de −100 a +100). A
// nota 4 conta no total e não soma nem tira. A mesma conta está no banco
// (satisfacao_resumo), que arredonda o meio para longe do zero.

/** Notas de 1 a 3 avisam a clínica e entram em "Para retornar". */
export const NOTA_BAIXA_MAX = 3;

/** Quantas avaliações tiveram cada nota: [nota 1, nota 2, nota 3, nota 4, nota 5]. */
export type Distribuicao = [number, number, number, number, number];

export interface ResumoSatisfacao {
  total: number;
  /** Média das notas; null sem avaliação. */
  media: number | null;
  notas: Distribuicao;
  /** null sem avaliação. */
  indice: number | null;
}

/** Uma linha de satisfacao_resumo (uma por profissional). */
export interface LinhaSatisfacao extends ResumoSatisfacao {
  profissionalId: string;
  profissionalNome: string | null;
}

/** Arredonda como o round() do Postgres: o meio vai para longe do zero. */
export function arredondar(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x));
}

export function resumoDaDistribuicao(notas: Distribuicao): ResumoSatisfacao {
  const total = notas.reduce((a, b) => a + b, 0);
  if (total === 0) return { total: 0, media: null, notas, indice: null };
  const soma = notas.reduce((acc, n, i) => acc + n * (i + 1), 0);
  const baixas = notas[0] + notas[1] + notas[2];
  return {
    total,
    media: soma / total,
    notas,
    indice: arredondar(((notas[4] - baixas) * 100) / total),
  };
}

/** Resumo de uma lista de notas (as que não são de 1 a 5 ficam de fora). */
export function resumoDasNotas(notas: number[]): ResumoSatisfacao {
  const dist: Distribuicao = [0, 0, 0, 0, 0];
  for (const n of notas) {
    if (Number.isInteger(n) && n >= 1 && n <= 5) dist[n - 1] += 1;
  }
  return resumoDaDistribuicao(dist);
}

/** Junta as linhas por profissional num resumo só. */
export function somarLinhas(linhas: LinhaSatisfacao[]): ResumoSatisfacao {
  const dist: Distribuicao = [0, 0, 0, 0, 0];
  for (const l of linhas) l.notas.forEach((n, i) => (dist[i] += n));
  return resumoDaDistribuicao(dist);
}

/** "+60", "−20" (sinal de menos de verdade), "0" ou "–" sem avaliação. */
export function textoIndice(indice: number | null): string {
  if (indice == null) return '–';
  if (indice > 0) return `+${indice}`;
  if (indice < 0) return `−${Math.abs(indice)}`;
  return '0';
}

/** Média com uma casa no idioma da tela ("4,6"); "–" sem avaliação. */
export function textoMedia(media: number | null, lang: string): string {
  if (media == null) return '–';
  return media.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Porcentagem inteira de `n` em `total`. */
export function pctNota(n: number, total: number): number {
  return total > 0 ? Math.round((n * 100) / total) : 0;
}

/** O link de avaliação no Google: vazio (sem convite), válido ou não (só https://). */
export function validarLinkGoogle(valor: string): 'vazio' | 'ok' | 'invalido' {
  const v = valor.trim();
  if (!v) return 'vazio';
  return /^https:\/\/\S+$/.test(v) && v.length <= 500 ? 'ok' : 'invalido';
}
