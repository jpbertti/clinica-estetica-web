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
// Contratação nova (assinaturas_trocas, tipo 'contratacao'; auditoria P-03): a
//   assinatura só muda quando a 1ª cobrança dela é paga; vencida, nada muda.
// Cobrança de assinatura antiga ou parcela 2 em diante (auditoria P-04): só é
//   espelhada nas faturas (conta_periodo = false); não muda status nem período.
//
// Config no Asaas (conta da plataforma): URL desta função + token =
//   secret ASAAS_PLATFORM_WEBHOOK_TOKEN (header asaas-access-token).
// Segurança: token obrigatório; a cobrança é reconsultada no Asaas (o corpo do
// evento não é confiável); cada evento é processado uma vez.
// A regra está em handler.ts (testada em src/edge/asaasPlatformWebhook.test.ts);
// aqui só se ligam o Supabase, o Asaas e o e-mail de verdade.
// Secrets: ASAAS_PLATFORM_WEBHOOK_TOKEN, ASAAS_PLATFORM_API_KEY,
//   ASAAS_PLATFORM_AMBIENTE, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cancelPayment, cancelSubscription, getPayment, updateSubscriptionPlan } from '../_shared/asaas.ts';
import { aplicarCupomNaCobranca, reaplicarCupomNasPendentes } from '../_shared/cupom.ts';
import { avisarAdmins, linkApp } from '../_shared/email/servidor.ts';
import { processarWebhookPlataforma } from './handler.ts';

Deno.serve((req: Request) =>
  processarWebhookPlataforma(req, {
    svc: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
    tokenEsperado: Deno.env.get('ASAAS_PLATFORM_WEBHOOK_TOKEN'),
    apiKey: Deno.env.get('ASAAS_PLATFORM_API_KEY'),
    ambiente: Deno.env.get('ASAAS_PLATFORM_AMBIENTE') === 'producao' ? 'producao' : 'sandbox',
    asaas: { getPayment, cancelPayment, cancelSubscription, updateSubscriptionPlan },
    cupom: { aplicarCupomNaCobranca, reaplicarCupomNasPendentes },
    avisarAdmins,
    linkApp,
  }),
);
