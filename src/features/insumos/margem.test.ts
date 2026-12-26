// Margem por procedimento (11.4): margem = receita − insumos − comissão, o %
// sobre a receita, o custo de insumos por atendimento e o período de até 366 dias.
import { describe, expect, it } from 'vitest';
import { periodoDaMargem, relatorioMargem } from './margem';

describe('margem por procedimento', () => {
  const linhas = [
    { servicoId: 's1', servicoNome: 'Toxina', atendimentos: 4, receita: 3600, recebido: 2700, custoInsumos: 2400, comissao: 360 },
    { servicoId: 's2', servicoNome: 'Limpeza de pele', atendimentos: 10, receita: 1800, recebido: 1800, custoInsumos: 100, comissao: 180 },
    { servicoId: 's3', servicoNome: 'Sessão do pacote', atendimentos: 2, receita: 0, recebido: 0, custoInsumos: 50, comissao: 0 },
  ];

  it('margem e % de cada serviço, da maior para a menor', () => {
    const r = relatorioMargem(linhas);
    expect(r.porServico.map((s) => s.servicoNome)).toEqual(['Limpeza de pele', 'Toxina', 'Sessão do pacote']);
    const tox = r.porServico[1];
    expect(tox.margem).toBe(840);
    expect(tox.pct).toBeCloseTo(23.33, 1);
    expect(tox.custoPorAtendimento).toBe(600);
    expect(r.porServico[2]).toMatchObject({ margem: -50, pct: null });
  });

  it('totais do período', () => {
    const r = relatorioMargem(linhas);
    expect(r).toMatchObject({ atendimentos: 16, receita: 5400, custoInsumos: 2550, comissao: 540, margem: 2310 });
    expect(r.pct).toBeCloseTo(42.78, 1);
    expect(relatorioMargem([]).pct).toBeNull();
  });

  it('separa o que já entrou do que falta receber (T-35), sem mexer na margem', () => {
    const r = relatorioMargem(linhas);
    expect(r).toMatchObject({ receita: 5400, recebido: 4500, aReceber: 900, margem: 2310 });
    expect(r.porServico.map((s) => s.aReceber)).toEqual([0, 900, 0]);
  });

  it('período: até 366 dias; mais que isso fica nos últimos 366 dias', () => {
    expect(periodoDaMargem(new Date(2026, 11, 1), new Date(2026, 11, 31))).toEqual({ de: '2026-12-01', ate: '2026-12-31', cortado: false });
    expect(periodoDaMargem(new Date(2020, 0, 1), new Date(2026, 11, 31))).toEqual({ de: '2025-12-30', ate: '2026-12-31', cortado: true });
  });
});
