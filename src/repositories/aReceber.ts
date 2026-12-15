// A receber do financeiro (item 11.1.2): o que as clientes devem à clínica.
// Tudo vem da função financeiro_a_receber, que confere a permissão 'financeiro'
// (migration 20261221000000_financeiro_a_receber.sql).
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';

export type SituacaoAReceber = 'atendido_sem_pagamento' | 'sinal_pago' | 'pacote_em_aberto';

export interface AReceber {
  origem: 'agendamento' | 'pacote';
  id: string;
  clienteId: string | null;
  clienteNome: string | null;
  descricao: string | null;
  /** Data do atendimento ou da contratação do pacote (ISO). */
  data: string;
  valorTotal: number;
  valorPago: number;
  saldo: number;
  situacao: SituacaoAReceber;
}

export const aReceberRepo = {
  async daClinica(clinicaId: string): Promise<AReceber[]> {
    const data = await unwrap(supabase.rpc('financeiro_a_receber', { p_clinica: clinicaId }));
    return (data ?? []).map((r) => ({
      origem: r.origem === 'pacote' ? 'pacote' : 'agendamento',
      id: r.id,
      clienteId: r.cliente_id,
      clienteNome: r.cliente_nome,
      descricao: r.descricao,
      data: r.data,
      valorTotal: Number(r.valor_total ?? 0),
      valorPago: Number(r.valor_pago ?? 0),
      saldo: Number(r.saldo ?? 0),
      situacao: r.situacao as SituacaoAReceber,
    }));
  },
};
