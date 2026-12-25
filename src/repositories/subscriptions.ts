import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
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
import { AppError, unwrap } from '@/lib/appError';
import { captureError } from '@/lib/monitoring';

/** Resposta da prévia e da troca de plano (subscription-manage). */
export type TrocaPlanoResultado = {
  ok: boolean;
  code?: string;
  message?: string;
  tipo?: 'imediata' | 'upgrade' | 'agendada';
  /** Valor cheio do novo ciclo. */
  valor?: number;
  /** Upgrade: diferença proporcional a pagar agora. */
  diferenca?: number;
  /** Upgrade: fim do período que a diferença cobre. */
  ate?: string;
  /** Agendada: quando o plano novo começa. */
  em?: string;
  fatura?: { url: string | null; vencimento: string } | null;
};

export type TrocaPlanoPendente = {
  id: string;
  /** contratacao: assinatura nova que só vale quando a 1ª fatura for paga. */
  tipo: 'upgrade' | 'agendada' | 'contratacao';
  planoNome: string;
  ciclo: CicloCobranca;
  valorCiclo: number;
  diferenca: number | null;
  urlFatura: string | null;
  valeEm: string | null;
};

const mapPlano = (row: Tables<'planos_assinatura'>): PlanoModel => ({
  id: row.id,
  nome: row.nome,
  descricao: row.descricao,
  precoMensal: Number(row.preco_mensal ?? 0),
  precoOriginal: row.preco_original != null ? Number(row.preco_original) : null,
  maxProfissionais: row.max_profissionais,
  maxAdmins: row.max_admins,
  maxClientesAtivos: row.max_clientes_ativos,
  recursos: Array.isArray(row.recursos) ? row.recursos.map(String) : [],
  ordem: row.ordem ?? 0,
  ativo: row.ativo ?? true,
});

const mapAssinatura = (
  row: Tables<'assinaturas_clinicas'> & { plano?: { nome: string } | null },
): AssinaturaModel => ({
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
  // Parcelado grava a cobrança (pay_...), não uma assinatura recorrente (sub_...).
  parcelado: !!row.gateway_subscription_id?.startsWith('pay_'),
});

const mapFatura = (row: Tables<'assinaturas_faturas'>): AssinaturaFaturaModel => ({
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

/** Resposta da Edge Function `subscription-create`. */
type RespostaAssinar = {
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
};

export const subscriptionsRepo = {
  /** Lista planos ATIVOS, pra exibir no /cadastro-clinica e /planos. */
  async listAtivos(): Promise<PlanoModel[]> {
    const data = await unwrap(supabase
      .from('planos_assinatura')
      .select('*')
      .eq('ativo', true)
      .order('ordem'));
    return (data ?? []).map(mapPlano);
  },

  /** Lista TODOS os planos (super-admin). */
  async listAll(): Promise<PlanoModel[]> {
    const data = await unwrap(supabase
      .from('planos_assinatura')
      .select('*')
      .order('ordem'));
    return (data ?? []).map(mapPlano);
  },

  /** Assinatura ativa de uma clínica. */
  async getByClinica(clinicaId: string): Promise<AssinaturaModel | null> {
    const data = await unwrap(supabase
      .from('assinaturas_clinicas')
      .select('*, plano:plano_id(nome)')
      .eq('clinica_id', clinicaId)
      .maybeSingle());
    return data ? mapAssinatura(data) : null;
  },

  /**
   * Plano efetivo de uma clínica (nome + códigos dos recursos) — usado pelo gating de
   * features (`useFeature`). Vem de uma função do banco porque a assinatura (valores e
   * cobrança) só o admin lê, e o recurso vale para a equipe toda. Retorna null se a clínica não tem assinatura.
   */
  async getPlanByClinica(
    clinicaId: string
  ): Promise<{ nome: string; recursosCodigos: string[] } | null> {
    const data = await unwrap(supabase.rpc('plano_da_clinica', { p_clinica: clinicaId }));
    const plano = data?.[0];
    if (!plano) return null;
    return { nome: plano.nome, recursosCodigos: plano.recursos_codigos ?? [] };
  },

  /** Preços por ciclo de todos os planos (fonte única — planos_precos_ciclo). */
  async listPrecosCiclo(): Promise<PlanoPrecoCicloModel[]> {
    const data = await unwrap(supabase
      .from('planos_precos_ciclo')
      .select('plano_id, ciclo, preco_mensal, preco_mensal_original')
      .eq('ativo', true));
    return (data ?? []).map((r) => ({
      planoId: r.plano_id,
      ciclo: r.ciclo as CicloCobranca,
      precoMensal: Number(r.preco_mensal ?? 0),
      precoMensalOriginal: r.preco_mensal_original != null ? Number(r.preco_mensal_original) : null,
    }));
  },

  /** Faturas da mensalidade de uma clínica (histórico). */
  async listFaturas(clinicaId: string): Promise<AssinaturaFaturaModel[]> {
    const data = await unwrap(supabase
      .from('assinaturas_faturas')
      .select('*')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false }));
    return (data ?? []).map(mapFatura);
  },

  /**
   * Cria a assinatura recorrente da mensalidade (Edge Function subscription-create).
   * Nenhum dado de cartão sai do app (item 2.14): toda forma devolve a 1ª
   * fatura. No cartão, o link abre a página do Asaas, onde a clínica digita o
   * cartão; ele fica salvo para as cobranças seguintes.
   */
  async createSubscription(input: {
    clinicaId: string;
    planoId: string;
    ciclo: CicloCobranca;
    forma: FormaAssinatura;
    cpfCnpj?: string;
    parcelas?: number;
    cupom?: string;
  }): Promise<RespostaAssinar> {
    const { data, error } = await supabase.functions.invoke<RespostaAssinar>('subscription-create', { body: input });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data ?? { ok: false, code: 'invoke_error' };
  },

  /**
   * Muda a forma de pagamento da assinatura que já está paga (subscription-manage).
   * No cartão, a próxima fatura é paga na página do Asaas e o cartão fica salvo.
   */
  async changePaymentMethod(
    clinicaId: string,
    forma: FormaAssinatura,
  ): Promise<{ ok: boolean; code?: string; message?: string }> {
    const { data, error } = await supabase.functions.invoke('subscription-manage', {
      body: { action: 'payment_method', clinicaId, forma },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return (data as { ok: boolean; code?: string; message?: string }) ?? { ok: false, code: 'invoke_error' };
  },

  /**
   * Como a troca de plano vai acontecer, sem mudar nada (Fase 1, item 1.5):
   * na hora, upgrade com a diferença proporcional, ou agendada para o fim do
   * período pago.
   */
  async previewChange(clinicaId: string, planoId: string, ciclo: CicloCobranca): Promise<TrocaPlanoResultado> {
    const { data, error } = await supabase.functions.invoke('subscription-manage', {
      body: { action: 'preview', clinicaId, planoId, ciclo },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as TrocaPlanoResultado;
  },

  /** Troca de plano. No upgrade, devolve a fatura da diferença a pagar. */
  async changePlan(clinicaId: string, planoId: string, ciclo: CicloCobranca): Promise<TrocaPlanoResultado> {
    const { data, error } = await supabase.functions.invoke('subscription-manage', {
      body: { action: 'change', clinicaId, planoId, ciclo },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as TrocaPlanoResultado;
  },

  /** Desiste da troca que está aguardando (pagamento da diferença ou data). */
  async cancelChange(clinicaId: string): Promise<{ ok: boolean; code?: string; message?: string }> {
    const { data, error } = await supabase.functions.invoke('subscription-manage', {
      body: { action: 'cancel_change', clinicaId },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as { ok: boolean; code?: string; message?: string };
  },

  /** Troca de plano aguardando (upgrade ou contratação sem pagamento, ou agendada), se houver. */
  async getTrocaPendente(clinicaId: string): Promise<TrocaPlanoPendente | null> {
    const data = await unwrap(supabase
      .from('assinaturas_trocas')
      .select('id, tipo, ciclo, valor_ciclo, diferenca, url_fatura, vale_em, plano:planos_assinatura!plano_id ( nome )')
      .eq('clinica_id', clinicaId)
      .eq('status', 'aguardando')
      .maybeSingle());
    if (!data) return null;
    const row = data;
    return {
      id: row.id,
      tipo: row.tipo === 'upgrade' || row.tipo === 'contratacao' ? row.tipo : 'agendada',
      planoNome: row.plano?.nome ?? '',
      ciclo: row.ciclo as CicloCobranca,
      valorCiclo: Number(row.valor_ciclo ?? 0),
      diferenca: row.diferenca != null ? Number(row.diferenca) : null,
      urlFatura: row.url_fatura ?? null,
      valeEm: row.vale_em ?? null,
    };
  },

  /** Cancela a assinatura — acesso mantido até o fim do período pago. */
  async cancel(
    clinicaId: string,
  ): Promise<{ ok: boolean; code?: string; message?: string; acessoAte?: string | null }> {
    const { data, error } = await supabase.functions.invoke<{
      ok: boolean;
      code?: string;
      message?: string;
      acessoAte?: string | null;
    }>('subscription-manage', {
      body: { action: 'cancel', clinicaId },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data ?? { ok: false, code: 'invoke_error' };
  },

  /** Auto-cadastro de clínica (público). Chama RPC SECURITY DEFINER. */
  /**
   * Cadastro público de clínica pela Edge Function `cadastrar-clinica`, que
   * confere o CAPTCHA e o limite de tentativas antes de criar a conta e a clínica.
   * Lança erro com a mensagem pronta para a tela.
   */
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
    /** Endereço completo: sem sessão depois do cadastro, o servidor grava. */
    clinicaEndereco?: string;
    clinicaCep?: string;
    clinicaRua?: string;
    clinicaNumero?: string;
    clinicaBairro?: string;
    planoId: string;
    /** Ciclo escolhido; sem ele, a dona pulou a escolha do plano. */
    ciclo?: CicloCobranca;
    captchaToken: string | null;
    /** Versão dos Termos para clínicas e do DPA aceita na revisão. */
    aceiteVersao: string;
    /** Versão da Política de Privacidade aceita junto. */
    privacidadeVersao: string;
  }): Promise<{ userId: string; clinicaId: string; trialAte: string; confirmacaoEnviada: boolean }> {
    const { data, error } = await supabase.functions.invoke('cadastrar-clinica', { body: input });
    if (error) throw AppError.de(error);
    if (!data?.ok) {
      throw new AppError(data?.message ?? 'Erro ao cadastrar clínica.', { code: data?.code });
    }
    // A conta nasce sem o e-mail confirmado (auditoria 12/12, V6): o e-mail de
    // boas-vindas leva o link. false quando ele não saiu.
    return { userId: data.userId, clinicaId: data.clinicaId, trialAte: data.trialAte, confirmacaoEnviada: data.confirmacaoEnviada !== false };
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
    await unwrap(supabase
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
      .eq('clinica_id', clinicaId));

    // Sincroniza o endereço na tabela `clinicas` (lista/seleção de clínicas).
    try {
      await supabase.rpc('update_clinic_address', {
        p_clinica: clinicaId,
        p_endereco: fields.endereco ?? '',
        p_cidade: fields.cidade ?? '',
        p_uf: fields.uf ? fields.uf.toUpperCase() : '',
      });
    } catch (e) {
      // Não bloqueia o cadastro: segue, mas fica registrado.
      captureError(e, { onde: 'cadastroClinica.endereco' });
    }
  },
};
