// Fase 3, item 3.3: Edge Function asaas-webhook (aviso de pagamento do Asaas).
// Roda o handler com Supabase e Asaas falsos: token da clínica obrigatório,
// evento repetido processado uma vez, status e valor lidos do Asaas (não do
// corpo) e o evento liberado para reenvio quando algo falha.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { processarWebhook, type DepsWebhook } from '../../supabase/functions/asaas-webhook/handler.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const CLINICA = '11111111-2222-4333-8444-555555555555';
const TOKEN = 'token-da-clinica-com-32-caracteres';
const SEGREDOS = { webhook_token: TOKEN, chave_api: 'chave-secreta', ambiente: 'producao' };

type Cenario = {
  segredos?: Record<string, unknown> | null;
  tx?: Record<string, unknown> | null;
  eventosJaVistos?: string[];
  erroEvento?: { code?: string; message: string };
  erroRpc?: { message: string };
  nota?: Record<string, unknown> | null;
};

let getPayment: ReturnType<typeof vi.fn>;
let getInvoice: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getPayment = vi.fn(async () => ({ id: 'pay-1', status: 'RECEIVED', value: 200 }));
  getInvoice = vi.fn(async () => ({
    id: 'inv_1',
    status: 'AUTHORIZED',
    number: '77',
    validationCode: 'XYZ',
    pdfUrl: 'https://asaas.test/n.pdf',
    xmlUrl: 'https://asaas.test/n.xml',
  }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

function montar(c: Cenario = {}) {
  const banco = supabaseFalso(
    {
      asaas_webhook_eventos: (c.eventosJaVistos ?? []).map((id) => ({ evento_id: id })),
      nfse_notas:
        c.nota === null
          ? []
          : [{ id: 'nota-1', clinica_id: CLINICA, externo_id: 'inv_1', status: 'processando', ...(c.nota ?? {}) }],
      pagamentos_transacoes:
        c.tx === null
          ? []
          : [
              {
                id: 'tx-1',
                provedor: 'asaas',
                clinica_id: CLINICA,
                gateway_payment_id: 'pay-1',
                agendamento_id: 'ag-1',
                metodo: 'pix',
                tipo: 'total',
                parcelas: 1,
                valor: 200,
                status: 'pendente',
                ...(c.tx ?? {}),
              },
            ],
    },
    {
      rpc: {
        pagamento_segredos: () => ({ data: c.segredos === null ? null : { ...SEGREDOS, ...(c.segredos ?? {}) }, error: null }),
        fn_pagamento_confirmar: () => (c.erroRpc ? { data: null, error: c.erroRpc } : { data: true, error: null }),
        fn_pagamento_estornar: () => ({ data: null, error: null }),
        fn_pagamento_estornar_parte: () => ({ data: true, error: null }),
        fn_pagamento_avisar_clinica: () => ({ data: null, error: null }),
      },
      erroInsert: (tabela, linha) => {
        if (tabela !== 'asaas_webhook_eventos') return null;
        if (c.erroEvento) return c.erroEvento;
        // Índice único do evento_id, como no banco.
        const ja = banco.tabelas.asaas_webhook_eventos.some((e) => e.evento_id === linha.evento_id);
        return ja ? { code: '23505', message: 'duplicate key' } : null;
      },
    },
  );
  const deps: DepsWebhook = {
    svc: banco.svc as unknown as DepsWebhook['svc'],
    getPayment: getPayment as unknown as DepsWebhook['getPayment'],
    getInvoice: getInvoice as unknown as DepsWebhook['getInvoice'],
  };
  return { banco, deps };
}

function aviso(body: unknown, opts: { token?: string | null; clinica?: string; metodo?: string } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = opts.token === undefined ? TOKEN : opts.token;
  if (token !== null) headers['asaas-access-token'] = token;
  return new Request(`https://fn.local/asaas-webhook?c=${opts.clinica ?? CLINICA}`, {
    method: opts.metodo ?? 'POST',
    headers,
    body: (opts.metodo ?? 'POST') === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

const PAGO = { id: 'evt-1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay-1', status: 'RECEIVED', value: 200 } };

async function enviar(body: unknown = PAGO, c: Cenario = {}, opts: Parameters<typeof aviso>[1] = {}) {
  const { banco, deps } = montar(c);
  const res = await processarWebhook(aviso(body, opts), deps);
  return { res, corpo: await res.json(), banco };
}

function confirmou(banco: ReturnType<typeof supabaseFalso>): boolean {
  return banco.rpcs.some((r) => r.nome === 'fn_pagamento_confirmar' && r.args.p_transacao === 'tx-1');
}

describe('asaas-webhook: token', () => {
  it('só aceita POST', async () => {
    expect((await enviar(PAGO, {}, { metodo: 'GET' })).res.status).toBe(405);
  });

  it('sem token, token errado ou clínica inválida: 401 e nada é processado', async () => {
    for (const opts of [{ token: null }, { token: 'token-errado' }, { token: TOKEN + 'x' }, { clinica: 'nao-e-uuid' }]) {
      const { res, banco } = await enviar(PAGO, {}, opts);
      expect(res.status).toBe(401);
      expect(banco.escritas).toEqual([]);
      expect(confirmou(banco)).toBe(false);
    }
    expect(getPayment).not.toHaveBeenCalled();
  });

  it('clínica sem token salvo: 401 mesmo com header vazio', async () => {
    const { res } = await enviar(PAGO, { segredos: { webhook_token: null } }, { token: '' });
    expect(res.status).toBe(401);
  });

  it('token certo mas sem chave do Asaas: 503', async () => {
    const { res } = await enviar(PAGO, { segredos: { chave_api: null } });
    expect(res.status).toBe(503);
  });

  it('corpo que não é JSON: 400', async () => {
    expect((await enviar('{quebrado')).res.status).toBe(400);
  });
});

describe('asaas-webhook: evento repetido', () => {
  it('o mesmo evento duas vezes: a segunda só responde "duplicate"', async () => {
    const { corpo, banco } = await enviar(PAGO, { eventosJaVistos: ['c:evt-1'] });
    expect(corpo).toEqual({ ok: true, duplicate: true });
    expect(getPayment).not.toHaveBeenCalled();
    expect(confirmou(banco)).toBe(false);
  });

  it('o evento é guardado com a clínica, para não colidir com outra', async () => {
    const { banco } = await enviar(PAGO);
    expect(banco.escritas[0]).toMatchObject({
      op: 'insert',
      tabela: 'asaas_webhook_eventos',
      linha: { evento_id: 'c:evt-1', origem: 'clinica', clinica_id: CLINICA, payment_id: 'pay-1' },
    });
  });

  it('erro do banco ao guardar o evento: 500 (o Asaas reenvia)', async () => {
    const { res } = await enviar(PAGO, { erroEvento: { code: '57014', message: 'timeout' } });
    expect(res.status).toBe(500);
  });

  it('evento sem cobrança é ignorado', async () => {
    const { corpo } = await enviar({ id: 'evt-2', event: 'ACCOUNT_STATUS' });
    expect(corpo).toEqual({ ok: true, skipped: 'no_payment' });
  });
});

describe('asaas-webhook: pagamento', () => {
  it('pago no Asaas: confirma a transação e o agendamento', async () => {
    const { corpo, banco } = await enviar();
    expect(corpo).toEqual({ ok: true, status: 'RECEIVED' });
    expect(getPayment).toHaveBeenCalledWith('producao', 'chave-secreta', 'pay-1');
    expect(confirmou(banco)).toBe(true);
  });

  it('o corpo diz "pago", mas o Asaas diz pendente: não confirma', async () => {
    getPayment.mockResolvedValueOnce({ id: 'pay-1', status: 'PENDING', value: 200 });
    const { corpo, banco } = await enviar();
    expect(corpo.status).toBe('PENDING');
    expect(confirmou(banco)).toBe(false);
  });

  it('valor recebido menor que o cobrado: não confirma', async () => {
    getPayment.mockResolvedValueOnce({ id: 'pay-1', status: 'RECEIVED', value: 20 });
    const { corpo, banco } = await enviar();
    expect(corpo).toEqual({ ok: true, skipped: 'valor_divergente' });
    expect(confirmou(banco)).toBe(false);
    expect(banco.rpcs).toContainEqual({ nome: 'fn_pagamento_avisar_clinica', args: { p_transacao: 'tx-1', p_motivo: 'valor_divergente', p_valor: expect.any(Number) } });
  });

  it('cartão em 4x: a primeira parcela já confirma', async () => {
    getPayment.mockResolvedValueOnce({ id: 'pay-1', status: 'CONFIRMED', value: 50 });
    const { banco } = await enviar(PAGO, { tx: { metodo: 'cartao_credito', parcelas: 4 } });
    expect(confirmou(banco)).toBe(true);
  });

  it('transação já confirmada não é confirmada de novo', async () => {
    const { banco } = await enviar(PAGO, { tx: { status: 'confirmado' } });
    expect(confirmou(banco)).toBe(false);
  });

  it('cobrança de outra clínica (ou desconhecida) é ignorada', async () => {
    const { corpo } = await enviar(PAGO, { tx: { clinica_id: '99999999-2222-4333-8444-555555555555' } });
    expect(corpo).toEqual({ ok: true, skipped: 'tx_not_found' });
    expect(getPayment).not.toHaveBeenCalled();
  });

  it('estorno: desfaz o pagamento', async () => {
    getPayment.mockResolvedValueOnce({ id: 'pay-1', status: 'REFUNDED', value: 200 });
    const { banco } = await enviar({ ...PAGO, id: 'evt-3', event: 'PAYMENT_REFUNDED' });
    expect(banco.rpcs.some((r) => r.nome === 'fn_pagamento_estornar')).toBe(true);
  });

  it('estorno só pedido ou em andamento: nada muda até concluir (P-12)', async () => {
    for (const status of ['REFUND_REQUESTED', 'REFUND_IN_PROGRESS', 'AWAITING_CHARGEBACK_REVERSAL']) {
      getPayment.mockResolvedValueOnce({ id: 'pay-1', status, value: 200 });
      const { banco } = await enviar({ ...PAGO, id: `evt-${status}` }, { tx: { status: 'confirmado' } });
      expect(banco.rpcs.map((r) => r.nome)).toEqual(['pagamento_segredos']);
      expect(banco.tabelas.pagamentos_transacoes[0].status).toBe('confirmado');
    }
  });

  it('contestação: avisa a clínica e não desfaz o pagamento', async () => {
    getPayment.mockResolvedValueOnce({ id: 'pay-1', status: 'CHARGEBACK_REQUESTED', value: 200 });
    const { banco } = await enviar({ ...PAGO, id: 'evt-cb', event: 'PAYMENT_CHARGEBACK_REQUESTED' }, { tx: { status: 'confirmado' } });
    expect(banco.rpcs).toContainEqual({ nome: 'fn_pagamento_avisar_clinica', args: { p_transacao: 'tx-1', p_motivo: 'contestacao', p_valor: null } });
    expect(banco.rpcs.some((r) => r.nome === 'fn_pagamento_estornar')).toBe(false);
  });

  it('estorno parcial: lança só o que o Asaas diz que já voltou', async () => {
    getPayment.mockResolvedValueOnce({
      id: 'pay-1', status: 'RECEIVED', value: 200,
      refunds: [{ status: 'DONE', value: 30.1 }, { status: 'DONE', value: 20.2 }, { status: 'PENDING', value: 50 }, { status: 'CANCELLED', value: 9 }],
    });
    const { banco } = await enviar({ ...PAGO, id: 'evt-pr', event: 'PAYMENT_PARTIALLY_REFUNDED' }, { tx: { status: 'confirmado' } });
    expect(banco.rpcs).toContainEqual({ nome: 'fn_pagamento_estornar_parte', args: { p_transacao: 'tx-1', p_total: 50.3 } });
    expect(confirmou(banco)).toBe(false);
  });

  it('estorno negado: avisa e o pagamento continua', async () => {
    const { banco } = await enviar({ ...PAGO, id: 'evt-rd', event: 'PAYMENT_REFUND_DENIED' }, { tx: { status: 'confirmado' } });
    expect(banco.rpcs).toContainEqual({ nome: 'fn_pagamento_avisar_clinica', args: { p_transacao: 'tx-1', p_motivo: 'estorno_negado', p_valor: null } });
  });

  it('vencido: a transação pendente vira "falhou"', async () => {
    getPayment.mockResolvedValueOnce({ id: 'pay-1', status: 'OVERDUE', value: 200 });
    const { banco } = await enviar({ ...PAGO, id: 'evt-4', event: 'PAYMENT_OVERDUE' });
    expect(banco.tabelas.pagamentos_transacoes[0].status).toBe('falhou');
  });

  it('removida no Asaas (não acha mais a cobrança): vira "falhou"', async () => {
    getPayment.mockRejectedValueOnce(new Error('Asaas 404'));
    const { res, banco } = await enviar({ ...PAGO, id: 'evt-5', event: 'PAYMENT_DELETED' });
    expect(res.status).toBe(200);
    expect(banco.tabelas.pagamentos_transacoes[0].status).toBe('falhou');
  });

  it('vencido depois de confirmado não desfaz o pagamento', async () => {
    getPayment.mockResolvedValueOnce({ id: 'pay-1', status: 'OVERDUE', value: 200 });
    const { banco } = await enviar({ ...PAGO, id: 'evt-6' }, { tx: { status: 'confirmado' } });
    expect(banco.tabelas.pagamentos_transacoes[0].status).toBe('confirmado');
  });
});

describe('asaas-webhook: erro genérico', () => {
  it('Asaas fora do ar: 500 e o evento é liberado para o reenvio', async () => {
    getPayment.mockRejectedValueOnce(new Error('timeout'));
    const { res, corpo, banco } = await enviar();
    expect(res.status).toBe(500);
    expect(corpo).toEqual({ error: 'processing_failed' });
    expect(banco.tabelas.asaas_webhook_eventos).toEqual([]);
  });

  it('erro do banco ao confirmar: 500, evento liberado e nenhum detalhe na resposta', async () => {
    const { res, corpo, banco } = await enviar(PAGO, { erroRpc: { message: 'deadlock detected' } });
    expect(res.status).toBe(500);
    expect(JSON.stringify(corpo)).not.toContain('deadlock');
    expect(banco.tabelas.asaas_webhook_eventos).toEqual([]);
  });

  it('depois de liberado, o reenvio do mesmo evento é processado', async () => {
    getPayment.mockRejectedValueOnce(new Error('timeout'));
    const { banco, deps } = montar();
    expect((await processarWebhook(aviso(PAGO), deps)).status).toBe(500);
    expect((await processarWebhook(aviso(PAGO), deps)).status).toBe(200);
    expect(confirmou(banco)).toBe(true);
  });
});

// Fase 5, item 5.2: a prefeitura responde depois; o Asaas avisa pelo webhook.
describe('asaas-webhook: nota fiscal', () => {
  const NOTA_OK = { id: 'evt-n1', event: 'INVOICE_AUTHORIZED', invoice: { id: 'inv_1', status: 'AUTHORIZED' } };

  it('nota autorizada: grava número, PDF e XML lidos do Asaas', async () => {
    const { corpo, banco } = await enviar(NOTA_OK);
    expect(corpo).toEqual({ ok: true, status: 'AUTHORIZED' });
    expect(getInvoice).toHaveBeenCalledWith('producao', 'chave-secreta', 'inv_1');
    expect(banco.tabelas.nfse_notas[0]).toMatchObject({
      status: 'emitida',
      numero: '77',
      codigo_verificacao: 'XYZ',
      url_pdf: 'https://asaas.test/n.pdf',
      url_xml: 'https://asaas.test/n.xml',
    });
    expect(getPayment).not.toHaveBeenCalled();
  });

  it('o corpo diz autorizada, mas o Asaas diz erro: vale o Asaas', async () => {
    getInvoice.mockResolvedValueOnce({ id: 'inv_1', status: 'ERROR', statusDescription: 'Alíquota inválida' });
    const { banco } = await enviar(NOTA_OK);
    expect(banco.tabelas.nfse_notas[0]).toMatchObject({ status: 'erro', mensagem: 'Alíquota inválida' });
  });

  it('nota de outra clínica (ou desconhecida) é ignorada', async () => {
    const { corpo } = await enviar(NOTA_OK, { nota: { clinica_id: '99999999-2222-4333-8444-555555555555' } });
    expect(corpo).toEqual({ ok: true, skipped: 'nota_not_found' });
    expect(getInvoice).not.toHaveBeenCalled();
  });

  it('o mesmo aviso de nota duas vezes é processado uma vez', async () => {
    const { corpo } = await enviar(NOTA_OK, { eventosJaVistos: ['c:evt-n1'] });
    expect(corpo).toEqual({ ok: true, duplicate: true });
    expect(getInvoice).not.toHaveBeenCalled();
  });

  it('Asaas fora do ar: 500 e o aviso é liberado para o reenvio', async () => {
    getInvoice.mockRejectedValueOnce(new Error('timeout'));
    const { res, banco } = await enviar(NOTA_OK);
    expect(res.status).toBe(500);
    expect(banco.tabelas.asaas_webhook_eventos).toEqual([]);
  });
});
