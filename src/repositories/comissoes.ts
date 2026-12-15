// Fechamento de comissão (item 11.1.5). Ler a tabela comissoes_fechamentos é
// direto (a RLS deixa quem tem 'financeiro' e a própria profissional); o resto
// passa pelas funções do banco (migration 20261224000000_financeiro_fechamento_comissao.sql).
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';

export interface ItemComissao {
  origem: 'atendimento' | 'produto';
  id?: string;
  data: string;
  descricao: string | null;
  cliente: string | null;
  valorBase: number;
  comissao: number;
}

export interface FechamentoComissao {
  id: string;
  profissionalId: string;
  profissionalNome: string | null;
  inicio: string;
  fim: string;
  qtdAtendimentos: number;
  valorAtendimentos: number;
  qtdProdutos: number;
  valorProdutos: number;
  total: number;
  forma: string;
  pagoEm: string;
  observacao: string | null;
}

type ItemLinha = {
  origem: string;
  id?: string;
  data: string;
  descricao: string | null;
  cliente: string | null;
  valor_base: number;
  comissao: number;
};
const item = (r: ItemLinha): ItemComissao => ({
  origem: r.origem === 'produto' ? 'produto' : 'atendimento',
  id: r.id,
  data: r.data,
  descricao: r.descricao,
  cliente: r.cliente,
  valorBase: Number(r.valor_base ?? 0),
  comissao: Number(r.comissao ?? 0),
});

const SELECT = '*, profissional:perfis!profissional_id(nome_completo)';

export const comissoesRepo = {
  async aPagar(clinicaId: string, profissionalId: string, inicio: string, fim: string): Promise<ItemComissao[]> {
    const data = await unwrap(supabase.rpc('comissao_a_pagar', {
      p_clinica: clinicaId,
      p_profissional: profissionalId,
      p_inicio: inicio,
      p_fim: fim,
    }));
    return (data ?? []).map(item);
  },

  async fechar(p: {
    clinicaId: string;
    profissionalId: string;
    inicio: string;
    fim: string;
    forma: string;
    data: string;
    observacao?: string;
  }): Promise<string> {
    return unwrap(supabase.rpc('fechar_comissao', {
      p_clinica: p.clinicaId,
      p_profissional: p.profissionalId,
      p_inicio: p.inicio,
      p_fim: p.fim,
      p_forma: p.forma,
      p_data: p.data,
      p_observacao: p.observacao?.trim() || null,
    }));
  },

  async desfazer(id: string): Promise<void> {
    await unwrap(supabase.rpc('desfazer_fechamento_comissao', { p_id: id }));
  },

  /** Fechamentos da clínica (os mais recentes primeiro); com profissionalId, só os dela. */
  async fechamentos(clinicaId: string, profissionalId?: string): Promise<FechamentoComissao[]> {
    let q = supabase.from('comissoes_fechamentos').select(SELECT).eq('clinica_id', clinicaId);
    if (profissionalId) q = q.eq('profissional_id', profissionalId);
    const data = await unwrap(q.order('pago_em', { ascending: false }).limit(60));
    return (data ?? []).map((r) => ({
      id: r.id,
      profissionalId: r.profissional_id,
      profissionalNome: (r as { profissional?: { nome_completo: string } | null }).profissional?.nome_completo ?? null,
      inicio: r.periodo_inicio,
      fim: r.periodo_fim,
      qtdAtendimentos: r.qtd_atendimentos,
      valorAtendimentos: Number(r.valor_atendimentos ?? 0),
      qtdProdutos: r.qtd_produtos,
      valorProdutos: Number(r.valor_produtos ?? 0),
      total: Number(r.valor_total ?? 0),
      forma: r.forma_pagamento,
      pagoEm: r.pago_em,
      observacao: r.observacao,
    }));
  },

  async itens(fechamentoId: string): Promise<ItemComissao[]> {
    const data = await unwrap(supabase.rpc('itens_fechamento_comissao', { p_id: fechamentoId }));
    return (data ?? []).map(item);
  },
};
