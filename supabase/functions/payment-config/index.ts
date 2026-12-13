// ============================================================================
// Edge Function: payment-config
// ----------------------------------------------------------------------------
// Salva (ou remove) a chave de API Asaas de uma clínica e cadastra o webhook
// automaticamente na conta Asaas da clínica.
//
// Invocação (admin da clínica autenticado — JWT no Authorization):
//   { action: 'salvar', clinicaId, ambiente: 'sandbox'|'producao', chaveApi }
//   { action: 'remover', clinicaId }
//
// Fluxo de 'salvar':
//   1. Confere que o usuário é admin da clínica (ou super admin).
//   2. Testa a chave no Asaas.
//   3. Gera um token aleatório e cadastra o webhook
//      <SUPABASE_URL>/functions/v1/asaas-webhook?c=<clinicaId> (remove o anterior).
//   4. Guarda chave + token no Vault (rpc pagamento_salvar_segredos).
// A chave nunca volta para o navegador; o painel mostra só os 4 últimos dígitos.
// Erro do banco ou do Asaas volta só com o código; o texto fica no log.
//
// A regra está em handler.ts (testada em src/edge/paymentConfig.test.ts);
// aqui só se ligam o Supabase e o Asaas de verdade.
// ============================================================================
import { createWebhook, deleteWebhook, randomToken, validateApiKey } from '../_shared/asaas.ts';
import { withAuth } from '../_shared/auth.ts';
import { comCors } from '../_shared/http.ts';
import { configurarPagamento, type CorpoConfig } from './handler.ts';

Deno.serve(comCors(withAuth<CorpoConfig>(({ user, asUser, svc, corpo }) =>
  configurarPagamento(corpo, {
    usuario: user,
    asUser,
    svc,
    supabaseUrl: Deno.env.get('SUPABASE_URL')!,
    asaas: { createWebhook, deleteWebhook, randomToken, validateApiKey },
  }),
)));
