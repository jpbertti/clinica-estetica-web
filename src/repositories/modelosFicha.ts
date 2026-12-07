import { supabase } from '@/lib/supabase';
import type { Json, Tables, TablesUpdate } from '@/types/database';
import type { ModeloFichaInput, ModeloFichaModel } from '@/types/models';
import { MODELOS_SEED } from '@/features/anamnese/schema/seeds';

const mapRow = (
  row: Tables<'modelos_ficha'> & { criador?: { nome_completo: string } | null },
): ModeloFichaModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  nome: row.nome,
  descricao: row.descricao,
  schema: row.schema ?? {},
  ativo: !!row.ativo,
  ordem: row.ordem ?? 0,
  criadoPor: row.criado_por ?? null,
  criadoPorNome: row.criador?.nome_completo ?? null,
  compartilhado: row.compartilhado ?? true,
  criadoEm: row.criado_em,
  atualizadoEm: row.atualizado_em,
});

const SELECT_COM_CRIADOR = '*, criador:perfis!criado_por( nome_completo )';

export const modelosFichaRepo = {
  /** Modelos ativos da clínica (ordenados). */
  async listByClinic(clinicaId: string): Promise<ModeloFichaModel[]> {
    const { data, error } = await supabase
      .from('modelos_ficha')
      .select(SELECT_COM_CRIADOR)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async getById(id: string): Promise<ModeloFichaModel | null> {
    const { data, error } = await supabase.from('modelos_ficha').select(SELECT_COM_CRIADOR).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? mapRow(data) : null;
  },

  async create(input: ModeloFichaInput): Promise<ModeloFichaModel> {
    const { data, error } = await supabase
      .from('modelos_ficha')
      .insert({
        clinica_id: input.clinicaId,
        nome: input.nome,
        descricao: input.descricao ?? null,
        schema: input.schema as NonNullable<Json>,
        ativo: input.ativo ?? true,
        ordem: input.ordem ?? 0,
        compartilhado: input.compartilhado ?? true,
      })
      .select('*')
      .single();
    if (error) throw error;
    return mapRow(data);
  },

  async update(
    id: string,
    patch: { nome?: string; descricao?: string | null; schema?: unknown; ativo?: boolean; ordem?: number; compartilhado?: boolean }
  ): Promise<void> {
    const payload: TablesUpdate<'modelos_ficha'> = {};
    if (patch.nome !== undefined) payload.nome = patch.nome;
    if (patch.descricao !== undefined) payload.descricao = patch.descricao;
    if (patch.schema !== undefined) payload.schema = patch.schema as NonNullable<Json>;
    if (patch.ativo !== undefined) payload.ativo = patch.ativo;
    if (patch.ordem !== undefined) payload.ordem = patch.ordem;
    if (patch.compartilhado !== undefined) payload.compartilhado = patch.compartilhado;
    const { error } = await supabase.from('modelos_ficha').update(payload).eq('id', id);
    if (error) throw error;
  },

  /** Inativa o modelo (soft-delete) — fichas antigas mantêm o snapshot. */
  async setAtivo(id: string, ativo: boolean): Promise<void> {
    const { error } = await supabase.from('modelos_ficha').update({ ativo }).eq('id', id);
    if (error) throw error;
  },

  /** Cria os modelos padrão (Facial/Corporal) na clínica, se ainda não houver nenhum. */
  async seedDefaults(clinicaId: string): Promise<ModeloFichaModel[]> {
    const existing = await this.listByClinic(clinicaId);
    if (existing.length > 0) return existing;
    const rows = MODELOS_SEED.map((m, i) => ({
      clinica_id: clinicaId,
      nome: m.nome,
      descricao: m.descricao,
      schema: m.schema as unknown as NonNullable<Json>,
      ativo: true,
      ordem: i,
    }));
    const { data, error } = await supabase.from('modelos_ficha').insert(rows).select('*');
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },
};
