// Cabeçalho único de tela (DESIGN.md › Cabeçalho): o h1 é o título visual, com o
// tamanho da escala, e as ações ficam sempre à direita.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './PageHeader';

const montar = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('PageHeader', () => {
  it('com fit, o próprio h1 leva o tamanho da escala (não um rótulo de 14 px)', () => {
    montar(<PageHeader fit title="Cadastre sua clínica" />);
    const h1 = screen.getByRole('heading', { level: 1, name: 'Cadastre sua clínica' });
    expect(h1.className).toMatch(/\btext-(3xl|2xl|xl|lg|base)\b/);
    expect(h1.className).toMatch(/\bfont-display\b/);
    // Um título só: nada de h1 por fora com o texto num elemento de dentro.
    expect(h1.querySelector('div, span')).toBeNull();
  });

  it('sem fit, o h1 tem o tamanho de título', () => {
    montar(<PageHeader title="Clientes" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Clientes' }).className).toMatch(/\btext-2xl\b/);
  });

  it('as ações ficam à direita, também quando descem de linha no celular', () => {
    montar(<PageHeader title="Clientes" actions={<button type="button">Novo cliente</button>} />);
    const caixa = screen.getByRole('button', { name: 'Novo cliente' }).parentElement!;
    expect(caixa.className).toMatch(/\bml-auto\b/);
    expect(caixa.className).toMatch(/\bjustify-end\b/);
  });
});
