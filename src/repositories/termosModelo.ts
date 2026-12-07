import { supabase } from '@/lib/supabase';
import type { Tables, TablesUpdate } from '@/types/database';
import type { TermoModeloInput, TermoModeloModel } from '@/types/models';

const DEFAULT_TERMO = `TERMO DE CONSENTIMENTO LIVRE E ESCLARECIDO

Eu, abaixo assinado(a), declaro que fui devidamente informado(a) pelo(a) profissional sobre o procedimento estético a ser realizado, seus objetivos, benefícios, riscos, possíveis reações e cuidados pré e pós-procedimento.

Declaro que tive a oportunidade de esclarecer todas as minhas dúvidas e que respondi com veracidade às perguntas da ficha de avaliação, informando sobre meu histórico de saúde, alergias e uso de medicamentos.

Estou ciente de que os resultados podem variar de acordo com as características individuais de cada organismo e autorizo a realização do procedimento, bem como o registro fotográfico para fins de acompanhamento da evolução do tratamento.

Autorizo livremente a realização do procedimento e assumo o compromisso de seguir todas as orientações recomendadas.`;

const mapRow = (
  row: Tables<'termos_modelo'> & { criador?: { nome_completo: string } | null },
): TermoModeloModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  nome: row.nome,
  descricao: row.descricao,
  conteudo: row.conteudo ?? '',
  ativo: !!row.ativo,
  ordem: row.ordem ?? 0,
  criadoPor: row.criado_por ?? null,
  criadoPorNome: row.criador?.nome_completo ?? null,
  compartilhado: row.compartilhado ?? true,
  criadoEm: row.criado_em,
  atualizadoEm: row.atualizado_em,
});

const SELECT_COM_CRIADOR = '*, criador:perfis!criado_por( nome_completo )';

export const termosModeloRepo = {
  async listByClinic(clinicaId: string): Promise<TermoModeloModel[]> {
    const { data, error } = await supabase
      .from('termos_modelo')
      .select(SELECT_COM_CRIADOR)
      .eq('clinica_id', clinicaId)
      .eq('ativo', true)
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async getById(id: string): Promise<TermoModeloModel | null> {
    const { data, error } = await supabase.from('termos_modelo').select(SELECT_COM_CRIADOR).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? mapRow(data) : null;
  },

  async create(input: TermoModeloInput): Promise<TermoModeloModel> {
    const { data, error } = await supabase
      .from('termos_modelo')
      .insert({
        clinica_id: input.clinicaId,
        nome: input.nome,
        descricao: input.descricao ?? null,
        conteudo: input.conteudo,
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
    patch: { nome?: string; descricao?: string | null; conteudo?: string; ativo?: boolean; ordem?: number; compartilhado?: boolean }
  ): Promise<void> {
    const payload: TablesUpdate<'termos_modelo'> = {};
    if (patch.nome !== undefined) payload.nome = patch.nome;
    if (patch.descricao !== undefined) payload.descricao = patch.descricao;
    if (patch.conteudo !== undefined) payload.conteudo = patch.conteudo;
    if (patch.ativo !== undefined) payload.ativo = patch.ativo;
    if (patch.ordem !== undefined) payload.ordem = patch.ordem;
    if (patch.compartilhado !== undefined) payload.compartilhado = patch.compartilhado;
    const { error } = await supabase.from('termos_modelo').update(payload).eq('id', id);
    if (error) throw error;
  },

  async setAtivo(id: string, ativo: boolean): Promise<void> {
    const { error } = await supabase.from('termos_modelo').update({ ativo }).eq('id', id);
    if (error) throw error;
  },

  /** Cria um modelo de termo padrão na clínica, se ainda não houver nenhum. */
  async seedDefault(clinicaId: string): Promise<TermoModeloModel[]> {
    const existing = await this.listByClinic(clinicaId);
    if (existing.length > 0) return existing;
    const created = await this.create({
      clinicaId,
      nome: 'Termo de consentimento geral',
      descricao: 'Modelo padrão de consentimento para procedimentos estéticos',
      conteudo: DEFAULT_TERMO,
      ordem: 0,
    });
    return [created];
  },
};
