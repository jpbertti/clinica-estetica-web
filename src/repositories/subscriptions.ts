import { supabase } from '@/lib/supabase';
import type {
  AssinaturaFaturaModel,
  AssinaturaModel,
  AssinaturaStatus,
  CicloCobranca,
  FaturaStatus,
  FormaAssinatura,
  PlanoModel,
  PlanoPrecoCicloModel,
} from '@/types/models';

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
  ciclo: (row.ciclo ?? null) as CicloCobranca | null,
  formaPagamento: (row.forma_pagamento ?? null) as FormaAssinatura | null,
  trialAte: row.trial_ate,
  dataInicio: row.data_inicio,
  proximoVencimento: row.proximo_vencimento,
  bloqueioEm: row.bloqueio_em ?? null,
  valorPagoUltimo: row.valor_pago_ultimo != null ? Number(row.valor_pago_ultimo) : null,
  cardBrand: row.card_brand ?? null,
  cardLast4: row.card_last4 ?? null,
  cardExp: row.card_exp ?? null,
});

const mapFatura = (row: any): AssinaturaFaturaModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  descricao: row.descricao ?? null,
  valor: Number(row.valor ?? 0),
  status: row.status as FaturaStatus,
  vencimento: row.vencimento ?? null,
  pagoEm: row.pago_em ?? null,
  formaPagamento: row.forma_pagamento ?? null,
  pixPayload: row.pix_payload ?? null,
  urlFatura: row.url_fatura ?? null,
  criadoEm: row.criado_em,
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

  /** Preços por ciclo de todos os planos (fonte única — planos_precos_ciclo). */
  async listPrecosCiclo(): Promise<PlanoPrecoCicloModel[]> {
    const { data, error } = await supabase
      .from('planos_precos_ciclo')
      .select('plano_id, ciclo, preco_mensal, preco_mensal_original')
      .eq('ativo', true);
    if (error) throw error;
    return (data ?? []).map((r: any) => ({
      planoId: r.plano_id,
      ciclo: r.ciclo as CicloCobranca,
      precoMensal: Number(r.preco_mensal ?? 0),
      precoMensalOriginal: r.preco_mensal_original != null ? Number(r.preco_mensal_original) : null,
    }));
  },

  /** Faturas da mensalidade de uma clínica (histórico). */
  async listFaturas(clinicaId: string): Promise<AssinaturaFaturaModel[]> {
    const { data, error } = await supabase
      .from('assinaturas_faturas')
      .select('*')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapFatura);
  },

  /**
   * Cria a assinatura recorrente da mensalidade (Edge Function subscription-create).
   * Cartão = cobrança automática; PIX/Boleto retornam a 1ª fatura p/ pagar.
   */
  async createSubscription(input: {
    clinicaId: string;
    planoId: string;
    ciclo: CicloCobranca;
    forma: FormaAssinatura;
    cpfCnpj?: string;
    holderPhone?: string;
    parcelas?: number;
    cupom?: string;
    card?: { holderName: string; number: string; expiryMonth: string; expiryYear: string; ccv: string };
  }): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
    subscriptionId?: string;
    valor?: number;
    forma?: FormaAssinatura;
    parcelas?: number;
    installmentValue?: number;
    status?: string;
    fatura?: { valor: number; vencimento: string; pixPayload: string | null; qrBase64?: string; url: string | null } | null;
  }> {
    const { data, error } = await supabase.functions.invoke('subscription-create', { body: input });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as any;
  },

  /** Troca de plano sem proração (novo valor vale no próximo vencimento). */
  async changePlan(
    clinicaId: string,
    planoId: string,
    ciclo: CicloCobranca,
  ): Promise<{ ok: boolean; code?: string; message?: string; valor?: number }> {
    const { data, error } = await supabase.functions.invoke('subscription-manage', {
      body: { action: 'change', clinicaId, planoId, ciclo },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as any;
  },

  /** Cancela a assinatura — acesso mantido até o fim do período pago. */
  async cancel(
    clinicaId: string,
  ): Promise<{ ok: boolean; code?: string; message?: string; acessoAte?: string | null }> {
    const { data, error } = await supabase.functions.invoke('subscription-manage', {
      body: { action: 'cancel', clinicaId },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as any;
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
