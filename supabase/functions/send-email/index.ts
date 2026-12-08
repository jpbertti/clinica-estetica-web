// ============================================================================
// Edge Function: send-email (fase 5, item 5.1)
// ----------------------------------------------------------------------------
// Envia um e-mail transacional pelo Resend, a partir de um dos modelos de
// _shared/email/modelos.ts.
//
// Invocação (só servidor: trigger do banco, cron ou teste manual):
//   Authorization: Bearer <service_role>  ou  x-cron-secret: <CRON_SECRET>
//   POST { para, modelo, dados, chave?, responderPara? }
// Volta { ok: true, id } | { ok: true, pulado } | { ok: false, code, ... }.
//
// As outras Edge Functions não precisam passar por aqui: importam enviarEmail
// de _shared/email/enviar.ts direto.
//
// Secrets: RESEND_API_KEY; EMAIL_REMETENTE (opcional, padrão
//   naoresponda@lembre.app.br); CRON_SECRET (opcional).
// A regra está em handler.ts. Configuração em README.md.
// ============================================================================
import { REMETENTE_PADRAO } from '../_shared/email/enviar.ts';
import { processarEmail } from './handler.ts';

Deno.serve((req: Request) => {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  return processarEmail(req, {
    segredos: {
      cronSecret: Deno.env.get('CRON_SECRET'),
      serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    },
    envio: apiKey ? { apiKey, remetente: Deno.env.get('EMAIL_REMETENTE') || REMETENTE_PADRAO } : null,
  });
});
