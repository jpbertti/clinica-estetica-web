// Auditoria 12/12, V12: as funções de assinatura (subscription-create e
// subscription-manage) conferem o admin pelo is_clinic_admin do banco, que
// recusa perfil desativado e quem não passou pelo 2FA. Antes, a consulta
// direta em profissional_clinicas deixava passar um admin desativado.
import { describe, expect, it } from 'vitest';
import { ehAdminDaClinica } from '../../supabase/functions/_shared/permissao.ts';
import { supabaseFalso } from '@/test/supabaseFalso';

type Cliente = Parameters<typeof ehAdminDaClinica>[0];

function comResposta(resposta: { data: unknown; error: { message: string } | null }) {
  const banco = supabaseFalso({}, { rpc: { is_clinic_admin: () => resposta as never } });
  return { banco, asUser: banco.svc as unknown as Cliente };
}

describe('ehAdminDaClinica', () => {
  it('pergunta ao is_clinic_admin com o JWT de quem chamou', async () => {
    const { banco, asUser } = comResposta({ data: true, error: null });
    expect(await ehAdminDaClinica(asUser, 'cl-1')).toBe(true);
    expect(banco.rpcs).toEqual([{ nome: 'is_clinic_admin', args: { p_clinica: 'cl-1' } }]);
  });

  it('recusa quando o banco diz que não é admin (ex.: perfil desativado)', async () => {
    const { asUser } = comResposta({ data: false, error: null });
    expect(await ehAdminDaClinica(asUser, 'cl-1')).toBe(false);
  });

  it('recusa quando a consulta dá erro', async () => {
    const { asUser } = comResposta({ data: null, error: { message: 'falhou' } });
    expect(await ehAdminDaClinica(asUser, 'cl-1')).toBe(false);
  });
});
