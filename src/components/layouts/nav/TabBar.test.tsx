// Barra de baixo flutuante: a aba ativa tem fundo verde e texto branco; "Mais" abre o resto.
import { render, screen, within } from '@testing-library/react';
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

  it('tela com aba própria e também no "Mais": só a aba fica marcada, o "Mais" segue visível', () => {
    // Como no painel: a Agenda está na barra e no grupo Agenda do "Mais". Marcado, o
    // "Mais" ficava branco sem fundo (a pílula vai para a primeira marcada) e sumia.
    render(
      <MemoryRouter initialEntries={['/agenda']}>
        <TabBar items={ITENS} mais={[{ label: 'Agenda', icon: CalendarDays, filhos: [{ to: '/agenda', label: 'Calendário', icon: CalendarDays }] }]} />
      </MemoryRouter>,
    );
    const mais = screen.getByRole('button', { name: 'Mais' }).firstElementChild;
    expect(mais).not.toHaveAttribute('data-marcada');
    expect(mais).not.toHaveClass('text-white');
    expect(screen.getByRole('link', { name: 'Agenda' }).firstElementChild).toHaveAttribute('data-marcada');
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

  it('grupo no "Mais" abre o cartão de sub-abas; a seta para cima volta à lista', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/painel']}>
        <TabBar
          items={ITENS}
          mais={[{ label: 'Caixa', icon: Ticket, filhos: [{ to: '/caixa', label: 'Controle', icon: Ticket }, { to: '/cupons', label: 'Cupons', icon: Ticket }] }]}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Mais' }));
    const linha = screen.getByRole('button', { name: 'Caixa', expanded: false });
    await user.click(linha);
    const cartao = screen.getByRole('group', { name: 'Caixa' });
    expect(within(cartao).getByRole('link', { name: 'Cupons' })).toHaveAttribute('href', '/cupons');
    await user.click(within(cartao).getByRole('button', { name: 'Caixa' }));
    expect(screen.queryByRole('group', { name: 'Caixa' })).not.toBeInTheDocument();
  });

  it('"Mais" aberto trava a rolagem do fundo; fechado, solta', async () => {
    const user = userEvent.setup();
    abrir('/agenda');
    const mais = screen.getByRole('button', { name: 'Mais' });
    await user.click(mais);
    expect(document.body.style.overflow).toBe('hidden');
    await user.click(mais);
    expect(document.body.style.overflow).toBe('');
  });
});
