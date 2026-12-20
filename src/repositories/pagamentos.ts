import { supabase } from '@/lib/supabase';
import type {
  PagamentoConfigModel,
  PagamentoConfigPublico,
  PagamentoProvedor,
  PagamentoAmbiente,
} from '@/types/models';
import { linkPagamentoSeguro } from '@/utils/linkPagamento';
import type { Tables } from '@/types/database';
import { unwrap } from '@/lib/appError';

type RespostaChave = { ok: boolean; code?: string; message?: string; chaveFinal?: string };
type RespostaCobranca = {
  ok: boolean;
  code?: string;
  message?: string;
  status?: 'pendente' | 'confirmado';
  transacaoId?: string;
  pix?: { payload: string; qrBase64: string };
  linkPagamento?: string;
};
type StatusTransacao = 'pendente' | 'confirmado' | 'falhou' | 'estornado';
/** Sem resposta da função (não deveria acontecer): erro genérico. */
const SEM_RESPOSTA = { ok: false, code: 'invoke_error' } as const;

const mapConfig = (row: Tables<'pagamentos_config'>): PagamentoConfigModel => ({
  clinicaId: row.clinica_id,
  ativo: !!row.ativo,
  provedor: (row.provedor ?? 'manual') as PagamentoProvedor,
  ambiente: (row.ambiente ?? 'sandbox') as PagamentoAmbiente,
  chaveApiFinal: row.chave_api_final ?? null,
  webhookRegistradoEm: row.webhook_registrado_em ?? null,
  chavePublica: row.chave_publica,
  aceitaPix: !!row.aceita_pix,
  aceitaCartao: !!row.aceita_cartao,
  permiteSinal: !!row.permite_sinal,
  percentualSinal: Number(row.percentual_sinal ?? 50),
});

/** A cobrança é de um agendamento, do contrato de um pacote ou de um orçamento. */
type CampoAlvo = 'agendamento_id' | 'pacote_contratado_id' | 'orcamento_id';

export const pagamentosRepo = {
  /** Config do admin (sem a chave: ela fica no Vault; só os 4 últimos dígitos). */
  async getConfig(clinicaId: string): Promise<PagamentoConfigModel | null> {
    const data = await unwrap(supabase
      .from('pagamentos_config')
      .select('*')
      .eq('clinica_id', clinicaId)
      .maybeSingle());
    return data ? mapConfig(data) : null;
  },

  async saveConfig(
    clinicaId: string,
    input: Omit<PagamentoConfigModel, 'clinicaId' | 'chaveApiFinal' | 'webhookRegistradoEm'>,
  ): Promise<PagamentoConfigModel> {
    const data = await unwrap(supabase
      .from('pagamentos_config')
      .upsert(
        {
          clinica_id: clinicaId,
          ativo: input.ativo,
          provedor: input.provedor,
          ambiente: input.ambiente,
          chave_publica: input.chavePublica ?? null,
          aceita_pix: input.aceitaPix,
          aceita_cartao: input.aceitaCartao,
          permite_sinal: input.permiteSinal,
          percentual_sinal: input.percentualSinal,
        },
        { onConflict: 'clinica_id' },
      )
      .select('*')
      .single());
    return mapConfig(data);
  },

  /**
   * Salva a chave Asaas no Vault e cadastra o webhook na conta da clínica
   * (Edge Function `payment-config`). Erros voltam como `code`.
   */
  async salvarChaveAsaas(
    clinicaId: string,
    ambiente: PagamentoAmbiente,
    chaveApi: string,
  ): Promise<RespostaChave> {
    const { data, error } = await supabase.functions.invoke<RespostaChave>('payment-config', {
      body: { action: 'salvar', clinicaId, ambiente, chaveApi },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data ?? SEM_RESPOSTA;
  },

  /** Remove a chave Asaas do Vault, o webhook no Asaas e desativa o gateway. */
  async removerChaveAsaas(clinicaId: string): Promise<RespostaChave> {
    const { data, error } = await supabase.functions.invoke<RespostaChave>('payment-config', {
      body: { action: 'remover', clinicaId },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data ?? SEM_RESPOSTA;
  },

  /**
   * Cobrança real no gateway (Asaas) via Edge Function `process-payment`.
   * PIX retorna { status:'pendente', pix }; cartão retorna { status:'pendente',
   * linkPagamento }, a página do Asaas onde a pessoa digita o cartão (o número
   * não passa pelo app, item 2.14). Os dois são confirmados pelo webhook.
   * `ok:false` + code='gateway_not_configured' indica que a clínica não tem
   * gateway ativo (o chamador cai no fluxo simulado).
   */
  async processPayment(input: {
    /** Um dos três: o agendamento, o contrato do pacote (paga o valor todo) ou o orçamento. */
    appointmentId?: string;
    contratoId?: string;
    orcamentoId?: string;
    metodo: 'pix' | 'cartao_credito';
    tipo: 'total' | 'sinal';
    parcelas?: number;
    cpf?: string;
  }): Promise<RespostaCobranca> {
    const { data, error } = await supabase.functions.invoke<RespostaCobranca>('process-payment', { body: input });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data ?? SEM_RESPOSTA;
  },

  /**
   * Cancela a cobrança pendente (Pix ou cartão) para a cliente escolher outra
   * forma de pagamento. Já paga: volta `ok:false` (already_paid ou
   * payment_in_progress) e nada é cancelado.
   */
  async cancelarCobranca(transacaoId: string): Promise<{ ok: boolean; code?: string; message?: string }> {
    const { data, error } = await supabase.functions.invoke<RespostaCobranca>('process-payment', {
      body: { cancelarTransacaoId: transacaoId },
    });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data ?? SEM_RESPOSTA;
  },

  /**
   * Cartão pendente de hoje do agendamento (item 2.14), para o checkout
   * mostrar de novo o link da página do Asaas ao voltar à tela.
   */
  async cartaoPendente(
    appointmentId: string,
    campo: CampoAlvo = 'agendamento_id',
  ): Promise<{ transacaoId: string; tipo: 'total' | 'sinal'; parcelas: number; link: string } | null> {
    const hojeUtc = `${new Date().toISOString().slice(0, 10)}T00:00:00Z`;
    const data = await unwrap(supabase
      .from('pagamentos_transacoes')
      .select('id, tipo, parcelas, link_pagamento')
      .eq(campo, appointmentId)
      .eq('metodo', 'cartao_credito')
      .eq('status', 'pendente')
      .gte('criado_em', hojeUtc)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle());
    const link = linkPagamentoSeguro(data?.link_pagamento as string | null | undefined);
    if (!data || !link) return null;
    return {
      transacaoId: data.id,
      tipo: data.tipo === 'sinal' ? 'sinal' : 'total',
      parcelas: Number(data.parcelas ?? 1),
      link,
    };
  },

  /**
   * Pix pendente de hoje do agendamento, para o checkout mostrar o mesmo QR ao
   * voltar à tela em vez de gerar outro (Fase 1, item 1.6). O servidor também
   * reaproveita esse Pix se a pessoa clicar em pagar de novo.
   */
  async pixPendente(
    appointmentId: string,
    campo: CampoAlvo = 'agendamento_id',
  ): Promise<{ transacaoId: string; tipo: 'total' | 'sinal'; payload: string; qrBase64: string } | null> {
    const hojeUtc = `${new Date().toISOString().slice(0, 10)}T00:00:00Z`;
    const data = await unwrap(supabase
      .from('pagamentos_transacoes')
      .select('id, tipo, pix_payload, pix_qr_base64')
      .eq(campo, appointmentId)
      .eq('metodo', 'pix')
      .eq('status', 'pendente')
      .gte('criado_em', hojeUtc)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle());
    if (!data?.pix_payload) return null;
    return {
      transacaoId: data.id,
      tipo: data.tipo === 'sinal' ? 'sinal' : 'total',
      payload: data.pix_payload,
      qrBase64: data.pix_qr_base64 ?? '',
    };
  },

  /** Status atual de uma transação (polling do PIX). */
  async getTransacaoStatus(
    transacaoId: string,
  ): Promise<StatusTransacao | null> {
    const data = await unwrap(supabase
      .from('pagamentos_transacoes')
      .select('status')
      .eq('id', transacaoId)
      .maybeSingle());
    return (data?.status as StatusTransacao | undefined) ?? null;
  },

  /** Subconjunto público (cliente/checkout) — via RPC, sem expor a chave. */
  async getConfigPublica(clinicaId: string): Promise<PagamentoConfigPublico | null> {
    const data = await unwrap(supabase.rpc('get_pagamento_config_publico', {
      p_clinica: clinicaId,
    }));
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return null;
    return {
      ativo: !!row.ativo,
      provedor: (row.provedor ?? 'manual') as PagamentoProvedor,
      ambiente: (row.ambiente ?? 'sandbox') as PagamentoAmbiente,
      aceitaPix: !!row.aceita_pix,
      aceitaCartao: !!row.aceita_cartao,
      permiteSinal: !!row.permite_sinal,
      percentualSinal: Number(row.percentual_sinal ?? 50),
    };
  },
};
