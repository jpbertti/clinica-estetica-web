// Cadastro manual de cliente: o e-mail é opcional (decisão de 06/12). Sem
// e-mail, a cliente entra com o e-mail interno e a equipe põe o real depois.
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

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
  sb.responder({ [RPC]: { data: 'novo-id' } });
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

  it('com e-mail: mostra e-mail e senha para copiar', async () => {
    await preencher('joana@exemplo.com');
    expect(await screen.findByText('Cliente cadastrado!')).toBeInTheDocument();
    expect(enviado()).toMatchObject({ p_email: 'joana@exemplo.com' });
    expect(screen.getByRole('button', { name: 'Copiar credenciais' })).toBeInTheDocument();
  });

  it('e-mail digitado errado ainda é recusado', async () => {
    await preencher('joana@');
    expect(sb.de(RPC)).toHaveLength(0);
  });
});
