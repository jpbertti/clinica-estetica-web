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
  planoAtivo?: boolean;
  /** Contratação ou troca que já aguardava. */
  pendente?: Record<string, unknown>;
  /** Status da cobrança consultada no Asaas (getPayment). */
  cobranca?: string;
  erroInsertTroca?: { code?: string; message: string };
  falhaListar?: boolean;
};

type Fn = ReturnType<typeof vi.fn>;
let asaas: Record<
  | 'cancelPayment'
  | 'cancelSubscription'
  | 'createPayment'
  | 'createSubscription'
  | 'findOrCreateCustomer'
  | 'getPayment'
  | 'getPixQrCode'
  | 'listSubscriptionPayments',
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
    cancelPayment: vi.fn(async () => undefined),
    getPayment: vi.fn(async () => ({ id: 'pay_x', status: c.cobranca ?? 'PENDING', value: 100 })),
    findOrCreateCustomer: vi.fn(async () => 'cus_1'),
    createSubscription: vi.fn(c.falhaAsaas ? falha : async () => ({ id: 'sub_novo' })),
    createPayment: vi.fn(c.falhaAsaas ? falha : async () => ({ id: 'pay_parcelado', status: 'PENDING', invoiceUrl: 'https://asaas.test/f/parc', installmentValue: 100 })),
    listSubscriptionPayments: vi.fn(async () => {
      if (c.falhaListar) throw new Error('fora do ar');
      return [{ id: 'pay_1', status: 'PENDING', value: 100, dueDate: HOJE, invoiceUrl: 'https://asaas.test/f/pay_1' }];
    }),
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
      planos_assinatura: [{ id: 'pl-1', nome: 'Essencial', ativo: c.planoAtivo ?? true }],
      clinicas:
        c.clinica === null
          ? []
          : [{ id: CLINICA, nome_comercial: 'Clínica Teste', email_contato: 'contato@exemplo.com', telefone: '', cpf_cnpj: '12345678000190', ...c.clinica }],
      assinaturas_clinicas: [
        { id: 'ass-1', clinica_id: CLINICA, status: 'ativa', plano_id: 'pl-0', ciclo: 'mensal', forma_pagamento: null, proximo_vencimento: '2026-12-20', trial_ate: null, gateway_subscription_id: null, gateway_customer_id: null, ...c.assinatura },
      ],
      assinaturas_faturas: c.pendente ? [{ id: 'f-0', gateway_payment_id: 'pay_0', clinica_id: CLINICA, status: 'pendente' }] : [],
      assinaturas_trocas: c.pendente
        ? [{ id: 'tr-0', clinica_id: CLINICA, status: 'aguardando', tipo: 'contratacao', gateway_payment_id: 'pay_0', gateway_subscription_id: 'sub_0', cupom: null, ...c.pendente }]
        : [],
      cupons_aplicacoes: [],
      profissional_clinicas: [{ id: 'pc-1', profissional_id: 'u-1', clinica_id: CLINICA, papel: 'admin', ativo: true }],
      notificacoes: [],
    },
    {
      erroInsert: (tabela) => (tabela === 'assinaturas_trocas' ? (c.erroInsertTroca ?? null) : null),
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

  it('plano fora de venda: price_not_found mesmo com preço de ciclo ativo', async () => {
    const { corpo, banco } = await criar(PEDIDO, { planoAtivo: false });
    expect(corpo).toMatchObject({ ok: false, code: 'price_not_found' });
    expect(chamouAsaas()).toBe(false);
    expect(banco.escritas).toEqual([]);
  });

  it('sem CPF/CNPJ na clínica nem no pedido: cpf_required', async () => {
    const { corpo } = await criar(PEDIDO, { clinica: { cpf_cnpj: null } });
    expect(corpo).toMatchObject({ ok: false, code: 'cpf_required' });
    expect(chamouAsaas()).toBe(false);
  });
});

const TESTE = { status: 'trial', trial_ate: '2027-01-05T00:00:00Z' };
/** A assinatura de antes: não pode mudar sem pagamento (P-03). */
const ANTES = { plano_id: 'pl-0', ciclo: 'mensal', status: 'ativa', proximo_vencimento: '2026-12-20', forma_pagamento: null };
const contratacao = (banco: ReturnType<typeof supabaseFalso>) =>
  banco.tabelas.assinaturas_trocas.find((t) => t.status === 'aguardando');

describe('subscription-create: nada muda antes do pagamento (P-03)', () => {
  it('clínica ativa, atrasada, cancelada ou expirada: a assinatura fica como está e nada é encerrado', async () => {
    for (const status of ['ativa', 'inadimplente', 'cancelada', 'expirada']) {
      const { corpo, banco } = await criar(PEDIDO, { assinatura: { status, gateway_subscription_id: 'sub_velha', gateway_customer_id: 'cus_1' } });
      expect(corpo).toMatchObject({ ok: true, subscriptionId: 'sub_novo' });
      expect(banco.tabelas.assinaturas_clinicas[0]).toMatchObject({ ...ANTES, status, gateway_subscription_id: 'sub_velha' });
      expect(banco.escritas.some((e) => e.op === 'update' && e.tabela === 'assinaturas_clinicas')).toBe(false);
      expect(asaas.cancelSubscription).not.toHaveBeenCalled();
      expect(contratacao(banco)).toMatchObject({ plano_id: 'pl-1' });
    }
  });

  it('teste grátis já vencido também espera o pagamento', async () => {
    const { banco } = await criar(PEDIDO, { assinatura: { status: 'trial', trial_ate: '2026-12-01T00:00:00Z' } });
    expect(banco.tabelas.assinaturas_clinicas[0].plano_id).toBe('pl-0');
    expect(contratacao(banco)).toBeDefined();
  });

  it('contratação anterior não paga: a nova entra no lugar e a antiga é encerrada', async () => {
    const { banco } = await criar({ ...PEDIDO, cupom: 'bemvinda' }, { cupom: {}, pendente: { cupom: { id: 'cup-1', codigo: 'BEMVINDA' } } });
    expect(banco.tabelas.assinaturas_trocas.map((t) => t.status)).toEqual(['cancelada', 'aguardando']);
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_0');
    expect(banco.tabelas.assinaturas_faturas[0].status).toBe('cancelado');
    // O mesmo cupom é liberado antes de ser resgatado de novo.
    expect(banco.rpcs.map((r) => r.nome)).toEqual(['fn_cupom_plataforma_devolver', 'fn_cupom_plataforma_resgatar']);
  });

  it('contratação parcelada anterior: remove a cobrança, não uma assinatura', async () => {
    await criar(PEDIDO, { pendente: { gateway_subscription_id: 'pay_0' } });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', CHAVE, 'pay_0');
    expect(asaas.cancelSubscription).not.toHaveBeenCalled();
  });

  it('contratação anterior já paga ou troca em andamento: não cria outra', async () => {
    const paga = await criar(PEDIDO, { pendente: {}, cobranca: 'RECEIVED' });
    expect(paga.corpo).toMatchObject({ ok: false, code: 'change_already_paid' });
    const troca = await criar(PEDIDO, { pendente: { tipo: 'agendada', gateway_payment_id: null } });
    expect(troca.corpo).toMatchObject({ ok: false, code: 'change_pending' });
    expect(asaas.createSubscription).not.toHaveBeenCalled();
  });

  it('falha depois de criar no Asaas: a cobrança nova é encerrada e a contratação anterior volta', async () => {
    const lista = await criar(PEDIDO, { falhaListar: true });
    expect(lista.corpo).toMatchObject({ ok: false, code: 'gateway_error' });
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_novo');
    expect(contratacao(lista.banco)).toBeUndefined();
    const banco = (await criar(PEDIDO, { pendente: {}, erroInsertTroca: { code: '23505', message: 'duplicate key' } })).banco;
    expect(asaas.cancelSubscription.mock.calls.map((c) => c[2])).toEqual(['sub_novo']);
    expect(contratacao(banco)?.id).toBe('tr-0');
  });

  it('o Asaas não confirma o encerramento da cobrança antiga: a clínica é avisada', async () => {
    const m = montar({ assinatura: { ...TESTE, gateway_subscription_id: 'sub_velha' } });
    asaas.cancelSubscription.mockRejectedValue(new Error('Asaas HTTP 500 [DELETE /subscriptions/:id → 500]'));
    await criarAssinatura(PEDIDO, m.deps);
    expect(m.banco.tabelas.notificacoes.map((n) => n.titulo)).toContain('Confira a cobrança anterior');
  });
});

describe('subscription-create: assinatura', () => {
  it('PIX: o valor vem do banco, o cliente é da própria clínica e a 1ª fatura volta com o QR', async () => {
    const { corpo, banco } = await criar({ ...PEDIDO, valor: 1 });
    expect(asaas.findOrCreateCustomer).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ externalReference: CLINICA, cpfCnpj: '12345678000190' }));
    expect(asaas.createSubscription).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ valor: 100, nextDueDate: HOJE, externalReference: CLINICA }));
    expect(corpo).toMatchObject({ ok: true, subscriptionId: 'sub_novo', valor: 100, fatura: { pixPayload: 'pix-copia-e-cola', qrBase64: 'qr-base64' } });
expect(contratacao(banco)).toMatchObject({
      tipo: 'contratacao', plano_id: 'pl-1', plano_id_de: 'pl-0', ciclo: 'mensal', valor_ciclo: 100, forma_pagamento: 'pix',
      gateway_subscription_id: 'sub_novo', gateway_payment_id: 'pay_1', gateway_customer_id: 'cus_1',
    });
    expect(banco.tabelas.assinaturas_faturas[0]).toMatchObject({ gateway_payment_id: 'pay_1', status: 'pendente', pix_payload: 'pix-copia-e-cola' });
  });

  it('em teste grátis, a 1ª cobrança vence no fim do teste', async () => {
    await criar(PEDIDO, { assinatura: TESTE });
    expect(asaas.createSubscription).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ nextDueDate: '2027-01-05' }));
  });

  it('em teste grátis o plano vale já; a recorrência anterior só é encerrada depois de a nova existir', async () => {
    const { banco } = await criar(PEDIDO, { assinatura: { ...TESTE, gateway_subscription_id: 'sub_velha', gateway_customer_id: 'cus_salvo' } });
    expect(asaas.findOrCreateCustomer).not.toHaveBeenCalled();
    expect(asaas.createSubscription).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ customerId: 'cus_salvo' }));
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_velha');
    expect(asaas.cancelSubscription.mock.invocationCallOrder[0]).toBeGreaterThan(asaas.createSubscription.mock.invocationCallOrder[0]);
    expect(banco.tabelas.assinaturas_clinicas[0]).toMatchObject({ plano_id: 'pl-1', gateway_subscription_id: 'sub_novo', forma_pagamento: 'pix' });
    expect(contratacao(banco)).toBeUndefined();
  });

  it('cartão anual em 12x: cobrança avulsa parcelada, sem recorrência', async () => {
    const { corpo, banco } = await criar({ ...PEDIDO, ciclo: 'anual', forma: 'cartao', parcelas: 99 });
    expect(asaas.createSubscription).not.toHaveBeenCalled();
    expect(asaas.createPayment).toHaveBeenCalledWith('sandbox', CHAVE, expect.objectContaining({ valor: 960, parcelas: 12, externalReference: CLINICA }));
    expect(corpo).toMatchObject({ ok: true, subscriptionId: 'pay_parcelado', parcelas: 12 });
    expect(contratacao(banco)).toMatchObject({ gateway_subscription_id: 'pay_parcelado', gateway_payment_id: 'pay_parcelado', ciclo: 'anual' });
    expect(banco.tabelas.assinaturas_clinicas[0]).toMatchObject(ANTES);
  });

  it('cupom: resgatado pela RPC e aplicado na 1ª fatura', async () => {
    const { corpo, banco } = await criar({ ...PEDIDO, cupom: ' BEMVINDA ' }, { cupom: {} });
    expect(banco.rpcs[0]).toEqual({
      nome: 'fn_cupom_plataforma_resgatar',
      args: { p_clinica_id: CLINICA, p_codigo: 'BEMVINDA', p_plano_id: 'pl-1', p_ciclo: 'mensal' },
    });
    expect(cupom.aplicarCupomNaCobranca).toHaveBeenCalledWith(expect.anything(), 'sandbox', CHAVE, { clinicaId: CLINICA, paymentId: 'pay_1', valorAtual: 100, cupom: { id: 'cup-1', codigo: 'BEMVINDA', tipo: 'percentual', valor: 10, restantes: 3 } });
    expect(corpo.fatura.valor).toBe(90);
    expect(contratacao(banco)?.cupom).toEqual({ id: 'cup-1', codigo: 'BEMVINDA', tipo: 'percentual', valor: 10, restantes: 2 });
  });

  it('o Asaas falha: o cupom resgatado volta e o texto do Asaas não vai para o navegador', async () => {
    const { corpo, banco } = await criar({ ...PEDIDO, cupom: 'BEMVINDA' }, { cupom: {}, falhaAsaas: 'invalid_customer: CPF 123 inválido' });
    expect(corpo).toEqual({ ok: false, code: 'gateway_error', message: MENSAGEM_ERRO_GATEWAY });
    expect(banco.rpcs.map((r) => r.nome)).toEqual(['fn_cupom_plataforma_resgatar', 'fn_cupom_plataforma_devolver']);
    expect(banco.tabelas.assinaturas_clinicas[0].gateway_subscription_id).toBeNull();
  });
});
