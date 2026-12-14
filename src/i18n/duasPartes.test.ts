// Auditoria 12/12, 10.25: o pt-BR chega em duas partes. Aqui o dicionário
// começa só com o ptBRInicial (módulos novos, sem o resto que o setup junta).
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
      get length() {
        return dados.size;
      },
    },
  });
});

async function i18nNovo() {
  vi.resetModules();
  const i18n = await import('.');
  const { ptBR } = await import('./dicionario');
  return { ...i18n, ptBR };
}

describe('i18n: pt-BR em duas partes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('a chave da primeira parte funciona antes do resto chegar', async () => {
    const { t, ptBR } = await i18nNovo();
    expect(ptBR.completo).toBe(false);
    expect(t('cookies.accept')).toBe('Aceitar');
  });

  it('chave do resto: vazio enquanto baixa (não a chave crua), texto depois', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { t, textosCompletos, useI18n } = await i18nNovo();
    expect(t('navegacao.dashboard')).toBe('');
    await textosCompletos();
    expect(t('navegacao.dashboard')).toBe('Dashboard');
    expect(useI18n.getState().completos).toBe(true);
  });

  it('chave que não existe em lugar nenhum: a chave, depois que o resto chegou', async () => {
    const { t, textosCompletos } = await i18nNovo();
    await textosCompletos();
    expect(t('nao.existe')).toBe('nao.existe');
  });

  it('tela leve: a abertura não espera o resto', async () => {
    const { idiomaPronto, ptBR } = await i18nNovo();
    await idiomaPronto('/login');
    expect(ptBR.completo).toBe(false);
  });

  it('fora das telas leves: a abertura espera o resto', async () => {
    const { idiomaPronto, ptBR } = await i18nNovo();
    await idiomaPronto('/admin');
    expect(ptBR.completo).toBe(true);
  });
});
