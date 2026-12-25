// ============================================================================
// Edge Function: subscription-create
// ----------------------------------------------------------------------------
// Cria a assinatura recorrente da MENSALIDADE da clínica na conta Asaas da
// PLATAFORMA (você). Chamada pelo admin da clínica ao assinar/converter o trial.
//
// Invocação (admin da clínica autenticado — JWT):
//   POST {
//     clinicaId, planoId, ciclo: 'mensal'|'semestral'|'anual',
//     forma: 'cartao'|'pix'|'boleto',
//     cpfCnpj?,                              // salvo em clinicas.cpf_cnpj
//     parcelas?, cupom?
//   }
//
// Nenhum dado de cartão passa por aqui (item 2.14). Toda forma devolve a 1ª
// fatura: PIX com QR/copia e cola, boleto e cartão com o link da página do
// Asaas. No cartão, a clínica digita o cartão nessa página; o Asaas o guarda
// na assinatura e cobra sozinho nos ciclos seguintes. O plano parcelado
// (semestral/anual em Nx) é uma cobrança avulsa no cartão, também pela página.
// A confirmação do pagamento (e o cartão usado) chega pelo `asaas-platform-webhook`.
//
// No teste grátis, o plano escolhido vale já e a cobrança vence no fim do teste.
// Fora dele, a contratação fica 'aguardando' em assinaturas_trocas e a assinatura
// só muda quando o pagamento é confirmado (auditoria de dezembro, P-03).
//
// Secrets: ASAAS_PLATFORM_API_KEY, ASAAS_PLATFORM_AMBIENTE (sandbox|producao).
//
// A regra está em handler.ts (testada em src/edge/subscriptionCreate.test.ts);
// aqui só se ligam o Supabase e o Asaas de verdade.
// ============================================================================
import { withAuth } from '../_shared/auth.ts';
import { comCors } from '../_shared/http.ts';
import {
  cancelPayment,
  cancelSubscription,
  createPayment,
  createSubscription,
  findOrCreateCustomer,
  getPayment,
  getPixQrCode,
  listSubscriptionPayments,
} from '../_shared/asaas.ts';
import { aplicarCupomNaCobranca } from '../_shared/cupom.ts';
import { criarAssinatura, type CorpoCriar } from './handler.ts';

Deno.serve(comCors(withAuth<CorpoCriar>(({ user, asUser, svc, corpo }) =>
  criarAssinatura(corpo, {
    usuario: user,
    asUser,
    svc,
    apiKey: Deno.env.get('ASAAS_PLATFORM_API_KEY'),
    ambiente: Deno.env.get('ASAAS_PLATFORM_AMBIENTE') === 'producao' ? 'producao' : 'sandbox',
    asaas: {
      cancelPayment,
      cancelSubscription,
      createPayment,
      createSubscription,
      findOrCreateCustomer,
      getPayment,
      getPixQrCode,
      listSubscriptionPayments,
    },
    cupom: { aplicarCupomNaCobranca },
  }),
)));
