// Auditoria 12/2026, P-16: lista de espera.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';
import { arg, eq, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import AdminListaEsperaPage from './AdminListaEsperaPage';

const fila = [
  { id: 'e1', clinica_id: 'cl1', cliente_id: 'ana', servico_id: 's1', profissional_id: 'p1', dias_semana: [2], hora_inicio: '09:00:00', hora_fim: '12:00:00',
    status: 'aguardando', criado_em: '2026-12-01T12:00:00Z', cliente: { nome_completo: 'Ana Prado', telefone: '11911112222' }, servico: { nome: 'Peeling' }, profissional: { nome_completo: 'Bruna' } },
  { id: 'e2', clinica_id: 'cl1', cliente_id: 'bia', dias_semana: [], status: 'aguardando', criado_em: '2026-12-02T12:00:00Z',
    cliente: { nome_completo: 'Bia Lima', telefone: '11933334444' } },
];
let itens: typeof fila | Record<string, unknown>[];
let erroAoGravar: boolean;
const gravou = (metodo: string) => sb.de('lista_espera').find((c) => c.chamadas.some((x) => x.m === metodo));

function abrir(caminho = '/admin/lista-espera') {
  return abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminListaEsperaPage />
    </QueryClientProvider>,
    { caminho },
  );
}

beforeEach(() => {
  sb.limpar();
  vi.clearAllMocks();
  itens = fila;
  erroAoGravar = false;
  useAuth.setState({ clinicaAtivaId: 'cl1', userId: 'u1', userTipo: 'admin' });
  sb.responder((c) => {
    if (c.alvo === 'lista_espera') {
      if (c.chamadas.some((x) => ['update', 'delete', 'insert'].includes(x.m))) {
        return erroAoGravar ? { error: { code: '42501', message: 'negado' } } : { data: fila[1] };
      }
      return { data: itens };
    }
    if (c.alvo === 'rpc:buscar_clientes') return { data: [{ id: 'cida', nome_completo: 'Cida Reis', email: 'c@x.test', telefone: '11955556666', vinculado: true }] };
    return { data: [] };
  });
});

describe('lista de espera', () => {
  it('busca por telefone e filtra pelo dia; quem não marcou dia serve para qualquer um', async () => {
    const { user } = abrir();
    expect(await screen.findByText('2 clientes na fila')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /segunda/i })[0]);
    expect(screen.queryByText('Ana Prado')).toBeNull();
    expect(screen.getByText('Bia Lima')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /limpar/i }));
    await user.type(screen.getByRole('searchbox'), '1111');
    expect(screen.getByText('Ana Prado')).toBeInTheDocument();
    expect(screen.queryByText('Bia Lima')).toBeNull();
  });

  it.each([
    ['/admin/lista-espera', '/admin/agendamentos/novo'],
    ['/profissional/lista-espera', '/profissional/novo-agendamento'],
  ])('encaixar em %s marca, avisa a cliente e leva os dados para %s', async (caminho, destino) => {
    const { user, onde, estado } = abrir(caminho);
    await user.click((await screen.findAllByRole('button', { name: 'Encaixar' }))[0]);
    await waitFor(() => expect(onde()).toBe(destino));
    expect(arg(gravou('update'), 'update')).toEqual({ status: 'encaixado' });
    expect(eq(gravou('update'), 'id')).toBe('e1');
    expect(estado().waitlist).toEqual({ clienteId: 'ana', clienteNome: 'Ana Prado', servicoId: 's1', profissionalId: 'p1' });
  });

  it('se o banco recusa o encaixe, a pessoa continua na tela e ninguém é avisado', async () => {
    erroAoGravar = true;
    const { user, onde } = abrir();
    await user.click((await screen.findAllByRole('button', { name: 'Encaixar' }))[0]);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(onde()).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
    expect(sb.consultas.some((c) => /notifica/.test(c.alvo))).toBe(false);
  });

  it('adicionar exige a cliente e um horário que faça sentido', async () => {
    itens = [];
    const { user } = abrir();
    expect(await screen.findByText('Lista de espera vazia.')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Adicionar' })[0]);
    const janela = await screen.findByRole('dialog', { name: 'Adicionar à lista de espera' });
    const salvar = within(janela).getByRole('button', { name: 'Adicionar' });
    await user.click(salvar);
    expect(toast.error).toHaveBeenLastCalledWith('Selecione o cliente.');

    await user.click(within(janela).getByRole('button', { name: /Selecionar cliente/i }));
    await user.click(await screen.findByText('Cida Reis'));
    await user.type(within(janela).getByLabelText('Horário de (opcional)'), '14:00');
    await user.type(within(janela).getByLabelText('Horário até (opcional)'), '10:00');
    await user.click(salvar);
    expect(toast.error).toHaveBeenLastCalledWith('O horário final deve ser maior que o inicial.');
    expect(gravou('insert')).toBeUndefined();

    await user.clear(within(janela).getByLabelText('Horário até (opcional)'));
    await user.type(within(janela).getByLabelText('Horário até (opcional)'), '18:00');
    await user.click(salvar);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Cliente adicionado à lista de espera.'));
    expect(arg(gravou('insert'), 'insert')).toMatchObject({ clinica_id: 'cl1', cliente_id: 'cida', hora_inicio: '14:00', hora_fim: '18:00', servico_id: null });
  });

  it('remover só depois de confirmar', async () => {
    const { user } = abrir();
    await user.click((await screen.findAllByRole('button', { name: 'Remover' }))[1]);
    expect(gravou('delete')).toBeUndefined();
    const janela = await screen.findByRole('dialog');
    expect(janela).toHaveTextContent('Bia Lima');
    await user.click(within(janela).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(eq(gravou('delete'), 'id')).toBe('e2'));
  });
});
