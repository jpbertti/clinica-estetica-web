// CAPTCHA das telas de entrada (auditoria de segurança, PR 3): cada token vale
// uma vez, então `usar()` entrega o atual e pede outro ao widget.
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const chave = vi.hoisted(() => ({ valor: 'site-key' }));
vi.mock('@/lib/turnstile', () => ({
  get TURNSTILE_SITE_KEY() {
    return chave.valor;
  },
}));

// Widget falso: cada montagem gera um token novo ("tk1", "tk2"...).
let montagens = 0;
vi.mock('@/components/auth/Turnstile', () => ({
  Turnstile: ({ onToken }: { onToken: (t: string | null) => void }) => {
    useEffect(() => {
      montagens += 1;
      onToken(`tk${montagens}`);
    }, [onToken]);
    return <div data-testid="captcha" />;
  },
}));

import { useCaptcha } from './useCaptcha';

beforeEach(() => {
  chave.valor = 'site-key';
  montagens = 0;
});

function Tela({ pegar }: { pegar: (c: ReturnType<typeof useCaptcha>) => void }) {
  const c = useCaptcha();
  pegar(c);
  return <>{c.widget}</>;
}

describe('useCaptcha', () => {
  it('sem chave: sem widget, pronto e sem token', () => {
    chave.valor = '';
    const { result } = renderHook(() => useCaptcha());
    expect(result.current.ativo).toBe(false);
    expect(result.current.widget).toBeNull();
    expect(result.current.pronto).toBe(true);
    expect(result.current.usar()).toBeUndefined();
  });

  it('com chave: fica pronto quando o widget dá o token', async () => {
    let c!: ReturnType<typeof useCaptcha>;
    render(<Tela pegar={(x) => (c = x)} />);
    expect(screen.getByTestId('captcha')).toBeTruthy();
    await waitFor(() => expect(c.pronto).toBe(true));
  });

  it('usar() entrega o token uma vez e monta um widget novo', async () => {
    let c!: ReturnType<typeof useCaptcha>;
    render(<Tela pegar={(x) => (c = x)} />);
    await waitFor(() => expect(c.pronto).toBe(true));
    let primeiro: string | undefined;
    act(() => {
      primeiro = c.usar();
    });
    expect(primeiro).toBe('tk1');
    await waitFor(() => expect(montagens).toBe(2));
    let segundo: string | undefined;
    act(() => {
      segundo = c.usar();
    });
    expect(segundo).toBe('tk2');
  });

  it('proximo() espera o token do widget novo (login depois do cadastro)', async () => {
    let c!: ReturnType<typeof useCaptcha>;
    render(<Tela pegar={(x) => (c = x)} />);
    await waitFor(() => expect(c.pronto).toBe(true));
    act(() => {
      c.usar();
    });
    await expect(c.proximo()).resolves.toBe('tk2');
  });
});
