// Fase 1, item 1.5 (Avaliação geral, H3): troca de plano com proração.
// Antes, o plano mudava na hora e o preço só no próximo vencimento: o upgrade
// liberava o plano maior sem cobrar e o downgrade tirava na hora o que já foi pago.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VALOR_MINIMO_COBRANCA,
  decidirTroca,
  diferencaProporcional,
  inicioDoPeriodo,
} from '../../supabase/functions/_shared/assinatura.ts';

const ler = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

// Período mensal de 01/12 a 31/12 (30 dias); hoje é 16/12: falta metade.
const venc = '2026-12-31T00:00:00.000Z';
const agora = new Date('2026-12-16T00:00:00.000Z');
const base = {
  status: 'ativa',
  noGateway: 'atualizar_recorrencia' as const,
  atualMensal: 100,
  novoMensal: 200,
  cicloAtual: 'mensal' as const,
  proximoVencimento: venc,
  agora,
};

describe('diferença proporcional', () => {
  it('o período começa o mesmo dia, meses antes', () => {
    expect(inicioDoPeriodo(new Date(venc), 'mensal').toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(inicioDoPeriodo(new Date(venc), 'anual').toISOString()).toBe('2025-12-31T00:00:00.000Z');
  });
  it('metade do mês restante: metade da diferença mensal', () => {
    expect(diferencaProporcional({ ...base, cicloAtual: 'mensal', proximoVencimento: new Date(venc) })).toBe(50);
  });
  it('no ciclo anual, conta os meses do ciclo', () => {
    // Faltam 6 de 12 meses (aprox.): (200 − 100) × 12 × ~0,5.
    const d = diferencaProporcional({
      ...base,
      cicloAtual: 'anual',
      proximoVencimento: new Date('2027-06-16T00:00:00.000Z'),
    });
    expect(d).toBeGreaterThan(590);
    expect(d).toBeLessThan(610);
  });
  it('arredonda em centavos e nunca fica negativa', () => {
    const d = diferencaProporcional({ ...base, novoMensal: 133.33, proximoVencimento: new Date(venc) });
    expect(Number(d.toFixed(2))).toBe(d);
    expect(diferencaProporcional({ ...base, novoMensal: 50, proximoVencimento: new Date(venc) })).toBe(0);
  });
});

describe('como a troca acontece', () => {
  it('upgrade com plano pago: cobra a diferença e troca depois', () => {
    expect(decidirTroca(base)).toEqual({ tipo: 'upgrade', diferenca: 50, ate: venc });
  });
  it('downgrade: agenda para o fim do período pago', () => {
    expect(decidirTroca({ ...base, novoMensal: 60 })).toEqual({ tipo: 'agendada', em: venc });
  });
  it('mesmo preço mensal, outro ciclo: agenda', () => {
    expect(decidirTroca({ ...base, novoMensal: 100 })).toEqual({ tipo: 'agendada', em: venc });
  });
  it('diferença abaixo do mínimo de cobrança: troca na hora, sem cobrar', () => {
    const quaseNoFim = new Date('2026-12-30T12:00:00.000Z');
    expect(decidirTroca({ ...base, agora: quaseNoFim }).tipo).toBe('imediata');
    expect(VALOR_MINIMO_COBRANCA).toBe(5);
  });
  it('teste grátis: troca na hora (nada foi pago)', () => {
    expect(decidirTroca({ ...base, status: 'trial' })).toEqual({ tipo: 'imediata' });
  });
  it('sem recorrência no Asaas: troca na hora', () => {
    expect(decidirTroca({ ...base, noGateway: 'sem_gateway' })).toEqual({ tipo: 'imediata' });
  });
  it('pagamento em atraso: não troca antes de regularizar', () => {
    expect(decidirTroca({ ...base, status: 'inadimplente' })).toMatchObject({ tipo: 'bloquear', code: 'subscription_overdue' });
  });
  it('cancelada ou parcelada: precisa assinar de novo', () => {
    expect(decidirTroca({ ...base, noGateway: 'bloquear' })).toMatchObject({ tipo: 'bloquear' });
  });
  it('vencimento já passou: troca na hora (a cobrança em aberto já sai no valor novo)', () => {
    expect(decidirTroca({ ...base, proximoVencimento: '2026-12-01T00:00:00.000Z' }).tipo).toBe('imediata');
  });
});

describe('subscription-manage e webhook', () => {
  const manage = ler('supabase/functions/subscription-manage/handler.ts');
  const webhook = ler('supabase/functions/asaas-platform-webhook/handler.ts');

  it('a troca não muda o plano direto na tabela (só pela função do banco)', () => {
    expect(/\.update\(\{[^}]*plano_id:/s.test(manage)).toBe(false);
    expect(manage.includes("'fn_troca_plano_efetivar'")).toBe(true);
  });
  it('usa a decisão de proração', () => {
    expect(manage.includes('decidirTroca(')).toBe(true);
  });
  it('o webhook trata a cobrança da diferença à parte, antes da fatura da mensalidade', () => {
    expect(webhook.indexOf('processarTrocaDePlano(')).toBeGreaterThan(-1);
    expect(webhook.indexOf('processarTrocaDePlano(')).toBeLessThan(webhook.indexOf("from('assinaturas_faturas')"));
  });
  it('o webhook aplica a troca agendada no pagamento do período', () => {
    expect(webhook.includes("'fn_troca_plano_no_pagamento'")).toBe(true);
  });
});
