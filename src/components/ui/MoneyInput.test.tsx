import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MoneyInput, moneyFromInput, moneyToInput } from './MoneyInput';

function Campo({ inicial = null as number | null }) {
  const [v, setV] = useState<number | null>(inicial);
  return (
    <>
      <MoneyInput aria-label="valor" value={v} onChange={setV} />
      <output data-testid="valor">{v === null ? 'null' : String(v)}</output>
    </>
  );
}

const valor = () => screen.getByTestId('valor').textContent;
const campo = () => screen.getByLabelText('valor') as HTMLInputElement;

describe('moneyFromInput / moneyToInput', () => {
  it('lê só os dígitos como centavos', () => {
    expect(moneyFromInput('12345')).toBe(123.45);
    expect(moneyFromInput('1.234,56')).toBe(1234.56);
    expect(moneyFromInput('R$ 0,01')).toBe(0.01);
  });

  it('vazio ou zero vira null', () => {
    expect(moneyFromInput('')).toBeNull();
    expect(moneyFromInput('0,00')).toBeNull();
    expect(moneyFromInput('abc')).toBeNull();
  });

  it('limita a 13 dígitos (não perde precisão)', () => {
    const v = moneyFromInput('9'.repeat(20));
    expect(v).toBe(99999999999.99);
  });

  it('formata no padrão brasileiro, sem R$', () => {
    expect(moneyToInput(1234.56)).toBe('1.234,56');
    expect(moneyToInput(0.01)).toBe('0,01');
    expect(moneyToInput(null)).toBe('');
    expect(moneyToInput(0)).toBe('');
  });

  it('não perde centavo em nenhum valor de R$ 0,01 a R$ 999,99', () => {
    const errados: string[] = [];
    // Leitura de todos os valores (rápida) e ida e volta pela formatação numa
    // amostra de 1 a cada 7 centavos, que passa por todos os finais de 0 a 99.
    for (let cents = 1; cents <= 99999; cents++) {
      const reais = cents / 100;
      if (moneyFromInput(String(cents)) !== reais) errados.push(`ler ${cents}`);
      if (cents % 7 === 0 && moneyFromInput(moneyToInput(reais)) !== reais) errados.push(`formatar ${cents}`);
    }
    expect(errados).toEqual([]);
  });
});

describe('<MoneyInput />', () => {
  it('digitar 12345 dá 123,45', async () => {
    render(<Campo />);
    await userEvent.type(campo(), '12345');
    expect(campo().value).toBe('123,45');
    expect(valor()).toBe('123.45');
  });

  it('cada dígito entra pela direita: 1 → 0,01 → 0,12 → 1,23', async () => {
    render(<Campo />);
    const vistos: string[] = [];
    for (const d of '123') {
      await userEvent.type(campo(), d);
      vistos.push(campo().value);
    }
    expect(vistos).toEqual(['0,01', '0,12', '1,23']);
  });

  it('apagar o último dígito de 123,45 dá 12,34', async () => {
    render(<Campo inicial={123.45} />);
    await userEvent.type(campo(), '{backspace}');
    expect(campo().value).toBe('12,34');
    expect(valor()).toBe('12.34');
  });

  it('apagar tudo deixa o campo vazio e o valor null', async () => {
    render(<Campo inicial={0.5} />);
    await userEvent.clear(campo());
    expect(campo().value).toBe('');
    expect(valor()).toBe('null');
  });

  it('ignora letras', async () => {
    render(<Campo />);
    await userEvent.type(campo(), '1a2b');
    expect(campo().value).toBe('0,12');
  });

  it('mostra o R$ fixo e o placeholder 0,00', () => {
    render(<Campo />);
    expect(screen.getByText('R$')).toBeInTheDocument();
    expect(campo().placeholder).toBe('0,00');
  });
});
