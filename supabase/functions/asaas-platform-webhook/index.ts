// ============================================================================
// Edge Function: asaas-platform-webhook
// ----------------------------------------------------------------------------
// Recebe os eventos da conta Asaas da PLATAFORMA (mensalidade das clínicas) e
// atualiza assinaturas_clinicas + assinaturas_faturas.
//   pago      → status 'ativa', próximo vencimento, libera acesso (clinicas.ativo)
//   vencido   → 'inadimplente' + bloqueio_em = hoje + 7 dias (carência)
//   estornado → fatura 'estornado'
//
// Config no Asaas (conta da plataforma): URL desta função + token =
//   secret ASAAS_PLATFORM_WEBHOOK_TOKEN (header asaas-access-token).
// Secrets: ASAAS_PLATFORM_WEBHOOK_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { BRL, brDate, notifyClinicAdmins } from '../_shared/notify.ts';

const PAID = ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'];
const OVERDUE = ['PAYMENT_OVERDUE'];
const REFUND = ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED'];
const GRACE_DAYS = 7;
const CYCLE_MONTHS: Record<string, number> = { mensal: 1, semestral: 6, anual: 12 };

function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  const expected = Deno.env.get('ASAAS_PLATFORM_WEBHOOK_TOKEN');
  if (expected && req.headers.get('asaas-access-token') !== expected) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }

  const svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  let body: any;
  try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: 'invalid_json' }), { status: 400 }); }

  const event: string = body?.event ?? '';
  const p = body?.payment;
  if (!p?.id) return new Response(JSON.stringify({ ok: true, skipped: 'no_payment' }), { status: 200 });

  // Clínica: externalReference (setado na assinatura) ou via gateway_subscription_id.
  let clinicaId: string | null = p.externalReference ?? null;
  if (!clinicaId && p.subscription) {
    const { data } = await svc.from('assinaturas_clinicas').select('clinica_id').eq('gateway_subscription_id', p.subscription).maybeSingle();
    clinicaId = data?.clinica_id ?? null;
  }
  if (!clinicaId) return new Response(JSON.stringify({ ok: true, skipped: 'clinic_not_found' }), { status: 200 });

  const faturaStatus = PAID.includes(event) ? 'pago' : OVERDUE.includes(event) ? 'vencido' : REFUND.includes(event) ? 'estornado' : 'pendente';

  // Espelha a fatura.
  await svc.from('assinaturas_faturas').upsert(
    {
      clinica_id: clinicaId,
      gateway_payment_id: p.id,
      valor: Number(p.value ?? 0),
      status: faturaStatus,
      vencimento: p.dueDate ?? null,
      pago_em: PAID.includes(event) ? new Date().toISOString() : null,
      url_fatura: p.invoiceUrl ?? p.bankSlipUrl ?? null,
    },
    { onConflict: 'gateway_payment_id' },
  );

  // Atualiza a assinatura + acesso da clínica conforme o evento.
  const { data: ass } = await svc.from('assinaturas_clinicas').select('ciclo').eq('clinica_id', clinicaId).maybeSingle();
  const meses = CYCLE_MONTHS[ass?.ciclo ?? 'mensal'] ?? 1;

  if (PAID.includes(event)) {
    const prox = p.dueDate ? addMonths(p.dueDate, meses) : null;
    await svc
      .from('assinaturas_clinicas')
      .update({
        status: 'ativa',
        valor_pago_ultimo: Number(p.value ?? 0),
        proximo_vencimento: prox,
        bloqueio_em: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq('clinica_id', clinicaId);
    await svc.from('clinicas').update({ ativo: true }).eq('id', clinicaId);
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Pagamento confirmado',
      mensagem: `Recebemos o pagamento de ${BRL(Number(p.value ?? 0))} da sua assinatura. Plano ativo${prox ? ` até ${brDate(prox)}` : ''}.`,
      tipo: 'pagamento',
    });
  } else if (OVERDUE.includes(event)) {
    const bloqueio = new Date();
    bloqueio.setUTCDate(bloqueio.getUTCDate() + GRACE_DAYS);
    await svc
      .from('assinaturas_clinicas')
      .update({ status: 'inadimplente', bloqueio_em: bloqueio.toISOString(), atualizado_em: new Date().toISOString() })
      .eq('clinica_id', clinicaId);
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Pagamento vencido',
      mensagem: `O pagamento da sua assinatura (${BRL(Number(p.value ?? 0))}) está vencido. Regularize para manter o acesso — bloqueio em ${brDate(bloqueio.toISOString())}.`,
      tipo: 'pagamento',
    });
  } else if (REFUND.includes(event)) {
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Pagamento estornado',
      mensagem: `O pagamento de ${BRL(Number(p.value ?? 0))} da sua assinatura foi estornado.`,
      tipo: 'pagamento',
    });
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
});
