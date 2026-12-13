// Permissões conferidas pelo banco. Sem import remoto, para os testes
// (vitest) importarem direto (src/edge/permissao.test.ts).
import type { SupabaseClient } from './tipos.ts';

/**
 * Quem chamou é admin da clínica? Pergunta ao `is_clinic_admin` com o JWT de
 * quem chamou (`asUser`): vínculo de admin ativo, perfil ativo e 2FA em dia
 * para quem o ativou (auditoria 12/12, V12). Erro conta como não.
 */
export async function ehAdminDaClinica(asUser: SupabaseClient, clinicaId: string): Promise<boolean> {
  const { data, error } = await asUser.rpc('is_clinic_admin', { p_clinica: clinicaId });
  return !error && data === true;
}
