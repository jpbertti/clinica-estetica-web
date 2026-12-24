// Copiar (padrão do sistema): todo botão de copiar passa por `copiarTexto`, que
// mostra o aviso flutuante do topo (some sozinho e tem o X). Sem a área de
// transferência moderna (celular antigo, app instalado), copia pelo jeito antigo.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { copiarTexto } from './copiar';

const clipboardOriginal = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
afterEach(() => {
  vi.clearAllMocks();
  if (clipboardOriginal) Object.defineProperty(navigator, 'clipboard', clipboardOriginal);
  else delete (navigator as { clipboard?: unknown }).clipboard;
});

const comClipboard = (writeText: (t: string) => Promise<void>) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

describe('copiarTexto', () => {
  it('copia e mostra o aviso de sucesso', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    comClipboard(writeText);
    await expect(copiarTexto('ABC123', 'Código copiado')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('ABC123');
    expect(toast.success).toHaveBeenCalledWith('Código copiado');
  });

  it('sem a área de transferência moderna: copia pelo jeito antigo e avisa igual', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const exec = vi.fn().mockReturnValue(true);
    (document as { execCommand?: unknown }).execCommand = exec;
    await expect(copiarTexto('link', 'Link copiado')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(toast.success).toHaveBeenCalledWith('Link copiado');
  });

  it('se nada funcionar: aviso de erro', async () => {
    comClipboard(vi.fn().mockRejectedValue(new Error('negado')));
    (document as { execCommand?: unknown }).execCommand = vi.fn().mockReturnValue(false);
    await expect(copiarTexto('x', 'ok')).resolves.toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});

describe('copiar é padrão', () => {
  it('nenhuma tela usa a área de transferência direto: todas passam por copiarTexto (que mostra o aviso)', () => {
    const raiz = path.resolve(__dirname, '..');
    const arquivos = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = path.join(dir, n);
        return statSync(p).isDirectory() ? arquivos(p) : [p];
      });
    const diretos = arquivos(raiz)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.endsWith(path.join('lib', 'copiar.ts')))
      .filter((f) => readFileSync(f, 'utf8').includes('navigator.clipboard'))
      .map((f) => path.relative(raiz, f));
    expect(diretos).toEqual([]);
  });
});
