// Fase 3, item 3.6: contas dos relatórios (faturamento, comissão, origem,
// horários de pico, clientes novos e recorrentes).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chamou, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { mapComissao, reportsRepo } from './reports';

// Novembro de 2026, horário local (as contas agrupam pelo dia local).
const dia = (d: number, h = 10) => new Date(2026, 10, d, h).toISOString();
const PERIODO = { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30, 23, 59) };

/** Responde agendamentos/vendas só para o período atual; o anterior vem de `anterior`. */
function linhas(atual: unknown[], anterior: unknown[] = [], tabela = 'agendamentos') {
  sb.responder((c) => {
    if (c.alvo !== tabela) return undefined;
    const gte = c.chamadas.find((x) => x.m === 'gte')?.a[1] as string | undefined;
    const doAnterior = gte !== undefined && gte < PERIODO.start.toISOString();
    return { data: doAnterior ? anterior : atual };
  });
}

beforeEach(() => sb.limpar());

describe('relatório financeiro da clínica', () => {
  it('soma o faturamento e separa por serviço, forma, profissional e dia', async () => {
    linhas([
      { valor_total: 200, pago: true, valor_comissao: 80, forma_pagamento: 'pix', data_pagamento: dia(3), servico: { nome: 'Limpeza' }, profissional: { nome_completo: 'Ana' } },
      { valor_total: 100, pago: true, valor_comissao: 30, forma_pagamento: 'pix', data_pagamento: dia(3, 15), servico: { nome: 'Limpeza' }, profissional: { nome_completo: 'Bia' } },
      { valor_total: 150, pago: true, desconto_valor: 15, forma_pagamento: 'dinheiro', data_pagamento: dia(5), caixa_id: 'cx', servico: { nome: 'Peeling' }, profissional: { nome_completo: 'Ana' } },
    ]);
    const r = await reportsRepo.getAdminFinancial('c1', PERIODO);
    expect(r.receitaTotal).toBe(450);
    expect(r.totalAtendimentos).toBe(3);
    expect(r.ticketMedio).toBe(150);
    expect(r.descontosTotais).toBe(15);
    expect(r.receitaPorServico).toEqual({ Limpeza: 300, Peeling: 150 });
    expect(r.receitaPorFormaPagamento).toEqual({ pix: 300, dinheiro: 150 });
    expect(r.receitaPorProfissional).toEqual({ Ana: 350, Bia: 100 });
    expect(r.receitaPorDia).toEqual([
      { date: '2026-11-03', value: 300 },
      { date: '2026-11-05', value: 150 },
    ]);
    expect(r.comissaoTotal).toBe(110);
    expect(r.comissaoPorProfissional).toEqual({ Ana: 80, Bia: 30 });
  });

  it('online x presencial: pago no app, no caixa ou sinal pelo app e resto no caixa', async () => {
    linhas([
      { valor_total: 100, pago: true, data_pagamento: dia(2) },
      { valor_total: 100, pago: true, caixa_id: 'cx', data_pagamento: dia(2) },
      { valor_total: 100, pago: true, valor_pago: 30, caixa_id: 'cx', data_pagamento: dia(2) },
    ]);
    const r = await reportsRepo.getAdminFinancial('c1', PERIODO);
    expect(r.receitaPorOrigem).toEqual({ online: 130, presencial: 170 });
  });

  it('sinal pago pelo app e ainda não quitado: conta só o sinal e sem comissão', async () => {
    linhas([{ valor_total: 300, pago: false, valor_pago: 90, valor_comissao: 120, desconto_valor: 10, data_pagamento: dia(4) }]);
    const r = await reportsRepo.getAdminFinancial('c1', PERIODO);
    expect(r.receitaTotal).toBe(90);
    expect(r.receitaPorOrigem).toEqual({ online: 90, presencial: 0 });
    expect(r.comissaoTotal).toBe(0);
    expect(r.descontosTotais).toBe(0);
  });

  it('convênio aparece pelo nome; sem serviço ou profissional cai em "Outros"/"Sem profissional"', async () => {
    linhas([{ valor_total: 80, pago: true, forma_pagamento: 'convenio', convenio_nome: 'Unimed', data_pagamento: dia(6) }]);
    const r = await reportsRepo.getAdminFinancial('c1', PERIODO);
    expect(r.receitaPorConvenio).toEqual({ Unimed: 80 });
    expect(r.receitaPorServico).toEqual({ Outros: 80 });
    expect(r.receitaPorProfissional).toEqual({ 'Sem profissional': 80 });
  });

  it('crescimento contra o período anterior', async () => {
    linhas([{ valor_total: 300, pago: true, data_pagamento: dia(2) }], [{ valor_total: 200, pago: true }]);
    const r = await reportsRepo.getAdminFinancial('c1', PERIODO);
    expect(r.receitaPeriodoAnterior).toBe(200);
    expect(r.crescimentoReceita).toBe(50);
  });

  it('sem período anterior: crescimento 0 (e não infinito)', async () => {
    linhas([{ valor_total: 300, pago: true, data_pagamento: dia(2) }], []);
    expect((await reportsRepo.getAdminFinancial('c1', PERIODO)).crescimentoReceita).toBe(0);
  });

  it('não conta cancelados, ausentes nem faltas; e filtra pela clínica', async () => {
    linhas([]);
    await reportsRepo.getAdminFinancial('c1', PERIODO);
    const c = sb.de('agendamentos')[0];
    expect(chamou(c, 'not', 'status', 'in', '(cancelado,ausente,no_show)')).toBe(true);
    expect(chamou(c, 'eq', 'clinica_id', 'c1')).toBe(true);
  });

  it('erro do banco sobe', async () => {
    sb.responder({ agendamentos: { error: { message: 'falhou' } } });
    await expect(reportsRepo.getAdminFinancial('c1', PERIODO)).rejects.toMatchObject({ message: 'falhou' });
  });
});

describe('relatório financeiro da profissional', () => {
  it('a receita dela é a comissão; o bruto fica ao lado', async () => {
    linhas(
      [
        { valor_total: 200, valor_comissao: 80, forma_pagamento: 'pix', data_pagamento: dia(3), servico: { nome: 'Limpeza' } },
        { valor_total: 100, valor_comissao: 40, desconto_valor: 5, forma_pagamento: 'convenio', convenio_nome: 'Unimed', data_pagamento: dia(4) },
      ],
      [{ valor_comissao: 60 }],
    );
    const r = await reportsRepo.getProfessionalFinancial('c1', 'p1', PERIODO);
    expect(r.receitaTotal).toBe(120);
    expect(r.receitaBrutaTotal).toBe(300);
    expect(r.descontosTotais).toBe(5);
    expect(r.ticketMedio).toBe(60);
    expect(r.crescimentoReceita).toBe(100);
    expect(r.receitaPorServico).toEqual({ Limpeza: 80, Outros: 40 });
    expect(r.brutoPorServico).toEqual({ Limpeza: 200, Outros: 100 });
    expect(r.receitaPorConvenio).toEqual({ Unimed: 40 });
    expect(r.brutoPorConvenio).toEqual({ Unimed: 100 });
    expect(r.brutoPorDia).toEqual([
      { date: '2026-11-03', value: 200 },
      { date: '2026-11-04', value: 100 },
    ]);
    expect(chamou(sb.de('agendamentos')[0], 'eq', 'profissional_id', 'p1')).toBe(true);
  });
});

describe('comissões e vendas', () => {
  it('mapComissao: converte o JSON do banco, com zeros quando falta', () => {
    expect(
      mapComissao({
        total: '150.5',
        atendimentos: 120,
        produtos: '30.5',
        atendimentos_pagos: 3,
        pct_atendimentos: 40,
        por_dia: [{ date: '2026-11-03', value: '50' }],
        por_servico: { Limpeza: '120' },
        por_produto: null,
        a_receber: 60,
        a_receber_qtd: 1,
      }),
    ).toEqual({
      total: 150.5,
      atendimentos: 120,
      produtos: 30.5,
      atendimentosPagos: 3,
      pctAtendimentos: 40,
      pctProdutos: 0,
      porDia: [{ date: '2026-11-03', value: 50 }],
      porServico: { Limpeza: 120 },
      porProduto: {},
      aReceber: 60,
      aReceberQtd: 1,
    });
    expect(mapComissao(null).total).toBe(0);
  });

  it('comissão da profissional vem do banco, com o período', async () => {
    sb.responder({ 'rpc:relatorio_comissao_profissional': { data: { total: 10 } } });
    const r = await reportsRepo.getProfessionalCommissions('c1', 'p1', PERIODO);
    expect(r.total).toBe(10);
    expect(sb.de('rpc:relatorio_comissao_profissional')[0].chamadas[0].a[0]).toMatchObject({
      p_clinica: 'c1',
      p_profissional: 'p1',
      p_inicio: PERIODO.start.toISOString(),
    });
  });

  it('vendas por serviço: agrupa e ordena (clínica por faturamento, profissional por comissão)', async () => {
    linhas([
      { servico_id: 's1', servico: { nome: 'Limpeza' }, valor_total: 100, valor_comissao: 50 },
      { servico_id: 's2', servico: { nome: 'Peeling' }, valor_total: 150, valor_comissao: 20 },
      { servico_id: 's1', servico: { nome: 'Limpeza' }, valor_total: 100, valor_comissao: 50 },
      { valor_total: 10 },
    ]);
    const adm = await reportsRepo.getAdminServiceSales('c1', PERIODO);
    expect(adm.map((s) => [s.servicoNome, s.count, s.receitaTotal])).toEqual([
      ['Limpeza', 2, 200],
      ['Peeling', 1, 150],
      ['Outros', 1, 10],
    ]);
    const prof = await reportsRepo.getProfessionalServiceSales('c1', 'p1', PERIODO);
    expect(prof[0]).toMatchObject({ servicoId: 's1', comissaoTotal: 100 });
  });

  it('vendas de produtos: soma quantidade e usa a comissão bruta (ou a líquida)', async () => {
    linhas(
      [
        { produto_id: 'x', produtos: { nome: 'Sérum' }, quantidade: 2, valor_total: 100, valor_comissao_bruta: 10 },
        { produto_id: 'x', produtos: { nome: 'Sérum' }, quantidade: 1, valor_total: 50, valor_comissao_liquida: 4 },
        { produto_id: 'y', produtos: { nome: 'Creme' }, quantidade: 1, valor_total: 200 },
      ],
      [],
      'vendas_produtos',
    );
    const adm = await reportsRepo.getAdminProductSales('c1', PERIODO);
    expect(adm.map((p) => [p.produtoNome, p.quantidade, p.receitaTotal, p.comissaoTotal])).toEqual([
      ['Creme', 1, 200, 0],
      ['Sérum', 3, 150, 14],
    ]);
    const prof = await reportsRepo.getProfessionalProductSales('c1', 'p1', PERIODO);
    expect(prof[0].produtoNome).toBe('Sérum');
  });

  it('vendas de produtos: erro vira lista vazia (tabela opcional)', async () => {
    sb.responder({ vendas_produtos: { error: { message: 'relation does not exist' } } });
    expect(await reportsRepo.getAdminProductSales('c1', PERIODO)).toEqual([]);
    expect(await reportsRepo.getProfessionalProductSales('c1', 'p1', PERIODO)).toEqual([]);
    expect(await reportsRepo.getAdminCommissionLinesProdutos('c1', PERIODO)).toEqual([]);
  });

  it('comissão por profissional: agrupa e ordena pela maior', async () => {
    linhas([
      { profissional_id: 'p1', profissional: { nome_completo: 'Ana' }, valor_total: 100, valor_comissao: 40 },
      { profissional_id: 'p2', profissional: { nome_completo: 'Bia' }, valor_total: 300, valor_comissao: 90 },
      { profissional_id: 'p1', profissional: { nome_completo: 'Ana' }, valor_total: 100, valor_comissao: 40 },
    ]);
    const r = await reportsRepo.getAdminCommissionsByProfessional('c1', PERIODO);
    expect(r).toEqual([
      { profissionalId: 'p2', profissionalNome: 'Bia', atendimentos: 1, faturamento: 300, comissao: 90 },
      { profissionalId: 'p1', profissionalNome: 'Ana', atendimentos: 2, faturamento: 200, comissao: 80 },
    ]);
  });

  it('linhas de comissão: uma por faixa de %, com o intervalo de datas', async () => {
    linhas([
      { profissional_id: 'p1', profissional: { nome_completo: 'Ana' }, valor_total: 100, valor_comissao: 40, data_pagamento: dia(10) },
      { profissional_id: 'p1', profissional: { nome_completo: 'Ana' }, valor_total: 200, valor_comissao: 80, data_pagamento: dia(2) },
      { profissional_id: 'p1', profissional: { nome_completo: 'Ana' }, valor_total: 100, valor_comissao: 50, data_pagamento: dia(20) },
      { profissional_id: 'p0', profissional: { nome_completo: 'Aline' }, valor_total: 0, valor_comissao: 0, data_pagamento: dia(5) },
    ]);
    const r = await reportsRepo.getAdminCommissionLinesAtendimentos('c1', PERIODO);
    expect(r.map((l) => [l.profissionalNome, l.percentual, l.quantidade, l.comissao, l.dataInicio, l.dataFim])).toEqual([
      ['Aline', 0, 1, 0, '2026-11-05', '2026-11-05'],
      ['Ana', 40, 2, 120, '2026-11-02', '2026-11-10'],
      ['Ana', 50, 1, 50, '2026-11-20', '2026-11-20'],
    ]);
  });

  it('linhas de comissão de produtos: conta unidades vendidas', async () => {
    linhas(
      [{ profissional_id: 'p1', profissional: { nome_completo: 'Ana' }, quantidade: 3, valor_total: 90, valor_comissao_bruta: 9, criado_em: dia(7) }],
      [],
      'vendas_produtos',
    );
    const r = await reportsRepo.getAdminCommissionLinesProdutos('c1', PERIODO);
    expect(r[0]).toMatchObject({ quantidade: 3, percentual: 10, comissao: 9 });
  });
});

describe('relatório operacional e horários de pico', () => {
  const ags = [
    { status: 'concluido', data_hora: dia(3, 9), pago: true, valor_total: 100, valor_comissao: 40 },
    { status: 'concluido', data_hora: dia(3, 9), pago: false, valor_total: 100, valor_comissao: 40 },
    { status: 'cancelado', data_hora: dia(4, 14) },
    { status: 'ausente', data_hora: dia(4, 14) },
    { status: 'no_show', data_hora: dia(5, 14) },
  ];

  it('conta concluídos, cancelados e faltas, com as taxas', async () => {
    linhas(ags);
    for (const r of [
      await reportsRepo.getAdminOperational('c1', PERIODO),
      await reportsRepo.getProfessionalOperational('c1', 'p1', PERIODO),
    ]) {
      expect(r).toMatchObject({ totalAgendamentos: 5, concluidos: 2, cancelados: 1, ausentes: 2, taxaAusencia: 40, taxaCancelamento: 20 });
      expect(r.agendamentosPorDia).toEqual([
        { date: '2026-11-03', value: 2 },
        { date: '2026-11-04', value: 2 },
        { date: '2026-11-05', value: 1 },
      ]);
    }
  });

  it('sem agendamentos: taxas zeradas', async () => {
    linhas([]);
    expect(await reportsRepo.getAdminOperational('c1', PERIODO)).toMatchObject({ taxaAusencia: 0, taxaCancelamento: 0 });
  });

  it('pico: conta por hora e dia da semana; receita só do concluído e pago', async () => {
    linhas(ags.filter((a) => a.status !== 'cancelado'));
    const adm = await reportsRepo.getAdminPeakTime('c1', PERIODO);
    expect(adm.dadosPorHora).toHaveLength(24);
    expect(adm.dadosPorDiaSemana).toHaveLength(7);
    expect(adm.dadosPorHora[9]).toEqual({ hour: 9, count: 2, revenue: 100 });
    expect(adm.dadosPorHora[14].count).toBe(2);
    const terca = new Date(2026, 10, 3).getDay();
    expect(adm.dadosPorDiaSemana[terca]).toEqual({ weekday: terca, count: 2, revenue: 100 });
    // Para a profissional, a receita é a comissão.
    const prof = await reportsRepo.getProfessionalPeakTime('c1', 'p1', PERIODO);
    expect(prof.dadosPorHora[9].revenue).toBe(40);
  });
});

describe('relatório de clientes', () => {
  it('novos = primeiro agendamento no período; recorrentes = 2+ concluídos', async () => {
    const antes = new Date(2026, 9, 10).toISOString();
    sb.responder({
      agendamentos: {
        data: [
          { cliente_id: 'a', status: 'concluido', criado_em: antes },
          { cliente_id: 'a', status: 'concluido', criado_em: dia(3) },
          { cliente_id: 'b', status: 'concluido', criado_em: dia(3) },
          { cliente_id: 'b', status: 'cancelado', criado_em: dia(8) },
          { cliente_id: 'c', status: 'agendado', criado_em: dia(8) },
        ],
      },
    });
    const r = await reportsRepo.getAdminClientReport('c1', PERIODO);
    expect(r.totalPacientes).toBe(3);
    expect(r.novosPacientes).toBe(2);
    expect(r.recorrentes).toBe(1);
    expect(r.taxaRetencao).toBeCloseTo(33.33, 1);
    expect(r.novosPacientesPorDia).toEqual([
      { date: '2026-11-03', value: 1 },
      { date: '2026-11-08', value: 1 },
    ]);
  });

  it('clínica sem clientes: tudo zero', async () => {
    const r = await reportsRepo.getAdminClientReport('c1', PERIODO);
    expect(r).toMatchObject({ totalPacientes: 0, novosPacientes: 0, taxaRetencao: 0 });
  });
});
