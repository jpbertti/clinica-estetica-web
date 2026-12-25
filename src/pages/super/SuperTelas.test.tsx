// 6.17: telas do super admin.
// - Clientes: nome em Playfair verde; plural certo ("2 cadastrados", "1 agendamento").
// - Formulário de clínica: telefone já formatado; membros com nome em Playfair verde.
// - Painel: meses do gráfico por nome ("jul"), não "07-01".
import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    ...criar,
    getById: async () => ({ id: 'c1', nomeComercial: 'Bellora', slug: 'bellora', telefone: '1236334455', whatsapp: '12988887777', ativo: true }),
    listMembersOf: async () => [{ profissionalId: 'a1', nome: 'Joana Admin', email: 'joana@bellora.com', papel: 'admin', avatarUrl: null }],
  },
}));

const criar = vi.hoisted(() => ({ create: vi.fn(), iniciarTeste: vi.fn() }));
const subs = vi.hoisted(() => ({ listAtivos: vi.fn(), getByClinica: vi.fn() }));
vi.mock('@/repositories/subscriptions', () => ({ subscriptionsRepo: subs }));

import SuperClientesPage from './SuperClientesPage';
import SuperClinicaFormPage from './SuperClinicaFormPage';

const comQuery = (el: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  criar.create.mockResolvedValue({ id: 'c9' });
  criar.iniciarTeste.mockResolvedValue('2027-01-24');
  subs.listAtivos.mockResolvedValue([{ id: 'p1', nome: 'Starter' }, { id: 'p2', nome: 'Pro' }]);
  subs.getByClinica.mockResolvedValue({ status: 'ativa' });
});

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

  it('clínica nova começa com o teste grátis do plano e prazo escolhidos (T-16)', async () => {
    const t = abrirTela(comQuery(<SuperClinicaFormPage />), { caminho: '/super/clinicas/nova' });
    await screen.findByRole('option', { name: 'Starter' });
    await t.user.type(screen.getByLabelText(/Nome comercial/), 'Clínica Nova');
    await t.user.selectOptions(screen.getByLabelText('Plano do teste'), 'p1');
    await t.user.clear(screen.getByLabelText('Dias de teste'));
    await t.user.type(screen.getByLabelText('Dias de teste'), '45');
    await t.user.click(screen.getByRole('button', { name: /Criar|Salvar|Cadastrar/ }));
    await waitFor(() => expect(criar.iniciarTeste).toHaveBeenCalledWith('c9', 'p1', 45));
  });

  it('clínica sem assinatura: a tela dela inicia o teste; com assinatura, não oferece', async () => {
    const abrir = () => abrirTela(comQuery(<SuperClinicaFormPage />), { caminho: '/super/clinicas/c1', rota: '/super/clinicas/:id' });
    const { unmount } = abrir();
    await screen.findByDisplayValue('(12) 3633-4455');
    expect(screen.queryByRole('button', { name: 'Iniciar teste grátis' })).not.toBeInTheDocument();
    unmount();
    subs.getByClinica.mockResolvedValue(null);
    const t = abrir();
    await t.user.click(await screen.findByRole('button', { name: 'Iniciar teste grátis' }));
    expect(criar.iniciarTeste).toHaveBeenCalledWith('c1', 'p2', 30);
  });

  it('painel: mês do gráfico pelo nome', () => {
    expect(mesCurto('2026-07-01')).toBe('jul');
    expect(mesCurto('2026-12')).toBe('dez');
  });
});
