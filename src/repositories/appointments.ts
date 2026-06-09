import { supabase } from '@/lib/supabase';
import type {
  AppointmentModel,
  AppointmentStatus,
  EvaluationModel,
} from '@/types/models';

const APPT_SELECT = `
  *,
  clinica:clinica_id (id, nome_comercial, slug),
  servicos:servico_id (nome, imagem_url, duracao_minutos, preco),
  cliente:cliente_id (id, nome_completo, avatar_url),
  profissional:profissional_id (id, nome_completo, avatar_url, cargo),
  evaluation:avaliacoes!agendamento_id (*),
  pacote_contratado:pacote_contratado_id ( pacotes_templates!template_id ( titulo ) )
`;

// O embed `evaluation:avaliacoes!agendamento_id` vem como OBJETO (avaliacoes.agendamento_id
// é UNIQUE → relação 1-1 no PostgREST) ou, em outras versões, como array. Normaliza ambos.
const mapEvaluation = (raw: any): EvaluationModel | undefined => {
  const ev = Array.isArray(raw) ? raw[0] : raw;
  if (!ev) return undefined;
  return {
    id: ev.id,
    agendamentoId: ev.agendamento_id,
    clienteId: ev.cliente_id,
    profissionalId: ev.profissional_id,
    nota: ev.nota,
    comentario: ev.comentario,
    tags: ev.tags ?? [],
    fotos: ev.fotos ?? [],
    criadoEm: ev.criado_em,
  };
};

const mapRow = (row: any): AppointmentModel & { evaluation?: EvaluationModel | null } => ({
  id: row.id,
  clinicaId: row.clinica_id ?? undefined,
  clinicaNome: row.clinica?.nome_comercial ?? undefined,
  clienteId: row.cliente_id,
  profissionalId: row.profissional_id,
  servicoId: row.servico_id,
  dataHora: row.data_hora,
  status: row.status as AppointmentStatus,
  observacoes: row.observacoes,
  criadoEm: row.criado_em,
  valorTotal: row.valor_total,
  valorOriginal: row.valor_original,
  descontoValor: row.desconto_valor,
  descontoMotivo: row.desconto_motivo,
  descontoTipo: row.desconto_tipo,
  descontoAplicadoPor: row.desconto_aplicado_por,
  descontoAplicadoEm: row.desconto_aplicado_em,
  pago: row.pago,
  valorPago: row.valor_pago,
  pagamentoTipo: row.pagamento_tipo,
  formaPagamento: row.forma_pagamento,
  parcelas: row.parcelas,
  convenioNome: row.convenio_nome,
  dataPagamento: row.data_pagamento,
  caixaId: row.caixa_id,
  valorComissao: row.valor_comissao,
  pacoteContratadoId: row.pacote_contratado_id,
  pacoteNome: row.pacote_contratado?.pacotes_templates?.titulo,
  sessaoNumero: row.sessao_numero,
  clienteNome: row.cliente?.nome_completo,
  clienteAvatar: row.cliente?.avatar_url,
  profissionalNome: row.profissional?.nome_completo,
  profissionalAvatar: row.profissional?.avatar_url,
  profissionalCargo: row.profissional?.cargo,
  servicoNome: row.servicos?.nome,
  servicoImagem: row.servicos?.imagem_url,
  servicoDuracao: row.servicos?.duracao_minutos,
  servicoPreco: row.servicos?.preco,
  evaluation: mapEvaluation(row.evaluation),
});

export const appointmentsRepo = {
  /**
   * Listagem para admin/profissional. SEMPRE filtra por uma `clinicaId`.
   * Para visão do cliente (cross-clínica), use `getUpcoming`/`getPastForUser`.
   */
  async listAll(filters: {
    clinicaId: string;
    clienteId?: string;
    profissionalId?: string;
    status?: AppointmentStatus;
    fromIso?: string;
    toIso?: string;
  }): Promise<AppointmentModel[]> {
    let q = supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('clinica_id', filters.clinicaId)
      .order('data_hora', { ascending: false });
    if (filters.clienteId) q = q.eq('cliente_id', filters.clienteId);
    if (filters.profissionalId) q = q.eq('profissional_id', filters.profissionalId);
    if (filters.status) q = q.eq('status', filters.status);
    if (filters.fromIso) q = q.gte('data_hora', filters.fromIso);
    if (filters.toIso) q = q.lte('data_hora', filters.toIso);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async getPastForUser(userId: string): Promise<AppointmentModel[]> {
    const nowIso = new Date().toISOString();
    // Histórico: cancelados, concluídos, ausentes, OU passados (data_hora < now) que não estejam confirmados ativos
    const { data, error } = await supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .or(`cliente_id.eq.${userId},profissional_id.eq.${userId}`)
      .or(
        `status.eq.cancelado,status.eq.concluido,status.eq.ausente,and(data_hora.lt.${nowIso},status.neq.confirmado)`
      )
      .order('data_hora', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async listByPackageContract(contratoId: string): Promise<AppointmentModel[]> {
    const { data, error } = await supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('pacote_contratado_id', contratoId)
      .order('sessao_numero', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async getUpcoming(userId: string): Promise<AppointmentModel[]> {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .or(`cliente_id.eq.${userId},profissional_id.eq.${userId}`)
      .gte('data_hora', nowIso)
      .neq('status', 'cancelado')
      .neq('status', 'concluido')
      .order('data_hora', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async getUserAppointments(userId: string) {
    const { data, error } = await supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .or(`cliente_id.eq.${userId},profissional_id.eq.${userId}`)
      .neq('status', 'cancelado')
      .order('data_hora', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  async getById(id: string) {
    const { data, error } = await supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapRow(data) : null;
  },

  async create(input: {
    clinicaId: string;
    clienteId: string;
    profissionalId: string;
    servicoId: string;
    dataHora: string;
    observacoes?: string;
    pacoteContratadoId?: string;
    sessaoNumero?: number;
    status?: AppointmentStatus;
    valorTotal?: number;
  }) {
    const { data, error } = await supabase
      .from('agendamentos')
      .insert({
        clinica_id: input.clinicaId,
        cliente_id: input.clienteId,
        profissional_id: input.profissionalId,
        servico_id: input.servicoId,
        data_hora: input.dataHora,
        observacoes: input.observacoes,
        pacote_contratado_id: input.pacoteContratadoId,
        sessao_numero: input.sessaoNumero,
        valor_total: input.valorTotal,
        status: input.status ?? 'pendente',
      })
      .select(APPT_SELECT)
      .single();
    if (error) throw error;
    return mapRow(data);
  },

  async updateStatus(id: string, status: AppointmentStatus, observacoes?: string) {
    const { error } = await supabase
      .from('agendamentos')
      .update({ status, observacoes })
      .eq('id', id);
    if (error) throw error;
  },

  async cancel(id: string) {
    const { error } = await supabase.from('agendamentos').update({ status: 'cancelado' }).eq('id', id);
    if (error) throw error;
  },

  async reschedule(id: string, newDateTimeIso: string) {
    const { error } = await supabase
      .from('agendamentos')
      .update({ data_hora: newDateTimeIso, status: 'confirmado' })
      .eq('id', id);
    if (error) throw error;
  },

  async applyDiscount(id: string, valorOriginal: number, descontoValor: number, motivo: string) {
    const { error } = await supabase
      .from('agendamentos')
      .update({
        valor_original: valorOriginal,
        desconto_valor: descontoValor,
        desconto_motivo: motivo,
      })
      .eq('id', id);
    if (error) throw error;
  },

  async saveEvaluation(ev: Partial<EvaluationModel> & { agendamentoId: string }) {
    const payload: any = {
      agendamento_id: ev.agendamentoId,
      cliente_id: ev.clienteId,
      profissional_id: ev.profissionalId,
      nota: ev.nota,
      comentario: ev.comentario,
      tags: ev.tags,
      fotos: ev.fotos,
    };
    if (ev.id) {
      const { error } = await supabase.from('avaliacoes').update(payload).eq('id', ev.id);
      if (error) throw error;
    } else {
      // Resolve `clinica_id` a partir do agendamento (campo NOT NULL no banco).
      const { data: agRow, error: agErr } = await supabase
        .from('agendamentos')
        .select('clinica_id')
        .eq('id', ev.agendamentoId)
        .maybeSingle();
      if (agErr) throw agErr;
      payload.clinica_id = agRow?.clinica_id;
      const { error } = await supabase.from('avaliacoes').insert(payload);
      if (error) throw error;
    }
  },

  async listForProfessionalInRange(
    profId: string,
    fromIso: string,
    toIso: string,
    status?: AppointmentStatus | 'todos'
  ): Promise<AppointmentModel[]> {
    let q = supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('profissional_id', profId)
      .gte('data_hora', fromIso)
      .lte('data_hora', toIso)
      .order('data_hora', { ascending: true });
    if (status && status !== 'todos') q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map(mapRow);
  },

  /**
   * Atualiza status e/ou dados de pagamento. Replica a lógica de
   * `_updateStatus` do Flutter — usado para "Concluir", "Lançar pagamento",
   * "Confirmar", "Cancelar", "No-show", etc.
   *
   * `paymentData` é o objeto retornado pelo PaymentDialog quando há cobrança.
   */
  async updateStatusOrPayment(input: {
    appointmentId: string;
    newStatus: AppointmentStatus | 'pagar';
    appointmentSnapshot: AppointmentModel;
    paymentData?: Record<string, any>;
    descontoAplicadoPor?: string;
    activeCaixaId?: string | null;
    comissaoPercentualProfissional?: number;
  }) {
    const {
      appointmentId,
      newStatus,
      appointmentSnapshot: appt,
      paymentData,
      descontoAplicadoPor,
      activeCaixaId,
      comissaoPercentualProfissional,
    } = input;

    const updates: Record<string, any> = {};
    const nowIso = new Date().toISOString();

    if (
      (newStatus === 'pagar' || (newStatus === 'concluido' && paymentData)) &&
      comissaoPercentualProfissional !== undefined
    ) {
      const valorTotal = Number(
        paymentData?.valor_total ?? appt.valorTotal ?? appt.servicoPreco ?? 0
      );
      updates.valor_comissao = (valorTotal * comissaoPercentualProfissional) / 100;
    }

    if (newStatus === 'pagar') {
      if (paymentData) Object.assign(updates, paymentData);
      updates.pago = true;
      if (!appt.pago) updates.data_pagamento = nowIso;
    } else {
      updates.status = newStatus;
      if (paymentData) Object.assign(updates, paymentData);
      if (newStatus === 'concluido' && !appt.pago) {
        updates.pago = true;
        updates.data_pagamento = nowIso;
      }
    }

    if (
      paymentData &&
      typeof paymentData.desconto_valor === 'number' &&
      paymentData.desconto_valor > 0 &&
      descontoAplicadoPor
    ) {
      updates.desconto_aplicado_por = descontoAplicadoPor;
      updates.desconto_aplicado_em = nowIso;
    }

    if ((newStatus === 'concluido' || newStatus === 'pagar') && activeCaixaId) {
      updates.caixa_id = activeCaixaId;
    }

    const { error } = await supabase
      .from('agendamentos')
      .update(updates)
      .eq('id', appointmentId);
    if (error) throw error;
  },

  /** Reverte o pagamento de um agendamento — usado quando o profissional/admin
   * desfaz uma cobrança. Apaga vínculo com caixa, comissão e dados financeiros. */
  async markAsUnpaid(id: string) {
    const { error } = await supabase
      .from('agendamentos')
      .update({
        pago: false,
        caixa_id: null,
        forma_pagamento: null,
        data_pagamento: null,
        parcelas: 1,
        convenio_nome: null,
        valor_comissao: 0,
      })
      .eq('id', id);
    if (error) throw error;
  },

  /**
   * Pagamento online feito pelo próprio cliente (checkout do app), sem vínculo a
   * um caixa físico.
   * - `total`: marca pago=true e confirma o agendamento; os triggers do banco
   *   recalculam a comissão do profissional e lançam a entrada em `contas`
   *   (faturamento, status pago — com `caixa_id` nulo por ser online).
   * - `sinal`: paga só uma parte; mantém pago=false (restante na clínica), guarda
   *   `valor_pago` e `pagamento_tipo='sinal'`. Não lança em `contas` nem gera
   *   comissão ainda (evita contagem dupla); o faturamento/comissão cheios são
   *   reconhecidos quando o restante for cobrado na clínica.
   */
  async registrarPagamentoOnline(
    id: string,
    input: {
      formaPagamento: 'pix' | 'cartao_credito';
      parcelas?: number;
      tipo: 'total' | 'sinal';
      valorPago: number;
      /** Desconto de fidelidade aplicado no checkout (persiste no agendamento). */
      desconto?: {
        valorOriginal: number;
        descontoValor: number;
        descontoTipo: 'reais' | 'percentual';
        descontoMotivo: string;
        valorTotal: number; // preço final (com desconto)
      };
    },
  ) {
    const updates: Record<string, any> = {
      forma_pagamento: input.formaPagamento,
      parcelas: input.formaPagamento === 'cartao_credito' ? input.parcelas ?? 1 : 1,
      data_pagamento: new Date().toISOString(),
      valor_pago: input.valorPago,
      pagamento_tipo: input.tipo,
    };
    if (input.desconto) {
      updates.valor_original = input.desconto.valorOriginal;
      updates.desconto_valor = input.desconto.descontoValor;
      updates.desconto_tipo = input.desconto.descontoTipo;
      updates.desconto_motivo = input.desconto.descontoMotivo;
      updates.valor_total = input.desconto.valorTotal;
    }
    if (input.tipo === 'total') {
      updates.pago = true;
      // Pagamento adiantado integral confirma o agendamento.
      updates.status = 'confirmado';
    }
    const { error } = await supabase.from('agendamentos').update(updates).eq('id', id);
    if (error) throw error;
  },

  /** Troca o profissional responsável por um agendamento. */
  async switchProfessional(id: string, newProfId: string) {
    const { error } = await supabase
      .from('agendamentos')
      .update({ profissional_id: newProfId })
      .eq('id', id);
    if (error) throw error;
  },

  async uploadEvaluationPhotos(files: File[]): Promise<string[]> {
    const urls: string[] = [];
    for (const file of files) {
      const fileName = `${Date.now()}_${file.name.replace(/\s/g, '_')}`;
      const path = `public/${fileName}`;
      const { error } = await supabase.storage.from('avaliacoes').upload(path, file, {
        cacheControl: '3600',
        upsert: false,
      });
      if (error) throw error;
      const { data } = supabase.storage.from('avaliacoes').getPublicUrl(path);
      urls.push(data.publicUrl);
    }
    return urls;
  },
};
