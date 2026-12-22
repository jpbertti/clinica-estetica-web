// 12.5: "Para retornar" no detalhe de Satisfação. Nota de 1 a 3 aparece com o
// WhatsApp da cliente; "Marcar como resolvida" pede uma observação curta.
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { ParaRetornar } from './ParaRetornar';

const LINHA = {
  avaliacao_id: 'av-1',
  agendamento_id: 'ag-1',
  cliente_id: 'cli-1',
  cliente_nome: 'Carla Dias',
  cliente_telefone: '(11) 98888-7777',
  profissional_nome: 'Júlia Lima',
  servico_nome: 'Limpeza de pele',
  data_atendimento: '2026-12-18T13:00:00Z',
  nota: 2,
  comentario: 'Esperei muito',
  criado_em: '2026-12-19T13:00:00Z',
};

const abrir = () =>
  abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ParaRetornar clinicaId="c1" />
    </QueryClientProvider>,
  );

beforeEach(() => sb.limpar());

describe('Para retornar', () => {
  it('mostra a nota baixa com o serviço, a profissional, o comentário e o WhatsApp da cliente', async () => {
    sb.responder({ 'rpc:avaliacoes_para_retornar': { data: [LINHA] } });
    abrir();
    expect(await screen.findByRole('heading', { name: 'Para retornar' })).toBeInTheDocument();
    const linha = screen.getByText('Carla Dias').closest('li') as HTMLElement;
    expect(screen.getByText('Carla Dias')).toHaveClass('font-display', 'text-primary');
    expect(within(linha).getByText('Limpeza de pele · Júlia Lima')).toBeInTheDocument();
    expect(within(linha).getByText('"Esperei muito"')).toBeInTheDocument();
    expect(within(linha).getByLabelText('2 de 5 estrelas')).toBeInTheDocument();
    expect(within(linha).getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/5511988887777');
    expect(sb.de('rpc:avaliacoes_para_retornar')[0].chamadas[0].a[0]).toEqual({ p_clinica: 'c1' });
  });

  it('sem nada para retornar, a seção não aparece', async () => {
    sb.responder({ 'rpc:avaliacoes_para_retornar': { data: [] } });
    abrir();
    await vi.waitFor(() => expect(sb.de('rpc:avaliacoes_para_retornar')).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: 'Para retornar' })).not.toBeInTheDocument();
  });

  it('marcar como resolvida pede a observação e grava com ela', async () => {
    sb.responder({ 'rpc:avaliacoes_para_retornar': { data: [LINHA] }, 'rpc:resolver_avaliacao': { data: null } });
    const { user } = abrir();
    await user.click(await screen.findByRole('button', { name: 'Marcar como resolvida' }));
    const dialogo = screen.getByRole('dialog');
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    expect(within(dialogo).getByText('Conte em poucas palavras o que foi feito.')).toBeInTheDocument();
    expect(sb.de('rpc:resolver_avaliacao')).toHaveLength(0);

    await user.type(within(dialogo).getByLabelText('O que foi feito?'), 'Liguei e remarquei');
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    await vi.waitFor(() => expect(sb.de('rpc:resolver_avaliacao')).toHaveLength(1));
    expect(sb.de('rpc:resolver_avaliacao')[0].chamadas[0].a[0]).toEqual({
      p_avaliacao: 'av-1',
      p_observacao: 'Liguei e remarquei',
    });
  });
});
