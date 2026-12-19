// Conversão dos orçamentos (11.2, PR C3): o cartão do Início e o relatório.
import { describe, expect, it } from 'vitest';
import { resumoAbertos, resumoConversao, type LinhaConversao } from './conversao';

const linha = (o: Partial<LinhaConversao>): LinhaConversao => ({
  status: 'enviado',
  total: 100,
  profissionalId: 'p1',
  profissionalNome: 'Júlia',
  ...o,
});

describe('resumoAbertos (cartão do Início)', () => {
  it('conta os que esperam a cliente, soma o valor e separa os que vencem em até 3 dias', () => {
    const r = resumoAbertos(
      [
        { status: 'enviado', total: 200, validade: '2026-12-20' },
        { status: 'aguardando_pagamento', total: 300, validade: '2026-12-22' },
        { status: 'enviado', total: 150, validade: '2026-12-23' },
        { status: 'enviado', total: 50, validade: '2027-01-10' },
      ],
      '2026-12-19',
    );
    expect(r).toEqual({ quantidade: 4, valor: 700, vencendo: 2 });
  });

  it('ignora os já vencidos (o cron ainda não passou) e as outras situações', () => {
    const r = resumoAbertos(
      [
        { status: 'enviado', total: 200, validade: '2026-12-18' },
        { status: 'aprovado', total: 300, validade: '2026-12-22' },
        { status: 'rascunho', total: 300, validade: '2026-12-22' },
        { status: 'enviado', total: 80, validade: '2026-12-19' },
      ],
      '2026-12-19',
    );
    expect(r).toEqual({ quantidade: 1, valor: 80, vencendo: 1 });
  });
});

describe('resumoConversao (relatório)', () => {
  it('taxa = aprovados sobre enviados; o cancelado pela clínica fica fora da conta', () => {
    const r = resumoConversao([
      linha({ status: 'aprovado', total: 500 }),
      linha({ status: 'aprovado', total: 300 }),
      linha({ status: 'recusado', total: 200 }),
      linha({ status: 'vencido', total: 100 }),
      linha({ status: 'enviado', total: 100 }),
      linha({ status: 'aguardando_pagamento', total: 400 }),
      linha({ status: 'cancelado', total: 999 }),
    ]);
    expect(r.enviados).toBe(6);
    expect(r.aprovados).toBe(2);
    expect(r.recusados).toBe(1);
    expect(r.vencidos).toBe(1);
    expect(r.emAberto).toBe(2);
    expect(r.cancelados).toBe(1);
    expect(r.taxa).toBeCloseTo(33.33, 2);
    expect(r.valorEnviado).toBe(1600);
    expect(r.valorAprovado).toBe(800);
  });

  it('por profissional, de quem mais aprovou; sem profissional vira um grupo próprio', () => {
    const r = resumoConversao([
      linha({ status: 'aprovado', total: 100, profissionalId: 'p1', profissionalNome: 'Júlia' }),
      linha({ status: 'recusado', total: 100, profissionalId: 'p1', profissionalNome: 'Júlia' }),
      linha({ status: 'aprovado', total: 900, profissionalId: 'p2', profissionalNome: 'Ana' }),
      linha({ status: 'enviado', total: 50, profissionalId: null, profissionalNome: null }),
      linha({ status: 'cancelado', total: 70, profissionalId: 'p3', profissionalNome: 'Bia' }),
    ]);
    expect(r.porProfissional).toEqual([
      { id: 'p2', nome: 'Ana', enviados: 1, aprovados: 1, taxa: 100, valorAprovado: 900 },
      { id: 'p1', nome: 'Júlia', enviados: 2, aprovados: 1, taxa: 50, valorAprovado: 100 },
      { id: null, nome: null, enviados: 1, aprovados: 0, taxa: 0, valorAprovado: 0 },
    ]);
  });

  it('sem orçamentos: taxa zero, sem dividir por zero', () => {
    const r = resumoConversao([]);
    expect(r.taxa).toBe(0);
    expect(r.porProfissional).toEqual([]);
  });

  it('valores em centavos não acumulam erro de ponto flutuante', () => {
    const r = resumoConversao([
      linha({ status: 'aprovado', total: 0.1 }),
      linha({ status: 'aprovado', total: 0.2 }),
    ]);
    expect(r.valorAprovado).toBe(0.3);
  });
});
