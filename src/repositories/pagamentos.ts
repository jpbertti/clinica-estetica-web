import { supabase } from '@/lib/supabase';
import type {
  PagamentoConfigModel,
  PagamentoConfigPublico,
  PagamentoProvedor,
  PagamentoAmbiente,
} from '@/types/models';

const mapConfig = (row: any): PagamentoConfigModel => ({
  clinicaId: row.clinica_id,
  ativo: !!row.ativo,
  provedor: (row.provedor ?? 'manual') as PagamentoProvedor,
  ambiente: (row.ambiente ?? 'sandbox') as PagamentoAmbiente,
  chaveApi: row.chave_api,
  chavePublica: row.chave_publica,
  aceitaPix: !!row.aceita_pix,
  aceitaCartao: !!row.aceita_cartao,
  permiteSinal: !!row.permite_sinal,
  percentualSinal: Number(row.percentual_sinal ?? 50),
});

export const pagamentosRepo = {
  /** Config completa (admin) — inclui a chave de API. */
  async getConfig(clinicaId: string): Promise<PagamentoConfigModel | null> {
    const { data, error } = await supabase
      .from('pagamentos_config')
      .select('*')
      .eq('clinica_id', clinicaId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapConfig(data) : null;
  },

  async saveConfig(
    clinicaId: string,
    input: Omit<PagamentoConfigModel, 'clinicaId'>,
  ): Promise<PagamentoConfigModel> {
    const { data, error } = await supabase
      .from('pagamentos_config')
      .upsert(
        {
          clinica_id: clinicaId,
          ativo: input.ativo,
          provedor: input.provedor,
          ambiente: input.ambiente,
          chave_api: input.chaveApi ?? null,
          chave_publica: input.chavePublica ?? null,
          aceita_pix: input.aceitaPix,
          aceita_cartao: input.aceitaCartao,
          permite_sinal: input.permiteSinal,
          percentual_sinal: input.percentualSinal,
        },
        { onConflict: 'clinica_id' },
      )
      .select('*')
      .single();
    if (error) throw error;
    return mapConfig(data);
  },

  /**
   * Cobrança real no gateway (Asaas) via Edge Function `process-payment`.
   * PIX retorna { status:'pendente', pix } e o pagamento é confirmado depois
   * pelo webhook; cartão pode retornar { status:'confirmado' } na hora.
   * `ok:false` + code='gateway_not_configured' indica que a clínica não tem
   * gateway ativo (o chamador cai no fluxo simulado).
   */
  async processPayment(input: {
    appointmentId: string;
    metodo: 'pix' | 'cartao_credito';
    tipo: 'total' | 'sinal';
    parcelas?: number;
    cpf?: string;
    card?: {
      holderName: string;
      number: string;
      expiryMonth: string;
      expiryYear: string;
      ccv: string;
    };
    desconto?: {
      valorOriginal: number;
      descontoValor: number;
      descontoTipo: 'reais' | 'percentual';
      descontoMotivo: string;
      valorTotal: number;
    };
  }): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
    status?: 'pendente' | 'confirmado';
    transacaoId?: string;
    pix?: { payload: string; qrBase64: string };
  }> {
    const { data, error } = await supabase.functions.invoke('process-payment', { body: input });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as any;
  },

  /** Status atual de uma transação (polling do PIX). */
  async getTransacaoStatus(
    transacaoId: string,
  ): Promise<'pendente' | 'confirmado' | 'falhou' | 'estornado' | null> {
    const { data, error } = await supabase
      .from('pagamentos_transacoes')
      .select('status')
      .eq('id', transacaoId)
      .maybeSingle();
    if (error) throw error;
    return (data?.status as any) ?? null;
  },

  /** Subconjunto público (cliente/checkout) — via RPC, sem expor a chave. */
  async getConfigPublica(clinicaId: string): Promise<PagamentoConfigPublico | null> {
    const { data, error } = await supabase.rpc('get_pagamento_config_publico', {
      p_clinica: clinicaId,
    });
    if (error) throw error;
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
