// Aviso de cookies (LGPD, item 10.30): no celular ele ocupa pouco (texto curto, sem o
// ícone, botões ao lado) e fica acima da barra de baixo, sem cobri-la.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { CookieConsentBanner } from './CookieConsentBanner';

beforeEach(() => localStorage.clear());

describe('aviso de cookies', () => {
  it('é uma região com nome, acima da barra de baixo', () => {
    render(<CookieConsentBanner />);
    const regiao = screen.getByRole('region', { name: 'Aviso de cookies' });
    expect(regiao.style.bottom).toBe('var(--bottom-nav-h, 0px)');
  });

  it('no celular: texto curto, sem ícone; o texto longo só a partir do sm', () => {
    render(<CookieConsentBanner />);
    expect(screen.getByText(/Usamos cookies de análise/).className).toMatch(/\bsm:hidden\b/);
    expect(screen.getByText(/Usamos cookies para melhorar sua experiência/).className).toMatch(/\bhidden sm:inline\b/);
    const icone = screen.getByRole('region', { name: 'Aviso de cookies' }).querySelector('svg')!.parentElement!;
    expect(icone.className).toMatch(/\bhidden sm:flex\b/);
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
