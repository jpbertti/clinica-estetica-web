import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';
import type { CaixaModel, CaixaStatus } from '@/types/models';
import { AppError, unwrap } from '@/lib/appError';

const map = (row: Tables<'caixas'> & { usuario?: { nome_completo: string } | null }): CaixaModel => ({
  id: row.id,
  saldoInicial: Number(row.saldo_inicial ?? 0),
  saldoFinalReal: row.saldo_final_real,
  abertoPor: row.usuario_id,
  abertoPorNome: row.usuario?.nome_completo ?? null,
  abertoEm: row.aberto_em,
  fechadoEm: row.fechado_em,
  status: row.status as CaixaStatus,
  observacoes: row.observacoes,
});

/** O banco só deixa um caixa aberto por clínica (índice único). */
const CAIXA_JA_ABERTO = 'Já existe um caixa aberto nesta clínica. Atualize a tela para usar o caixa aberto, ou feche-o antes de abrir outro.';

/** Nada gravado: a permissão saiu ou o caixa mudou em outra tela. */
const CAIXA_NAO_FECHOU = 'O caixa não foi fechado. Confira com o admin se você ainda tem a permissão Caixa.';

const CAIXA_SELECT = '*, usuario:perfis!usuario_id( nome_completo )';

/** Lançamento de `contas` com os nomes de cliente e profissional. */
export type ContaCaixa = Tables<'contas'> & {
  cliente: { nome_completo: string } | null;
  profissional: { nome_completo: string } | null;
};

export interface CaixaDetailedStats {
  totalEntradas: number;
  totalSaidas: number;
  totalApenasSaidas: number;
  totalSangrias: number;
  /** Entradas em dinheiro vivo (as que vão para a gaveta). */
  entradasDinheiro: number;
  /** Saídas e sangrias em dinheiro vivo (sem forma informada contam como dinheiro). */
  saidasDinheiro: number;
  numMovimentacoes: number;
  porMeioPagamento: Record<
    string,
    { valorTotal: number; transacoes: (ContaCaixa & { _origem: 'conta' })[] }
  >;
  saidasDetalhes: ContaCaixa[];
  sangriasDetalhes: ContaCaixa[];
  entradasOutras: ContaCaixa[];
  entradasAgendamentos: ContaCaixa[];
}

/**
 * Dinheiro que o fechamento espera encontrar na gaveta: saldo inicial + entradas
 * em dinheiro − saídas em dinheiro. PIX, cartão, transferência e convênio não
 * passam pela gaveta (Banca 28/11, T1; Fase 1, item 1.7).
 */
export function calcSaldoEsperado(
  saldoInicial: number | null | undefined,
  stats: Pick<CaixaDetailedStats, 'entradasDinheiro' | 'saidasDinheiro'> | null | undefined,
): number {
  return (saldoInicial ?? 0) + (stats?.entradasDinheiro ?? 0) - (stats?.saidasDinheiro ?? 0);
}

/** Saída sem forma informada (sangria antiga, despesa) conta como dinheiro da gaveta. */
const saiDaGaveta = (forma: unknown) => forma == null || forma === '' || forma === 'dinheiro';

/** Uma linha do histórico de mudanças do caixa (financeiro_auditoria). */
export interface MudancaCaixa {
  id: number;
  acao: 'reabrir' | 'alterar' | 'excluir';
  /** Mudança num lançamento (e não no caixa). */
  lancamento: boolean;
  motivo: string | null;
  quando: string;
  quem: string | null;
  valorAntes: number | null;
  valorDepois: number | null;
}

const valorDe = (retrato: unknown): number | null => {
  const v = retrato && typeof retrato === 'object' ? (retrato as Record<string, unknown>).valor : null;
  return v == null ? null : Number(v);
};

const FORMAS = ['dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'transferencia', 'convenio', 'outro'];

export const caixaRepo = {
  async current(clinicaId: string): Promise<CaixaModel | null> {
    const data = await unwrap(supabase
      .from('caixas')
      .select(CAIXA_SELECT)
      .eq('clinica_id', clinicaId)
      .eq('status', 'aberto')
      .order('aberto_em', { ascending: false })
      .limit(1)
      .maybeSingle());
    return data ? map(data) : null;
  },

  /**
   * Os `limite` caixas mais recentes (a tela pede mais com "Mostrar mais").
   * Com `dia` (AAAA-MM-DD), traz só os caixas abertos naquele dia, sem limite.
   */
  async history(clinicaId: string, opts: { limite?: number; dia?: string } = {}): Promise<CaixaModel[]> {
    let q = supabase.from('caixas').select(CAIXA_SELECT).eq('clinica_id', clinicaId);
    if (opts.dia) {
      const ini = new Date(`${opts.dia}T00:00:00`);
      const fim = new Date(ini);
      fim.setDate(fim.getDate() + 1);
      q = q.gte('aberto_em', ini.toISOString()).lt('aberto_em', fim.toISOString());
    } else {
      q = q.limit(opts.limite ?? 30);
    }
    const data = await unwrap(q.order('aberto_em', { ascending: false }));
    return (data ?? []).map(map);
  },

  async open(clinicaId: string, saldoInicial: number, usuarioId: string, observacoes?: string) {
    const { data, error } = await supabase
      .from('caixas')
      .insert({
        clinica_id: clinicaId,
        saldo_inicial: saldoInicial,
        usuario_id: usuarioId,
        status: 'aberto',
        observacoes,
      })
      .select('*')
      .single();
    // Índice único: um caixa aberto por clínica (outra aba ou outra pessoa abriu antes).
    if (error?.code === '23505') throw new Error(CAIXA_JA_ABERTO);
    if (error) throw AppError.de(error);
    return map(data);
  },

  async close(id: string, saldoFinalReal: number, observacoes?: string) {
    const fechados = await unwrap(supabase
      .from('caixas')
      .update({
        saldo_final_real: saldoFinalReal,
        // A hora do fechamento é a do servidor.
        status: 'fechado',
        observacoes,
      })
      .eq('id', id)
      .select('id'));
    // Sem a permissão Caixa o banco não muda nada e também não dá erro (T-28).
    if (!fechados?.length) throw new Error(CAIXA_NAO_FECHOU);
  },

  /**
   * Reabre um caixa fechado. O banco só deixa o admin da clínica, com motivo, e
   * se não houver outro caixa aberto; o motivo fica no histórico do caixa.
   */
  async reopen(id: string, motivo: string) {
    await unwrap(supabase.rpc('reabrir_caixa', { p_caixa: id, p_motivo: motivo.trim() }));
  },

  /** Reaberturas e correções do caixa (só quem tem o financeiro lê; os outros recebem vazio). */
  async mudancas(caixaId: string): Promise<MudancaCaixa[]> {
    const data = await unwrap(supabase
      .from('financeiro_auditoria')
      .select('id, acao, tabela, motivo, criado_em, antes, depois, usuario:perfis!usuario_id( nome_completo )')
      .eq('caixa_id', caixaId)
      .or('acao.eq.reabrir,tabela.eq.contas')
      .order('id', { ascending: true }));
    return (data ?? []).map((r) => ({
      id: r.id,
      acao: r.acao as MudancaCaixa['acao'],
      lancamento: r.tabela === 'contas',
      motivo: r.motivo,
      quando: r.criado_em,
      quem: r.usuario?.nome_completo ?? null,
      valorAntes: valorDe(r.antes),
      valorDepois: valorDe(r.depois),
    }));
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
    await unwrap(supabase.from('contas').insert({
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
    }));
  },

  /** Desfaz uma sangria do caixa que ainda está aberto; fica no histórico do caixa (T-67). */
  async desfazerSangria(contaId: string) {
    await unwrap(supabase.rpc('desfazer_sangria', { p_conta: contaId }));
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
    await unwrap(supabase.from('contas').insert({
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
    }));
  },

  /** Estatísticas detalhadas: entradas (procedimentos + outras), saídas, sangrias, breakdown por forma.
   *
   * Fonte canônica: a tabela `contas`. O trigger `fn_processar_venda_agendamento`
   * insere uma linha em `contas` com `categoria='procedimento'` e o `caixa_id`
   * vinculado SEMPRE que um agendamento é quitado — lançando apenas o valor que
   * de fato entrou no caixa físico:
   *   • sem sinal  → valor cheio, `caixa_id` do caixa aberto;
   *   • com sinal  → apenas o RESTANTE no caixa; o sinal (pago online) vai para
   *     outra linha com `caixa_id = NULL` (receita online, fora do caixa físico).
   * Por isso somamos as `contas` por `caixa_id` (e NÃO `agendamentos.valor_total`,
   * que é o valor cheio e ignoraria o split do sinal).
   */
  async getDetailedStats(caixaId: string): Promise<CaixaDetailedStats> {
    const contas = await unwrap(supabase
      .from('contas')
      .select('*, cliente:perfis!cliente_id(nome_completo), profissional:perfis!profissional_id(nome_completo)')
      .eq('caixa_id', caixaId)
      .eq('status_pagamento', 'pago'));

    const porMeio: CaixaDetailedStats['porMeioPagamento'] = {};
    for (const m of FORMAS) porMeio[m] = { valorTotal: 0, transacoes: [] };

    let totalEntradas = 0;
    let totalSaidas = 0;
    let totalApenasSaidas = 0;
    let totalSangrias = 0;
    let entradasDinheiro = 0;
    let saidasDinheiro = 0;
    let numMovimentacoes = 0;
    const saidasDetalhes: ContaCaixa[] = [];
    const sangriasDetalhes: ContaCaixa[] = [];
    const entradasOutras: ContaCaixa[] = [];
    const entradasAgendamentos: ContaCaixa[] = [];

    for (const c of contas ?? []) {
      const valor = Number(c.valor ?? 0);
      const cat = String(c.categoria ?? '');
      const tipo = String(c.tipo_conta ?? '');
      if (cat === 'sangria' || cat === 'retirada') {
        totalSangrias += valor;
        totalSaidas += valor;
        if (saiDaGaveta(c.forma_pagamento)) saidasDinheiro += valor;
        numMovimentacoes++;
        sangriasDetalhes.push(c);
      } else if (tipo === 'pagar') {
        totalApenasSaidas += valor;
        totalSaidas += valor;
        if (saiDaGaveta(c.forma_pagamento)) saidasDinheiro += valor;
        numMovimentacoes++;
        saidasDetalhes.push(c);
      } else if (tipo === 'receber') {
        totalEntradas += valor;
        numMovimentacoes++;
        const forma = (c.forma_pagamento ?? 'outro') as string;
        if (forma === 'dinheiro') entradasDinheiro += valor;
        const bucket = porMeio[forma] ?? porMeio['outro'];
        bucket.valorTotal += valor;
        bucket.transacoes.push({ ...c, _origem: 'conta' as const });
        // Procedimentos (atendimentos) e demais entradas vão em listas separadas
        // só para exibição — ambos já contam no total acima.
        if (cat === 'procedimento') entradasAgendamentos.push(c);
        else entradasOutras.push(c);
      }
    }

    return {
      totalEntradas,
      totalSaidas,
      totalApenasSaidas,
      totalSangrias,
      entradasDinheiro,
      saidasDinheiro,
      numMovimentacoes,
      porMeioPagamento: porMeio,
      saidasDetalhes,
      sangriasDetalhes,
      entradasOutras,
      entradasAgendamentos,
    };
  },
};
