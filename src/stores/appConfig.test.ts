// Auditoria 12/12, bug 1 (10.8): na página pública da clínica, o visitante sem
// login chamava config_financeira (só para membros) e levava 401 no console.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from './auth';
import { useAppConfig } from './appConfig';

beforeEach(() => {
  sb.limpar();
  sb.responder({
    configuracoes_clinica: { data: { id: 'cfg1', clinica_id: 'c1', nome_comercial: 'Bella' } },
    'rpc:config_financeira': { data: [{ taxa_pix: 1.5, taxa_debito: 2, taxa_credito: 3, desconto_maximo_percentual: 20 }] },
  });
});

describe('config da clínica', () => {
  it('visitante sem login não chama config_financeira', async () => {
    useAuth.setState({ isAuthenticated: false, userId: null } as never);
    await useAppConfig.getState().loadConfig('c1');
    expect(sb.de('rpc:config_financeira')).toHaveLength(0);
    expect(useAppConfig.getState()).toMatchObject({ nomeComercial: 'Bella', loaded: true });
  });

  it('com login, busca as taxas', async () => {
    useAuth.setState({ isAuthenticated: true, userId: 'u1' } as never);
    await useAppConfig.getState().loadConfig('c1');
    expect(sb.de('rpc:config_financeira')).toHaveLength(1);
  });
});
