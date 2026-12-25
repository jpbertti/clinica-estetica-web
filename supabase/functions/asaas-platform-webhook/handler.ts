// ============================================================================
// asaas-platform-webhook: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga o Supabase, o Asaas e o e-mail de verdade e chama
// processarWebhookPlataforma. Os testes (src/edge/asaasPlatformWebhook.test.ts)
// chamam com dependências falsas. O que cada evento faz está em index.ts.
// ============================================================================
import type * as Asaas from '../_shared/asaas.ts';
import type { AsaasAmbiente, AsaasPayment, Ciclo } from '../_shared/asaas.ts';
import { isEstornoEmAndamento, isPaidStatus, isRefundStatus, safeEqual } from '../_shared/asaas.ts';
import type * as Cupom from '../_shared/cupom.ts';
import { BRL, brDate, notifyClinicAdmins } from '../_shared/notify.ts';
import type { EventoAsaas, SupabaseClient } from '../_shared/tipos.ts';
import {
  AVISO_COBRANCA_ANTIGA,
  avisarFaturaNova,
  cartaoDaCobranca,
  cobrancaDaAssinatura,
  encerrarNoGateway,
} from '../_shared/assinatura.ts';
import type { ClinicaEmail, Destinatario } from '../_shared/email/destinatarios.ts';
import type { DadosModelo, Modelo } from '../_shared/email/modelos.ts';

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

/** O que a função usa de fora: index.ts liga o de verdade, os testes ligam falsos. */
export type DepsPlataforma = {
  /** Cliente Supabase com a service role. */
  svc: SupabaseClient;
  /** Secret ASAAS_PLATFORM_WEBHOOK_TOKEN; sem ele, nada é processado. */
  tokenEsperado: string | undefined;
  /** Secret ASAAS_PLATFORM_API_KEY (conta Asaas da plataforma). */
  apiKey: string | undefined;
  ambiente: AsaasAmbiente;
  asaas: Pick<typeof Asaas, 'getPayment' | 'cancelPayment' | 'cancelSubscription' | 'updateSubscriptionPlan'>;
  cupom: Pick<typeof Cupom, 'aplicarCupomNaCobranca' | 'reaplicarCupomNasPendentes'>;
  /**
   * E-mail aos admins da clínica: avisarAdmins de _shared/email/servidor.ts
   * (que lê o Deno.env, por isso só o formato vem para cá). Nunca lança.
   */
  avisarAdmins: <M extends Modelo>(
    svc: SupabaseClient,
    clinicaId: string,
    modelo: M,
    chave: string,
    dados: (admin: Destinatario, clinica: ClinicaEmail) => DadosModelo[M],
  ) => Promise<void>;
  /** Link do app (linkApp de _shared/email/servidor.ts). */
  linkApp: (caminho: string) => string;
};

export async function processarWebhookPlataforma(req: Request, deps: DepsPlataforma): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // Sem token configurado ou token errado → nunca processa.
  const expected = deps.tokenEsperado;
  if (!expected || !safeEqual(req.headers.get('asaas-access-token'), expected)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const apiKey = deps.apiKey;
  if (!apiKey) return json({ error: 'gateway_not_configured' }, 503);
  const { svc } = deps;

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
    return await processar(deps, apiKey, paymentId);
  } catch (e) {
    await svc.from('asaas_webhook_eventos').delete().eq('evento_id', eventoId);
    console.error('[asaas-platform-webhook] erro', e);
    return json({ error: 'processing_failed' }, 500);
  }
}

async function processar(deps: DepsPlataforma, apiKey: string, paymentId: string): Promise<Response> {
  const { svc, ambiente, asaas, cupom, avisarAdmins, linkApp } = deps;
  // Fonte da verdade: a cobrança reconsultada no Asaas, não o corpo recebido.
  const p = await asaas.getPayment(ambiente, apiKey, paymentId);
  const st = String(p.status ?? '');
  const isPaid = isPaidStatus(st);
  const isOverdue = st === 'OVERDUE';
  const isRefund = isRefundStatus(st);
  // Pedido de estorno ou contestação em aberto (P-12): fatura e assinatura ficam
  // como estão até o Asaas concluir, e aí chega outro aviso.
  if (isEstornoEmAndamento(st)) return json({ ok: true, status: st, em_andamento: true });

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
    .select('id, tipo, status, plano_id, ciclo, valor_ciclo')
    .eq('gateway_payment_id', p.id)
    .maybeSingle();
  if (troca && troca.tipo !== 'contratacao') {
    return await processarTrocaDePlano(deps, apiKey, clinicaId, p, troca, { isPaid, isOverdue, isRefund });
  }

  // De qual assinatura é a cobrança (P-04)? Só a atual muda o período e o
  // status; a que aguarda pagamento tem caminho próprio; o resto só é espelhado.
  const { data: ass } = await svc
    .from('assinaturas_clinicas')
    .select('status, ciclo, plano_id, gateway_subscription_id, card_last4, proximo_vencimento, bloqueio_em')
    .eq('clinica_id', clinicaId)
    .maybeSingle();
  const assinaturaAtual: string | null = ass?.gateway_subscription_id ?? null;
  const { data: contratacao } = await svc
    .from('assinaturas_trocas')
    .select('id, plano_id, ciclo, gateway_subscription_id, cupom')
    .eq('clinica_id', clinicaId)
    .eq('tipo', 'contratacao')
    .eq('status', 'aguardando')
    .maybeSingle();
  const daContratacao = cobrancaDaAssinatura(p, contratacao?.gateway_subscription_id);
  // Sem vínculo no Asaas (assinatura liberada à mão), a cobrança da clínica vale.
  const daAtual = !daContratacao && (!assinaturaAtual || cobrancaDaAssinatura(p, assinaturaAtual));
  const contaPeriodo = daAtual || daContratacao;
  // Parcela 2 em diante do plano parcelado: o período já veio com a 1ª.
  const parcelaSeguinte = !contaPeriodo && !!p.installment && !p.subscription;

  const { data: faturaAnterior } = await svc
    .from('assinaturas_faturas')
    .select('id, status')
    .eq('gateway_payment_id', p.id)
    .maybeSingle();

  // Removida no Asaas sem pagamento: sai das faturas em aberto.
  if (p.deleted && !isPaid && !isRefund) {
    if (faturaAnterior) {
      await svc.from('assinaturas_faturas').update({ status: 'cancelado' }).eq('id', faturaAnterior.id).in('status', ['pendente', 'vencido']);
    }
    return json({ ok: true, status: 'DELETED' });
  }

  // O mesmo pagamento avisa mais de uma vez (no cartão, CONFIRMED e, um mês
  // depois, RECEIVED). Já tratado: não mexe no período, no status nem avisa.
  if (isPaid && faturaAnterior?.status === 'pago') {
    return json({ ok: true, status: st, repetido: true });
  }

  // Cobrança nova da recorrência: aplica o cupom da clínica, se ainda houver
  // cobranças com desconto (a reserva em cupons_aplicacoes evita descontar duas vezes).
  if (st === 'PENDING' && p.subscription && p.subscription === assinaturaAtual) {
    const novo = await cupom.aplicarCupomNaCobranca(svc, ambiente, apiKey, {
      clinicaId,
      paymentId: p.id,
      valorAtual: Number(p.value ?? 0),
    });
    if (novo != null) p.value = novo;
  }

  // Espelha a fatura. A paga só é gravada depois de valer na assinatura: se
  // algo falhar antes, o reenvio do Asaas não é tomado por repetido.
  const espelharFatura = async () => {
    const { error } = await svc.from('assinaturas_faturas').upsert(
      {
        clinica_id: clinicaId,
        gateway_payment_id: p.id,
        valor: Number(p.value ?? 0),
        // Vencida sem ser do período atual: não é dívida, a clínica não deve nada por ela.
        status: isPaid ? 'pago' : isOverdue ? (daAtual ? 'vencido' : 'cancelado') : isRefund ? 'estornado' : 'pendente',
        vencimento: p.dueDate ?? null,
        // No estorno, a data do pagamento fica: ela diz se era o período atual.
        ...(isPaid ? { pago_em: new Date().toISOString() } : isRefund ? {} : { pago_em: null }),
        url_fatura: p.invoiceUrl ?? p.bankSlipUrl ?? null,
        conta_periodo: contaPeriodo,
      },
      { onConflict: 'gateway_payment_id' },
    );
    if (error) throw error;
  };
  if (!isPaid) await espelharFatura();

  if (daContratacao && contratacao) {
    if (isPaid) return await aplicarContratacao(deps, apiKey, clinicaId, p, contratacao, espelharFatura);
    if (isOverdue) return await vencerContratacao(deps, apiKey, clinicaId, contratacao);
  }

  // Cobrança de uma assinatura que não vale mais.
  if (!contaPeriodo && (isPaid || isOverdue || isRefund)) {
    if (isPaid) {
      await espelharFatura();
      if (!parcelaSeguinte) {
        await notifyClinicAdmins(svc, clinicaId, {
          titulo: 'Pagamento de uma cobrança antiga',
          mensagem: `Recebemos ${BRL(Number(p.value ?? 0))} de uma cobrança que não é da assinatura atual. O plano e o vencimento não mudaram. Fale com o suporte para a devolução.`,
          tipo: 'pagamento',
        });
      }
    }
    return json({ ok: true, status: st, assinatura: parcelaSeguinte ? 'parcela' : 'antiga' });
  }

  // Troca agendada que começa neste período: aplica antes de calcular o
  // próximo vencimento (o período pago já é do ciclo novo).
  let trocaAplicada: { plano_id: string; ciclo?: string } | null = null;
  if (isPaid && p.subscription) {
    const { data: aplicada, error: trErr } = await svc.rpc('fn_troca_plano_no_pagamento', {
      p_clinica: clinicaId,
      p_payment_id: p.id,
      p_vencimento: p.dueDate ?? null,
    });
    if (trErr) throw trErr;
    trocaAplicada = aplicada ?? null;
  }

  const meses = CYCLE_MONTHS[trocaAplicada?.ciclo ?? ass?.ciclo ?? 'mensal'] ?? 1;
  const linkFatura = linkHttps(p.invoiceUrl ?? p.bankSlipUrl) ?? linkApp('/admin/assinatura');

  // Fatura nova a pagar (5.1). No cartão já salvo a cobrança é automática: sem e-mail.
  if (!faturaAnterior && !parcelaSeguinte && st === 'PENDING' && avisarFaturaNova(p.billingType, ass?.card_last4)) {
    const planoDaFatura = daContratacao ? contratacao?.plano_id : ass?.plano_id;
    const { data: plano } = planoDaFatura
      ? await svc.from('planos_assinatura').select('nome').eq('id', planoDaFatura).maybeSingle()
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
    // O vencimento nunca volta: o pagamento de um mês já coberto não encurta o período.
    const calculado = p.dueDate ? addMonths(p.dueDate, meses) : null;
    const salvo = ass?.proximo_vencimento ? new Date(ass.proximo_vencimento).toISOString() : null;
    const prox = calculado && salvo ? (calculado > salvo ? calculado : salvo) : (calculado ?? salvo);
    // Cancelada: quem paga uma fatura que sobrou usa o período pago, mas a
    // assinatura continua cancelada (a recorrência não existe mais).
    const cancelada = ass?.status === 'cancelada';
    // Pago com cartão na fatura: o Asaas salvou esse cartão na assinatura (item 2.14).
    const cartao = cartaoDaCobranca(p, assinaturaAtual);
    const { error: assErr } = await svc
      .from('assinaturas_clinicas')
      .update({
        ...(cancelada ? {} : { status: 'ativa', bloqueio_em: null }),
        valor_pago_ultimo: Number(p.value ?? 0),
        proximo_vencimento: prox,
        ...(cartao ? { ...cartao, card_exp: null, forma_pagamento: 'cartao' } : {}),
        atualizado_em: new Date().toISOString(),
      })
      .eq('clinica_id', clinicaId);
    if (assErr) throw assErr;
    if (!cancelada || (prox && new Date(prox).getTime() > Date.now())) {
      const { error: cliErr } = await svc.from('clinicas').update({ ativo: true }).eq('id', clinicaId);
      if (cliErr) throw cliErr;
    }
    await espelharFatura();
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
  } else if (isOverdue && ass?.status === 'cancelada') {
    // Fatura que sobrou de uma assinatura cancelada: o acesso segue até o fim
    // do período pago, sem cobrança nem carência nova.
    return json({ ok: true, status: st, assinatura: 'cancelada' });
  } else if (isOverdue) {
    // Já inadimplente: outra fatura vencida não adia o bloqueio marcado.
    let bloqueio = new Date();
    bloqueio.setUTCDate(bloqueio.getUTCDate() + GRACE_DAYS);
    if (ass?.status === 'inadimplente' && ass.bloqueio_em && new Date(ass.bloqueio_em) < bloqueio) {
      bloqueio = new Date(ass.bloqueio_em);
    }
    const { error: vencErr } = await svc
      .from('assinaturas_clinicas')
      .update({ status: 'inadimplente', bloqueio_em: bloqueio.toISOString(), atualizado_em: new Date().toISOString() })
      .eq('clinica_id', clinicaId);
    if (vencErr) throw vencErr;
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

type Contratacao = { id: string; plano_id: string; ciclo: string; gateway_subscription_id: string; cupom: { id: string } | null };

// 1ª cobrança de uma contratação paga: só agora o plano, o ciclo, a forma e o
// vencimento mudam (P-03). A recorrência de antes é encerrada no Asaas.
async function aplicarContratacao(
  deps: DepsPlataforma,
  apiKey: string,
  clinicaId: string,
  p: AsaasPayment,
  contratacao: Contratacao,
  espelharFatura: () => Promise<void>,
): Promise<Response> {
  const { svc, ambiente, asaas } = deps;
  const valor = Number(p.value ?? 0);
  const { data: r, error } = await svc.rpc('fn_contratacao_no_pagamento', {
    p_troca: contratacao.id,
    p_vencimento: p.dueDate ?? null,
    p_valor: valor,
  });
  if (error) throw error;
  // Outro aviso do mesmo pagamento aplicou no meio do caminho.
  if (!r) return json({ ok: true, contratacao: 'ja_aplicada' });
  await espelharFatura();

  const cartao = cartaoDaCobranca(p, contratacao.gateway_subscription_id);
  if (cartao) {
    await svc.from('assinaturas_clinicas').update({ ...cartao, card_exp: null }).eq('clinica_id', clinicaId);
  }

  const { data: plano } = await svc.from('planos_assinatura').select('nome').eq('id', contratacao.plano_id).maybeSingle();
  await notifyClinicAdmins(svc, clinicaId, {
    titulo: 'Pagamento confirmado',
    mensagem: `Recebemos o pagamento de ${BRL(valor)}. A clínica está no plano ${plano?.nome ?? 'novo'} até ${brDate(r.proximo_vencimento)}.`,
    tipo: 'pagamento',
    metadata: { evento: 'contratacao_aplicada', planoId: contratacao.plano_id },
  });

  // Cancelada antes: a recorrência antiga já tinha sido encerrada.
  const anterior: string | null = r.gateway_anterior ?? null;
  if (anterior && anterior !== contratacao.gateway_subscription_id) {
    const encerrou = await encerrarNoGateway(asaas, ambiente, apiKey, anterior);
    if (!encerrou && r.status_anterior !== 'cancelada') await notifyClinicAdmins(svc, clinicaId, AVISO_COBRANCA_ANTIGA);
  }
  return json({ ok: true, contratacao: 'aplicada' });
}

// Contratação que venceu sem pagamento: deixa de valer e a clínica continua
// exatamente como estava.
async function vencerContratacao(
  deps: DepsPlataforma,
  apiKey: string,
  clinicaId: string,
  contratacao: Contratacao,
): Promise<Response> {
  const { svc, ambiente, asaas } = deps;
  const { error } = await svc.from('assinaturas_trocas').update({ status: 'vencida' }).eq('id', contratacao.id).eq('status', 'aguardando');
  if (error) throw error;
  await encerrarNoGateway(asaas, ambiente, apiKey, contratacao.gateway_subscription_id);
  if (contratacao.cupom?.id) {
    await svc.rpc('fn_cupom_plataforma_devolver', { p_clinica_id: clinicaId, p_cupom_id: contratacao.cupom.id });
  }
  const { data: plano } = await svc.from('planos_assinatura').select('nome').eq('id', contratacao.plano_id).maybeSingle();
  await notifyClinicAdmins(svc, clinicaId, {
    titulo: 'Contratação não concluída',
    mensagem: `A fatura do plano ${plano?.nome ?? 'escolhido'} venceu sem pagamento. Nada mudou na assinatura da clínica; escolha o plano de novo quando quiser.`,
    tipo: 'assinatura',
  });
  return json({ ok: true, contratacao: 'vencida' });
}

// Cobrança da diferença de um upgrade (Fase 1, item 1.5).
async function processarTrocaDePlano(
  deps: DepsPlataforma,
  apiKey: string,
  clinicaId: string,
  p: AsaasPayment,
  troca: { id: string; status: string; plano_id: string; ciclo: string; valor_ciclo: number | string },
  ev: { isPaid: boolean; isOverdue: boolean; isRefund: boolean },
): Promise<Response> {
  const { svc, ambiente, asaas, cupom } = deps;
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
      await asaas.updateSubscriptionPlan(ambiente, apiKey, subId, {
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
      await cupom.reaplicarCupomNasPendentes(svc, ambiente, apiKey, { clinicaId, subscriptionId: subId, valorCheio: valorCiclo });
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
      await asaas.cancelPayment(ambiente, apiKey, p.id).catch(() => {});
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
