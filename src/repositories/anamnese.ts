import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Json, TablesUpdate } from '@/types/database';
import { auditoriaAcessoRepo } from './auditoriaAcesso';
import type { FichaAnamneseInput, FichaAnamneseModel } from '@/types/models';

const SELECT = `
  *,
  profissional:perfis!profissional_id( nome_completo ),
  agendamento:agendamento_id ( data_hora, servicos:servico_id ( nome ) )
`;

const _consulta = () => supabase.from('fichas_anamnese').select(SELECT);
type Linha = QueryData<ReturnType<typeof _consulta>>[number];

const mapRow = (row: Linha): FichaAnamneseModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  clienteId: row.cliente_id,
  profissionalId: row.profissional_id,
  agendamentoId: row.agendamento_id,
  tipo: row.tipo,
  modeloId: row.modelo_id,
  modeloNome: row.modelo_nome,
  schemaSnapshot: row.schema_snapshot ?? null,
  schemaVersao: row.schema_versao ?? 1,
  respostasCliente: (row.respostas_cliente ?? {}) as Record<string, unknown>,
  respostasProfissional: (row.respostas_profissional ?? {}) as Record<string, unknown>,
  criadoEm: row.criado_em,
  atualizadoEm: row.atualizado_em,
  profissionalNome: row.profissional?.nome_completo ?? null,
  servicoNome: row.agendamento?.servicos?.nome ?? null,
  dataHora: row.agendamento?.data_hora ?? null,
});

/** Avisa o log de acesso (LGPD) do que chegou à tela. */
function lidos<T extends { id: string }>(rows: T[]): T[] {
  void auditoriaAcessoRepo.registrarLeitura('ficha', rows.map((r) => r.id));
  return rows;
}

export const anamneseRepo = {
  /** Fichas de um cliente (mais recentes primeiro). */
  async listByClient(clienteId: string): Promise<FichaAnamneseModel[]> {
    const { data, error } = await supabase
      .from('fichas_anamnese')
      .select(SELECT)
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return lidos((data ?? []).map(mapRow));
  },

  /** Fichas vinculadas a um atendimento. */
  async listByAppointment(agendamentoId: string): Promise<FichaAnamneseModel[]> {
    const { data, error } = await supabase
      .from('fichas_anamnese')
      .select(SELECT)
      .eq('agendamento_id', agendamentoId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return lidos((data ?? []).map(mapRow));
  },

  async getById(id: string): Promise<FichaAnamneseModel | null> {
    const { data, error } = await supabase
      .from('fichas_anamnese')
      .select(SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? lidos([mapRow(data)])[0] : null;
  },

  async create(input: FichaAnamneseInput): Promise<FichaAnamneseModel> {
    const { data, error } = await supabase
      .from('fichas_anamnese')
      .insert({
        clinica_id: input.clinicaId,
        cliente_id: input.clienteId,
        profissional_id: input.profissionalId ?? null,
        agendamento_id: input.agendamentoId ?? null,
        tipo: input.tipo,
        modelo_id: input.modeloId ?? null,
        modelo_nome: input.modeloNome ?? null,
        schema_snapshot: (input.schemaSnapshot ?? null) as Json,
        schema_versao: input.schemaVersao,
        respostas_cliente: input.respostasCliente as NonNullable<Json>,
        respostas_profissional: input.respostasProfissional as NonNullable<Json>,
      })
      .select(SELECT)
      .single();
    if (error) throw error;
    return mapRow(data);
  },

  /** Atualiza as respostas. Envie só o(s) blob(s) que o papel pode escrever. */
  async update(
    id: string,
    patch: { respostasCliente?: Record<string, unknown>; respostasProfissional?: Record<string, unknown> }
  ): Promise<void> {
    const payload: TablesUpdate<'fichas_anamnese'> = {};
    if (patch.respostasCliente !== undefined) payload.respostas_cliente = patch.respostasCliente as NonNullable<Json>;
    if (patch.respostasProfissional !== undefined) payload.respostas_profissional = patch.respostasProfissional as NonNullable<Json>;
    const { error } = await supabase.from('fichas_anamnese').update(payload).eq('id', id);
    if (error) throw error;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('fichas_anamnese').delete().eq('id', id);
    if (error) throw error;
  },
};
