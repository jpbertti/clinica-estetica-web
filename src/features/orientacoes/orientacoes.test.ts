// Orientações pós-procedimento (14.4): as regras da tela, iguais às do banco.
import { describe, expect, it } from 'vitest';
import {
  EXEMPLOS,
  RASCUNHO_VAZIO,
  blocosDoTexto,
  lerProdutos,
  modeloDoServico,
  preencherVariaveis,
  produtosParaSalvar,
  servicosEmOutroModelo,
  validarModelo,
  type ModeloOrientacao,
} from './orientacoes';

const modelo = (over: Partial<ModeloOrientacao>): ModeloOrientacao => ({
  id: 'm1',
  clinicaId: 'c1',
  titulo: 'Cuidados',
  texto: 'Texto',
  produtos: [],
  ativo: true,
  compartilhado: true,
  criadoPor: 'p1',
  servicoIds: [],
  ...over,
});

describe('produtos para usar em casa', () => {
  it('lê do banco e ignora item sem nome ou fora do formato', () => {
    expect(
      lerProdutos([
        { nome: 'Protetor FPS 50', uso: 'De manhã', produto_id: 'pr1' },
        { nome: 'Gel', uso: null },
        { nome: '' },
        'texto solto',
        null,
      ]),
    ).toEqual([
      { nome: 'Protetor FPS 50', uso: 'De manhã', produtoId: 'pr1' },
      { nome: 'Gel', uso: '' },
    ]);
    expect(lerProdutos(null)).toEqual([]);
    expect(lerProdutos({ nome: 'x' })).toEqual([]);
  });

  it('salva sem linha vazia, com espaços aparados e o id do catálogo', () => {
    expect(
      produtosParaSalvar([
        { nome: '  Protetor   FPS 50 ', uso: ' De manhã ', produtoId: 'pr1' },
        { nome: '   ', uso: 'sem nome' },
        { nome: 'Gel', uso: '' },
      ]),
    ).toEqual([
      { nome: 'Protetor FPS 50', uso: 'De manhã', produto_id: 'pr1' },
      { nome: 'Gel', uso: '' },
    ]);
  });
});

describe('validar o modelo', () => {
  const ok = { ...RASCUNHO_VAZIO, titulo: 'Cuidados', texto: 'Evite sol.' };

  it('título e texto obrigatórios, com os limites do banco', () => {
    expect(validarModelo(ok)).toBeNull();
    expect(validarModelo({ ...ok, titulo: '   ' })).toBe('orientacoes.erro.titulo');
    expect(validarModelo({ ...ok, titulo: 'x'.repeat(121) })).toBe('orientacoes.erro.titulo');
    expect(validarModelo({ ...ok, texto: '' })).toBe('orientacoes.erro.texto');
    expect(validarModelo({ ...ok, texto: 'x'.repeat(5001) })).toBe('orientacoes.erro.texto');
  });

  it('até 20 produtos, com nome e modo de usar curtos', () => {
    const p = (n: number) => Array.from({ length: n }, (_, i) => ({ nome: `P${i}`, uso: '' }));
    expect(validarModelo({ ...ok, produtos: p(20) })).toBeNull();
    expect(validarModelo({ ...ok, produtos: p(21) })).toBe('orientacoes.erro.produtos');
    expect(validarModelo({ ...ok, produtos: [...p(20), { nome: ' ', uso: '' }] })).toBeNull();
    expect(validarModelo({ ...ok, produtos: [{ nome: 'P', uso: 'x'.repeat(301) }] })).toBe('orientacoes.erro.produtoLongo');
  });

  it('modelo só meu não fica ligado a serviço', () => {
    expect(validarModelo({ ...ok, compartilhado: false, servicoIds: ['s1'] })).toBe('orientacoes.erro.privadoComServico');
    expect(validarModelo({ ...ok, compartilhado: false, servicoIds: [] })).toBeNull();
    expect(validarModelo({ ...ok, compartilhado: false, ativo: false, servicoIds: ['s1'] })).toBeNull();
  });

  it('os exemplos prontos passam', () => {
    for (const e of EXEMPLOS) expect(validarModelo({ ...RASCUNHO_VAZIO, ...e })).toBeNull();
  });
});

describe('variáveis', () => {
  it('troca como o banco: cliente e profissional pelo primeiro nome', () => {
    expect(
      preencherVariaveis('Olá, {{cliente}}! {{servico}} com {{profissional}} na {{clinica}} em {{data}}. {{cliente}}', {
        cliente: 'Maria Souza',
        servico: 'Limpeza de pele',
        profissional: 'Ana Lima',
        clinica: 'Bella',
        data: '10/12/2026',
      }),
    ).toBe('Olá, Maria! Limpeza de pele com Ana na Bella em 10/12/2026. Maria');
    expect(preencherVariaveis('{{cliente}}|{{data}}', {})).toBe('|');
  });
});

describe('modelos e serviços', () => {
  const modelos = [
    modelo({ id: 'm1', titulo: 'Limpeza', servicoIds: ['s1', 's2'] }),
    modelo({ id: 'm2', titulo: 'Toxina', servicoIds: ['s3'], ativo: false }),
  ];

  it('o modelo do serviço é o ativo ligado a ele', () => {
    expect(modeloDoServico(modelos, 's2')?.id).toBe('m1');
    expect(modeloDoServico(modelos, 's3')).toBeNull();
    expect(modeloDoServico(modelos, null)).toBeNull();
  });

  it('serviços já em outro modelo, sem contar o que está aberto', () => {
    expect([...servicosEmOutroModelo(modelos, 'm1')]).toEqual([['s3', 'Toxina']]);
    expect(servicosEmOutroModelo(modelos, null).get('s1')).toBe('Limpeza');
  });
});

describe('texto em blocos', () => {
  it('linhas com - ou • viram lista; linha vazia some', () => {
    expect(blocosDoTexto('Olá!\n- Evite sol\n• Use protetor\n\nVolte em 15 dias.\n* Sem ácido')).toEqual([
      { tipo: 'paragrafo', texto: 'Olá!' },
      { tipo: 'lista', itens: ['Evite sol', 'Use protetor'] },
      { tipo: 'paragrafo', texto: 'Volte em 15 dias.' },
      { tipo: 'lista', itens: ['Sem ácido'] },
    ]);
  });
});
