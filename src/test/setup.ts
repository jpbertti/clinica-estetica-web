import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// findBy* e waitFor esperam até 5s (o padrão é 1s). Na suíte completa com
// cobertura, a primeira tela de um arquivo às vezes passa de 1s e o teste
// falhava sem bug nenhum (ex.: AdminCaixaPage.test).
configure({ asyncUtilTimeout: 5000 });

// Limpa o DOM montado após cada teste.
afterEach(() => {
  cleanup();
});

// jsdom não implementa matchMedia — alguns componentes/libs dependem dele.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
});
