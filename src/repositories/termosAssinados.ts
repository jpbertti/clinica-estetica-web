import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { auditoriaAcessoRepo } from './auditoriaAcesso';
import type { TermoAssinadoInput, TermoAssinadoModel } from '@/types/models';
import { unwrap } from '@/lib/appError';

const SELECT = `
  *,
  profissional:perfis!profissional_id( nome_completo ),
  agendamento:agendamento_id ( data_hora, servicos:servico_id ( nome ) )
`;

const _consulta = () => supabase.from('termos_assinados').select(SELECT);
type Linha = QueryData<ReturnType<typeof _consulta>>[number];

const mapRow = (row: Linha): TermoAssinadoModel => ({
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
  invalidadoEm: row.invalidado_em,
  motivoInvalidacao: row.motivo_invalidacao,
  profissionalNome: row.profissional?.nome_completo ?? null,
  servicoNome: row.agendamento?.servicos?.nome ?? null,
  dataHora: row.agendamento?.data_hora ?? null,
});

/** Avisa o log de acesso (LGPD) do que chegou à tela. */
function lidos<T extends { id: string }>(rows: T[]): T[] {
  void auditoriaAcessoRepo.registrarLeitura('termo', rows.map((r) => r.id));
  return rows;
}

export const termosAssinadosRepo = {
  async listByClient(clienteId: string): Promise<TermoAssinadoModel[]> {
    const data = await unwrap(supabase
      .from('termos_assinados')
      .select(SELECT)
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false }));
    return lidos((data ?? []).map(mapRow));
  },

  async listByAppointment(agendamentoId: string): Promise<TermoAssinadoModel[]> {
    const data = await unwrap(supabase
      .from('termos_assinados')
      .select(SELECT)
      .eq('agendamento_id', agendamentoId)
      .order('criado_em', { ascending: false }));
    return lidos((data ?? []).map(mapRow));
  },

  async getById(id: string): Promise<TermoAssinadoModel | null> {
    const data = await unwrap(supabase.from('termos_assinados').select(SELECT).eq('id', id).maybeSingle());
    return data ? lidos([mapRow(data)])[0] : null;
  },

  async create(input: TermoAssinadoInput): Promise<TermoAssinadoModel> {
    const data = await unwrap(supabase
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
      .single());
    return mapRow(data);
  },

  /** Invalida um termo assinado (só admin). O termo não é apagado. */
  async invalidar(id: string, motivo: string): Promise<void> {
    await unwrap(supabase.rpc('invalidar_termo_assinado', { p_termo: id, p_motivo: motivo }));
  },
};
