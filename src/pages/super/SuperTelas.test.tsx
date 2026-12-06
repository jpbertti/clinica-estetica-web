// 6.17: telas do super admin.
// - Clientes: nome em Playfair verde; plural certo ("2 cadastrados", "1 agendamento").
// - Formulário de clínica: telefone já formatado; membros com nome em Playfair verde.
// - Painel: meses do gráfico por nome ("jul"), não "07-01".
import { screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { mesCurto } from '@/utils/format';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/repositories/superAdmin', () => ({
  superAdminRepo: {
    listClientes: async () => [
      { id: 'k1', nome: 'Maria Lima', email: 'maria@exemplo.com', ativo: true, criadoEm: '2026-04-02', totalAgendamentos: 1, clinicasDistintas: 1, totalGasto: 150 },
      { id: 'k2', nome: 'Joana Reis', email: 'joana@exemplo.com', ativo: true, criadoEm: '2026-04-02', totalAgendamentos: 12, clinicasDistintas: 1, totalGasto: 0 },
    ],
  },
}));
vi.mock('@/repositories/clinicas', () => ({
  clinicasRepo: {
    getById: async () => ({ id: 'c1', nomeComercial: 'Bellora', slug: 'bellora', telefone: '1236334455', whatsapp: '12988887777', ativo: true }),
    listMembersOf: async () => [{ profissionalId: 'a1', nome: 'Joana Admin', email: 'joana@bellora.com', papel: 'admin', avatarUrl: null }],
  },
}));

import SuperClientesPage from './SuperClientesPage';
import SuperClinicaFormPage from './SuperClinicaFormPage';

const comQuery = (el: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>;

describe('super admin', () => {
  it('clientes: nome em Playfair verde e plural certo', async () => {
    abrirTela(comQuery(<SuperClientesPage />));
    expect(await screen.findByText('Maria Lima')).toHaveClass('font-display', 'font-bold', 'text-primary');
    expect(screen.getByText('2 cadastrados')).toBeInTheDocument();
    expect(screen.getByText('1 agendamento')).toBeInTheDocument();
    expect(screen.getByText('12 agendamentos')).toBeInTheDocument();
  });

  it('formulário da clínica: telefones formatados e membro em Playfair verde', async () => {
    abrirTela(comQuery(<SuperClinicaFormPage />), { caminho: '/super/clinicas/c1', rota: '/super/clinicas/:id' });
    expect(await screen.findByDisplayValue('(12) 3633-4455')).toBeInTheDocument();
    expect(screen.getByDisplayValue('(12) 98888-7777')).toBeInTheDocument();
    expect(await screen.findByText('Joana Admin')).toHaveClass('font-display', 'font-bold', 'text-primary');
  });

  it('painel: mês do gráfico pelo nome', () => {
    expect(mesCurto('2026-07-01')).toBe('jul');
    expect(mesCurto('2026-12')).toBe('dez');
  });
});
