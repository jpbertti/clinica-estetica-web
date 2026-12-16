// Evolução por sessão (item 11.3): regras puras da tela.
import { describe, expect, it } from 'vitest';
import {
  conferir,
  editavel,
  evolucaoPendente,
  lerQuantidade,
  paraSalvar,
  podeTerEvolucao,
  produtoVazio,
  validadeVencida,
} from './evolucao';

const form = (over: Partial<Parameters<typeof conferir>[0]> = {}) => ({
  procedimento: '',
  intercorrencias: '',
  orientacoes: '',
  produtos: [produtoVazio()],
  ...over,
});

describe('trava de 24 h', () => {
  it('edita antes de fecha_em e não depois', () => {
    const agora = new Date('2026-12-16T12:00:00Z');
    expect(editavel('2026-12-16T12:00:01Z', agora)).toBe(true);
    expect(editavel('2026-12-16T12:00:00Z', agora)).toBe(false);
    expect(editavel(null, agora)).toBe(true);
  });
});

describe('validade', () => {
  it('vencida quando é antes do dia do atendimento, no fuso de Brasília', () => {
    // 02h UTC do dia 16 ainda é dia 15 em Brasília.
    expect(validadeVencida('2026-12-15', '2026-12-16T02:00:00Z')).toBe(false);
    expect(validadeVencida('2026-12-14', '2026-12-16T02:00:00Z')).toBe(true);
    expect(validadeVencida('', '2026-12-16T02:00:00Z')).toBe(false);
  });
});

describe('quantidade', () => {
  it('aceita vírgula ou ponto; vazio é nulo; texto é inválido', () => {
    expect(lerQuantidade('1,5')).toBe(1.5);
    expect(lerQuantidade(' 24 ')).toBe(24);
    expect(lerQuantidade('')).toBeNull();
    expect(lerQuantidade('dois')).toBeNaN();
  });
});

describe('conferir', () => {
  it('linha vazia passa; produto sem nome aponta a linha', () => {
    expect(conferir(form())).toBeNull();
    expect(conferir(form({ produtos: [produtoVazio(), { ...produtoVazio(), lote: 'A1' }] }))).toEqual({
      erro: 'produtoSemNome',
      linha: 1,
    });
  });

  it('quantidade zero ou texto é inválida', () => {
    expect(conferir(form({ produtos: [{ ...produtoVazio(), produto: 'X', quantidade: '0' }] }))?.erro).toBe('quantidadeInvalida');
    expect(conferir(form({ produtos: [{ ...produtoVazio(), produto: 'X', quantidade: 'abc' }] }))?.erro).toBe('quantidadeInvalida');
  });

  it('mais de 20 produtos e texto longo', () => {
    const muitos = Array.from({ length: 21 }, (_, i) => ({ ...produtoVazio(), produto: `P${i}` }));
    expect(conferir(form({ produtos: muitos }))?.erro).toBe('muitosProdutos');
    expect(conferir(form({ orientacoes: 'a'.repeat(2001) }))?.erro).toBe('textoLongo');
  });
});

describe('paraSalvar', () => {
  it('tira linhas vazias, apara textos e converte a quantidade', () => {
    const args = paraSalvar('ag1', {
      procedimento: '  Toxina ',
      areas: ['Testa'],
      parametros: [{ nome: ' Diluição ', valor: ' 2,5 ml ' }, { nome: '', valor: 'sem nome' }],
      intercorrencias: ' ',
      orientacoes: 'Não deitar.',
      produtos: [
        { produto: ' Toxina 100U ', lote: ' C3456A ', validade: '2027-08-31', quantidade: '24', unidade: 'U' },
        produtoVazio(),
        { produto: 'Anestésico', lote: '', validade: '', quantidade: '', unidade: '' },
      ],
    });
    expect(args).toEqual({
      p_agendamento: 'ag1',
      p_procedimento: 'Toxina',
      p_areas: ['Testa'],
      p_parametros: [{ nome: 'Diluição', valor: '2,5 ml' }],
      p_intercorrencias: '',
      p_orientacoes: 'Não deitar.',
      p_produtos: [
        { produto: 'Toxina 100U', lote: 'C3456A', validade: '2027-08-31', quantidade: 24, unidade: 'U' },
        { produto: 'Anestésico', lote: null, validade: null, quantidade: null, unidade: null },
      ],
    });
  });
});

describe('quando o atendimento aceita evolução', () => {
  const agora = new Date('2026-12-16T15:00:00Z');
  it('hoje ou antes, se não foi cancelado nem falta', () => {
    expect(podeTerEvolucao({ status: 'concluido', dataHora: '2026-12-10T12:00:00Z' }, agora)).toBe(true);
    expect(podeTerEvolucao({ status: 'confirmado', dataHora: '2026-12-16T22:00:00Z' }, agora)).toBe(true);
    expect(podeTerEvolucao({ status: 'confirmado', dataHora: '2026-12-17T13:00:00Z' }, agora)).toBe(false);
    expect(podeTerEvolucao({ status: 'cancelado', dataHora: '2026-12-10T12:00:00Z' }, agora)).toBe(false);
    expect(podeTerEvolucao({ status: 'no_show', dataHora: '2026-12-10T12:00:00Z' }, agora)).toBe(false);
  });

  it('pendente só quando concluído e sem evolução', () => {
    const com = new Set(['a']);
    expect(evolucaoPendente({ status: 'concluido' }, com, 'b')).toBe(true);
    expect(evolucaoPendente({ status: 'concluido' }, com, 'a')).toBe(false);
    expect(evolucaoPendente({ status: 'confirmado' }, com, 'b')).toBe(false);
  });
});
