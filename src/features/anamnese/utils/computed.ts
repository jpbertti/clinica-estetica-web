// Campos calculados das fichas (ex: IMC e sua classificação).

type Respostas = Record<string, unknown>;
type ComputeFn = (r: Respostas) => string | number | null;

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v.replace(',', '.'));
  return NaN;
}

const imc: ComputeFn = (r) => {
  const peso = num(r.peso);
  const altura = num(r.altura);
  if (!peso || !altura) return null;
  return Number((peso / (altura * altura)).toFixed(1));
};

const imc_classe: ComputeFn = (r) => {
  const v = imc(r);
  if (typeof v !== 'number' || Number.isNaN(v)) return null;
  if (v < 18.5) return 'Abaixo do peso';
  if (v < 25) return 'Peso saudável';
  if (v < 30) return 'Sobrepeso';
  if (v < 35) return 'Obesidade grau I';
  if (v < 40) return 'Obesidade grau II';
  return 'Obesidade grau III';
};

export const COMPUTERS: Record<string, ComputeFn> = { imc, imc_classe };

export function compute(id: string, respostas: Respostas): string | number | null {
  return COMPUTERS[id]?.(respostas) ?? null;
}
