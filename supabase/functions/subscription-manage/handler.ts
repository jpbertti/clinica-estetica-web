// ============================================================================
// subscription-manage: a regra, sem Deno.serve nem variáveis de ambiente.
// ----------------------------------------------------------------------------
// index.ts liga o Supabase e o Asaas de verdade e chama gerenciarAssinatura.
// Os testes (src/edge/subscriptionManage.test.ts) chamam com
// dependências falsas. O que a função faz está em index.ts.
// ============================================================================
import { ehAdminDaClinica } from '../_shared/permissao.ts';
import { fail, json } from '../_shared/http.ts';
import {
  isPaidStatus,
  type AsaasAmbiente,
  type Ciclo,
  type FormaAssinatura,
} from '../_shared/asaas.ts';
import type * as Asaas from '../_shared/asaas.ts';
import type * as Cupom from '../_shared/cupom.ts';
import type { SupabaseClient } from '../_shared/tipos.ts';
import { notifyClinicAdmins, BRL, brDate } from '../_shared/notify.ts';
import { decidirTroca, encerrarNoGateway, precoMensalDaTroca, trocaDePlanoNoGateway } from '../_shared/assinatura.ts';
import { MENSAGEM_ERRO_GATEWAY, mensagemPublica } from '../_shared/seguranca.ts';

/** O que a função usa de fora: index.ts liga o de verdade, os testes ligam falsos. */
export type DepsGerenciar = {
  /** Quem chamou (JWT já conferido). */
  usuario: { id: string };
  /** Cliente com o JWT de quem chamou: is_clinic_admin usa auth.uid(). */
  asUser: SupabaseClient;
  /** Cliente service_role. */
  svc: SupabaseClient;
  /** Secret ASAAS_PLATFORM_API_KEY (conta Asaas da plataforma). */
  apiKey: string | undefined;
  ambiente: AsaasAmbiente;
  asaas: Pick<
    typeof Asaas,
    | 'cancelPayment'
    | 'cancelSubscription'
    | 'createCobrancaAvulsa'
    | 'getPayment'
    | 'getSubscription'
    | 'updateSubscriptionForma'
    | 'updateSubscriptionPlan'
  >;
  cupom: Pick<typeof Cupom, 'reaplicarCupomNasPendentes'>;
};

type Corpo = { action: string; clinicaId: string; planoId: string; ciclo: Ciclo; forma: FormaAssinatura };

const FORMA_PT: Record<FormaAssinatura, string> = { cartao: 'cartão de crédito', pix: 'PIX', boleto: 'boleto' };

const MESES: Record<Ciclo, number> = { mensal: 1, semestral: 6, anual: 12 };
/** Prazo para pagar a diferença do upgrade. */
const DIAS_PARA_PAGAR_DIFERENCA = 3;

const ACOES = ['preview', 'change', 'cancel_change', 'payment_method', 'cancel'];

function diaUtcMais(dias: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export type CorpoGerenciar = Corpo;

export async function gerenciarAssinatura(body: Partial<Corpo>, deps: DepsGerenciar): Promise<Response> {
  const { usuario: user, asUser, svc, asaas, cupom } = deps;
  const { apiKey, ambiente } = deps;

  const { action, clinicaId, planoId, ciclo, forma } = body ?? {};
  if (!clinicaId || !ACOES.includes(action ?? '')) return fail('invalid_input');

  // Admin ativo da clínica (perfil ativo e 2FA, V12)?
  const vinculo = await ehAdminDaClinica(asUser, clinicaId);
  if (!vinculo) return fail('forbidden');

  const { data: ass } = await svc
    .from('assinaturas_clinicas')
    .select('gateway_subscription_id, gateway_customer_id, status, ciclo, plano_id, proximo_vencimento, trial_ate, metadata, cupom_id')
    .eq('clinica_id', clinicaId)
    .maybeSingle();
  if (!ass) return fail('no_subscription');
  const subId: string | null = ass.gateway_subscription_id ?? null;

  // Troca que está aguardando (upgrade sem pagamento ou agendada), se houver.
  const trocaAguardando = async () => {
    const { data } = await svc
      .from('assinaturas_trocas')
      .select('id, tipo, gateway_payment_id, gateway_subscription_id, valor_ciclo_de, ciclo_de, cupom')
      .eq('clinica_id', clinicaId)
      .eq('status', 'aguardando')
      .maybeSingle();
    return data as
      | {
          id: string;
          tipo: string;
          gateway_payment_id: string | null;
          gateway_subscription_id: string | null;
          valor_ciclo_de: number | null;
          ciclo_de: string | null;
          cupom: { id: string } | null;
        }
      | null;
  };
  // Contratação não paga: some do Asaas, das faturas em aberto e devolve o cupom.
  const desfazerContratacao = async (tr: NonNullable<Awaited<ReturnType<typeof trocaAguardando>>>) => {
    if (tr.gateway_subscription_id && apiKey && !(await encerrarNoGateway(asaas, ambiente, apiKey, tr.gateway_subscription_id))) {
      return false;
    }
    if (tr.gateway_payment_id) {
      await svc.from('assinaturas_faturas').update({ status: 'cancelado' }).eq('gateway_payment_id', tr.gateway_payment_id).in('status', ['pendente', 'vencido']);
    }
    if (tr.cupom?.id) await svc.rpc('fn_cupom_plataforma_devolver', { p_clinica_id: clinicaId, p_cupom_id: tr.cupom.id });
    return true;
  };

  try {
    // ------------------------------------------------------- preview / change
    if (action === 'preview' || action === 'change') {
      if (!planoId || !['mensal', 'semestral', 'anual'].includes(ciclo ?? '')) return fail('invalid_input');
      if (planoId === ass.plano_id && ciclo === ass.ciclo) return fail('same_plan', 'Este já é o seu plano.');

      const { data: plano } = await svc.from('planos_assinatura').select('nome, preco_mensal, ativo').eq('id', planoId).maybeSingle();
      if (!plano) return fail('plan_not_found');

      const { data: ppc } = await svc
        .from('planos_precos_ciclo')
        .select('preco_mensal')
        .eq('plano_id', planoId)
        .eq('ciclo', ciclo)
        .eq('ativo', true)
        .maybeSingle();
      // Plano inativo ou ciclo sem preço ativo: não troca (C17).
      const precoMensal = precoMensalDaTroca(plano, ppc);
      if (precoMensal == null) return fail('price_not_found', 'Este plano não está disponível neste ciclo.');
      const valorCiclo = Number((precoMensal * MESES[ciclo as Ciclo]).toFixed(2));

      const noGateway = trocaDePlanoNoGateway(ass);
      if (noGateway === 'bloquear') {
        return fail(
          'change_requires_new_subscription',
          ass.status === 'cancelada' || ass.status === 'expirada'
            ? 'Para mudar de plano, assine de novo.'
            : 'O período atual foi pago à parte (parcelado). A troca de plano vale na próxima contratação.',
        );
      }
      if (await trocaAguardando()) {
        return fail('change_pending', 'Já existe uma troca de plano em andamento. Cancele-a antes de pedir outra.');
      }

      // Preço mensal do plano atual (o do ciclo atual; senão, o do plano).
      let atualMensal: number | null = null;
      if (ass.plano_id && ass.ciclo) {
        const { data: ppcAtual } = await svc
          .from('planos_precos_ciclo')
          .select('preco_mensal')
          .eq('plano_id', ass.plano_id)
          .eq('ciclo', ass.ciclo)
          .maybeSingle();
        if (ppcAtual?.preco_mensal != null) atualMensal = Number(ppcAtual.preco_mensal);
      }
      if (atualMensal == null && ass.plano_id) {
        const { data: pAtual } = await svc.from('planos_assinatura').select('preco_mensal').eq('id', ass.plano_id).maybeSingle();
        if (pAtual?.preco_mensal != null) atualMensal = Number(pAtual.preco_mensal);
      }

      const decisao = decidirTroca({
        status: ass.status,
        noGateway,
        atualMensal,
        novoMensal: precoMensal,
        cicloAtual: ass.ciclo,
        proximoVencimento: ass.proximo_vencimento,
        agora: new Date(),
      });
      if (decisao.tipo === 'bloquear') return fail(decisao.code, decisao.message);

      if (action === 'preview') return json({ ok: true, valor: valorCiclo, ...decisao });

      const precisaGateway = noGateway === 'atualizar_recorrencia';
      if (precisaGateway && (!apiKey || !subId)) return fail('platform_not_configured');

      // Muda o valor da recorrência no Asaas, inclusive na cobrança ainda não
      // paga, e refaz o desconto do cupom nela.
      const atualizarRecorrencia = async () => {
        await asaas.updateSubscriptionPlan(ambiente, apiKey!, subId!, {
          valor: valorCiclo,
          ciclo: ciclo as Ciclo,
          atualizarPendentes: true,
        });
      };

      // ---------- na hora (teste grátis, sem recorrência, diferença pequena)
      if (decisao.tipo === 'imediata') {
        if (precisaGateway) {
          try {
            await atualizarRecorrencia();
          } catch (e) {
            return fail('gateway_error', mensagemPublica(e, 'subscription-manage'));
          }
        }
        const { error: efErr } = await svc.rpc('fn_troca_plano_efetivar', {
          p_clinica: clinicaId, p_plano: planoId, p_ciclo: ciclo,
        });
        if (efErr) throw efErr;
        if (precisaGateway) {
          await cupom.reaplicarCupomNasPendentes(svc, ambiente, apiKey!, { clinicaId, subscriptionId: subId!, valorCheio: valorCiclo });
        }
        await notifyClinicAdmins(svc, clinicaId, {
          titulo: 'Plano alterado',
          mensagem: `Seu plano foi alterado para ${plano.nome}. O valor de ${BRL(valorCiclo)}/ciclo vale a partir da próxima cobrança.`,
          tipo: 'assinatura',
          metadata: { evento: 'plano_alterado', planoId, ciclo, valor: valorCiclo },
        });
        return json({ ok: true, tipo: 'imediata', valor: valorCiclo });
      }

      // Valor atual da recorrência, para poder desfazer.
      let valorCicloDe: number | null = null;
      if (subId && apiKey) {
        try {
          valorCicloDe = Number((await asaas.getSubscription(ambiente, apiKey, subId)).value);
        } catch {
          valorCicloDe = null;
        }
      }

      const { data: troca, error: insErr } = await svc
        .from('assinaturas_trocas')
        .insert({
          clinica_id: clinicaId,
          tipo: decisao.tipo,
          plano_id_de: ass.plano_id,
          ciclo_de: ass.ciclo,
          valor_ciclo_de: valorCicloDe,
          plano_id: planoId,
          ciclo,
          valor_ciclo: valorCiclo,
          diferenca: decisao.tipo === 'upgrade' ? decisao.diferenca : null,
          vale_em: decisao.tipo === 'agendada' ? decisao.em : null,
          criado_por: user.id,
        })
        .select('id')
        .single();
      if (insErr?.code === '23505') {
        return fail('change_pending', 'Já existe uma troca de plano em andamento. Cancele-a antes de pedir outra.');
      }
      if (insErr) throw insErr;
      const desfazer = () => svc.from('assinaturas_trocas').delete().eq('id', troca.id);

      // ---------- upgrade: cobra a diferença; o plano muda quando pagar
      if (decisao.tipo === 'upgrade') {
        if (!apiKey || !ass.gateway_customer_id) {
          await desfazer();
          return fail('platform_not_configured');
        }
        const vencimento = diaUtcMais(DIAS_PARA_PAGAR_DIFERENCA);
        let cobranca: { id: string; invoiceUrl: string | null };
        try {
          cobranca = await asaas.createCobrancaAvulsa(ambiente, apiKey, {
            customerId: ass.gateway_customer_id,
            valor: decisao.diferenca,
            dueDate: vencimento,
            description: `Diferença proporcional da troca para o plano ${plano.nome} (até ${brDate(decisao.ate)})`,
            externalReference: clinicaId,
          });
        } catch (e) {
          await desfazer();
          return fail('gateway_error', mensagemPublica(e, 'subscription-manage'));
        }
        await svc
          .from('assinaturas_trocas')
          .update({ gateway_payment_id: cobranca.id, url_fatura: cobranca.invoiceUrl })
          .eq('id', troca.id);
        await notifyClinicAdmins(svc, clinicaId, {
          titulo: 'Troca de plano aguardando pagamento',
          mensagem: `Para passar ao plano ${plano.nome} agora, pague a diferença de ${BRL(decisao.diferenca)} até ${brDate(vencimento)}. A troca acontece assim que o pagamento for confirmado.`,
          tipo: 'assinatura',
          metadata: { evento: 'troca_plano_aguardando', planoId, ciclo, diferenca: decisao.diferenca, url: cobranca.invoiceUrl },
        });
        return json({
          ok: true,
          tipo: 'upgrade',
          valor: valorCiclo,
          diferenca: decisao.diferenca,
          fatura: { url: cobranca.invoiceUrl, vencimento },
        });
      }

      // ---------- agendada: vale no fim do período pago
      if (precisaGateway) {
        try {
          await atualizarRecorrencia();
        } catch (e) {
          await desfazer();
          return fail('gateway_error', mensagemPublica(e, 'subscription-manage'));
        }
        await cupom.reaplicarCupomNasPendentes(svc, ambiente, apiKey!, { clinicaId, subscriptionId: subId!, valorCheio: valorCiclo });
      }
      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Troca de plano agendada',
        mensagem: `A troca para o plano ${plano.nome} (${BRL(valorCiclo)}/ciclo) vale a partir de ${brDate(decisao.em)}. Até lá, você continua no plano atual.`,
        tipo: 'assinatura',
        metadata: { evento: 'troca_plano_agendada', planoId, ciclo, valor: valorCiclo, em: decisao.em },
      });
      return json({ ok: true, tipo: 'agendada', valor: valorCiclo, em: decisao.em });
    }

    // --------------------------------------------------------- cancel_change
    if (action === 'cancel_change') {
      const tr = await trocaAguardando();
      if (!tr) return fail('no_pending_change', 'Não há troca de plano em andamento.');

      if (tr.tipo !== 'agendada' && tr.gateway_payment_id && apiKey) {
        // Já pago: o webhook aplica a troca em instantes; não dá mais para desistir.
        try {
          const p = await asaas.getPayment(ambiente, apiKey, tr.gateway_payment_id);
          if (isPaidStatus(String(p.status ?? ''))) {
            return fail('change_already_paid', 'O pagamento já foi recebido. O plano muda em instantes.');
          }
        } catch { /* segue para cancelar */ }
        if (tr.tipo === 'upgrade') await asaas.cancelPayment(ambiente, apiKey, tr.gateway_payment_id).catch(() => {});
      }
      if (tr.tipo === 'contratacao' && !(await desfazerContratacao(tr))) {
        return fail('gateway_error', MENSAGEM_ERRO_GATEWAY);
      }

      if (tr.tipo === 'agendada' && subId && apiKey && ass.ciclo && tr.valor_ciclo_de != null) {
        // Volta a recorrência ao valor e ao ciclo de antes.
        try {
          await asaas.updateSubscriptionPlan(ambiente, apiKey, subId, {
            valor: Number(tr.valor_ciclo_de),
            ciclo: (tr.ciclo_de ?? ass.ciclo) as Ciclo,
            atualizarPendentes: true,
          });
        } catch (e) {
          return fail('gateway_error', mensagemPublica(e, 'subscription-manage'));
        }
        await cupom.reaplicarCupomNasPendentes(svc, ambiente, apiKey, {
          clinicaId,
          subscriptionId: subId,
          valorCheio: Number(tr.valor_ciclo_de),
        });
      }

      await svc
        .from('assinaturas_trocas')
        .update({ status: 'cancelada' })
        .eq('id', tr.id)
        .eq('status', 'aguardando');
      return json({ ok: true });
    }

    // -------------------------------------------------------- payment_method
    if (action === 'payment_method') {
      if (!['cartao', 'pix', 'boleto'].includes(forma ?? '')) return fail('invalid_input');
      // Só a recorrência muda de forma. Parcelado (pay_...), cancelada ou
      // expirada: a forma nova vale na próxima contratação.
      if (trocaDePlanoNoGateway(ass) !== 'atualizar_recorrencia') {
        return fail('change_requires_new_subscription', 'A forma de pagamento muda na próxima contratação.');
      }
      if (!apiKey || !subId) return fail('platform_not_configured');
      try {
        await asaas.updateSubscriptionForma(ambiente, apiKey, subId, forma as FormaAssinatura);
      } catch (e) {
        return fail('gateway_error', mensagemPublica(e, 'subscription-manage'));
      }
      // O cartão exibido sai: o da forma nova (se for cartão) chega pelo webhook.
      await svc
        .from('assinaturas_clinicas')
        .update({ forma_pagamento: forma, card_brand: null, card_last4: null, card_exp: null, atualizado_em: new Date().toISOString() })
        .eq('clinica_id', clinicaId);
      await svc
        .from('assinaturas_faturas')
        .update({ forma_pagamento: forma })
        .eq('clinica_id', clinicaId)
        .in('status', ['pendente', 'vencido']);
      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Forma de pagamento alterada',
        mensagem:
          forma === 'cartao'
            ? 'A assinatura passa a ser paga com cartão de crédito. Pague a próxima fatura com o cartão; ele fica salvo para as cobranças seguintes.'
            : `As próximas faturas da assinatura serão por ${FORMA_PT[forma as FormaAssinatura]}.`,
        tipo: 'assinatura',
        metadata: { evento: 'forma_pagamento_alterada', forma },
      });
      return json({ ok: true, forma });
    }

    // ---------------------------------------------------------------- cancel
    if (action === 'cancel') {
      if (ass.status === 'cancelada') return fail('already_canceled');
      // Primeiro o que aguardava pagamento (contratação ou diferença): se a cobrança
      // continuar viva no Asaas, a cliente ainda poderia pagar por um plano cancelado.
      const tr = await trocaAguardando();
      if (tr) {
        const desfeita = tr.tipo === 'contratacao'
          ? await desfazerContratacao(tr)
          : !tr.gateway_payment_id || !apiKey || (await encerrarNoGateway(asaas, ambiente, apiKey, tr.gateway_payment_id));
        if (!desfeita) {
          return fail('gateway_error', 'Não foi possível cancelar a cobrança agora. Nada mudou na assinatura. Tente de novo em alguns minutos.');
        }
        await svc.from('assinaturas_trocas').update({ status: 'cancelada' }).eq('id', tr.id).eq('status', 'aguardando');
      }
      // Sem a confirmação do Asaas, a assinatura não é dada como cancelada: a
      // recorrência continuaria cobrando sem ninguém saber.
      if (apiKey && subId && !(await encerrarNoGateway(asaas, ambiente, apiKey, subId))) {
        return fail('gateway_error', 'Não foi possível cancelar a cobrança agora. A assinatura continua ativa. Tente de novo em alguns minutos.');
      }
      const acessoAte: string | null = ass.proximo_vencimento ?? ass.trial_ate ?? null;
      // status='cancelada' já; o acesso (clinicas.ativo) segue até o fim do período
      // pago via fn_processar_assinaturas_vencidas. Reativar = assinar de novo.
      const meta = { ...((ass.metadata as Record<string, unknown>) ?? {}), cancelada_em: new Date().toISOString() };
      await svc
        .from('assinaturas_clinicas')
        .update({ status: 'cancelada', metadata: meta, atualizado_em: new Date().toISOString() })
        .eq('clinica_id', clinicaId);

      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Assinatura cancelada',
        mensagem: acessoAte
          ? `Sua assinatura foi cancelada. Você mantém o acesso até ${brDate(acessoAte)}.`
          : 'Sua assinatura foi cancelada.',
        tipo: 'assinatura',
        metadata: { evento: 'assinatura_cancelada', acessoAte },
      });

      return json({ ok: true, acessoAte });
    }

    return fail('invalid_input');
  } catch (e) {
    return fail('gateway_error', mensagemPublica(e, 'subscription-manage'));
  }
}
