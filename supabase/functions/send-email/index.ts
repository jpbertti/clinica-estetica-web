// ============================================================================
// Edge Function: send-email (fase 5, item 5.1)
// ----------------------------------------------------------------------------
// Envia e-mail transacional pelo Resend, a partir dos modelos de
// _shared/email/modelos.ts.
//
// Invocação (só servidor: trigger do banco, cron ou teste manual):
//   Authorization: Bearer <service_role>  ou  x-cron-secret: <CRON_SECRET>
//   POST { para, modelo, dados, chave?, responderPara? }   envio direto
//   POST { tarefa: 'agendamento_confirmado', agendamentoId } (trigger)
//   POST { tarefa: 'agendamento_reagendado', agendamentoId, anteriorEm } (trigger)
//   POST { tarefa: 'convite_equipe', clinicaId, usuarioId }  (register_user_as_admin)
//   POST { tarefa: 'trial_acabando' }                        (cron diário)
//
// As outras Edge Functions não passam por aqui: usam _shared/email/servidor.ts.
//
// Secrets: RESEND_API_KEY; EMAIL_REMETENTE e APP_URL (opcionais);
//   CRON_SECRET (chamadas do banco).
// A regra está em handler.ts. Configuração em README.md.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { REMETENTE_PADRAO } from '../_shared/email/enviar.ts';
import { linkApp } from '../_shared/email/servidor.ts';
import { gerarLinkAuth } from '../_shared/email/linkAuth.ts';
import { processarEmail } from './handler.ts';
import { comCors } from '../_shared/http.ts';

Deno.serve(comCors((req: Request) => {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const svc = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey!);
  return processarEmail(req, {
    segredos: { cronSecret: Deno.env.get('CRON_SECRET'), serviceKey },
    envio: apiKey ? { apiKey, remetente: Deno.env.get('EMAIL_REMETENTE') || REMETENTE_PADRAO } : null,
    svc,
    linkApp,
    linkSenha: (email) => gerarLinkAuth(svc, { tipo: 'recovery', email, destino: linkApp('/redefinir-senha?convite=1') }),
  });
}));
