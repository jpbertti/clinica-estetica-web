import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

// Silencia o console.error que o React emite ao capturar o erro no boundary.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

function Boom(): never {
  throw new Error('explosão de teste');
}

describe('ErrorBoundary', () => {
  it('renderiza os filhos quando não há erro', () => {
    render(
      <ErrorBoundary>
        <p>conteúdo ok</p>
      </ErrorBoundary>
    );
    expect(screen.getByText('conteúdo ok')).toBeInTheDocument();
  });

  it('mostra a tela de fallback quando um filho lança erro', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByText('Algo deu errado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /recarregar/i })).toBeInTheDocument();
  });

  it('usa fallback customizado quando fornecido', () => {
    render(
      <ErrorBoundary fallback={<p>fallback custom</p>}>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByText('fallback custom')).toBeInTheDocument();
  });
});
