import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import type { FormaPagamentoModel } from '@/types/models';
import { unwrap } from '@/lib/appError';

const map = (
  row: Pick<
    Tables<'formas_pagamento_clinica'>,
    'id' | 'clinica_id' | 'brand' | 'last4' | 'exp' | 'principal' | 'ativo' | 'criado_em'
  >,
): FormaPagamentoModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  brand: row.brand ?? null,
  last4: row.last4 ?? null,
  exp: row.exp ?? null,
  principal: row.principal ?? false,
  ativo: row.ativo ?? true,
  criadoEm: row.criado_em,
});

type Result = { ok: boolean; code?: string; message?: string; id?: string };

export const paymentMethodsRepo = {
  /** Cartões ativos da clínica (principal primeiro). */
  async list(clinicaId: string): Promise<FormaPagamentoModel[]> {
    const data = await unwrap(supabase
      .from('formas_pagamento_clinica')
      // Só colunas liberadas ao app (o token do cartão fica restrito ao servidor).
      .select('id, clinica_id, brand, last4, exp, principal, ativo, criado_em')
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('principal', { ascending: false })
      .order('criado_em', { ascending: false }));
    return (data ?? []).map(map);
  },

  /** Tokeniza e salva um novo cartão (vira principal se for o 1º ou se principal=true). */
  async add(input: {
    clinicaId: string;
    card: { holderName: string; number: string; expiryMonth: string; expiryYear: string; ccv: string };
    cpfCnpj?: string;
    holderPhone?: string;
    principal?: boolean;
  }): Promise<Result> {
    const { data, error } = await supabase.functions.invoke('payment-method', { body: { action: 'add', ...input } });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as Result;
  },

  async setDefault(clinicaId: string, id: string): Promise<Result> {
    const { data, error } = await supabase.functions.invoke('payment-method', { body: { action: 'setDefault', clinicaId, id } });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as Result;
  },

  async deactivate(clinicaId: string, id: string): Promise<Result> {
    const { data, error } = await supabase.functions.invoke('payment-method', { body: { action: 'deactivate', clinicaId, id } });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as Result;
  },

  async remove(clinicaId: string, id: string): Promise<Result> {
    const { data, error } = await supabase.functions.invoke('payment-method', { body: { action: 'remove', clinicaId, id } });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as Result;
  },

  /** Remove o cartão "atual" (legado, salvo só na assinatura) + limpa formas. */
  async clearCurrent(clinicaId: string): Promise<Result> {
    const { data, error } = await supabase.functions.invoke('payment-method', { body: { action: 'clearCurrent', clinicaId } });
    if (error) return { ok: false, code: 'invoke_error', message: error.message };
    return data as Result;
  },
};
