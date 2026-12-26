// Fase 3, item 3.6: contas dos relatórios (faturamento, comissão, origem,
// horários de pico, clientes novos e recorrentes). As somas são do banco
// (supabase/tests/relatorios_no_banco.sql); aqui se confere o que o app pede e
// como lê a resposta.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { mapComissao, reportsRepo } from './reports';

const PERIODO = { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30, 23, 59) };
const FUSO = Intl.DateTimeFormat().resolvedOptions().timeZone;
const datas = { p_inicio: PERIODO.start.toISOString(), p_fim: PERIODO.end.toISOString() };
const pedido = (rpc: string, i = 0) => arg(sb.de(`rpc:${rpc}`)[i], 'rpc');

/** Responde a função do banco; as chamadas do período anterior recebem `anterior`. */
function resposta(rpc: string, atual: unknown, anterior: unknown = {}) {
  sb.responder((c) => {
    if (c.alvo !== `rpc:${rpc}`) return undefined;
    return { data: arg(c, 'rpc').p_inicio < datas.p_inicio ? anterior : atual };
  });
}

beforeEach(() => sb.limpar());

describe('relatório financeiro da clínica', () => {
  it('lê as somas do banco; o ticket conta só os serviços, o crescimento conta tudo', async () => {
    resposta(
      'relatorio_financeiro_clinica',
      {
        receita: '1450.00', por_tipo: { servicos: '450.00', pacotes: 900, produtos: 100 }, estornos: '25', descontos: 15, atendimentos: 3, online: 130, presencial: 320, comissao: 110,
        por_dia: [{ date: '2026-11-03', value: 300 }, { date: '2026-11-05', value: '150' }],
        por_servico: { Limpeza: 300, Peeling: '150' },
        por_forma: { pix: 300, dinheiro: 150 },
        por_convenio: {},
        por_profissional: { Ana: 350, Bia: 100 },
        comissao_por_profissional: { Ana: 80, Bia: 30 },
      },
      { receita: 1000 },
    );
    expect(await reportsRepo.getAdminFinancial('c1', PERIODO)).toEqual({
      receitaTotal: 1450,
      receitaPorTipo: { servicos: 450, pacotes: 900, produtos: 100, outras: 0 },
      estornos: 25,
      descontosTotais: 15,
      totalAtendimentos: 3,
      ticketMedio: 150,
      receitaPeriodoAnterior: 1000,
      crescimentoReceita: 45,
      receitaPorDia: [{ date: '2026-11-03', value: 300 }, { date: '2026-11-05', value: 150 }],
      receitaPorServico: { Limpeza: 300, Peeling: 150 },
      receitaPorFormaPagamento: { pix: 300, dinheiro: 150 },
      receitaPorConvenio: {},
      receitaPorProfissional: { Ana: 350, Bia: 100 },
      receitaPorOrigem: { online: 130, presencial: 320 },
      comissaoTotal: 110,
      comissaoPorProfissional: { Ana: 80, Bia: 30 },
    });
    expect(pedido('relatorio_financeiro_clinica')).toEqual({ p_clinica: 'c1', ...datas, p_fuso: FUSO });
    // O período anterior termina logo antes do atual.
    expect(pedido('relatorio_financeiro_clinica', 1).p_fim).toBe(new Date(PERIODO.start.getTime() - 1).toISOString());
  });

  it('sem período anterior: crescimento 0 (e não infinito); sem dados, tudo zero', async () => {
    resposta('relatorio_financeiro_clinica', { receita: 300, atendimentos: 1 });
    expect((await reportsRepo.getAdminFinancial('c1', PERIODO)).crescimentoReceita).toBe(0);
    sb.limpar();
    expect(await reportsRepo.getAdminFinancial('c1', PERIODO)).toMatchObject({ receitaTotal: 0, ticketMedio: 0, receitaPorDia: [] });
  });

  it('erro do banco sobe', async () => {
    sb.responder({ 'rpc:relatorio_financeiro_clinica': { error: { message: 'falhou' } } });
    await expect(reportsRepo.getAdminFinancial('c1', PERIODO)).rejects.toMatchObject({ message: 'falhou' });
  });
});

describe('relatório financeiro da profissional', () => {
  it('a receita dela é a comissão; o bruto fica ao lado', async () => {
    resposta(
      'relatorio_financeiro_profissional',
      {
        receita: 120, bruto: 300, descontos: 5, atendimentos: 2,
        por_dia: [{ date: '2026-11-03', value: 80 }], bruto_por_dia: [{ date: '2026-11-03', value: 200 }],
        por_servico: { Limpeza: 80 }, bruto_por_servico: { Limpeza: 200 },
        por_forma: { pix: 80 }, bruto_por_forma: { pix: 200 },
        por_convenio: { Unimed: 40 }, bruto_por_convenio: { Unimed: 100 },
      },
      { receita: 60 },
    );
    expect(await reportsRepo.getProfessionalFinancial('c1', 'p1', PERIODO)).toMatchObject({
      receitaTotal: 120,
      receitaBrutaTotal: 300,
      descontosTotais: 5,
      ticketMedio: 60,
      crescimentoReceita: 100,
      receitaPorDia: [{ date: '2026-11-03', value: 80 }],
      brutoPorDia: [{ date: '2026-11-03', value: 200 }],
      receitaPorServico: { Limpeza: 80 },
      brutoPorServico: { Limpeza: 200 },
      receitaPorFormaPagamento: { pix: 80 },
      brutoPorFormaPagamento: { pix: 200 },
      receitaPorConvenio: { Unimed: 40 },
      brutoPorConvenio: { Unimed: 100 },
    });
    expect(pedido('relatorio_financeiro_profissional')).toMatchObject({ p_clinica: 'c1', p_profissional: 'p1' });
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

  it('vendas por serviço: clínica por faturamento, profissional por comissão', async () => {
    resposta('relatorio_vendas_servicos', [
      { id: 's2', nome: 'Peeling', qtd: 1, receita: 250, comissao: 20 },
      { id: 's1', nome: 'Limpeza', qtd: 2, receita: 200, comissao: 100 },
    ]);
    const adm = await reportsRepo.getAdminServiceSales('c1', PERIODO);
    expect(adm.map((s) => [s.servicoNome, s.count, s.receitaTotal])).toEqual([['Peeling', 1, 250], ['Limpeza', 2, 200]]);
    const prof = await reportsRepo.getProfessionalServiceSales('c1', 'p1', PERIODO);
    expect(prof[0]).toMatchObject({ servicoId: 's1', comissaoTotal: 100 });
    expect(pedido('relatorio_vendas_servicos', 0).p_profissional).toBeNull();
    expect(pedido('relatorio_vendas_servicos', 1).p_profissional).toBe('p1');
  });

  it('vendas de produtos: ordena igual, e o erro não vira lista vazia', async () => {
    resposta('relatorio_vendas_produtos', [
      { id: 'x', nome: 'Sérum', qtd: 3, receita: 150, comissao: 14 },
      { id: 'y', nome: 'Creme', qtd: 1, receita: 200, comissao: 0 },
    ]);
    expect((await reportsRepo.getAdminProductSales('c1', PERIODO)).map((p) => [p.produtoNome, p.quantidade])).toEqual([['Creme', 1], ['Sérum', 3]]);
    expect((await reportsRepo.getProfessionalProductSales('c1', 'p1', PERIODO))[0].produtoNome).toBe('Sérum');
    sb.responder({ 'rpc:relatorio_vendas_produtos': { error: { message: 'x' } } });
    await expect(reportsRepo.getAdminProductSales('c1', PERIODO)).rejects.toBeTruthy();
  });

  it('linhas de comissão: por nome e data de início', async () => {
    const linha = { percentual: '40.0', qtd: 2, faturamento: 300, comissao: 120, fim: '2026-11-20' };
    resposta('relatorio_linhas_comissao', [
      { ...linha, profissional_id: 'p1', profissional: 'Ana', inicio: '2026-11-10' },
      { ...linha, profissional_id: 'p1', profissional: 'Ana', inicio: '2026-11-02' },
      { ...linha, profissional_id: 'p0', profissional: 'Aline', inicio: '2026-11-15' },
    ]);
    const r = await reportsRepo.getAdminCommissionLinesAtendimentos('c1', PERIODO);
    expect(r.map((l) => [l.profissionalNome, l.percentual, l.dataInicio])).toEqual([
      ['Aline', 40, '2026-11-15'],
      ['Ana', 40, '2026-11-02'],
      ['Ana', 40, '2026-11-10'],
    ]);
    await reportsRepo.getAdminCommissionLinesProdutos('c1', PERIODO);
    expect(pedido('relatorio_linhas_comissao', 0).p_origem).toBe('atendimentos');
    expect(pedido('relatorio_linhas_comissao', 1).p_origem).toBe('produtos');
  });
});

describe('operacional e horário de pico', () => {
  it('conta concluídos, cancelados e faltas, com as taxas', async () => {
    resposta('relatorio_operacional', {
      total: 5, concluidos: 2, cancelados: 1, ausentes: 2, por_dia: [{ date: '2026-11-03', value: 5 }],
    });
    for (const r of [
      await reportsRepo.getAdminOperational('c1', PERIODO),
      await reportsRepo.getProfessionalOperational('c1', 'p1', PERIODO),
    ]) {
      expect(r).toEqual({
        totalAgendamentos: 5, concluidos: 2, cancelados: 1, ausentes: 2, taxaAusencia: 40, taxaCancelamento: 20,
        agendamentosPorDia: [{ date: '2026-11-03', value: 5 }],
      });
    }
    expect(pedido('relatorio_operacional', 0).p_profissional).toBeNull();
    expect(pedido('relatorio_operacional', 1).p_profissional).toBe('p1');
  });

  it('sem agendamentos: taxas zeradas', async () => {
    expect(await reportsRepo.getAdminOperational('c1', PERIODO)).toMatchObject({ taxaAusencia: 0, taxaCancelamento: 0 });
  });

  it('pico: completa com zero as horas e os dias sem movimento', async () => {
    resposta('relatorio_operacional', {
      por_hora: [{ hour: 9, count: 2, revenue: '100' }],
      por_semana: [{ weekday: 2, count: 2, revenue: 100 }],
    });
    for (const r of [
      await reportsRepo.getAdminPeakTime('c1', PERIODO),
      await reportsRepo.getProfessionalPeakTime('c1', 'p1', PERIODO),
    ]) {
      expect(r.dadosPorHora).toHaveLength(24);
      expect(r.dadosPorDiaSemana).toHaveLength(7);
      expect(r.dadosPorHora[9]).toEqual({ hour: 9, count: 2, revenue: 100 });
      expect(r.dadosPorHora[10]).toEqual({ hour: 10, count: 0, revenue: 0 });
      expect(r.dadosPorDiaSemana[2]).toEqual({ weekday: 2, count: 2, revenue: 100 });
    }
  });
});

describe('relatório de clientes', () => {
  it('totais do banco e a taxa de retorno', async () => {
    resposta('relatorio_clientes', { total: 3, novos: 2, recorrentes: 1, novos_por_dia: [{ date: '2026-11-03', value: 2 }] });
    const r = await reportsRepo.getAdminClientReport('c1', PERIODO);
    expect(r).toMatchObject({ totalPacientes: 3, novosPacientes: 2, recorrentes: 1 });
    expect(r.taxaRetencao).toBeCloseTo(33.33, 1);
    expect(r.novosPacientesPorDia).toEqual([{ date: '2026-11-03', value: 2 }]);
  });

  it('clínica sem clientes: tudo zero', async () => {
    expect(await reportsRepo.getAdminClientReport('c1', PERIODO)).toMatchObject({ totalPacientes: 0, novosPacientes: 0, taxaRetencao: 0 });
  });
});
