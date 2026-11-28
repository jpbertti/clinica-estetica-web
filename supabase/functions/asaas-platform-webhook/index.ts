// ============================================================================
// Edge Function: asaas-platform-webhook
// ----------------------------------------------------------------------------
// Recebe os eventos da conta Asaas da PLATAFORMA (mensalidade das clínicas) e
// atualiza assinaturas_clinicas + assinaturas_faturas.
//   pago      → status 'ativa', próximo vencimento, libera acesso (clinicas.ativo)
//   vencido   → 'inadimplente' + bloqueio_em = hoje + 7 dias (carência)
//   estornado → fatura 'estornado'; se era o pagamento do período atual, o
//               trigger fn_fatura_plataforma_estornada deixa inadimplente e a
//               clínica só consulta até pagar de novo (C16)
//
// Config no Asaas (conta da plataforma): URL desta função + token =
//   secret ASAAS_PLATFORM_WEBHOOK_TOKEN (header asaas-access-token).
// Segurança: token obrigatório; a cobrança é reconsultada no Asaas (o corpo do
// evento não é confiável); cada evento é processado uma vez.
// Secrets: ASAAS_PLATFORM_WEBHOOK_TOKEN, ASAAS_PLATFORM_API_KEY,
//   ASAAS_PLATFORM_AMBIENTE, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { BRL, brDate, notifyClinicAdmins } from '../_shared/notify.ts';
import { getPayment, isPaidStatus, isRefundStatus, safeEqual, type AsaasAmbiente } from '../_shared/asaas.ts';
import { aplicarCupomNaCobranca } from '../_shared/cupom.ts';

const GRACE_DAYS = 7;
const CYCLE_MONTHS: Record<string, number> = { mensal: 1, semestral: 6, anual: 12 };

function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // Sem token configurado ou token errado → nunca processa.
  const expected = Deno.env.get('ASAAS_PLATFORM_WEBHOOK_TOKEN');
  if (!expected || !safeEqual(req.headers.get('asaas-access-token'), expected)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const apiKey = Deno.env.get('ASAAS_PLATFORM_API_KEY');
  if (!apiKey) return json({ error: 'gateway_not_configured' }, 503);
  const ambiente = (Deno.env.get('ASAAS_PLATFORM_AMBIENTE') === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;

  const svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'invalid_json' }, 400); }

  const event: string = String(body?.event ?? '');
  const paymentId: string | undefined = body?.payment?.id;
  if (!paymentId) return json({ ok: true, skipped: 'no_payment' });

  // Idempotência: cada evento do Asaas é processado uma vez.
  const eventoId = `p:${String(body?.id ?? `${event}:${paymentId}:${body?.payment?.status ?? ''}`)}`;
  const { error: dupErr } = await svc.from('asaas_webhook_eventos').insert({
    evento_id: eventoId, origem: 'plataforma', evento: event, payment_id: paymentId,
  });
  if (dupErr) {
    if (dupErr.code === '23505') return json({ ok: true, duplicate: true });
    return json({ error: 'db_error' }, 500);
  }

  try {
    return await processar(svc, ambiente, apiKey, paymentId);
  } catch (e) {
    await svc.from('asaas_webhook_eventos').delete().eq('evento_id', eventoId);
    console.error('[asaas-platform-webhook] erro', e);
    return json({ error: 'processing_failed' }, 500);
  }
});

// deno-lint-ignore no-explicit-any
async function processar(svc: any, ambiente: AsaasAmbiente, apiKey: string, paymentId: string): Promise<Response> {
  // Fonte da verdade: a cobrança reconsultada no Asaas, não o corpo recebido.
  const p = await getPayment(ambiente, apiKey, paymentId);
  const st = String(p.status ?? '');
  const isPaid = isPaidStatus(st);
  const isOverdue = st === 'OVERDUE';
  const isRefund = isRefundStatus(st);

  // Clínica: externalReference (setado na assinatura) ou via gateway_subscription_id.
  let clinicaId: string | null = p.externalReference ?? null;
  if (!clinicaId && p.subscription) {
    const { data } = await svc.from('assinaturas_clinicas').select('clinica_id').eq('gateway_subscription_id', p.subscription).maybeSingle();
    clinicaId = data?.clinica_id ?? null;
  }
  if (!clinicaId) return json({ ok: true, skipped: 'clinic_not_found' });

  const faturaStatus = isPaid ? 'pago' : isOverdue ? 'vencido' : isRefund ? 'estornado' : 'pendente';

  // Cobrança nova da recorrência: aplica o cupom da clínica, se ainda houver
  // cobranças com desconto (a reserva em cupons_aplicacoes evita descontar duas vezes).
  if (st === 'PENDING' && p.subscription) {
    const { data: assSub } = await svc
      .from('assinaturas_clinicas')
      .select('gateway_subscription_id')
      .eq('clinica_id', clinicaId)
      .maybeSingle();
    if (assSub?.gateway_subscription_id === p.subscription) {
      const novo = await aplicarCupomNaCobranca(svc, ambiente, apiKey, {
        clinicaId,
        paymentId: p.id,
        valorAtual: Number(p.value ?? 0),
      });
      if (novo != null) p.value = novo;
    }
  }

  // Espelha a fatura.
  await svc.from('assinaturas_faturas').upsert(
    {
      clinica_id: clinicaId,
      gateway_payment_id: p.id,
      valor: Number(p.value ?? 0),
      status: faturaStatus,
      vencimento: p.dueDate ?? null,
      pago_em: isPaid ? new Date().toISOString() : null,
      url_fatura: p.invoiceUrl ?? p.bankSlipUrl ?? null,
    },
    { onConflict: 'gateway_payment_id' },
  );

  // Atualiza a assinatura + acesso da clínica conforme o evento.
  const { data: ass } = await svc.from('assinaturas_clinicas').select('ciclo').eq('clinica_id', clinicaId).maybeSingle();
  const meses = CYCLE_MONTHS[ass?.ciclo ?? 'mensal'] ?? 1;

  if (isPaid) {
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
  } else if (isOverdue) {
    const bloqueio = new Date();
    bloqueio.setUTCDate(bloqueio.getUTCDate() + GRACE_DAYS);
    await svc
      .from('assinaturas_clinicas')
      .update({ status: 'inadimplente', bloqueio_em: bloqueio.toISOString(), atualizado_em: new Date().toISOString() })
      .eq('clinica_id', clinicaId);
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Pagamento vencido',
      mensagem: `O pagamento da sua assinatura (${BRL(Number(p.value ?? 0))}) está vencido. Regularize para manter o acesso. O bloqueio acontece em ${brDate(bloqueio.toISOString())}.`,
      tipo: 'pagamento',
    });
  } else if (isRefund) {
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Pagamento estornado',
      mensagem: `O pagamento de ${BRL(Number(p.value ?? 0))} da sua assinatura foi estornado. Se era o pagamento do período atual, a clínica fica só para consulta até a assinatura ser regularizada.`,
      tipo: 'pagamento',
    });
  }

  return json({ ok: true, status: st });
}
