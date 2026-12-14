import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';
import ptBRResto from '@/i18n/pt-BR-resto';
import { juntarResto } from '@/i18n/dicionario';

// No app, o resto do pt-BR chega por import dinâmico (10.25). Nos testes as
// telas já nascem com o dicionário inteiro. Só o registro é importado aqui:
// importar `@/i18n` furaria os vi.mock('@/i18n') dos testes.
juntarResto(ptBRResto);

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
