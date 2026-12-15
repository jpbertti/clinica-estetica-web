// Financeiro (item 11.1): regras das despesas na tela. O banco confere tudo de
// novo nas funções criar_despesa, atualizar_despesa, pagar_despesa etc.

export const CATEGORIAS_DESPESA = ['aluguel', 'insumos', 'pessoal', 'impostos', 'marketing', 'outros'] as const;
export type CategoriaDespesa = (typeof CATEGORIAS_DESPESA)[number];

/** Formas de pagar uma despesa (o boleto só existe aqui, não no caixa). */
export const FORMAS_DESPESA = ['pix', 'boleto', 'transferencia', 'dinheiro', 'cartao_credito', 'cartao_debito', 'outro'] as const;
export type FormaDespesa = (typeof FORMAS_DESPESA)[number];

export interface Despesa {
  id: string;
  clinicaId: string;
  titulo: string;
  categoria: string;
  valor: number;
  /** Data de vencimento, AAAA-MM-DD. */
  vencimento: string;
  status: 'pendente' | 'pago';
  /** Quando foi paga (ISO), ou null. */
  pagoEm: string | null;
  forma: string | null;
  fornecedor: string | null;
  observacao: string | null;
  serieId: string | null;
  comprovantePath: string | null;
  /** Caixa de onde saiu o dinheiro (paga pelo caixa), ou null. */
  caixaId: string | null;
}

/** Comprovante: PDF ou foto, até 5 MB (o bucket recusa o resto). */
export const EXTENSAO_COMPROVANTE: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
export const TAMANHO_MAX_COMPROVANTE = 5 * 1024 * 1024;
export const comprovanteAceito = (f: { type: string; size: number }) =>
  f.type in EXTENSAO_COMPROVANTE && f.size > 0 && f.size <= TAMANHO_MAX_COMPROVANTE;

export type SituacaoDespesa = 'paga' | 'atrasada' | 'vence_hoje' | 'a_vencer';

const doisDigitos = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;

/** Hoje no fuso do aparelho, AAAA-MM-DD. */
export const hojeLocal = () => iso(new Date());

/** AAAA-MM-DD mais `n` dias. */
export function somarDias(data: string, n: number): string {
  const [a, m, d] = data.split('-').map(Number);
  return iso(new Date(a, m - 1, d + n));
}

/** Mês AAAA-MM mais `n` meses. */
export function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}`;
}

/** Primeiro e último dia do mês AAAA-MM. */
export function limitesDoMes(mes: string): { inicio: string; fim: string } {
  const [a, m] = mes.split('-').map(Number);
  return { inicio: `${mes}-01`, fim: iso(new Date(a, m, 0)) };
}

export function situacaoDespesa(d: Pick<Despesa, 'status' | 'vencimento'>, hoje: string): SituacaoDespesa {
  if (d.status === 'pago') return 'paga';
  if (d.vencimento < hoje) return 'atrasada';
  if (d.vencimento === hoje) return 'vence_hoje';
  return 'a_vencer';
}

const doMes = (d: Despesa, mes: string) => d.vencimento.slice(0, 7) === mes;

/**
 * Números do topo. Total, pago e a pagar são das despesas que vencem no mês;
 * atrasado soma as pendentes já vencidas até o fim do mês visto.
 */
export function resumoDespesas(lista: Despesa[], mes: string, hoje: string) {
  const { fim } = limitesDoMes(mes);
  let total = 0;
  let pago = 0;
  let atrasado = 0;
  let atrasadas = 0;
  for (const d of lista) {
    if (doMes(d, mes)) {
      total += d.valor;
      if (d.status === 'pago') pago += d.valor;
    }
    if (situacaoDespesa(d, hoje) === 'atrasada' && d.vencimento <= fim) {
      atrasado += d.valor;
      atrasadas += 1;
    }
  }
  return { total, pago, aPagar: total - pago, atrasado, atrasadas };
}

/** Atrasadas (a mais antiga primeiro) e as do mês: pendentes por vencimento, depois as pagas. */
export function agruparDespesas(lista: Despesa[], mes: string, hoje: string) {
  const porVencimento = (a: Despesa, b: Despesa) => a.vencimento.localeCompare(b.vencimento);
  const { fim } = limitesDoMes(mes);
  // Atrasadas até o fim do mês visto (as de meses seguintes ficam no mês delas).
  const atrasadas = lista
    .filter((d) => situacaoDespesa(d, hoje) === 'atrasada' && d.vencimento <= fim)
    .sort(porVencimento);
  const resto = lista.filter((d) => doMes(d, mes) && situacaoDespesa(d, hoje) !== 'atrasada');
  const pendentes = resto.filter((d) => d.status !== 'pago').sort(porVencimento);
  const pagas = resto.filter((d) => d.status === 'pago').sort(porVencimento);
  return { atrasadas, doMes: [...pendentes, ...pagas] };
}

export type FormDespesa = {
  titulo: string;
  categoria: string;
  valor: number | null;
  vencimento: string;
  fornecedor: string;
  observacao: string;
  /** Quantas vezes repetir (só quando "repetir todo mês" está ligado). */
  vezes?: number | null;
};
export type ErrosDespesa = Partial<Record<'titulo' | 'valor' | 'vencimento' | 'fornecedor' | 'observacao' | 'vezes', string>>;

/** Repetir todo mês: de 2 a 60 vezes (o banco aceita de 1 a 60). */
export const VEZES_MIN = 2;
export const VEZES_MAX = 60;
export const VEZES_PADRAO = 12;

/** Erros do formulário, como chaves de tradução (mesmos limites do banco). */
export function validarDespesa(f: FormDespesa): ErrosDespesa {
  const e: ErrosDespesa = {};
  const titulo = f.titulo.trim();
  if (!titulo || titulo.length > 120) e.titulo = 'financeiro.erroTitulo';
  if (!f.valor || f.valor <= 0 || f.valor > 99_999_999.99) e.valor = 'financeiro.erroValor';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.vencimento)) e.vencimento = 'financeiro.erroVencimento';
  if (f.fornecedor.trim().length > 120) e.fornecedor = 'financeiro.erroFornecedor';
  if (f.observacao.trim().length > 500) e.observacao = 'financeiro.erroObservacao';
  if (f.vezes !== undefined && (!Number.isInteger(f.vezes) || (f.vezes ?? 0) < VEZES_MIN || (f.vezes ?? 0) > VEZES_MAX)) {
    e.vezes = 'financeiro.erroVezes';
  }
  return e;
}
