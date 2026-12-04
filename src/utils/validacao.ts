/**
 * E-mail com formato aceitável antes de ir ao Auth (item 2.16): parte local e
 * domínio sem espaços, sem pontos nas pontas ou repetidos, e um domínio com
 * pelo menos um ponto e final de 2 letras ou mais. Até 254 caracteres.
 */
const EMAIL = /^(?!\.)(?!.*\.\.)[^\s@]+(?<!\.)@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/;

export function emailValido(valor: string | null | undefined): boolean {
  const e = (valor ?? '').trim();
  return e.length > 0 && e.length <= 254 && EMAIL.test(e);
}

/** Erros do formulário de sangria (item 2.20): chave de i18n por campo. */
export function errosSangria(input: {
  valor: number | null | undefined;
  motivo: string;
}): { valor?: string; motivo?: string } {
  const erros: { valor?: string; motivo?: string } = {};
  if (!(Number(input.valor) > 0)) erros.valor = 'caixa.errValor';
  if (!input.motivo.trim()) erros.motivo = 'caixa.errMotivo';
  return erros;
}

/** Estoque de produto: inteiro e >= 0 (item 2.21). */
export function estoqueValido(n: number): boolean {
  return Number.isInteger(n) && n >= 0;
}

/** "% do sinal" digitado: inteiro de 1 a 100, ou null (item 2.22). */
export function percentualSinalDe(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 100 ? n : null;
}
