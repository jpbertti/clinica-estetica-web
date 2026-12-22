// Menu lateral com grupos: a seta abre as sub-abas e gira; o grupo da tela atual já vem aberto.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CalendarDays, DollarSign, LayoutDashboard } from 'lucide-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// O jsdom daqui não tem localStorage (o menu lembra se está fixado).
vi.hoisted(() => {
  const dados = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => dados.get(k) ?? null,
      setItem: (k: string, v: string) => void dados.set(k, v),
      removeItem: (k: string) => void dados.delete(k),
      clear: () => dados.clear(),
      key: (i: number) => [...dados.keys()][i] ?? null,
      get length() { return dados.size; },
    },
  });
});

import { SideNav } from './SideNav';
import type { NavEntrada } from './types';

const MENU: NavEntrada[] = [
  { to: '/painel', label: 'Painel', icon: LayoutDashboard, end: true },
  {
    label: 'Agenda',
    icon: CalendarDays,
    filhos: [
      { to: '/agenda', label: 'Calendário', icon: CalendarDays },
      { to: '/lembretes', label: 'Lembretes', icon: CalendarDays },
    ],
  },
  {
    label: 'Caixa',
    icon: DollarSign,
    filhos: [
      { to: '/caixa', label: 'Controle de caixa', icon: DollarSign },
      { to: '/cupons', label: 'Cupons', icon: DollarSign },
    ],
  },
];

const abrir = (caminho: string) =>
  render(
    <MemoryRouter initialEntries={[caminho]}>
      <SideNav items={MENU} />
    </MemoryRouter>,
  );

describe('menu lateral com grupos', () => {
  // Menu fixado aberto (com nomes), como quem clicou no ☰.
  beforeEach(() => {
    localStorage.setItem('sidebar-pinned', '1');
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('o grupo da tela atual vem aberto; os outros, fechados', () => {
    abrir('/lembretes');
    expect(screen.getByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Caixa' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Lembretes' })).toHaveAttribute('aria-current', 'page');
  });

  it('a seta abre e fecha o grupo e gira junto', async () => {
    const user = userEvent.setup();
    abrir('/painel');
    const caixa = screen.getByRole('button', { name: 'Caixa' });
    const seta = caixa.querySelector('svg:last-of-type');
    expect(seta).not.toHaveClass('rotate-180');
    await user.click(caixa);
    expect(caixa).toHaveAttribute('aria-expanded', 'true');
    expect(seta).toHaveClass('rotate-180');
    expect(screen.getByRole('link', { name: 'Cupons' })).toHaveAttribute('href', '/cupons');
    await user.click(caixa);
    expect(caixa).toHaveAttribute('aria-expanded', 'false');
    expect(seta).not.toHaveClass('rotate-180');
  });

  it('só um grupo aberto por vez: abrir outro fecha o primeiro', async () => {
    const user = userEvent.setup();
    abrir('/painel');
    const agenda = screen.getByRole('button', { name: 'Agenda' });
    const caixa = screen.getByRole('button', { name: 'Caixa' });
    await user.click(agenda);
    expect(agenda).toHaveAttribute('aria-expanded', 'true');
    await user.click(caixa);
    expect(caixa).toHaveAttribute('aria-expanded', 'true');
    expect(agenda).toHaveAttribute('aria-expanded', 'false');
  });

  it('com a tela atual num grupo, abrir outro grupo fecha o da tela atual', async () => {
    const user = userEvent.setup();
    abrir('/lembretes');
    const agenda = screen.getByRole('button', { name: 'Agenda' });
    await user.click(screen.getByRole('button', { name: 'Caixa' }));
    expect(agenda).toHaveAttribute('aria-expanded', 'false');
  });

  it('ao entrar numa sub-aba de outro grupo, só o grupo dela fica aberto', async () => {
    const user = userEvent.setup();
    abrir('/painel');
    const agenda = screen.getByRole('button', { name: 'Agenda' });
    const caixa = screen.getByRole('button', { name: 'Caixa' });
    await user.click(caixa);
    await user.click(agenda);
    await user.click(screen.getByRole('link', { name: 'Lembretes' }));
    expect(agenda).toHaveAttribute('aria-expanded', 'true');
    expect(caixa).toHaveAttribute('aria-expanded', 'false');
  });

  it('a sub-aba inativa tem a mesma cor do item principal, sem o cinza apagado', () => {
    abrir('/lembretes');
    const cor = (el: HTMLElement) => el.className.split(/\s+/).filter((c) => /^text-(ink|primary)/.test(c));
    const principal = screen.getByRole('link', { name: 'Painel' });
    const sub = screen.getByRole('link', { name: 'Calendário' });
    expect(cor(sub)).toEqual(cor(principal));
    expect(sub.className).not.toMatch(/text-ink-muted/);
  });
});
