// Confirmação inteligente (item 13.6). Tudo passa pelas funções do banco: a
// presença só o servidor grava, e o liberar já avisa a cliente.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';

export interface SemConfirmacao {
  agendamentoId: string;
  dataHora: string;
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string | null;
  servicoId: string;
  servicoNome: string;
  profissionalId: string;
  profissionalNome: string;
  lembreteEm: string | null;
  avisoEm: string;
}

export interface EsperaQueCombina {
  esperaId: string;
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string | null;
  servicoNome: string | null;
  profissionalNome: string | null;
  preferencia: string | null;
  mesmoServico: boolean;
  mesmaProfissional: boolean;
}

export const confirmacaoRepo = {
  /** A cliente confirma pelo app (notificação do lembrete ou agenda dela). */
  async confirmarPresenca(agendamentoId: string): Promise<void> {
    await unwrap(supabase.rpc('confirmar_presenca', { p_agendamento: agendamentoId }));
  },

  /** A clínica marca "Confirmou por telefone" (admin ou a profissional do atendimento). */
  async confirmarPelaClinica(agendamentoId: string): Promise<void> {
    await unwrap(supabase.rpc('confirmar_presenca_clinica', { p_agendamento: agendamentoId }));
  },

  /** Avisados que ainda não confirmaram (o admin vê todos; a profissional, os dela). */
  async semConfirmacao(clinicaId: string): Promise<SemConfirmacao[]> {
    const rows = await unwrap(supabase.rpc('sem_confirmacao', { p_clinica: clinicaId }));
    return (rows ?? []).map((r) => ({
      agendamentoId: r.agendamento_id,
      dataHora: r.data_hora,
      clienteId: r.cliente_id,
      clienteNome: r.cliente_nome ?? '',
      clienteTelefone: r.cliente_telefone,
      servicoId: r.servico_id,
      servicoNome: r.servico_nome ?? '',
      profissionalId: r.profissional_id,
      profissionalNome: r.profissional_nome ?? '',
      lembreteEm: r.lembrete_em,
      avisoEm: r.aviso_em,
    }));
  },

  /** Cancela o horário de quem não confirmou; o banco avisa a cliente. */
  async liberarHorario(agendamentoId: string): Promise<{ reembolsoPendente: boolean }> {
    const r = (await unwrap(supabase.rpc('liberar_horario', { p_agendamento: agendamentoId }))) as
      | { reembolso_pendente?: boolean }
      | null;
    return { reembolsoPendente: !!r?.reembolso_pendente };
  },

  /** Quem da lista de espera combina com o horário (exige a permissão da lista de espera). */
  async esperaParaHorario(agendamentoId: string): Promise<EsperaQueCombina[]> {
    const rows = await unwrap(supabase.rpc('lista_espera_para_horario', { p_agendamento: agendamentoId }));
    return (rows ?? []).map((r) => ({
      esperaId: r.espera_id,
      clienteId: r.cliente_id,
      clienteNome: r.cliente_nome ?? '',
      clienteTelefone: r.cliente_telefone,
      servicoNome: r.servico_nome,
      profissionalNome: r.profissional_nome,
      preferencia: r.preferencia,
      mesmoServico: r.mesmo_servico,
      mesmaProfissional: r.mesma_profissional,
    }));
  },
};
