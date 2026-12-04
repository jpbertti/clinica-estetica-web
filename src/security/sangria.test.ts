// Fase 2, item 2.20 (Banca 28/11, C12): sangria com valor 0 ou sem motivo.
// O botão "Registrar" só não fazia nada: sem aviso, a pessoa não sabia o que
// faltava. Agora cada campo mostra o erro.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { errosSangria } from '@/utils/validacao';

describe('errosSangria', () => {
  it('valor e motivo preenchidos: sem erro', () => {
    expect(errosSangria({ valor: 50, motivo: 'Troco do banco' })).toEqual({});
  });
  it('valor 0 ou vazio: erro no valor', () => {
    expect(errosSangria({ valor: 0, motivo: 'x' })).toEqual({ valor: 'caixa.errValor' });
    expect(errosSangria({ valor: null, motivo: 'x' })).toEqual({ valor: 'caixa.errValor' });
  });
  it('motivo vazio ou só espaços: erro no motivo', () => {
    expect(errosSangria({ valor: 10, motivo: '   ' })).toEqual({ motivo: 'caixa.errMotivo' });
  });
  it('os dois', () => {
    expect(errosSangria({ valor: 0, motivo: '' })).toEqual({ valor: 'caixa.errValor', motivo: 'caixa.errMotivo' });
  });
});

describe('modal de sangria', () => {
  const src = readFileSync(join(process.cwd(), 'src/pages/admin/financeiro/AdminCaixaPage.tsx'), 'utf8');
  const modal = src.slice(src.indexOf('function SangriaModal('), src.indexOf('function CloseCaixaModal('));
  it('valida com errosSangria e mostra o erro nos campos', () => {
    expect(modal).toMatch(/errosSangria\(/);
    expect(modal).toMatch(/<MoneyInput[\s\S]*?error=/);
    expect(modal).toMatch(/<Input[\s\S]*?error=/);
  });
});
