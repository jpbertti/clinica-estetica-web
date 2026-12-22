// Rolagem entre telas: voltar devolve a tela onde estava (mesmo que ela carregue aos
// poucos); tela nova começa do topo; trocar só a busca não mexe na rolagem.
import { act, render } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RestaurarRolagem } from './RestaurarRolagem';

let altura = 5000;
let y = 0;

beforeEach(() => {
  sessionStorage.clear();
  altura = 5000;
  y = 0;
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => altura });
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, novo: number) => {
    y = Math.max(0, Math.min(novo, altura - window.innerHeight));
  }) as typeof window.scrollTo);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function montar() {
  const router = createMemoryRouter(
    [{ element: <><RestaurarRolagem /><Outlet /></>, children: [{ path: '/config', element: null }, { path: '/config/item', element: null }] }],
    { initialEntries: ['/config'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

/** Rola a página e deixa o quadro seguinte guardar a posição. */
function rolar(novo: number) {
  y = novo;
  window.dispatchEvent(new Event('scroll'));
  act(() => vi.advanceTimersToNextFrame());
}

describe('RestaurarRolagem', () => {
  it('ao voltar, a tela fica onde estava', async () => {
    const router = montar();
    rolar(1800);
    await act(() => router.navigate('/config/item'));
    expect(y).toBe(0);
    await act(() => router.navigate(-1));
    expect(y).toBe(1800);
  });

  it('ao voltar para uma tela que ainda carrega, insiste até ela ter altura', async () => {
    const router = montar();
    rolar(1800);
    await act(() => router.navigate('/config/item'));
    altura = 900; // a tela de configurações volta ainda curta
    await act(() => router.navigate(-1));
    expect(y).toBeLessThan(1800);
    altura = 5000; // o resto chegou
    act(() => vi.advanceTimersToNextFrame());
    expect(y).toBe(1800);
  });

  it('tocar na tela para de insistir', async () => {
    const router = montar();
    rolar(1800);
    await act(() => router.navigate('/config/item'));
    altura = 900;
    await act(() => router.navigate(-1));
    window.dispatchEvent(new Event('touchstart'));
    altura = 5000;
    act(() => vi.advanceTimersToNextFrame());
    expect(y).toBeLessThan(1800);
  });

  it('trocar só a busca na mesma tela não volta ao topo', async () => {
    const router = montar();
    rolar(1200);
    await act(() => router.navigate('/config?aba=2', { replace: true }));
    expect(y).toBe(1200);
  });
});
