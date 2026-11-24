import { supabase } from '@/lib/supabase';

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
  totalRevenue: number;
  /** Faturamento bruto que gerou a comissão (sum valor_total). */
  totalGrossRevenue: number;
  totalDiscounts: number;
  totalAppointments: number;
  averageTicket: number;
  previousPeriodRevenue: number;
  revenueGrowth: number;
  revenueByDay: TimeSeriesPoint[];
  revenueByService: Record<string, number>;
  revenueByPaymentMethod: Record<string, number>;
  revenueByConvenio: Record<string, number>;
  /** Mesmas divisões em valor bruto (o que a profissional gerou), para o Financeiro. */
  grossByDay: TimeSeriesPoint[];
  grossByService: Record<string, number>;
  grossByPaymentMethod: Record<string, number>;
  grossByConvenio: Record<string, number>;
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
  /** Previsto: atendimentos marcados e ainda não pagos × percentual atual. */
  aReceber: number;
  aReceberQtd: number;
}

export interface OperationalReport {
  totalAgendamentos: number;
  concluidos: number;
  cancelados: number;
  ausentes: number;
  noShowRate: number;
  cancelRate: number;
  appointmentsByDay: TimeSeriesPoint[];
}

export interface PeakTimeReport {
  hourlyData: { hour: number; count: number; revenue: number }[];
  dailyData: { weekday: number; count: number; revenue: number }[];
}

export interface ServiceSaleRow {
  servicoId: string;
  servicoNome: string;
  count: number;
  totalRevenue: number;
  totalCommission: number;
}

export interface ProductSaleRow {
  produtoId: string;
  produtoNome: string;
  quantity: number;
  totalRevenue: number;
  totalCommission: number;
}

export interface CommissionByProfRow {
  profissionalId: string;
  profissionalNome: string;
  atendimentos: number;
  faturamento: number;
  comissao: number;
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

/** Agrupa registros (faturamento/comissão/data) por profissional + % efetivo. */
function buildCommissionLines(
  records: { profId: string; profNome: string; valor: number; comissao: number; data: string; qtd: number }[],
): CommissionLineRow[] {
  const map = new Map<string, CommissionLineRow>();
  for (const r of records) {
    const pct = r.valor > 0 ? Math.round((r.comissao / r.valor) * 1000) / 10 : 0;
    const key = `${r.profId}__${pct.toFixed(1)}`;
    const dia = isoDay(new Date(r.data));
    const existing = map.get(key);
    if (existing) {
      existing.quantidade += r.qtd;
      existing.faturamento += r.valor;
      existing.comissao += r.comissao;
      if (dia < existing.dataInicio) existing.dataInicio = dia;
      if (dia > existing.dataFim) existing.dataFim = dia;
    } else {
      map.set(key, {
        profissionalId: r.profId,
        profissionalNome: r.profNome,
        percentual: pct,
        quantidade: r.qtd,
        faturamento: r.valor,
        comissao: r.comissao,
        dataInicio: dia,
        dataFim: dia,
      });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      a.profissionalNome.localeCompare(b.profissionalNome, 'pt-BR') ||
      a.dataInicio.localeCompare(b.dataInicio),
  );
}

export interface AdminFinancialReport {
  /** Receita bruta (sum valor_total). */
  totalRevenue: number;
  totalDiscounts: number;
  totalAppointments: number;
  averageTicket: number;
  previousPeriodRevenue: number;
  revenueGrowth: number;
  revenueByDay: TimeSeriesPoint[];
  revenueByService: Record<string, number>;
  revenueByPaymentMethod: Record<string, number>;
  revenueByConvenio: Record<string, number>;
  revenueByProfessional: Record<string, number>;
  /** Faturamento por origem: online (app) × presencial (caixa). */
  revenueByOrigin: { online: number; presencial: number };
  /** Total de comissão a repassar aos profissionais (atendimentos pagos). */
  totalCommission: number;
  /** Comissão a repassar por profissional. */
  commissionByProfessional: Record<string, number>;
}

export interface AdminClientReport {
  totalPatients: number;
  newPatients: number;
  recurringCount: number;
  retentionRate: number;
  newPatientsByDay: TimeSeriesPoint[];
}

const isoDay = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const prevPeriod = (range: DateRange): DateRange => {
  const ms = range.end.getTime() - range.start.getTime();
  return {
    start: new Date(range.start.getTime() - ms - 1),
    end: new Date(range.start.getTime() - 1),
  };
};

/** Soma `valor_comissao` e quebras (por serviço, forma de pagamento, etc) para
 * agendamentos do profissional naquela clínica, pagos no período. */
async function aggregateProfessionalRevenue(profId: string, clinicaId: string, range: DateRange) {
  const { data, error } = await supabase
    .from('agendamentos')
    .select(
      'valor_total, valor_original, desconto_valor, valor_comissao, forma_pagamento, parcelas, convenio_nome, data_pagamento, servico:servicos(id, nome)'
    )
    .eq('clinica_id', clinicaId)
    .eq('profissional_id', profId)
    .eq('pago', true)
    .not('status', 'in', '(cancelado,ausente,no_show)')
    .gte('data_pagamento', range.start.toISOString())
    .lte('data_pagamento', range.end.toISOString());
  if (error) throw error;

  let totalRevenue = 0;
  let totalGrossRevenue = 0;
  let totalDiscounts = 0;
  const byDay = new Map<string, number>();
  const byService: Record<string, number> = {};
  const byMethod: Record<string, number> = {};
  const byConvenio: Record<string, number> = {};
  const grossDay = new Map<string, number>();
  const grossService: Record<string, number> = {};
  const grossMethod: Record<string, number> = {};
  const grossConvenio: Record<string, number> = {};

  for (const row of data ?? []) {
    const r: any = row;
    const comissao = Number(r.valor_comissao ?? 0);
    const valor = Number(r.valor_total ?? 0);
    totalRevenue += comissao;
    totalGrossRevenue += valor;
    totalDiscounts += Number(r.desconto_valor ?? 0);
    if (r.data_pagamento) {
      const key = isoDay(new Date(r.data_pagamento));
      byDay.set(key, (byDay.get(key) ?? 0) + comissao);
      grossDay.set(key, (grossDay.get(key) ?? 0) + valor);
    }
    const servicoNome = r.servico?.nome ?? 'Outros';
    byService[servicoNome] = (byService[servicoNome] ?? 0) + comissao;
    grossService[servicoNome] = (grossService[servicoNome] ?? 0) + valor;
    const metodo = r.forma_pagamento ?? 'outros';
    byMethod[metodo] = (byMethod[metodo] ?? 0) + comissao;
    grossMethod[metodo] = (grossMethod[metodo] ?? 0) + valor;
    if (r.forma_pagamento === 'convenio' && r.convenio_nome) {
      byConvenio[r.convenio_nome] = (byConvenio[r.convenio_nome] ?? 0) + comissao;
      grossConvenio[r.convenio_nome] = (grossConvenio[r.convenio_nome] ?? 0) + valor;
    }
  }
  const serie = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date));

  return {
    totalRevenue,
    totalGrossRevenue,
    totalDiscounts,
    totalAppointments: (data ?? []).length,
    revenueByDay: Array.from(byDay.entries())
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    revenueByService: byService,
    revenueByPaymentMethod: byMethod,
    revenueByConvenio: byConvenio,
    grossByDay: serie(grossDay),
    grossByService: grossService,
    grossByPaymentMethod: grossMethod,
    grossByConvenio: grossConvenio,
  };
}

/** Soma faturamento da clínica no período (sem filtro por profissional). */
async function aggregateAdminRevenue(clinicaId: string, range: DateRange) {
  const { data, error } = await supabase
    .from('agendamentos')
    .select(
      'valor_total, valor_original, desconto_valor, valor_comissao, forma_pagamento, parcelas, convenio_nome, data_pagamento, caixa_id, pago, valor_pago, servico:servicos(id, nome), profissional:profissional_id(id, nome_completo)'
    )
    .eq('clinica_id', clinicaId)
    // Inclui quitados (pago=true) E sinais pagos online ainda não quitados (valor_pago > 0).
    .or('pago.eq.true,valor_pago.gt.0')
    .not('status', 'in', '(cancelado,ausente,no_show)')
    .gte('data_pagamento', range.start.toISOString())
    .lte('data_pagamento', range.end.toISOString());
  if (error) throw error;

  let totalRevenue = 0;
  let totalDiscounts = 0;
  const byDay = new Map<string, number>();
  const byService: Record<string, number> = {};
  const byMethod: Record<string, number> = {};
  const byConvenio: Record<string, number> = {};
  const byProfessional: Record<string, number> = {};
  // Origem: "online" = pago pelo app (sem caixa físico vinculado);
  // "presencial" = lançado num caixa da clínica.
  const byOrigin = { online: 0, presencial: 0 };
  // Comissão a repassar (somente atendimentos quitados).
  let totalCommission = 0;
  const commissionByProfessional: Record<string, number> = {};

  for (const row of data ?? []) {
    const r: any = row;
    const valorTotal = Number(r.valor_total ?? 0);
    const valorPagoOnline = Number(r.valor_pago ?? 0);
    const fullyPaid = !!r.pago;

    // `valor` = quanto efetivamente entrou no período para este agendamento.
    // Origem: sinal sempre online; restante/integral conforme o caixa.
    let valor: number;
    let online: number;
    let presencial: number;
    if (fullyPaid) {
      valor = valorTotal;
      online = valorPagoOnline > 0 ? Math.min(valorPagoOnline, valorTotal) : r.caixa_id ? 0 : valorTotal;
      presencial = valor - online;
    } else {
      // Sinal pago online, ainda não quitado na clínica.
      valor = valorPagoOnline;
      online = valorPagoOnline;
      presencial = 0;
    }

    totalRevenue += valor;
    if (fullyPaid) totalDiscounts += Number(r.desconto_valor ?? 0);
    if (r.data_pagamento) {
      const key = isoDay(new Date(r.data_pagamento));
      byDay.set(key, (byDay.get(key) ?? 0) + valor);
    }
    const servicoNome = r.servico?.nome ?? 'Outros';
    byService[servicoNome] = (byService[servicoNome] ?? 0) + valor;
    const metodo = r.forma_pagamento ?? 'outros';
    byMethod[metodo] = (byMethod[metodo] ?? 0) + valor;
    if (r.forma_pagamento === 'convenio' && r.convenio_nome) {
      byConvenio[r.convenio_nome] = (byConvenio[r.convenio_nome] ?? 0) + valor;
    }
    const profNome = r.profissional?.nome_completo ?? 'Sem profissional';
    byProfessional[profNome] = (byProfessional[profNome] ?? 0) + valor;
    byOrigin.online += online;
    byOrigin.presencial += presencial;
    if (fullyPaid) {
      const com = Number(r.valor_comissao ?? 0);
      if (com > 0) {
        totalCommission += com;
        commissionByProfessional[profNome] = (commissionByProfessional[profNome] ?? 0) + com;
      }
    }
  }

  return {
    totalRevenue,
    totalDiscounts,
    totalAppointments: (data ?? []).length,
    revenueByDay: Array.from(byDay.entries())
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    revenueByService: byService,
    revenueByPaymentMethod: byMethod,
    revenueByConvenio: byConvenio,
    revenueByProfessional: byProfessional,
    revenueByOrigin: byOrigin,
    totalCommission,
    commissionByProfessional,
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
    const averageTicket =
      current.totalAppointments > 0 ? current.totalRevenue / current.totalAppointments : 0;
    const revenueGrowth =
      previous.totalRevenue > 0
        ? ((current.totalRevenue - previous.totalRevenue) / previous.totalRevenue) * 100
        : 0;
    return {
      ...current,
      averageTicket,
      previousPeriodRevenue: previous.totalRevenue,
      revenueGrowth,
    };
  },

  async getProfessionalCommissions(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<ProfessionalCommissionReport> {
    const [servicos, produtos, internos, pendentes] = await Promise.all([
      aggregateProfessionalRevenue(profId, clinicaId, range),
      reportsRepo.getProfessionalProductSales(clinicaId, profId, range),
      supabase.rpc('perfis_dados_internos', { p_ids: [profId] }),
      supabase
        .from('agendamentos')
        .select('valor_total')
        .eq('clinica_id', clinicaId)
        .eq('profissional_id', profId)
        .eq('pago', false)
        .in('status', ['pendente', 'confirmado', 'concluido'])
        .gte('data_hora', range.start.toISOString()),
    ]);
    if (internos.error) throw internos.error;
    if (pendentes.error) throw pendentes.error;
    const dados: any = (internos.data ?? [])[0] ?? {};
    const pctAtendimentos = Number(dados.comissao_agendamentos_percentual ?? 0);
    const pctProdutos = Number(dados.comissao_produtos_percentual ?? 0);

    const porProduto: Record<string, number> = {};
    let produtosTotal = 0;
    for (const p of produtos) {
      porProduto[p.produtoNome] = (porProduto[p.produtoNome] ?? 0) + p.totalCommission;
      produtosTotal += p.totalCommission;
    }
    // Produtos vendidos não trazem o dia agrupado: o dia a dia mostra a comissão de atendimentos.
    const aReceberQtd = (pendentes.data ?? []).length;
    const aReceber = (pendentes.data ?? []).reduce(
      (acc: number, r: any) => acc + (Number(r.valor_total ?? 0) * pctAtendimentos) / 100,
      0,
    );
    return {
      total: servicos.totalRevenue + produtosTotal,
      atendimentos: servicos.totalRevenue,
      produtos: produtosTotal,
      atendimentosPagos: servicos.totalAppointments,
      pctAtendimentos,
      pctProdutos,
      porDia: servicos.revenueByDay,
      porServico: servicos.revenueByService,
      porProduto,
      aReceber,
      aReceberQtd,
    };
  },

  async getProfessionalOperational(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<OperationalReport> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('status, data_hora')
      .eq('clinica_id', clinicaId)
      .eq('profissional_id', profId)
      .gte('data_hora', range.start.toISOString())
      .lte('data_hora', range.end.toISOString());
    if (error) throw error;

    let concluidos = 0;
    let cancelados = 0;
    let ausentes = 0;
    const byDay = new Map<string, number>();
    for (const row of data ?? []) {
      const r: any = row;
      if (r.status === 'concluido') concluidos += 1;
      else if (r.status === 'cancelado') cancelados += 1;
      else if (r.status === 'no_show' || r.status === 'ausente') ausentes += 1;
      const key = isoDay(new Date(r.data_hora));
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
    const total = (data ?? []).length;
    return {
      totalAgendamentos: total,
      concluidos,
      cancelados,
      ausentes,
      noShowRate: total > 0 ? (ausentes / total) * 100 : 0,
      cancelRate: total > 0 ? (cancelados / total) * 100 : 0,
      appointmentsByDay: Array.from(byDay.entries())
        .map(([date, value]) => ({ date, value }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  },

  async getProfessionalPeakTime(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<PeakTimeReport> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('data_hora, valor_total, valor_comissao, status, pago')
      .eq('clinica_id', clinicaId)
      .eq('profissional_id', profId)
      .gte('data_hora', range.start.toISOString())
      .lte('data_hora', range.end.toISOString())
      .neq('status', 'cancelado');
    if (error) throw error;

    const hourMap: Record<number, { count: number; revenue: number }> = {};
    const dayMap: Record<number, { count: number; revenue: number }> = {};
    for (let i = 0; i < 24; i++) hourMap[i] = { count: 0, revenue: 0 };
    for (let i = 0; i < 7; i++) dayMap[i] = { count: 0, revenue: 0 };

    for (const row of data ?? []) {
      const r: any = row;
      const d = new Date(r.data_hora);
      const rev =
        r.status === 'concluido' && r.pago ? Number(r.valor_comissao ?? 0) : 0;
      const h = d.getHours();
      const dow = d.getDay();
      hourMap[h].count += 1;
      hourMap[h].revenue += rev;
      dayMap[dow].count += 1;
      dayMap[dow].revenue += rev;
    }
    return {
      hourlyData: Array.from({ length: 24 }, (_, h) => ({ hour: h, ...hourMap[h] })),
      dailyData: Array.from({ length: 7 }, (_, w) => ({ weekday: w, ...dayMap[w] })),
    };
  },

  async getProfessionalServiceSales(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<ServiceSaleRow[]> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select(
        'valor_total, valor_comissao, servico_id, servico:servicos(id, nome)'
      )
      .eq('clinica_id', clinicaId)
      .eq('profissional_id', profId)
      .eq('pago', true)
      .not('status', 'in', '(cancelado,ausente,no_show)')
      .gte('data_pagamento', range.start.toISOString())
      .lte('data_pagamento', range.end.toISOString());
    if (error) throw error;

    const map = new Map<string, ServiceSaleRow>();
    for (const row of data ?? []) {
      const r: any = row;
      const id = r.servico_id ?? 'unknown';
      const nome = r.servico?.nome ?? 'Outros';
      const existing = map.get(id) ?? {
        servicoId: id,
        servicoNome: nome,
        count: 0,
        totalRevenue: 0,
        totalCommission: 0,
      };
      existing.count += 1;
      existing.totalRevenue += Number(r.valor_total ?? 0);
      existing.totalCommission += Number(r.valor_comissao ?? 0);
      map.set(id, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.totalCommission - a.totalCommission);
  },

  /* ===========================
   *  ADMIN — agregações globais
   * =========================== */

  async getAdminFinancial(clinicaId: string, range: DateRange): Promise<AdminFinancialReport> {
    const [current, previous] = await Promise.all([
      aggregateAdminRevenue(clinicaId, range),
      aggregateAdminRevenue(clinicaId, prevPeriod(range)),
    ]);
    const averageTicket =
      current.totalAppointments > 0 ? current.totalRevenue / current.totalAppointments : 0;
    const revenueGrowth =
      previous.totalRevenue > 0
        ? ((current.totalRevenue - previous.totalRevenue) / previous.totalRevenue) * 100
        : 0;
    return {
      ...current,
      averageTicket,
      previousPeriodRevenue: previous.totalRevenue,
      revenueGrowth,
    };
  },

  async getAdminOperational(clinicaId: string, range: DateRange): Promise<OperationalReport> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('status, data_hora')
      .eq('clinica_id', clinicaId)
      .gte('data_hora', range.start.toISOString())
      .lte('data_hora', range.end.toISOString());
    if (error) throw error;
    let concluidos = 0;
    let cancelados = 0;
    let ausentes = 0;
    const byDay = new Map<string, number>();
    for (const row of data ?? []) {
      const r: any = row;
      if (r.status === 'concluido') concluidos += 1;
      else if (r.status === 'cancelado') cancelados += 1;
      else if (r.status === 'no_show' || r.status === 'ausente') ausentes += 1;
      const key = isoDay(new Date(r.data_hora));
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
    const total = (data ?? []).length;
    return {
      totalAgendamentos: total,
      concluidos,
      cancelados,
      ausentes,
      noShowRate: total > 0 ? (ausentes / total) * 100 : 0,
      cancelRate: total > 0 ? (cancelados / total) * 100 : 0,
      appointmentsByDay: Array.from(byDay.entries())
        .map(([date, value]) => ({ date, value }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  },

  async getAdminPeakTime(clinicaId: string, range: DateRange): Promise<PeakTimeReport> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('data_hora, valor_total, status, pago')
      .eq('clinica_id', clinicaId)
      .gte('data_hora', range.start.toISOString())
      .lte('data_hora', range.end.toISOString())
      .neq('status', 'cancelado');
    if (error) throw error;
    const hourMap: Record<number, { count: number; revenue: number }> = {};
    const dayMap: Record<number, { count: number; revenue: number }> = {};
    for (let i = 0; i < 24; i++) hourMap[i] = { count: 0, revenue: 0 };
    for (let i = 0; i < 7; i++) dayMap[i] = { count: 0, revenue: 0 };
    for (const row of data ?? []) {
      const r: any = row;
      const d = new Date(r.data_hora);
      const rev = r.status === 'concluido' && r.pago ? Number(r.valor_total ?? 0) : 0;
      const h = d.getHours();
      const dow = d.getDay();
      hourMap[h].count += 1;
      hourMap[h].revenue += rev;
      dayMap[dow].count += 1;
      dayMap[dow].revenue += rev;
    }
    return {
      hourlyData: Array.from({ length: 24 }, (_, h) => ({ hour: h, ...hourMap[h] })),
      dailyData: Array.from({ length: 7 }, (_, w) => ({ weekday: w, ...dayMap[w] })),
    };
  },

  async getAdminClientReport(clinicaId: string, range: DateRange): Promise<AdminClientReport> {
    // "Clientes da clínica" = clientes que têm pelo menos 1 agendamento nesta clínica.
    const [agAll, agPeriod, totaisAll] = await Promise.all([
      supabase
        .from('agendamentos')
        .select('cliente_id, status, criado_em')
        .eq('clinica_id', clinicaId),
      supabase
        .from('agendamentos')
        .select('cliente_id, criado_em')
        .eq('clinica_id', clinicaId)
        .gte('criado_em', range.start.toISOString())
        .lte('criado_em', range.end.toISOString()),
      supabase
        .from('agendamentos')
        .select('cliente_id', { count: 'exact', head: false })
        .eq('clinica_id', clinicaId),
    ]);

    // Novos clientes na clínica = primeiros agendamentos dentro do período
    const firstByClient = new Map<string, string>();
    for (const r of agAll.data ?? []) {
      const id = (r as any).cliente_id;
      const ts = (r as any).criado_em as string;
      const cur = firstByClient.get(id);
      if (!cur || ts < cur) firstByClient.set(id, ts);
    }
    const novosIds = new Set<string>();
    firstByClient.forEach((ts, id) => {
      if (ts >= range.start.toISOString() && ts <= range.end.toISOString()) novosIds.add(id);
    });
    const novos = { data: Array.from(novosIds).map((id) => ({ id, criado_em: firstByClient.get(id) })) };
    const recurrentesRaw = { data: (agAll.data ?? []).filter((r: any) => r.status === 'concluido') };

    const newPatients = novos.data.length;
    const totalPatients = new Set((totaisAll.data ?? []).map((r: any) => r.cliente_id)).size;
    void agPeriod;
    const countByClient = new Map<string, number>();
    for (const r of recurrentesRaw.data ?? []) {
      const id = (r as any).cliente_id;
      countByClient.set(id, (countByClient.get(id) ?? 0) + 1);
    }
    const recurringCount = Array.from(countByClient.values()).filter((v) => v >= 2).length;
    const retentionRate = totalPatients > 0 ? (recurringCount / totalPatients) * 100 : 0;

    const byDay = new Map<string, number>();
    for (const r of novos.data ?? []) {
      const d = new Date((r as any).criado_em);
      const key = isoDay(d);
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }

    return {
      totalPatients,
      newPatients,
      recurringCount,
      retentionRate,
      newPatientsByDay: Array.from(byDay.entries())
        .map(([date, value]) => ({ date, value }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  },

  async getAdminServiceSales(clinicaId: string, range: DateRange): Promise<ServiceSaleRow[]> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('valor_total, valor_comissao, servico_id, servico:servicos(id, nome)')
      .eq('clinica_id', clinicaId)
      .eq('pago', true)
      .not('status', 'in', '(cancelado,ausente,no_show)')
      .gte('data_pagamento', range.start.toISOString())
      .lte('data_pagamento', range.end.toISOString());
    if (error) throw error;
    const map = new Map<string, ServiceSaleRow>();
    for (const row of data ?? []) {
      const r: any = row;
      const id = r.servico_id ?? 'unknown';
      const nome = r.servico?.nome ?? 'Outros';
      const existing = map.get(id) ?? {
        servicoId: id,
        servicoNome: nome,
        count: 0,
        totalRevenue: 0,
        totalCommission: 0,
      };
      existing.count += 1;
      existing.totalRevenue += Number(r.valor_total ?? 0);
      existing.totalCommission += Number(r.valor_comissao ?? 0);
      map.set(id, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
  },

  async getAdminProductSales(clinicaId: string, range: DateRange): Promise<ProductSaleRow[]> {
    try {
      const { data, error } = await supabase
        .from('vendas_produtos')
        .select(
          'produto_id, quantidade, valor_total, valor_comissao_bruta, valor_comissao_liquida, criado_em, produtos(id, nome)'
        )
        .eq('clinica_id', clinicaId)
        .gte('criado_em', range.start.toISOString())
        .lte('criado_em', range.end.toISOString());
      if (error) throw error;
      const map = new Map<string, ProductSaleRow>();
      for (const row of data ?? []) {
        const r: any = row;
        const id = r.produto_id ?? 'unknown';
        const nome = r.produtos?.nome ?? 'Outros';
        const existing = map.get(id) ?? {
          produtoId: id,
          produtoNome: nome,
          quantity: 0,
          totalRevenue: 0,
          totalCommission: 0,
        };
        existing.quantity += Number(r.quantidade ?? 0);
        existing.totalRevenue += Number(r.valor_total ?? 0);
        existing.totalCommission += Number(r.valor_comissao_bruta ?? r.valor_comissao_liquida ?? 0);
        map.set(id, existing);
      }
      return Array.from(map.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
    } catch {
      return [];
    }
  },

  /** Comissões agregadas por profissional no período. */
  async getAdminCommissionsByProfessional(
    clinicaId: string,
    range: DateRange,
  ): Promise<CommissionByProfRow[]> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select(
        'valor_total, valor_comissao, profissional_id, profissional:profissional_id(id, nome_completo)'
      )
      .eq('clinica_id', clinicaId)
      .eq('pago', true)
      .not('status', 'in', '(cancelado,ausente,no_show)')
      .gte('data_pagamento', range.start.toISOString())
      .lte('data_pagamento', range.end.toISOString());
    if (error) throw error;
    const map = new Map<string, CommissionByProfRow>();
    for (const row of data ?? []) {
      const r: any = row;
      const id = r.profissional_id ?? 'unknown';
      const nome = r.profissional?.nome_completo ?? 'Outros';
      const existing = map.get(id) ?? {
        profissionalId: id,
        profissionalNome: nome,
        atendimentos: 0,
        faturamento: 0,
        comissao: 0,
      };
      existing.atendimentos += 1;
      existing.faturamento += Number(r.valor_total ?? 0);
      existing.comissao += Number(r.valor_comissao ?? 0);
      map.set(id, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.comissao - a.comissao);
  },

  /** Comissão de ATENDIMENTOS em linhas por profissional + % efetivo (período). */
  async getAdminCommissionLinesAtendimentos(
    clinicaId: string,
    range: DateRange,
  ): Promise<CommissionLineRow[]> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('valor_total, valor_comissao, data_pagamento, profissional_id, profissional:profissional_id(id, nome_completo)')
      .eq('clinica_id', clinicaId)
      .eq('pago', true)
      .not('status', 'in', '(cancelado,ausente,no_show)')
      .gte('data_pagamento', range.start.toISOString())
      .lte('data_pagamento', range.end.toISOString());
    if (error) throw error;
    return buildCommissionLines(
      (data ?? []).map((row: any) => ({
        profId: row.profissional_id ?? 'unknown',
        profNome: row.profissional?.nome_completo ?? 'Sem profissional',
        valor: Number(row.valor_total ?? 0),
        comissao: Number(row.valor_comissao ?? 0),
        data: row.data_pagamento ?? range.start.toISOString(),
        qtd: 1,
      })),
    );
  },

  /** Comissão de PRODUTOS em linhas por profissional + % efetivo (período). */
  async getAdminCommissionLinesProdutos(
    clinicaId: string,
    range: DateRange,
  ): Promise<CommissionLineRow[]> {
    try {
      const { data, error } = await supabase
        .from('vendas_produtos')
        .select('quantidade, valor_total, valor_comissao_bruta, criado_em, profissional_id, profissional:profissional_id(id, nome_completo)')
        .eq('clinica_id', clinicaId)
        .not('profissional_id', 'is', null)
        .gte('criado_em', range.start.toISOString())
        .lte('criado_em', range.end.toISOString());
      if (error) throw error;
      return buildCommissionLines(
        (data ?? []).map((row: any) => ({
          profId: row.profissional_id ?? 'unknown',
          profNome: row.profissional?.nome_completo ?? 'Sem profissional',
          valor: Number(row.valor_total ?? 0),
          comissao: Number(row.valor_comissao_bruta ?? 0),
          data: row.criado_em ?? range.start.toISOString(),
          qtd: Number(row.quantidade ?? 1),
        })),
      );
    } catch {
      return [];
    }
  },

  async getProfessionalProductSales(
    clinicaId: string,
    profId: string,
    range: DateRange,
  ): Promise<ProductSaleRow[]> {
    try {
      const { data, error } = await supabase
        .from('vendas_produtos')
        .select(
          'produto_id, quantidade, valor_total, valor_comissao_bruta, valor_comissao_liquida, criado_em, produtos(id, nome)'
        )
        .eq('clinica_id', clinicaId)
        .eq('profissional_id', profId)
        .gte('criado_em', range.start.toISOString())
        .lte('criado_em', range.end.toISOString());
      if (error) throw error;

      const map = new Map<string, ProductSaleRow>();
      for (const row of data ?? []) {
        const r: any = row;
        const id = r.produto_id ?? 'unknown';
        const nome = r.produtos?.nome ?? 'Outros';
        const existing = map.get(id) ?? {
          produtoId: id,
          produtoNome: nome,
          quantity: 0,
          totalRevenue: 0,
          totalCommission: 0,
        };
        existing.quantity += Number(r.quantidade ?? 0);
        existing.totalRevenue += Number(r.valor_total ?? 0);
        existing.totalCommission += Number(r.valor_comissao_bruta ?? r.valor_comissao_liquida ?? 0);
        map.set(id, existing);
      }
      return Array.from(map.values()).sort((a, b) => b.totalCommission - a.totalCommission);
    } catch {
      // tabela pode não existir — retorna lista vazia
      return [];
    }
  },
};
