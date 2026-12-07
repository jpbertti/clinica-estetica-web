// 7.6: o `t` do useT é estável entre renders, para poder entrar nas
// dependências de efeitos sem recarregar a tela a cada render.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// O jsdom daqui não tem localStorage, e o persist do idioma grava nele.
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

import { idiomaPronto, useI18n, useT } from '.';

afterEach(() => act(() => useI18n.setState({ lang: 'pt-BR' })));

describe('useT', () => {
  it('a mesma função entre renders', () => {
    const { result, rerender } = renderHook(() => useT());
    const primeira = result.current;
    rerender();
    expect(result.current).toBe(primeira);
  });

  it('troca de idioma: função nova, com o texto do idioma novo', async () => {
    const { result } = renderHook(() => useT());
    const emPortugues = result.current;
    expect(emPortugues('common.updateError')).toBe('Erro ao atualizar.');
    act(() => useI18n.getState().setLang('en-US'));
    await act(() => idiomaPronto());
    await waitFor(() => expect(result.current('common.updateError')).toBe('Error updating.'));
    expect(result.current).not.toBe(emPortugues);
  });
});
