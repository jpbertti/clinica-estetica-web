/**
 * Guarda dos campos de dinheiro (ver DESIGN.md › Campos › Campos de dinheiro).
 * Todo valor em reais digitado passa pelo <MoneyInput>: "R$" à esquerda, placeholder "0,00"
 * e digitação da direita para a esquerda.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { moneyFromInput, moneyToInput } from '@/components/ui/MoneyInput';

const SRC = path.resolve(__dirname, '..');
const MONEY = path.join('components', 'ui', 'MoneyInput.tsx');

function arquivos(dir = SRC): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...arquivos(p));
    else if (p.endsWith('.tsx') && !p.endsWith('.test.tsx')) out.push(p);
  }
  return out;
}

const TODOS = arquivos().map((p) => ({ rel: path.relative(SRC, p), s: readFileSync(p, 'utf-8') }));
const fora = (re: RegExp) => TODOS.filter((f) => f.rel !== MONEY && re.test(f.s)).map((f) => f.rel);

describe('MoneyInput: digitação da direita para a esquerda', () => {
  it('cada dígito entra nos centavos', () => {
    expect(moneyFromInput('1')).toBe(0.01);
    expect(moneyFromInput('0,01' + '2')).toBe(0.12);
    expect(moneyFromInput('0,12' + '3')).toBe(1.23);
    expect(moneyFromInput('1.234,56' + '7')).toBe(12345.67);
  });

  it('apagar (ou zerar) devolve null', () => {
    expect(moneyFromInput('')).toBeNull();
    expect(moneyFromInput('0,0')).toBeNull();
  });

  it('apagar um dígito tira o último (Backspace)', () => {
    expect(moneyFromInput('1,2')).toBe(0.12);
  });

  it('formata em pt-BR e vazio mostra o placeholder', () => {
    expect(moneyToInput(1234.5)).toBe('1.234,50');
    expect(moneyToInput(0)).toBe('');
    expect(moneyToInput(null)).toBe('');
  });
});

describe('campos de dinheiro usam <MoneyInput>', () => {
  it('ninguém monta o "R$" à esquerda na mão', () => {
    const com = fora(/leftIcon=\{<span[^>]*>R\$<\/span>\}/);
    expect(com, `Use <MoneyInput>: ${com.join(', ')}`).toEqual([]);
  });

  it('sem máscara de moeda duplicada nas telas', () => {
    const com = fora(/function (parseCurrency|numberToCurrency|formatCurrencyInput)\b|currencyMaskFromCents\(|currencyInputToCents\(/);
    expect(com, `Máscara própria; use <MoneyInput>: ${com.join(', ')}`).toEqual([]);
  });

  it('sem placeholder com R$ ou valor de exemplo (só "0,00")', () => {
    const com = fora(/placeholder=(?:\{?['"`]R\$|['"](?!0,00)\d+,\d{2}['"])/);
    expect(com, `Placeholder de dinheiro fora do padrão: ${com.join(', ')}`).toEqual([]);
  });
});
