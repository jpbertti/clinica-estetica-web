// ============================================================================
// Edge Function: process-payment
// ----------------------------------------------------------------------------
// Cria uma cobrança REAL no gateway (Asaas) para um agendamento, a partir do
// checkout do cliente. O valor é recalculado no servidor (não confia no client).
//
// Invocação (cliente autenticado — JWT no Authorization):
//   POST {
//     appointmentId, metodo: 'pix'|'cartao_credito', tipo: 'total'|'sinal',
//     parcelas?
//   }
// O valor cobrado é sempre o valor_total gravado no agendamento (desconto de
// fidelidade já aplicado pelo RPC fidelidade_resgatar). Nada de valor vem do app.
//
// PIX  → retorna { status:'pendente', transacaoId, pix:{ payload, qrBase64 } }.
//        A confirmação chega depois pelo `asaas-webhook` (marca o agendamento pago).
//        Um Pix pendente do mesmo agendamento, mesmo tipo e valor, criado hoje,
//        é devolvido de novo em vez de criar outro (item 1.6). O que não serve
//        mais é cancelado no Asaas e marcado como 'falhou'.
// Cartão → o número do cartão não passa por aqui (item 2.14). A cobrança é
//        criada sem ele e volta { status:'pendente', transacaoId, linkPagamento }:
//        a página do Asaas onde a pessoa digita o cartão. A confirmação chega
//        pelo `asaas-webhook`. Um cartão pendente do mesmo agendamento, tipo,
//        valor e parcelas, criado hoje, devolve o mesmo link.
//
// Pré-requisitos: pagamentos_config da clínica com ativo=true, provedor='asaas'
// e chave de API salva no Vault (via payment-config). Caso contrário retorna 'gateway_not_configured' e o
// frontend cai no fluxo simulado.
//
// A regra está em handler.ts (testada em src/edge/processPayment.test.ts);
// aqui só se ligam o Supabase e o Asaas de verdade.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  cancelPayment,
  createPayment,
  findOrCreateCustomer,
  getPayment,
  isPaidStatus,
} from '../_shared/asaas.ts';
import { processarPagamento } from './handler.ts';
import { comCors } from '../_shared/http.ts';
import { usuarioVerificado } from '../_shared/mfa.ts';

Deno.serve(comCors((req: Request) => {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  // Cliente "como usuário" (valida o JWT) e cliente service (ignora RLS).
  const asUser = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const svc = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  return processarPagamento(req, {
    // Quem ativou o 2FA e só mandou a senha (aal1) conta como sem login.
    usuario: async () => usuarioVerificado((await asUser.auth.getUser()).data?.user ?? null, req.headers.get('Authorization')),
    svc,
    asaas: { cancelPayment, createPayment, findOrCreateCustomer, getPayment, isPaidStatus },
  });
}));
