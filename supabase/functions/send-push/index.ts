// ============================================================================
// Edge Function: send-push
// ----------------------------------------------------------------------------
// Entrega notificações Web Push (PWA) aos dispositivos inscritos de um usuário.
// Lê as inscrições da tabela `push_subscriptions` (service_role, ignora RLS),
// criptografa e envia o payload via protocolo Web Push (VAPID).
//
// Invocação (server-side apenas — protegido por service_role / CRON_SECRET):
//   POST { userId | userIds, title, body, url? }
//
// É chamada automaticamente pelo trigger `trg_notificacao_push` ao inserir uma
// notificação (ver 0013_push_subscriptions.sql), ou manualmente p/ testes.
//
// Inscrições mortas (HTTP 404/410) são removidas automaticamente.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

function isAuthorized(req: Request): boolean {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const auth = req.headers.get('Authorization') ?? '';
  const provided = req.headers.get('x-cron-secret');
  if (cronSecret && provided === cronSecret) return true;
  if (serviceKey && auth === `Bearer ${serviceKey}`) return true;
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  if (!isAuthorized(req)) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const subject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:contato@clinica.app';
  if (!publicKey || !privateKey) {
    return new Response(JSON.stringify({ error: 'VAPID keys não configuradas' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);

  let payload: { userId?: string; userIds?: string[]; title?: string; body?: string; url?: string };
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'JSON inválido' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const userIds = [
    ...(payload.userId ? [payload.userId] : []),
    ...(Array.isArray(payload.userIds) ? payload.userIds : []),
  ].filter(Boolean);
  if (userIds.length === 0) {
    return new Response(JSON.stringify({ error: 'userId/userIds obrigatório' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );

  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .in('user_id', userIds);
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const message = JSON.stringify({
    title: payload.title ?? 'Clínica Estética',
    body: payload.body ?? '',
    url: payload.url ?? '/',
  });

  const summary = { inscricoes: (subs ?? []).length, enviados: 0, removidos: 0, falhas: 0 };
  const mortas: string[] = [];

  for (const sub of (subs ?? []) as SubscriptionRow[]) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        message,
        // Serviço de push lento não segura os outros envios.
        { timeout: 10_000 },
      );
      summary.enviados++;
    } catch (e) {
      const status = (e as { statusCode?: number })?.statusCode;
      // 404 Not Found / 410 Gone: inscrição expirada → remove do banco.
      if (status === 404 || status === 410) {
        mortas.push(sub.id);
      } else {
        summary.falhas++;
        console.error(`[send-push] falha (${sub.endpoint.slice(0, 40)}...): ${status ?? e}`);
      }
    }
  }

  if (mortas.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', mortas);
    summary.removidos = mortas.length;
  }
  if (summary.enviados > 0) {
    await supabase
      .from('push_subscriptions')
      .update({ ultimo_uso: new Date().toISOString() })
      .in('user_id', userIds);
  }

  return new Response(JSON.stringify(summary), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
