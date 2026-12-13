// Auditoria 12/12, item 10.22: subscription-create (mensalidade da clínica).
// Roda o handler com Supabase e Asaas falsos: só admin ativo da clínica
// assina, o preço vem do banco, o cupom resgatado volta quando o Asaas falha
// e o texto cru do Asaas não vai para o navegador.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarAssinatura, type DepsCriar } from '../../supabase/functions/subscription-create/handler.ts';
import { MENSAGEM_ERRO_GATEWAY } from '../../supabase/functions/_shared/seguranca.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const CLINICA = '11111111-2222-4333-8444-555555555555';
const CHAVE = 'chave-da-plataforma';
const HOJE = '2026-12-13';

type Cenario = {
  admin?: boolean;
  erroAdmin?: boolean;
  apiKey?: string | undefined;
  assinatura?: Record<string, unknown>;
  clinica?: Record<string, unknown> | null;
  cupom?: Record<string, unknown> | null;
  falhaAsaas?: string;
};

type Fn = ReturnType<typeof vi.fn>;
let asaas: Record<
  'cancelSubscription' | 'createPayment' | 'createSubscription' | 'findOrCreateCustomer' | 'getPixQrCode' | 'listSubscriptionPayments',
  Fn
>;
let cupom: { aplicarCupomNaCobranca: Fn };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${HOJE}T12:00:00Z`));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
});

function montar(c: Cenario = {}) {
  const falha = async () => {
    throw new Error(c.falhaAsaas);
  };
  asaas = {
    cancelSubscription: vi.fn(async () => undefined),
    findOrCreateCustomer: vi.fn(async () => 'cus_1'),
    createSubscription: vi.fn(c.falhaAsaas ? falha : async () => ({ id: 'sub_novo' })),
    createPayment: vi.fn(c.falhaAsaas ? falha : async () => ({ id: 'pay_parcelado', status: 'PENDING', invoiceUrl: 'https://asaas.test/f/parc', installmentValue: 100 })),
    listSubscriptionPayments: vi.fn(async () => [
      { id: 'pay_1', status: 'PENDING', value: 100, dueDate: HOJE, invoiceUrl: 'https://asaas.test/f/pay_1' },
    ]),
    getPixQrCode: vi.fn(async () => ({ payload: 'pix-copia-e-cola', encodedImage: 'qr-base64' })),
  };
  cupom = { aplicarCupomNaCobranca: vi.fn(async () => 90) };

  const usuario = supabaseFalso({}, {
    rpc: {
      is_clinic_admin: () => (c.erroAdmin ? { data: null, error: { message: 'falhou' } } : { data: c.admin ?? true, error: null }),
    },
  });
  const banco = supabaseFalso(
    {
      planos_precos_ciclo: [
        { id: 'pc-m', plano_id: 'pl-1', ciclo: 'mensal', ativo: true, preco_mensal: 100 },
        { id: 'pc-a', plano_id: 'pl-1', ciclo: 'anual', ativo: true, preco_mensal: 80 },
      ],
      planos_assinatura: [{ id: 'pl-1', nome: 'Essencial' }],
      clinicas:
        c.clinica === null
          ? []
          : [{ id: CLINICA, nome_comercial: 'Clínica Teste', email_contato: 'contato@exemplo.com', telefone: '', cpf_cnpj: '12345678000190', ...c.clinica }],
      assinaturas_clinicas: [
        { id: 'ass-1', clinica_id: CLINICA, status: 'ativa', trial_ate: null, gateway_subscription_id: null, gateway_customer_id: null, ...c.assinatura },
      ],
      assinaturas_faturas: [],
      cupons_aplicacoes: [],
      profissional_clinicas: [{ id: 'pc-1', profissional_id: 'u-1', clinica_id: CLINICA, papel: 'admin', ativo: true }],
      notificacoes: [],
    },
    {
      rpc: {
        fn_cupom_plataforma_resgatar: () => ({
          data: c.cupom === undefined || c.cupom === null ? { ok: false } : { ok: true, id: 'cup-1', codigo: 'BEMVINDA', tipo: 'percentual', valor: 10, duracao_cobrancas: 3, ...c.cupom },
          error: null,
        }),
        fn_cupom_plataforma_devolver: () => ({ data: null, error: null }),
      },
    },
  );
  const deps: DepsCriar = {
    usuario: { id: 'u-1', email: 'admin@exemplo.com' },
    asUser: usuario.svc as unknown as DepsCriar['asUser'],
    svc: banco.svc as unknown as DepsCriar['svc'],
    apiKey: 'apiKey' in c ? c.apiKey : CHAVE,
    ambiente: 'sandbox',
    asaas: asaas as unknown as DepsCriar['asaas'],
    cupom: cupom as unknown as DepsCriar['cupom'],
  };
  return { deps, banco, usuario };
}

const PEDIDO = { clinicaId: CLINICA, planoId: 'pl-1', ciclo: 'mensal' as const, forma: 'pix' as const };

async function criar(corpo: Record<string, unknown> = PEDIDO, c: Cenario = {}) {
  const m = montar(c);
  const res = await criarAssinatura(corpo, m.deps);
  return { ...m, corpo: (await res.json()) as Record<string, any> };
}

const chamouAsaas = () => Object.values(asaas).some((f) => f.mock.calls.length > 0);

describe('subscription-create: quem pode assinar', () => {
  it('sem a chave da plataforma: platform_not_configured', async () => {
    expect((await criar(PEDIDO, { apiKey: undefined })).corpo).toMatchObject({ ok: false, code: 'platform_not_configured' });
  });

  it('pedido incompleto ou com ciclo e forma fora da lista: invalid_input', async () => {
    for (const corpo of [{}, { ...PEDIDO, clinicaId: '' }, { ...PEDIDO, ciclo: 'semanal' }, { ...PEDIDO, forma: 'dinheiro' }]) {
      expect((await criar(corpo)).corpo).toMatchObject({ ok: false, code: 'invalid_input' });
    }
  });

  it('admin desativado (is_clinic_admin = false) ou erro na checagem: forbidden, sem Asaas e sem gravar nada', async () => {
    for (const c of [{ admin: false }, { erroAdmin: true }]) {
      const { corpo, banco, usuario } = await criar(PEDIDO, c);
      expect(corpo).toMatchObject({ ok: false, code: 'forbidden' });
      expect(usuario.rpcs).toEqual([{ nome: 'is_clinic_admin', args: { p_clinica: CLINICA } }]);
      expect(banco.escritas).toEqual([]);
      expect(banco.rpcs).toEqual([]);
      expect(chamouAsaas()).toBe(false);
    }
  });

  it('plano sem preço ativo no ciclo: price_not_found', async () => {
    expect((await criar({ ...PEDIDO, ciclo: 'semestral' })).corpo).toMatchObject({ ok: false, code: 'price_not_found' });
  });

  it('sem CPF/CNPJ na clínica nem no pedido: cpf_required', async () => {
    const { corpo } = await criar(PEDIDO, { clinica: { cpf_cnpj: null } });
    expect(corpo).toMatchObject({ ok: false, code: 'cpf_required' });
    expect(chamouAsaas()).toBe(false);
  });
});

describe('subscription-create: assinatura', () => {
  it('PIX: o valor vem do banco, o cliente é da própria clínica e a 1ª fatura volta com o QR', async () => {
    const { corpo, banco } = await criar({ ...PEDIDO, valor: 1 });
    expect(asaas.findOrCreateCustomer).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ externalReference: CLINICA, cpfCnpj: '12345678000190' }));
    expect(asaas.createSubscription).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ valor: 100, nextDueDate: HOJE, externalReference: CLINICA }));
    expect(corpo).toMatchObject({ ok: true, subscriptionId: 'sub_novo', valor: 100, fatura: { pixPayload: 'pix-copia-e-cola', qrBase64: 'qr-base64' } });
    expect(banco.tabelas.assinaturas_clinicas[0]).toMatchObject({ gateway_subscription_id: 'sub_novo', gateway_customer_id: 'cus_1', forma_pagamento: 'pix', card_last4: null });
    expect(banco.tabelas.assinaturas_faturas[0]).toMatchObject({ gateway_payment_id: 'pay_1', status: 'pendente', pix_payload: 'pix-copia-e-cola' });
  });

  it('em teste grátis, a 1ª cobrança vence no fim do teste', async () => {
    await criar(PEDIDO, { assinatura: { status: 'trial', trial_ate: '2027-01-05T00:00:00Z' } });
    expect(asaas.createSubscription).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ nextDueDate: '2027-01-05' }));
  });

  it('cancela a recorrência anterior antes de criar a nova e reaproveita o cliente salvo', async () => {
    await criar(PEDIDO, { assinatura: { gateway_subscription_id: 'sub_velha', gateway_customer_id: 'cus_salvo' } });
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_velha');
    expect(asaas.findOrCreateCustomer).not.toHaveBeenCalled();
    expect(asaas.createSubscription).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ customerId: 'cus_salvo' }));
  });

  it('cartão anual em 12x: cobrança avulsa parcelada, sem recorrência', async () => {
    const { corpo } = await criar({ ...PEDIDO, ciclo: 'anual', forma: 'cartao', parcelas: 99 });
    expect(asaas.createSubscription).not.toHaveBeenCalled();
    expect(asaas.createPayment).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ valor: 960, parcelas: 12, externalReference: CLINICA }));
    expect(corpo).toMatchObject({ ok: true, subscriptionId: 'pay_parcelado', parcelas: 12 });
  });

  it('cupom: resgatado pela RPC e aplicado na 1ª fatura', async () => {
    const { corpo, banco } = await criar({ ...PEDIDO, cupom: ' BEMVINDA ' }, { cupom: {} });
    expect(banco.rpcs[0]).toEqual({
      nome: 'fn_cupom_plataforma_resgatar',
      args: { p_clinica_id: CLINICA, p_codigo: 'BEMVINDA', p_plano_id: 'pl-1', p_ciclo: 'mensal' },
    });
    expect(cupom.aplicarCupomNaCobranca).toHaveBeenCalledWith(expect.anything(), 'sandbox', CHAVE, { clinicaId: CLINICA, paymentId: 'pay_1', valorAtual: 100 });
    expect(corpo.fatura.valor).toBe(90);
    expect(banco.tabelas.assinaturas_clinicas[0]).toMatchObject({ cupom_codigo: 'BEMVINDA', cupom_cobrancas_restantes: 3 });
  });

  it('o Asaas falha: o cupom resgatado volta e o texto do Asaas não vai para o navegador', async () => {
    const { corpo, banco } = await criar({ ...PEDIDO, cupom: 'BEMVINDA' }, { cupom: {}, falhaAsaas: 'invalid_customer: CPF 123 inválido' });
    expect(corpo).toEqual({ ok: false, code: 'gateway_error', message: MENSAGEM_ERRO_GATEWAY });
    expect(banco.rpcs.map((r) => r.nome)).toEqual(['fn_cupom_plataforma_resgatar', 'fn_cupom_plataforma_devolver']);
    expect(banco.tabelas.assinaturas_clinicas[0].gateway_subscription_id).toBeNull();
  });
});
