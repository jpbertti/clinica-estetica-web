// Fase 3, item 3.5: hooks da reserva, do push e da instalação do PWA.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getConfigPublica = vi.fn();
vi.mock('@/repositories/pagamentos', () => ({
  pagamentosRepo: { getConfigPublica: (id: string) => getConfigPublica(id) },
}));

const { push, toast } = vi.hoisted(() => ({
  push: {
    isPushSupported: vi.fn(() => true),
    isPushConfigured: vi.fn(() => true),
    isSubscribed: vi.fn(async () => false),
    enablePush: vi.fn(async (_id: string) => {}),
    disablePush: vi.fn(async () => {}),
  },
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/push', () => push);
vi.mock('react-hot-toast', () => ({ default: toast }));

let userId: string | null = 'u1';
vi.mock('@/stores/auth', () => ({
  useAuth: (sel: (s: { userId: string | null }) => unknown) => sel({ userId }),
}));

import { usePassosReserva } from './usePassosReserva';
import { usePushNotifications } from './usePushNotifications';
import { usePwaInstall } from './usePwaInstall';

beforeEach(() => {
  vi.clearAllMocks();
  push.isPushSupported.mockReturnValue(true);
  push.isPushConfigured.mockReturnValue(true);
  push.isSubscribed.mockResolvedValue(false);
  userId = 'u1';
});

describe('usePassosReserva', () => {
  const passos = async (args: Parameters<typeof usePassosReserva>[0], ativo: boolean | null) => {
    getConfigPublica.mockResolvedValue(ativo === null ? null : { ativo });
    const { result } = renderHook(() => usePassosReserva(args));
    if (args.clinicaId) await waitFor(() => expect(getConfigPublica).toHaveBeenCalled());
    await act(async () => {});
    return result.current;
  };

  it('clínica que cobra online e serviço com valor: três passos, com pagamento', async () => {
    expect(await passos({ clinicaId: 'c1', valor: 150 }, true)).toEqual(['horario', 'confirmacao', 'pagamento']);
  });

  it('clínica sem pagamento online: só horário e confirmação', async () => {
    expect(await passos({ clinicaId: 'c1', valor: 150 }, false)).toEqual(['horario', 'confirmacao']);
    expect(await passos({ clinicaId: 'c1', valor: 150 }, null)).toEqual(['horario', 'confirmacao']);
  });

  it('serviço gratuito, pacote ou reserva para outra pessoa: sem passo de pagamento', async () => {
    expect(await passos({ clinicaId: 'c1', valor: 0 }, true)).toEqual(['horario', 'confirmacao']);
    expect(await passos({ clinicaId: 'c1', valor: 150, pacote: true }, true)).toEqual(['horario', 'confirmacao']);
    expect(await passos({ clinicaId: 'c1', valor: 150, paraOutroCliente: true }, true)).toEqual([
      'horario',
      'confirmacao',
    ]);
  });

  it('sem clínica não consulta nada', async () => {
    expect(await passos({ clinicaId: null, valor: 150 }, true)).toEqual(['horario', 'confirmacao']);
    expect(getConfigPublica).not.toHaveBeenCalled();
  });

  it('erro ao ler a configuração: segue sem pagamento, sem quebrar', async () => {
    getConfigPublica.mockRejectedValue(new Error('rede'));
    const { result } = renderHook(() => usePassosReserva({ clinicaId: 'c1', valor: 150 }));
    await act(async () => {});
    expect(result.current).toEqual(['horario', 'confirmacao']);
  });
});

describe('usePushNotifications', () => {
  it('navegador sem suporte: indisponível e o botão não faz nada', async () => {
    push.isPushSupported.mockReturnValue(false);
    const { result } = renderHook(() => usePushNotifications());
    await act(() => result.current.toggle());
    expect(result.current.available).toBe(false);
    expect(push.isSubscribed).not.toHaveBeenCalled();
    expect(push.enablePush).not.toHaveBeenCalled();
  });

  it('já inscrito neste aparelho: começa ativado', async () => {
    push.isSubscribed.mockResolvedValue(true);
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.enabled).toBe(true));
  });

  it('ativar: inscreve com o usuário logado', async () => {
    const { result } = renderHook(() => usePushNotifications());
    await act(async () => {});
    await act(() => result.current.toggle());
    expect(push.enablePush).toHaveBeenCalledWith('u1');
    expect(result.current.enabled).toBe(true);
    expect(toast.success).toHaveBeenCalled();
  });

  it('desativar: cancela a inscrição', async () => {
    push.isSubscribed.mockResolvedValue(true);
    const { result } = renderHook(() => usePushNotifications());
    await waitFor(() => expect(result.current.enabled).toBe(true));
    await act(() => result.current.toggle());
    expect(push.disablePush).toHaveBeenCalled();
    expect(result.current.enabled).toBe(false);
  });

  it('sem login: avisa e não inscreve', async () => {
    userId = null;
    const { result } = renderHook(() => usePushNotifications());
    await act(async () => {});
    await act(() => result.current.toggle());
    expect(push.enablePush).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Faça login para ativar as notificações.');
  });

  it('permissão negada: mostra o erro e libera o botão', async () => {
    push.enablePush.mockRejectedValueOnce(new Error('Permissão negada.'));
    const { result } = renderHook(() => usePushNotifications());
    await act(async () => {});
    await act(() => result.current.toggle());
    expect(toast.error).toHaveBeenCalledWith('Permissão negada.');
    expect(result.current.enabled).toBe(false);
    expect(result.current.busy).toBe(false);
  });
});

describe('usePwaInstall', () => {
  function eventoInstalavel() {
    const e = new Event('beforeinstallprompt') as Event & {
      prompt: ReturnType<typeof vi.fn>;
      userChoice: Promise<{ outcome: string }>;
    };
    e.prompt = vi.fn(async () => {});
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    return e;
  }

  it('só fica instalável quando o navegador oferece', () => {
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.canInstall).toBe(false);
    act(() => {
      window.dispatchEvent(eventoInstalavel());
    });
    expect(result.current.canInstall).toBe(true);
  });

  it('instalar abre o prompt nativo uma vez', async () => {
    const { result } = renderHook(() => usePwaInstall());
    const e = eventoInstalavel();
    act(() => {
      window.dispatchEvent(e);
    });
    await act(() => result.current.promptInstall());
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.canInstall).toBe(false);
    await act(() => result.current.promptInstall());
    expect(e.prompt).toHaveBeenCalledTimes(1);
  });

  it('depois de instalado: marca como instalado', () => {
    const { result } = renderHook(() => usePwaInstall());
    act(() => {
      window.dispatchEvent(eventoInstalavel());
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current).toMatchObject({ installed: true, canInstall: false });
  });

  it('para de escutar ao desmontar', () => {
    const { result, unmount } = renderHook(() => usePwaInstall());
    unmount();
    window.dispatchEvent(eventoInstalavel());
    expect(result.current.canInstall).toBe(false);
  });
});
