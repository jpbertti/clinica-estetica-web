import { supabase } from '@/lib/supabase';
import type { AssinaturaStatus, CicloCobranca, SuperAdminClienteRow, SuperAdminDashboard } from '@/types/models';

type Num = number | string | null | undefined;

/** Linha do JSON devolvido pela RPC `super_admin_clientes`. */
interface ClienteBruto {
  id: string;
  nome_completo?: string | null;
  email?: string | null;
  telefone?: string | null;
  cpf?: string | null;
  ativo?: boolean | null;
  avatar_url?: string | null;
  criado_em: string;
  ultimo_login?: string | null;
  total_agendamentos?: Num;
  clinicas_distintas?: Num;
  ultimo_agendamento?: string | null;
  total_gasto?: Num;
}

/** JSON devolvido pela RPC `super_admin_dashboard`. */
interface DashboardBruto {
  kpis?: {
    clinicas_total?: Num;
    clinicas_ativas?: Num;
    clientes_total?: Num;
    profissionais_total?: Num;
    admins_total?: Num;
    mrr?: Num;
    faturamento_periodo?: Num;
    inadimplentes_valor?: Num;
    assinaturas?: Partial<Record<AssinaturaStatus, Num>>;
  };
  serie?: { mes: string; novas_clinicas?: Num; faturamento?: Num }[];
  clinicas?: {
    id: string;
    nome: string;
    ativo?: boolean | null;
    plano?: string | null;
    status?: AssinaturaStatus | null;
    ciclo?: CicloCobranca | null;
    trial_ate?: string | null;
    proximo_vencimento?: string | null;
    valor_mensal?: Num;
    faturamento?: Num;
    profissionais?: Num;
    clientes?: Num;
  }[];
}

/** Métricas da plataforma para o super admin (RPC SECURITY DEFINER). */
export const superAdminRepo = {
  /** Lista todos os clientes cadastrados na plataforma (+ agregados de uso). */
  async listClientes(busca?: string | null): Promise<SuperAdminClienteRow[]> {
    const { data, error } = await supabase.rpc('super_admin_clientes', {
      p_busca: busca ?? undefined,
    });
    if (error) throw error;
    return ((data ?? []) as unknown as ClienteBruto[]).map((c) => ({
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
    const d = (data ?? {}) as unknown as DashboardBruto;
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
      serie: (d.serie ?? []).map((s) => ({
        mes: String(s.mes),
        novasClinicas: Number(s.novas_clinicas ?? 0),
        faturamento: Number(s.faturamento ?? 0),
      })),
      clinicas: (d.clinicas ?? []).map((c) => ({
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
