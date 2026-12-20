import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CampoBusca } from './CampoBusca';

describe('CampoBusca', () => {
  it('campo de busca com a lupa, na largura toda, no estilo da busca de clínicas', () => {
    render(<CampoBusca value="" onChange={() => {}} placeholder="Buscar cliente" />);
    const campo = screen.getByRole('searchbox', { name: 'Buscar cliente' });
    expect(campo).toHaveAttribute('enterkeyhint', 'search');
    expect(campo.closest('.input-shell')).toHaveClass('h-11');
    expect(campo.closest('.concentric')).toHaveClass('bg-bg-card', 'shadow-card');
  });

  it('devolve o texto digitado', async () => {
    const onChange = vi.fn();
    render(<CampoBusca value="" onChange={onChange} placeholder="Buscar" />);
    await userEvent.type(screen.getByRole('searchbox'), 'a');
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('rótulo, erro e o que vem à direita (ex.: botão Buscar)', () => {
    render(
      <CampoBusca value="" onChange={() => {}} label="Cliente" placeholder="Nome" erro="Escolha a cliente">
        <button type="submit">Buscar</button>
      </CampoBusca>,
    );
    const campo = screen.getByLabelText('Cliente');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toHaveAccessibleDescription('Escolha a cliente');
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeInTheDocument();
  });
});
