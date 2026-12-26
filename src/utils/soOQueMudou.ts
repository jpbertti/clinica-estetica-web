/** Só os campos diferentes entre o que foi lido e o que está na tela (T-21). */
export function soOQueMudou<T extends object>(antes: T, depois: T): Partial<T> {
  const mudou: Partial<T> = {};
  for (const k of Object.keys(depois) as (keyof T)[]) {
    if (JSON.stringify(antes[k]) !== JSON.stringify(depois[k])) mudou[k] = depois[k];
  }
  return mudou;
}
