// Regras da tela de Retornos (12.1 e 12.2): números do topo, filtros, a
// mensagem pronta e o link de agendar.
import { describe, expect, it } from 'vitest';
import {
  filtrarRetornos,
  linkAgendar,
  montarMensagem,
  prazoValido,
  resumoRetornos,
  servicosDaLista,
  diasEntre,
  type Retorno,
  type SituacaoRetorno,
} from './retornos';

const r = (id: string, situacao: SituacaoRetorno, dataRetorno: string, servicoId = 's1', servicoNome = 'Limpeza'): Retorno => ({
  agendamentoId: id,
  clienteId: `cli-${id}`,
  clienteNome: 'Ana Souza',
  clienteTelefone: null,
  clienteTemEmail: true,
  recebeRetorno: true,
  servicoId,
  servicoNome,
  feitoEm: '2026-10-01T13:00:00Z',
  retornoDias: 60,
  dataRetorno,
  situacao,
  agendadoId: null,
  agendadoEm: null,
  avisoEm: dataRetorno,
  ultimoContatoEm: null,
  ultimoContatoCanal: null,
});

describe('resumoRetornos', () => {
  it('conta o mês, os agendados, todos os atrasados e quem voltou', () => {
    const lista = [
      r('a', 'atrasado', '2026-11-20'),
      r('b', 'atrasado', '2026-12-02'),
      r('c', 'agendado', '2026-12-10'),
      r('d', 'voltou', '2026-12-05'),
      r('e', 'dispensado', '2026-12-12'),
      r('f', 'a_vencer', '2026-12-28'),
    ];
    expect(resumoRetornos(lista, '2026-12')).toEqual({ total: 5, agendados: 1, atrasados: 2, voltaramPct: 50 });
  });

  it('sem retornos no mês, 0%', () => {
    expect(resumoRetornos([], '2026-12').voltaramPct).toBe(0);
  });
});

describe('filtrarRetornos', () => {
  const lista = [
    r('a', 'atrasado', '2026-12-01'),
    r('b', 'vence_logo', '2026-12-16', 's2', 'Peeling'),
    r('c', 'agendado', '2026-12-20'),
    r('d', 'voltou', '2026-12-05'),
    r('e', 'dispensado', '2026-12-12'),
  ];
  const ids = (x: Retorno[]) => x.map((y) => y.agendamentoId);

  it('"Todos" esconde os dispensados', () => {
    expect(ids(filtrarRetornos(lista, 'todos', null))).toEqual(['a', 'b', 'c', 'd']);
  });
  it('"Agendados" junta quem marcou e quem já voltou', () => {
    expect(ids(filtrarRetornos(lista, 'agendados', null))).toEqual(['c', 'd']);
  });
  it('filtra por situação e por serviço', () => {
    expect(ids(filtrarRetornos(lista, 'dispensados', null))).toEqual(['e']);
    expect(ids(filtrarRetornos(lista, 'todos', 's2'))).toEqual(['b']);
  });
  it('lista os serviços em ordem', () => {
    expect(servicosDaLista(lista)).toEqual([
      { id: 's1', nome: 'Limpeza' },
      { id: 's2', nome: 'Peeling' },
    ]);
  });
});

describe('mensagem pronta', () => {
  it('troca as variáveis e usa só o primeiro nome', () => {
    const texto = montarMensagem('Oi, {{cliente}}! {{servico}} na {{clinica}} em {{data}}: {{link}}', {
      cliente: 'Ana Souza',
      servico: 'Limpeza',
      clinica: 'Clínica Exemplo',
      data: '20/12/2026',
      link: 'https://app/c/x',
    });
    expect(texto).toBe('Oi, Ana! Limpeza na Clínica Exemplo em 20/12/2026: https://app/c/x');
  });

  it('variável sem valor some sem deixar espaço duplo', () => {
    expect(montarMensagem('Oi {{cliente}}, {{servico}} ok', { cliente: 'Bia', clinica: 'X', link: '' })).toBe('Oi Bia, ok');
  });

  it('link: o serviço na página da clínica, ou a clínica', () => {
    expect(linkAgendar('https://app', 'clinica-x', 's 1')).toBe('https://app/c/clinica-x/servico-detalhes?id=s%201');
    expect(linkAgendar('https://app', 'clinica-x')).toBe('https://app/c/clinica-x');
    expect(linkAgendar('https://app', null, 's1')).toBe('https://app');
  });
});

describe('prazo do serviço', () => {
  it('vazio ou de 7 a 730 dias', () => {
    expect(prazoValido(null)).toBe(true);
    expect(prazoValido(7)).toBe(true);
    expect(prazoValido(730)).toBe(true);
    expect(prazoValido(6)).toBe(false);
    expect(prazoValido(731)).toBe(false);
    expect(prazoValido(30.5)).toBe(false);
  });

  it('conta os dias entre datas', () => {
    expect(diasEntre('2026-12-01', '2026-12-15')).toBe(14);
    expect(diasEntre('2026-12-15T10:00:00Z', '2026-12-15')).toBe(0);
  });
});
