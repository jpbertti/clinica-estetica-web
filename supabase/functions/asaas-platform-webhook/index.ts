// ============================================================================
// Edge Function: asaas-platform-webhook
// ----------------------------------------------------------------------------
// Recebe os eventos da conta Asaas da PLATAFORMA (mensalidade das clínicas) e
// atualiza assinaturas_clinicas + assinaturas_faturas.
//   pago      → status 'ativa', próximo vencimento, libera acesso (clinicas.ativo);
//               pago com cartão na fatura, guarda bandeira e 4 finais (item 2.14)
//   vencido   → 'inadimplente' + bloqueio_em = hoje + 7 dias (carência)
//   estornado → fatura 'estornado'; se era o pagamento do período atual, o
//               trigger fn_fatura_plataforma_estornada deixa inadimplente e a
//               clínica só consulta até pagar de novo (C16)
// Troca de plano (Fase 1, item 1.5):
//   - a cobrança da diferença de um upgrade (assinaturas_trocas) tem caminho
//     próprio: pago → muda o plano e o valor da recorrência; vencido → a troca
//     não acontece. Nunca mexe no vencimento nem no status da assinatura.
//   - troca agendada: aplicada quando a cobrança do período em que ela vale é paga.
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
import type { EventoAsaas, SupabaseClient } from '../_shared/tipos.ts';
import type { AsaasPayment } from '../_shared/asaas.ts';
import {
  cancelPayment,
  getPayment,
  isPaidStatus,
  isRefundStatus,
  safeEqual,
  updateSubscriptionPlan,
  type AsaasAmbiente,
  type Ciclo,
} from '../_shared/asaas.ts';
import { aplicarCupomNaCobranca, reaplicarCupomNasPendentes } from '../_shared/cupom.ts';
import { avisarFaturaNova, cartaoDaCobranca } from '../_shared/assinatura.ts';
import { avisarAdmins, linkApp } from '../_shared/email/servidor.ts';

/** O link só serve para o e-mail se for https. */
function linkHttps(url: string | null | undefined): string | null {
  return url && url.startsWith('https://') ? url : null;
}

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

  let body: EventoAsaas;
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

async function processar(svc: SupabaseClient, ambiente: AsaasAmbiente, apiKey: string, paymentId: string): Promise<Response> {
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

  // Cobrança da diferença de uma troca de plano: caminho próprio.
  const { data: troca } = await svc
    .from('assinaturas_trocas')
    .select('id, status, plano_id, ciclo, valor_ciclo')
    .eq('gateway_payment_id', p.id)
    .maybeSingle();
  if (troca) {
    return await processarTrocaDePlano(svc, ambiente, apiKey, clinicaId, p, troca, { isPaid, isOverdue, isRefund });
  }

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

  // A fatura é nova? (o e-mail de fatura só sai na primeira vez que ela chega)
  const { data: faturaAnterior } = await svc
    .from('assinaturas_faturas')
    .select('id')
    .eq('gateway_payment_id', p.id)
    .maybeSingle();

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

  // Troca agendada que começa neste período: aplica antes de calcular o
  // próximo vencimento (o período pago já é do ciclo novo).
  let trocaAplicada: { plano_id: string } | null = null;
  if (isPaid && p.subscription) {
    const { data: aplicada, error: trErr } = await svc.rpc('fn_troca_plano_no_pagamento', {
      p_clinica: clinicaId,
      p_payment_id: p.id,
      p_vencimento: p.dueDate ?? null,
    });
    if (trErr) throw trErr;
    trocaAplicada = aplicada ?? null;
  }

  // Atualiza a assinatura + acesso da clínica conforme o evento.
  const { data: ass } = await svc
    .from('assinaturas_clinicas')
    .select('ciclo, plano_id, gateway_subscription_id, card_last4')
    .eq('clinica_id', clinicaId)
    .maybeSingle();
  const meses = CYCLE_MONTHS[ass?.ciclo ?? 'mensal'] ?? 1;
  const linkFatura = linkHttps(p.invoiceUrl ?? p.bankSlipUrl) ?? linkApp('/admin/assinatura');

  // Fatura nova a pagar (5.1). No cartão já salvo a cobrança é automática: sem e-mail.
  if (!faturaAnterior && st === 'PENDING' && avisarFaturaNova(p.billingType, ass?.card_last4)) {
    const { data: plano } = ass?.plano_id
      ? await svc.from('planos_assinatura').select('nome').eq('id', ass.plano_id).maybeSingle()
      : { data: null };
    await avisarAdmins(svc, clinicaId, 'fatura_assinatura', `fatura:${p.id}`, (admin, clinica) => ({
      nome: admin.nome,
      clinica: clinica.nome,
      ...(plano?.nome ? { plano: plano.nome } : {}),
      valor: Number(p.value ?? 0),
      vencimento: String(p.dueDate ?? ''),
      linkFatura,
    }));
  }

  if (isPaid) {
    const prox = p.dueDate ? addMonths(p.dueDate, meses) : null;
    // Pago com cartão na fatura: o Asaas salvou esse cartão na assinatura (item 2.14).
    const cartao = cartaoDaCobranca(p, ass?.gateway_subscription_id ?? null);
    await svc
      .from('assinaturas_clinicas')
      .update({
        status: 'ativa',
        valor_pago_ultimo: Number(p.value ?? 0),
        proximo_vencimento: prox,
        bloqueio_em: null,
        ...(cartao ? { ...cartao, card_exp: null, forma_pagamento: 'cartao' } : {}),
        atualizado_em: new Date().toISOString(),
      })
      .eq('clinica_id', clinicaId);
    await svc.from('clinicas').update({ ativo: true }).eq('id', clinicaId);
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Pagamento confirmado',
      mensagem: `Recebemos o pagamento de ${BRL(Number(p.value ?? 0))} da sua assinatura. Plano ativo${prox ? ` até ${brDate(prox)}` : ''}.`,
      tipo: 'pagamento',
    });
    if (trocaAplicada) {
      const { data: novo } = await svc.from('planos_assinatura').select('nome').eq('id', trocaAplicada.plano_id).maybeSingle();
      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Novo plano em vigor',
        mensagem: `A troca agendada foi aplicada: a partir de agora a clínica está no plano ${novo?.nome ?? 'novo'}.`,
        tipo: 'assinatura',
        metadata: { evento: 'troca_plano_aplicada', planoId: trocaAplicada.plano_id },
      });
    }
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
    await avisarAdmins(svc, clinicaId, 'inadimplencia', `inadimplencia:${p.id}`, (admin, clinica) => ({
      nome: admin.nome,
      clinica: clinica.nome,
      valor: Number(p.value ?? 0),
      vencimento: String(p.dueDate ?? ''),
      bloqueioEm: bloqueio.toISOString().slice(0, 10),
      linkFatura,
    }));
  } else if (isRefund) {
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Pagamento estornado',
      mensagem: `O pagamento de ${BRL(Number(p.value ?? 0))} da sua assinatura foi estornado. Se era o pagamento do período atual, a clínica fica só para consulta até a assinatura ser regularizada.`,
      tipo: 'pagamento',
    });
  }

  return json({ ok: true, status: st });
}

// Cobrança da diferença de um upgrade (Fase 1, item 1.5).
async function processarTrocaDePlano(
  svc: SupabaseClient,
  ambiente: AsaasAmbiente,
  apiKey: string,
  clinicaId: string,
  p: AsaasPayment,
  troca: { id: string; status: string; plano_id: string; ciclo: string; valor_ciclo: number | string },
  ev: { isPaid: boolean; isOverdue: boolean; isRefund: boolean },
): Promise<Response> {
  const valor = Number(p.value ?? 0);
  const { data: plano } = await svc.from('planos_assinatura').select('nome').eq('id', troca.plano_id).maybeSingle();
  const nome = plano?.nome ?? 'novo';

  if (ev.isPaid) {
    if (troca.status !== 'aguardando') {
      // Pago depois de cancelada ou vencida (o cancelamento no Asaas falhou).
      console.warn('[asaas-platform-webhook] diferença paga de troca', troca.status, troca.id);
      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Pagamento de troca não aplicada',
        mensagem: `Recebemos ${BRL(valor)} da diferença de uma troca de plano que já tinha sido cancelada. Fale com o suporte para a devolução.`,
        tipo: 'pagamento',
      });
      return json({ ok: true, troca: 'nao_aguardando' });
    }
    // Primeiro o Asaas (se falhar, o evento é reprocessado), depois o banco.
    const valorCiclo = Number(troca.valor_ciclo);
    const { data: ass } = await svc
      .from('assinaturas_clinicas')
      .select('gateway_subscription_id')
      .eq('clinica_id', clinicaId)
      .maybeSingle();
    const subId: string | null = ass?.gateway_subscription_id ?? null;
    if (subId && !subId.startsWith('pay_')) {
      await updateSubscriptionPlan(ambiente, apiKey, subId, {
        valor: valorCiclo,
        ciclo: troca.ciclo as Ciclo,
        atualizarPendentes: true,
      });
    }
    const { error } = await svc.rpc('fn_troca_plano_no_pagamento', {
      p_clinica: clinicaId,
      p_payment_id: p.id,
      p_vencimento: null,
    });
    if (error) throw error;
    if (subId && !subId.startsWith('pay_')) {
      await reaplicarCupomNasPendentes(svc, ambiente, apiKey, { clinicaId, subscriptionId: subId, valorCheio: valorCiclo });
    }
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Plano alterado',
      mensagem: `Recebemos ${BRL(valor)} da diferença. A clínica já está no plano ${nome}; o valor de ${BRL(valorCiclo)}/ciclo vale a partir da próxima cobrança.`,
      tipo: 'assinatura',
      metadata: { evento: 'troca_plano_aplicada', planoId: troca.plano_id },
    });
    return json({ ok: true, troca: 'aplicada' });
  }

  if (ev.isOverdue) {
    if (troca.status === 'aguardando') {
      await cancelPayment(ambiente, apiKey, p.id).catch(() => {});
      await svc.from('assinaturas_trocas').update({ status: 'vencida' }).eq('id', troca.id).eq('status', 'aguardando');
      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Troca de plano não concluída',
        mensagem: `A diferença para o plano ${nome} venceu sem pagamento. A clínica continua no plano atual; peça a troca de novo quando quiser.`,
        tipo: 'assinatura',
      });
    }
    return json({ ok: true, troca: 'vencida' });
  }

  if (ev.isRefund) {
    await notifyClinicAdmins(svc, clinicaId, {
      titulo: 'Diferença da troca estornada',
      mensagem: `O pagamento de ${BRL(valor)} da diferença para o plano ${nome} foi estornado.`,
      tipo: 'pagamento',
    });
  }
  return json({ ok: true, troca: 'ignorado' });
}
