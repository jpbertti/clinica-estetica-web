// Pendentes do painel seguem as regras da agenda (T-27): nada de concluir o que
// ainda não aconteceu, e concluir passa pelo pagamento.
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import { PendingAppointmentsCard } from './PendingAppointmentsCard';

const linha = (id: string, cliente: string, dias: number) => ({
  id, clinica_id: 'c1', cliente_id: `cli-${id}`, profissional_id: 'p1', servico_id: 's1', status: 'pendente',
  data_hora: new Date(Date.now() + dias * 86_400_000).toISOString(), valor_total: 100, pago: false,
  cliente: { nome_completo: cliente }, servicos: { nome: 'Limpeza', duracao_minutos: 60 },
});

beforeEach(() => {
  sb.limpar();
  useAuth.setState({ userId: 'adm', userTipo: 'admin', clinicaAtivaId: 'c1', permissoesAtivas: {} } as never);
  sb.responder((c) => {
    if (c.alvo === 'agendamentos') return { data: [linha('ag1', 'Ana de Ontem', -1), linha('ag2', 'Bia da Semana', 5)] };
    return { data: null };
  });
});

const abrirMenu = async (cliente: string) => {
  const t = abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PendingAppointmentsCard />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByRole('button', { name: /2/ })).toBeInTheDocument());
  await t.user.click(screen.getByRole('button', { name: /2/ }));
  const item = (await screen.findByText(cliente)).closest('li') as HTMLElement;
  await t.user.click(within(item).getByRole('button'));
  return t;
};
const gravou = () => sb.de('agendamentos').filter((c) => c.chamadas.some((x) => x.m === 'update'));

describe('pendentes do painel', () => {
  it('atendimento de outro dia: confirma ou cancela, mas não conclui nem marca falta', async () => {
    const t = await abrirMenu('Bia da Semana');
    expect(screen.queryByRole('button', { name: 'Concluir' })).toBeNull();
    expect(screen.queryByRole('button', { name: /falta|não compareceu|no-show/i })).toBeNull();
    await t.user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(gravou()).toHaveLength(1));
    expect(arg(gravou()[0], 'update')).toEqual({ status: 'confirmado' });
  });

  it('atendimento que já aconteceu: concluir pede o pagamento, e sem caixa aberto não grava', async () => {
    const t = await abrirMenu('Ana de Ontem');
    await t.user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(await screen.findByRole('dialog', { name: /caixa/i })).toBeInTheDocument();
    expect(gravou()).toHaveLength(0);
  });
});
