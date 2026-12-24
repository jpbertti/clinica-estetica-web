import { describe, expect, it } from 'vitest';
import {
  POLITICA_PADRAO,
  SITUACAO_VAZIA,
  acoesDaTaxa,
  lerSituacao,
  motivoValido,
  pedacosResumo,
  podeDesconsiderar,
  taxaEmAberto,
  temAlgoParaMostrar,
  validarPolitica,
} from './faltas';

describe('lerSituacao', () => {
  it('lê o jsonb do banco', () => {
    expect(
      lerSituacao({
        faltas: 2,
        cancelamentos_tardios: 1,
        liberada_em: '2026-12-01T10:00:00Z',
        liberacao_vigente: true,
        exige_sinal: false,
        bloqueada: true,
        taxa_pendente: '45.50',
        pct_sinal: 30,
      }),
    ).toEqual({
      faltas: 2,
      cancelamentosTardios: 1,
      liberadaEm: '2026-12-01T10:00:00Z',
      liberacaoVigente: true,
      exigeSinal: false,
      bloqueada: true,
      taxaPendente: 45.5,
      pctSinal: 30,
    });
  });

  it('sem resposta, nada a mostrar', () => {
    expect(lerSituacao(null)).toEqual(SITUACAO_VAZIA);
    expect(lerSituacao({ faltas: 'x' }).faltas).toBe(0);
    // Sem o % salvo, o sinal é de 50%, como no banco.
    expect(lerSituacao({ faltas: 1 }).pctSinal).toBe(50);
  });
});

describe('validarPolitica', () => {
  it('o padrão passa', () => {
    expect(validarPolitica(POLITICA_PADRAO)).toBeNull();
  });

  it('o bloqueio vem depois do sinal quando os dois estão ligados', () => {
    const p = { ...POLITICA_PADRAO, sinalAtivo: true, bloqueioAtivo: true, sinalFaltas: 3, bloqueioFaltas: 3 };
    expect(validarPolitica(p)).toBe('faltas.erro.bloqueioDepoisDoSinal');
    expect(validarPolitica({ ...p, bloqueioAtivo: false })).toBeNull();
    expect(validarPolitica({ ...p, bloqueioFaltas: 4 })).toBeNull();
  });

  it('número de faltas inteiro de 1 a 10', () => {
    expect(validarPolitica({ ...POLITICA_PADRAO, sinalFaltas: 0 })).toBe('faltas.erro.sinalFaltas');
    expect(validarPolitica({ ...POLITICA_PADRAO, bloqueioFaltas: 11 })).toBe('faltas.erro.bloqueioFaltas');
    expect(validarPolitica({ ...POLITICA_PADRAO, sinalFaltas: 1.5 })).toBe('faltas.erro.sinalFaltas');
  });

  it('taxa percentual até 100 e fixa até 10 mil', () => {
    expect(validarPolitica({ ...POLITICA_PADRAO, taxaValor: 0 })).toBe('faltas.erro.taxaPercentual');
    expect(validarPolitica({ ...POLITICA_PADRAO, taxaValor: 101 })).toBe('faltas.erro.taxaPercentual');
    expect(validarPolitica({ ...POLITICA_PADRAO, taxaTipo: 'fixo', taxaValor: 150 })).toBeNull();
    expect(validarPolitica({ ...POLITICA_PADRAO, taxaTipo: 'fixo', taxaValor: 10001 })).toBe('faltas.erro.taxaFixa');
  });
});

describe('ocorrência', () => {
  it('taxa em aberto desconta o que já foi pago', () => {
    expect(taxaEmAberto({ taxaValor: 60, taxaAbatida: 20.1 })).toBe(39.9);
    expect(taxaEmAberto({ taxaValor: null, taxaAbatida: 0 })).toBe(0);
  });

  it('só a falta ainda contada pode ser desconsiderada', () => {
    expect(podeDesconsiderar({ tipo: 'falta', desconsideradaEm: null })).toBe(true);
    expect(podeDesconsiderar({ tipo: 'falta', desconsideradaEm: '2026-12-01' })).toBe(false);
    expect(podeDesconsiderar({ tipo: 'cancelamento_tardio', desconsideradaEm: null })).toBe(false);
  });

  it('taxa pendente num link só espera; sem link, recebe, manda ou dispensa', () => {
    expect(acoesDaTaxa({ taxaStatus: 'pendente', cobrancaAvulsaId: null })).toEqual({ receber: true, link: true, dispensar: true, aguardandoLink: false });
    expect(acoesDaTaxa({ taxaStatus: 'pendente', cobrancaAvulsaId: 'c1' })).toEqual({ receber: false, link: false, dispensar: false, aguardandoLink: true });
    expect(acoesDaTaxa({ taxaStatus: 'paga', cobrancaAvulsaId: null })).toEqual({ receber: false, link: false, dispensar: false, aguardandoLink: false });
    expect(acoesDaTaxa({ taxaStatus: 'quitada', cobrancaAvulsaId: null }).dispensar).toBe(true);
  });

  it('motivo de 3 a 300 letras', () => {
    expect(motivoValido('  ok ')).toBe(false);
    expect(motivoValido('Atestado')).toBe(true);
    expect(motivoValido('x'.repeat(301))).toBe(false);
    expect(motivoValido('', false)).toBe(true);
    expect(motivoValido('ab', false)).toBe(false);
  });
});

describe('resumo da ficha', () => {
  it('singular e plural, só o que existe', () => {
    expect(pedacosResumo({ faltas: 2, cancelamentosTardios: 1 })).toEqual([
      { chave: 'faltas.resumo.faltaN', n: 2 },
      { chave: 'faltas.resumo.tardioUm', n: 1 },
    ]);
    expect(pedacosResumo({ faltas: 1, cancelamentosTardios: 0 })).toEqual([{ chave: 'faltas.resumo.faltaUma', n: 1 }]);
    expect(pedacosResumo({ faltas: 0, cancelamentosTardios: 0 })).toEqual([]);
  });

  it('esconde quando não há nada', () => {
    expect(temAlgoParaMostrar(SITUACAO_VAZIA)).toBe(false);
    expect(temAlgoParaMostrar({ ...SITUACAO_VAZIA, taxaPendente: 10 })).toBe(true);
  });
});
