// Fase 2, item 2.14 (Avaliação geral, H12): cartão pela página do Asaas.
// O checkout pedia número, validade e CVV no app e mandava tudo para a Edge
// Function process-payment. Agora o app só cria a cobrança e manda a pessoa
// para a página de pagamento do Asaas (invoiceUrl); o cartão é digitado lá.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cartaoPendenteServe,
  linkAsaasSeguro,
  valorRecebidoCobre,
} from '../../supabase/functions/_shared/pagamentoCliente.ts';

// Supabase falso: guarda os filtros e devolve `linha`.
let linha: Record<string, unknown> | null = null;
let filtros: Array<[string, string, unknown]> = [];
vi.mock('@/lib/supabase', () => {
  const query: any = {
    select: () => query,
    eq: (c: string, v: unknown) => (filtros.push(['eq', c, v]), query),
    gte: (c: string, v: unknown) => (filtros.push(['gte', c, v]), query),
    order: () => query,
    limit: () => query,
    maybeSingle: () => Promise.resolve({ data: linha, error: null }),
  };
  return { supabase: { from: () => query } };
});

import { pagamentosRepo } from '@/repositories/pagamentos';
import { linkPagamentoSeguro } from '@/utils/linkPagamento';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('link da página do Asaas', () => {
  it.each([
    ['https://www.asaas.com/i/abc123', true],
    ['https://sandbox.asaas.com/i/abc123', true],
    ['https://asaas.com/i/abc123', true],
    ['http://www.asaas.com/i/abc123', false],
    ['https://asaas.com.golpe.io/i/abc', false],
    ['https://golpeasaas.com/i/abc', false],
    ['javascript:alert(1)', false],
    ['', false],
    [null, false],
  ])('%s → %s', (url, ok) => {
    expect(linkAsaasSeguro(url as string | null) !== null).toBe(ok);
    expect(linkPagamentoSeguro(url as string | null) !== null).toBe(ok);
  });
});

describe('cartão pendente reaproveitado', () => {
  const hoje = '2026-12-04';
  const tx = {
    tipo: 'total',
    valor: '150.00',
    parcelas: 3,
    criado_em: '2026-12-04T13:00:00Z',
    link_pagamento: 'https://www.asaas.com/i/abc',
  };
  const pedido = { tipo: 'total', valor: 150, parcelas: 3, hoje };

  it('mesmo tipo, valor, parcelas e dia: serve', () => {
    expect(cartaoPendenteServe(tx, pedido)).toBe(true);
  });
  it('outras parcelas, outro valor, outro tipo ou outro dia: não serve', () => {
    expect(cartaoPendenteServe(tx, { ...pedido, parcelas: 1 })).toBe(false);
    expect(cartaoPendenteServe(tx, { ...pedido, valor: 75 })).toBe(false);
    expect(cartaoPendenteServe(tx, { ...pedido, tipo: 'sinal' })).toBe(false);
    expect(cartaoPendenteServe(tx, { ...pedido, hoje: '2026-12-05' })).toBe(false);
  });
  it('sem link válido: não serve', () => {
    expect(cartaoPendenteServe({ ...tx, link_pagamento: null }, pedido)).toBe(false);
    expect(cartaoPendenteServe({ ...tx, link_pagamento: 'https://golpe.io/i/x' }, pedido)).toBe(false);
  });
});

describe('valor recebido no webhook', () => {
  it('à vista: precisa cobrir o valor', () => {
    expect(valorRecebidoCobre(100, 1, 100)).toBe(true);
    expect(valorRecebidoCobre(99.5, 1, 100)).toBe(false);
  });
  it('parcelado: o Asaas avisa por parcela; o total das parcelas cobre o valor', () => {
    // 100 em 3x = 33,33 + 33,33 + 33,34
    expect(valorRecebidoCobre(33.33, 3, 100)).toBe(true);
    expect(valorRecebidoCobre(20, 3, 100)).toBe(false);
  });
});

describe('repositório: cartão pendente do agendamento', () => {
  beforeEach(() => {
    linha = null;
    filtros = [];
  });

  it('busca só cartão pendente do agendamento, criado hoje', async () => {
    await pagamentosRepo.cartaoPendente('ag-1');
    expect(filtros).toContainEqual(['eq', 'agendamento_id', 'ag-1']);
    expect(filtros).toContainEqual(['eq', 'metodo', 'cartao_credito']);
    expect(filtros).toContainEqual(['eq', 'status', 'pendente']);
    expect(filtros.some(([op, c]) => op === 'gte' && c === 'criado_em')).toBe(true);
  });

  it('devolve o link quando ele é do Asaas', async () => {
    linha = { id: 'tx-1', tipo: 'sinal', parcelas: 2, link_pagamento: 'https://www.asaas.com/i/abc' };
    expect(await pagamentosRepo.cartaoPendente('ag-1')).toEqual({
      transacaoId: 'tx-1',
      tipo: 'sinal',
      parcelas: 2,
      link: 'https://www.asaas.com/i/abc',
    });
  });

  it('ignora link que não é do Asaas', async () => {
    linha = { id: 'tx-1', tipo: 'total', parcelas: 1, link_pagamento: 'https://golpe.io/i/abc' };
    expect(await pagamentosRepo.cartaoPendente('ag-1')).toBeNull();
  });
});

describe('o número do cartão não passa mais pelo app nem pela Edge Function', () => {
  it('process-payment não lê dados do cartão e devolve o link', () => {
    const src = ler('supabase/functions/process-payment/index.ts');
    expect(src).not.toMatch(/card\.number|\bccv\b|card_required/);
    expect(src).toMatch(/linkPagamento/);
  });

  it('a cobrança avulsa do cliente não manda creditCard ao Asaas', () => {
    const src = ler('supabase/functions/_shared/asaas.ts');
    const inicio = src.indexOf('export async function createPayment(');
    const fim = src.indexOf('\n}\n', inicio);
    const corpo = src.slice(inicio, fim);
    expect(corpo).not.toMatch(/creditCard\s*=|creditCardHolderInfo/);
    expect(corpo).toMatch(/invoiceUrl/);
  });

  it('o checkout não tem mais campos de cartão', () => {
    const src = ler('src/pages/usuario/agenda/CheckoutPage.tsx');
    expect(src).not.toMatch(/cc-number|cc-csc|cc-exp|cardCvv/);
  });

  it('processPayment não aceita mais `card`', () => {
    const src = ler('src/repositories/pagamentos.ts');
    const inicio = src.indexOf('async processPayment(');
    const fim = src.indexOf('async pixPendente(');
    expect(src.slice(inicio, fim)).not.toMatch(/card\?:|ccv/);
  });

  it('o webhook soma as parcelas antes de comparar o valor', () => {
    const src = ler('supabase/functions/asaas-webhook/handler.ts');
    expect(src).toMatch(/valorRecebidoCobre\(/);
  });
});
