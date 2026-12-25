// Auditoria 12/12, item 10.22: subscription-manage (troca de plano, forma de
// pagamento e cancelamento da mensalidade). Roda o handler com Supabase e
// Asaas falsos: só admin ativo da clínica mexe, a diferença já paga não deixa
// desistir, e a troca é desfeita quando o Asaas falha.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gerenciarAssinatura, type DepsGerenciar } from '../../supabase/functions/subscription-manage/handler.ts';
import { MENSAGEM_ERRO_GATEWAY } from '../../supabase/functions/_shared/seguranca.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const CLINICA = '11111111-2222-4333-8444-555555555555';
const CHAVE = 'chave-da-plataforma';

type Cenario = {
  admin?: boolean;
  semAssinatura?: boolean;
  assinatura?: Record<string, unknown>;
  troca?: Record<string, unknown>;
  cobrancaDaTroca?: string;
  falhaAsaas?: string;
  erroInsertTroca?: { code?: string; message: string };
};

type Fn = ReturnType<typeof vi.fn>;
let asaas: Record<
  'cancelPayment' | 'cancelSubscription' | 'createCobrancaAvulsa' | 'getPayment' | 'getSubscription' | 'updateSubscriptionForma' | 'updateSubscriptionPlan',
  Fn
>;
let cupom: { reaplicarCupomNasPendentes: Fn };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
});

function montar(c: Cenario = {}) {
  const falhaOu = <T,>(v: T) => async () => {
    if (c.falhaAsaas) throw new Error(c.falhaAsaas);
    return v;
  };
  asaas = {
    cancelPayment: vi.fn(async () => undefined),
    cancelSubscription: vi.fn(async () => undefined),
    createCobrancaAvulsa: vi.fn(falhaOu({ id: 'pay_dif', invoiceUrl: 'https://asaas.test/f/pay_dif' })),
    getPayment: vi.fn(async () => ({ id: 'pay_dif', status: c.cobrancaDaTroca ?? 'PENDING' })),
    getSubscription: vi.fn(async () => ({ id: 'sub_1', value: 100 })),
    updateSubscriptionForma: vi.fn(falhaOu(undefined)),
    updateSubscriptionPlan: vi.fn(falhaOu(undefined)),
  };
  cupom = { reaplicarCupomNasPendentes: vi.fn(async () => undefined) };

  const usuario = supabaseFalso({}, { rpc: { is_clinic_admin: () => ({ data: c.admin ?? true, error: null }) } });
  const banco = supabaseFalso(
    {
      assinaturas_clinicas: c.semAssinatura
        ? []
        : [
            {
              id: 'ass-1',
              clinica_id: CLINICA,
              status: 'ativa',
              ciclo: 'mensal',
              plano_id: 'pl-1',
              gateway_subscription_id: 'sub_1',
              gateway_customer_id: 'cus_1',
              proximo_vencimento: '2027-01-10',
              trial_ate: null,
              metadata: {},
              card_last4: '4242',
              ...c.assinatura,
            },
          ],
      assinaturas_trocas: c.troca
        ? [{ id: 'tr-1', clinica_id: CLINICA, status: 'aguardando', tipo: 'upgrade', gateway_payment_id: 'pay_dif', valor_ciclo_de: 100, ciclo_de: 'mensal', ...c.troca }]
        : [],
      assinaturas_faturas: [{ id: 'f-1', clinica_id: CLINICA, status: 'pendente', forma_pagamento: 'pix' }],
      planos_assinatura: [
        { id: 'pl-1', nome: 'Essencial', preco_mensal: 100, ativo: true },
        { id: 'pl-2', nome: 'Completo', preco_mensal: 200, ativo: true },
      ],
      planos_precos_ciclo: [
        { id: 'pc-1', plano_id: 'pl-1', ciclo: 'mensal', ativo: true, preco_mensal: 100 },
        { id: 'pc-2', plano_id: 'pl-2', ciclo: 'mensal', ativo: true, preco_mensal: 200 },
      ],
      profissional_clinicas: [{ id: 'pc-a', profissional_id: 'u-1', clinica_id: CLINICA, papel: 'admin', ativo: true }],
      notificacoes: [],
    },
    {
      rpc: { fn_troca_plano_efetivar: () => ({ data: null, error: null }) },
      erroInsert: (tabela) => (tabela === 'assinaturas_trocas' ? (c.erroInsertTroca ?? null) : null),
    },
  );
  const deps: DepsGerenciar = {
    usuario: { id: 'u-1' },
    asUser: usuario.svc as unknown as DepsGerenciar['asUser'],
    svc: banco.svc as unknown as DepsGerenciar['svc'],
    apiKey: CHAVE,
    ambiente: 'sandbox',
    asaas: asaas as unknown as DepsGerenciar['asaas'],
    cupom: cupom as unknown as DepsGerenciar['cupom'],
  };
  return { deps, banco };
}

async function pedir(corpo: Record<string, unknown>, c: Cenario = {}) {
  const m = montar(c);
  const res = await gerenciarAssinatura({ clinicaId: CLINICA, ...corpo }, m.deps);
  return { ...m, corpo: (await res.json()) as Record<string, any> };
}

const chamouAsaas = () => Object.values(asaas).some((f) => f.mock.calls.length > 0);
const UPGRADE = { action: 'change', planoId: 'pl-2', ciclo: 'mensal' };

describe('subscription-manage: quem pode mexer', () => {
  it('ação fora da lista ou sem clínica: invalid_input', async () => {
    expect((await pedir({ action: 'apagar' })).corpo).toMatchObject({ ok: false, code: 'invalid_input' });
    expect((await pedir({ action: 'cancel', clinicaId: '' })).corpo).toMatchObject({ ok: false, code: 'invalid_input' });
  });

  it('admin desativado: forbidden em toda ação, sem Asaas e sem gravar nada', async () => {
    for (const action of ['preview', 'change', 'cancel_change', 'payment_method', 'cancel']) {
      const { corpo, banco } = await pedir({ action, planoId: 'pl-2', ciclo: 'mensal', forma: 'pix' }, { admin: false, troca: {} });
      expect(corpo, action).toMatchObject({ ok: false, code: 'forbidden' });
      expect(banco.escritas, action).toEqual([]);
      expect(banco.rpcs, action).toEqual([]);
      expect(chamouAsaas(), action).toBe(false);
    }
  });

  it('clínica sem assinatura: no_subscription', async () => {
    expect((await pedir({ action: 'cancel' }, { semAssinatura: true })).corpo).toMatchObject({ ok: false, code: 'no_subscription' });
  });
});

describe('subscription-manage: troca de plano', () => {
  it('o mesmo plano e ciclo: same_plan', async () => {
    expect((await pedir({ action: 'change', planoId: 'pl-1', ciclo: 'mensal' })).corpo).toMatchObject({ ok: false, code: 'same_plan' });
  });

  it('preview não muda nada', async () => {
    const { corpo, banco } = await pedir({ ...UPGRADE, action: 'preview' });
    expect(corpo).toMatchObject({ ok: true, tipo: 'upgrade', valor: 200 });
    expect(banco.escritas).toEqual([]);
    expect(asaas.createCobrancaAvulsa).not.toHaveBeenCalled();
  });

  it('upgrade: cobra a diferença e a troca fica aguardando o pagamento', async () => {
    const { corpo, banco } = await pedir(UPGRADE);
    expect(corpo).toMatchObject({ ok: true, tipo: 'upgrade', valor: 200, fatura: { url: 'https://asaas.test/f/pay_dif', vencimento: '2026-12-16' } });
    expect(asaas.createCobrancaAvulsa).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ customerId: 'cus_1', externalReference: CLINICA }));
    expect(banco.tabelas.assinaturas_trocas[0]).toMatchObject({ tipo: 'upgrade', plano_id: 'pl-2', gateway_payment_id: 'pay_dif', criado_por: 'u-1' });
    // O plano só muda quando o webhook confirmar o pagamento.
    expect(banco.tabelas.assinaturas_clinicas[0].plano_id).toBe('pl-1');
  });

  it('o Asaas falha no upgrade: a troca é desfeita e o texto do Asaas não vai para o navegador', async () => {
    const { corpo, banco } = await pedir(UPGRADE, { falhaAsaas: 'customer cus_1 not found' });
    expect(corpo).toEqual({ ok: false, code: 'gateway_error', message: MENSAGEM_ERRO_GATEWAY });
    expect(banco.tabelas.assinaturas_trocas).toEqual([]);
  });

  it('outra troca já em andamento: change_pending', async () => {
    expect((await pedir(UPGRADE, { troca: {} })).corpo).toMatchObject({ ok: false, code: 'change_pending' });
    // Corrida: o índice único do banco segura a segunda troca.
    const corrida = await pedir(UPGRADE, { erroInsertTroca: { code: '23505', message: 'duplicate key' } });
    expect(corrida.corpo).toMatchObject({ ok: false, code: 'change_pending' });
    expect(asaas.createCobrancaAvulsa).not.toHaveBeenCalled();
  });
});

describe('subscription-manage: desistir da troca', () => {
  it('diferença já paga: não deixa desistir nem cancela a cobrança', async () => {
    const { corpo, banco } = await pedir({ action: 'cancel_change' }, { troca: {}, cobrancaDaTroca: 'RECEIVED' });
    expect(asaas.getPayment).toHaveBeenCalledWith('sandbox', CHAVE, 'pay_dif');
    expect(corpo).toMatchObject({ ok: false, code: 'change_already_paid' });
    expect(asaas.cancelPayment).not.toHaveBeenCalled();
    expect(banco.tabelas.assinaturas_trocas[0].status).toBe('aguardando');
  });

  it('diferença não paga: cancela a cobrança e a troca', async () => {
    const { corpo, banco } = await pedir({ action: 'cancel_change' }, { troca: {} });
    expect(corpo).toEqual({ ok: true });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', CHAVE, 'pay_dif');
    expect(banco.tabelas.assinaturas_trocas[0].status).toBe('cancelada');
  });

  it('agendada: a recorrência volta ao valor de antes', async () => {
    await pedir({ action: 'cancel_change' }, { troca: { tipo: 'agendada', gateway_payment_id: null } });
    expect(asaas.updateSubscriptionPlan).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_1', { valor: 100, ciclo: 'mensal', atualizarPendentes: true });
    expect(cupom.reaplicarCupomNasPendentes).toHaveBeenCalled();
  });
});

describe('subscription-manage: forma de pagamento e cancelamento', () => {
  it('troca a forma no Asaas e apaga o cartão exibido', async () => {
    const { corpo, banco } = await pedir({ action: 'payment_method', forma: 'boleto' });
    expect(corpo).toEqual({ ok: true, forma: 'boleto' });
    expect(asaas.updateSubscriptionForma).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_1', 'boleto');
    expect(banco.tabelas.assinaturas_clinicas[0]).toMatchObject({ forma_pagamento: 'boleto', card_last4: null });
    expect(banco.tabelas.assinaturas_faturas[0].forma_pagamento).toBe('boleto');
  });

  it('cancela: recorrência cancelada no Asaas e acesso até o fim do período pago', async () => {
    const { corpo, banco } = await pedir({ action: 'cancel' }, { troca: {} });
    expect(corpo).toEqual({ ok: true, acessoAte: '2027-01-10' });
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_1');
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', CHAVE, 'pay_dif');
    expect(banco.tabelas.assinaturas_clinicas[0].status).toBe('cancelada');
    expect(banco.tabelas.assinaturas_trocas[0].status).toBe('cancelada');
  });

  it('o Asaas não confirma o cancelamento: erro, e a assinatura não é dada como cancelada', async () => {
    const m = montar({});
    asaas.cancelSubscription.mockRejectedValue(new Error('Asaas HTTP 500 [DELETE /subscriptions/:id → 500]'));
    const res = await gerenciarAssinatura({ clinicaId: CLINICA, action: 'cancel' }, m.deps);
    expect(await res.json()).toMatchObject({ ok: false, code: 'gateway_error' });
    expect(m.banco.tabelas.assinaturas_clinicas[0].status).toBe('ativa');
  });

  it.each([
    ['contratação', { tipo: 'contratacao', gateway_subscription_id: 'sub_2', gateway_payment_id: null }, 'cancelSubscription'],
    ['diferença do upgrade', {}, 'cancelPayment'],
  ] as const)('a cobrança pendente (%s) não pôde ser cancelada: nada muda, para ninguém pagar por um plano cancelado', async (_, troca, chamada) => {
    const m = montar({ troca });
    asaas[chamada].mockRejectedValue(new Error('Asaas HTTP 500 [DELETE → 500]'));
    const res = await gerenciarAssinatura({ clinicaId: CLINICA, action: 'cancel' }, m.deps);
    expect(await res.json()).toMatchObject({ ok: false, code: 'gateway_error' });
    expect(m.banco.tabelas.assinaturas_clinicas[0].status).toBe('ativa');
    expect(m.banco.tabelas.assinaturas_trocas[0].status).toBe('aguardando');
    expect(asaas.cancelSubscription.mock.calls.map((c) => c[2])).not.toContain('sub_1');
  });

  it('a recorrência já não existe no Asaas (404): cancela normalmente', async () => {
    const m = montar({});
    asaas.cancelSubscription.mockRejectedValue(new Error('Asaas HTTP 404 [DELETE /subscriptions/:id → 404]'));
    const res = await gerenciarAssinatura({ clinicaId: CLINICA, action: 'cancel' }, m.deps);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it('desistir de uma contratação: encerra a recorrência nova e devolve o cupom', async () => {
    const troca = { tipo: 'contratacao', gateway_subscription_id: 'sub_2', cupom: { id: 'cup-1' } };
    const { corpo, banco } = await pedir({ action: 'cancel_change' }, { troca });
    expect(corpo).toEqual({ ok: true });
    expect(asaas.cancelSubscription.mock.calls.map((c) => c[2])).toEqual(['sub_2']);
    expect(banco.rpcs.map((r) => r.nome)).toContain('fn_cupom_plataforma_devolver');
    expect(banco.tabelas.assinaturas_clinicas[0].status).toBe('ativa');
  });

  it('já cancelada: already_canceled', async () => {
    expect((await pedir({ action: 'cancel' }, { assinatura: { status: 'cancelada' } })).corpo).toMatchObject({ ok: false, code: 'already_canceled' });
  });
});
