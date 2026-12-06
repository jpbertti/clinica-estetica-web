// 6.16: uma confirmação de saída só, nos três perfis.
// O "Sair" de Escolher clínica saía direto; agora pede a mesma confirmação
// (diálogo de perigo) dos menus.
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { ConfirmHost } from '@/components/dialogs/ConfirmDialog';
import EscolherClinicaPage from './EscolherClinicaPage';

const logout = vi.fn(async () => {});

beforeEach(() => {
  logout.mockClear();
  useAuth.setState({ userNome: 'Joana Admin', clinicasAcessiveis: [], logout } as never);
});

const abrir = () =>
  abrirTela(
    <>
      <EscolherClinicaPage />
      <ConfirmHost />
    </>,
    { caminho: '/escolher-clinica' },
  );

describe('sair em Escolher clínica', () => {
  it('pede confirmação antes de sair; "Ficar" não sai', async () => {
    const { user } = abrir();
    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByText('Sair da conta?')).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Ficar' }));
    expect(logout).not.toHaveBeenCalled();
  });

  it('confirmando, sai e volta para o login', async () => {
    const { user, onde } = abrir();
    await user.click(screen.getByRole('button', { name: 'Sair' }));
    await user.click(await screen.findByRole('button', { name: 'Sair da conta' }));
    expect(logout).toHaveBeenCalled();
    expect(onde()).toBe('/login');
  });
});
