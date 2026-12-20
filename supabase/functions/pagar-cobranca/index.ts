// ============================================================================
// Edge Function: pagar-cobranca (item 14.3, PR B)
// ----------------------------------------------------------------------------
// Página pública do link de pagamento avulso (/pagar/:token). Não pede login:
// quem tem o token do link paga. O valor sai sempre do banco (o total do link).
//
// Invocação (sem login, com a chave anon):
//   POST { token, metodo: 'pix'|'cartao_credito', parcelas?, cpf? }
//     Pix    → { status:'pendente', transacaoId, pix:{ payload, qrBase64 } }
//     Cartão → { status:'pendente', transacaoId, linkPagamento } (a página do
//              Asaas onde a pessoa digita o cartão)
//     O Pix ou o cartão pendente do mesmo link, criado hoje, volta de novo em
//     vez de criar outro. A confirmação chega pelo asaas-webhook, que chama
//     fn_pagamento_confirmar (fn_cobranca_aplicar_pagamento).
//   POST { token, cancelarTransacaoId }
//     Quem paga desistiu da cobrança gerada para trocar a forma de pagamento.
//   POST { limparCobrancaId }
//     A clínica cancelou o link (ou ele venceu): cancela no Asaas as cobranças
//     ainda pendentes. Só age em link cancelado ou vencido.
//
// Limite: 20 pedidos por IP e 15 por link em 1 hora (cobranca_avulsa_tentativa).
//
// A regra está em handler.ts (testada em src/edge/pagarCobranca.test.ts);
// aqui só se ligam o Supabase e o Asaas de verdade.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cancelPayment, createPayment, findOrCreateCustomer, getPayment, isPaidStatus } from '../_shared/asaas.ts';
import { comCors } from '../_shared/http.ts';
import { pagarCobranca } from './handler.ts';

Deno.serve(comCors((req: Request) =>
  pagarCobranca(req, {
    svc: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
    asaas: { cancelPayment, createPayment, findOrCreateCustomer, getPayment, isPaidStatus },
    sal: Deno.env.get('SUPABASE_URL')!,
  }),
));
