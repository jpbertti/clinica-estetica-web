import { supabase } from '@/lib/supabase';
import type { SuperAdminClienteRow, SuperAdminDashboard } from '@/types/models';

/** Métricas da plataforma para o super admin (RPC SECURITY DEFINER). */
export const superAdminRepo = {
  /** Lista todos os clientes cadastrados na plataforma (+ agregados de uso). */
  async listClientes(busca?: string | null): Promise<SuperAdminClienteRow[]> {
    const { data, error } = await supabase.rpc('super_admin_clientes', {
      p_busca: busca ?? undefined,
    });
    if (error) throw error;
    return ((data ?? []) as any[]).map((c) => ({
      id: c.id,
      nome: c.nome_completo ?? '',
      email: c.email ?? '',
      telefone: c.telefone ?? null,
      cpf: c.cpf ?? null,
      ativo: !!c.ativo,
      avatarUrl: c.avatar_url ?? null,
      criadoEm: c.criado_em,
      ultimoLogin: c.ultimo_login ?? null,
      totalAgendamentos: Number(c.total_agendamentos ?? 0),
      clinicasDistintas: Number(c.clinicas_distintas ?? 0),
      ultimoAgendamento: c.ultimo_agendamento ?? null,
      totalGasto: Number(c.total_gasto ?? 0),
    }));
  },

  async getDashboard(desde?: string | null): Promise<SuperAdminDashboard> {
    const { data, error } = await supabase.rpc('super_admin_dashboard', { p_desde: desde ?? undefined });
    if (error) throw error;
    const d = (data ?? {}) as any;
    const k = d.kpis ?? {};
    const a = k.assinaturas ?? {};
    return {
      kpis: {
        clinicasTotal: Number(k.clinicas_total ?? 0),
        clinicasAtivas: Number(k.clinicas_ativas ?? 0),
        clientesTotal: Number(k.clientes_total ?? 0),
        profissionaisTotal: Number(k.profissionais_total ?? 0),
        adminsTotal: Number(k.admins_total ?? 0),
        mrr: Number(k.mrr ?? 0),
        faturamentoPeriodo: Number(k.faturamento_periodo ?? 0),
        inadimplentesValor: Number(k.inadimplentes_valor ?? 0),
        assinaturas: {
          trial: Number(a.trial ?? 0),
          ativa: Number(a.ativa ?? 0),
          inadimplente: Number(a.inadimplente ?? 0),
          cancelada: Number(a.cancelada ?? 0),
          expirada: Number(a.expirada ?? 0),
        },
      },
      serie: (d.serie ?? []).map((s: any) => ({
        mes: String(s.mes),
        novasClinicas: Number(s.novas_clinicas ?? 0),
        faturamento: Number(s.faturamento ?? 0),
      })),
      clinicas: (d.clinicas ?? []).map((c: any) => ({
        id: c.id,
        nome: c.nome,
        ativo: !!c.ativo,
        plano: c.plano ?? null,
        status: c.status ?? null,
        ciclo: c.ciclo ?? null,
        trialAte: c.trial_ate ?? null,
        proximoVencimento: c.proximo_vencimento ?? null,
        valorMensal: Number(c.valor_mensal ?? 0),
        faturamento: Number(c.faturamento ?? 0),
        profissionais: Number(c.profissionais ?? 0),
        clientes: Number(c.clientes ?? 0),
      })),
    };
  },
};
