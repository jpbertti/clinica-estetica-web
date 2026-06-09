// ============================================================================
// Edge Function: asaas-webhook
// ----------------------------------------------------------------------------
// Recebe os eventos de pagamento do Asaas e atualiza a transação + agendamento.
// PIX é assíncrono: quando o cliente paga, o Asaas chama esta URL e aqui
// marcamos o agendamento como pago.
//
// Configuração no painel do Asaas (Integrações → Webhooks):
//   URL:   https://<PROJECT_REF>.functions.supabase.co/asaas-webhook
//   Token: o mesmo valor do secret ASAAS_WEBHOOK_TOKEN (enviado no header
//          `asaas-access-token`).
//
// Secrets necessários:
//   ASAAS_WEBHOOK_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { markAppointmentPaid } from '../_shared/appointmentPayment.ts';

const PAID_EVENTS = ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'];
const FAIL_EVENTS = ['PAYMENT_OVERDUE', 'PAYMENT_DELETED', 'PAYMENT_REFUND_DENIED'];
const REFUND_EVENTS = ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED'];

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  const expected = Deno.env.get('ASAAS_WEBHOOK_TOKEN');
  const provided = req.headers.get('asaas-access-token');
  if (expected && provided !== expected) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const svc = createClient(SUPABASE_URL, SERVICE);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'invalid_json' }), { status: 400 });
  }

  const event: string = body?.event ?? '';
  const paymentId: string | undefined = body?.payment?.id;
  if (!paymentId) return new Response(JSON.stringify({ ok: true, skipped: 'no_payment' }), { status: 200 });

  // Localiza a transação pela referência do gateway.
  const { data: tx } = await svc
    .from('pagamentos_transacoes')
    .select('id, agendamento_id, metodo, tipo, parcelas, valor, desconto, status')
    .eq('provedor', 'asaas')
    .eq('gateway_payment_id', paymentId)
    .maybeSingle();
  if (!tx) return new Response(JSON.stringify({ ok: true, skipped: 'tx_not_found' }), { status: 200 });

  if (PAID_EVENTS.includes(event)) {
    if (tx.status !== 'confirmado') {
      await svc.from('pagamentos_transacoes').update({ status: 'confirmado' }).eq('id', tx.id);
      await markAppointmentPaid(svc, tx);
    }
  } else if (REFUND_EVENTS.includes(event)) {
    await svc.from('pagamentos_transacoes').update({ status: 'estornado' }).eq('id', tx.id);
  } else if (FAIL_EVENTS.includes(event)) {
    await svc.from('pagamentos_transacoes').update({ status: 'falhou' }).eq('id', tx.id);
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
