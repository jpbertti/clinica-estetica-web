// Estoque de insumos (item 11.4): regras puras das telas. O banco
// (migration 20270115000000_insumos.sql) guarda o saldo em cada lote, baixa na
// conclusão do atendimento e confere tudo de novo; aqui ficam a validação dos
// formulários, os selos da lista, a quantidade escrita e o custo da receita.

export const UNIDADES_INSUMO = ['U', 'ml', 'mg', 'g', 'seringa', 'ampola', 'frasco', 'unidade'] as const;
export type UnidadeInsumo = (typeof UNIDADES_INSUMO)[number];

export const MOTIVOS_AJUSTE = ['perda', 'vencido', 'contagem', 'outro'] as const;
export type MotivoAjuste = (typeof MOTIVOS_AJUSTE)[number];

export const TIPOS_MOVIMENTO = ['entrada', 'baixa', 'devolucao', 'ajuste', 'acerto_falta'] as const;
export type TipoMovimento = (typeof TIPOS_MOVIMENTO)[number];

/** Dias antes da validade em que o lote passa a "vencendo" (o mesmo do alerta do banco). */
export const DIAS_VENCENDO = 30;

export const NOME_MAX = 120;
export const EMBALAGEM_MAX = 40;
export const LOTE_MAX = 60;
export const FORNECEDOR_MAX = 120;
export const OBSERVACAO_MAX = 300;
export const QTD_MAX = 99999;

export const lerUnidade = (v: string | null | undefined): UnidadeInsumo =>
  (UNIDADES_INSUMO as readonly string[]).includes(v ?? '') ? (v as UnidadeInsumo) : 'unidade';

export const lerTipoMovimento = (v: string): TipoMovimento =>
  (TIPOS_MOVIMENTO as readonly string[]).includes(v) ? (v as TipoMovimento) : 'ajuste';

export const lerMotivo = (v: string | null | undefined): MotivoAjuste | null =>
  (MOTIVOS_AJUSTE as readonly string[]).includes(v ?? '') ? (v as MotivoAjuste) : null;

/** Lê um número digitado ("2,5" ou "2.5"); vazio ou inválido é null. */
export function lerNumero(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, '').replace(',', '.');
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

/** Quantidade com até 3 casas e a unidade: "2,5 ml", "200 U", "1 seringa". */
export function quantidade(n: number, unidade: string, lang = 'pt-BR'): string {
  const v = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 }).format(n);
  return `${v} ${unidade}`;
}

/** Custo por unidade: até 4 casas quando é menos de R$ 1 (luva a R$ 0,40; toxina a R$ 12,00). */
export function custoUnitario(n: number, lang = 'pt-BR'): string {
  return new Intl.NumberFormat(lang, {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.abs(n) < 1 && n !== 0 ? 4 : 2,
  }).format(n);
}

/** Dias corridos de hoje até a data (AAAA-MM-DD); negativo se já passou. */
export function diasAte(data: string, hoje: string): number {
  const [a, m, d] = data.slice(0, 10).split('-').map(Number);
  const [ha, hm, hd] = hoje.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86_400_000);
}

export type SituacaoLote = 'vencido' | 'vencendo' | 'ok';

export function situacaoLote(validade: string | null, hoje: string): SituacaoLote {
  if (!validade) return 'ok';
  const d = diasAte(validade, hoje);
  if (d < 0) return 'vencido';
  return d <= DIAS_VENCENDO ? 'vencendo' : 'ok';
}

/** O que a lista de insumos recebe do banco (insumos_da_clinica). */
export interface InsumoResumo {
  id: string;
  nome: string;
  unidade: UnidadeInsumo;
  embalagem: string | null;
  conteudoEmbalagem: number;
  estoqueMinimo: number;
  ativo: boolean;
  saldo: number;
  custoAtual: number;
  proximaValidade: string | null;
  lotesVencendo: number;
  lotesVencidos: number;
  baixo: boolean;
}

export type SeloInsumo = 'falta' | 'baixo' | 'vencido' | 'vencendo';
export const TOM_SELO: Record<SeloInsumo, 'error' | 'warning'> = {
  falta: 'error',
  baixo: 'warning',
  vencido: 'error',
  vencendo: 'warning',
};

/** Selos do cartão, do mais grave ao mais leve. Falta (saldo negativo) no lugar de "baixo". */
export function selosInsumo(i: Pick<InsumoResumo, 'saldo' | 'baixo' | 'lotesVencidos' | 'lotesVencendo'>): SeloInsumo[] {
  const s: SeloInsumo[] = [];
  if (i.saldo < 0) s.push('falta');
  else if (i.baixo) s.push('baixo');
  if (i.lotesVencidos > 0) s.push('vencido');
  if (i.lotesVencendo > 0) s.push('vencendo');
  return s;
}

/** Resumo do cartão do Início: insumos ativos com estoque baixo (ou falta) e lotes vencendo ou vencidos. */
export function resumoAlertas(lista: InsumoResumo[]): { insumos: number; baixo: number; lotes: number } {
  const ativos = lista.filter((i) => i.ativo);
  return {
    insumos: ativos.length,
    baixo: ativos.filter((i) => i.saldo < 0 || i.baixo).length,
    lotes: ativos.reduce((n, i) => n + i.lotesVencendo + i.lotesVencidos, 0),
  };
}

// ── Formulário do insumo ──────────────────────────────────────────────────
export interface RascunhoInsumo {
  nome: string;
  unidade: UnidadeInsumo;
  embalagem: string;
  conteudo: string;
  minimo: string;
  ativo: boolean;
}
export type ErrosInsumo = Partial<Record<'nome' | 'embalagem' | 'conteudo' | 'minimo', string>>;

export function validarInsumo(r: RascunhoInsumo): ErrosInsumo {
  const e: ErrosInsumo = {};
  const nome = r.nome.trim();
  if (!nome) e.nome = 'insumos.erro.nome';
  else if (nome.length > NOME_MAX) e.nome = 'insumos.erro.nomeLongo';
  if (r.embalagem.trim().length > EMBALAGEM_MAX) e.embalagem = 'insumos.erro.embalagem';
  const c = lerNumero(r.conteudo);
  if (c == null || c <= 0 || c > 1_000_000) e.conteudo = 'insumos.erro.conteudo';
  const m = r.minimo.trim() ? lerNumero(r.minimo) : 0;
  if (m == null || m < 0 || m > 1_000_000) e.minimo = 'insumos.erro.minimo';
  return e;
}

// ── Entrada ───────────────────────────────────────────────────────────────
export interface RascunhoEntrada {
  embalagens: string;
  valorTotal: number | null;
  lote: string;
  validade: string;
  fornecedor: string;
  /** Lançar a compra no financeiro como conta a pagar (pede a permissão Financeiro). */
  lancar?: boolean;
  /** Vencimento da conta (AAAA-MM-DD); vazio = hoje. */
  vencimento?: string;
}
export type ErrosEntrada = Partial<Record<'embalagens' | 'valorTotal' | 'lote' | 'validade' | 'fornecedor', string>>;

export function validarEntrada(r: RascunhoEntrada, hoje: string): ErrosEntrada {
  const e: ErrosEntrada = {};
  const n = lerNumero(r.embalagens);
  if (n == null || n <= 0 || n > 100_000) e.embalagens = 'insumos.erro.embalagens';
  if (r.lancar && !(r.valorTotal != null && r.valorTotal > 0)) e.valorTotal = 'insumos.erro.valorLancar';
  else if (r.valorTotal == null || r.valorTotal < 0) e.valorTotal = 'insumos.erro.valor';
  if (r.lote.trim().length > LOTE_MAX) e.lote = 'insumos.erro.lote';
  if (r.fornecedor.trim().length > FORNECEDOR_MAX) e.fornecedor = 'insumos.erro.fornecedor';
  if (r.validade && r.validade < hoje) e.validade = 'insumos.erro.validade';
  return e;
}

/** Quanto entra (embalagens × conteúdo) e o custo por unidade, para a prévia da entrada. */
export function previaEntrada(embalagens: number | null, conteudo: number, valorTotal: number | null) {
  if (embalagens == null || embalagens <= 0 || conteudo <= 0) return null;
  const qtd = Math.round(embalagens * conteudo * 1000) / 1000;
  return { quantidade: qtd, custoUnitario: valorTotal != null && qtd > 0 ? valorTotal / qtd : null };
}

// ── Ajuste ────────────────────────────────────────────────────────────────
export type SentidoAjuste = 'saida' | 'entrada';
export interface RascunhoAjuste {
  sentido: SentidoAjuste;
  quantidade: string;
  motivo: MotivoAjuste;
  observacao: string;
}
export type ErrosAjuste = Partial<Record<'quantidade' | 'observacao', string>>;

export function validarAjuste(r: RascunhoAjuste, saldoLote: number, semLote: boolean): ErrosAjuste {
  const e: ErrosAjuste = {};
  const n = lerNumero(r.quantidade);
  if (n == null || n <= 0 || n > QTD_MAX) e.quantidade = 'insumos.erro.quantidade';
  else if (r.sentido === 'saida' && !semLote && n > saldoLote) e.quantidade = 'insumos.erro.saldo';
  if (r.observacao.trim().length > OBSERVACAO_MAX) e.observacao = 'insumos.erro.observacao';
  return e;
}

/** Quantidade com sinal para o banco (saída negativa). */
export const quantidadeDoAjuste = (r: RascunhoAjuste): number =>
  (r.sentido === 'saida' ? -1 : 1) * (lerNumero(r.quantidade) ?? 0);

// ── Receita do serviço ────────────────────────────────────────────────────
export interface ItemReceita {
  insumoId: string;
  quantidade: string;
}

/** Itens válidos para gravar: com insumo, quantidade maior que zero, sem repetir. */
export function itensDaReceita(itens: ItemReceita[]): { insumo_id: string; quantidade: number }[] {
  const vistos = new Set<string>();
  const out: { insumo_id: string; quantidade: number }[] = [];
  for (const i of itens) {
    const q = lerNumero(i.quantidade);
    if (!i.insumoId || q == null || q <= 0 || vistos.has(i.insumoId)) continue;
    vistos.add(i.insumoId);
    out.push({ insumo_id: i.insumoId, quantidade: q });
  }
  return out;
}

/** true se algum item tem insumo escolhido e quantidade inválida, ou se repete um insumo. */
export function receitaTemErro(itens: ItemReceita[]): boolean {
  const vistos = new Set<string>();
  for (const i of itens) {
    if (!i.insumoId) continue;
    const q = lerNumero(i.quantidade);
    if (q == null || q <= 0 || q > QTD_MAX || vistos.has(i.insumoId)) return true;
    vistos.add(i.insumoId);
  }
  return false;
}

/** Custo estimado do atendimento: soma de quantidade × custo da próxima unidade a sair. */
export function custoDaReceita(itens: ItemReceita[], custos: Map<string, number>): number {
  return itensDaReceita(itens).reduce((s, i) => s + i.quantidade * (custos.get(i.insumo_id) ?? 0), 0);
}

/** Margem sobre o preço: valor e %. Sem preço, % fica null. */
export function margem(preco: number, custo: number): { valor: number; pct: number | null } {
  const valor = preco - custo;
  return { valor, pct: preco > 0 ? (valor / preco) * 100 : null };
}
