import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { renderHook } from '@testing-library/react';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useEvento } from './useEvento';

describe('useEvento', () => {
  it('a função é a mesma entre renders', () => {
    const { result, rerender } = renderHook(({ n }) => useEvento(() => n), { initialProps: { n: 1 } });
    const primeira = result.current;
    rerender({ n: 2 });
    expect(result.current).toBe(primeira);
  });

  it('chama a versão mais nova (vê props e estado atuais)', () => {
    const { result, rerender } = renderHook(({ n }) => useEvento((x: number) => n + x), { initialProps: { n: 1 } });
    rerender({ n: 10 });
    expect(result.current(5)).toBe(15);
  });

  it('o efeito roda só quando o que ele lista muda, não a cada render', () => {
    const carregou = vi.fn();
    const { rerender } = renderHook(
      ({ id, filtro }) => {
        const carregar = useEvento(() => carregou(id, filtro));
        useEffect(() => {
          carregar();
        }, [id, carregar]);
      },
      { initialProps: { id: 'a', filtro: 'x' } },
    );
    rerender({ id: 'a', filtro: 'y' });
    expect(carregou).toHaveBeenCalledTimes(1);
    rerender({ id: 'b', filtro: 'y' });
    expect(carregou).toHaveBeenCalledTimes(2);
    expect(carregou).toHaveBeenLastCalledWith('b', 'y');
  });
});

describe('guarda (7.6)', () => {
  const SRC = path.resolve(__dirname, '..');
  const arquivos = (dir: string): string[] =>
    readdirSync(dir).flatMap((nome) => {
      const p = path.join(dir, nome);
      if (statSync(p).isDirectory()) return arquivos(p);
      return /\.tsx?$/.test(p) ? [p] : [];
    });

  it('nenhum eslint-disable de react-hooks/exhaustive-deps no src', () => {
    const com = arquivos(SRC)
      .filter((f) => /eslint-disable[^\n]*react-hooks\/exhaustive-deps/.test(readFileSync(f, 'utf-8')))
      .filter((f) => !f.endsWith('useEvento.test.tsx'))
      .map((f) => path.relative(SRC, f).split(path.sep).join('/'));
    expect(com, 'Use o useEvento para o efeito rodar só quando o que ele lista muda.').toEqual([]);
  });
});
