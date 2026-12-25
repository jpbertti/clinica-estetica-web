// ============================================================================
// Edge Function: send-whatsapp-reminders
// ----------------------------------------------------------------------------
// Lembretes automáticos de agendamento. O cron chama a cada 15 minutos; o banco
// reserva quem está na janela (ou falhou e já pode tentar de novo), e a mensagem
// sai pelo adapter (simulado | evolution | meta), do número CENTRAL.
//
// Usa SERVICE ROLE (ignora RLS). NÃO exponha esta função sem proteção:
// o acesso é validado por CRON_SECRET (header x-cron-secret) ou pelo
// service_role no header Authorization.
//
// A regra está em handler.ts.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { getProvider } from './providers.ts';
import { enviarLembretes } from './handler.ts';
import { chamadaInterna } from '../_shared/seguranca.ts';

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

function isAuthorized(req: Request): boolean {
  return chamadaInterna(req.headers, {
    cronSecret: Deno.env.get('CRON_SECRET'),
    serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST' && req.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
  if (!isAuthorized(req)) return json(401, { error: 'unauthorized' });

  try {
    const resumo = await enviarLembretes({
      svc: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false },
      }),
      provider: getProvider(),
      appBaseUrl: (Deno.env.get('APP_BASE_URL') ?? '').replace(/\/$/, ''),
      janelaMinutos: Number(Deno.env.get('REMINDER_WINDOW_MINUTES') ?? '60'),
      tempoMaximoMs: 60_000,
    });
    return json(200, resumo);
  } catch (e) {
    console.error('[reminders]', e);
    return json(500, { error: 'processing_failed' });
  }
});
