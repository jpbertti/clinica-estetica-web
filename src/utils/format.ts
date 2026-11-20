export const currency = (value: number | null | undefined) => {
  if (value === null || value === undefined || Number.isNaN(value)) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
};

export const dateBR = (input: string | Date | null | undefined) => {
  if (!input) return '';
  const d = typeof input === 'string' ? new Date(input) : input;
  return d.toLocaleDateString('pt-BR');
};

export const dateTimeBR = (input: string | Date | null | undefined) => {
  if (!input) return '';
  const d = typeof input === 'string' ? new Date(input) : input;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};

export const timeBR = (input: string | Date | null | undefined) => {
  if (!input) return '';
  const d = typeof input === 'string' ? new Date(input) : input;
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

export const phoneMask = (raw: string) => {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').trim();
  }
  return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').trim();
};

export const cepMask = (raw: string) => {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  return digits.replace(/(\d{5})(\d{0,3})/, '$1-$2').replace(/-$/, '');
};

export const cpfMask = (raw: string) => {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, '$1.$2.$3-$4').replace(/-$/, '');
};

/** Valida um CPF (11 dígitos + dígitos verificadores). */
export const isValidCpf = (raw: string): boolean => {
  const cpf = raw.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
};

/** Formata um número em centavos como string `R$ 1.234,56` para exibir num input. */
export const currencyMaskFromCents = (cents: number) => {
  const v = (Math.max(0, Math.round(cents)) / 100).toFixed(2);
  const [int, dec] = v.split('.');
  const intFmt = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${intFmt},${dec}`;
};

/** Converte texto digitado num input monetário em centavos (apenas dígitos). */
export const currencyInputToCents = (raw: string) => {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
};

/** Primeira letra maiúscula, resto como veio ("enviado" → "Enviado"). */
export const capitalize = (v: string | null | undefined) =>
  v ? v.charAt(0).toUpperCase() + v.slice(1) : '';
