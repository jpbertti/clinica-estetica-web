import { supabase } from '@/lib/supabase';
import { captureError } from '@/lib/monitoring';
import { unwrap } from '@/lib/appError';

/**
 * Versão vigente da Política de Privacidade + Termos de Uso. Ao publicar uma nova
 * versão, atualize esta data — novos aceites passam a registrar a versão nova.
 */
export const CONSENT_VERSION = '2026-12-05';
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
      p_user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 400) : undefined,
    });
  } catch (e) {
    // Não bloqueia o cadastro: segue, mas fica registrado.
    captureError(e, { onde: 'lgpd.registrarConsentimento' });
  }
}

/** Exporta todos os dados pessoais do titular autenticado (LGPD) como objeto. */
export async function exportarMeusDados(): Promise<unknown> {
  const data = await unwrap(supabase.rpc('exportar_meus_dados'));
  return data;
}

/** Baixa os dados do titular como arquivo JSON. */
export async function baixarMeusDados(): Promise<void> {
  const dados = await exportarMeusDados();
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Exclui (anonimiza) a conta do titular autenticado. Irreversível. */
export async function excluirMeusDados(): Promise<void> {
  await unwrap(supabase.rpc('excluir_meus_dados'));
}
