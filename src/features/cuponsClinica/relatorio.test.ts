// Relatório de cupons: contas só com os usos ativos, ranking de serviços e
// pacotes, por cupom e a lista de quem usou (mais novo primeiro).
import { describe, expect, it } from 'vitest';
import type { UsoNoRelatorio } from '@/repositories/cuponsClinica';
import { relatorioCupons } from './relatorio';

const uso = (o: Partial<UsoNoRelatorio>): UsoNoRelatorio => ({
  id: 'u',
  criadoEm: '2026-12-01T10:00:00Z',
  clienteNome: 'Ana Souza',
  clienteId: 'c1',
  codigo: 'BEMVINDA',
  agendamentoId: 'a1',
  pacoteContratadoId: null,
  dataHora: '2026-12-05T13:00:00Z',
  servicoNome: 'Limpeza de pele',
  status: 'confirmado',
  pago: false,
  valorOriginal: 200,
  desconto: 20,
  devolvidoEm: null,
  devolvidoMotivo: null,
  ...o,
});

describe('relatorioCupons', () => {
  it('conta usos, clientes, desconto e vendido sem os devolvidos', () => {
    const r = relatorioCupons([
      uso({ id: 'u1' }),
      uso({ id: 'u2', clienteId: 'c2', clienteNome: 'Bia Reis', criadoEm: '2026-12-03T10:00:00Z' }),
      uso({ id: 'u3', clienteId: 'c1', codigo: 'PACOTE15', agendamentoId: null, pacoteContratadoId: 'p1', servicoNome: 'Pacote Glow', valorOriginal: 1000, desconto: 150 }),
      uso({ id: 'u4', clienteId: 'c3', devolvidoEm: '2026-12-02T10:00:00Z', devolvidoMotivo: 'cancelado' }),
    ]);
    expect(r).toMatchObject({ usos: 3, clientes: 2, desconto: 190, vendido: 1210, devolvidos: 1 });
  });

  it('serviços e pacotes mais agendados com cupom, separados pelo tipo', () => {
    const r = relatorioCupons([
      uso({ id: 'u1' }),
      uso({ id: 'u2' }),
      uso({ id: 'u3', servicoNome: 'Botox', desconto: 50 }),
      uso({ id: 'u4', agendamentoId: null, pacoteContratadoId: 'p1', servicoNome: 'Limpeza de pele' }),
    ]);
    expect(r.maisAgendados).toEqual([
      { nome: 'Limpeza de pele', tipo: 'servico', usos: 2, desconto: 40 },
      { nome: 'Botox', tipo: 'servico', usos: 1, desconto: 50 },
      { nome: 'Limpeza de pele', tipo: 'pacote', usos: 1, desconto: 20 },
    ]);
  });

  it('por cupom: usos, clientes distintas e desconto', () => {
    const r = relatorioCupons([
      uso({ id: 'u1' }),
      uso({ id: 'u2' }),
      uso({ id: 'u3', clienteId: 'c2' }),
      uso({ id: 'u4', codigo: 'NATAL', desconto: 30 }),
    ]);
    expect(r.porCupom).toEqual([
      { codigo: 'BEMVINDA', usos: 3, clientes: 2, desconto: 60 },
      { codigo: 'NATAL', usos: 1, clientes: 1, desconto: 30 },
    ]);
  });

  it('quem usou: só ativos, do mais novo ao mais antigo', () => {
    const r = relatorioCupons([
      uso({ id: 'velho', criadoEm: '2026-12-01T10:00:00Z' }),
      uso({ id: 'novo', criadoEm: '2026-12-09T10:00:00Z' }),
      uso({ id: 'devolvido', criadoEm: '2026-12-10T10:00:00Z', devolvidoEm: '2026-12-10T11:00:00Z' }),
    ]);
    expect(r.quemUsou.map((u) => u.id)).toEqual(['novo', 'velho']);
  });

  it('sem uso no período: tudo zero', () => {
    expect(relatorioCupons([])).toMatchObject({ usos: 0, clientes: 0, desconto: 0, vendido: 0, devolvidos: 0, maisAgendados: [], porCupom: [], quemUsou: [] });
  });
});
