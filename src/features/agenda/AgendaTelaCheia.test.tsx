// Agenda em tela cheia: só a grade, o filtro de profissional (admin) e a
// escolha do dia, com o botão para fechar.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

// Sem .env no CI: os hooks puxam os repositórios, que criam o cliente do Supabase.
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));

import type { AppointmentModel, ProfessionalModel } from '@/types/models';
import { AgendaTelaCheia } from './AgendaTelaCheia';
import { ALL_PROFS, type Agenda } from './useAgenda';

const dia = new Date(2026, 11, 21);
const appt = (id: string, profissionalId: string, h: number, servicoNome: string) =>
  ({
    id,
    profissionalId,
    profissionalNome: profissionalId === 'p1' ? 'Ana Lima' : 'Bia Souza',
    clienteNome: 'Mariana Souza',
    servicoNome,
    servicoDuracao: 60,
    status: 'confirmado',
    pago: false,
    dataHora: new Date(2026, 11, 21, h, 0).toISOString(),
  }) as AppointmentModel;

function agendaFalsa(extra: Partial<Agenda> = {}): Agenda {
  return {
    selectedDate: dia,
    setSelectedDate: vi.fn(),
    changeMonth: vi.fn(),
    isDayUnavailable: () => false,
    selectedProfId: ALL_PROFS,
    setSelectedProfId: vi.fn(),
    todos: true,
    professionals: [
      { id: 'p1', nomeCompleto: 'Ana Lima', avatarUrl: null },
      { id: 'p2', nomeCompleto: 'Bia Souza', avatarUrl: null },
    ] as ProfessionalModel[],
    appointments: [appt('a1', 'p1', 9, 'Limpeza de pele'), appt('a2', 'p2', 14, 'Drenagem')],
    activeCaixaId: null,
    lunch: null,
    agendaBlocks: [],
    lunchByProf: {},
    blocksByProf: {},
    openHour: 8,
    closeHour: 18,
    loading: false,
    error: null,
    recarregar: vi.fn(),
    ...extra,
  } as unknown as Agenda;
}

function abrir(agenda: Agenda, ehAdmin = true) {
  const onFechar = vi.fn();
  const onAction = vi.fn();
  render(<AgendaTelaCheia agenda={agenda} ehAdmin={ehAdmin} onAction={onAction} onFechar={onFechar} />);
  return { onFechar, onAction, user: userEvent.setup() };
}

describe('AgendaTelaCheia', () => {
  it('abre como janela com o dia no título e o botão de fechar', () => {
    abrir(agendaFalsa());
    const janela = screen.getByRole('dialog', { name: 'Agenda em tela cheia' });
    expect(within(janela).getByRole('heading', { name: /21 de dezembro/ })).toBeInTheDocument();
    expect(within(janela).getByRole('button', { name: 'Fechar tela cheia' })).toBeInTheDocument();
  });

  it('só a grade: sem as abas Lista e Mês e sem o filtro de status', () => {
    abrir(agendaFalsa());
    expect(screen.queryByRole('tab', { name: 'Lista' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Mês' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Filtrar por status/ })).toBeNull();
  });

  it('admin com Todos: uma coluna por profissional e os atendimentos de cada uma', () => {
    abrir(agendaFalsa());
    const colunas = document.querySelectorAll('[data-coluna-tela-cheia]');
    expect(colunas).toHaveLength(2);
    expect(within(colunas[0] as HTMLElement).getByText('Limpeza de pele')).toBeInTheDocument();
    expect(within(colunas[1] as HTMLElement).getByText('Drenagem')).toBeInTheDocument();
  });

  it('admin escolhe a profissional pela pílula', async () => {
    const agenda = agendaFalsa();
    const { user } = abrir(agenda);
    await user.click(screen.getByRole('button', { name: /Bia/ }));
    expect(agenda.setSelectedProfId).toHaveBeenCalledWith('p2');
  });

  it('profissional: sem as pílulas e com uma coluna só', () => {
    abrir(agendaFalsa({ todos: false, selectedProfId: 'p1', appointments: [appt('a1', 'p1', 9, 'Limpeza de pele')] }), false);
    expect(screen.queryByRole('button', { name: /Todos/ })).toBeNull();
    expect(document.querySelectorAll('[data-coluna-tela-cheia]')).toHaveLength(1);
  });

  it('troca o dia pela faixa de dias', async () => {
    const agenda = agendaFalsa();
    const { user } = abrir(agenda);
    await user.click(screen.getByRole('button', { name: 'Próximo dia' }));
    expect(agenda.setSelectedDate).toHaveBeenCalled();
  });

  it('as horas vão do funcionamento da clínica, sem a hora depois do fechamento', () => {
    abrir(agendaFalsa());
    expect(screen.getByText('08:00')).toBeInTheDocument();
    expect(screen.getByText('17:00')).toBeInTheDocument();
    expect(screen.queryByText('18:00')).toBeNull();
  });

  it('cartão igual ao da grade de todos: hora, status, serviço e pacote', () => {
    const a = { ...appt('a1', 'p1', 9, 'Limpeza de pele'), pacoteNome: 'Pacote Facial', sessaoNumero: 2 };
    abrir(agendaFalsa({ appointments: [a] }));
    const coluna = document.querySelectorAll('[data-coluna-tela-cheia]')[0] as HTMLElement;
    expect(coluna).toHaveTextContent('09:00–10:00');
    expect(within(coluna).getByText('Mariana Souza')).toBeInTheDocument();
    expect(within(coluna).getByText('Confirmado')).toBeInTheDocument();
    expect(within(coluna).getByText('Limpeza de pele')).toBeInTheDocument();
    expect(within(coluna).getByText('Pacote Facial · Sessão 2')).toBeInTheDocument();
  });

  it('uma profissional só: o cartão mostra também a cliente, como na grade dela', () => {
    abrir(agendaFalsa({ todos: false, selectedProfId: 'p1', appointments: [appt('a1', 'p1', 9, 'Limpeza de pele')] }), false);
    expect(screen.getByText('Mariana Souza')).toBeInTheDocument();
  });

  it('o menu de ações do cartão abre como na grade', async () => {
    const { user, onAction } = abrir(agendaFalsa());
    const coluna = document.querySelectorAll('[data-coluna-tela-cheia]')[0] as HTMLElement;
    await user.click(within(coluna).getByRole('button', { name: 'Ações' }));
    await user.click(screen.getByRole('button', { name: 'Reagendar' }));
    expect(onAction).toHaveBeenCalledWith('alterar', expect.objectContaining({ id: 'a1' }));
  });

  it('fecha pelo botão e pelo Esc', async () => {
    const { user, onFechar } = abrir(agendaFalsa());
    await user.click(screen.getByRole('button', { name: 'Fechar tela cheia' }));
    expect(onFechar).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onFechar).toHaveBeenCalledTimes(2);
  });
});
