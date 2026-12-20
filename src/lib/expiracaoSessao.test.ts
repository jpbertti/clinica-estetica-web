// A sessão acaba ao fechar o navegador ou depois de 12 h sem uso; e quem tem
// login salvo não vê a landing (a raiz espera a sessão e o guard redireciona).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// O jsdom do Vitest não traz localStorage: um em memória, com key/length.
const guardado = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
    clear: () => guardado.clear(),
    key: (i: number) => [...guardado.keys()][i] ?? null,
    get length() {
      return guardado.size;
    },
  },
});

import {
  LIMITE_INATIVO_MS,
  limparMarcasSessao,
  marcarSessaoAtiva,
  motivoParaEncerrar,
  sessaoVencida,
  temSessaoSalva,
  vigiarInatividade,
} from './expiracaoSessao';
import { rotaSemSessao } from './sessao';

const HORA = 60 * 60 * 1000;
const fecharNavegador = () => {
  document.cookie = 'lembre_aberto=; path=/; Max-Age=0';
};

beforeEach(() => {
  guardado.clear();
  fecharNavegador();
});
afterEach(() => vi.useRealTimers());

describe('motivoParaEncerrar', () => {
  const agora = 100 * HORA;
  it('navegador fechado desde o último uso: encerra', () => {
    expect(motivoParaEncerrar(agora, { navegadorAberto: false, ultimaAtividade: agora })).toBe('navegador_fechado');
  });
  it('mais de 12 h sem uso: encerra', () => {
    expect(motivoParaEncerrar(agora, { navegadorAberto: true, ultimaAtividade: agora - LIMITE_INATIVO_MS - 1 })).toBe('inativo');
  });
  it('até 12 h sem uso, com o navegador aberto: continua', () => {
    expect(motivoParaEncerrar(agora, { navegadorAberto: true, ultimaAtividade: agora - 11 * HORA })).toBeNull();
    expect(motivoParaEncerrar(agora, { navegadorAberto: true, ultimaAtividade: agora - LIMITE_INATIVO_MS })).toBeNull();
  });
  it('app instalado: nunca encerra por tempo nem por fechar', () => {
    expect(motivoParaEncerrar(agora, { navegadorAberto: false, ultimaAtividade: null, appInstalado: true })).toBeNull();
    expect(motivoParaEncerrar(agora, { navegadorAberto: true, ultimaAtividade: agora - 30 * 24 * HORA, appInstalado: true })).toBeNull();
  });
  it('sem registro de uso: encerra', () => {
    expect(motivoParaEncerrar(agora, { navegadorAberto: true, ultimaAtividade: null })).toBe('inativo');
  });
});

describe('marcas no navegador', () => {
  it('ao entrar marca o navegador aberto e o uso; fechar o navegador apaga o cookie', () => {
    marcarSessaoAtiva(Date.now());
    expect(sessaoVencida()).toBeNull();
    fecharNavegador();
    expect(sessaoVencida()).toBe('navegador_fechado');
  });

  it('12 h depois do último uso, mesmo com o navegador aberto, vence', () => {
    const t0 = Date.now();
    marcarSessaoAtiva(t0);
    expect(sessaoVencida(t0 + 12 * HORA)).toBeNull();
    expect(sessaoVencida(t0 + 12 * HORA + 1000)).toBe('inativo');
  });

  it('ao sair apaga as marcas', () => {
    marcarSessaoAtiva();
    limparMarcasSessao();
    expect(sessaoVencida()).toBe('navegador_fechado');
    expect(localStorage.getItem('lembre:ultimaAtividade')).toBeNull();
  });
});

describe('login salvo e a landing', () => {
  it('sem sessão do Supabase salva, a raiz desenha a landing sem esperar', () => {
    expect(temSessaoSalva()).toBe(false);
    expect(rotaSemSessao('/')).toBe(true);
  });

  it('com sessão salva, a raiz espera a sessão (o guard leva para a área da pessoa)', () => {
    localStorage.setItem('sb-abc123-auth-token', '{}');
    expect(temSessaoSalva()).toBe(true);
    expect(rotaSemSessao('/')).toBe(false);
  });

  it('outras telas sempre esperam a sessão', () => {
    expect(rotaSemSessao('/clinicas')).toBe(false);
  });
});

describe('vigiarInatividade', () => {
  it('passadas 12 h sem uso, encerra uma vez', () => {
    vi.useFakeTimers();
    marcarSessaoAtiva(Date.now());
    const encerrar = vi.fn();
    const parar = vigiarInatividade(encerrar);
    vi.advanceTimersByTime(11 * HORA);
    expect(encerrar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(HORA + 2 * 60 * 1000);
    expect(encerrar).toHaveBeenCalledTimes(1);
    expect(encerrar).toHaveBeenCalledWith('inativo');
    vi.advanceTimersByTime(HORA);
    expect(encerrar).toHaveBeenCalledTimes(1);
    parar();
  });

  it('o uso adia o fim: clique a cada 6 h mantém a sessão', () => {
    vi.useFakeTimers();
    marcarSessaoAtiva(Date.now());
    const encerrar = vi.fn();
    const parar = vigiarInatividade(encerrar);
    for (let i = 0; i < 4; i++) {
      vi.advanceTimersByTime(6 * HORA);
      window.dispatchEvent(new Event('pointerdown'));
    }
    expect(encerrar).not.toHaveBeenCalled();
    parar();
  });

  it('no app instalado (standalone): a sessão salva não vence e o vigia não encerra', () => {
    vi.useFakeTimers();
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q === '(display-mode: standalone)' })) as unknown as typeof window.matchMedia;
    try {
      expect(sessaoVencida()).toBeNull(); // sem cookie e sem registro de uso
      const encerrar = vi.fn();
      const parar = vigiarInatividade(encerrar);
      vi.advanceTimersByTime(48 * HORA);
      expect(encerrar).not.toHaveBeenCalled();
      parar();
    } finally {
      window.matchMedia = original;
    }
  });

  it('depois de parar, não encerra mais', () => {
    vi.useFakeTimers();
    marcarSessaoAtiva(Date.now());
    const encerrar = vi.fn();
    vigiarInatividade(encerrar)();
    vi.advanceTimersByTime(13 * HORA);
    expect(encerrar).not.toHaveBeenCalled();
  });
});
