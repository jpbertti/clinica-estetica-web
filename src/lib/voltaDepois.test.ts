// T-31: quem cria a conta no meio da reserva volta para ela no primeiro login.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esquecerVolta, guardarVolta, lerVolta } from './voltaDepois';

// O jsdom do Vitest não traz localStorage: um em memória basta.
const guardado = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
    clear: () => guardado.clear(),
  },
});

beforeEach(() => {
  localStorage.clear();
  esquecerVolta();
});
afterEach(() => vi.useRealTimers());

describe('volta para a reserva', () => {
  it('guarda o caminho com o estado e esquece quando pedem', () => {
    guardarVolta({ from: '/agendar/revisar', fromState: { servico: 's1' } });
    expect(lerVolta()).toEqual({ from: '/agendar/revisar', fromState: { servico: 's1' } });
    esquecerVolta();
    expect(lerVolta()).toBeNull();
  });

  it('outra aba apagou depois da leitura: esta ainda sabe para onde ir', () => {
    guardarVolta({ from: '/agendar' });
    localStorage.clear();
    expect(lerVolta()?.from).toBe('/agendar');
  });

  it('vale por um dia', () => {
    vi.useFakeTimers();
    guardarVolta({ from: '/agendar' });
    vi.advanceTimersByTime(23 * 3600_000);
    expect(lerVolta()).not.toBeNull();
    vi.advanceTimersByTime(2 * 3600_000);
    expect(lerVolta()).toBeNull();
  });

  it('só caminhos do próprio app, e conteúdo estragado não quebra', () => {
    for (const from of ['https://outro.site', '//outro.site', '/\\outro.site', undefined]) guardarVolta({ from });
    expect(lerVolta()).toBeNull();
    localStorage.setItem('lembre:volta-depois', '{quebrado');
    expect(lerVolta()).toBeNull();
  });
});
