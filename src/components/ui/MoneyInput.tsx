import type { ComponentProps } from 'react';
import { forwardRef } from 'react';
import { Input } from './Input';
import { cn } from '@/lib/cn';

type InputProps = ComponentProps<typeof Input>;

interface Props extends Omit<InputProps, 'value' | 'onChange' | 'type' | 'inputMode' | 'leftIcon' | 'placeholder'> {
  /** Valor em reais. `null`/0 deixa o campo vazio, mostrando o placeholder "0,00". */
  value: number | null | undefined;
  /** Recebe o valor em reais; `null` quando o campo fica vazio (ou zerado). */
  onChange: (value: number | null) => void;
}

/** Converte o texto digitado em reais, lendo só os dígitos como centavos. */
export function moneyFromInput(raw: string): number | null {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  const cents = digits ? parseInt(digits, 10) : 0;
  return cents > 0 ? cents / 100 : null;
}

/** Formata reais no padrão BR, sem o "R$" (ex: 1.234,56). */
export function moneyToInput(value: number | null | undefined): string {
  if (value == null || !(value > 0)) return '';
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Campo de dinheiro padrão do app (regra no DESIGN.md, "Campos de dinheiro").
 * "R$" fixo à esquerda, placeholder "0,00" e digitação da direita para a esquerda:
 * cada dígito entra nos centavos (1 → 0,01 → 0,12 → 1,23).
 */
export const MoneyInput = forwardRef<HTMLInputElement, Props>(function MoneyInput(
  { value, onChange, className, ...rest },
  ref
) {
  return (
    <Input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="0,00"
      leftIcon={<span className="text-sm font-semibold">R$</span>}
      className={cn('num', className)}
      value={moneyToInput(value)}
      onChange={(e) => onChange(moneyFromInput(e.target.value))}
      // O cursor fica sempre no fim: os dígitos entram pela direita.
      onFocus={(e) => {
        const el = e.currentTarget;
        requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
      }}
      {...rest}
    />
  );
});
