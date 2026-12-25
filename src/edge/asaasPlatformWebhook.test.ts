// Auditoria 12/12, item 10.22: asaas-platform-webhook (mensalidade das
// clínicas). Roda o handler com Supabase, Asaas e e-mail falsos: token da
// plataforma obrigatório, status e valor lidos do Asaas (não do corpo), cada
// evento processado uma vez e liberado para reenvio quando algo falha.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  processarWebhookPlataforma,
  type DepsPlataforma,
} from '../../supabase/functions/asaas-platform-webhook/handler.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

const CLINICA = '11111111-2222-4333-8444-555555555555';
const TOKEN = 'token-da-plataforma-com-32-caracteres';
const CHAVE = 'chave-da-plataforma';

type Cenario = {
  cobranca?: Record<string, unknown>;
  falhaAsaas?: string;
  troca?: Record<string, unknown>;
  /** Contratação aguardando a 1ª cobrança (sub_2). */
  contratacao?: Record<string, unknown>;
  assinatura?: Record<string, unknown>;
  fatura?: Record<string, unknown>;
  contratacaoAplicada?: Record<string, unknown> | null;
  erroContratacao?: { message: string };
  tokenEsperado?: string | undefined;
  apiKey?: string | undefined;
  erroEvento?: { code?: string; message: string };
};

let asaas: { getPayment: ReturnType<typeof vi.fn>; cancelPayment: ReturnType<typeof vi.fn>; cancelSubscription: ReturnType<typeof vi.fn>; updateSubscriptionPlan: ReturnType<typeof vi.fn> };
let cupom: { aplicarCupomNaCobranca: ReturnType<typeof vi.fn>; reaplicarCupomNasPendentes: ReturnType<typeof vi.fn> };
let avisarAdmins: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

function montar(c: Cenario = {}) {
  asaas = {
    getPayment: vi.fn(async () => {
      if (c.falhaAsaas) throw new Error(c.falhaAsaas);
      return {
        id: 'pay_1',
        status: 'RECEIVED',
        value: 99.9,
        dueDate: '2026-12-10',
        billingType: 'PIX',
        subscription: 'sub_1',
        externalReference: CLINICA,
        invoiceUrl: 'https://asaas.test/f/pay_1',
        ...c.cobranca,
      };
    }),
    cancelPayment: vi.fn(async () => undefined),
    cancelSubscription: vi.fn(async () => undefined),
    updateSubscriptionPlan: vi.fn(async () => undefined),
  };
  cupom = {
    aplicarCupomNaCobranca: vi.fn(async () => null),
    reaplicarCupomNasPendentes: vi.fn(async () => undefined),
  };
  avisarAdmins = vi.fn(async () => undefined);
  const banco = supabaseFalso(
    {
      asaas_webhook_eventos: [],
      assinaturas_clinicas: [
        {
          id: 'ass-1',
          clinica_id: CLINICA,
          status: 'trial',
          ciclo: 'mensal',
          plano_id: 'pl-1',
          gateway_subscription_id: 'sub_1',
          card_last4: null,
          bloqueio_em: null,
          ...c.assinatura,
        },
      ],
      assinaturas_faturas: c.fatura ? [{ id: 'f-1', clinica_id: CLINICA, gateway_payment_id: 'pay_1', status: 'pendente', ...c.fatura }] : [],
      assinaturas_trocas: c.troca
        ? [{ id: 'tr-1', tipo: 'upgrade', gateway_payment_id: 'pay_1', status: 'aguardando', plano_id: 'pl-2', ciclo: 'mensal', valor_ciclo: 199.9, ...c.troca }]
        : c.contratacao
          ? [{ id: 'ct-1', clinica_id: CLINICA, tipo: 'contratacao', gateway_payment_id: 'pay_1', gateway_subscription_id: 'sub_2', status: 'aguardando', plano_id: 'pl-2', ciclo: 'mensal', valor_ciclo: 199.9, cupom: null, ...c.contratacao }]
          : [],
      planos_assinatura: [
        { id: 'pl-1', nome: 'Essencial' },
        { id: 'pl-2', nome: 'Completo' },
      ],
      clinicas: [{ id: CLINICA, ativo: false }],
      profissional_clinicas: [{ id: 'pc-1', profissional_id: 'u-admin', clinica_id: CLINICA, papel: 'admin', ativo: true }],
      notificacoes: [],
    },
    {
      rpc: {
        fn_troca_plano_no_pagamento: () => ({ data: null, error: null }),
        fn_contratacao_no_pagamento: () => ({
          data:
            c.contratacaoAplicada === undefined
              ? { plano_id: 'pl-2', ciclo: 'mensal', proximo_vencimento: '2027-01-10', gateway_anterior: 'sub_1', status_anterior: 'ativa' }
              : c.contratacaoAplicada,
          error: c.erroContratacao ?? null,
        }),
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
  const deps: DepsPlataforma = {
    svc: banco.svc as unknown as DepsPlataforma['svc'],
    tokenEsperado: 'tokenEsperado' in c ? c.tokenEsperado : TOKEN,
    apiKey: 'apiKey' in c ? c.apiKey : CHAVE,
    ambiente: 'sandbox',
    asaas: asaas as unknown as DepsPlataforma['asaas'],
    cupom: cupom as unknown as DepsPlataforma['cupom'],
    avisarAdmins: avisarAdmins as unknown as DepsPlataforma['avisarAdmins'],
    linkApp: (caminho) => `https://app.test${caminho}`,
  };
  return { banco, deps };
}

function aviso(body: unknown, opts: { token?: string | null; metodo?: string } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = opts.token === undefined ? TOKEN : opts.token;
  if (token !== null) headers['asaas-access-token'] = token;
  const metodo = opts.metodo ?? 'POST';
  return new Request('https://fn.local/asaas-platform-webhook', {
    method: metodo,
    headers,
    body: metodo === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

const PAGO = { id: 'evt-1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', status: 'RECEIVED', value: 99.9 } };

async function enviar(body: unknown = PAGO, c: Cenario = {}, opts: Parameters<typeof aviso>[1] = {}) {
  const { banco, deps } = montar(c);
  const res = await processarWebhookPlataforma(aviso(body, opts), deps);
  return { res, corpo: await res.json(), banco, deps };
}

const assinatura = (banco: ReturnType<typeof supabaseFalso>) => banco.tabelas.assinaturas_clinicas[0];
const clinica = (banco: ReturnType<typeof supabaseFalso>) => banco.tabelas.clinicas[0];

describe('asaas-platform-webhook: token', () => {
  it('só aceita POST', async () => {
    expect((await enviar(PAGO, {}, { metodo: 'GET' })).res.status).toBe(405);
  });

  it('sem token, token errado ou sem token configurado: 401 e nada é processado', async () => {
    const casos: Array<[Cenario, Parameters<typeof aviso>[1]]> = [
      [{}, { token: null }],
      [{}, { token: 'token-errado' }],
      [{}, { token: TOKEN + 'x' }],
      [{ tokenEsperado: undefined }, {}],
      [{ tokenEsperado: '' }, { token: '' }],
    ];
    for (const [c, opts] of casos) {
      const { res, banco } = await enviar(PAGO, c, opts);
      expect(res.status).toBe(401);
      expect(banco.escritas).toEqual([]);
      expect(asaas.getPayment).not.toHaveBeenCalled();
    }
  });

  it('sem a chave da plataforma: 503, sem gravar o evento', async () => {
    const { res, banco } = await enviar(PAGO, { apiKey: undefined });
    expect(res.status).toBe(503);
    expect(banco.escritas).toEqual([]);
  });

  it('corpo que não é JSON: 400; evento sem cobrança é ignorado', async () => {
    expect((await enviar('{nao e json')).res.status).toBe(400);
    const { corpo, banco } = await enviar({ id: 'evt-x', event: 'ACCOUNT_STATUS' });
    expect(corpo).toEqual({ ok: true, skipped: 'no_payment' });
    expect(banco.escritas).toEqual([]);
  });
});

describe('asaas-platform-webhook: a cobrança é reconsultada no Asaas', () => {
  it('o corpo diz pago, o Asaas diz pendente: a clínica não é liberada', async () => {
    const { corpo, banco } = await enviar(PAGO, { cobranca: { status: 'PENDING' } });
    expect(asaas.getPayment).toHaveBeenCalledWith('sandbox', CHAVE, 'pay_1');
    expect(corpo).toEqual({ ok: true, status: 'PENDING' });
    expect(assinatura(banco).status).toBe('trial');
    expect(clinica(banco).ativo).toBe(false);
    expect(banco.tabelas.assinaturas_faturas[0]).toMatchObject({ gateway_payment_id: 'pay_1', status: 'pendente', pago_em: null });
  });

  it('o valor e o vencimento vêm do Asaas, não do corpo', async () => {
    const mentira = { ...PAGO, payment: { ...PAGO.payment, value: 1 } };
    const { banco } = await enviar(mentira, { cobranca: { value: 149.9, dueDate: '2026-12-10' } });
    expect(assinatura(banco)).toMatchObject({ status: 'ativa', valor_pago_ultimo: 149.9, bloqueio_em: null });
    expect(assinatura(banco).proximo_vencimento).toBe('2027-01-10T00:00:00.000Z');
    expect(clinica(banco).ativo).toBe(true);
    expect(banco.tabelas.assinaturas_faturas[0]).toMatchObject({ valor: 149.9, status: 'pago' });
  });

  it('o corpo aponta outra clínica, mas a clínica vem da cobrança no Asaas', async () => {
    const outra = { ...PAGO, payment: { ...PAGO.payment, externalReference: 'outra-clinica' } };
    const { banco } = await enviar(outra);
    expect(banco.tabelas.assinaturas_faturas[0].clinica_id).toBe(CLINICA);
  });

  it('cobrança sem clínica conhecida: ignorada', async () => {
    const { corpo, banco } = await enviar(PAGO, { cobranca: { externalReference: null, subscription: 'sub_desconhecida' } });
    expect(corpo).toEqual({ ok: true, skipped: 'clinic_not_found' });
    expect(banco.tabelas.assinaturas_faturas).toEqual([]);
  });

  it('vencida: inadimplente com 7 dias de carência e e-mail de inadimplência', async () => {
    const { banco } = await enviar(
      { id: 'evt-2', event: 'PAYMENT_OVERDUE', payment: { id: 'pay_1' } },
      { cobranca: { status: 'OVERDUE' } },
    );
    expect(assinatura(banco).status).toBe('inadimplente');
    const dias = (new Date(assinatura(banco).bloqueio_em).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThan(7.1);
    expect(avisarAdmins).toHaveBeenCalledWith(expect.anything(), CLINICA, 'inadimplencia', 'inadimplencia:pay_1', expect.any(Function));
  });
});

describe('asaas-platform-webhook: evento repetido', () => {
  it('o mesmo evento duas vezes é processado uma vez', async () => {
    const { banco, deps } = montar();
    await processarWebhookPlataforma(aviso(PAGO), deps);
    const segunda = await processarWebhookPlataforma(aviso(PAGO), deps);
    expect(await segunda.json()).toEqual({ ok: true, duplicate: true });
    expect(asaas.getPayment).toHaveBeenCalledTimes(1);
    expect(banco.escritas.filter((e) => e.op === 'update' && e.tabela === 'assinaturas_clinicas')).toHaveLength(1);
    expect(banco.tabelas.notificacoes).toHaveLength(1);
  });

  it('sem id do evento, a chave é evento + cobrança + status', async () => {
    const semId = { event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', status: 'RECEIVED' } };
    const { banco } = await enviar(semId);
    expect(banco.tabelas.asaas_webhook_eventos[0]).toMatchObject({
      evento_id: 'p:PAYMENT_RECEIVED:pay_1:RECEIVED',
      origem: 'plataforma',
    });
  });

  it('erro do banco ao gravar o evento: 500 sem processar', async () => {
    const { res } = await enviar(PAGO, { erroEvento: { message: 'falhou' } });
    expect(res.status).toBe(500);
    expect(asaas.getPayment).not.toHaveBeenCalled();
  });

  it('falha no meio: 500 e o evento é liberado para o Asaas reenviar', async () => {
    const { banco, deps } = montar({ falhaAsaas: 'Asaas fora do ar' });
    const res = await processarWebhookPlataforma(aviso(PAGO), deps);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'processing_failed' });
    expect(banco.tabelas.asaas_webhook_eventos).toEqual([]);
    // O reenvio entra.
    asaas.getPayment.mockResolvedValueOnce({ id: 'pay_1', status: 'RECEIVED', value: 99.9, subscription: 'sub_1', externalReference: CLINICA, dueDate: '2026-12-10' });
    const reenvio = await processarWebhookPlataforma(aviso(PAGO), deps);
    expect(await reenvio.json()).toEqual({ ok: true, status: 'RECEIVED' });
  });
});

describe('asaas-platform-webhook: só a cobrança da assinatura atual mexe nela (P-04)', () => {
  const VENCIDA = { id: 'evt-v', event: 'PAYMENT_OVERDUE', payment: { id: 'pay_1' } };
  const ATIVA = { status: 'ativa', proximo_vencimento: '2027-03-10T00:00:00.000Z' };

  it('fatura de uma assinatura antiga vence: a clínica continua ativa, sem aviso de atraso', async () => {
    const { corpo, banco } = await enviar(VENCIDA, { assinatura: ATIVA, cobranca: { status: 'OVERDUE', subscription: 'sub_velha' } });
    expect(corpo).toMatchObject({ assinatura: 'antiga' });
    expect(assinatura(banco)).toMatchObject(ATIVA);
    expect(banco.tabelas.notificacoes).toEqual([]);
    expect(avisarAdmins).not.toHaveBeenCalled();
    expect(banco.tabelas.assinaturas_faturas[0]).toMatchObject({ status: 'cancelado', conta_periodo: false });
  });

  it('pagamento de uma assinatura antiga: avisa, mas não muda o plano nem o vencimento', async () => {
    const { banco } = await enviar(PAGO, { assinatura: ATIVA, cobranca: { subscription: 'sub_velha' } });
    expect(assinatura(banco)).toMatchObject(ATIVA);
    expect(banco.tabelas.notificacoes[0].titulo).toBe('Pagamento de uma cobrança antiga');
    expect(banco.tabelas.assinaturas_faturas[0]).toMatchObject({ status: 'pago', conta_periodo: false });
  });

  it('CONFIRMED e, um mês depois, RECEIVED do mesmo pagamento: o segundo não muda nada', async () => {
    for (const status of ['cancelada', 'inadimplente']) {
      const antes = { status, proximo_vencimento: '2027-01-10T00:00:00.000Z', bloqueio_em: '2026-12-01T00:00:00.000Z' };
      const { corpo, banco } = await enviar(PAGO, { assinatura: antes, fatura: { status: 'pago', pago_em: '2026-11-10T12:00:00.000Z' } });
      expect(corpo).toMatchObject({ repetido: true });
      expect(assinatura(banco)).toMatchObject(antes);
      expect(banco.tabelas.notificacoes).toEqual([]);
      expect(banco.tabelas.assinaturas_faturas[0].pago_em).toBe('2026-11-10T12:00:00.000Z');
    }
  });

  it('o vencimento nunca volta', async () => {
    const { banco } = await enviar(PAGO, { assinatura: ATIVA });
    expect(assinatura(banco).proximo_vencimento).toBe('2027-03-10T00:00:00.000Z');
  });

  it('parcelas seguintes do plano parcelado não empurram o vencimento nem avisam de novo', async () => {
    const { corpo, banco } = await enviar(PAGO, {
      assinatura: { ...ATIVA, ciclo: 'anual', gateway_subscription_id: 'pay_p1' },
      cobranca: { id: 'pay_1', subscription: null, installment: 'ins_1', dueDate: '2027-02-10' },
    });
    expect(corpo).toMatchObject({ assinatura: 'parcela' });
    expect(assinatura(banco)).toMatchObject(ATIVA);
    expect(banco.tabelas.notificacoes).toEqual([]);
  });

  it('cancelada: a fatura que sobrou não gera inadimplência; paga, estende sem reativar', async () => {
    const cancelada = { status: 'cancelada', proximo_vencimento: '2026-12-20T00:00:00.000Z' };
    const vencida = await enviar(VENCIDA, { assinatura: cancelada, cobranca: { status: 'OVERDUE' } });
    expect(assinatura(vencida.banco)).toMatchObject(cancelada);
    const paga = await enviar(PAGO, { assinatura: cancelada });
    expect(assinatura(paga.banco)).toMatchObject({ status: 'cancelada', proximo_vencimento: '2027-01-10T00:00:00.000Z' });
  });

  it('segunda fatura vencida não adia o bloqueio já marcado', async () => {
    const { banco } = await enviar(VENCIDA, {
      assinatura: { status: 'inadimplente', bloqueio_em: '2026-01-05T00:00:00.000Z' },
      cobranca: { status: 'OVERDUE' },
    });
    expect(assinatura(banco).bloqueio_em).toBe('2026-01-05T00:00:00.000Z');
  });

  it('cobrança removida no Asaas sai das faturas em aberto', async () => {
    const { banco } = await enviar({ id: 'evt-d', event: 'PAYMENT_DELETED', payment: { id: 'pay_1' } }, { fatura: {}, cobranca: { status: 'PENDING', deleted: true } });
    expect(banco.tabelas.assinaturas_faturas[0].status).toBe('cancelado');
    expect(assinatura(banco).status).toBe('trial');
  });
});

describe('asaas-platform-webhook: contratação nova (P-03)', () => {
  const DA_NOVA = { subscription: 'sub_2' };

  it('paga: aplica no banco e só então encerra a recorrência anterior', async () => {
    const { corpo, banco } = await enviar(PAGO, { contratacao: {}, cobranca: DA_NOVA });
    expect(corpo).toMatchObject({ contratacao: 'aplicada' });
    expect(banco.rpcs[0]).toEqual({ nome: 'fn_contratacao_no_pagamento', args: { p_troca: 'ct-1', p_vencimento: '2026-12-10', p_valor: 99.9 } });
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_1');
    expect(banco.tabelas.assinaturas_faturas[0]).toMatchObject({ status: 'pago', conta_periodo: true });
    expect(banco.tabelas.notificacoes[0].mensagem).toContain('plano Completo');
  });

  it('falha ao aplicar: 500 e a fatura não fica paga, para o reenvio valer', async () => {
    const { res, banco } = await enviar(PAGO, { contratacao: {}, cobranca: DA_NOVA, erroContratacao: { message: 'falhou' } });
    expect(res.status).toBe(500);
    expect(banco.tabelas.assinaturas_faturas).toEqual([]);
    expect(asaas.cancelSubscription).not.toHaveBeenCalled();
  });

  it('vencida: a contratação cai, o cupom volta e a assinatura não muda', async () => {
    const { corpo, banco } = await enviar(
      { id: 'evt-9', event: 'PAYMENT_OVERDUE', payment: { id: 'pay_1' } },
      { contratacao: { cupom: { id: 'cup-1' } }, assinatura: { status: 'ativa' }, cobranca: { ...DA_NOVA, status: 'OVERDUE' } },
    );
    expect(corpo).toMatchObject({ contratacao: 'vencida' });
    expect(assinatura(banco)).toMatchObject({ status: 'ativa', plano_id: 'pl-1', gateway_subscription_id: 'sub_1' });
    expect(banco.tabelas.assinaturas_trocas[0].status).toBe('vencida');
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_2');
    expect(banco.rpcs.map((r) => r.nome)).toEqual(['fn_cupom_plataforma_devolver']);
  });

  it('a fatura da assinatura atual continua valendo enquanto a contratação aguarda', async () => {
    const { banco } = await enviar(PAGO, { contratacao: { gateway_payment_id: 'pay_2' } });
    expect(assinatura(banco)).toMatchObject({ status: 'ativa', plano_id: 'pl-1' });
    expect(banco.tabelas.assinaturas_trocas[0].status).toBe('aguardando');
  });
});

describe('asaas-platform-webhook: diferença da troca de plano', () => {
  it('paga com a troca aguardando: muda o valor no Asaas e aplica a troca, sem mexer no vencimento', async () => {
    const { corpo, banco } = await enviar(PAGO, { troca: {} });
    expect(corpo).toEqual({ ok: true, troca: 'aplicada' });
    expect(asaas.updateSubscriptionPlan).toHaveBeenCalledWith('sandbox', CHAVE, 'sub_1', {
      valor: 199.9,
      ciclo: 'mensal',
      atualizarPendentes: true,
    });
    expect(banco.rpcs).toContainEqual({
      nome: 'fn_troca_plano_no_pagamento',
      args: { p_clinica: CLINICA, p_payment_id: 'pay_1', p_vencimento: null },
    });
    expect(assinatura(banco).status).toBe('trial');
    expect(banco.tabelas.assinaturas_faturas).toEqual([]);
  });

  it('paga depois de cancelada: não aplica e avisa a clínica', async () => {
    const { corpo, banco } = await enviar(PAGO, { troca: { status: 'cancelada' } });
    expect(corpo).toEqual({ ok: true, troca: 'nao_aguardando' });
    expect(asaas.updateSubscriptionPlan).not.toHaveBeenCalled();
    expect(banco.rpcs).toEqual([]);
    expect(banco.tabelas.notificacoes[0].titulo).toBe('Pagamento de troca não aplicada');
  });

  it('vencida: cancela a cobrança e a troca não acontece', async () => {
    const { corpo, banco } = await enviar(PAGO, { troca: {}, cobranca: { status: 'OVERDUE' } });
    expect(corpo).toEqual({ ok: true, troca: 'vencida' });
    expect(asaas.cancelPayment).toHaveBeenCalledWith('sandbox', CHAVE, 'pay_1');
    expect(banco.tabelas.assinaturas_trocas[0].status).toBe('vencida');
    expect(assinatura(banco).status).toBe('trial');
  });
});
