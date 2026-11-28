// ============================================================================
// Edge Function: subscription-manage
// ----------------------------------------------------------------------------
// Self-service da assinatura da clínica (mensalidade — fluxo 2):
//   action: 'change'  { clinicaId, planoId, ciclo }
//             → troca de plano SEM proração; novo valor vale no próximo vencimento.
//           'cancel'  { clinicaId }
//             → cancela a recorrência no Asaas; acesso mantido até o fim do
//               período pago (flag metadata.cancel_at_period_end; o cron
//               fn_processar_assinaturas_vencidas marca 'cancelada' no vencimento).
// JWT do admin da clínica exigido. Secrets: ASAAS_PLATFORM_API_KEY/_AMBIENTE.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  cancelSubscription,
  updateSubscriptionPlan,
  type AsaasAmbiente,
  type Ciclo,
} from '../_shared/asaas.ts';
import { notifyClinicAdmins, BRL, brDate } from '../_shared/notify.ts';
import { precoMensalDaTroca, trocaDePlanoNoGateway } from '../_shared/assinatura.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const fail = (code: string, message?: string) => json({ ok: false, code, message });

const MESES: Record<Ciclo, number> = { mensal: 1, semestral: 6, anual: 12 };

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const apiKey = Deno.env.get('ASAAS_PLATFORM_API_KEY');
  const ambiente = (Deno.env.get('ASAAS_PLATFORM_AMBIENTE') === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;

  const asUser = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const svc = createClient(SUPABASE_URL, SERVICE);

  const { data: userData } = await asUser.auth.getUser();
  const user = userData?.user;
  if (!user) return fail('unauthorized');

  let body: any;
  try { body = await req.json(); } catch { return fail('invalid_json'); }
  const { action, clinicaId, planoId, ciclo } = body ?? {};
  if (!clinicaId || !['change', 'cancel'].includes(action)) return fail('invalid_input');

  // Admin ativo da clínica?
  const { data: vinculo } = await svc
    .from('profissional_clinicas')
    .select('id')
    .eq('profissional_id', user.id)
    .eq('clinica_id', clinicaId)
    .eq('papel', 'admin')
    .eq('ativo', true)
    .maybeSingle();
  if (!vinculo) return fail('forbidden');

  const { data: ass } = await svc
    .from('assinaturas_clinicas')
    .select('gateway_subscription_id, status, ciclo, plano_id, proximo_vencimento, trial_ate, metadata, cupom_id')
    .eq('clinica_id', clinicaId)
    .maybeSingle();
  if (!ass) return fail('no_subscription');
  const subId: string | null = ass.gateway_subscription_id ?? null;

  try {
    // ---------------------------------------------------------------- change
    if (action === 'change') {
      if (!planoId || !['mensal', 'semestral', 'anual'].includes(ciclo)) return fail('invalid_input');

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

      // Com recorrência no Asaas (inclusive em teste grátis com cartão), o valor
      // muda lá antes de mudar aqui; se o Asaas falhar, nada muda (C17).
      const noGateway = trocaDePlanoNoGateway(ass);
      if (noGateway === 'bloquear') {
        return fail(
          'change_requires_new_subscription',
          ass.status === 'cancelada' || ass.status === 'expirada'
            ? 'Para mudar de plano, assine de novo.'
            : 'O período atual foi pago à parte (parcelado). A troca de plano vale na próxima contratação.',
        );
      }
      if (noGateway === 'atualizar_recorrencia') {
        if (!apiKey || !subId) return fail('platform_not_configured');
        try {
          await updateSubscriptionPlan(ambiente, apiKey, subId, { valor: valorCiclo, ciclo: ciclo as Ciclo });
        } catch (e) {
          return fail('gateway_error', (e as Error)?.message);
        }
      }

      // Cupom restrito a outros planos/ciclos deixa de valer na troca.
      let perdeCupom = false;
      if (ass.cupom_id) {
        const { data: cup } = await svc.from('cupons').select('planos_ids, ciclos').eq('id', ass.cupom_id).maybeSingle();
        perdeCupom =
          (!!cup?.planos_ids?.length && !cup.planos_ids.includes(planoId)) ||
          (!!cup?.ciclos?.length && !cup.ciclos.includes(ciclo));
      }

      await svc
        .from('assinaturas_clinicas')
        .update({
          plano_id: planoId,
          ciclo,
          ...(perdeCupom
            ? { cupom_id: null, cupom_codigo: null, cupom_tipo: null, cupom_valor: null, cupom_cobrancas_restantes: null }
            : {}),
          atualizado_em: new Date().toISOString(),
        })
        .eq('clinica_id', clinicaId);

      await notifyClinicAdmins(svc, clinicaId, {
        titulo: 'Plano alterado',
        mensagem: `Seu plano foi alterado para ${plano.nome}. O novo valor (${BRL(valorCiclo)}/ciclo) passa a valer no próximo vencimento.`,
        tipo: 'assinatura',
        metadata: { evento: 'plano_alterado', planoId, ciclo, valor: valorCiclo },
      });

      return json({ ok: true, valor: valorCiclo });
    }

    // ---------------------------------------------------------------- cancel
    if (action === 'cancel') {
      if (ass.status === 'cancelada') return fail('already_canceled');
      if (apiKey && subId) {
        try { await cancelSubscription(ambiente, apiKey, subId); } catch { /* best-effort */ }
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
    return fail('gateway_error', (e as Error)?.message ?? 'erro');
  }
});
