// Regra da Edge Function payment-config, sem import remoto, para os testes
// (src/edge/paymentConfig.test.ts). O index.ts liga o Supabase e o Asaas.
import type * as Asaas from '../_shared/asaas.ts';
import type { AsaasAmbiente } from '../_shared/asaas.ts';
import { fail, json } from '../_shared/http.ts';
import type { SupabaseClient } from '../_shared/tipos.ts';

export type CorpoConfig = { action: string; clinicaId: string; ambiente: string; chaveApi: string };

/** Chave e webhook guardados no Vault (rpc pagamento_segredos). */
type Segredos = { chave_api: string | null; webhook_id: string | null; ambiente: string | null };

export type DepsConfig = {
  /** Quem chamou (JWT já conferido). */
  usuario: { id: string; email?: string | null };
  /** Cliente com o JWT de quem chamou: is_clinic_admin e is_super_admin usam auth.uid(). */
  asUser: SupabaseClient;
  /** Cliente service_role (Vault). */
  svc: SupabaseClient;
  supabaseUrl: string;
  asaas: Pick<typeof Asaas, 'validateApiKey' | 'createWebhook' | 'deleteWebhook' | 'randomToken'>;
};

/**
 * Erro do banco ou do Asaas: o texto cru fica só no log da função; o
 * navegador recebe o código, que a tela traduz (auditoria 12/12, V10).
 */
function falhaInterna(code: 'db_error' | 'webhook_error', detalhe: unknown): Response {
  const texto = detalhe instanceof Error ? detalhe.message : typeof detalhe === 'object' && detalhe && 'message' in detalhe ? String((detalhe as { message: unknown }).message) : String(detalhe);
  console.error(`[payment-config] ${code}:`, texto);
  return fail(code);
}

const ambienteDe = (v: unknown): AsaasAmbiente => (v === 'producao' ? 'producao' : 'sandbox');

export async function configurarPagamento(body: Partial<CorpoConfig>, deps: DepsConfig): Promise<Response> {
  const { asUser, svc, asaas, usuario } = deps;
  const clinicaId = String(body?.clinicaId ?? '');
  const action = String(body?.action ?? '');
  if (!clinicaId) return fail('invalid_input');

  const [{ data: isAdmin }, { data: isSuper }] = await Promise.all([
    asUser.rpc('is_clinic_admin', { p_clinica: clinicaId }),
    asUser.rpc('is_super_admin'),
  ]);
  if (isAdmin !== true && isSuper !== true) return fail('forbidden');

  if (action !== 'remover' && action !== 'salvar') return fail('invalid_input');

  const { data: atual } = await svc.rpc('pagamento_segredos', { p_clinica: clinicaId }).maybeSingle();
  const old = atual as Segredos | null;

  if (action === 'remover') {
    if (old?.chave_api && old?.webhook_id) {
      await asaas.deleteWebhook(ambienteDe(old.ambiente), old.chave_api, old.webhook_id).catch(() => {});
    }
    const { error } = await svc.rpc('pagamento_remover_segredos', { p_clinica: clinicaId });
    if (error) return falhaInterna('db_error', error);
    return json({ ok: true });
  }

  const chaveApi = String(body?.chaveApi ?? '').trim();
  const ambiente = ambienteDe(body?.ambiente);
  if (chaveApi.length < 20) return fail('invalid_key');
  if (!(await asaas.validateApiKey(ambiente, chaveApi))) return fail('invalid_key');

  // Remove o webhook anterior (mesma conta) para não acumular cadastros.
  if (old?.chave_api && old?.webhook_id) {
    await asaas.deleteWebhook(ambienteDe(old.ambiente), old.chave_api, old.webhook_id).catch(() => {});
  }

  const token = asaas.randomToken(32); // 64 caracteres hex
  let webhookId: string;
  try {
    webhookId = await asaas.createWebhook(ambiente, chaveApi, {
      name: 'Lembrê',
      url: `${deps.supabaseUrl}/functions/v1/asaas-webhook?c=${clinicaId}`,
      email: usuario.email ?? '',
      authToken: token,
    });
  } catch (e) {
    return falhaInterna('webhook_error', e);
  }

  const { error } = await svc.rpc('pagamento_salvar_segredos', {
    p_clinica: clinicaId,
    p_ambiente: ambiente,
    p_chave_api: chaveApi,
    p_token: token,
    p_webhook_id: webhookId,
  });
  if (error) {
    await asaas.deleteWebhook(ambiente, chaveApi, webhookId).catch(() => {});
    return falhaInterna('db_error', error);
  }

  return json({ ok: true, chaveFinal: chaveApi.slice(-4) });
}
