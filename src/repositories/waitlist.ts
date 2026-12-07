import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import type { WaitlistInput, WaitlistModel, WaitlistStatus } from '@/types/models';

const SELECT = `
  *,
  cliente:perfis!lista_espera_cliente_id_fkey ( nome_completo, telefone ),
  profissional:perfis!lista_espera_profissional_id_fkey ( nome_completo ),
  servico:servicos ( nome )
`;

type EsperaLinha = Tables<'lista_espera'> & {
  cliente?: { nome_completo: string; telefone: string | null } | null;
  profissional?: { nome_completo: string } | null;
  servico?: { nome: string } | null;
};

const mapRow = (row: EsperaLinha): WaitlistModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  clienteId: row.cliente_id,
  servicoId: row.servico_id,
  profissionalId: row.profissional_id,
  preferencia: row.preferencia,
  diasSemana: (row.dias_semana ?? []).map((d) => Number(d)),
  horaInicio: row.hora_inicio ? String(row.hora_inicio).slice(0, 5) : null,
  horaFim: row.hora_fim ? String(row.hora_fim).slice(0, 5) : null,
  observacoes: row.observacoes,
  status: row.status as WaitlistStatus,
  criadoEm: row.criado_em,
  clienteNome: row.cliente?.nome_completo ?? null,
  clienteTelefone: row.cliente?.telefone ?? null,
  servicoNome: row.servico?.nome ?? null,
  profissionalNome: row.profissional?.nome_completo ?? null,
});

export const waitlistRepo = {
  async listByClinic(clinicaId: string, status: WaitlistStatus = 'aguardando'): Promise<WaitlistModel[]> {
    const { data, error } = await supabase
      .from('lista_espera')
      .select(SELECT)
      .eq('clinica_id', clinicaId)
      .eq('status', status)
      .order('criado_em', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async create(input: WaitlistInput): Promise<WaitlistModel> {
    const { data, error } = await supabase
      .from('lista_espera')
      .insert({
        clinica_id: input.clinicaId,
        cliente_id: input.clienteId,
        servico_id: input.servicoId ?? null,
        profissional_id: input.profissionalId ?? null,
        preferencia: input.preferencia ?? null,
        dias_semana: input.diasSemana ?? [],
        hora_inicio: input.horaInicio || null,
        hora_fim: input.horaFim || null,
        observacoes: input.observacoes ?? null,
        criado_por: input.criadoPor ?? null,
      })
      .select(SELECT)
      .single();
    if (error) throw error;
    return mapRow(data);
  },

  async updateStatus(id: string, status: WaitlistStatus): Promise<void> {
    const { error } = await supabase.from('lista_espera').update({ status }).eq('id', id);
    if (error) throw error;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('lista_espera').delete().eq('id', id);
    if (error) throw error;
  },
};
