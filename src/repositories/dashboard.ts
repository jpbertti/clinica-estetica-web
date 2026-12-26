import { supabase } from '@/lib/supabase';
import type { Json, Tables } from '@/types/database';
import { diaMes, horaMin } from '@/utils/format';
import { unwrap } from '@/lib/appError';
import { todasAsLinhas } from '@/lib/todasAsLinhas';
import { resumoDaDistribuicao, type Distribuicao, type ResumoSatisfacao } from '@/features/satisfacao/satisfacao';

export interface DashboardStats {
  /** Tudo o que entrou no período (igual à "Receita bruta" do Resultado do mês). */
  faturamento: number;
  faturamentoProcedimentos: number;
  faturamentoProdutos: number;
  faturamentoPacotes: number;
  /** Entradas avulsas: suprimento, taxa de cancelamento e outras. */
  faturamentoOutras: number;
  /** Devoluções pagas no período; não descontam o faturamento. */
  estornos: number;
  /** Agendamentos do período (qualquer status), por data_hora. */
  totalAtendimentos: number;
  /** Distintos de clientes da clínica (base, todo o histórico). */
  totalClientes: number;
  /** Procedimentos concluídos no período. */
  totalProcedimentos: number;
  /** Avaliações no período. */
  totalAvaliacoes: number;
  /** Índice de satisfação, média e distribuição das notas do período (12.5). */
  satisfacao: ResumoSatisfacao;
  confirmados: number;
  cancelados: number;
  noShow: number;
  lembretesEnviados: number;
  lembretesNaoEnviados: number;
}

export interface DashboardAtividade {
  id: string;
  tipo: string; // 'agendamento' | 'cliente' | 'configuracao' | 'reagendamento' | ...
  titulo: string;
  descricao: string;
  criadoEm: string; // ISO
  isLida: boolean;
  metadata?: Record<string, unknown> | null;
  actorName?: string | null;
}

const parseMetadata = (raw: unknown): Record<string, unknown> | null => {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  return null;
};

const mapActivity = (
  row: Tables<'dashboard_atividades'> & { actor?: { nome_completo: string } | null },
): DashboardAtividade => ({
  id: row.id,
  tipo: row.tipo,
  titulo: row.titulo,
  descricao: row.descricao ?? '',
  criadoEm: row.criado_em,
  isLida: row.is_lida ?? false,
  metadata: parseMetadata(row.metadata),
  actorName: row.actor?.nome_completo ?? null,
});

/**
 * Para tipos 'agendamento'/'confirmacao'/'reagendamento': se o metadata trouxer
 * `data_hora`/`duracao_minutos`/`cliente`/`profissional`/`procedimento`, reescreve
 * a descrição em horário local com intervalo. Caso contrário, retorna `descricao`
 * direto. Mesma lógica do `DashboardAtividade.displayDescription` do Flutter.
 */
/** Os gatilhos do banco gravam "R$ 89.00"; na tela o valor sai no formato brasileiro. */
const dinheiroBR = (s: string | null | undefined) =>
  (s ?? '').replace(/R\$\s?(\d+(?:\.\d{1,2})?)(?![\d,]|\.\d)/g, (_, n) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(n)),
  );

export function activityDisplayDescription(a: DashboardAtividade): string {
  return dinheiroBR(descricaoBase(a));
}

function descricaoBase(a: DashboardAtividade): string {
  if (!a.metadata) return a.descricao;
  const tipo = a.tipo;
  if (tipo !== 'agendamento' && tipo !== 'confirmacao' && tipo !== 'reagendamento') {
    return a.descricao;
  }
  try {
    const dh = a.metadata['data_hora'];
    const dur = Number(a.metadata['duracao_minutos']);
    if (!dh || !dur) return a.descricao;
    const start = new Date(String(dh));
    const end = new Date(start.getTime() + dur * 60_000);
    const dia = diaMes(start);
    const interval = `${horaMin(start)} - ${horaMin(end)}`;
    const cliente = a.metadata['cliente'] ?? 'Cliente';
    const prof = a.metadata['profissional'] ?? 'Profissional';
    const proc = a.metadata['procedimento'] ?? 'Procedimento';
    if (tipo === 'agendamento') {
      return `Novo agendamento: ${proc} com ${prof} às ${interval} no dia ${dia}.`;
    }
    if (tipo === 'confirmacao') {
      return `${cliente} confirmou ${proc} com ${prof} para ${interval} no dia ${dia}.`;
    }
  } catch (e) {
    console.warn('activityDisplayDescription erro:', e);
  }
  return a.descricao;
}

export type TipoEntrada = 'servicos' | 'pacotes' | 'produtos' | 'outras' | 'estornos';

function tipoDaEntrada(tipoConta: string, categoria: string | null): TipoEntrada {
  if (tipoConta === 'pagar') return 'estornos';
  if (categoria === 'procedimento') return 'servicos';
  if (categoria === 'pacote') return 'pacotes';
  if (categoria === 'venda_produto') return 'produtos';
  return 'outras';
}

export const dashboardRepo = {
  /**
   * Estatísticas para um intervalo, ESCOPADAS por clínica.
   * Faturamento = o que entrou em `contas` (atendimentos, produtos, pacotes e
   * outras entradas), pela data do pagamento: a mesma conta dos relatórios e do
   * Resultado do mês.
   */
  async getStats(clinicaId: string, start: Date, end: Date): Promise<DashboardStats> {
    // Somado no banco: a API devolve no máximo 1.000 linhas por consulta, e
    // somar aqui cortava os totais das clínicas com mais movimento.
    const data = await unwrap(supabase.rpc('painel_resumo', {
      p_clinica: clinicaId,
      p_inicio: start.toISOString(),
      p_fim: end.toISOString(),
    }));
    const d = (data ?? {}) as Record<string, unknown>;
    const n = (k: string) => Number(d[k] ?? 0);
    const notas = Array.isArray(d.notas) ? d.notas.map(Number) : [];
    const satisfacao = resumoDaDistribuicao([0, 1, 2, 3, 4].map((i) => notas[i] ?? 0) as Distribuicao);

    return {
      faturamento: n('procedimentos') + n('produtos') + n('pacotes') + n('outras'),
      faturamentoProcedimentos: n('procedimentos'),
      faturamentoProdutos: n('produtos'),
      faturamentoPacotes: n('pacotes'),
      faturamentoOutras: n('outras'),
      estornos: n('estornos'),
      totalAtendimentos: n('atendimentos'),
      totalClientes: n('clientes'),
      totalProcedimentos: n('concluidos'),
      totalAvaliacoes: satisfacao.total,
      satisfacao,
      confirmados: n('confirmados'),
      cancelados: n('cancelados'),
      noShow: n('faltas'),
      lembretesEnviados: n('lembretes_enviados'),
      lembretesNaoEnviados: n('lembretes_nao_enviados'),
    };
  },

  /* ===========================
   *  Drill-down dos cards do dashboard
   * =========================== */

  /** Agendamentos do período, por data_hora e (opcional) lista de status. */
  async listAgendamentos(
    clinicaId: string,
    start: Date,
    end: Date,
    opts: { statuses?: string[] } = {},
  ) {
    let q = supabase
      .from('agendamentos')
      .select(
        'id, data_hora, status, valor_total, pago, cliente:perfis!cliente_id(nome_completo, telefone), servico:servicos(nome), profissional:perfis!profissional_id(nome_completo)',
      )
      .eq('clinica_id', clinicaId);
    q = q
      .gte('data_hora', start.toISOString())
      .lte('data_hora', end.toISOString())
      .order('data_hora', { ascending: false });
    if (opts.statuses && opts.statuses.length) q = q.in('status', opts.statuses);
    const lista = q.order('id');
    return todasAsLinhas((de, ate) => lista.range(de, ate));
  },

  /** Base de clientes (distintos) com agendamento na clínica. */
  async listClientesBase(clinicaId: string) {
    const data = await todasAsLinhas((de, ate) => supabase
      .from('agendamentos')
      .select('cliente_id, cliente:perfis!cliente_id(nome_completo, telefone, email)')
      .eq('clinica_id', clinicaId)
      .order('id')
      .range(de, ate));
    const seen = new Map<string, (typeof data)[number]['cliente']>();
    for (const r of data ?? []) {
      const id = r.cliente_id;
      if (id && !seen.has(id)) seen.set(id, r.cliente);
    }
    return Array.from(seen.entries()).map(([id, c]) => ({ id, ...(c ?? {}) }));
  },

  /** Avaliações do período. */
  async listAvaliacoes(clinicaId: string, start: Date, end: Date) {
    const data = await todasAsLinhas((de, ate) => supabase
      .from('avaliacoes')
      .select(
        'id, nota, comentario, criado_em, cliente:perfis!cliente_id(nome_completo), profissional:perfis!profissional_id(nome_completo), agendamentos:agendamento_id(data_hora, servicos(nome))',
      )
      .eq('clinica_id', clinicaId)
      .gte('criado_em', start.toISOString())
      .lte('criado_em', end.toISOString())
      .order('criado_em', { ascending: false })
      .order('id')
      .range(de, ate));
    return data ?? [];
  },

  /** Lembretes (WhatsApp) do período. `enviados` filtra enviado/simulado×falha. */
  async listLembretes(clinicaId: string, start: Date, end: Date, enviados?: boolean) {
    const data = await todasAsLinhas((de, ate) => supabase
      .from('lembretes_log')
      .select(
        'id, status, telefone, criado_em, erro, agendamento:agendamento_id(data_hora, cliente:perfis!cliente_id(nome_completo), servicos(nome))',
      )
      .eq('clinica_id', clinicaId)
      .gte('criado_em', start.toISOString())
      .lte('criado_em', end.toISOString())
      .order('criado_em', { ascending: false })
      .order('id')
      .range(de, ate));
    const rows = data ?? [];
    if (enviados === undefined) return rows;
    return rows.filter((r) => {
      const ok = r.status === 'enviado' || r.status === 'simulado';
      return enviados ? ok : !ok;
    });
  },

  /** O dinheiro que entrou no período e as devoluções, com o tipo de cada
   *  lançamento (os mesmos de `painel_resumo`). */
  async listEntradas(clinicaId: string, start: Date, end: Date) {
    const data = await todasAsLinhas((de, ate) => supabase
      .from('contas')
      .select('id, titulo, descricao, categoria, tipo_conta, valor, data_pagamento, cliente:perfis!cliente_id(nome_completo)')
      .eq('clinica_id', clinicaId)
      .eq('status_pagamento', 'pago')
      .or('tipo_conta.eq.receber,categoria.eq.estorno')
      .gte('data_pagamento', start.toISOString())
      .lte('data_pagamento', end.toISOString())
      .order('data_pagamento', { ascending: false })
      .order('id')
      .range(de, ate));
    return (data ?? []).map((c) => ({ ...c, tipo: tipoDaEntrada(c.tipo_conta, c.categoria) }));
  },

  async getRecentAppointments(clinicaId: string, limit = 5) {
    const data = await unwrap(supabase
      .from('agendamentos')
      .select(`
        id, data_hora, status,
        cliente:perfis!cliente_id( nome_completo ),
        servico:servicos ( nome, preco )
      `)
      .eq('clinica_id', clinicaId)
      .order('data_hora', { ascending: false })
      .limit(limit));
    return data ?? [];
  },

  async getRecentActivities(clinicaId: string, limit = 5): Promise<DashboardAtividade[]> {
    const data = await unwrap(supabase
      .from('dashboard_atividades')
      .select('*, actor:perfis(nome_completo)')
      .eq('clinica_id', clinicaId)
      .order('criado_em', { ascending: false })
      .limit(limit));
    return (data ?? []).map(mapActivity);
  },

  async getAllActivities(
    clinicaId: string,
    filters?: {
      start?: Date;
      end?: Date;
      userId?: string;
      tipo?: string;
      newestFirst?: boolean;
      /** Quantas trazer (a tela pede mais com "Mostrar mais"). */
      limite?: number;
    },
  ): Promise<DashboardAtividade[]> {
    let q = supabase
      .from('dashboard_atividades')
      .select('*, actor:perfis(nome_completo)')
      .eq('clinica_id', clinicaId);
    if (filters?.start) q = q.gte('criado_em', filters.start.toISOString());
    if (filters?.end) q = q.lte('criado_em', filters.end.toISOString());
    if (filters?.userId) q = q.eq('user_id', filters.userId);
    if (filters?.tipo) q = q.eq('tipo', filters.tipo);
    const data = await unwrap(q
      .order('criado_em', { ascending: !(filters?.newestFirst ?? true) })
      .limit(filters?.limite ?? 100));
    return (data ?? []).map(mapActivity);
  },

  async getActivityById(id: string): Promise<DashboardAtividade | null> {
    const data = await unwrap(supabase
      .from('dashboard_atividades')
      .select('*, actor:perfis(nome_completo)')
      .eq('id', id)
      .maybeSingle());
    return data ? mapActivity(data) : null;
  },

  async markActivityRead(id: string) {
    await unwrap(supabase
      .from('dashboard_atividades')
      .update({ is_lida: true })
      .eq('id', id));
  },

  async markAllActivitiesRead(clinicaId: string) {
    await unwrap(supabase
      .from('dashboard_atividades')
      .update({ is_lida: true })
      .eq('clinica_id', clinicaId)
      .eq('is_lida', false));
  },

  async countUnreadActivities(clinicaId: string): Promise<number> {
    const { count, error } = await supabase
      .from('dashboard_atividades')
      .select('id', { count: 'exact', head: true })
      .eq('clinica_id', clinicaId)
      .eq('is_lida', false);
    if (error) return 0;
    return count ?? 0;
  },

  async logActivity(input: {
    clinicaId: string;
    tipo: string;
    titulo: string;
    descricao: string;
    userId?: string;
    metadata?: Record<string, Json>;
  }) {
    try {
      // O servidor grava em nome de quem chamou (input.userId é ignorado).
      await supabase.rpc('registrar_atividade', {
        p_clinica: input.clinicaId,
        p_tipo: input.tipo,
        p_titulo: input.titulo,
        p_descricao: input.descricao,
        p_metadata: input.metadata ?? {},
      });
    } catch (e) {
      console.warn('Falha ao logar atividade dashboard:', e);
    }
  },

  /** Membros (admin/profissional) de UMA clínica. */
  async getClinicMembers(
    clinicaId: string,
  ): Promise<{ id: string; nome_completo: string; tipo: string; email: string }[]> {
    const { data, error } = await supabase
      .from('profissional_clinicas')
      .select('profissional:perfis!profissional_id(id, nome_completo, tipo, email)')
      .eq('clinica_id', clinicaId)
      .eq('ativo', true);
    if (error) return [];
    return (data ?? []).flatMap((r) => (r.profissional ? [r.profissional] : []));
  },
};
