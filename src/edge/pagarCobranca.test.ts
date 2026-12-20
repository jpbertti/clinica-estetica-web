// Item 14.3, PR B: Edge Function pagar-cobranca (link de pagamento avulso).
// Roda o handler com Supabase e Asaas falsos: sem login, só com o token; o
// valor vem do link; o link pago, cancelado ou vencido não é cobrado; a forma
// precisa valer no link e na clínica; o Pix e o cartão pendentes são
// reaproveitados; o limite de tentativas e a limpeza do link cancelado.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pagarCobranca, type DepsCobranca } from '../../supabase/functions/pagar-cobranca/handler.ts';
import { MENSAGEM_ERRO_GATEWAY } from '../../supabase/functions/_shared/seguranca.ts';
import { isPaidStatus } from '../../supabase/functions/_shared/asaas.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const AGORA = new Date('2026-12-20T15:00:00Z');
const HOJE = '2026-12-20T13:00:00Z';
const ONTEM = '2026-12-19T13:00:00Z';
const TOKEN = '11111111-2222-4333-8444-555555555555';
const COB = 'cob-1';
const OUTRO_ID = '99999999-2222-4333-8444-555555555555';

function cobranca(extra: Record<string, unknown> = {}) {
  return {
    id: COB,
    token: TOKEN,
    clinica_id: 'cl-1',
    cliente_id: null,
    nome: 'Carla Sem Cadastro',
    telefone: '11988887777',
    status: 'aberta',
    validade: '2026-12-27',
    total: 180,
    aceita_pix: true,
    aceita_cartao: true,
    parcelas_max: 3,
    ...extra,
  };
}

type Cenario = {
  cob?: Record<string, unknown> | null;
  config?: Record<string, unknown> | null;
  segredos?: Record<string, unknown> | null;
  pendentes?: Record<string, unknown>[];
  perfil?: Record<string, unknown>;
  limite?: boolean;
  confirmar?: boolean;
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
    cobrancas_avulsas: c.cob === null ? [] : [cobranca(c.cob ?? {})],
    pagamentos_config: c.config === null ? [] : [{ clinica_id: 'cl-1', aceita_pix: true, aceita_cartao: true, ...(c.config ?? {}) }],
    pagamentos_transacoes: (c.pendentes ?? []).map((p) => ({ cobranca_avulsa_id: COB, status: 'pendente', tipo: 'total', ...p })),
    perfis: [{ id: 'cli-1', email: 'carla@exemplo.com', cpf: '123.456.789-09', ...(c.perfil ?? {}) }],
  };
  const vencedor = c.vencedor;
  const banco = supabaseFalso(tabelas, {
    rpc: {
      pagamento_segredos: () => ({
        data: c.segredos === null ? null : { ativo: true, provedor: 'asaas', chave_api: 'chave', ambiente: 'sandbox', ...(c.segredos ?? {}) },
        error: null,
      }),
      cobranca_avulsa_tentativa: () => ({ data: c.limite ?? true, error: null }),
      fn_pagamento_confirmar: () => ({ data: c.confirmar ?? true, error: null }),
    },
    erroInsert: vencedor
      ? (tabela) => {
          if (tabela !== 'pagamentos_transacoes') return null;
          tabelas.pagamentos_transacoes.push({ cobranca_avulsa_id: COB, status: 'pendente', ...vencedor });
          return { code: '23505', message: 'duplicate key value violates unique constraint' };
        }
      : undefined,
  });
  const deps: DepsCobranca = {
    svc: banco.svc as unknown as DepsCobranca['svc'],
    asaas: { ...asaas, isPaidStatus } as unknown as DepsCobranca['asaas'],
    sal: 'https://projeto.supabase.co',
    agora: () => AGORA,
  };
  return { banco, deps };
}

function pedido(body: unknown, metodo = 'POST', ip = '203.0.113.7'): Request {
  return new Request('https://fn.local/pagar-cobranca', {
    method: metodo,
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
    body: metodo === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

async function chamar(body: unknown, c: Cenario = {}) {
  const { banco, deps } = montar(c);
  const res = await pagarCobranca(pedido(body), deps);
  return { res, corpo: await res.json(), banco };
}

const PIX = { token: TOKEN, metodo: 'pix', cpf: '529.982.247-25' };

describe('pagar-cobranca: o link', () => {
  it('OPTIONS responde ao preflight e GET é recusado', async () => {
    const { deps } = montar();
    expect((await pagarCobranca(new Request('https://fn.local', { method: 'OPTIONS' }), deps)).status).toBe(200);
    expect((await pagarCobranca(new Request('https://fn.local', { method: 'GET' }), deps)).status).toBe(405);
  });

  it('corpo que não é JSON, token que não é UUID e forma desconhecida são recusados', async () => {
    expect((await chamar('{quebrado')).corpo.code).toBe('invalid_json');
    expect((await chamar({ token: 'abc', metodo: 'pix' })).corpo.code).toBe('invalid_input');
    expect((await chamar({ token: TOKEN, metodo: 'boleto' })).corpo.code).toBe('invalid_input');
  });

  it('token que não existe: link_not_found, sem tocar no Asaas', async () => {
    const { corpo } = await chamar(PIX, { cob: null });
    expect(corpo.code).toBe('link_not_found');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('link pago, cancelado, estornado ou vencido não é cobrado', async () => {
    expect((await chamar(PIX, { cob: { status: 'paga' } })).corpo.code).toBe('already_paid');
    expect((await chamar(PIX, { cob: { status: 'cancelada' } })).corpo.code).toBe('link_not_payable');
    expect((await chamar(PIX, { cob: { status: 'estornada' } })).corpo.code).toBe('link_not_payable');
    expect((await chamar(PIX, { cob: { status: 'vencida' } })).corpo.code).toBe('link_expired');
    // A validade passou e o cron ainda não marcou.
    expect((await chamar(PIX, { cob: { validade: '2026-12-19' } })).corpo.code).toBe('link_expired');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('vale até o fim do dia da validade (em Brasília)', async () => {
    expect((await chamar(PIX, { cob: { validade: '2026-12-20' } })).corpo.ok).toBe(true);
  });

  it('muitas tentativas: too_many_attempts, sem tocar no Asaas', async () => {
    const { corpo, banco } = await chamar(PIX, { limite: false });
    expect(corpo.code).toBe('too_many_attempts');
    expect(asaas.createPayment).not.toHaveBeenCalled();
    const tentativa = banco.rpcs.find((r) => r.nome === 'cobranca_avulsa_tentativa');
    expect(tentativa?.args.p_cobranca).toBe(COB);
    // Só o hash do IP vai para o banco.
    expect(tentativa?.args.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(tentativa?.args.p_ip_hash).not.toContain('203.0.113.7');
  });

  it('forma que o link não aceita, ou que a clínica desligou: method_not_accepted', async () => {
    expect((await chamar({ ...PIX, metodo: 'cartao_credito' }, { cob: { aceita_cartao: false } })).corpo.code).toBe(
      'method_not_accepted',
    );
    expect((await chamar(PIX, { config: { aceita_pix: false } })).corpo.code).toBe('method_not_accepted');
  });

  it('clínica sem Asaas: gateway_not_configured', async () => {
    expect((await chamar(PIX, { segredos: null })).corpo.code).toBe('gateway_not_configured');
    expect((await chamar(PIX, { segredos: { ativo: false } })).corpo.code).toBe('gateway_not_configured');
  });

  it('sem CPF (nem no pedido, nem no perfil): cpf_required', async () => {
    expect((await chamar({ token: TOKEN, metodo: 'pix' })).corpo.code).toBe('cpf_required');
    expect((await chamar({ ...PIX, cpf: '123' })).corpo.code).toBe('cpf_required');
  });
});

describe('pagar-cobranca: a cobrança', () => {
  it('Pix: cobra o total do link, ignora o valor mandado e grava a transação do link', async () => {
    const { corpo, banco } = await chamar({ ...PIX, valor: 1 });
    expect(corpo).toMatchObject({ ok: true, status: 'pendente', pix: { payload: 'pix-novo', qrBase64: 'qr-novo' } });
    expect(asaas.createPayment.mock.calls[0][2]).toMatchObject({
      valor: 180,
      parcelas: 1,
      dueDate: '2026-12-20',
      externalReference: COB,
    });
    const tx = banco.escritas.find((e) => e.op === 'insert' && e.tabela === 'pagamentos_transacoes');
    expect(tx).toMatchObject({
      linha: { cobranca_avulsa_id: COB, cliente_id: null, metodo: 'pix', tipo: 'total', valor: 180, status: 'pendente' },
    });
  });

  it('pessoa sem conta: cliente do Asaas com o nome do link, o CPF digitado e preso ao link', async () => {
    await chamar(PIX);
    expect(asaas.findOrCreateCustomer.mock.calls[0][2]).toEqual({
      name: 'Carla Sem Cadastro',
      email: null,
      cpfCnpj: '52998224725',
      mobilePhone: '11988887777',
      externalReference: `link:${COB}`,
    });
  });

  it('cliente cadastrada: usa o e-mail e o CPF do perfil, e a transação fica com ela', async () => {
    const { banco } = await chamar({ token: TOKEN, metodo: 'pix' }, { cob: { cliente_id: 'cli-1' } });
    expect(asaas.findOrCreateCustomer.mock.calls[0][2]).toMatchObject({
      email: 'carla@exemplo.com',
      cpfCnpj: '12345678909',
      externalReference: 'cli-1',
    });
    const tx = banco.escritas.find((e) => e.op === 'insert' && e.tabela === 'pagamentos_transacoes');
    expect(tx).toMatchObject({ linha: { cliente_id: 'cli-1' } });
  });

  it('cartão: parcelas até o máximo do link e o link da página do Asaas', async () => {
    const { corpo } = await chamar({ ...PIX, metodo: 'cartao_credito', parcelas: 10 });
    expect(asaas.createPayment.mock.calls[0][2]).toMatchObject({ metodo: 'cartao_credito', parcelas: 3 });
    expect(corpo).toMatchObject({ ok: true, linkPagamento: 'https://sandbox.asaas.com/i/novo' });
  });

  it('cartão sem a página do Asaas: cancela a cobrança e não grava', async () => {
    asaas.createPayment.mockResolvedValueOnce({ id: 'pay-ruim', status: 'PENDING', invoiceUrl: 'https://golpe.com/x' });
    const { corpo, banco } = await chamar({ ...PIX, metodo: 'cartao_credito' });
    expect(corpo.code).toBe('gateway_error');
    expect(corpo.message).toBe(MENSAGEM_ERRO_GATEWAY);
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave', 'pay-ruim');
    expect(banco.escritas.some((e) => e.op === 'insert')).toBe(false);
  });

  it('erro do Asaas não vaza para quem paga', async () => {
    asaas.createPayment.mockRejectedValueOnce(new Error('Asaas 400: chave inválida xyz'));
    const { corpo } = await chamar(PIX);
    expect(corpo).toEqual({ ok: false, code: 'gateway_error', message: MENSAGEM_ERRO_GATEWAY });
  });

  it('pago na criação: aplica no banco na hora', async () => {
    asaas.createPayment.mockResolvedValueOnce({ id: 'pay-pago', status: 'RECEIVED', pixPayload: 'p', pixQrBase64: 'q' });
    const { corpo, banco } = await chamar(PIX);
    expect(corpo).toMatchObject({ ok: true, status: 'confirmado' });
    expect(banco.rpcs.some((r) => r.nome === 'fn_pagamento_confirmar')).toBe(true);
  });

  it('pago na criação mas o link mudou: avisa que a clínica devolve', async () => {
    asaas.createPayment.mockResolvedValueOnce({ id: 'pay-pago', status: 'RECEIVED', pixPayload: 'p', pixQrBase64: 'q' });
    const { corpo } = await chamar(PIX, { confirmar: false });
    expect(corpo.code).toBe('link_not_payable');
  });
});

describe('pagar-cobranca: cobrança pendente', () => {
  it('Pix de hoje ainda pendente: devolve o mesmo QR, sem criar outro', async () => {
    const { corpo } = await chamar(PIX, {
      pendentes: [{ id: 'tx-pix', metodo: 'pix', valor: 180, criado_em: HOJE, pix_payload: 'pix-velho', pix_qr_base64: 'qr', gateway_payment_id: 'pay-v' }],
    });
    expect(corpo).toMatchObject({ ok: true, transacaoId: 'tx-pix', reaproveitado: true, pix: { payload: 'pix-velho' } });
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('Pix de ontem: cancela no Asaas, marca falhou e cria outro', async () => {
    const { corpo, banco } = await chamar(PIX, {
      pendentes: [{ id: 'tx-pix', metodo: 'pix', valor: 180, criado_em: ONTEM, pix_payload: 'pix-velho', gateway_payment_id: 'pay-v' }],
    });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave', 'pay-v');
    expect(banco.tabelas.pagamentos_transacoes.find((t) => t.id === 'tx-pix')?.status).toBe('falhou');
    expect(corpo.pix.payload).toBe('pix-novo');
  });

  it('cartão de hoje com as mesmas parcelas: mesmo link', async () => {
    const { corpo } = await chamar({ ...PIX, metodo: 'cartao_credito', parcelas: 2 }, {
      pendentes: [
        { id: 'tx-c', metodo: 'cartao_credito', valor: 180, parcelas: 2, criado_em: HOJE, link_pagamento: 'https://sandbox.asaas.com/i/velho', gateway_payment_id: 'pay-c' },
      ],
    });
    expect(corpo).toMatchObject({ transacaoId: 'tx-c', reaproveitado: true, linkPagamento: 'https://sandbox.asaas.com/i/velho' });
  });

  it('já pago no Asaas e sem aviso ainda: não cobra de novo', async () => {
    asaas.getPayment.mockResolvedValueOnce({ id: 'pay-v', status: 'RECEIVED', value: 180 });
    const { corpo } = await chamar({ ...PIX, metodo: 'cartao_credito' }, {
      pendentes: [{ id: 'tx-pix', metodo: 'pix', valor: 180, criado_em: HOJE, pix_payload: 'p', gateway_payment_id: 'pay-v' }],
    });
    expect(corpo.code).toBe('payment_in_progress');
    expect(asaas.createPayment).not.toHaveBeenCalled();
  });

  it('dois pedidos ao mesmo tempo: o que perdeu cancela a sua e devolve a do outro', async () => {
    const { corpo } = await chamar(PIX, {
      vencedor: { id: 'tx-ganhou', metodo: 'pix', pix_payload: 'pix-ganhou', pix_qr_base64: 'qr-g' },
    });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave', 'pay-novo');
    expect(corpo).toMatchObject({ transacaoId: 'tx-ganhou', pix: { payload: 'pix-ganhou' } });
  });
});

describe('pagar-cobranca: trocar a forma e limpar o link cancelado', () => {
  const PENDENTE = { id: OUTRO_ID, metodo: 'pix', valor: 180, criado_em: HOJE, pix_payload: 'p', gateway_payment_id: 'pay-v' };

  it('quem paga cancela a cobrança pendente do link para trocar a forma', async () => {
    const { corpo, banco } = await chamar({ token: TOKEN, cancelarTransacaoId: OUTRO_ID }, { pendentes: [PENDENTE] });
    expect(corpo).toEqual({ ok: true, cancelada: true });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave', 'pay-v');
    expect(banco.tabelas.pagamentos_transacoes[0].status).toBe('falhou');
  });

  it('transação de outro link não é cancelada', async () => {
    const { corpo } = await chamar(
      { token: TOKEN, cancelarTransacaoId: OUTRO_ID },
      { pendentes: [{ ...PENDENTE, cobranca_avulsa_id: 'outro-link' }] },
    );
    expect(corpo.code).toBe('payment_not_found');
    expect(asaas.cancelPayment).not.toHaveBeenCalled();
  });

  it('limpar: link aberto ou pago não é mexido', async () => {
    expect((await chamar({ limparCobrancaId: TOKEN }, { cob: { id: TOKEN } })).corpo.code).toBe('link_still_open');
    expect((await chamar({ limparCobrancaId: TOKEN }, { cob: { id: TOKEN, status: 'paga' } })).corpo.code).toBe('link_still_open');
    expect(asaas.cancelPayment).not.toHaveBeenCalled();
  });

  it('limpar: link cancelado cancela as pendentes no Asaas, menos a já paga', async () => {
    asaas.getPayment.mockImplementation(async (_a, _k, id: string) => ({ id, status: id === 'pay-pago' ? 'RECEIVED' : 'PENDING' }));
    const { corpo, banco } = await chamar(
      { limparCobrancaId: TOKEN },
      {
        cob: { id: TOKEN, status: 'cancelada' },
        pendentes: [
          { id: 'tx-1', cobranca_avulsa_id: TOKEN, gateway_payment_id: 'pay-1' },
          { id: 'tx-2', cobranca_avulsa_id: TOKEN, gateway_payment_id: 'pay-pago' },
        ],
      },
    );
    expect(corpo).toEqual({ ok: true, canceladas: 1 });
    expect(asaas.cancelPayment).toHaveBeenCalledTimes(1);
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', 'chave', 'pay-1');
    expect(banco.tabelas.pagamentos_transacoes.find((t) => t.id === 'tx-2')?.status).toBe('pendente');
  });

  it('limpar com id inválido: invalid_input', async () => {
    expect((await chamar({ limparCobrancaId: 'x' })).corpo.code).toBe('invalid_input');
  });
});
