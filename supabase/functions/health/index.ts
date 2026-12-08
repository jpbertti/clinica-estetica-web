// ============================================================================
// Edge Function: health
// ----------------------------------------------------------------------------
// Sonda de saúde PÚBLICA do serviço. Faz uma leitura leve no banco e responde:
//   200 { status: "ok",       checks: { db: "ok" },   ts }   → tudo certo
//   503 { status: "degraded", checks: { db: "down" }, ts }   → banco indisponível
//
// É a fonte canônica que a página /status (in-app) e qualquer monitor externo
// (UptimeRobot, Better Stack, etc.) usam para saber se o sistema está no ar.
//
// PÚBLICA de propósito: sem Authorization. Não expõe dado nenhum — só um "ok".
// CORS liberado para a página in-app conseguir fazer fetch a partir do browser.
//
// Invocação:
//   GET  <SUPABASE_URL>/functions/v1/health
//   HEAD (mesma rota — monitores costumam usar HEAD/GET)
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Cache-Control': 'no-store',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: CORS });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  let dbOk = false;
  let dbError: string | undefined;
  if (url && serviceKey) {
    try {
      const supabase = createClient(url, serviceKey, {
        auth: { persistSession: false },
      });
      // Leitura mínima: conta sem trazer linhas. Se o banco responde, está vivo.
      const { error } = await supabase
        .from('planos_assinatura')
        .select('id', { count: 'exact', head: true });
      if (error) {
        dbError = error.message;
      } else {
        dbOk = true;
      }
    } catch (e) {
      dbError = e instanceof Error ? e.message : String(e);
    }
  } else {
    dbError = 'SUPABASE_URL/SERVICE_ROLE_KEY ausentes na função';
  }

  // A mensagem de erro vai só para o log da função: a resposta é pública.
  if (dbError) console.error('health: banco indisponível:', dbError);

  const ok = dbOk;
  const body = {
    status: ok ? 'ok' : 'degraded',
    checks: { db: dbOk ? 'ok' : 'down' },
    ts: new Date().toISOString(),
  };

  return new Response(req.method === 'HEAD' ? null : JSON.stringify(body), {
    status: ok ? 200 : 503,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
});
