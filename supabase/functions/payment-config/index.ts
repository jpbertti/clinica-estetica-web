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
import {
  createWebhook,
  deleteWebhook,
  randomToken,
  validateApiKey,
  type AsaasAmbiente,
} from '../_shared/asaas.ts';
import { withAuth } from '../_shared/auth.ts';
import { comCors, fail, json } from '../_shared/http.ts';

type Corpo = { action: string; clinicaId: string; ambiente: string; chaveApi: string };

/** Chave e webhook guardados no Vault (rpc pagamento_segredos). */
type Segredos = { chave_api: string | null; webhook_id: string | null; ambiente: string | null };

Deno.serve(comCors(withAuth<Corpo>(async ({ user, asUser, svc, corpo: body }) => {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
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
  const old = atual as Segredos | null;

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
      name: 'Lembrê',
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
})));
