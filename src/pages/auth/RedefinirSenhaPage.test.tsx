// Tela que abre pelo link do e-mail: redefinir a senha (Esqueci a senha) ou
// criar a primeira senha (auditoria 12/12, V6: conta criada pela clínica).
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import RedefinirSenhaPage from './RedefinirSenhaPage';

const updatePassword = vi.fn();
const logout = vi.fn();

function comSessao(ativa: boolean) {
  useAuth.setState({
    updatePassword,
    logout,
    clearRecoveryMode: vi.fn(),
    recoveryMode: ativa,
    isAuthenticated: ativa,
    userEmail: ativa ? 'lia@bella.com.br' : null,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  updatePassword.mockResolvedValue(undefined);
  logout.mockResolvedValue(undefined);
});

describe('criar ou redefinir a senha', () => {
  it('pelo link do convite: "Crie sua senha"', async () => {
    comSessao(true);
    abrirTela(<RedefinirSenhaPage />, { caminho: '/redefinir-senha?convite=1', rota: '/redefinir-senha' });
    expect(await screen.findByRole('heading', { name: 'Crie sua senha' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar senha' })).toBeInTheDocument();
    expect(screen.getByText('lia@bella.com.br')).toBeInTheDocument();
  });

  it('pelo "Esqueci a senha": continua "senha nova"', async () => {
    comSessao(true);
    abrirTela(<RedefinirSenhaPage />, { caminho: '/redefinir-senha', rota: '/redefinir-senha' });
    expect(await screen.findByRole('button', { name: 'Salvar senha nova' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Crie sua senha' })).not.toBeInTheDocument();
  });

  it('link vencido ou já usado (sem sessão): explica e leva ao "Esqueci a senha"', async () => {
    comSessao(false);
    abrirTela(<RedefinirSenhaPage />, { caminho: '/redefinir-senha?convite=1', rota: '/redefinir-senha' });
    expect(await screen.findByRole('heading', { name: 'Este link não vale mais' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir um novo link' })).toHaveAttribute('href', '/esqueci-senha');
    expect(screen.queryByLabelText('Nova senha')).not.toBeInTheDocument();
  });
});
