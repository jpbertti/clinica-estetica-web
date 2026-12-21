// Cadastro manual de cliente: o e-mail é opcional (decisão de 06/12). Sem
// e-mail, a cliente entra com o e-mail interno e a equipe põe o real depois.
// Auditoria 12/12, V6: a equipe não vê nem define senha; com e-mail, ela
// recebe o link para criar a dela.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminAddClientePage from './AdminAddClientePage';

const RPC = 'rpc:cadastrar_cliente_clinica';
const enviado = () => sb.de(RPC)[0]?.chamadas[0].a[0] as Record<string, unknown> | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  useAuth.setState({ userId: 'adm1', clinicaAtivaId: 'c1' } as never);
  sb.responder({ [RPC]: { data: 'novo-id' }, 'rpc:preencher_nascimento_cliente': { data: null } });
});

async function preencher(email: string) {
  const t = abrirTela(<AdminAddClientePage />, { caminho: '/admin/clientes/novo' });
  await t.user.type(await screen.findByLabelText(/Nome/), 'Joana Prado');
  await t.user.type(screen.getByLabelText(/Telefone/), '11988887777');
  if (email) await t.user.type(screen.getByLabelText(/E-mail/), email);
  await t.user.click(screen.getByRole('button', { name: 'Cadastrar cliente' }));
  return t;
}

describe('cadastro manual', () => {
  it('sem e-mail: cadastra e avisa como pôr o e-mail depois', async () => {
    await preencher('');
    expect(await screen.findByText('Cliente cadastrado!')).toBeInTheDocument();
    expect(enviado()).toMatchObject({ p_clinica: 'c1', p_email: '', p_nome: 'Joana Prado' });
    expect(screen.getByText(/cadastrada sem e-mail/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar credenciais' })).not.toBeInTheDocument();
  });

  it('com e-mail: avisa que ela recebe o link para criar a senha; nada de senha na tela', async () => {
    await preencher('joana@exemplo.com');
    expect(await screen.findByText('Cliente cadastrado!')).toBeInTheDocument();
    expect(enviado()).toMatchObject({ p_email: 'joana@exemplo.com', p_password: '' });
    expect(screen.getByText('Enviamos um e-mail para joana@exemplo.com com o link para ela criar a senha.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar credenciais' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Senha/)).not.toBeInTheDocument();
  });

  it('o formulário não tem campo de senha', async () => {
    abrirTela(<AdminAddClientePage />, { caminho: '/admin/clientes/novo' });
    await screen.findByLabelText(/Nome/);
    expect(screen.queryByLabelText('Senha de acesso')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gerar nova senha' })).not.toBeInTheDocument();
  });

  it('com data de nascimento: grava a data na cliente criada (12.3)', async () => {
    const t = abrirTela(<AdminAddClientePage />, { caminho: '/admin/clientes/novo' });
    await t.user.type(await screen.findByLabelText(/Nome/), 'Joana Prado');
    await t.user.type(screen.getByLabelText(/Telefone/), '11988887777');
    fireEvent.change(screen.getByLabelText('Data de nascimento'), { target: { value: '1992-08-09' } });
    await t.user.click(screen.getByRole('button', { name: 'Cadastrar cliente' }));
    expect(await screen.findByText('Cliente cadastrado!')).toBeInTheDocument();
    await waitFor(() => expect(sb.de('rpc:preencher_nascimento_cliente')).toHaveLength(1));
    expect(arg(sb.de('rpc:preencher_nascimento_cliente')[0], 'rpc')).toEqual({
      p_clinica: 'c1',
      p_cliente: 'novo-id',
      p_data: '1992-08-09',
    });
  });

  it('sem data de nascimento: não chama o preenchimento', async () => {
    await preencher('');
    expect(await screen.findByText('Cliente cadastrado!')).toBeInTheDocument();
    expect(sb.de('rpc:preencher_nascimento_cliente')).toHaveLength(0);
  });

  it('e-mail digitado errado ainda é recusado', async () => {
    await preencher('joana@');
    expect(sb.de(RPC)).toHaveLength(0);
  });
});
