// ============================================================================
// Edge Function: asaas-webhook
// ----------------------------------------------------------------------------
// Recebe os eventos de pagamento da conta Asaas de CADA clínica e atualiza a
// transação + agendamento.
//
// O webhook é cadastrado automaticamente pela função payment-config quando o
// admin salva a chave de API:
//   URL:   <SUPABASE_URL>/functions/v1/asaas-webhook?c=<clinica_id>
//   Token: aleatório por clínica, guardado no Vault (header asaas-access-token)
//
// Regras de segurança:
//   1. Sem token válido da clínica → 401 (nunca processa sem token).
//   2. O corpo do evento não é confiável: a cobrança é reconsultada no Asaas
//      com a chave da clínica e só o status/valor de lá são usados.
//   3. Cada evento é processado uma vez (tabela asaas_webhook_eventos).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { markAppointmentPaid, markAppointmentRefunded } from '../_shared/appointmentPayment.ts';
import { valorRecebidoCobre } from '../_shared/pagamentoCliente.ts';
import {
  getPayment,
  isPaidStatus,
  isRefundStatus,
  safeEqual,
  type AsaasAmbiente,
} from '../_shared/asaas.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const clinicaId = new URL(req.url).searchParams.get('c') ?? '';
  if (!UUID_RE.test(clinicaId)) return json({ error: 'unauthorized' }, 401);

  const svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: seg } = await svc.rpc('pagamento_segredos', { p_clinica: clinicaId }).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const cfg = seg as any;
  if (!cfg?.webhook_token || !safeEqual(req.headers.get('asaas-access-token'), cfg.webhook_token)) {
    return json({ error: 'unauthorized' }, 401);
  }
  if (!cfg.chave_api) return json({ error: 'gateway_not_configured' }, 503);
  const ambiente = (cfg.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;

  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const event: string = String(body?.event ?? '');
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
    try {
      const pay = await getPayment(ambiente, cfg.chave_api, paymentId);
      status = pay.deleted ? 'DELETED' : String(pay.status ?? '');
      valor = Number(pay.value ?? 0);
    } catch (e) {
      // Cobrança removida no Asaas não é mais encontrada.
      if (event === 'PAYMENT_DELETED') status = 'DELETED';
      else throw e;
    }

    if (isPaidStatus(status)) {
      // No parcelado o Asaas avisa uma parcela por vez (item 2.14).
      if (!valorRecebidoCobre(valor, Number(tx.parcelas ?? 1), Number(tx.valor))) {
        console.warn('[asaas-webhook] valor menor que o esperado', { paymentId, valor, esperado: tx.valor });
        return json({ ok: true, skipped: 'valor_divergente' });
      }
      if (tx.status !== 'confirmado') {
        // Marca a transação e aplica no agendamento (só se ainda estiver ativo).
        await markAppointmentPaid(svc, tx.id);
      }
    } else if (isRefundStatus(status)) {
      // Desfaz o pagamento do agendamento, o caixa e os pontos.
      await markAppointmentRefunded(svc, tx.id);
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
});
