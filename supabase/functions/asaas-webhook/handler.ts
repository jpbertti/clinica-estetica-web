// ============================================================================
// asaas-webhook: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga o Supabase e o Asaas de verdade e chama processarWebhook. Os
// testes (src/edge/asaasWebhook.test.ts) chamam com dependências falsas.
// Regras de segurança em index.ts.
// ============================================================================
import type * as Asaas from '../_shared/asaas.ts';
import type { AsaasAmbiente } from '../_shared/asaas.ts';
import { avisarClinica, markAppointmentPaid, markAppointmentRefunded, markPartialRefund } from '../_shared/appointmentPayment.ts';
import { valorRecebidoCobre } from '../_shared/pagamentoCliente.ts';
import { isChargebackStatus, isPaidStatus, isRefundStatus, safeEqual, valorEstornado } from '../_shared/asaas.ts';
import { aplicarNota } from '../_shared/nfse.ts';
import type { PedidoEmail } from '../_shared/email/enviar.ts';
import { pedidoRecibo } from '../_shared/email/recibo.ts';
import type { EventoAsaas, SegredosPagamento, SupabaseClient } from '../_shared/tipos.ts';

/** O que a função usa de fora. */
export type DepsWebhook = {
  /** Cliente Supabase com a service role. */
  svc: SupabaseClient;
  /** Consulta da cobrança no Asaas (a de _shared/asaas.ts). */
  getPayment: typeof Asaas.getPayment;
  /** Consulta da nota fiscal no Asaas (item 5.2). */
  getInvoice: typeof Asaas.consultarNota;
  /** Envia um e-mail (item 5.1); sem ele, nenhum recibo sai. Nunca deve lançar. */
  avisar?: (pedido: PedidoEmail) => Promise<unknown>;
  /** Relógio (os testes fixam a data). */
  agora?: () => Date;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function processarWebhook(req: Request, deps: DepsWebhook): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const clinicaId = new URL(req.url).searchParams.get('c') ?? '';
  if (!UUID_RE.test(clinicaId)) return json({ error: 'unauthorized' }, 401);

  const { svc } = deps;

  const { data: seg } = await svc.rpc('pagamento_segredos', { p_clinica: clinicaId }).maybeSingle();
  const cfg = seg as SegredosPagamento | null;
  if (!cfg?.webhook_token || !safeEqual(req.headers.get('asaas-access-token'), cfg.webhook_token)) {
    return json({ error: 'unauthorized' }, 401);
  }
  if (!cfg.chave_api) return json({ error: 'gateway_not_configured' }, 503);
  const ambiente = (cfg.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;

  let body: EventoAsaas;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const event: string = String(body?.event ?? '');
  if (event.startsWith('INVOICE_')) return await tratarNota(body, event, clinicaId, ambiente, cfg.chave_api, deps);

  const paymentId: string | undefined = body?.payment?.id;
  if (!paymentId) return json({ ok: true, skipped: 'no_payment' });

  // Idempotência: o mesmo evento (reenvio do Asaas) só é processado uma vez.
  const eventoId = String(body?.id ?? `${event}:${paymentId}:${body?.payment?.status ?? ''}`);
  const { error: dupErr } = await svc.from('asaas_webhook_eventos').insert({
    evento_id: `c:${eventoId}`,
    origem: 'clinica',
    clinica_id: clinicaId,
    evento: event,
    payment_id: paymentId,
  });
  if (dupErr) {
    if (dupErr.code === '23505') return json({ ok: true, duplicate: true });
    return json({ error: 'db_error' }, 500);
  }

  try {
    const { data: tx } = await svc
      .from('pagamentos_transacoes')
      .select('id, agendamento_id, metodo, tipo, parcelas, valor, status')
      .eq('provedor', 'asaas')
      .eq('clinica_id', clinicaId)
      .eq('gateway_payment_id', paymentId)
      .maybeSingle();
    if (!tx) return json({ ok: true, skipped: 'tx_not_found' });

    // Fonte da verdade: a cobrança no Asaas, não o corpo recebido.
    let status: string;
    let valor = 0;
    let estornado = 0;
    try {
      const pay = await deps.getPayment(ambiente, cfg.chave_api, paymentId);
      status = pay.deleted ? 'DELETED' : String(pay.status ?? '');
      valor = Number(pay.value ?? 0);
      estornado = valorEstornado(pay);
    } catch (e) {
      // Cobrança removida no Asaas não é mais encontrada.
      if (event === 'PAYMENT_DELETED') status = 'DELETED';
      else throw e;
    }

    if (isPaidStatus(status)) {
      // No parcelado o Asaas avisa uma parcela por vez (item 2.14).
      if (!valorRecebidoCobre(valor, Number(tx.parcelas ?? 1), Number(tx.valor))) {
        console.warn('[asaas-webhook] valor menor que o esperado', { paymentId, valor, esperado: tx.valor });
        await avisarClinica(svc, tx.id, 'valor_divergente', valor);
        return json({ ok: true, skipped: 'valor_divergente' });
      }
      if (tx.status !== 'confirmado') {
        // Marca a transação e aplica no agendamento (só se ainda estiver ativo).
        // Segundo pagamento do mesmo atendimento: fica para devolver, sem recibo.
        if (await markAppointmentPaid(svc, tx.id)) await enviarRecibo(deps, tx.id);
      }
      // Continua paga no Asaas, mas parte já voltou.
      if (estornado > 0) await markPartialRefund(svc, tx.id, estornado);
      if (event === 'PAYMENT_REFUND_DENIED') await avisarClinica(svc, tx.id, 'estorno_negado');
    } else if (isRefundStatus(status)) {
      // Desfaz o pagamento do agendamento, o caixa e os pontos.
      await markAppointmentRefunded(svc, tx.id);
    } else if (isChargebackStatus(status)) {
      // Só sai do caixa se a contestação for aceita (chega como REFUNDED).
      await avisarClinica(svc, tx.id, 'contestacao');
    } else if (status === 'OVERDUE' || status === 'DELETED') {
      if (tx.status !== 'confirmado') {
        await svc.from('pagamentos_transacoes').update({ status: 'falhou' }).eq('id', tx.id);
      }
    }

    return json({ ok: true, status });
  } catch (e) {
    // Libera o evento para o Asaas reenviar.
    await svc.from('asaas_webhook_eventos').delete().eq('evento_id', `c:${eventoId}`);
    console.error('[asaas-webhook] erro', e);
    return json({ error: 'processing_failed' }, 500);
  }
}

/**
 * Recibo por e-mail para a cliente (item 5.1). Só na primeira confirmação; erro
 * aqui não devolve 500 (o Asaas reenviaria e o pagamento já está gravado).
 */
async function enviarRecibo(deps: DepsWebhook, txId: string): Promise<void> {
  if (!deps.avisar) return;
  try {
    const pedido = await pedidoRecibo(deps.svc, txId, (deps.agora ?? (() => new Date()))());
    if (pedido) await deps.avisar(pedido);
  } catch (e) {
    console.error('[asaas-webhook] recibo', e instanceof Error ? e.message : String(e));
  }
}

/**
 * Aviso de nota fiscal (item 5.2): a prefeitura respondeu. Como no pagamento,
 * o corpo não é confiável: a nota é reconsultada no Asaas.
 */
async function tratarNota(
  body: EventoAsaas,
  event: string,
  clinicaId: string,
  ambiente: AsaasAmbiente,
  chave: string,
  deps: DepsWebhook,
): Promise<Response> {
  const { svc } = deps;
  const invoiceId: string | undefined = body?.invoice?.id;
  if (!invoiceId) return json({ ok: true, skipped: 'no_invoice' });

  const eventoId = String(body?.id ?? `${event}:${invoiceId}:${body?.invoice?.status ?? ''}`);
  const { error: dupErr } = await svc.from('asaas_webhook_eventos').insert({
    evento_id: `c:${eventoId}`,
    origem: 'clinica',
    clinica_id: clinicaId,
    evento: event,
    payment_id: invoiceId,
  });
  if (dupErr) {
    if (dupErr.code === '23505') return json({ ok: true, duplicate: true });
    return json({ error: 'db_error' }, 500);
  }

  try {
    const { data: nota } = await svc
      .from('nfse_notas')
      .select('id')
      .eq('clinica_id', clinicaId)
      .eq('externo_id', invoiceId)
      .maybeSingle();
    if (!nota) return json({ ok: true, skipped: 'nota_not_found' });

    const inv = await deps.getInvoice(ambiente, chave, invoiceId);
    await aplicarNota(svc, nota.id, inv);
    return json({ ok: true, status: inv.status });
  } catch (e) {
    await svc.from('asaas_webhook_eventos').delete().eq('evento_id', `c:${eventoId}`);
    console.error('[asaas-webhook] nota', e);
    return json({ error: 'processing_failed' }, 500);
  }
}
