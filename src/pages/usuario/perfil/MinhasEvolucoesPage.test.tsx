// Minhas evoluções (item 11.3): a cliente lê produto, lote e orientações,
// sem os parâmetros do aparelho, e não tem como editar nada.
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import { useAuth } from '@/stores/auth';
import MinhasEvolucoesPage from './MinhasEvolucoesPage';

beforeEach(() => {
  sb.limpar();
  useAuth.setState({ userId: 'cli1' } as never);
});

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return abrirTela(
    <QueryClientProvider client={qc}>
      <MinhasEvolucoesPage />
    </QueryClientProvider>,
    { caminho: '/minhas-evolucoes' },
  );
}

describe('minhas evoluções', () => {
  it('mostra o atendimento, o produto com lote e o adendo, sem botão de editar', async () => {
    sb.responder({
      'rpc:minhas_evolucoes': {
        data: [
          {
            id: 'ev1',
            clinica_id: 'c1',
            clinica_nome: 'Bella Estética',
            agendamento_id: 'ag1',
            data_atendimento: '2026-12-10T12:00:00Z',
            profissional_nome: 'Ana Souza',
            servico_nome: 'Toxina botulínica',
            procedimento: 'Toxina no terço superior.',
            areas: ['Testa', 'Glabela'],
            intercorrencias: null,
            orientacoes: 'Não deitar por 4 horas.',
            produtos: [{ produto: 'Toxina 100U', lote: 'C3456A', validade: '2027-08-31', quantidade: 24, unidade: 'U' }],
            adendos: [{ texto: 'Correção: foram 22 U.', criado_em: '2026-12-12T10:00:00Z' }],
          },
        ],
      },
    });
    abrir();
    expect(await screen.findByText('Toxina botulínica')).toBeInTheDocument();
    expect(screen.getByText(/Lote C3456A · Validade 31\/08\/2027 · 24 U/)).toBeInTheDocument();
    expect(screen.getByText('Testa, Glabela')).toBeInTheDocument();
    expect(screen.getByText('Não deitar por 4 horas.')).toBeInTheDocument();
    expect(screen.getByText(/Correção: foram 22 U./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /salvar|editar|adendo/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('sem evolução ainda', async () => {
    sb.responder({ 'rpc:minhas_evolucoes': { data: [] } });
    abrir();
    expect(await screen.findByText('Nenhuma evolução ainda')).toBeInTheDocument();
  });
});
