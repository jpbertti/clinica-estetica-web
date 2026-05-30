import { supabase } from '@/lib/supabase';
import type { EvaluationModel } from '@/types/models';

const map = (row: any): EvaluationModel => ({
  id: row.id,
  agendamentoId: row.agendamento_id,
  clienteId: row.cliente_id,
  profissionalId: row.profissional_id,
  nota: row.nota,
  comentario: row.comentario,
  tags: row.tags ?? [],
  fotos: row.fotos ?? [],
  criadoEm: row.criado_em,
  serviceName: row.agendamentos?.servicos?.nome,
  appointmentDate: row.agendamentos?.data_hora,
  professionalName: row.profissional?.nome_completo,
});

export const evaluationsRepo = {
  async listByClient(clienteId: string) {
    const { data, error } = await supabase
      .from('avaliacoes')
      .select(`
        *,
        agendamentos:agendamento_id ( data_hora, servicos ( nome ) ),
        profissional:profissional_id ( nome_completo )
      `)
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(map);
  },

  async listByProfessional(profissionalId: string) {
    const { data, error } = await supabase
      .from('avaliacoes')
      .select(`
        *,
        agendamentos:agendamento_id ( data_hora, servicos ( nome ) ),
        cliente:cliente_id ( nome_completo )
      `)
      .eq('profissional_id', profissionalId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(map);
  },

  /** Avaliações da clínica (vitrine pública) — nome/avatar do cliente via RPC. */
  async listByClinic(clinicaId: string, limit = 50): Promise<EvaluationModel[]> {
    const { data, error } = await supabase.rpc('get_clinic_reviews', {
      p_clinica: clinicaId,
      p_limit: limit,
    });
    if (error) throw error;
    return (data ?? []).map((row: any) => ({
      id: row.id,
      agendamentoId: '',
      clienteId: '',
      profissionalId: '',
      nota: row.nota,
      comentario: row.comentario,
      tags: row.tags ?? [],
      fotos: [],
      criadoEm: row.criado_em,
      serviceName: row.servico_nome,
      professionalName: row.profissional_nome,
      clientName: row.cliente_nome,
      clientAvatarUrl: row.cliente_avatar,
    }));
  },

  async getByAppointment(agendamentoId: string) {
    const { data, error } = await supabase
      .from('avaliacoes')
      .select('*')
      .eq('agendamento_id', agendamentoId)
      .maybeSingle();
    if (error) throw error;
    return data ? map(data) : null;
  },

  async upsert(input: Partial<EvaluationModel>) {
    const payload: Record<string, any> = {
      id: input.id,
      agendamento_id: input.agendamentoId,
      cliente_id: input.clienteId,
      profissional_id: input.profissionalId,
      nota: input.nota,
      comentario: input.comentario,
      tags: input.tags,
      fotos: input.fotos,
    };
    // Em INSERT precisamos preencher `clinica_id` (NOT NULL).
    if (!input.id && input.agendamentoId) {
      const { data: ag } = await supabase
        .from('agendamentos')
        .select('clinica_id')
        .eq('id', input.agendamentoId)
        .maybeSingle();
      if (ag?.clinica_id) payload.clinica_id = ag.clinica_id;
    }
    const { error } = await supabase.from('avaliacoes').upsert(payload);
    if (error) throw error;
  },
};
