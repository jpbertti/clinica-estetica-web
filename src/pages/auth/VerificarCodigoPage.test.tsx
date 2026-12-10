// Segunda etapa do login (2FA): código de 6 dígitos do app autenticador.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import VerificarCodigoPage from './VerificarCodigoPage';

const verificar = vi.fn();
const logout = vi.fn();

function abrir(state?: unknown) {
  return abrirTela(<VerificarCodigoPage />, { state });
}

beforeEach(() => {
  verificar.mockReset().mockResolvedValue(undefined);
  logout.mockReset().mockResolvedValue(undefined);
  useAuth.setState({
    verificarCodigo2fa: verificar,
    logout,
    isAdmin: () => true,
    isProfissional: () => false,
    isSuperAdmin: () => false,
    clinicasAcessiveis: [],
    clinicaAtivaId: null,
  } as never);
});

describe('tela do código', () => {
  it('código incompleto: avisa e não confere', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Código de 6 dígitos'), '123');
    await t.user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Digite os 6 números do código.')).toBeInTheDocument();
    expect(verificar).not.toHaveBeenCalled();
  });

  it('campo pronto para o código do celular', () => {
    abrir();
    const campo = screen.getByLabelText('Código de 6 dígitos');
    expect(campo).toHaveAttribute('autocomplete', 'one-time-code');
    expect(campo).toHaveAttribute('inputmode', 'numeric');
  });

  it('código certo (com espaço, como o app mostra): entra e vai para a área do papel', async () => {
    const t = abrir();
    await t.user.type(screen.getByLabelText('Código de 6 dígitos'), '123 456');
    await t.user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(t.onde()).toBe('/admin'));
    expect(verificar).toHaveBeenCalledWith('123456');
  });

  it('cliente volta para a tela de onde veio', async () => {
    useAuth.setState({ isAdmin: () => false } as never);
    const t = abrir({ from: '/c/bella/agendar', fromState: { servicoId: 's1' } });
    await t.user.type(screen.getByLabelText('Código de 6 dígitos'), '123456');
    await t.user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(t.onde()).toBe('/c/bella/agendar'));
    expect(t.estado()).toEqual({ servicoId: 's1' });
  });

  it('código errado: mostra o aviso e limpa o campo', async () => {
    verificar.mockRejectedValue({ message: 'Invalid TOTP code entered', code: 'mfa_verification_failed', status: 422 });
    const t = abrir();
    await t.user.type(screen.getByLabelText('Código de 6 dígitos'), '000000');
    await t.user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText(/Código errado ou vencido/)).toBeInTheDocument();
    expect(screen.getByLabelText('Código de 6 dígitos')).toHaveValue('');
  });

  it('sair volta para o login', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Sair e entrar com outra conta' }));
    await waitFor(() => expect(t.onde()).toBe('/login'));
    expect(logout).toHaveBeenCalled();
  });
});
