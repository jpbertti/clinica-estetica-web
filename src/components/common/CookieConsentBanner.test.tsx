// Aviso de cookies (LGPD, item 10.30): no celular ele ocupa pouco (texto curto, sem o
// ícone, botões ao lado) e fica acima da barra de baixo, sem cobri-la.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// O jsdom daqui não tem localStorage, e a escolha de cookies grava nele.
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

import { CookieConsentBanner } from './CookieConsentBanner';
import { StickyActionBar } from './StickyActionBar';

beforeEach(() => localStorage.clear());

describe('aviso de cookies', () => {
  it('é uma região com nome, acima da barra de baixo', () => {
    render(<CookieConsentBanner />);
    const regiao = screen.getByRole('region', { name: 'Aviso de cookies' });
    expect(regiao.style.bottom).toBe('var(--bottom-nav-h, 0px)');
  });

  it('não cobre os botões: publica a altura para a barra de ação subir, e o vão deixa clicar', async () => {
    render(<CookieConsentBanner />);
    render(<StickyActionBar><button type="button">Salvar</button></StickyActionBar>);
    const raiz = document.documentElement.style;
    expect(raiz.getPropertyValue('--aviso-cookies-h')).toMatch(/px$/);
    const barra = screen.getByRole('button', { name: 'Salvar' }).closest<HTMLElement>('.sticky')!;
    expect(barra.style.bottom).toContain('var(--aviso-cookies-h, 0px)');
    const regiao = screen.getByRole('region', { name: 'Aviso de cookies' });
    expect(regiao).toHaveClass('pointer-events-none');
    expect(regiao.firstElementChild).toHaveClass('pointer-events-auto');
    await userEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    expect(raiz.getPropertyValue('--aviso-cookies-h')).toBe('');
  });

  it('no celular: texto curto, sem ícone; o texto longo só a partir do sm', () => {
    render(<CookieConsentBanner />);
    expect(screen.getByText(/Usamos cookies de análise/).className).toMatch(/\bsm:hidden\b/);
    expect(screen.getByText(/Usamos cookies para melhorar sua experiência/).className).toMatch(/\bhidden sm:inline\b/);
    const icone = screen.getByRole('region', { name: 'Aviso de cookies' }).querySelector('svg')!.parentElement!;
    expect(icone.classList.contains('hidden')).toBe(true);
    expect(icone.classList.contains('sm:flex')).toBe(true);
  });

  it('os botões ficam ao lado do texto, também no celular', () => {
    render(<CookieConsentBanner />);
    const linha = screen.getByRole('button', { name: 'Aceitar' }).closest('[data-linha]')!;
    expect(linha.className).toMatch(/\bflex-row\b/);
    expect(linha.className).not.toMatch(/\bflex-col\b/);
  });

  it('Recusar guarda a escolha e some', async () => {
    render(<CookieConsentBanner />);
    await userEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    expect(localStorage.getItem('cookie_consent')).toBe('rejected');
    expect(screen.queryByRole('region', { name: 'Aviso de cookies' })).toBeNull();
  });
});
