// Menu lateral (tablet e computador): o ☰, o logo e o nome da clínica ficam
// numa linha só, e a lista de itens rola com uma barra fina e pontas que somem,
// para caber em notebook de pouca altura. O item ativo fica à vista.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Home, Receipt, Settings } from 'lucide-react';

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

const ITENS = [
  { to: '/admin', label: 'navegacao.painel', icon: Home, end: true },
  { to: '/admin/financeiro', label: 'navegacao.caixa', icon: Receipt },
  { to: '/admin/configuracoes', label: 'navegacao.configuracoes', icon: Settings },
];
const MARCA = { logo: <span>B</span>, titulo: 'Espaço Bella Estética', subtitulo: 'Painel administrativo' };

const rolou = vi.fn();
beforeEach(() => {
  localStorage.clear();
  rolou.mockClear();
  Element.prototype.scrollIntoView = rolou;
});

function abrir(caminho = '/admin') {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <SideNav items={ITENS} marca={MARCA} onSair={() => {}} />
    </MemoryRouter>,
  );
}

describe('menu lateral', () => {
  it('fixado: ☰, logo e nome da clínica na mesma linha', async () => {
    abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Alternar menu' }));
    const botao = screen.getByRole('button', { name: 'Alternar menu' });
    const nome = screen.getByText('Espaço Bella Estética');
    const linha = botao.parentElement!;
    expect(linha.contains(nome)).toBe(true);
    expect(linha.className).toMatch(/\bflex\b/);
    expect(linha.className).not.toMatch(/\bflex-col\b/);
  });

  it('fechado: só o ☰ no topo (sem o logo empilhado embaixo)', () => {
    abrir();
    expect(screen.getByRole('button', { name: 'Alternar menu' })).toBeInTheDocument();
    expect(screen.queryByText('B')).not.toBeInTheDocument();
    expect(screen.queryByText('Espaço Bella Estética')).not.toBeInTheDocument();
  });

  it('a lista rola com barra fina e pontas que somem', () => {
    abrir();
    const nav = screen.getByRole('navigation');
    expect(nav.className).toMatch(/\boverflow-y-auto\b/);
    // Sem min-h-0 a lista não encolhe: passa da altura da tela e o fim
    // (Configurações) fica cortado, sem rolagem.
    expect(nav.className).toMatch(/\bmin-h-0\b/);
    expect(nav.className).toMatch(/\bfade-y\b/);
    expect(nav.className).not.toMatch(/\bno-scrollbar\b/);
    expect(nav.className).toMatch(/scrollbar-width:thin/);
  });

  it('itens mais baixos em tela de pouca altura', () => {
    abrir();
    const link = screen.getAllByRole('link')[0];
    expect(link.className).toMatch(/\[@media\(max-height:820px\)\]:py-2\b/);
  });

  it('o item ativo rola para a vista', () => {
    abrir('/admin/financeiro');
    expect(rolou).toHaveBeenCalledWith({ block: 'nearest' });
  });
});
