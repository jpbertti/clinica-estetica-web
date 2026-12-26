import type { QueryData } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Tables, TablesInsert } from '@/types/database';
import { lerErro } from '@/lib/errors';
import { textos } from './evaluations';
import type {
  AppointmentModel,
  AppointmentStatus,
  EvaluationModel,
  PagamentoRecebido,
} from '@/types/models';
import { enviarImagemPublica, pastaDoUsuario } from '@/lib/uploadPublico';
import { unwrap } from '@/lib/appError';
import { t } from '@/i18n';

// Só as colunas que o mapRow lê (item 24). Fica de fora o acao_token, o token do
// link de confirmação do WhatsApp, que não precisa ir para o navegador.
const APPT_SELECT = `
  id, clinica_id, cliente_id, profissional_id, servico_id, data_hora, status, observacoes, criado_em,
  valor_total, valor_original, desconto_valor, desconto_motivo, desconto_tipo, desconto_aplicado_por,
  desconto_aplicado_em, pago, valor_pago, pagamento_tipo, forma_pagamento, parcelas, convenio_nome,
  data_pagamento, caixa_id, valor_comissao, reembolso_pendente, reembolsado_em, motivo_cancelamento, pacote_contratado_id, sessao_numero, valor_pago_online,
  presenca_confirmada_em, presenca_confirmada_por, presenca_aviso_em,
  clinica:clinica_id (nome_comercial),
  servicos:servico_id (nome, imagem_url, duracao_minutos, preco),
  cliente:perfis!cliente_id(nome_completo, avatar_url),
  profissional:perfis!profissional_id(nome_completo, avatar_url, cargo),
  evaluation:avaliacoes!agendamento_id (id, agendamento_id, cliente_id, profissional_id, nota, comentario, tags, fotos, criado_em),
  pacote_contratado:pacote_contratado_id ( pago_online, pacotes_templates!template_id ( titulo ) )
`;

// O embed `evaluation:avaliacoes!agendamento_id` vem como OBJETO (avaliacoes.agendamento_id
// é UNIQUE → relação 1-1 no PostgREST) ou, em outras versões, como array. Normaliza ambos.
type AvaliacaoEmbed = Pick<
  Tables<'avaliacoes'>,
  'id' | 'agendamento_id' | 'cliente_id' | 'profissional_id' | 'nota' | 'comentario' | 'tags' | 'fotos' | 'criado_em'
>;
const _consulta = () => supabase.from('agendamentos').select(APPT_SELECT);
type Linha = QueryData<ReturnType<typeof _consulta>>[number];

const mapEvaluation = (raw: AvaliacaoEmbed | AvaliacaoEmbed[] | null | undefined): EvaluationModel | undefined => {
  const ev = Array.isArray(raw) ? raw[0] : raw;
  if (!ev) return undefined;
  return {
    id: ev.id,
    agendamentoId: ev.agendamento_id,
    clienteId: ev.cliente_id,
    profissionalId: ev.profissional_id,
    nota: ev.nota,
    comentario: ev.comentario,
    tags: textos(ev.tags),
    fotos: textos(ev.fotos),
    criadoEm: ev.criado_em,
  };
};

const mapRow = (row: Linha): AppointmentModel & { evaluation?: EvaluationModel | null } => ({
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
  pagamentoTipo: row.pagamento_tipo as AppointmentModel['pagamentoTipo'],
  formaPagamento: row.forma_pagamento,
  parcelas: row.parcelas,
  convenioNome: row.convenio_nome,
  dataPagamento: row.data_pagamento,
  caixaId: row.caixa_id,
  valorComissao: row.valor_comissao,
  reembolsoPendente: !!row.reembolso_pendente,
  reembolsadoEm: row.reembolsado_em,
  motivoCancelamento: row.motivo_cancelamento,
  presencaConfirmadaEm: row.presenca_confirmada_em,
  presencaConfirmadaPor: (row.presenca_confirmada_por as 'cliente' | 'clinica' | null) ?? null,
  presencaAvisoEm: row.presenca_aviso_em,
  pacoteContratadoId: row.pacote_contratado_id,
  pacoteNome: row.pacote_contratado?.pacotes_templates?.titulo,
  valorPagoOnline: Number(row.valor_pago_online ?? 0),
  pacotePagoOnline: !!row.pacote_contratado?.pago_online,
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

/** Meia-noite de hoje: divide Próximos e Histórico da cliente. */
const inicioDeHoje = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

/** Nada gravado: outra pessoa mudou o pagamento antes, ou a permissão saiu. */
const conferirMudou = (linhas: { id: string }[] | null) => {
  if (!linhas?.length) throw new Error(t('registrarPagamento.mudouAntes'));
};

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
    const data = await unwrap(q);
    return (data ?? []).map(mapRow);
  },

  async getPastForUser(userId: string): Promise<AppointmentModel[]> {
    // Encerrados (concluído, cancelado, falta) e tudo o que é de um dia anterior.
    const data = await unwrap(supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .or(`cliente_id.eq.${userId},profissional_id.eq.${userId}`)
      .or(
        `status.in.(cancelado,concluido,ausente,no_show),data_hora.lt.${inicioDeHoje()}`
      )
      .order('data_hora', { ascending: false }));
    return (data ?? []).map(mapRow);
  },

  async listByPackageContract(contratoId: string): Promise<AppointmentModel[]> {
    const data = await unwrap(supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('pacote_contratado_id', contratoId)
      .order('sessao_numero', { ascending: true }));
    return (data ?? []).map(mapRow);
  },

  /** O de hoje continua aqui até o fim do dia, mesmo depois de começar (T-25). */
  async getUpcoming(userId: string): Promise<AppointmentModel[]> {
    const data = await unwrap(supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .or(`cliente_id.eq.${userId},profissional_id.eq.${userId}`)
      .gte('data_hora', inicioDeHoje())
      .in('status', ['pendente', 'confirmado'])
      .order('data_hora', { ascending: true }));
    return (data ?? []).map(mapRow);
  },

  /** Próximos atendimentos da profissional na clínica ativa (T-12). */
  async getUpcomingForProfessional(profId: string, clinicaId: string): Promise<AppointmentModel[]> {
    const data = await unwrap(supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('profissional_id', profId)
      .gte('data_hora', new Date().toISOString())
      .neq('status', 'cancelado')
      .neq('status', 'concluido')
      .order('data_hora', { ascending: true }));
    return (data ?? []).map(mapRow);
  },

  async getUserAppointments(userId: string) {
    const data = await unwrap(supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .or(`cliente_id.eq.${userId},profissional_id.eq.${userId}`)
      .neq('status', 'cancelado')
      .order('data_hora', { ascending: true }));
    return (data ?? []).map(mapRow);
  },

  async getById(id: string) {
    const data = await unwrap(supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('id', id)
      .maybeSingle());
    return data ? mapRow(data) : null;
  },

  /**
   * Agendamentos não cancelados do cliente entre `inicio` e `fim` (ISO), para
   * checar choque de horário. Falha lança: sem a resposta não dá para saber se há conflito.
   */
  async doClienteNoPeriodo(clienteId: string, inicio: string, fim: string) {
    return unwrap(supabase
      .from('agendamentos')
      .select(
        'id, data_hora, status, servicos:servico_id(nome, duracao_minutos), perfis:perfis!profissional_id(nome_completo)'
      )
      .eq('cliente_id', clienteId)
      .neq('status', 'cancelado')
      .gte('data_hora', inicio)
      .lte('data_hora', fim));
  },

  /** Agendamentos não cancelados do profissional entre `inicio` e `fim` (ISO). Falha lança. */
  async doProfissionalNoPeriodo(profissionalId: string, inicio: string, fim: string) {
    return unwrap(supabase
      .from('agendamentos')
      .select('id, data_hora, status, servicos:servico_id(nome, duracao_minutos)')
      .eq('profissional_id', profissionalId)
      .neq('status', 'cancelado')
      .gte('data_hora', inicio)
      .lte('data_hora', fim));
  },

  /**
   * Aviso do limite de reservas da cliente logada nesta clínica (3 pendentes
   * futuros, 5 por hora), ou null. O banco também recusa no insert.
   */
  async limiteReserva(clinicaId: string): Promise<string | null> {
    const data = await unwrap(supabase.rpc('limite_reserva_cliente', { p_clinica: clinicaId }));
    return data ?? null;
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
    const data = await unwrap(supabase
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
      .single());
    return mapRow(data);
  },

  async updateStatus(id: string, status: AppointmentStatus, observacoes?: string) {
    await unwrap(supabase
      .from('agendamentos')
      .update({ status, observacoes })
      .eq('id', id));
  },

  async cancel(id: string) {
    await unwrap(supabase.from('agendamentos').update({ status: 'cancelado' }).eq('id', id));
  },

  async reschedule(id: string, newDateTimeIso: string) {
    await unwrap(supabase
      .from('agendamentos')
      .update({ data_hora: newDateTimeIso, status: 'confirmado' })
      .eq('id', id));
  },

  /** Cancelamento pela equipe; `devolver` diz se o que a cliente já pagou volta para ela (T-38). */
  async cancelarPelaEquipe(id: string, devolver: boolean): Promise<{ reembolsoPendente: boolean }> {
    const data = await unwrap(supabase.rpc('cancelar_pela_equipe', { p_agendamento: id, p_devolver: devolver }));
    const r = data as { reembolso_pendente?: boolean } | null;
    return { reembolsoPendente: !!r?.reembolso_pendente };
  },

  /** A clínica já devolveu o que entrou no balcão: sai do caixa aberto e a cliente é avisada. Devolve o valor. */
  async registrarReembolso(id: string): Promise<number> {
    return Number(await unwrap(supabase.rpc('registrar_reembolso_agendamento', { p_agendamento: id })) ?? 0);
  },

  /**
   * Cancelamento pelo próprio cliente (RPC no servidor, respeita o prazo da
   * clínica). Se já havia pagamento, volta `reembolsoPendente: true`.
   * Erros vêm como código (`prazo_expirado`, `status_invalido`...): traduza
   * com `clientApptErrorKey`.
   */
  async cancelarComoCliente(id: string, motivo?: string): Promise<{ reembolsoPendente: boolean }> {
    const data = await unwrap(supabase.rpc('cliente_cancelar_agendamento', {
      p_agendamento: id,
      p_motivo: motivo,
    }));
    const r = data as { reembolso_pendente?: boolean } | null;
    return { reembolsoPendente: !!r?.reembolso_pendente };
  },

  /** Reagendamento pelo próprio cliente (RPC; valida prazo, bloqueios e conflitos). */
  async reagendarComoCliente(id: string, newDateTimeIso: string) {
    await unwrap(supabase.rpc('cliente_reagendar_agendamento', {
      p_agendamento: id,
      p_nova_data: newDateTimeIso,
    }));
  },

  async applyDiscount(id: string, valorOriginal: number, descontoValor: number, motivo: string) {
    await unwrap(supabase
      .from('agendamentos')
      .update({
        valor_original: valorOriginal,
        desconto_valor: descontoValor,
        desconto_motivo: motivo,
      })
      .eq('id', id));
  },

  async saveEvaluation(ev: Partial<EvaluationModel> & { agendamentoId: string }) {
    const payload: Partial<TablesInsert<'avaliacoes'>> = {
      agendamento_id: ev.agendamentoId,
      cliente_id: ev.clienteId,
      profissional_id: ev.profissionalId,
      nota: ev.nota,
      comentario: ev.comentario,
      tags: ev.tags,
      fotos: ev.fotos,
    };
    if (ev.id) {
      await unwrap(supabase.from('avaliacoes').update(payload).eq('id', ev.id));
    } else {
      // Resolve `clinica_id` a partir do agendamento (campo NOT NULL no banco).
      const { data: agRow, error: agErr } = await supabase
        .from('agendamentos')
        .select('clinica_id')
        .eq('id', ev.agendamentoId)
        .maybeSingle();
      if (agErr) throw agErr;
      payload.clinica_id = agRow?.clinica_id;
      await unwrap(supabase.from('avaliacoes').insert(payload as TablesInsert<'avaliacoes'>));
    }
  },

  async listForProfessionalInRange(
    clinicaId: string,
    profId: string,
    fromIso: string,
    toIso: string,
    status?: AppointmentStatus | 'todos'
  ): Promise<AppointmentModel[]> {
    let q = supabase
      .from('agendamentos')
      .select(APPT_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('profissional_id', profId)
      .gte('data_hora', fromIso)
      .lte('data_hora', toIso)
      .order('data_hora', { ascending: true });
    if (status && status !== 'todos') q = q.eq('status', status);
    const data = await unwrap(q);
    return (data ?? []).map(mapRow);
  },

  /**
   * Recebe o pagamento do atendimento. Cupom, pontos, valores, caixa e status
   * entram numa operação só no banco (receber_atendimento): ou tudo é gravado,
   * ou nada. Recusa quem não tem Caixa, caixa fechado e atendimento já pago.
   */
  async receberPagamento(input: {
    agendamentoId: string;
    caixaId: string;
    pagamento: PagamentoRecebido;
    concluir: boolean;
  }) {
    const { cupom_codigo, recompensa_id, ...pagamento } = input.pagamento;
    await unwrap(supabase.rpc('receber_atendimento', {
      p_agendamento: input.agendamentoId,
      p_caixa: input.caixaId,
      p_pagamento: { ...pagamento },
      p_concluir: input.concluir,
      p_cupom: cupom_codigo ?? undefined,
      p_recompensa: recompensa_id ?? undefined,
    }));
  },

  /** Corrige um pagamento já lançado; o banco acerta o lançamento do caixa junto (T-09). */
  async corrigirPagamento(id: string, pagamento: PagamentoRecebido, quem: string | null) {
    const { cupom_codigo: _cupom, recompensa_id: _recompensa, ...dados } = pagamento;
    conferirMudou(await unwrap(supabase
      .from('agendamentos')
      .update({
        ...dados,
        ...(dados.desconto_valor > 0 && quem ? { desconto_aplicado_por: quem, desconto_aplicado_em: new Date().toISOString() } : {}),
      })
      .eq('id', id)
      .eq('pago', true)
      .select('id')));
  },

  /** Desfaz o pagamento; o banco tira o lançamento do caixa (ou lança o estorno) e os pontos. */
  async markAsUnpaid(id: string) {
    conferirMudou(await unwrap(supabase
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
      .eq('id', id)
      .eq('pago', true)
      .select('id')));
  },

  /** Troca o profissional responsável por um agendamento. */
  async switchProfessional(id: string, newProfId: string) {
    await unwrap(supabase
      .from('agendamentos')
      .update({ profissional_id: newProfId })
      .eq('id', id));
  },

  async uploadEvaluationPhotos(files: File[]): Promise<string[]> {
    // Pasta da própria pessoa (item 2.7).
    const pasta = await pastaDoUsuario();
    const urls: string[] = [];
    for (const original of files) {
      urls.push(await enviarImagemPublica('avaliacoes', pasta, original, { prefixo: 'avaliacao', maxDim: 1600 }));
    }
    return urls;
  },
};

/** Chave de tradução para os erros das RPCs de cancelar/reagendar do cliente. */
export function clientApptErrorKey(e: unknown): string | null {
  const msg = lerErro(e).msg;
  const code = ['prazo_expirado', 'status_invalido', 'horario_bloqueado', 'data_invalida', 'mesmo_horario', 'sem_permissao', 'nao_encontrado']
    .find((c) => msg === c || msg.startsWith(c));
  return code ? `erroAgendamento.${code}` : null;
}
