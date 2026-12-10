// Ligar e desligar a verificação em duas etapas (opcional) com o Google Authenticator.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/lib/mfa', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mfa')>()),
  fatorAtivo: vi.fn(),
  iniciarCadastro: vi.fn(),
  confirmarCadastro: vi.fn(),
  desativar: vi.fn(),
}));

import { confirmarCadastro, desativar, fatorAtivo, iniciarCadastro } from '@/lib/mfa';
import DuasEtapasPage from './DuasEtapasPage';

beforeEach(() => {
  vi.mocked(fatorAtivo).mockReset().mockResolvedValue(null);
  vi.mocked(iniciarCadastro).mockReset().mockResolvedValue({ factorId: 'f9', qrCode: 'data:image/svg+xml;qr', segredo: 'JBSWY3DP' });
  vi.mocked(confirmarCadastro).mockReset().mockResolvedValue(undefined);
  vi.mocked(desativar).mockReset().mockResolvedValue(undefined);
});

describe('verificação em duas etapas', () => {
  it('desligada: ativar mostra o QR code e a chave', async () => {
    const t = abrirTela(<DuasEtapasPage />);
    expect(await screen.findByText('Desligada')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Ativar' }));
    expect(await screen.findByAltText('QR code para ler no app autenticador')).toHaveAttribute('src', 'data:image/svg+xml;qr');
    expect(screen.getByText('JBSWY3DP')).toBeInTheDocument();
  });

  it('confirma com o código do app e passa a ligada', async () => {
    const t = abrirTela(<DuasEtapasPage />);
    await t.user.click(await screen.findByRole('button', { name: 'Ativar' }));
    await t.user.type(await screen.findByLabelText('Código de 6 dígitos'), '123456');
    await t.user.click(screen.getByRole('button', { name: 'Confirmar e ativar' }));
    expect(await screen.findByText('Ligada')).toBeInTheDocument();
    expect(confirmarCadastro).toHaveBeenCalledWith('f9', '123456');
  });

  it('código errado: avisa e continua no cadastro', async () => {
    vi.mocked(confirmarCadastro).mockRejectedValue({ message: 'Invalid TOTP code entered', code: 'mfa_verification_failed' });
    const t = abrirTela(<DuasEtapasPage />);
    await t.user.click(await screen.findByRole('button', { name: 'Ativar' }));
    await t.user.type(await screen.findByLabelText('Código de 6 dígitos'), '000000');
    await t.user.click(screen.getByRole('button', { name: 'Confirmar e ativar' }));
    expect(await screen.findByText(/Código errado ou vencido/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar e ativar' })).toBeInTheDocument();
  });

  it('ligada: desativar pede confirmação e desliga', async () => {
    vi.mocked(fatorAtivo).mockResolvedValue('f2');
    const t = abrirTela(<DuasEtapasPage />);
    await t.user.click(await screen.findByRole('button', { name: 'Desativar' }));
    expect(desativar).not.toHaveBeenCalled();
    const botoes = await screen.findAllByRole('button', { name: 'Desativar' });
    await t.user.click(botoes[botoes.length - 1]);
    await waitFor(() => expect(desativar).toHaveBeenCalledWith('f2'));
    expect(await screen.findByText('Desligada')).toBeInTheDocument();
  });
});
