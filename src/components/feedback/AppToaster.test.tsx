import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import toast from 'react-hot-toast';
import { AppToaster } from './AppToaster';

// O jsdom não tem Web Animations: registra o que a barra pediu.
const animacoes: { duracao: number; pausar: ReturnType<typeof vi.fn>; continuar: ReturnType<typeof vi.fn> }[] = [];
beforeEach(() => {
  animacoes.length = 0;
  HTMLElement.prototype.animate = vi.fn(function (_q: unknown, opts?: number | KeyframeAnimationOptions) {
    const a = { duracao: Number(typeof opts === 'number' ? opts : opts?.duration), pausar: vi.fn(), continuar: vi.fn() };
    animacoes.push(a);
    return { pause: a.pausar, play: a.continuar, cancel: vi.fn() } as unknown as Animation;
  });
});
afterEach(() => {
  act(() => toast.remove());
});

describe('AppToaster: barra do tempo', () => {
  it('todo aviso mostra a barra, que dura o tempo que ele fica na tela', async () => {
    render(<AppToaster />);
    act(() => {
      toast.success('Salvo com sucesso');
      toast.error('A localização demorou para responder. Tente de novo.');
      toast('Aviso');
    });
    await screen.findByText('Salvo com sucesso');
    expect(screen.getAllByTestId('aviso-tempo')).toHaveLength(3);
    expect(animacoes.map((a) => a.duracao).sort()).toEqual([3000, 3500, 5000]);
  });

  it('aviso de "carregando" não tem prazo, então não tem barra', async () => {
    render(<AppToaster />);
    act(() => {
      toast.loading('Enviando');
    });
    await screen.findByText('Enviando');
    expect(screen.queryByTestId('aviso-tempo')).toBeNull();
  });

  it('com o mouse em cima, a barra para junto com o aviso', async () => {
    render(<AppToaster />);
    act(() => {
      toast.success('Salvo com sucesso');
    });
    const texto = await screen.findByText('Salvo com sucesso');
    const cartao = texto.closest('[role="status"]') as HTMLElement;
    act(() => {
      cartao.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(animacoes[0].pausar).toHaveBeenCalled();
    act(() => {
      cartao.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    });
    expect(animacoes[0].continuar).toHaveBeenCalled();
  });
});
