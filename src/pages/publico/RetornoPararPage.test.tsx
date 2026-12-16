// Link "parar de receber" do e-mail de retorno: mostra a clínica, para e volta
// a receber; link inválido avisa sem chamar o banco.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import RetornoPararPage from './RetornoPararPage';

const TOKEN = '11111111-2222-3333-4444-555555555555';
let info: unknown[];

beforeEach(() => {
  sb.limpar();
  info = [{ clinica: 'Clínica Exemplo', recebe: true }];
  sb.responder((c) => {
    if (c.alvo === 'rpc:retorno_info_token') return { data: info };
    if (c.alvo === 'rpc:retorno_definir_por_token') return { data: arg(c, 'rpc').p_recebe };
    return undefined;
  });
});

const abrir = (token = TOKEN) => abrirTela(<RetornoPararPage />, { caminho: `/retorno/parar/${token}`, rota: '/retorno/parar/:token' });

describe('parar de receber os avisos de retorno', () => {
  it('para e volta a receber', async () => {
    const t = abrir();
    expect(await screen.findByRole('heading', { name: 'Clínica Exemplo' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Você recebe os avisos de retorno desta clínica.');
    await t.user.click(screen.getByRole('button', { name: 'Parar de receber' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('você não recebe mais'));
    expect(arg(sb.de('rpc:retorno_definir_por_token')[0], 'rpc')).toEqual({ p_token: TOKEN, p_recebe: false });
    await t.user.click(screen.getByRole('button', { name: 'Voltar a receber' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('você voltou a receber'));
  });

  it('quem já parou vê a opção de voltar', async () => {
    info = [{ clinica: 'Clínica Exemplo', recebe: false }];
    abrir();
    expect(await screen.findByRole('button', { name: 'Voltar a receber' })).toBeInTheDocument();
  });

  it('token desconhecido: link não é mais válido', async () => {
    info = [];
    abrir();
    expect(await screen.findByText('Este link não é mais válido.')).toBeInTheDocument();
  });

  it('token fora do formato nem chama o banco', async () => {
    abrir('abc');
    expect(await screen.findByText('Este link não é mais válido.')).toBeInTheDocument();
    expect(sb.de('rpc:retorno_info_token')).toHaveLength(0);
  });
});
