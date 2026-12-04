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
