// Verificação em duas etapas no login: com 2FA ligado, a senha certa não
// basta. O app espera o código do app autenticador antes de carregar a conta.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/lib/mfa', () => ({ precisaCodigo: vi.fn(), verificarCodigo: vi.fn() }));

import { sb } from '@/test/supabaseMock';
import { precisaCodigo, verificarCodigo } from '@/lib/mfa';
import { useAuth } from './auth';

const perfil = { id: 'u1', nome_completo: 'Ana', email: 'ana@x.com', tipo: 'admin', ativo: true };

beforeEach(() => {
  sb.limpar();
  vi.mocked(precisaCodigo).mockReset();
  vi.mocked(verificarCodigo).mockReset();
  useAuth.setState({ isAuthenticated: false, mfaPendente: false, userId: null } as never);
  sb.responder({
    'auth:signInWithPassword': { data: { user: { id: 'u1', email: 'ana@x.com' }, session: {} } },
    'auth:getUser': { data: { user: { id: 'u1', email: 'ana@x.com' } } },
    perfis: { data: perfil },
    profissional_clinicas: { data: [] },
  });
});

describe('login com 2FA', () => {
  it('falta o código: não carrega a conta nem autentica', async () => {
    vi.mocked(precisaCodigo).mockResolvedValue(true);
    await expect(useAuth.getState().login('ana@x.com', 'segredo')).resolves.toBe('codigo');
    expect(useAuth.getState()).toMatchObject({ mfaPendente: true, isAuthenticated: false, userId: null });
    expect(sb.de('perfis')).toHaveLength(0);
  });

  it('código certo: conclui a entrada', async () => {
    vi.mocked(precisaCodigo).mockResolvedValue(true);
    await useAuth.getState().login('ana@x.com', 'segredo');
    await useAuth.getState().verificarCodigo2fa('123456');
    expect(verificarCodigo).toHaveBeenCalledWith('123456');
    expect(useAuth.getState()).toMatchObject({ mfaPendente: false, isAuthenticated: true, userId: 'u1' });
  });

  it('código errado: continua esperando o código', async () => {
    vi.mocked(precisaCodigo).mockResolvedValue(true);
    vi.mocked(verificarCodigo).mockRejectedValue(new Error('Invalid TOTP code entered'));
    await useAuth.getState().login('ana@x.com', 'segredo');
    await expect(useAuth.getState().verificarCodigo2fa('000000')).rejects.toThrow();
    expect(useAuth.getState()).toMatchObject({ mfaPendente: true, isAuthenticated: false });
  });

  it('sem 2FA: entra direto, como antes', async () => {
    vi.mocked(precisaCodigo).mockResolvedValue(false);
    await expect(useAuth.getState().login('ana@x.com', 'segredo')).resolves.toBe('ok');
    expect(useAuth.getState()).toMatchObject({ mfaPendente: false, isAuthenticated: true, userId: 'u1' });
  });

  it('sair limpa o código pendente', async () => {
    useAuth.setState({ mfaPendente: true });
    await useAuth.getState().logout();
    expect(useAuth.getState().mfaPendente).toBe(false);
  });
});
