import { supabase } from '@/lib/supabase';
import type { CaixaModel } from '@/types/models';

const map = (row: any): CaixaModel => ({
  id: row.id,
  saldoInicial: Number(row.saldo_inicial ?? 0),
  saldoFinalReal: row.saldo_final_real,
  abertoPor: row.usuario_id,
  abertoPorNome: row.usuario?.nome_completo ?? null,
  abertoEm: row.aberto_em,
  fechadoEm: row.fechado_em,
  status: row.status,
  observacoes: row.observacoes,
});

const CAIXA_SELECT = '*, usuario:usuario_id ( nome_completo )';

export interface CaixaDetailedStats {
  totalEntradas: number;
  totalSaidas: number;
  totalApenasSaidas: number;
  totalSangrias: number;
  numMovimentacoes: number;
  porMeioPagamento: Record<
    string,
    { valorTotal: number; transacoes: any[] }
  >;
  saidasDetalhes: any[];
  sangriasDetalhes: any[];
  entradasOutras: any[];
  entradasAgendamentos: any[];
}

const FORMAS = ['dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia', 'convenio', 'outro'];

export const caixaRepo = {
  async current(clinicaId: string): Promise<CaixaModel | null> {
    const { data, error } = await supabase
      .from('caixas')
      .select(CAIXA_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('status', 'aberto')
      .order('aberto_em', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data ? map(data) : null;
  },

  async history(clinicaId: string): Promise<CaixaModel[]> {
    const { data, error } = await supabase
      .from('caixas')
      .select(CAIXA_SELECT)
      .eq('clinica_id', clinicaId)
      .order('aberto_em', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(map);
  },

  async open(clinicaId: string, saldoInicial: number, usuarioId: string, observacoes?: string) {
    const { data, error } = await supabase
      .from('caixas')
      .insert({
        clinica_id: clinicaId,
        saldo_inicial: saldoInicial,
        usuario_id: usuarioId,
        aberto_em: new Date().toISOString(),
        status: 'aberto',
        observacoes,
      })
      .select('*')
      .single();
    if (error) throw error;
    return map(data);
  },

  async close(id: string, saldoFinalReal: number, observacoes?: string) {
    const { error } = await supabase
      .from('caixas')
      .update({
        saldo_final_real: saldoFinalReal,
        fechado_em: new Date().toISOString(),
        status: 'fechado',
        observacoes,
      })
      .eq('id', id);
    if (error) throw error;
  },

  async update(id: string, updates: { saldoFinalReal?: number; observacoes?: string }) {
    const payload: Record<string, any> = {};
    if (updates.saldoFinalReal !== undefined) payload.saldo_final_real = updates.saldoFinalReal;
    if (updates.observacoes !== undefined) payload.observacoes = updates.observacoes;
    const { error } = await supabase.from('caixas').update(payload).eq('id', id);
    if (error) throw error;
  },

  /** Reabre caixa fechado — só permite se não houver outro aberto na MESMA clínica. */
  async reopen(clinicaId: string, id: string) {
    const open = await this.current(clinicaId);
    if (open && open.id !== id) {
      throw new Error('Já existe outro caixa aberto nesta clínica. Feche-o antes de reabrir este.');
    }
    const { error } = await supabase
      .from('caixas')
      .update({ status: 'aberto', fechado_em: null })
      .eq('id', id);
    if (error) throw error;
  },

  /** Registra retirada/sangria como entrada em `contas` (categoria 'sangria'). */
  async registrarSangria(input: {
    clinicaId: string;
    caixaId: string;
    valor: number;
    motivo: string;
    meio: string;
    usuarioId: string;
  }) {
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('contas').insert({
      clinica_id: input.clinicaId,
      titulo: `Sangria: ${input.motivo}`,
      descricao: `Retirada de caixa (${input.meio})`,
      valor: input.valor,
      tipo_conta: 'pagar',
      status_pagamento: 'pago',
      categoria: 'sangria',
      data_vencimento: nowIso,
      data_pagamento: nowIso,
      caixa_id: input.caixaId,
      criado_por: input.usuarioId,
      forma_pagamento: input.meio,
    });
    if (error) throw error;
  },

  /** Registra entrada/saída manual em `contas`. */
  async registrarMovimento(input: {
    clinicaId: string;
    caixaId: string;
    valor: number;
    titulo: string;
    descricao?: string;
    tipo: 'entrada' | 'saida';
    formaPagamento?: string;
    usuarioId: string;
  }) {
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('contas').insert({
      clinica_id: input.clinicaId,
      titulo: input.titulo,
      descricao: input.descricao,
      valor: input.valor,
      tipo_conta: input.tipo === 'entrada' ? 'receber' : 'pagar',
      status_pagamento: 'pago',
      categoria: 'geral',
      data_vencimento: nowIso,
      data_pagamento: nowIso,
      caixa_id: input.caixaId,
      criado_por: input.usuarioId,
      forma_pagamento: input.formaPagamento,
    });
    if (error) throw error;
  },

  /** Estatísticas detalhadas: entradas (agendamentos + contas), saídas, sangrias, breakdown por forma.
   *
   * IMPORTANTE: existe um trigger no Postgres (`fn_processar_venda_agendamento`)
   * que insere uma linha em `contas` com `categoria='procedimento'` toda vez
   * que um agendamento é marcado como pago. Isso significa que cada pagamento
   * de atendimento existe em DUAS tabelas. Para evitar contar duas vezes,
   * pulamos as contas com essa categoria (a fonte canônica é `agendamentos`).
   */
  async getDetailedStats(caixaId: string): Promise<CaixaDetailedStats> {
    const [agendamentos, contas] = await Promise.all([
      supabase
        .from('agendamentos')
        .select(
          '*, servicos(nome), cliente:cliente_id(nome_completo), profissional:profissional_id(nome_completo)'
        )
        .eq('caixa_id', caixaId)
        .eq('pago', true),
      supabase
        .from('contas')
        .select('*, cliente:cliente_id(nome_completo), profissional:profissional_id(nome_completo)')
        .eq('caixa_id', caixaId)
        .eq('status_pagamento', 'pago'),
    ]);

    const porMeio: Record<string, { valorTotal: number; transacoes: any[] }> = {};
    for (const m of FORMAS) porMeio[m] = { valorTotal: 0, transacoes: [] };

    let totalEntradas = 0;
    let totalSaidas = 0;
    let totalApenasSaidas = 0;
    let totalSangrias = 0;
    let numMovimentacoes = 0;
    const saidasDetalhes: any[] = [];
    const sangriasDetalhes: any[] = [];
    const entradasOutras: any[] = [];

    for (const ag of agendamentos.data ?? []) {
      const valor = Number(ag.valor_total ?? 0);
      totalEntradas += valor;
      numMovimentacoes++;
      const forma = (ag.forma_pagamento ?? 'outro') as string;
      const bucket = porMeio[forma] ?? porMeio['outro'];
      bucket.valorTotal += valor;
      bucket.transacoes.push({ ...ag, _origem: 'agendamento' });
    }

    for (const c of contas.data ?? []) {
      const valor = Number(c.valor ?? 0);
      const cat = String(c.categoria ?? '');
      const tipo = String(c.tipo_conta ?? '');
      // Dedup: pagamentos de agendamento já foram contados acima — o trigger
      // do banco gera uma `contas` espelhada com `categoria='procedimento'`.
      if (cat === 'procedimento') continue;
      if (cat === 'sangria' || cat === 'retirada') {
        totalSangrias += valor;
        totalSaidas += valor;
        numMovimentacoes++;
        sangriasDetalhes.push(c);
      } else if (tipo === 'pagar') {
        totalApenasSaidas += valor;
        totalSaidas += valor;
        numMovimentacoes++;
        saidasDetalhes.push(c);
      } else if (tipo === 'receber') {
        totalEntradas += valor;
        numMovimentacoes++;
        const forma = (c.forma_pagamento ?? 'outro') as string;
        const bucket = porMeio[forma] ?? porMeio['outro'];
        bucket.valorTotal += valor;
        bucket.transacoes.push({ ...c, _origem: 'conta' });
        entradasOutras.push(c);
      }
    }

    return {
      totalEntradas,
      totalSaidas,
      totalApenasSaidas,
      totalSangrias,
      numMovimentacoes,
      porMeioPagamento: porMeio,
      saidasDetalhes,
      sangriasDetalhes,
      entradasOutras,
      entradasAgendamentos: agendamentos.data ?? [],
    };
  },
};
