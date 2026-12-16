// Evolução por sessão (item 11.3): regras puras da tela.
import { describe, expect, it } from 'vitest';
import {
  conferir,
  editavel,
  evolucaoPendente,
  lerQuantidade,
  lerMapa,
  moverPonto,
  novoPonto,
  paraSalvar,
  somaPorProduto,
  type PontoMapa,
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
      // Sem mapa: lista vazia (o banco grava [] e não guarda o mapa anterior).
      p_mapa: [],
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

describe('mapa de aplicação', () => {
  const toxina = { produto: 'Toxina 100U', lote: 'C3456A', validade: '', quantidade: '24', unidade: 'U' as const };
  const ponto = (over: Partial<PontoMapa> = {}): PontoMapa => ({
    vista: 'rosto',
    x: 50,
    y: 20,
    produto: 'Toxina 100U',
    quantidade: '4',
    unidade: 'U',
    ...over,
  });

  it('vai para o banco com x e y de uma casa e a quantidade como número', () => {
    const args = paraSalvar('ag1', {
      ...form({ produtos: [toxina] }),
      areas: [],
      parametros: [],
      mapa: [ponto({ x: 33.333, y: 12.06, produto: ' Toxina 100U ', quantidade: '2,5' }), ponto({ quantidade: '', unidade: '' })],
    });
    expect(args.p_mapa).toEqual([
      { vista: 'rosto', x: 33.3, y: 12.1, produto: 'Toxina 100U', quantidade: 2.5, unidade: 'U' },
      { vista: 'rosto', x: 50, y: 20, produto: 'Toxina 100U', quantidade: null, unidade: null },
    ]);
  });

  it('confere o produto e a quantidade de cada ponto', () => {
    const base = form({ produtos: [toxina] });
    expect(conferir({ ...base, mapa: [ponto()] })).toBeNull();
    expect(conferir({ ...base, mapa: [ponto({ produto: '' })] })).toEqual({ erro: 'mapaSemProduto' });
    expect(conferir({ ...base, mapa: [ponto({ produto: 'Ácido hialurônico' })] })).toEqual({ erro: 'mapaProdutoFora' });
    expect(conferir({ ...base, mapa: [ponto({ quantidade: '-1' })] })).toEqual({ erro: 'mapaQuantidade' });
    expect(conferir({ ...base, mapa: Array.from({ length: 201 }, () => ponto()) })).toEqual({ erro: 'muitosPontos' });
  });

  it('o ponto novo repete o produto e a dose do último; sem ponto, usa o primeiro produto', () => {
    const acido = { ...toxina, produto: 'Ácido hialurônico', unidade: 'ml' as const };
    expect(novoPonto('rosto', 10, 20, [], [produtoVazio(), toxina, acido])).toEqual(
      ponto({ x: 10, y: 20, quantidade: '' }),
    );
    expect(novoPonto('corpo_frente', 101, -3, [ponto({ produto: 'Ácido hialurônico', quantidade: '0,5', unidade: 'ml' })], [toxina, acido])).toEqual({
      vista: 'corpo_frente',
      x: 100,
      y: 0,
      produto: 'Ácido hialurônico',
      quantidade: '0,5',
      unidade: 'ml',
    });
  });

  it('as setas movem o ponto sem sair do desenho', () => {
    expect(moverPonto(ponto({ x: 99.5 }), 1, -0.5)).toMatchObject({ x: 100, y: 19.5 });
  });

  it('soma por produto e unidade, contando os pontos', () => {
    expect(
      somaPorProduto([ponto(), ponto({ quantidade: '2,5' }), ponto({ quantidade: '' }), ponto({ produto: 'Ácido', quantidade: '', unidade: 'ml' })]),
    ).toEqual([
      { produto: 'Toxina 100U', unidade: 'U', total: 6.5, pontos: 3 },
      { produto: 'Ácido', unidade: 'ml', total: null, pontos: 1 },
    ]);
  });

  it('lê o que veio do banco e deixa de fora ponto mal formado', () => {
    expect(
      lerMapa([
        { vista: 'rosto', x: 50, y: 20, produto: 'Toxina 100U', quantidade: 4, unidade: 'U' },
        { vista: 'mao', x: 1, y: 1 },
        { vista: 'rosto', x: '1', y: 1 },
      ]),
    ).toEqual([ponto()]);
    expect(lerMapa(null)).toEqual([]);
  });
});
