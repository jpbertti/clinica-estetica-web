import { supabase } from '@/lib/supabase';

export interface DashboardStats {
  faturamento: number;
  totalAtendimentos: number;
  totalClientes: number;
  totalProcedimentos: number;
  totalAvaliacoes: number;
}

export interface DashboardAtividade {
  id: string;
  tipo: string; // 'agendamento' | 'cliente' | 'configuracao' | 'reagendamento' | ...
  titulo: string;
  descricao: string;
  criadoEm: string; // ISO
  isLida: boolean;
  metadata?: Record<string, any> | null;
  actorName?: string | null;
}

const parseMetadata = (raw: any): Record<string, any> | null => {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  if (typeof raw === 'object') return raw as Record<string, any>;
  return null;
};

const mapActivity = (row: any): DashboardAtividade => ({
  id: row.id,
  tipo: row.tipo,
  titulo: row.titulo,
  descricao: row.descricao,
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
export function activityDisplayDescription(a: DashboardAtividade): string {
  if (!a.metadata) return a.descricao;
  const tipo = a.tipo;
  if (tipo !== 'agendamento' && tipo !== 'confirmacao' && tipo !== 'reagendamento') {
    return a.descricao;
  }
  try {
    const dh = a.metadata['data_hora'];
    const dur = Number(a.metadata['duracao_minutos']);
    if (!dh || !dur) return a.descricao;
    const start = new Date(dh);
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

    const [agAg, contas, allAg, clientes, concluidos, avaliacoes] = await Promise.all([
      // Faturamento de agendamentos = atendimentos pagos no período. Filtra
      // por `data_pagamento` (não por `data_hora`) pra refletir entrada real
      // de caixa, e por `pago=true` (não exige status='concluido', já que o
      // botão "Lançar pagamento" pode marcar pago sem concluir).
      supabase
        .from('agendamentos')
        .select('valor_total')
        .eq('clinica_id', clinicaId)
        .eq('pago', true)
        .not('status', 'in', '(cancelado,ausente,no_show)')
        .gte('data_pagamento', startIso)
        .lte('data_pagamento', endIso),
      supabase
        .from('contas')
        .select('valor')
        .eq('clinica_id', clinicaId)
        .eq('categoria', 'venda_produto')
        .gte('data_pagamento', startIso)
        .lte('data_pagamento', endIso),
      supabase
        .from('agendamentos')
        .select('id', { count: 'exact', head: true })
        .eq('clinica_id', clinicaId)
        .gte('data_hora', startIso)
        .lte('data_hora', endIso),
      // Contagem de clientes UNIQ na clínica (que tenham pelo menos 1 agendamento).
      supabase
        .from('agendamentos')
        .select('cliente_id', { count: 'exact', head: true })
        .eq('clinica_id', clinicaId),
      supabase
        .from('agendamentos')
        .select('id', { count: 'exact', head: true })
        .eq('clinica_id', clinicaId)
        .eq('status', 'concluido')
        .gte('data_hora', startIso)
        .lte('data_hora', endIso),
      supabase
        .from('avaliacoes')
        .select('id', { count: 'exact', head: true })
        .eq('clinica_id', clinicaId),
    ]);

    const fatAg = (agAg.data ?? []).reduce(
      (acc: number, r: any) => acc + Number(r.valor_total ?? 0),
      0
    );
    const fatProd = (contas.data ?? []).reduce(
      (acc: number, r: any) => acc + Number(r.valor ?? 0),
      0
    );

    return {
      faturamento: fatAg + fatProd,
      totalAtendimentos: allAg.count ?? 0,
      totalClientes: clientes.count ?? 0,
      totalProcedimentos: concluidos.count ?? 0,
      totalAvaliacoes: avaliacoes.count ?? 0,
    };
  },

  async getRecentAppointments(clinicaId: string, limit = 5) {
    const { data, error } = await supabase
      .from('agendamentos')
      .select(`
        id, data_hora, status,
        cliente:cliente_id ( nome_completo ),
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
    const { data, error } = await q.order('criado_em', {
      ascending: !(filters?.newestFirst ?? true),
    });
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
    metadata?: Record<string, any>;
  }) {
    try {
      await supabase.rpc('registrar_atividade_dashboard', {
        p_clinica: input.clinicaId,
        p_tipo: input.tipo,
        p_titulo: input.titulo,
        p_descricao: input.descricao,
        p_metadata: input.metadata ?? {},
        p_user_id: input.userId ?? null,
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
      .select('profissional:profissional_id(id, nome_completo, tipo, email)')
      .eq('clinica_id', clinicaId)
      .eq('ativo', true);
    if (error) return [];
    return (data ?? [])
      .map((r: any) => r.profissional)
      .filter(Boolean) as any[];
  },
};
