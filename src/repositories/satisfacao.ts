import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import type { Distribuicao, LinhaSatisfacao } from '@/features/satisfacao/satisfacao';

/** Avaliação de 1 a 3 estrelas que a clínica ainda não retornou (12.5). */
export interface AvaliacaoParaRetornar {
  avaliacaoId: string;
  agendamentoId: string;
  clienteId: string;
  clienteNome: string | null;
  clienteTelefone: string | null;
  profissionalNome: string | null;
  servicoNome: string | null;
  dataAtendimento: string | null;
  nota: number;
  comentario: string | null;
  criadoEm: string;
}

/** Satisfação nas avaliações (12.5): índice, "Para retornar" e o link do Google. */
export const satisfacaoRepo = {
  /**
   * Uma linha por profissional no período (pela data da avaliação). O admin vê
   * todas (ou a de uma profissional); a profissional, só a dela.
   */
  async resumo(clinicaId: string, de: Date, ate: Date, profissionalId?: string): Promise<LinhaSatisfacao[]> {
    const data = await unwrap(
      supabase.rpc('satisfacao_resumo', {
        p_clinica: clinicaId,
        p_de: de.toISOString(),
        p_ate: ate.toISOString(),
        ...(profissionalId ? { p_profissional: profissionalId } : {}),
      }),
    );
    return (data ?? []).map((r) => ({
      profissionalId: r.profissional_id,
      profissionalNome: r.profissional_nome,
      total: Number(r.total),
      media: r.media == null ? null : Number(r.media),
      notas: [r.nota1, r.nota2, r.nota3, r.nota4, r.nota5].map(Number) as Distribuicao,
      indice: r.indice == null ? null : Number(r.indice),
    }));
  },

  /** Notas de 1 a 3 ainda sem retorno (só o admin). */
  async paraRetornar(clinicaId: string): Promise<AvaliacaoParaRetornar[]> {
    const data = await unwrap(supabase.rpc('avaliacoes_para_retornar', { p_clinica: clinicaId }));
    return (data ?? []).map((r) => ({
      avaliacaoId: r.avaliacao_id,
      agendamentoId: r.agendamento_id,
      clienteId: r.cliente_id,
      clienteNome: r.cliente_nome,
      clienteTelefone: r.cliente_telefone,
      profissionalNome: r.profissional_nome,
      servicoNome: r.servico_nome,
      dataAtendimento: r.data_atendimento,
      nota: Number(r.nota),
      comentario: r.comentario,
      criadoEm: r.criado_em,
    }));
  },

  /** Marca a nota baixa como resolvida, com o que foi feito. */
  async resolver(avaliacaoId: string, observacao: string): Promise<void> {
    await unwrap(supabase.rpc('resolver_avaliacao', { p_avaliacao: avaliacaoId, p_observacao: observacao }));
  },

  /** Link de avaliação no Google da clínica (null sem link). */
  async linkGoogle(clinicaId: string): Promise<string | null> {
    const data = await unwrap(
      supabase.from('configuracoes_clinica').select('link_avaliacao_google').eq('clinica_id', clinicaId).maybeSingle(),
    );
    return data?.link_avaliacao_google ?? null;
  },
};
