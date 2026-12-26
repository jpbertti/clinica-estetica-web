// T-07: sem internet (ou com o servidor fora do ar) o app deslogava a pessoa ou
// caía no login. A conta continua, e a tela oferece "Tentar de novo".
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/lib/mfa', () => ({ precisaCodigo: vi.fn().mockResolvedValue(false), verificarCodigo: vi.fn() }));

import { sb, type Resposta } from '@/test/supabaseMock';
import { useAppConfig } from './appConfig';
import { useAuth } from './auth';

const user = { id: 'u1', email: 'ana@x.com' };
let perfis: Resposta;

beforeEach(() => {
  sb.limpar();
  useAuth.setState({ isAuthenticated: false, userId: null, falhaDaSessao: null } as never);
  perfis = { error: { message: 'TypeError: Failed to fetch' } };
  sb.responder((c) =>
    c.alvo === 'auth:getSession' ? { data: { session: { user } } }
    : c.alvo === 'auth:getUser' ? { data: { user } }
    : c.alvo === 'perfis' ? perfis
    : c.alvo === 'profissional_clinicas' ? { data: [] }
    : undefined);
});

describe('login salvo e servidor sem responder', () => {
  it('não desloga, guarda a falha e volta quando a leitura funciona', async () => {
    await useAuth.getState().retomarSessao();
    expect(useAuth.getState().isAuthenticated).toBe(false);
    expect(useAuth.getState().falhaDaSessao).toBeTruthy();
    expect(sb.de('auth:signOut')).toHaveLength(0);

    perfis = { data: { id: 'u1', nome_completo: 'Ana', email: 'ana@x.com', tipo: 'cliente', ativo: true } };
    await useAuth.getState().retomarSessao();
    expect(useAuth.getState()).toMatchObject({ isAuthenticated: true, falhaDaSessao: null, userId: 'u1' });
  });

  it('conta que não existe mais continua saindo', async () => {
    perfis = { data: null };
    await useAuth.getState().retomarSessao();
    expect(useAuth.getState().isAuthenticated).toBe(false);
    expect(useAuth.getState().falhaDaSessao).toBeNull();
    expect(sb.de('auth:signOut').length).toBeGreaterThan(0);
  });
});

describe('configurações da clínica', () => {
  it('a leitura falhou: não passa os padrões por dados da clínica', async () => {
    useAppConfig.getState().reset();
    sb.responder({ configuracoes_clinica: { error: { message: 'boom' } } });
    await useAppConfig.getState().loadConfig('c1');
    expect(useAppConfig.getState()).toMatchObject({ loaded: false });
    expect(useAppConfig.getState().falha).toBeTruthy();
  });
});
