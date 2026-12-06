// Fase 2, item 2.21 (Banca 28/11, C13): estoque de produto >= 0.
// O campo aceitava "-5" (o `min="0"` do input não impede digitar) e o banco
// gravava. Agora a tela mostra o erro e o banco recusa (CHECK).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { estoqueValido } from '@/utils/validacao';

describe('estoqueValido', () => {
  it.each([0, 1, 250])('aceita %s', (n) => expect(estoqueValido(n)).toBe(true));
  it.each([-1, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('recusa %s', (n) => expect(estoqueValido(n)).toBe(false));
});

describe('formulário de produto', () => {
  const src = readFileSync(join(process.cwd(), 'src/pages/admin/produtos/AdminAddEditProdutoPage.tsx'), 'utf8');
  it('valida estoque atual e mínimo antes de salvar', () => {
    expect(src).toMatch(/estoqueValido\(estoqueAtual\)/);
    expect(src).toMatch(/estoqueValido\(estoqueMinimo\)/);
  });
});

describe('migration', () => {
  it('cria os CHECKs de estoque', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/database/estrutura_completa.sql'), 'utf8');
    expect(sql).toMatch(/chk_produtos_estoque_atual CHECK \(estoque_atual IS NULL OR estoque_atual >= 0\)/);
    expect(sql).toMatch(/chk_produtos_estoque_minimo CHECK \(estoque_minimo IS NULL OR estoque_minimo >= 0\)/);
  });
});
