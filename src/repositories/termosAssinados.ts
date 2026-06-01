import { supabase } from '@/lib/supabase';
import type { TermoAssinadoInput, TermoAssinadoModel } from '@/types/models';

const SELECT = `
  *,
  profissional:profissional_id ( nome_completo ),
  agendamento:agendamento_id ( data_hora, servicos:servico_id ( nome ) )
`;

const mapRow = (row: any): TermoAssinadoModel => ({
  id: row.id,
  clinicaId: row.clinica_id,
  clienteId: row.cliente_id,
  profissionalId: row.profissional_id,
  agendamentoId: row.agendamento_id,
  modeloId: row.modelo_id,
  titulo: row.titulo,
  conteudoSnapshot: row.conteudo_snapshot,
  assinanteNome: row.assinante_nome,
  assinaturaImagem: row.assinatura_imagem,
  assinadoEm: row.assinado_em,
  criadoEm: row.criado_em,
  profissionalNome: row.profissional?.nome_completo ?? null,
  servicoNome: row.agendamento?.servicos?.nome ?? null,
  dataHora: row.agendamento?.data_hora ?? null,
});

export const termosAssinadosRepo = {
  async listByClient(clienteId: string): Promise<TermoAssinadoModel[]> {
    const { data, error } = await supabase
      .from('termos_assinados')
      .select(SELECT)
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async listByAppointment(agendamentoId: string): Promise<TermoAssinadoModel[]> {
    const { data, error } = await supabase
      .from('termos_assinados')
      .select(SELECT)
      .eq('agendamento_id', agendamentoId)
      .order('criado_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async getById(id: string): Promise<TermoAssinadoModel | null> {
    const { data, error } = await supabase.from('termos_assinados').select(SELECT).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? mapRow(data) : null;
  },

  async create(input: TermoAssinadoInput): Promise<TermoAssinadoModel> {
    const { data, error } = await supabase
      .from('termos_assinados')
      .insert({
        clinica_id: input.clinicaId,
        cliente_id: input.clienteId,
        profissional_id: input.profissionalId ?? null,
        agendamento_id: input.agendamentoId ?? null,
        modelo_id: input.modeloId ?? null,
        titulo: input.titulo,
        conteudo_snapshot: input.conteudoSnapshot,
        assinante_nome: input.assinanteNome,
        assinatura_imagem: input.assinaturaImagem,
      })
      .select(SELECT)
      .single();
    if (error) throw error;
    return mapRow(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('termos_assinados').delete().eq('id', id);
    if (error) throw error;
  },
};
