import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import type { PacoteContratadoModel, PacoteTemplateModel, PagamentoRecebido, UserType } from '@/types/models';
import { AppError, unwrap } from '@/lib/appError';
import { fimDaPromocao, inicioDaPromocao } from '@/utils/promocao';

type TemplateLinha = Omit<Tables<'pacotes_templates'>, 'clinica_id' | 'criado_em' | 'admin_promocao_id' | 'orcamento_id'> & {
  pacote_servicos?: { servico_id: string; quantidade_sessoes: number | null; servicos: { nome: string } | null }[];
};
type ContratoLinha = Tables<'pacotes_contratados'> & {
  pacotes_templates?: TemplateLinha | null;
  profissional?: Pick<Tables<'perfis'>, 'id' | 'nome_completo' | 'avatar_url' | 'tipo' | 'cargo'> | null;
  clinica?: { slug: string } | null;
};

const mapTemplate = (row: TemplateLinha): PacoteTemplateModel => ({
  id: row.id,
  titulo: row.titulo,
  descricao: row.descricao,
  valorTotal: Number(row.valor_total ?? 0),
  quantidadeSessoes: Number(row.quantidade_sessoes ?? 0),
  imagemUrl: row.imagem_url,
  categoriaId: row.categoria_id,
  ativo: row.ativo ?? true,
  comissaoPercentual: row.comissao_percentual,
  precoPromocional: row.valor_promocional,
  dataInicioPromocao: row.data_inicio_promocao,
  dataFimPromocao: row.data_fim_promocao,
  servicos: (row.pacote_servicos ?? []).map((ps) => ({
    servicoId: ps.servico_id,
    quantidade: ps.quantidade_sessoes ?? 1,
    nome: ps.servicos?.nome,
  })),
});

const TEMPLATE_SELECT = `
  *,
  pacote_servicos ( servico_id, quantidade_sessoes, servicos ( id, nome ) )
`;

const CONTRACT_SELECT = `*, pacotes_templates!template_id ( id, titulo, descricao, valor_total, quantidade_sessoes, imagem_url, categoria_id, ativo, comissao_percentual, valor_promocional, data_inicio_promocao, data_fim_promocao, pacote_servicos ( servico_id, quantidade_sessoes, servicos ( id, nome ) ) ), profissional:perfis!profissional_id ( id, nome_completo, avatar_url, tipo, cargo ), clinica:clinicas!clinica_id ( id, slug )`;

const mapContract = (row: ContratoLinha): PacoteContratadoModel => ({
  id: row.id,
  clienteId: row.cliente_id,
  clinicaId: row.clinica_id,
  clinicaSlug: row.clinica?.slug ?? null,
  pacoteTemplateId: row.template_id,
  profissionalId: row.profissional_id,
  dataContratacao: row.criado_em,
  criadoEm: row.criado_em,
  status: row.status as PacoteContratadoModel['status'],
  sessoesSaldo: Math.max(
    Number(row.sessoes_totais ?? 0) - Number(row.sessoes_realizadas ?? 0),
    0
  ),
  sessoesTotais: Number(row.sessoes_totais ?? 0),
  sessoesRealizadas: Number(row.sessoes_realizadas ?? 0),
  valorPago: row.valor_pago,
  caixaId: row.caixa_id,
  pago: row.pago ?? false,
  pagoEm: row.pago_em,
  pagoOnline: !!row.pago_online,
  valorPagoOnline: Number(row.valor_pago_online ?? 0),
  reembolsoPendente: !!row.reembolso_pendente,
  reembolsadoEm: row.reembolsado_em,
  pagamentoEscolha: row.pagamento_escolha === 'online' ? 'online' : 'clinica',
  formaPagamento: row.forma_pagamento,
  parcelas: row.parcelas ?? 1,
  comissaoPercentual: row.comissao_percentual,
  template: row.pacotes_templates ? mapTemplate(row.pacotes_templates) : null,
  profissional: row.profissional
    ? {
        id: row.profissional.id,
        nomeCompleto: row.profissional.nome_completo,
        email: '',
        tipo: row.profissional.tipo as UserType,
        cargo: row.profissional.cargo,
        avatarUrl: row.profissional.avatar_url,
      }
    : null,
});

export const packagesRepo = {
  async listTemplates(clinicaId: string, activeOnly = true): Promise<PacoteTemplateModel[]> {
    let q = supabase
      .from('pacotes_templates')
      .select(TEMPLATE_SELECT)
      .eq('clinica_id', clinicaId)
      // O plano de tratamento de um orçamento aprovado é um modelo oculto (11.2).
      .is('orcamento_id', null)
      .order('titulo');
    if (activeOnly) q = q.eq('ativo', true);
    const data = await unwrap(q);
    return (data ?? []).map(mapTemplate);
  },

  async getTemplate(id: string) {
    const data = await unwrap(supabase
      .from('pacotes_templates')
      .select(TEMPLATE_SELECT)
      .eq('id', id)
      .maybeSingle());
    return data ? mapTemplate(data) : null;
  },

  async getContractById(id: string): Promise<PacoteContratadoModel | null> {
    const data = await unwrap(supabase
      .from('pacotes_contratados')
      .select(CONTRACT_SELECT)
      .eq('id', id)
      .maybeSingle());
    return data ? mapContract(data) : null;
  },

  /**
   * Recebe o pagamento do pacote (cobrança única na contratação).
   * Marca o contrato como pago; a trigger `trg_pagamento_pacote` lança UMA
   * entrada no caixa atual e marca todas as sessões do contrato como pagas.
   */
  async registerPayment(input: {
    contratoId: string;
    caixaId: string;
    pagamento: PagamentoRecebido;
    /** Sessão de onde a cobrança partiu. */
    agendamentoId?: string;
    /** Conclui essa sessão junto. */
    concluir?: boolean;
  }) {
    const { recompensa_id, ...pagamento } = input.pagamento;
    await unwrap(supabase.rpc('receber_pacote', {
      p_contrato: input.contratoId,
      p_caixa: input.caixaId,
      p_pagamento: { ...pagamento },
      p_agendamento: input.agendamentoId,
      p_concluir: input.concluir ?? false,
      p_recompensa: recompensa_id ?? undefined,
    }));
  },

  /**
   * Registra que a clínica devolveu o dinheiro do pacote que a cliente cancelou:
   * o banco lança a saída no caixa aberto e tira a pendência.
   */
  async registrarReembolso(id: string): Promise<void> {
    await unwrap(supabase.rpc('registrar_reembolso_pacote', { p_contrato: id }));
  },

  /**
   * Cancelamento feito pela própria cliente (RPC cliente_cancelar_pacote).
   * O servidor confere dono, status e se nenhuma sessão foi realizada.
   * Devolve `pago` para a tela avisar sobre o reembolso; erro vem com `code`.
   */
  async cancelarPeloCliente(id: string): Promise<{ pago: boolean }> {
    const data = await unwrap(supabase.rpc('cliente_cancelar_pacote', { p_contrato: id }));
    const r = (data ?? {}) as { ok?: boolean; erro?: string; pago?: boolean };
    if (!r.ok) throw Object.assign(new Error(r.erro ?? 'erro'), { code: r.erro ?? 'erro' });
    return { pago: !!r.pago };
  },

  /**
   * Cancelamento pelo admin da clínica (RPC admin_cancelar_pacote). O servidor
   * confere se é admin, se o contrato está ativo e se não há pagamento
   * registrado; cancela também as sessões abertas. Erro vem com `code`.
   */
  async cancelarPeloAdmin(id: string): Promise<void> {
    const data = await unwrap(supabase.rpc('admin_cancelar_pacote', { p_contrato: id }));
    const r = (data ?? {}) as { ok?: boolean; erro?: string };
    if (!r.ok) throw Object.assign(new Error(r.erro ?? 'erro'), { code: r.erro ?? 'erro' });
  },

  async listContractedByClient(clienteId: string): Promise<PacoteContratadoModel[]> {
    const data = await unwrap(supabase
      .from('pacotes_contratados')
      .select(CONTRACT_SELECT)
      .eq('cliente_id', clienteId)
      .order('criado_em', { ascending: false }));
    return (data ?? []).map(mapContract);
  },

  /** Contrato ativo mais antigo da cliente para o modelo (null se ela não tem). */
  async contratoAtivo(input: { clinicaId: string; clienteId: string; templateId: string }) {
    const data = await unwrap(supabase
      .from('pacotes_contratados')
      .select(CONTRACT_SELECT)
      .eq('clinica_id', input.clinicaId)
      .eq('cliente_id', input.clienteId)
      .eq('template_id', input.templateId)
      .eq('status', 'ativo')
      .order('criado_em', { ascending: true })
      .limit(1)
      .maybeSingle());
    return data ? mapContract(data) : null;
  },

  /**
   * Id do contrato ativo do cliente para o modelo; sem um, cria o contrato.
   * Vale para a cliente e para a equipe agendando por ela: nos dois casos o
   * banco recalcula `valorPago` e as sessões (fn_guard_pacote_contratado).
   */
  async contratoAtivoOuNovo(input: {
    clinicaId: string;
    clienteId: string;
    templateId: string;
    profissionalId: string;
    valorPago: number;
    sessoesTotais: number;
  }): Promise<string> {
    const existente = await unwrap(supabase
      .from('pacotes_contratados')
      .select('id')
      .eq('clinica_id', input.clinicaId)
      .eq('cliente_id', input.clienteId)
      .eq('template_id', input.templateId)
      .eq('status', 'ativo')
      .limit(1)
      .maybeSingle());
    if (existente) return existente.id;

    const criado = await unwrap(supabase
      .from('pacotes_contratados')
      .insert({
        clinica_id: input.clinicaId,
        cliente_id: input.clienteId,
        template_id: input.templateId,
        profissional_id: input.profissionalId,
        valor_pago: input.valorPago,
        sessoes_totais: input.sessoesTotais,
        sessoes_realizadas: 0,
        status: 'ativo',
      })
      .select('id')
      .single());
    if (!criado?.id) throw new AppError('Contrato do pacote não foi criado.');
    return criado.id;
  },

  async hire(
    clinicaId: string,
    clienteId: string,
    template: PacoteTemplateModel,
    options?: { profissionalId?: string; pagamentoEscolha?: 'online' | 'clinica' }
  ) {
    const valorPago =
      template.precoPromocional != null && template.precoPromocional < template.valorTotal
        ? template.precoPromocional
        : template.valorTotal;
    const data = await unwrap(supabase
      .from('pacotes_contratados')
      .insert({
        clinica_id: clinicaId,
        cliente_id: clienteId,
        template_id: template.id,
        profissional_id: options?.profissionalId,
        sessoes_totais: template.quantidadeSessoes,
        sessoes_realizadas: 0,
        valor_pago: valorPago,
        comissao_percentual: template.comissaoPercentual,
        status: 'ativo',
        pagamento_escolha: options?.pagamentoEscolha ?? 'clinica',
      })
      .select('*')
      .single());
    return data;
  },

  async createTemplate(
    clinicaId: string,
    input: Partial<PacoteTemplateModel> & Pick<PacoteTemplateModel, 'titulo' | 'valorTotal' | 'quantidadeSessoes'>,
  ) {
    const data = await unwrap(supabase
      .from('pacotes_templates')
      .insert({
        clinica_id: clinicaId,
        titulo: input.titulo,
        descricao: input.descricao,
        valor_total: input.valorTotal,
        quantidade_sessoes: input.quantidadeSessoes,
        imagem_url: input.imagemUrl,
        categoria_id: input.categoriaId,
        ativo: input.ativo ?? true,
        comissao_percentual: input.comissaoPercentual,
        valor_promocional: input.precoPromocional,
        data_inicio_promocao: inicioDaPromocao(input.dataInicioPromocao),
        data_fim_promocao: fimDaPromocao(input.dataFimPromocao),
      })
      .select('*')
      .single());
    return data;
  },

  async replaceTemplateServices(pacoteId: string, items: { servicoId: string; quantidade: number }[]) {
    // Grava primeiro e só depois tira os desmarcados: uma falha no meio não apaga tudo.
    if (items.length > 0) {
      await unwrap(supabase.from('pacote_servicos').upsert(
        items.map((i) => ({
          pacote_id: pacoteId,
          servico_id: i.servicoId,
          quantidade_sessoes: i.quantidade,
        })),
        { onConflict: 'pacote_id,servico_id' },
      ));
    }
    let remover = supabase.from('pacote_servicos').delete().eq('pacote_id', pacoteId);
    if (items.length > 0) remover = remover.not('servico_id', 'in', `(${items.map((i) => i.servicoId).join(',')})`);
    const { error: delErr } = await remover;
    if (delErr) throw delErr;
  },

  async updateTemplate(id: string, input: Partial<PacoteTemplateModel>) {
    await unwrap(supabase
      .from('pacotes_templates')
      .update({
        titulo: input.titulo,
        descricao: input.descricao,
        valor_total: input.valorTotal,
        quantidade_sessoes: input.quantidadeSessoes,
        imagem_url: input.imagemUrl,
        categoria_id: input.categoriaId,
        ativo: input.ativo,
        comissao_percentual: input.comissaoPercentual,
        valor_promocional: input.precoPromocional,
        data_inicio_promocao: inicioDaPromocao(input.dataInicioPromocao),
        data_fim_promocao: fimDaPromocao(input.dataFimPromocao),
      })
      .eq('id', id));
  },
};
