import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/repositories/packages', () => ({ packagesRepo: {} }));

import { packageContractAmount, pacotePrecoVigente } from './packagePayment';
import type { PacoteContratadoModel } from '@/types/models';

type Tpl = { valorTotal: number; precoPromocional?: number | null; dataInicioPromocao?: string | null; dataFimPromocao?: string | null };

const contrato = (valorPago: number | null, template: Tpl | null) =>
  ({ valorPago, template }) as unknown as PacoteContratadoModel;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-04T12:00:00-03:00'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('packageContractAmount', () => {
  it('sem promoção cobra o valor total', () => {
    expect(packageContractAmount(contrato(500, { valorTotal: 500 }))).toBe(500);
  });

  it('com promoção vigente cobra o preço promocional', () => {
    const c = contrato(400, {
      valorTotal: 500,
      precoPromocional: 400,
      dataInicioPromocao: '2026-12-01T00:00:00-03:00',
      dataFimPromocao: '2026-12-31T23:59:59-03:00',
    });
    expect(packageContractAmount(c)).toBe(400);
  });

  it('promoção maior que o total é ignorada', () => {
    expect(packageContractAmount(contrato(500, { valorTotal: 500, precoPromocional: 600 }))).toBe(500);
  });

  it('sem modelo usa o valor pago do contrato', () => {
    expect(packageContractAmount(contrato(320, null))).toBe(320);
  });

  // T2: o prazo da promoção vale como no banco (fn_promo_vigente).
  it('promoção vencida não vale (T2)', () => {
    const c = contrato(500, {
      valorTotal: 500,
      precoPromocional: 400,
      dataInicioPromocao: '2026-11-01T00:00:00-03:00',
      dataFimPromocao: '2026-11-30T23:59:59-03:00',
    });
    expect(packageContractAmount(c)).toBe(500);
  });

  it('promoção que ainda não começou não vale (T2)', () => {
    const c = contrato(500, {
      valorTotal: 500,
      precoPromocional: 400,
      dataInicioPromocao: '2026-12-10T00:00:00-03:00',
    });
    expect(packageContractAmount(c)).toBe(500);
  });

  // T3: o pacote foi contratado a R$ 500 e o modelo ganhou depois uma promoção
  // de R$ 400. O pagamento deve sair pelo contrato, não pelo modelo atual.
  it('cobra o valor do contrato, não o do modelo atual (T3)', () => {
    const c = contrato(500, { valorTotal: 500, precoPromocional: 400 });
    expect(packageContractAmount(c)).toBe(500);
  });

  it('contrato sem valor usa o preço vigente do modelo (T2)', () => {
    const vencida = { valorTotal: 500, precoPromocional: 400, dataFimPromocao: '2026-11-30T23:59:59-03:00' };
    expect(packageContractAmount(contrato(null, vencida))).toBe(500);
    expect(packageContractAmount(contrato(0, { valorTotal: 500, precoPromocional: 400 }))).toBe(400);
  });
});

describe('pacotePrecoVigente (igual ao fn_promo_vigente)', () => {
  const tpl = (o: Partial<Tpl> = {}): Tpl => ({ valorTotal: 500, precoPromocional: 400, ...o });

  it('promoção sem prazo vale', () => {
    expect(pacotePrecoVigente(tpl())).toBe(400);
  });

  it('vale até o fim do dia da data de fim, no horário de Brasília', () => {
    // Fim às 00:00 de hoje (Brasília): ainda vale o dia todo.
    expect(pacotePrecoVigente(tpl({ dataFimPromocao: '2026-12-04T00:00:00-03:00' }))).toBe(400);
    expect(pacotePrecoVigente(tpl({ dataFimPromocao: '2026-12-03T23:59:00-03:00' }))).toBe(500);
  });

  it('começa no instante do início', () => {
    expect(pacotePrecoVigente(tpl({ dataInicioPromocao: '2026-12-04T11:59:00-03:00' }))).toBe(400);
    expect(pacotePrecoVigente(tpl({ dataInicioPromocao: '2026-12-04T12:01:00-03:00' }))).toBe(500);
  });

  it('promoção igual ou maior que o total não vale', () => {
    expect(pacotePrecoVigente(tpl({ precoPromocional: 500 }))).toBe(500);
    expect(pacotePrecoVigente(tpl({ precoPromocional: null }))).toBe(500);
  });
});
