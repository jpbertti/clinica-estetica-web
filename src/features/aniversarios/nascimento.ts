// Data de nascimento (12.3): regras sem texto nenhum, para as telas leves (o
// cadastro) usarem sem puxar o resto da área de aniversários.

export const NASCIMENTO_MIN = '1900-01-01';

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** Hoje no fuso do aparelho, AAAA-MM-DD. */
export const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
};

const utc = (dia: string) => Date.parse(`${dia.slice(0, 10)}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Data de nascimento válida (vazio vale: o campo é opcional). */
export const nascimentoValido = (v: string, hoje: string) =>
  v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(utc(v)) && iso(utc(v)) === v && v >= NASCIMENTO_MIN && v <= hoje);

/**
 * Data da planilha em AAAA-MM-DD: aceita DD/MM/AAAA (dia e mês com 1 ou 2
 * dígitos) e AAAA-MM-DD. Vazio vira '', texto que não é data vira null.
 */
export function nascimentoDeTexto(v: string): string | null {
  const t = v.trim();
  if (!t) return '';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
