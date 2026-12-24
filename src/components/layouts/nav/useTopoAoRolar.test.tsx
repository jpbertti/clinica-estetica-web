// Topo do celular (24/12): some ao deslizar para baixo e volta ao deslizar para
// cima; perto do topo e no computador ele fica sempre.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTopoAoRolar } from './useTopoAoRolar';

function telaDeCelular(celular: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: celular, media: query, onchange: null,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
    addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
  }));
}
function rolar(y: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    window.dispatchEvent(new Event('scroll'));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
});

describe('topo que some ao rolar', () => {
  it('celular: desce some, sobe aparece', () => {
    telaDeCelular(true);
    const { result } = renderHook(() => useTopoAoRolar());
    expect(result.current).toBe(false);
    rolar(300);
    expect(result.current).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--topo-visivel')).toBe('0px');
    rolar(250);
    expect(result.current).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--topo-visivel')).toBe('');
    rolar(400);
    expect(result.current).toBe(true);
  });

  it('movimento pequeno não troca, e perto do topo ele sempre aparece', () => {
    telaDeCelular(true);
    const { result } = renderHook(() => useTopoAoRolar());
    rolar(300);
    expect(result.current).toBe(true);
    rolar(296);
    expect(result.current).toBe(true);
    rolar(500);
    rolar(40);
    expect(result.current).toBe(false);
  });

  it('computador: o topo fica sempre', () => {
    telaDeCelular(false);
    const { result } = renderHook(() => useTopoAoRolar());
    rolar(300);
    rolar(900);
    expect(result.current).toBe(false);
  });
});

describe('onde o topo que some entra', () => {
  it('o topo de todas as áreas (AppShell) sobe no celular, e as barras grudadas sobem junto', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const ler = (f: string) => readFileSync(path.resolve(__dirname, f), 'utf8');
    const shell = ler('AppShell.tsx');
    expect(shell).toContain('useTopoAoRolar()');
    expect(shell).toContain("topoOculto && 'max-md:-translate-y-[calc(100%+1.5rem)]'");
    for (const f of ['../../../pages/usuario/agenda/AgendamentoPage.tsx', '../../../pages/usuario/servicos/ServicosPage.tsx']) {
      expect(ler(f)).toContain('sticky top-[var(--topo-visivel,4rem)]');
      expect(ler(f)).not.toContain('sticky top-16');
    }
  });
});
