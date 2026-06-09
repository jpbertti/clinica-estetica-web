import { supabase } from '@/lib/supabase';
import type { AssinaturaModel, AssinaturaStatus, PlanoModel } from '@/types/models';

const mapPlano = (row: any): PlanoModel => ({
  id: row.id,
  nome: row.nome,
  descricao: row.descricao,
  precoMensal: Number(row.preco_mensal ?? 0),
  precoOriginal: row.preco_original != null ? Number(row.preco_original) : null,
  maxProfissionais: row.max_profissionais,
  maxAdmins: row.max_admins,
  maxClientesAtivos: row.max_clientes_ativos,
  recursos: Array.isArray(row.recursos) ? row.recursos : [],
  ordem: row.ordem ?? 0,
  ativo: row.ativo ?? true,
});

const mapAssinatura = (row: any): AssinaturaModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  planoId: row.plano_id,
  planoNome: row.plano?.nome,
  status: row.status as AssinaturaStatus,
  trialAte: row.trial_ate,
  dataInicio: row.data_inicio,
  proximoVencimento: row.proximo_vencimento,
  valorPagoUltimo: row.valor_pago_ultimo != null ? Number(row.valor_pago_ultimo) : null,
});

export const subscriptionsRepo = {
  /** Lista planos ATIVOS, pra exibir no /cadastro-clinica e /planos. */
  async listAtivos(): Promise<PlanoModel[]> {
    const { data, error } = await supabase
      .from('planos_assinatura')
      .select('*')
      .eq('ativo', true)
      .order('ordem');
    if (error) throw error;
    return (data ?? []).map(mapPlano);
  },

  /** Lista TODOS os planos (super-admin). */
  async listAll(): Promise<PlanoModel[]> {
    const { data, error } = await supabase
      .from('planos_assinatura')
      .select('*')
      .order('ordem');
    if (error) throw error;
    return (data ?? []).map(mapPlano);
  },

  /** Assinatura ativa de uma clínica. */
  async getByClinica(clinicaId: string): Promise<AssinaturaModel | null> {
    const { data, error } = await supabase
      .from('assinaturas_clinicas')
      .select('*, plano:plano_id(nome)')
      .eq('clinica_id', clinicaId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapAssinatura(data) : null;
  },

  /**
   * Plano efetivo de uma clínica (nome + recursos) — usado pelo gating de
   * features (`useFeature`). Retorna null se a clínica não tem assinatura.
   */
  async getPlanByClinica(
    clinicaId: string
  ): Promise<{ nome: string; recursos: string[] } | null> {
    const { data, error } = await supabase
      .from('assinaturas_clinicas')
      .select('plano:plano_id(nome, recursos)')
      .eq('clinica_id', clinicaId)
      .maybeSingle();
    if (error) throw error;
    const plano = (data as any)?.plano;
    if (!plano) return null;
    return {
      nome: plano.nome,
      recursos: Array.isArray(plano.recursos) ? plano.recursos : [],
    };
  },

  /** Auto-cadastro de clínica (público). Chama RPC SECURITY DEFINER. */
  async registerClinicOwner(input: {
    ownerEmail: string;
    ownerPassword: string;
    ownerNome: string;
    ownerTelefone?: string;
    clinicaNome: string;
    clinicaSlug: string;
    clinicaCidade?: string;
    clinicaUf?: string;
    clinicaDescricao?: string;
    planoId: string;
    trialDias?: number;
  }): Promise<{ userId: string; clinicaId: string; trialAte: string }> {
    const { data, error } = await supabase.rpc('register_clinic_owner', {
      p_owner_email: input.ownerEmail,
      p_owner_password: input.ownerPassword,
      p_owner_nome: input.ownerNome,
      p_owner_telefone: input.ownerTelefone ?? null,
      p_clinica_nome: input.clinicaNome,
      p_clinica_slug: input.clinicaSlug,
      p_clinica_cidade: input.clinicaCidade ?? null,
      p_clinica_uf: input.clinicaUf ?? null,
      p_clinica_descricao: input.clinicaDescricao ?? null,
      p_plano_id: input.planoId,
      p_trial_dias: input.trialDias ?? 14,
    });
    if (error) throw error;
    return {
      userId: data.user_id,
      clinicaId: data.clinica_id,
      trialAte: data.trial_ate,
    };
  },

  /**
   * Grava o endereço (texto composto + campos estruturados) na config da
   * clínica recém-criada. Deve ser chamado APÓS o login do dono (RLS exige
   * admin da clínica).
   */
  async setClinicEndereco(
    clinicaId: string,
    fields: {
      endereco: string;
      cep?: string;
      rua?: string;
      numero?: string;
      bairro?: string;
      cidade?: string;
      uf?: string;
    }
  ): Promise<void> {
    const { error } = await supabase
      .from('configuracoes_clinica')
      .update({
        endereco: fields.endereco || null,
        cep: fields.cep || null,
        rua: fields.rua || null,
        numero: fields.numero || null,
        bairro: fields.bairro || null,
        cidade: fields.cidade || null,
        uf: fields.uf ? fields.uf.toUpperCase() : null,
      })
      .eq('clinica_id', clinicaId);
    if (error) throw error;

    // Sincroniza o endereço na tabela `clinicas` (lista/seleção de clínicas).
    try {
      await supabase.rpc('update_clinic_address', {
        p_clinica: clinicaId,
        p_endereco: fields.endereco || null,
        p_cidade: fields.cidade || null,
        p_uf: fields.uf ? fields.uf.toUpperCase() : null,
      });
    } catch {
      // não bloqueia o cadastro
    }
  },
};
