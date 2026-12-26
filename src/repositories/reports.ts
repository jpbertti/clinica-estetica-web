import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';

export interface DateRange {
  start: Date;
  end: Date;
}

export interface TimeSeriesPoint {
  date: string; // yyyy-mm-dd
  value: number;
}

export interface ProfessionalFinancialReport {
  /** Comissão recebida no período (sum valor_comissao). */
  receitaTotal: number;
  /** Faturamento bruto que gerou a comissão (sum valor_total). */
  receitaBrutaTotal: number;
  descontosTotais: number;
  totalAtendimentos: number;
  ticketMedio: number;
  receitaPeriodoAnterior: number;
  crescimentoReceita: number;
  receitaPorDia: TimeSeriesPoint[];
  receitaPorServico: Record<string, number>;
  receitaPorFormaPagamento: Record<string, number>;
  receitaPorConvenio: Record<string, number>;
  /** Mesmas divisões em valor bruto (o que a profissional gerou), para o Financeiro. */
  brutoPorDia: TimeSeriesPoint[];
  brutoPorServico: Record<string, number>;
  brutoPorFormaPagamento: Record<string, number>;
  brutoPorConvenio: Record<string, number>;
}

/** Comissões da profissional: atendimentos x produtos, percentuais e o que falta receber. */
export interface ProfessionalCommissionReport {
  total: number;
  atendimentos: number;
  produtos: number;
  atendimentosPagos: number;
  pctAtendimentos: number;
  pctProdutos: number;
  porDia: TimeSeriesPoint[];
  porServico: Record<string, number>;
  porProduto: Record<string, number>;
  /** Previsto: atendimentos marcados e ainda não pagos, pela conta do banco. */
  aReceber: number;
  aReceberQtd: number;
}

export interface OperationalReport {
  totalAgendamentos: number;
  concluidos: number;
  cancelados: number;
  ausentes: number;
  taxaAusencia: number;
  taxaCancelamento: number;
  agendamentosPorDia: TimeSeriesPoint[];
}

export interface PeakTimeReport {
  dadosPorHora: { hour: number; count: number; revenue: number }[];
  dadosPorDiaSemana: { weekday: number; count: number; revenue: number }[];
}

export interface ServiceSaleRow {
  servicoId: string;
  servicoNome: string;
  count: number;
  receitaTotal: number;
  comissaoTotal: number;
}

export interface ProductSaleRow {
  produtoId: string;
  produtoNome: string;
  quantidade: number;
  receitaTotal: number;
  comissaoTotal: number;
}

/**
 * Linha de comissão por profissional E faixa de % (versionamento). Como cada
 * registro já guarda a comissão "congelada" no momento do pagamento/venda,
 * derivamos o % efetivo (comissão ÷ faturamento) e agrupamos — assim mudanças
 * de % no cadastro do profissional não alteram o que já foi feito, e o relatório
 * mostra cada faixa em uma linha com seu intervalo de datas.
 */
export interface CommissionLineRow {
  profissionalId: string;
  profissionalNome: string;
  percentual: number;
  /** Qtd de atendimentos (ou unidades, no caso de produtos). */
  quantidade: number;
  faturamento: number;
  comissao: number;
  dataInicio: string; // yyyy-mm-dd
  dataFim: string; // yyyy-mm-dd
}

export interface AdminFinancialReport {
  /** Tudo o que entrou no período (igual à "Receita bruta" do Resultado do mês). */
  receitaTotal: number;
  receitaPorTipo: { servicos: number; pacotes: number; produtos: number; outras: number };
  /** Devoluções pagas no período; não descontam a receita. */
  estornos: number;
  descontosTotais: number;
  totalAtendimentos: number;
  ticketMedio: number;
  receitaPeriodoAnterior: number;
  crescimentoReceita: number;
  receitaPorDia: TimeSeriesPoint[];
  receitaPorServico: Record<string, number>;
  receitaPorFormaPagamento: Record<string, number>;
  receitaPorConvenio: Record<string, number>;
  receitaPorProfissional: Record<string, number>;
  /** Faturamento por origem: online (app) × presencial (caixa). */
  receitaPorOrigem: { online: number; presencial: number };
  /** Total de comissão a repassar aos profissionais (atendimentos pagos). */
  comissaoTotal: number;
  /** Comissão a repassar por profissional. */
  comissaoPorProfissional: Record<string, number>;
}

export interface AdminClientReport {
  totalPacientes: number;
  novosPacientes: number;
  recorrentes: number;
  taxaRetencao: number;
  novosPacientesPorDia: TimeSeriesPoint[];
}

const prevPeriod = (range: DateRange): DateRange => {
  const ms = range.end.getTime() - range.start.getTime();
  return {
    start: new Date(range.start.getTime() - ms - 1),
    end: new Date(range.start.getTime() - 1),
  };
};

// Os números vêm somados do banco (20270120000100_relatorios_no_banco.sql): a
// API devolve no máximo 1.000 linhas, e somar aqui cortava o total sem aviso.
const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

const periodo = (range: DateRange) => ({
  p_inicio: range.start.toISOString(),
  p_fim: range.end.toISOString(),
});

type Objeto = Record<string, unknown>;
const objeto = (d: unknown): Objeto => (d && typeof d === 'object' && !Array.isArray(d) ? (d as Objeto) : {});
const lista = (d: unknown): Objeto[] => (Array.isArray(d) ? d.map(objeto) : []);
const num = (d: unknown) => Number(d ?? 0);
const mapaDeValores = (d: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(objeto(d)).map(([k, v]) => [k, num(v)]));
const serie = (d: unknown): TimeSeriesPoint[] => lista(d).map((x) => ({ date: String(x.date), value: num(x.value) }));

/** Receita (comissão) e bruto do profissional na clínica, pagos no período. */
async function aggregateProfessionalRevenue(profId: string, clinicaId: string, range: DateRange) {
  const d = objeto(await unwrap(supabase.rpc('relatorio_financeiro_profissional', {
    p_clinica: clinicaId,
    p_profissional: profId,
    ...periodo(range),
    p_fuso: fuso(),
  })));
  return {
    receitaTotal: num(d.receita),
    receitaBrutaTotal: num(d.bruto),
    descontosTotais: num(d.descontos),
    totalAtendimentos: num(d.atendimentos),
    receitaPorDia: serie(d.por_dia),
    receitaPorServico: mapaDeValores(d.por_servico),
    receitaPorFormaPagamento: mapaDeValores(d.por_forma),
    receitaPorConvenio: mapaDeValores(d.por_convenio),
    brutoPorDia: serie(d.bruto_por_dia),
    brutoPorServico: mapaDeValores(d.bruto_por_servico),
    brutoPorFormaPagamento: mapaDeValores(d.bruto_por_forma),
    brutoPorConvenio: mapaDeValores(d.bruto_por_convenio),
  };
}

/** Faturamento da clínica no período: o que entrou em `contas`. */
async function aggregateAdminRevenue(clinicaId: string, range: DateRange) {
  const d = objeto(await unwrap(supabase.rpc('relatorio_financeiro_clinica', {
    p_clinica: clinicaId,
    ...periodo(range),
    p_fuso: fuso(),
  })));
  const tipos = objeto(d.por_tipo);
  return {
    receitaTotal: num(d.receita),
    receitaPorTipo: {
      servicos: num(tipos.servicos), pacotes: num(tipos.pacotes), produtos: num(tipos.produtos), outras: num(tipos.outras),
    },
    estornos: num(d.estornos),
    descontosTotais: num(d.descontos),
    totalAtendimentos: num(d.atendimentos),
    receitaPorDia: serie(d.por_dia),
    receitaPorServico: mapaDeValores(d.por_servico),
    receitaPorFormaPagamento: mapaDeValores(d.por_forma),
    receitaPorConvenio: mapaDeValores(d.por_convenio),
    receitaPorProfissional: mapaDeValores(d.por_profissional),
    receitaPorOrigem: { online: num(d.online), presencial: num(d.presencial) },
    comissaoTotal: num(d.comissao),
    comissaoPorProfissional: mapaDeValores(d.comissao_por_profissional),
  };
}

async function operacional(clinicaId: string, range: DateRange, profId: string | null) {
  return objeto(await unwrap(supabase.rpc('relatorio_operacional', {
    p_clinica: clinicaId,
    ...periodo(range),
    p_profissional: profId,
    p_fuso: fuso(),
  })));
}

const mapOperacional = (d: Objeto): OperationalReport => {
  const total = num(d.total);
  const cancelados = num(d.cancelados);
  const ausentes = num(d.ausentes);
  return {
    totalAgendamentos: total,
    concluidos: num(d.concluidos),
    cancelados,
    ausentes,
    taxaAusencia: total > 0 ? (ausentes / total) * 100 : 0,
    taxaCancelamento: total > 0 ? (cancelados / total) * 100 : 0,
    agendamentosPorDia: serie(d.por_dia),
  };
};

/** Completa com zero as horas e os dias da semana sem movimento. */
const mapPico = (d: Objeto): PeakTimeReport => {
  const horas = new Map(lista(d.por_hora).map((x) => [num(x.hour), x]));
  const dias = new Map(lista(d.por_semana).map((x) => [num(x.weekday), x]));
  return {
    dadosPorHora: Array.from({ length: 24 }, (_, hour) => ({
      hour, count: num(horas.get(hour)?.count), revenue: num(horas.get(hour)?.revenue),
    })),
    dadosPorDiaSemana: Array.from({ length: 7 }, (_, weekday) => ({
      weekday, count: num(dias.get(weekday)?.count), revenue: num(dias.get(weekday)?.revenue),
    })),
  };
};

async function vendasPorServico(clinicaId: string, range: DateRange, profId: string | null): Promise<ServiceSaleRow[]> {
  const data = await unwrap(supabase.rpc('relatorio_vendas_servicos', {
    p_clinica: clinicaId,
    ...periodo(range),
    p_profissional: profId,
  }));
  return lista(data).map((r) => ({
    servicoId: String(r.id ?? 'unknown'),
    servicoNome: String(r.nome ?? 'Outros'),
    count: num(r.qtd),
    receitaTotal: num(r.receita),
    comissaoTotal: num(r.comissao),
  }));
}

async function vendasPorProduto(clinicaId: string, range: DateRange, profId: string | null): Promise<ProductSaleRow[]> {
  const data = await unwrap(supabase.rpc('relatorio_vendas_produtos', {
    p_clinica: clinicaId,
    ...periodo(range),
    p_profissional: profId,
  }));
  return lista(data).map((r) => ({
    produtoId: String(r.id ?? 'unknown'),
    produtoNome: String(r.nome ?? 'Outros'),
    quantidade: num(r.qtd),
    receitaTotal: num(r.receita),
    comissaoTotal: num(r.comissao),
  }));
}

async function linhasDeComissao(
  clinicaId: string,
  range: DateRange,
  origem: 'atendimentos' | 'produtos',
): Promise<CommissionLineRow[]> {
  const data = await unwrap(supabase.rpc('relatorio_linhas_comissao', {
    p_clinica: clinicaId,
    p_origem: origem,
    ...periodo(range),
    p_fuso: fuso(),
  }));
  return lista(data)
    .map((r) => ({
      profissionalId: String(r.profissional_id ?? 'unknown'),
      profissionalNome: String(r.profissional ?? 'Sem profissional'),
      percentual: num(r.percentual),
      quantidade: num(r.qtd),
      faturamento: num(r.faturamento),
      comissao: num(r.comissao),
      dataInicio: String(r.inicio),
      dataFim: String(r.fim),
    }))
    .sort(
      (a, b) =>
        a.profissionalNome.localeCompare(b.profissionalNome, 'pt-BR') || a.dataInicio.localeCompare(b.dataInicio),
    );
}

type Num = number | string | null | undefined;

/** JSON devolvido por `relatorio_comissao_profissional`. */
interface ComissaoBruta {
  total?: Num;
  atendimentos?: Num;
  produtos?: Num;
  atendimentos_pagos?: Num;
  pct_atendimentos?: Num;
  pct_produtos?: Num;
  por_dia?: { date: string; value?: Num }[] | null;
  por_servico?: unknown;
  por_produto?: unknown;
  a_receber?: Num;
  a_receber_qtd?: Num;
}

export function mapComissao(d: unknown): ProfessionalCommissionReport {
  const r = (d ?? {}) as ComissaoBruta;
  return {
    total: Number(r.total ?? 0),
    atendimentos: Number(r.atendimentos ?? 0),
    produtos: Number(r.produtos ?? 0),
    atendimentosPagos: Number(r.atendimentos_pagos ?? 0),
    pctAtendimentos: Number(r.pct_atendimentos ?? 0),
    pctProdutos: Number(r.pct_produtos ?? 0),
    porDia: (r.por_dia ?? []).map((p) => ({ date: String(p.date), value: Number(p.value ?? 0) })),
    porServico: mapaDeValores(r.por_servico),
    porProduto: mapaDeValores(r.por_produto),
    aReceber: Number(r.a_receber ?? 0),
    aReceberQtd: Number(r.a_receber_qtd ?? 0),
  };
}

export const reportsRepo = {
  async getProfessionalFinancial(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<ProfessionalFinancialReport> {
    const [current, previous] = await Promise.all([
      aggregateProfessionalRevenue(profId, clinicaId, range),
      aggregateProfessionalRevenue(profId, clinicaId, prevPeriod(range)),
    ]);
    const ticketMedio =
      current.totalAtendimentos > 0 ? current.receitaTotal / current.totalAtendimentos : 0;
    const crescimentoReceita =
      previous.receitaTotal > 0
        ? ((current.receitaTotal - previous.receitaTotal) / previous.receitaTotal) * 100
        : 0;
    return {
      ...current,
      ticketMedio,
      receitaPeriodoAnterior: previous.receitaTotal,
      crescimentoReceita,
    };
  },

  /**
   * Comissão da profissional no período, calculada no banco
   * (relatorio_comissao_profissional): pagos, produtos e a previsão do que
   * está marcado e não pago, pela mesma conta dos triggers. Aqui só mapeia.
   */
  async getProfessionalCommissions(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<ProfessionalCommissionReport> {
    const data = await unwrap(supabase.rpc('relatorio_comissao_profissional', {
      p_clinica: clinicaId,
      p_profissional: profId,
      p_inicio: range.start.toISOString(),
      p_fim: range.end.toISOString(),
    }));
    return mapComissao(data);
  },

  async getProfessionalOperational(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<OperationalReport> {
    return mapOperacional(await operacional(clinicaId, range, profId));
  },

  async getProfessionalPeakTime(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<PeakTimeReport> {
    return mapPico(await operacional(clinicaId, range, profId));
  },

  async getProfessionalServiceSales(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<ServiceSaleRow[]> {
    const vendas = await vendasPorServico(clinicaId, range, profId);
    return vendas.sort((a, b) => b.comissaoTotal - a.comissaoTotal);
  },

  /* ===========================
   *  ADMIN — agregações globais
   * =========================== */

  async getAdminFinancial(clinicaId: string, range: DateRange): Promise<AdminFinancialReport> {
    const [current, previous] = await Promise.all([
      aggregateAdminRevenue(clinicaId, range),
      aggregateAdminRevenue(clinicaId, prevPeriod(range)),
    ]);
    // Produtos e pacotes não entram no valor médio de cada atendimento.
    const ticketMedio =
      current.totalAtendimentos > 0 ? current.receitaPorTipo.servicos / current.totalAtendimentos : 0;
    const crescimentoReceita =
      previous.receitaTotal > 0
        ? ((current.receitaTotal - previous.receitaTotal) / previous.receitaTotal) * 100
        : 0;
    return {
      ...current,
      ticketMedio,
      receitaPeriodoAnterior: previous.receitaTotal,
      crescimentoReceita,
    };
  },

  async getAdminOperational(clinicaId: string, range: DateRange): Promise<OperationalReport> {
    return mapOperacional(await operacional(clinicaId, range, null));
  },

  async getAdminPeakTime(clinicaId: string, range: DateRange): Promise<PeakTimeReport> {
    return mapPico(await operacional(clinicaId, range, null));
  },

  async getAdminClientReport(clinicaId: string, range: DateRange): Promise<AdminClientReport> {
    const d = objeto(await unwrap(supabase.rpc('relatorio_clientes', {
      p_clinica: clinicaId,
      ...periodo(range),
      p_fuso: fuso(),
    })));
    const totalPacientes = num(d.total);
    const recorrentes = num(d.recorrentes);
    return {
      totalPacientes,
      novosPacientes: num(d.novos),
      recorrentes,
      taxaRetencao: totalPacientes > 0 ? (recorrentes / totalPacientes) * 100 : 0,
      novosPacientesPorDia: serie(d.novos_por_dia),
    };
  },

  async getAdminServiceSales(clinicaId: string, range: DateRange): Promise<ServiceSaleRow[]> {
    const vendas = await vendasPorServico(clinicaId, range, null);
    return vendas.sort((a, b) => b.receitaTotal - a.receitaTotal);
  },

  async getAdminProductSales(clinicaId: string, range: DateRange): Promise<ProductSaleRow[]> {
    const vendas = await vendasPorProduto(clinicaId, range, null);
    return vendas.sort((a, b) => b.receitaTotal - a.receitaTotal);
  },

  /** Comissão de ATENDIMENTOS em linhas por profissional + % efetivo (período). */
  async getAdminCommissionLinesAtendimentos(
    clinicaId: string,
    range: DateRange,
  ): Promise<CommissionLineRow[]> {
    return linhasDeComissao(clinicaId, range, 'atendimentos');
  },

  /** Comissão de PRODUTOS em linhas por profissional + % efetivo (período). */
  async getAdminCommissionLinesProdutos(
    clinicaId: string,
    range: DateRange,
  ): Promise<CommissionLineRow[]> {
    return linhasDeComissao(clinicaId, range, 'produtos');
  },

  async getProfessionalProductSales(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<ProductSaleRow[]> {
    const vendas = await vendasPorProduto(clinicaId, range, profId);
    return vendas.sort((a, b) => b.comissaoTotal - a.comissaoTotal);
  },
};
