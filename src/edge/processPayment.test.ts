// Fase 3, item 3.3: Edge Function process-payment (cobrança do cliente).
// Roda o handler com Supabase e Asaas falsos: o valor vem do banco, o Pix e o
// cartão pendentes são reaproveitados, o pedido de outra pessoa é recusado e
// o erro do Asaas não vaza para o navegador.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { processarPagamento, type DepsPagamento } from '../../supabase/functions/process-payment/handler.ts';
import { MENSAGEM_ERRO_GATEWAY } from '../../supabase/functions/_shared/seguranca.ts';
import { isPaidStatus } from '../../supabase/functions/_shared/asaas.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const AGORA = new Date('2026-12-04T15:00:00Z');
const HOJE = '2026-12-04T13:00:00Z';
const ONTEM = '2026-12-03T13:00:00Z';
const CLIENTE = { id: 'cli-1', email: 'cli@teste.dev' };
const AG = 'ag-1';

function agendamento(extra: Record<string, unknown> = {}) {
  return {
    id: AG,
    clinica_id: 'cl-1',
    cliente_id: CLIENTE.id,
    valor_total: 200,
    valor_original: 200,
    pago: false,
    status: 'confirmado',
    data_hora: '2026-12-10T12:00:00Z',
    ...extra,
  };
}

const PC = 'pc-1';
function contrato(extra: Record<string, unknown> = {}) {
  return { id: PC, clinica_id: 'cl-1', cliente_id: CLIENTE.id, valor_pago: 600, pago: false, status: 'ativo', ...extra };
}

const ORC = 'orc-1';
function orcamento(extra: Record<string, unknown> = {}) {
  return {
    id: ORC,
    clinica_id: 'cl-1',
    cliente_id: CLIENTE.id,
    status: 'aguardando_pagamento',
    total: 500,
    sinal_percentual: 30,
    validade: '2026-12-04',
    ...extra,
  };
}

const CONFIG = { clinica_id: 'cl-1', aceita_pix: true, aceita_cartao: true, permite_sinal: true, percentual_sinal: 30 };
const SEGREDOS = { ativo: true, provedor: 'asaas', chave_api: 'chave-secreta', ambiente: 'sandbox' };

type Cenario = {
  ag?: Record<string, unknown> | null;
  pacote?: Record<string, unknown> | null;
  orc?: Record<string, unknown> | null;
  config?: Record<string, unknown> | null;
  segredos?: Record<string, unknown> | null;
  pendentes?: Record<string, unknown>[];
  perfil?: Record<string, unknown>;
  usuario?: typeof CLIENTE | null;
  erroInsert?: NonNullable<Parameters<typeof supabaseFalso>[1]>['erroInsert'];
  /** Outro pedido grava esta cobrança primeiro: o insert desta dá 23505. */
  vencedor?: Record<string, unknown>;
};

let asaas: {
  getPayment: ReturnType<typeof vi.fn>;
  cancelPayment: ReturnType<typeof vi.fn>;
  findOrCreateCustomer: ReturnType<typeof vi.fn>;
  createPayment: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  asaas = {
    getPayment: vi.fn(async () => ({ id: 'pay-x', status: 'PENDING', value: 0 })),
    cancelPayment: vi.fn(async () => undefined),
    findOrCreateCustomer: vi.fn(async () => 'cus-1'),
    createPayment: vi.fn(async (_a, _k, p: { metodo: string }) =>
      p.metodo === 'pix'
        ? { id: 'pay-novo', status: 'PENDING', pixPayload: 'pix-novo', pixQrBase64: 'qr-novo' }
        : { id: 'pay-novo', status: 'PENDING', invoiceUrl: 'https://sandbox.asaas.com/i/novo' },
    ),
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

function montar(c: Cenario = {}) {
  const tabelas: Record<string, Record<string, unknown>[]> = {
    agendamentos: c.ag === null ? [] : [agendamento(c.ag ?? {})],
    pacotes_contratados: c.pacote === null ? [] : [contrato(c.pacote ?? {})],
    orcamentos: c.orc === null ? [] : [orcamento(c.orc ?? {})],
    pagamentos_config: c.config === null ? [] : [{ ...CONFIG, ...(c.config ?? {}) }],
    pagamentos_transacoes: (c.pendentes ?? []).map((p) => ({ agendamento_id: AG, status: 'pendente', ...p })),
    perfis: [
      { id: CLIENTE.id, nome_completo: 'Cliente', email: CLIENTE.email, telefone: null, cpf: '123.456.789-09', ...(c.perfil ?? {}) },
    ],
  };
  const vencedor = c.vencedor;
  const erroInsert = vencedor
    ? (tabela: string) => {
        if (tabela !== 'pagamentos_transacoes') return null;
        tabelas.pagamentos_transacoes.push({ agendamento_id: AG, status: 'pendente', ...vencedor });
        return { code: '23505', message: 'duplicate key value violates unique constraint' };
      }
    : c.erroInsert;
  const banco = supabaseFalso(
    tabelas,
    {
      rpc: {
        pagamento_segredos: () => ({ data: c.segredos === null ? null : { ...SEGREDOS, ...(c.segredos ?? {}) }, error: null }),
        fn_pagamento_confirmar: () => ({ data: true, error: null }),
      },
      erroInsert,
    },
  );
  const deps: DepsPagamento = {
    usuario: async () => (c.usuario === undefined ? CLIENTE : c.usuario),
    svc: banco.svc as unknown as DepsPagamento['svc'],
    asaas: { ...asaas, isPaidStatus } as unknown as DepsPagamento['asaas'],
    agora: () => AGORA,
  };
  return { banco, deps };
}

function pedido(body: unknown, metodo = 'POST'): Request {
  return new Request('https://fn.local/process-payment', {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: metodo === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

async function chamar(body: unknown, c: Cenario = {}) {
  const { banco, deps } = montar(c);
  const res = await processarPagamento(pedido(body), deps);
  return { res, corpo: await res.json(), banco };
}

describe('process-payment: quem pode pagar', () => {
  it('OPTIONS responde ao preflight e GET é recusado', async () => {
    const { deps } = montar();
    expect((await processarPagamento(new Request('https://fn.local', { method: 'OPTIONS' }), deps)).status).toBe(200);
    expect((await processarPagamento(new Request('https://fn.local', { method: 'GET' }), deps)).status).toBe(405);
  });

  it('sem login (token inválido): unauthorized, sem tocar no Asaas', async () => {
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { usuario: null });
    expect(corpo).toEqual({ ok: false, code: 'unauthorized' });
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('corpo que não é JSON e pedido incompleto são recusados', async () => {
    expect((await chamar('{quebrado')).corpo.code).toBe('invalid_json');
    expect((await chamar({ appointmentId: AG, metodo: 'boleto' })).corpo.code).toBe('invalid_input');
    expect((await chamar({ appointmentId: AG, metodo: 'pix', tipo: 'metade' })).corpo.code).toBe('invalid_input');
    expect((await chamar({ metodo: 'pix' })).corpo.code).toBe('invalid_input');
  });

  it('agendamento de outra pessoa: forbidden', async () => {
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { ag: { cliente_id: 'outra' } });
    expect(corpo.code).toBe('forbidden');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('agendamento inexistente, já pago, cancelado ou passado não é cobrado', async () => {
    expect((await chamar({ appointmentId: AG, metodo: 'pix' }, { ag: null })).corpo.code).toBe('appointment_not_found');
    expect((await chamar({ appointmentId: AG, metodo: 'pix' }, { ag: { pago: true } })).corpo.code).toBe('already_paid');
    expect((await chamar({ appointmentId: AG, metodo: 'pix' }, { ag: { status: 'cancelado' } })).corpo.code).toBe(
      'appointment_not_payable',
    );
    expect(
      (await chamar({ appointmentId: AG, metodo: 'pix' }, { ag: { data_hora: '2026-12-04T14:00:00Z' } })).corpo.code,
    ).toBe('appointment_not_payable');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('clínica sem Asaas configurado ou que desligou o método', async () => {
    expect((await chamar({ appointmentId: AG, metodo: 'pix' }, { segredos: null })).corpo.code).toBe(
      'gateway_not_configured',
    );
    expect((await chamar({ appointmentId: AG, metodo: 'pix' }, { segredos: { ativo: false } })).corpo.code).toBe(
      'gateway_not_configured',
    );
    expect((await chamar({ appointmentId: AG, metodo: 'pix' }, { config: { aceita_pix: false } })).corpo.code).toBe(
      'method_not_accepted',
    );
  });

  it('sem CPF no perfil nem no pedido: cpf_required', async () => {
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { perfil: { cpf: null } });
    expect(corpo.code).toBe('cpf_required');
  });
});

describe('process-payment: valor recalculado no servidor', () => {
  it('ignora o valor mandado pelo app e cobra o valor_total do agendamento', async () => {
    const { corpo, banco } = await chamar({ appointmentId: AG, metodo: 'pix', valor: 1, amount: 1 });
    expect(corpo).toMatchObject({ ok: true, status: 'pendente', pix: { payload: 'pix-novo' } });
    expect(asaas.createPayment.mock.calls[0][2]).toMatchObject({ valor: 200, parcelas: 1, dueDate: '2026-12-04' });
    expect(banco.escritas.find((e) => e.op === 'insert')).toMatchObject({
      tabela: 'pagamentos_transacoes',
      linha: { valor: 200, tipo: 'total', metodo: 'pix', status: 'pendente', cliente_id: CLIENTE.id },
    });
  });

  it('sinal usa o % da clínica (30% de 200 = 60)', async () => {
    await chamar({ appointmentId: AG, metodo: 'pix', tipo: 'sinal' });
    expect(asaas.createPayment.mock.calls[0][2].valor).toBe(60);
  });

  it('% de sinal fora de 1 a 100 é limitado', async () => {
    await chamar({ appointmentId: AG, metodo: 'pix', tipo: 'sinal' }, { config: { percentual_sinal: 500 } });
    expect(asaas.createPayment.mock.calls[0][2].valor).toBe(200);
  });

  it('clínica sem sinal: "sinal" cobra o total', async () => {
    await chamar({ appointmentId: AG, metodo: 'pix', tipo: 'sinal' }, { config: { permite_sinal: false } });
    expect(asaas.createPayment.mock.calls[0][2].valor).toBe(200);
  });

  it('política de faltas: com sinal exigido, cobra o % da clínica mesmo sem ela oferecer sinal', async () => {
    await chamar(
      { appointmentId: AG, metodo: 'pix', tipo: 'sinal' },
      { config: { permite_sinal: false }, ag: { sinal_exigido_ate: '2026-12-03T12:30:00Z' } },
    );
    expect(asaas.createPayment.mock.calls[0][2].valor).toBe(60);
  });

  it('política de faltas: sinal exigido sem % gravado usa 50%', async () => {
    await chamar(
      { appointmentId: AG, metodo: 'pix', tipo: 'sinal' },
      { config: { permite_sinal: false, percentual_sinal: null }, ag: { sinal_exigido_ate: '2026-12-03T12:30:00Z' } },
    );
    expect(asaas.createPayment.mock.calls[0][2].valor).toBe(100);
  });

  it('valor zero não vira cobrança', async () => {
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { ag: { valor_total: 0 } });
    expect(corpo.code).toBe('invalid_amount');
  });

  it('Pix é sempre à vista; cartão fica entre 1 e 12 parcelas', async () => {
    await chamar({ appointmentId: AG, metodo: 'pix', parcelas: 6 });
    expect(asaas.createPayment.mock.calls[0][2].parcelas).toBe(1);
    await chamar({ appointmentId: AG, metodo: 'cartao_credito', parcelas: 99 });
    expect(asaas.createPayment.mock.calls[1][2].parcelas).toBe(12);
  });

  it('o cliente do Asaas fica preso ao usuário, não ao CPF', async () => {
    await chamar({ appointmentId: AG, metodo: 'pix' });
    expect(asaas.findOrCreateCustomer.mock.calls[0][2]).toMatchObject({
      externalReference: CLIENTE.id,
      cpfCnpj: '12345678909',
    });
  });
});

describe('process-payment: Pix pendente', () => {
  const pixHoje = {
    id: 'tx-pix',
    metodo: 'pix',
    tipo: 'total',
    valor: 200,
    criado_em: HOJE,
    pix_payload: 'pix-antigo',
    pix_qr_base64: 'qr-antigo',
    gateway_payment_id: 'pay-antigo',
  };

  it('mesmo Pix de hoje ainda valendo: devolve o mesmo QR, sem nova cobrança', async () => {
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { pendentes: [pixHoje] });
    expect(corpo).toEqual({
      ok: true,
      status: 'pendente',
      transacaoId: 'tx-pix',
      reaproveitado: true,
      pix: { payload: 'pix-antigo', qrBase64: 'qr-antigo' },
    });
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(asaas.cancelPayment).not.toHaveBeenCalled();
  });

  it('Asaas fora do ar: o Pix de hoje ainda é devolvido', async () => {
    asaas.getPayment.mockRejectedValueOnce(new Error('timeout'));
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { pendentes: [pixHoje] });
    expect(corpo.reaproveitado).toBe(true);
  });

  it('Pix de ontem: cancela no Asaas, marca falhou e cria outro', async () => {
    const { corpo, banco } = await chamar(
      { appointmentId: AG, metodo: 'pix' },
      { pendentes: [{ ...pixHoje, criado_em: ONTEM }] },
    );
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-antigo');
    expect(banco.tabelas.pagamentos_transacoes.find((t) => t.id === 'tx-pix')?.status).toBe('falhou');
    expect(corpo).toMatchObject({ ok: true, pix: { payload: 'pix-novo' } });
  });

  it('não deu para cancelar a anterior: não cria outra (evita pagamento em dobro)', async () => {
    asaas.cancelPayment.mockRejectedValueOnce(new Error('Asaas HTTP 400 [DELETE /payments/:id → 400]'));
    const { corpo, banco } = await chamar({ appointmentId: AG, metodo: 'pix' }, { pendentes: [{ ...pixHoje, criado_em: ONTEM }] });
    expect(corpo).toMatchObject({ ok: false, code: 'previous_charge_active' });
    expect(asaas.createPayment).not.toHaveBeenCalled();
    expect(banco.tabelas.pagamentos_transacoes.find((t) => t.id === 'tx-pix')?.status).toBe('pendente');
  });

  it('a anterior já não existe no Asaas (404): segue e cria a nova', async () => {
    asaas.cancelPayment.mockRejectedValueOnce(new Error('Asaas HTTP 404 [DELETE /payments/:id → 404]'));
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { pendentes: [{ ...pixHoje, criado_em: ONTEM }] });
    expect(corpo).toMatchObject({ ok: true, pix: { payload: 'pix-novo' } });
  });

  it('valor mudou (desconto aplicado depois): Pix antigo não serve', async () => {
    const { corpo } = await chamar(
      { appointmentId: AG, metodo: 'pix' },
      { pendentes: [pixHoje], ag: { valor_total: 150 } },
    );
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-antigo');
    expect(asaas.createPayment.mock.calls[0][2].valor).toBe(150);
    expect(corpo.reaproveitado).toBeUndefined();
  });

  it('Pix vencido no Asaas não é devolvido', async () => {
    asaas.getPayment.mockResolvedValueOnce({ id: 'pay-antigo', status: 'OVERDUE', value: 200 });
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' }, { pendentes: [pixHoje] });
    expect(corpo.pix.payload).toBe('pix-novo');
  });

  it('já pago no Asaas e o aviso não chegou: não cobra de novo', async () => {
    asaas.getPayment.mockResolvedValueOnce({ id: 'pay-antigo', status: 'RECEIVED', value: 200 });
    const { corpo } = await chamar(
      { appointmentId: AG, metodo: 'pix', tipo: 'sinal' },
      { pendentes: [pixHoje] },
    );
    expect(corpo.code).toBe('payment_in_progress');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('dois pedidos ao mesmo tempo (23505): cancela a cobrança nova e devolve o Pix que ficou', async () => {
    const { corpo } = await chamar(
      { appointmentId: AG, metodo: 'pix' },
      { vencedor: { id: 'tx-vencedor', metodo: 'pix', pix_payload: 'pix-vencedor', pix_qr_base64: 'qr-vencedor' } },
    );
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-novo');
    expect(corpo).toEqual({
      ok: true,
      status: 'pendente',
      transacaoId: 'tx-vencedor',
      reaproveitado: true,
      pix: { payload: 'pix-vencedor', qrBase64: 'qr-vencedor' },
    });
  });
});

describe('process-payment: cartão pela página do Asaas', () => {
  it('cria a cobrança sem dados de cartão e devolve o link do Asaas', async () => {
    const { corpo } = await chamar({
      appointmentId: AG,
      metodo: 'cartao_credito',
      parcelas: 3,
      cartao: { numero: '4111111111111111', cvv: '123' },
    });
    expect(corpo).toMatchObject({ ok: true, status: 'pendente', linkPagamento: 'https://sandbox.asaas.com/i/novo' });
    const enviado = asaas.createPayment.mock.calls[0][2];
    expect(enviado).toMatchObject({ metodo: 'cartao_credito', parcelas: 3, valor: 200 });
    expect(JSON.stringify(enviado)).not.toContain('4111');
  });

  it('link fora do asaas.com: cancela a cobrança e devolve erro genérico', async () => {
    asaas.createPayment.mockResolvedValueOnce({ id: 'pay-novo', status: 'PENDING', invoiceUrl: 'https://golpe.dev/pagar' });
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'cartao_credito' });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-novo');
    expect(corpo).toEqual({ ok: false, code: 'gateway_error', message: MENSAGEM_ERRO_GATEWAY });
  });

  it('cartão pendente de hoje com as mesmas parcelas: devolve o mesmo link', async () => {
    const { corpo } = await chamar(
      { appointmentId: AG, metodo: 'cartao_credito', parcelas: 2 },
      {
        pendentes: [
          {
            id: 'tx-cartao',
            metodo: 'cartao_credito',
            tipo: 'total',
            valor: 200,
            parcelas: 2,
            criado_em: HOJE,
            link_pagamento: 'https://sandbox.asaas.com/i/antigo',
            gateway_payment_id: 'pay-cartao',
          },
        ],
      },
    );
    expect(corpo).toMatchObject({ reaproveitado: true, linkPagamento: 'https://sandbox.asaas.com/i/antigo' });
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('dois pedidos de cartão ao mesmo tempo: devolve o link que ficou', async () => {
    const { corpo } = await chamar(
      { appointmentId: AG, metodo: 'cartao_credito' },
      {
        vencedor: {
          id: 'tx-vencedor',
          metodo: 'cartao_credito',
          link_pagamento: 'https://sandbox.asaas.com/i/vencedor',
        },
      },
    );
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-novo');
    expect(corpo).toMatchObject({
      transacaoId: 'tx-vencedor',
      reaproveitado: true,
      linkPagamento: 'https://sandbox.asaas.com/i/vencedor',
    });
  });

  it('trocar de Pix para cartão cancela o Pix pendente', async () => {
    await chamar(
      { appointmentId: AG, metodo: 'cartao_credito' },
      {
        pendentes: [
          { id: 'tx-pix', metodo: 'pix', tipo: 'total', valor: 200, criado_em: HOJE, pix_payload: 'p', gateway_payment_id: 'pay-pix' },
        ],
      },
    );
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-pix');
  });

  it('cobrança já confirmada na criação marca o agendamento pago', async () => {
    asaas.createPayment.mockResolvedValueOnce({
      id: 'pay-novo',
      status: 'CONFIRMED',
      invoiceUrl: 'https://sandbox.asaas.com/i/novo',
    });
    const { corpo, banco } = await chamar({ appointmentId: AG, metodo: 'cartao_credito' });
    expect(corpo.status).toBe('confirmado');
    expect(banco.rpcs.map((r) => r.nome)).toContain('fn_pagamento_confirmar');
  });
});

describe('process-payment: erro genérico', () => {
  it('erro do Asaas não vaza: mensagem pública e o detalhe só no log', async () => {
    asaas.createPayment.mockRejectedValueOnce(new Error('Asaas 400: invalid_customer cpfCnpj 12345678909'));
    const { corpo } = await chamar({ appointmentId: AG, metodo: 'pix' });
    expect(corpo).toEqual({ ok: false, code: 'gateway_error', message: MENSAGEM_ERRO_GATEWAY });
    expect(JSON.stringify(corpo)).not.toContain('12345678909');
    expect(console.error).toHaveBeenCalled();
  });

  it('erro do banco ao gravar a transação também vira mensagem genérica', async () => {
    const { corpo } = await chamar(
      { appointmentId: AG, metodo: 'pix' },
      { erroInsert: () => ({ code: '42501', message: 'permission denied for table pagamentos_transacoes' }) },
    );
    expect(corpo).toEqual({ ok: false, code: 'gateway_error', message: MENSAGEM_ERRO_GATEWAY });
  });
});

describe('process-payment: pacote', () => {
  it('cobra o valor do contrato, não o do app, e grava a transação no pacote', async () => {
    const { corpo, banco } = await chamar({ contratoId: PC, metodo: 'pix', valor: 1 });
    expect(corpo).toMatchObject({ ok: true, status: 'pendente', pix: { payload: 'pix-novo' } });
    expect(asaas.createPayment.mock.calls[0][2]).toMatchObject({ valor: 600, externalReference: PC, description: `Pacote ${PC}` });
    const insert = banco.escritas.find((e) => e.op === 'insert');
    expect(insert).toMatchObject({
      tabela: 'pagamentos_transacoes',
      linha: { pacote_contratado_id: PC, valor: 600, tipo: 'total', metodo: 'pix', status: 'pendente' },
    });
    expect((insert as { linha: Record<string, unknown> }).linha).not.toHaveProperty('agendamento_id');
  });

  it('pacote é pago inteiro: sinal, ou agendamento e pacote juntos, são recusados', async () => {
    expect((await chamar({ contratoId: PC, metodo: 'pix', tipo: 'sinal' })).corpo.code).toBe('invalid_input');
    expect((await chamar({ contratoId: PC, appointmentId: AG, metodo: 'pix' })).corpo.code).toBe('invalid_input');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('pacote de outra pessoa, inexistente, já pago ou cancelado não é cobrado', async () => {
    expect((await chamar({ contratoId: PC, metodo: 'pix' }, { pacote: { cliente_id: 'outra' } })).corpo.code).toBe('forbidden');
    expect((await chamar({ contratoId: PC, metodo: 'pix' }, { pacote: null })).corpo.code).toBe('package_not_found');
    expect((await chamar({ contratoId: PC, metodo: 'pix' }, { pacote: { pago: true } })).corpo.code).toBe('already_paid');
    expect((await chamar({ contratoId: PC, metodo: 'pix' }, { pacote: { status: 'cancelado' } })).corpo.code).toBe(
      'package_not_payable',
    );
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('Pix pendente do mesmo pacote é reaproveitado, sem nova cobrança', async () => {
    const { corpo } = await chamar(
      { contratoId: PC, metodo: 'pix' },
      {
        pendentes: [
          {
            id: 'tx-pc',
            agendamento_id: null,
            pacote_contratado_id: PC,
            metodo: 'pix',
            tipo: 'total',
            valor: 600,
            parcelas: 1,
            criado_em: HOJE,
            pix_payload: 'pix-velho',
            pix_qr_base64: 'qr-velho',
            gateway_payment_id: 'pay-velho',
          },
        ],
      },
    );
    expect(corpo).toMatchObject({ ok: true, reaproveitado: true, transacaoId: 'tx-pc', pix: { payload: 'pix-velho' } });
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('Pix pendente de um agendamento não serve para o pacote', async () => {
    await chamar(
      { contratoId: PC, metodo: 'pix' },
      {
        pendentes: [
          { id: 'tx-ag', metodo: 'pix', tipo: 'total', valor: 600, parcelas: 1, criado_em: HOJE, pix_payload: 'pix-ag' },
        ],
      },
    );
    expect(asaas.createPayment).toHaveBeenCalledTimes(1);
  });

  it('cartão confirmado na criação, mas o pacote mudou: avisa que a clínica devolve', async () => {
    asaas.createPayment.mockResolvedValueOnce({ id: 'pay-novo', status: 'CONFIRMED', invoiceUrl: 'https://sandbox.asaas.com/i/novo' });
    const { banco, deps } = montar();
    banco.rpcs.length = 0;
    const svc = deps.svc as unknown as { rpc: (n: string, a: unknown) => unknown };
    const rpcOriginal = svc.rpc.bind(svc);
    svc.rpc = (nome: string, args: unknown) =>
      nome === 'fn_pagamento_confirmar' ? Promise.resolve({ data: false, error: null }) : rpcOriginal(nome, args);
    const res = await processarPagamento(pedido({ contratoId: PC, metodo: 'cartao_credito' }), deps);
    expect(await res.json()).toMatchObject({ ok: false, code: 'package_not_payable' });
  });
});

describe('process-payment: orçamento', () => {
  it('total: cobra o total do orçamento, não o do app, e grava a transação no orçamento', async () => {
    const { corpo, banco } = await chamar({ orcamentoId: ORC, metodo: 'pix', valor: 1 });
    expect(corpo).toMatchObject({ ok: true, status: 'pendente', pix: { payload: 'pix-novo' } });
    expect(asaas.createPayment.mock.calls[0][2]).toMatchObject({ valor: 500, externalReference: ORC, description: `Orçamento ${ORC}` });
    const insert = banco.escritas.find((e) => e.op === 'insert');
    expect(insert).toMatchObject({
      tabela: 'pagamentos_transacoes',
      linha: { orcamento_id: ORC, valor: 500, tipo: 'total', metodo: 'pix', status: 'pendente' },
    });
    const linha = (insert as { linha: Record<string, unknown> }).linha;
    expect(linha).not.toHaveProperty('agendamento_id');
    expect(linha).not.toHaveProperty('pacote_contratado_id');
  });

  it('sinal: usa o % do orçamento (30% de 500 = 150), não o da clínica', async () => {
    await chamar({ orcamentoId: ORC, metodo: 'pix', tipo: 'sinal' }, { config: { permite_sinal: false } });
    expect(asaas.createPayment.mock.calls[0][2]).toMatchObject({ valor: 150 });
  });

  it('sem sinal no orçamento, pedir "sinal" é recusado', async () => {
    const { corpo } = await chamar({ orcamentoId: ORC, metodo: 'pix', tipo: 'sinal' }, { orc: { sinal_percentual: null } });
    expect(corpo.code).toBe('invalid_input');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('orçamento e pacote juntos são recusados', async () => {
    expect((await chamar({ orcamentoId: ORC, contratoId: PC, metodo: 'pix' })).corpo.code).toBe('invalid_input');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('orçamento de outra pessoa, inexistente, já aprovado, fora de "aguardando" ou vencido não é cobrado', async () => {
    expect((await chamar({ orcamentoId: ORC, metodo: 'pix' }, { orc: { cliente_id: 'outra' } })).corpo.code).toBe('forbidden');
    expect((await chamar({ orcamentoId: ORC, metodo: 'pix' }, { orc: null })).corpo.code).toBe('quote_not_found');
    expect((await chamar({ orcamentoId: ORC, metodo: 'pix' }, { orc: { status: 'aprovado' } })).corpo.code).toBe('already_paid');
    expect((await chamar({ orcamentoId: ORC, metodo: 'pix' }, { orc: { status: 'enviado' } })).corpo.code).toBe(
      'quote_not_payable',
    );
    expect((await chamar({ orcamentoId: ORC, metodo: 'pix' }, { orc: { status: 'cancelado' } })).corpo.code).toBe(
      'quote_not_payable',
    );
    expect((await chamar({ orcamentoId: ORC, metodo: 'pix' }, { orc: { validade: '2026-12-03' } })).corpo.code).toBe(
      'quote_not_payable',
    );
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('a validade conta no horário de Brasília (01:00 UTC ainda é o dia anterior)', async () => {
    const { deps } = montar({ orc: { validade: '2026-12-03' } });
    deps.agora = () => new Date('2026-12-04T01:00:00Z');
    const res = await processarPagamento(pedido({ orcamentoId: ORC, metodo: 'pix' }), deps);
    expect((await res.json()).ok).toBe(true);
  });

  it('Pix pendente do mesmo orçamento e valor é reaproveitado', async () => {
    const { corpo } = await chamar(
      { orcamentoId: ORC, metodo: 'pix', tipo: 'sinal' },
      {
        pendentes: [
          {
            id: 'tx-orc',
            agendamento_id: null,
            orcamento_id: ORC,
            metodo: 'pix',
            tipo: 'sinal',
            valor: 150,
            parcelas: 1,
            criado_em: HOJE,
            pix_payload: 'pix-velho',
            pix_qr_base64: 'qr-velho',
            gateway_payment_id: 'pay-velho',
          },
        ],
      },
    );
    expect(corpo).toMatchObject({ ok: true, reaproveitado: true, transacaoId: 'tx-orc' });
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('trocar do sinal para o total cancela o Pix do sinal e cria outro', async () => {
    await chamar(
      { orcamentoId: ORC, metodo: 'pix', tipo: 'total' },
      {
        pendentes: [
          {
            id: 'tx-orc',
            agendamento_id: null,
            orcamento_id: ORC,
            metodo: 'pix',
            tipo: 'sinal',
            valor: 150,
            parcelas: 1,
            criado_em: HOJE,
            pix_payload: 'pix-velho',
            gateway_payment_id: 'pay-velho',
          },
        ],
      },
    );
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-velho');
    expect(asaas.createPayment.mock.calls[0][2]).toMatchObject({ valor: 500 });
  });

  it('cartão confirmado na criação, mas o orçamento mudou: avisa que a clínica devolve', async () => {
    asaas.createPayment.mockResolvedValueOnce({ id: 'pay-novo', status: 'CONFIRMED', invoiceUrl: 'https://sandbox.asaas.com/i/novo' });
    const { deps } = montar();
    const svc = deps.svc as unknown as { rpc: (n: string, a: unknown) => unknown };
    const rpcOriginal = svc.rpc.bind(svc);
    svc.rpc = (nome: string, args: unknown) =>
      nome === 'fn_pagamento_confirmar' ? Promise.resolve({ data: false, error: null }) : rpcOriginal(nome, args);
    const res = await processarPagamento(pedido({ orcamentoId: ORC, metodo: 'cartao_credito' }), deps);
    expect(await res.json()).toMatchObject({ ok: false, code: 'quote_not_payable' });
  });
});

describe('process-payment: trocar a forma de pagamento', () => {
  const pix = {
    id: 'tx-pix',
    clinica_id: 'cl-1',
    cliente_id: CLIENTE.id,
    metodo: 'pix',
    tipo: 'total',
    valor: 200,
    criado_em: HOJE,
    pix_payload: 'pix-antigo',
    gateway_payment_id: 'pay-antigo',
  };

  it('cancela a cobrança no Asaas e marca a transação, para a cliente escolher outra forma', async () => {
    const { corpo, banco } = await chamar({ cancelarTransacaoId: 'tx-pix' }, { pendentes: [pix] });
    expect(corpo).toEqual({ ok: true, cancelada: true });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave-secreta', 'pay-antigo');
    const tx = banco.tabelas.pagamentos_transacoes.find((t) => t.id === 'tx-pix');
    expect(tx?.status).toBe('falhou');
    expect(tx?.mensagem).toBe('Cancelada pela cliente para trocar a forma de pagamento.');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('cobrança de outra pessoa: forbidden, sem tocar no Asaas', async () => {
    const { corpo } = await chamar({ cancelarTransacaoId: 'tx-pix' }, { pendentes: [{ ...pix, cliente_id: 'outra' }] });
    expect(corpo.code).toBe('forbidden');
    expect(asaas.cancelPayment).not.toHaveBeenCalled();
  });

  it('já paga no Asaas e o aviso não chegou: não cancela', async () => {
    asaas.getPayment.mockResolvedValueOnce({ id: 'pay-antigo', status: 'RECEIVED', value: 200 });
    const { corpo, banco } = await chamar({ cancelarTransacaoId: 'tx-pix' }, { pendentes: [pix] });
    expect(corpo.code).toBe('payment_in_progress');
    expect(asaas.cancelPayment).not.toHaveBeenCalled();
    expect(banco.tabelas.pagamentos_transacoes.find((t) => t.id === 'tx-pix')?.status).toBe('pendente');
  });

  it('já confirmada: already_paid; já cancelada: ok sem fazer nada', async () => {
    expect((await chamar({ cancelarTransacaoId: 'tx-pix' }, { pendentes: [{ ...pix, status: 'confirmado' }] })).corpo.code).toBe(
      'already_paid',
    );
    const { corpo } = await chamar({ cancelarTransacaoId: 'tx-pix' }, { pendentes: [{ ...pix, status: 'falhou' }] });
    expect(corpo).toEqual({ ok: true, cancelada: true });
    expect(asaas.cancelPayment).not.toHaveBeenCalled();
  });

  it('cobrança que não existe, pedido misturado com um pagamento novo ou sem login', async () => {
    expect((await chamar({ cancelarTransacaoId: 'tx-nada' })).corpo.code).toBe('payment_not_found');
    expect((await chamar({ cancelarTransacaoId: 'tx-pix', appointmentId: AG, metodo: 'pix' }, { pendentes: [pix] })).corpo.code).toBe(
      'invalid_input',
    );
    expect((await chamar({ cancelarTransacaoId: 'tx-pix' }, { pendentes: [pix], usuario: null })).corpo.code).toBe('unauthorized');
  });
});
