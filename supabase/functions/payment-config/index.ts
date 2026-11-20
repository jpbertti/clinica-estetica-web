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
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {
  createWebhook,
  deleteWebhook,
  randomToken,
  validateApiKey,
  type AsaasAmbiente,
} from '../_shared/asaas.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}
function fail(code: string, message?: string): Response {
  return json({ ok: false, code, message });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const svc = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: userData } = await asUser.auth.getUser();
  const user = userData?.user;
  if (!user) return fail('unauthorized');

  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail('invalid_json');
  }
  const clinicaId = String(body?.clinicaId ?? '');
  const action = String(body?.action ?? '');
  if (!clinicaId) return fail('invalid_input');

  // Permissão: as funções is_clinic_admin/is_super_admin usam auth.uid() do JWT.
  const [{ data: isAdmin }, { data: isSuper }] = await Promise.all([
    asUser.rpc('is_clinic_admin', { p_clinica: clinicaId }),
    asUser.rpc('is_super_admin'),
  ]);
  if (!isAdmin && !isSuper) return fail('forbidden');

  const { data: atual } = await svc.rpc('pagamento_segredos', { p_clinica: clinicaId }).maybeSingle();
  // deno-lint-ignore no-explicit-any
  const old = atual as any;

  if (action === 'remover') {
    if (old?.chave_api && old?.webhook_id) {
      const amb = (old.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;
      await deleteWebhook(amb, old.chave_api, old.webhook_id).catch(() => {});
    }
    const { error } = await svc.rpc('pagamento_remover_segredos', { p_clinica: clinicaId });
    if (error) return fail('db_error', error.message);
    return json({ ok: true });
  }

  if (action !== 'salvar') return fail('invalid_input');

  const chaveApi = String(body?.chaveApi ?? '').trim();
  const ambiente = (body?.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;
  if (chaveApi.length < 20) return fail('invalid_key');

  if (!(await validateApiKey(ambiente, chaveApi))) return fail('invalid_key');

  // Remove o webhook anterior (mesma conta) para não acumular cadastros.
  if (old?.chave_api && old?.webhook_id) {
    const oldAmb = (old.ambiente === 'producao' ? 'producao' : 'sandbox') as AsaasAmbiente;
    await deleteWebhook(oldAmb, old.chave_api, old.webhook_id).catch(() => {});
  }

  const token = randomToken(32); // 64 caracteres hex
  let webhookId: string;
  try {
    webhookId = await createWebhook(ambiente, chaveApi, {
      name: 'Vellora',
      url: `${SUPABASE_URL}/functions/v1/asaas-webhook?c=${clinicaId}`,
      email: user.email ?? '',
      authToken: token,
    });
  } catch (e) {
    return fail('webhook_error', e instanceof Error ? e.message : String(e));
  }

  const { error } = await svc.rpc('pagamento_salvar_segredos', {
    p_clinica: clinicaId,
    p_ambiente: ambiente,
    p_chave_api: chaveApi,
    p_token: token,
    p_webhook_id: webhookId,
  });
  if (error) {
    await deleteWebhook(ambiente, chaveApi, webhookId).catch(() => {});
    return fail('db_error', error.message);
  }

  return json({ ok: true, chaveFinal: chaveApi.slice(-4) });
});
