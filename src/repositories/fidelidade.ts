import { supabase } from '@/lib/supabase';
import type { Tables, TablesInsert } from '@/types/database';
import { t } from '@/i18n';
import type {
  FidelidadeConfigModel,
  FidelidadeRecompensaTipo,
  FidelidadeRecompensaModel,
  FidelidadeResgateResultado,
  FidelidadeTransacaoModel,
} from '@/types/models';

const mapConfig = (row: Tables<'fidelidade_config'> | null, clinicaId: string): FidelidadeConfigModel => ({
  clinicaId: row?.clinica_id ?? clinicaId,
  ativo: row?.ativo ?? false,
  pontosPorReal: Number(row?.pontos_por_real ?? 0),
  pontosPorAtendimento: Number(row?.pontos_por_atendimento ?? 0),
  incluiProdutos: row?.inclui_produtos ?? false,
  incluiPacotes: row?.inclui_pacotes ?? false,
});

const mapReward = (row: Tables<'fidelidade_recompensas'>): FidelidadeRecompensaModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  titulo: row.titulo,
  descricao: row.descricao ?? null,
  pontosCusto: Number(row.pontos_custo ?? 0),
  tipo: row.tipo as FidelidadeRecompensaTipo,
  valor: row.valor != null ? Number(row.valor) : null,
  servicoId: row.servico_id ?? null,
  produtoId: row.produto_id ?? null,
  ativo: row.ativo ?? true,
  ordem: Number(row.ordem ?? 0),
});

const mapTrans = (row: Tables<'fidelidade_transacoes'>): FidelidadeTransacaoModel => ({
  id: row.id,
  pontos: Number(row.pontos ?? 0),
  tipo: row.tipo as FidelidadeTransacaoModel['tipo'],
  origem: row.origem,
  descricao: row.descricao ?? null,
  criadoEm: row.criado_em,
});

export const fidelidadeRepo = {
  /** Config da clínica (com defaults quando ainda não existe). */
  async getConfig(clinicaId: string): Promise<FidelidadeConfigModel> {
    const { data, error } = await supabase
      .from('fidelidade_config')
      .select('*')
      .eq('clinica_id', clinicaId)
      .maybeSingle();
    if (error) throw error;
    return mapConfig(data, clinicaId);
  },

  async saveConfig(clinicaId: string, cfg: Omit<FidelidadeConfigModel, 'clinicaId'>): Promise<void> {
    const { error } = await supabase.from('fidelidade_config').upsert(
      {
        clinica_id: clinicaId,
        ativo: cfg.ativo,
        pontos_por_real: cfg.pontosPorReal,
        pontos_por_atendimento: cfg.pontosPorAtendimento,
        inclui_produtos: cfg.incluiProdutos,
        inclui_pacotes: cfg.incluiPacotes,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: 'clinica_id' }
    );
    if (error) throw error;
  },

  async listRewards(clinicaId: string): Promise<FidelidadeRecompensaModel[]> {
    const { data, error } = await supabase
      .from('fidelidade_recompensas')
      .select('*')
      .eq('clinica_id', clinicaId)
      .order('ordem');
    if (error) throw error;
    return (data ?? []).map(mapReward);
  },

  async listActiveRewards(clinicaId: string): Promise<FidelidadeRecompensaModel[]> {
    const { data, error } = await supabase
      .from('fidelidade_recompensas')
      .select('*')
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('ordem');
    if (error) throw error;
    return (data ?? []).map(mapReward);
  },

  /** Recompensas ativas de várias clínicas numa consulta só, agrupadas por clínica. */
  async listActiveRewardsByClinicas(clinicaIds: string[]): Promise<Record<string, FidelidadeRecompensaModel[]>> {
    const out: Record<string, FidelidadeRecompensaModel[]> = {};
    clinicaIds.forEach((id) => (out[id] = []));
    if (clinicaIds.length === 0) return out;
    const { data, error } = await supabase
      .from('fidelidade_recompensas')
      .select('*')
      .in('clinica_id', clinicaIds)
      .eq('ativo', true)
      .order('ordem');
    if (error) throw error;
    for (const row of data ?? []) (out[row.clinica_id] ??= []).push(mapReward(row));
    return out;
  },

  async upsertReward(clinicaId: string, input: Partial<FidelidadeRecompensaModel>): Promise<void> {
    const payload: Partial<TablesInsert<'fidelidade_recompensas'>> = {
      id: input.id,
      titulo: input.titulo,
      descricao: input.descricao ?? null,
      pontos_custo: input.pontosCusto ?? 0,
      tipo: input.tipo,
      valor: input.valor ?? null,
      servico_id: input.servicoId ?? null,
      produto_id: input.produtoId ?? null,
      ativo: input.ativo ?? true,
      ordem: input.ordem ?? 0,
      atualizado_em: new Date().toISOString(),
    };
    if (!input.id) payload.clinica_id = clinicaId;
    const { error } = await supabase
      .from('fidelidade_recompensas')
      .upsert(payload as TablesInsert<'fidelidade_recompensas'>);
    if (error) throw error;
  },

  async removeReward(id: string): Promise<void> {
    const { error } = await supabase.from('fidelidade_recompensas').delete().eq('id', id);
    if (error) throw error;
  },

  /** Saldo de pontos do cliente naquela clínica. */
  async getSaldo(clinicaId: string, clienteId: string): Promise<number> {
    const { data, error } = await supabase
      .from('v_fidelidade_saldos')
      .select('saldo')
      .eq('clinica_id', clinicaId)
      .eq('cliente_id', clienteId)
      .maybeSingle();
    if (error) throw error;
    return Number(data?.saldo ?? 0);
  },

  async listTransacoes(clinicaId: string, clienteId: string): Promise<FidelidadeTransacaoModel[]> {
    const { data, error } = await supabase
      .from('fidelidade_transacoes')
      .select('*')
      .eq('clinica_id', clinicaId)
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapTrans);
  },

  /** Recompensas que o cliente PODE resgatar agora (custo ≤ saldo) + o saldo. */
  async listRedeemable(
    clinicaId: string,
    clienteId: string
  ): Promise<{ saldo: number; rewards: FidelidadeRecompensaModel[] }> {
    const [saldo, rewards] = await Promise.all([
      this.getSaldo(clinicaId, clienteId),
      this.listActiveRewards(clinicaId),
    ]);
    return { saldo, rewards: rewards.filter((r) => r.pontosCusto <= saldo) };
  },

  /** Resgata uma recompensa (RPC). Retorna o benefício para a UI aplicar. */
  async resgatar(
    clinicaId: string,
    clienteId: string,
    recompensaId: string,
    agendamentoId?: string | null
  ): Promise<FidelidadeResgateResultado> {
    const { data, error } = await supabase.rpc('fidelidade_resgatar', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
      p_recompensa: recompensaId,
      p_agendamento: agendamentoId ?? undefined,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return {
      tipo: row.tipo as FidelidadeRecompensaTipo,
      valor: row.valor != null ? Number(row.valor) : null,
      servicoId: row.servico_id ?? null,
      produtoId: row.produto_id ?? null,
      titulo: row.titulo,
      pontosCusto: Number(row.pontos_custo ?? 0),
    };
  },

  /**
   * Desfaz o resgate do agendamento ainda não pago (pontos de volta, desconto
   * fora). Chamado quando a cobrança falha. `false` quando não havia resgate.
   */
  async desfazerResgate(agendamentoId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('fidelidade_desfazer_resgate', {
      p_agendamento: agendamentoId,
    });
    if (error) throw error;
    return data === true;
  },

  /** Saldos do cliente em todas as clínicas onde tem pontos (com nome da clínica). */
  async listClienteSaldos(
    clienteId: string
  ): Promise<{ clinicaId: string; clinicaNome: string; saldo: number }[]> {
    const { data, error } = await supabase
      .from('v_fidelidade_saldos')
      .select('clinica_id, saldo')
      .eq('cliente_id', clienteId);
    if (error) throw error;
    const rows = (data ?? []).flatMap((r) =>
      r.clinica_id && Number(r.saldo) !== 0 ? [{ clinica_id: r.clinica_id, saldo: r.saldo }] : [],
    );
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.clinica_id);
    const { data: clinicas } = await supabase
      .from('clinicas')
      .select('id, nome_comercial')
      .in('id', ids);
    const nameById = new Map((clinicas ?? []).map((c) => [c.id, c.nome_comercial]));
    return rows
      .map((r) => ({
        clinicaId: r.clinica_id,
        clinicaNome: nameById.get(r.clinica_id) ?? t('common.clinica'),
        saldo: Number(r.saldo ?? 0),
      }))
      .sort((a, b) => b.saldo - a.saldo);
  },

  /** Extrato recente do cliente (todas as clínicas). */
  async listTransacoesCliente(clienteId: string, limit = 50): Promise<FidelidadeTransacaoModel[]> {
    const { data, error } = await supabase
      .from('fidelidade_transacoes')
      .select('*')
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map(mapTrans);
  },

  /** Ajuste manual de pontos (admin). */
  async ajustar(clinicaId: string, clienteId: string, pontos: number, motivo?: string): Promise<void> {
    const { error } = await supabase.rpc('fidelidade_ajustar', {
      p_clinica: clinicaId,
      p_cliente: clienteId,
      p_pontos: pontos,
      p_motivo: motivo,
    });
    if (error) throw error;
  },
};
