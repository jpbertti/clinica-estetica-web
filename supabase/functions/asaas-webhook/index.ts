// ============================================================================
// Edge Function: asaas-webhook
// ----------------------------------------------------------------------------
// Recebe os eventos de pagamento da conta Asaas de CADA clínica e atualiza a
// transação + agendamento. Os de nota fiscal (INVOICE_*) atualizam a NFS-e.
//
// O webhook é cadastrado automaticamente pela função payment-config quando o
// admin salva a chave de API:
//   URL:   <SUPABASE_URL>/functions/v1/asaas-webhook?c=<clinica_id>
//   Token: aleatório por clínica, guardado no Vault (header asaas-access-token)
//
// Regras de segurança:
//   1. Sem token válido da clínica → 401 (nunca processa sem token).
//   2. O corpo do evento não é confiável: a cobrança é reconsultada no Asaas
//      com a chave da clínica e só o status/valor de lá são usados.
//   3. Cada evento é processado uma vez (tabela asaas_webhook_eventos).
//
// A regra está em handler.ts (testada em src/edge/asaasWebhook.test.ts).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { consultarNota, getPayment } from '../_shared/asaas.ts';
import { avisarPorEmail } from '../_shared/email/servidor.ts';
import { processarWebhook } from './handler.ts';

Deno.serve((req: Request) =>
  processarWebhook(req, {
    svc: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
    getPayment,
    getInvoice: consultarNota,
    avisar: avisarPorEmail,
  }),
);
