// Barra de baixo flutuante: a aba ativa tem fundo verde e texto branco; "Mais" abre o resto.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CalendarDays, LayoutDashboard, Ticket, Users } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { TabBar } from './TabBar';

const ITENS = [
  { to: '/painel', label: 'Painel', icon: LayoutDashboard },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/clientes', label: 'Clientes', icon: Users },
];

const abrir = (caminho: string) =>
  render(
    <MemoryRouter initialEntries={[caminho]}>
      <TabBar items={ITENS} mais={[{ to: '/cupons', label: 'Cupons', icon: Ticket }]} />
    </MemoryRouter>,
  );

describe('barra de baixo', () => {
  it('aba ativa em verde com texto branco; as outras não', () => {
    abrir('/agenda');
    const ativa = screen.getByRole('link', { name: 'Agenda' });
    expect(ativa).toHaveAttribute('aria-current', 'page');
    expect(ativa.firstElementChild).toHaveClass('bg-primary', 'text-white');
    expect(screen.getByRole('link', { name: 'Painel' }).firstElementChild).not.toHaveClass('bg-primary');
  });

  it('tela dentro do "Mais" deixa o "Mais" ativo, e ele abre o resto do menu', async () => {
    abrir('/cupons');
    const mais = screen.getByRole('button', { name: 'Mais' });
    expect(mais.firstElementChild).toHaveClass('bg-primary');
    await userEvent.setup().click(mais);
    expect(await screen.findByRole('link', { name: 'Cupons' })).toBeInTheDocument();
  });

  it('"Mais" abre a lista acima da barra; Esc fecha e devolve o foco', async () => {
    const user = userEvent.setup();
    abrir('/agenda');
    const mais = screen.getByRole('button', { name: 'Mais' });
    expect(mais).toHaveAttribute('aria-expanded', 'false');
    await user.click(mais);
    expect(mais).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Cupons' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(mais).toHaveAttribute('aria-expanded', 'false');
    expect(mais).toHaveFocus();
  });
});
