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
