// ============================================================================
// Edge Function: subscription-manage
// ----------------------------------------------------------------------------
// Self-service da assinatura da clínica (mensalidade — fluxo 2):
//   action: 'preview' { clinicaId, planoId, ciclo }
//             → diz como a troca vai acontecer, sem mudar nada.
//           'change'  { clinicaId, planoId, ciclo }
//             → troca de plano com proração (Fase 1, item 1.5):
//               - upgrade: cobra a diferença proporcional (fatura avulsa) e o
//                 plano muda quando o asaas-platform-webhook confirma;
//               - downgrade ou troca de ciclo: agenda para o fim do período pago;
//               - teste grátis, sem recorrência ou diferença < R$ 5: na hora.
//           'cancel_change' { clinicaId }
//             → desiste da troca que está aguardando.
//           'payment_method' { clinicaId, forma: 'cartao'|'pix'|'boleto' }
//             → muda a forma da recorrência no Asaas (e das cobranças ainda
//               não pagas), sem dados de cartão (item 2.14). No cartão, a
//               clínica paga a próxima fatura na página do Asaas e o cartão
//               fica salvo; o webhook guarda bandeira e 4 finais.
//           'cancel'  { clinicaId }
//             → cancela a recorrência no Asaas; acesso mantido até o fim do
//               período pago (flag metadata.cancel_at_period_end; o cron
//               fn_processar_assinaturas_vencidas marca 'cancelada' no vencimento).
// JWT do admin da clínica exigido. Secrets: ASAAS_PLATFORM_API_KEY/_AMBIENTE.
//
// A regra está em handler.ts (testada em src/edge/subscriptionManage.test.ts);
// aqui só se ligam o Supabase e o Asaas de verdade.
// ============================================================================
import { withAuth } from '../_shared/auth.ts';
import { comCors } from '../_shared/http.ts';
import {
  cancelPayment,
  cancelSubscription,
  createCobrancaAvulsa,
  getPayment,
  getSubscription,
  updateSubscriptionForma,
  updateSubscriptionPlan,
} from '../_shared/asaas.ts';
import { reaplicarCupomNasPendentes } from '../_shared/cupom.ts';
import { gerenciarAssinatura, type CorpoGerenciar } from './handler.ts';

Deno.serve(comCors(withAuth<CorpoGerenciar>(({ user, asUser, svc, corpo }) =>
  gerenciarAssinatura(corpo, {
    usuario: user,
    asUser,
    svc,
    apiKey: Deno.env.get('ASAAS_PLATFORM_API_KEY'),
    ambiente: Deno.env.get('ASAAS_PLATFORM_AMBIENTE') === 'producao' ? 'producao' : 'sandbox',
    asaas: {
      cancelPayment,
      cancelSubscription,
      createCobrancaAvulsa,
      getPayment,
      getSubscription,
      updateSubscriptionForma,
      updateSubscriptionPlan,
    },
    cupom: { reaplicarCupomNasPendentes },
  }),
)));
