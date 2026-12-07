import { supabase } from '@/lib/supabase';
import type { Json, Tables } from '@/types/database';

export interface DashboardStats {
  /** Faturamento total no período = procedimentos + produtos. */
  faturamento: number;
  faturamentoProcedimentos: number;
  faturamentoProdutos: number;
  /** Agendamentos do período (qualquer status), por data_hora. */
  totalAtendimentos: number;
  /** Distintos de clientes da clínica (base, todo o histórico). */
  totalClientes: number;
  /** Procedimentos concluídos no período. */
  totalProcedimentos: number;
  /** Avaliações no período. */
  totalAvaliacoes: number;
  confirmados: number;
  cancelados: number;
  noShow: number;
  lembretesEnviados: number;
  lembretesNaoEnviados: number;
}

export interface DashboardAtividade {
  id: string;
  tipo: string; // 'agendamento' | 'cliente' | 'configuracao' | 'reagendamento' | ...
  titulo: string;
  descricao: string;
  criadoEm: string; // ISO
  isLida: boolean;
  metadata?: Record<string, unknown> | null;
  actorName?: string | null;
}

const parseMetadata = (raw: unknown): Record<string, unknown> | null => {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  return null;
};

const mapActivity = (
  row: Tables<'dashboard_atividades'> & { actor?: { nome_completo: string } | null },
): DashboardAtividade => ({
  id: row.id,
  tipo: row.tipo,
  titulo: row.titulo,
  descricao: row.descricao ?? '',
  criadoEm: row.criado_em,
  isLida: row.is_lida ?? false,
  metadata: parseMetadata(row.metadata),
  actorName: row.actor?.nome_completo ?? null,
});

/**
 * Para tipos 'agendamento'/'confirmacao'/'reagendamento': se o metadata trouxer
 * `data_hora`/`duracao_minutos`/`cliente`/`profissional`/`procedimento`, reescreve
 * a descrição em horário local com intervalo. Caso contrário, retorna `descricao`
 * direto. Mesma lógica do `DashboardAtividade.displayDescription` do Flutter.
 */
/** Os gatilhos do banco gravam "R$ 89.00"; na tela o valor sai no formato brasileiro. */
const dinheiroBR = (s: string | null | undefined) =>
  (s ?? '').replace(/R\$\s?(\d+(?:\.\d{1,2})?)(?![\d,]|\.\d)/g, (_, n) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(n)),
  );

export function activityDisplayDescription(a: DashboardAtividade): string {
  return dinheiroBR(descricaoBase(a));
}

function descricaoBase(a: DashboardAtividade): string {
  if (!a.metadata) return a.descricao;
  const tipo = a.tipo;
  if (tipo !== 'agendamento' && tipo !== 'confirmacao' && tipo !== 'reagendamento') {
    return a.descricao;
  }
  try {
    const dh = a.metadata['data_hora'];
    const dur = Number(a.metadata['duracao_minutos']);
    if (!dh || !dur) return a.descricao;
    const start = new Date(String(dh));
    const end = new Date(start.getTime() + dur * 60_000);
    const fmtTime = (d: Date) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const dia = `${String(start.getDate()).padStart(2, '0')}/${String(start.getMonth() + 1).padStart(2, '0')}`;
    const interval = `${fmtTime(start)} - ${fmtTime(end)}`;
    const cliente = a.metadata['cliente'] ?? 'Cliente';
    const prof = a.metadata['profissional'] ?? 'Profissional';
    const proc = a.metadata['procedimento'] ?? 'Procedimento';
    if (tipo === 'agendamento') {
      return `Novo agendamento: ${proc} com ${prof} às ${interval} no dia ${dia}.`;
    }
    if (tipo === 'confirmacao') {
      return `${cliente} confirmou ${proc} com ${prof} para ${interval} no dia ${dia}.`;
    }
  } catch (e) {
    console.warn('activityDisplayDescription erro:', e);
  }
  return a.descricao;
}

export const dashboardRepo = {
  /**
   * Estatísticas para um intervalo, ESCOPADAS por clínica.
   * Faturamento = soma de agendamentos concluídos/confirmados + vendas via
   * `contas` (categoria `venda_produto`).
   */
  async getStats(clinicaId: string, start: Date, end: Date): Promise<DashboardStats> {
    const startIso = start.toISOString();
    const endIso = end.toISOString();

    const [agAg, contas, agPeriodo, clientesRows, avaliacoes, lembretes] = await Promise.all([
      // Faturamento de procedimentos = atendimentos pagos no período. Filtra
      // por `data_pagamento` (entrada real de caixa) e por `pago=true`.
      supabase
        .from('agendamentos')
        .select('valor_total')
        .eq('clinica_id', clinicaId)
        .eq('pago', true)
        .not('status', 'in', '(cancelado,ausente,no_show)')
        .gte('data_pagamento', startIso)
        .lte('data_pagamento', endIso),
      // Faturamento de produtos (vendas registradas em `contas`).
      supabase
        .from('contas')
        .select('valor')
        .eq('clinica_id', clinicaId)
        .eq('categoria', 'venda_produto')
        .gte('data_pagamento', startIso)
        .lte('data_pagamento', endIso),
      // Agendamentos do período (por data_hora) — tabula status em memória.
      supabase
        .from('agendamentos')
        .select('status')
        .eq('clinica_id', clinicaId)
        .gte('data_hora', startIso)
        .lte('data_hora', endIso),
      // Base de clientes da clínica: DISTINTOS por cliente (todo o histórico).
      supabase
        .from('agendamentos')
        .select('cliente_id')
        .eq('clinica_id', clinicaId),
      // Avaliações no período.
      supabase
        .from('avaliacoes')
        .select('id', { count: 'exact', head: true })
        .eq('clinica_id', clinicaId)
        .gte('criado_em', startIso)
        .lte('criado_em', endIso),
      // Lembretes (WhatsApp) disparados no período.
      supabase
        .from('lembretes_log')
        .select('status')
        .eq('clinica_id', clinicaId)
        .gte('criado_em', startIso)
        .lte('criado_em', endIso),
    ]);

    const fatProc = (agAg.data ?? []).reduce(
      (acc: number, r) => acc + Number(r.valor_total ?? 0),
      0
    );
    const fatProd = (contas.data ?? []).reduce(
      (acc: number, r) => acc + Number(r.valor ?? 0),
      0
    );

    // Tabula status dos agendamentos do período.
    let concluidos = 0, confirmados = 0, cancelados = 0, noShow = 0;
    for (const r of agPeriodo.data ?? []) {
      switch (r.status) {
        case 'concluido': concluidos += 1; break;
        case 'confirmado': confirmados += 1; break;
        case 'cancelado': cancelados += 1; break;
        case 'no_show':
        case 'ausente': noShow += 1; break;
      }
    }

    const totalClientes = new Set(
      (clientesRows.data ?? []).map((r) => r.cliente_id).filter(Boolean)
    ).size;

    // Lembretes: enviado/simulado contam como enviados; falha/sem_telefone, não.
    let lembretesEnviados = 0, lembretesNaoEnviados = 0;
    for (const r of lembretes.data ?? []) {
      const s = r.status;
      if (s === 'enviado' || s === 'simulado') lembretesEnviados += 1;
      else lembretesNaoEnviados += 1;
    }

    return {
      faturamento: fatProc + fatProd,
      faturamentoProcedimentos: fatProc,
      faturamentoProdutos: fatProd,
      totalAtendimentos: (agPeriodo.data ?? []).length,
      totalClientes,
      totalProcedimentos: concluidos,
      totalAvaliacoes: avaliacoes.count ?? 0,
      confirmados,
      cancelados,
      noShow,
      lembretesEnviados,
      lembretesNaoEnviados,
    };
  },

  /* ===========================
   *  Drill-down dos cards do dashboard
   * =========================== */

  /** Agendamentos do período. `byPayment` filtra pagos por data_pagamento;
   *  caso contrário filtra por data_hora e (opcional) lista de status. */
  async listAgendamentos(
    clinicaId: string,
    start: Date,
    end: Date,
    opts: { statuses?: string[]; byPayment?: boolean } = {},
  ) {
    let q = supabase
      .from('agendamentos')
      .select(
        'id, data_hora, data_pagamento, status, valor_total, pago, cliente:perfis!cliente_id(nome_completo, telefone), servico:servicos(nome), profissional:perfis!profissional_id(nome_completo)',
      )
      .eq('clinica_id', clinicaId);
    if (opts.byPayment) {
      q = q
        .eq('pago', true)
        .not('status', 'in', '(cancelado,ausente,no_show)')
        .gte('data_pagamento', start.toISOString())
        .lte('data_pagamento', end.toISOString())
        .order('data_pagamento', { ascending: false });
    } else {
      q = q
        .gte('data_hora', start.toISOString())
        .lte('data_hora', end.toISOString())
        .order('data_hora', { ascending: false });
      if (opts.statuses && opts.statuses.length) q = q.in('status', opts.statuses);
    }
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  },

  /** Base de clientes (distintos) com agendamento na clínica. */
  async listClientesBase(clinicaId: string) {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('cliente_id, cliente:perfis!cliente_id(nome_completo, telefone, email)')
      .eq('clinica_id', clinicaId);
    if (error) throw error;
    const seen = new Map<string, (typeof data)[number]['cliente']>();
    for (const r of data ?? []) {
      const id = r.cliente_id;
      if (id && !seen.has(id)) seen.set(id, r.cliente);
    }
    return Array.from(seen.entries()).map(([id, c]) => ({ id, ...(c ?? {}) }));
  },

  /** Avaliações do período. */
  async listAvaliacoes(clinicaId: string, start: Date, end: Date) {
    const { data, error } = await supabase
      .from('avaliacoes')
      .select(
        'id, nota, comentario, criado_em, cliente:perfis!cliente_id(nome_completo), profissional:perfis!profissional_id(nome_completo), agendamentos:agendamento_id(data_hora, servicos(nome))',
      )
      .eq('clinica_id', clinicaId)
      .gte('criado_em', start.toISOString())
      .lte('criado_em', end.toISOString())
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return data ?? [];
  },

  /** Lembretes (WhatsApp) do período. `enviados` filtra enviado/simulado×falha. */
  async listLembretes(clinicaId: string, start: Date, end: Date, enviados?: boolean) {
    const { data, error } = await supabase
      .from('lembretes_log')
      .select(
        'id, status, telefone, criado_em, erro, agendamento:agendamento_id(data_hora, cliente:perfis!cliente_id(nome_completo), servicos(nome))',
      )
      .eq('clinica_id', clinicaId)
      .gte('criado_em', start.toISOString())
      .lte('criado_em', end.toISOString())
      .order('criado_em', { ascending: false });
    if (error) throw error;
    const rows = data ?? [];
    if (enviados === undefined) return rows;
    return rows.filter((r) => {
      const ok = r.status === 'enviado' || r.status === 'simulado';
      return enviados ? ok : !ok;
    });
  },

  /** Vendas de produtos do período (entradas em `contas`). */
  async listVendasProdutos(clinicaId: string, start: Date, end: Date) {
    const { data, error } = await supabase
      .from('contas')
      .select('id, titulo, descricao, valor, data_pagamento, forma_pagamento, cliente:perfis!cliente_id(nome_completo)')
      .eq('clinica_id', clinicaId)
      .eq('categoria', 'venda_produto')
      .gte('data_pagamento', start.toISOString())
      .lte('data_pagamento', end.toISOString())
      .order('data_pagamento', { ascending: false });
    if (error) throw error;
    return data ?? [];
  },

  async getRecentAppointments(clinicaId: string, limit = 5) {
    const { data, error } = await supabase
      .from('agendamentos')
      .select(`
        id, data_hora, status,
        cliente:perfis!cliente_id( nome_completo ),
        servico:servicos ( nome, preco )
      `)
      .eq('clinica_id', clinicaId)
      .order('data_hora', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return data ?? [];
  },

  async getRecentActivities(clinicaId: string, limit = 5): Promise<DashboardAtividade[]> {
    const { data, error } = await supabase
      .from('dashboard_atividades')
      .select('*, actor:perfis(nome_completo)')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map(mapActivity);
  },

  async getAllActivities(
    clinicaId: string,
    filters?: {
      start?: Date;
      end?: Date;
      userId?: string;
      tipo?: string;
      newestFirst?: boolean;
      /** Quantas trazer (a tela pede mais com "Mostrar mais"). */
      limite?: number;
    },
  ): Promise<DashboardAtividade[]> {
    let q = supabase
      .from('dashboard_atividades')
      .select('*, actor:perfis(nome_completo)')
      .eq('clinica_id', clinicaId);
    if (filters?.start) q = q.gte('criado_em', filters.start.toISOString());
    if (filters?.end) q = q.lte('criado_em', filters.end.toISOString());
    if (filters?.userId) q = q.eq('user_id', filters.userId);
    if (filters?.tipo) q = q.eq('tipo', filters.tipo);
    const { data, error } = await q
      .order('criado_em', { ascending: !(filters?.newestFirst ?? true) })
      .limit(filters?.limite ?? 100);
    if (error) throw error;
    return (data ?? []).map(mapActivity);
  },

  async getActivityById(id: string): Promise<DashboardAtividade | null> {
    const { data, error } = await supabase
      .from('dashboard_atividades')
      .select('*, actor:perfis(nome_completo)')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapActivity(data) : null;
  },

  async markActivityRead(id: string) {
    const { error } = await supabase
      .from('dashboard_atividades')
      .update({ is_lida: true })
      .eq('id', id);
    if (error) throw error;
  },

  async markAllActivitiesRead(clinicaId: string) {
    const { error } = await supabase
      .from('dashboard_atividades')
      .update({ is_lida: true })
      .eq('clinica_id', clinicaId)
      .eq('is_lida', false);
    if (error) throw error;
  },

  async countUnreadActivities(clinicaId: string): Promise<number> {
    const { count, error } = await supabase
      .from('dashboard_atividades')
      .select('id', { count: 'exact', head: true })
      .eq('clinica_id', clinicaId)
      .eq('is_lida', false);
    if (error) return 0;
    return count ?? 0;
  },

  async logActivity(input: {
    clinicaId: string;
    tipo: string;
    titulo: string;
    descricao: string;
    userId?: string;
    metadata?: Record<string, Json>;
  }) {
    try {
      // O servidor grava em nome de quem chamou (input.userId é ignorado).
      await supabase.rpc('registrar_atividade', {
        p_clinica: input.clinicaId,
        p_tipo: input.tipo,
        p_titulo: input.titulo,
        p_descricao: input.descricao,
        p_metadata: input.metadata ?? {},
      });
    } catch (e) {
      console.warn('Falha ao logar atividade dashboard:', e);
    }
  },

  /** Membros (admin/profissional) de UMA clínica. */
  async getClinicMembers(
    clinicaId: string,
  ): Promise<{ id: string; nome_completo: string; tipo: string; email: string }[]> {
    const { data, error } = await supabase
      .from('profissional_clinicas')
      .select('profissional:perfis!profissional_id(id, nome_completo, tipo, email)')
      .eq('clinica_id', clinicaId)
      .eq('ativo', true);
    if (error) return [];
    return (data ?? []).flatMap((r) => (r.profissional ? [r.profissional] : []));
  },
};
