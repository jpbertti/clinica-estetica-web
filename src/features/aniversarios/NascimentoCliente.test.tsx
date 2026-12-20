// Data de nascimento na ficha (12.3): mostra data, idade e o selo do dia; vazia,
// a equipe preenche (preencher_nascimento_cliente).
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { hojeLocal } from '@/features/aniversarios/nascimento';
import { NascimentoCliente } from './NascimentoCliente';

const hoje = hojeLocal();

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  sb.responder({ 'rpc:preencher_nascimento_cliente': { data: null } });
});

describe('data de nascimento na ficha', () => {
  it('com data: mostra a idade e o selo no dia do aniversário', () => {
    abrirTela(<NascimentoCliente clinicaId="c1" clienteId="cli1" inicial={`1990-${hoje.slice(5)}`} />);
    const anos = Number(hoje.slice(0, 4)) - 1990;
    expect(screen.getByText(new RegExp(`${anos} anos`))).toBeInTheDocument();
    expect(screen.getByText('Faz aniversário hoje')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preencher' })).not.toBeInTheDocument();
  });

  it('vazia: a equipe preenche', async () => {
    const t = abrirTela(<NascimentoCliente clinicaId="c1" clienteId="cli1" inicial={null} />);
    expect(screen.getByText('Não informado')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Preencher' }));
    const dialogo = screen.getByRole('dialog');
    fireEvent.change(within(dialogo).getByLabelText('Data de nascimento'), { target: { value: '2999-01-01' } });
    expect(within(dialogo).getByText('Confira a data de nascimento.')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Salvar' })).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText('Data de nascimento'), { target: { value: '1990-03-15' } });
    await t.user.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Data de nascimento salva.'));
    expect(arg(sb.de('rpc:preencher_nascimento_cliente')[0], 'rpc')).toEqual({
      p_clinica: 'c1',
      p_cliente: 'cli1',
      p_data: '1990-03-15',
    });
    expect(screen.getByText(/15\/03\/1990/)).toBeInTheDocument();
  });

  it('sem clínica ativa, não oferece preencher', () => {
    abrirTela(<NascimentoCliente clinicaId={null} clienteId="cli1" inicial={null} />);
    expect(screen.queryByRole('button', { name: 'Preencher' })).not.toBeInTheDocument();
  });
});
