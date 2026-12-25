// Auditoria 12/12, V6: o admin não escolhe a senha de quem entra na equipe.
// A pessoa recebe o convite por e-mail e cria a própria senha.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminAddProfissionalPage from './AdminAddProfissionalPage';

const comQuery = (el: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>;

const RPC = 'rpc:register_user_as_admin';

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1' } as never);
  sb.responder({ [RPC]: { data: 'novo-id' } });
});

describe('novo profissional', () => {
  it('sem campo de senha: o e-mail explica o convite', async () => {
    abrirTela(comQuery(<AdminAddProfissionalPage />), { caminho: '/admin/profissionais/novo' });
    await screen.findByLabelText('Nome completo');
    expect(screen.queryByLabelText('Senha de acesso')).not.toBeInTheDocument();
    expect(screen.getByText('A pessoa recebe um convite neste e-mail para criar a própria senha.')).toBeInTheDocument();
  });

  it('cadastra sem senha e avisa que o convite foi enviado', async () => {
    const t = abrirTela(comQuery(<AdminAddProfissionalPage />), { caminho: '/admin/profissionais/novo' });
    await t.user.type(await screen.findByLabelText('Nome completo'), 'Lia Prado');
    await t.user.type(screen.getByLabelText('Cargo'), 'Esteticista');
    await t.user.type(screen.getByLabelText('Telefone'), '11977776666');
    await t.user.type(screen.getByLabelText('E-mail corporativo'), 'lia@bella.com.br');
    await t.user.click(screen.getByRole('button', { name: 'Cadastrar profissional' }));
    await waitFor(() => expect(sb.de(RPC)).toHaveLength(1));
    expect(sb.de(RPC)[0].chamadas[0].a[0]).toMatchObject({ p_email: 'lia@bella.com.br', p_password: '', p_tipo: 'profissional' });
    expect(toast.success).toHaveBeenCalledWith('Profissional cadastrado. Enviamos o convite para lia@bella.com.br.');
  });

  it('a dona usa o próprio e-mail: passa a atender, sem criar outra conta (T-52)', async () => {
    useAuth.setState({ userEmail: 'dona@bella.com.br' } as never);
    const t = abrirTela(comQuery(<AdminAddProfissionalPage />), { caminho: '/admin/profissionais/novo' });
    await t.user.type(await screen.findByLabelText('E-mail corporativo'), 'Dona@bella.com.br');
    await t.user.click(screen.getByRole('button', { name: 'Cadastrar profissional' }));
    await waitFor(() => expect(t.onde()).toBe('/admin/profissionais'));
    expect(sb.de(RPC)).toHaveLength(0);
    const mudou = sb.de('profissional_clinicas').find((c) => c.chamadas.some((x) => x.m === 'update'));
    expect(mudou?.chamadas.find((x) => x.m === 'update')?.a[0]).toEqual({ atende: true });
  });

  it('"Você também atende?" aparece só para a admin que ainda não atende', async () => {
    sb.responder({ profissional_clinicas: { data: { papel: 'admin', ativo: true, atende: false } } });
    const { unmount } = abrirTela(comQuery(<AdminAddProfissionalPage />), { caminho: '/admin/profissionais/novo' });
    expect(await screen.findByRole('button', { name: 'Sim, eu atendo' })).toBeInTheDocument();
    unmount();
    sb.responder({ profissional_clinicas: { data: { papel: 'admin', ativo: true, atende: true } } });
    abrirTela(comQuery(<AdminAddProfissionalPage />), { caminho: '/admin/profissionais/novo' });
    await screen.findByLabelText('E-mail corporativo');
    expect(screen.queryByRole('button', { name: 'Sim, eu atendo' })).not.toBeInTheDocument();
  });
});
