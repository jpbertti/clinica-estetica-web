import { supabase } from '@/lib/supabase';

/**
 * Versão vigente da Política de Privacidade + Termos de Uso. Ao publicar uma nova
 * versão, atualize esta data — novos aceites passam a registrar a versão nova.
 */
export const CONSENT_VERSION = '2026-06-04';
export const CONSENT_DOCUMENTO = 'privacidade_termos';

/**
 * Registra o aceite de Política de Privacidade + Termos no banco (LGPD).
 * Best-effort: nunca deve bloquear o cadastro se a gravação falhar.
 */
export async function registrarConsentimento(
  email: string,
  contexto: 'cadastro_cliente' | 'cadastro_clinica',
): Promise<void> {
  try {
    await supabase.rpc('registrar_consentimento', {
      p_email: email,
      p_documento: CONSENT_DOCUMENTO,
      p_versao: CONSENT_VERSION,
      p_contexto: contexto,
      p_user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 400) : null,
    });
  } catch {
    /* não bloqueia o cadastro */
  }
}
