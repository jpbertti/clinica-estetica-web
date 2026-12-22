// Avisos por push, PR B: o convite do início da área ativa os avisos, some com
// "Agora não" (guardado por 30 dias) e, no iPhone sem o app, ensina a instalar.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// O jsdom daqui não tem localStorage (o "Agora não" fica guardado nele).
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

const push = { available: true, enabled: false, busy: false, toggle: vi.fn(async () => undefined) };
vi.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: () => push }));
vi.mock('@/lib/push', () => ({ pushPermission: () => 'default' }));
vi.mock('@/stores/auth', () => ({ useAuth: (sel: (s: { userId: string }) => unknown) => sel({ userId: 'u1' }) }));

import { ConviteAvisos } from './ConviteAvisos';

const UA = navigator.userAgent;
const usarUA = (ua: string) => Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua });

beforeEach(() => {
  localStorage.clear();
  push.available = true;
  push.enabled = false;
  push.toggle.mockClear();
});
afterEach(() => usarUA(UA));

describe('convite para receber avisos', () => {
  it('ativa os avisos pelo botão', async () => {
    render(<ConviteAvisos />);
    expect(screen.getByRole('heading', { name: 'Receber avisos no celular' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ativar avisos' }));
    expect(push.toggle).toHaveBeenCalled();
  });

  it('"Agora não" some e fica guardado para a próxima visita', async () => {
    const { unmount } = render(<ConviteAvisos />);
    await userEvent.click(screen.getByRole('button', { name: 'Agora não' }));
    expect(screen.queryByRole('heading', { name: 'Receber avisos no celular' })).not.toBeInTheDocument();
    expect(localStorage.getItem('lembre:convite-avisos:u1')).toMatch(/^\d+$/);
    unmount();
    render(<ConviteAvisos />);
    expect(screen.queryByRole('heading', { name: 'Receber avisos no celular' })).not.toBeInTheDocument();
  });

  it('com os avisos já ativos, não aparece', () => {
    push.enabled = true;
    const { container } = render(<ConviteAvisos />);
    expect(container).toBeEmptyDOMElement();
  });

  it('no iPhone sem o app, ensina a instalar', () => {
    push.available = false;
    usarUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15');
    render(<ConviteAvisos />);
    expect(screen.getByRole('heading', { name: 'Avisos no iPhone' })).toBeInTheDocument();
    expect(screen.getByText(/Adicionar à Tela de Início/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ativar avisos' })).not.toBeInTheDocument();
  });
});
