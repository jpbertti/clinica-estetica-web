// Orientações pós-procedimento (14.4). Os modelos são gravados só pelas funções
// do banco (salvar_orientacao_modelo, excluir_orientacao_modelo); o que a
// cliente recebeu (orientacoes_enviadas) é lido pelas policies e nunca muda.
// Migration 20270110000000_orientacoes_pos.sql.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/appError';
import type { Database } from '@/types/database';
import {
  lerProdutos,
  produtosParaSalvar,
  type ModeloOrientacao,
  type OrientacaoEnviada,
  type ProdutoCasa,
  type RascunhoModelo,
} from '@/features/orientacoes/orientacoes';

type LinhaModelo = Database['public']['Tables']['orientacoes_modelo']['Row'];
type LinhaEnviada = Database['public']['Tables']['orientacoes_enviadas']['Row'];

const CAMPOS_ENVIADA =
  'id, clinica_id, cliente_id, agendamento_id, profissional_id, modelo_id, clinica_nome, servico_nome, ' +
  'profissional_nome, data_atendimento, titulo, texto, produtos, origem, email, lida_em, criado_em';

function paraModelo(r: LinhaModelo, servicoIds: string[]): ModeloOrientacao {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    titulo: r.titulo,
    texto: r.texto,
    produtos: lerProdutos(r.produtos),
    ativo: r.ativo,
    compartilhado: r.compartilhado,
    criadoPor: r.criado_por,
    servicoIds,
  };
}

function paraEnviada(r: LinhaEnviada): OrientacaoEnviada {
  return {
    id: r.id,
    clinicaId: r.clinica_id,
    clienteId: r.cliente_id,
    agendamentoId: r.agendamento_id,
    profissionalId: r.profissional_id,
    modeloId: r.modelo_id,
    clinicaNome: r.clinica_nome,
    servicoNome: r.servico_nome,
    profissionalNome: r.profissional_nome,
    dataAtendimento: r.data_atendimento,
    titulo: r.titulo,
    texto: r.texto,
    produtos: lerProdutos(r.produtos),
    origem: r.origem === 'manual' ? 'manual' : 'automatico',
    email: r.email,
    lidaEm: r.lida_em,
    criadoEm: r.criado_em,
  };
}

export const orientacoesRepo = {
  /** Os modelos que a pessoa vê (compartilhados e os próprios), com os serviços de cada um. */
  async modelos(clinicaId: string): Promise<ModeloOrientacao[]> {
    const [linhas, ligacoes] = await Promise.all([
      unwrap(
        supabase
          .from('orientacoes_modelo')
          .select('id, clinica_id, titulo, texto, produtos, ativo, compartilhado, criado_por, criado_em, atualizado_em')
          .eq('clinica_id', clinicaId)
          .order('titulo'),
      ),
      unwrap(supabase.from('orientacoes_modelo_servicos').select('modelo_id, servico_id').eq('clinica_id', clinicaId)),
    ]);
    const porModelo = new Map<string, string[]>();
    for (const l of ligacoes ?? []) porModelo.set(l.modelo_id, [...(porModelo.get(l.modelo_id) ?? []), l.servico_id]);
    return (linhas ?? []).map((r) => paraModelo(r, porModelo.get(r.id) ?? []));
  },

  /** Cria (id nulo) ou atualiza; devolve o id. */
  async salvar(clinicaId: string, id: string | null, r: RascunhoModelo): Promise<string> {
    return unwrap(
      supabase.rpc('salvar_orientacao_modelo', {
        p_clinica: clinicaId,
        p_id: id,
        p_titulo: r.titulo,
        p_texto: r.texto,
        p_produtos: produtosParaSalvar(r.produtos),
        p_servicos: r.ativo ? r.servicoIds : [],
        p_ativo: r.ativo,
        p_compartilhado: r.compartilhado,
      }),
    );
  },

  async excluir(id: string): Promise<void> {
    await unwrap(supabase.rpc('excluir_orientacao_modelo', { p_id: id }));
  },

  /** O que um atendimento já enviou, do mais novo para o mais antigo. */
  async doAgendamento(agendamentoId: string): Promise<OrientacaoEnviada[]> {
    const data = await unwrap(
      supabase
        .from('orientacoes_enviadas')
        .select(CAMPOS_ENVIADA)
        .eq('agendamento_id', agendamentoId)
        .order('criado_em', { ascending: false })
        .returns<LinhaEnviada[]>(),
    );
    return (data ?? []).map(paraEnviada);
  },

  /** Ficha da cliente: as orientações que ela recebeu desta clínica. */
  async daCliente(clinicaId: string, clienteId: string): Promise<OrientacaoEnviada[]> {
    const data = await unwrap(
      supabase
        .from('orientacoes_enviadas')
        .select(CAMPOS_ENVIADA)
        .eq('clinica_id', clinicaId)
        .eq('cliente_id', clienteId)
        .order('criado_em', { ascending: false })
        .limit(100)
        .returns<LinhaEnviada[]>(),
    );
    return (data ?? []).map(paraEnviada);
  },

  /** As orientações da própria cliente, de todas as clínicas. */
  async minhas(clienteId: string): Promise<OrientacaoEnviada[]> {
    const data = await unwrap(
      supabase
        .from('orientacoes_enviadas')
        .select(CAMPOS_ENVIADA)
        .eq('cliente_id', clienteId)
        .order('criado_em', { ascending: false })
        .limit(200)
        .returns<LinhaEnviada[]>(),
    );
    return (data ?? []).map(paraEnviada);
  },

  async porId(id: string): Promise<OrientacaoEnviada | null> {
    const data = await unwrap(
      supabase.from('orientacoes_enviadas').select(CAMPOS_ENVIADA).eq('id', id).returns<LinhaEnviada[]>().maybeSingle(),
    );
    return data ? paraEnviada(data) : null;
  },

  /** Envia à mão (outro modelo ou o texto ajustado). Só com o atendimento concluído. */
  async enviar(
    agendamentoId: string,
    modeloId: string | null,
    titulo: string,
    texto: string,
    produtos: ProdutoCasa[],
  ): Promise<string> {
    return unwrap(
      supabase.rpc('enviar_orientacoes', {
        p_agendamento: agendamentoId,
        p_modelo: modeloId,
        p_titulo: titulo,
        p_texto: texto,
        p_produtos: produtosParaSalvar(produtos),
      }),
    );
  },

  async marcarLida(id: string): Promise<void> {
    await unwrap(supabase.rpc('marcar_orientacao_lida', { p_id: id }));
  },
};
