// Corrigir os dados da cliente (T-30): só o que o banco permite para esta clínica.
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { EditarDadosCliente } from './EditarDadosCliente';

const cliente = { id: 'cli1', nomeCompleto: 'Ana Prado', telefone: '11955550001', email: 'ana@errado.test', tipo: 'cliente' } as never;
const onSalvo = vi.fn();

const abrir = (pode: { dados: boolean; email: boolean }) => {
  sb.responder({ 'rpc:edicao_da_cliente': { data: pode } });
  return abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EditarDadosCliente clinicaId="c1" client={cliente} onSalvo={onSalvo} />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  sb.limpar();
  onSalvo.mockClear();
});

describe('editar dados da cliente', () => {
  it('nunca entrou no app: corrige telefone e e-mail', async () => {
    const { user } = abrir({ dados: true, email: true });
    await user.click(await screen.findByRole('button', { name: 'Editar dados' }));
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    const tel = screen.getByLabelText('Telefone');
    await user.clear(tel);
    await user.type(tel, '1195555');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await user.type(tel, '0002');
    const email = screen.getByLabelText('E-mail');
    await user.clear(email);
    await user.type(email, 'Ana@certo.test');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(onSalvo).toHaveBeenCalled());
    expect(arg(sb.de('rpc:editar_cliente')[0], 'rpc')).toEqual({
      p_clinica: 'c1', p_cliente: 'cli1', p_nome: 'Ana Prado', p_telefone: '(11) 95555-0002', p_email: 'ana@certo.test',
    });
    expect(onSalvo).toHaveBeenCalledWith({ nomeCompleto: 'Ana Prado', telefone: '(11) 95555-0002', email: 'ana@certo.test' });
  });

  it('já usa o app: o e-mail fica travado, e o banco não recebe e-mail nenhum', async () => {
    const { user } = abrir({ dados: true, email: false });
    await user.click(await screen.findByRole('button', { name: 'Editar dados' }));
    expect(screen.getByLabelText('E-mail')).toBeDisabled();
    expect(screen.getByText(/Só ela pode trocar/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nome completo'), ' Lima');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sb.de('rpc:editar_cliente')).toHaveLength(1));
    expect(arg(sb.de('rpc:editar_cliente')[0], 'rpc')).toMatchObject({ p_nome: 'Ana Prado Lima', p_telefone: '11955550001', p_email: undefined });
  });

  it('a clínica não pode mudar: explica, sem botão', async () => {
    abrir({ dados: false, email: false });
    expect(await screen.findByText(/Só a própria cliente pode mudar/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar dados' })).toBeNull();
  });
});
