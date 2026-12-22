// ============================================================================
// Edge Function: send-push
// ----------------------------------------------------------------------------
// Entrega os avisos do sino nos aparelhos inscritos de cada pessoa: PWA e
// navegador por Web Push (VAPID); app nativo (Android e iPhone) pelo FCM.
//
// Invocação (só do servidor: CRON_SECRET ou service_role):
//   POST { userId | userIds, title, body, url?, tipo?, notificacaoId?, naoLidas? }
//
// Chamada pelo gatilho trg_notificacao_push a cada notificação nova
// (fn_push_da_notificacao monta o corpo), ou à mão para testes.
//
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (web) e
// FCM_SERVICE_ACCOUNT (app nativo, quando existir). Sem um deles, aquela
// plataforma conta em `semEntregador` e as outras seguem.
//
// A regra está em handler.ts (testada em src/edge/sendPush.test.ts).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';
import { chamadaInterna } from '../_shared/seguranca.ts';
import { criarEnviadorFcm, lerContaServico } from '../_shared/fcm.ts';
import { conteudoWeb, enviarPush, type DepsPush, type Inscricao } from './handler.ts';

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

function isAuthorized(req: Request): boolean {
  return chamadaInterna(req.headers, {
    cronSecret: Deno.env.get('CRON_SECRET'),
    serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  });
}

const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
const temVapid = !!publicKey && !!privateKey;
if (temVapid) webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:contato@lembre.app', publicKey!, privateKey!);

const conta = lerContaServico(Deno.env.get('FCM_SERVICE_ACCOUNT'));
const fcm = conta ? criarEnviadorFcm(conta) : null;

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  if (!isAuthorized(req)) return json(401, { error: 'unauthorized' });

  let pedido: unknown;
  try {
    pedido = await req.json();
  } catch {
    return json(400, { error: 'JSON inválido' });
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const deps: DepsPush = {
    listar: async (userIds) => {
      const { data, error } = await supabase
        .from('push_subscriptions')
        .select('id, plataforma, endpoint, p256dh, auth, token')
        .in('user_id', userIds);
      if (error) throw new Error(error.message);
      return (data ?? []) as Inscricao[];
    },
    web: temVapid
      ? async (sub, aviso) => {
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              conteudoWeb(aviso),
              // Serviço de push lento não segura os outros; aviso de mais de 1 dia não vale mais.
              { timeout: 10_000, TTL: 86_400 },
            );
            return 'enviado';
          } catch (e) {
            const status = (e as { statusCode?: number })?.statusCode;
            // 404 Not Found / 410 Gone: inscrição expirada.
            if (status === 404 || status === 410) return 'morto';
            console.error(`[send-push] web (${sub.endpoint.slice(0, 40)}...): ${status ?? e}`);
            return 'falha';
          }
        }
      : null,
    fcm,
    apagar: async (ids) => {
      await supabase.from('push_subscriptions').delete().in('id', ids);
    },
    marcarUso: async (ids) => {
      await supabase.from('push_subscriptions').update({ ultimo_uso: new Date().toISOString() }).in('id', ids);
    },
    log: (m) => console.error(m),
  };

  try {
    const r = await enviarPush(pedido, deps);
    return json(r.status, r.corpo);
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
