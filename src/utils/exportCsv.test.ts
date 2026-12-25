import { afterEach, describe, expect, it, vi } from 'vitest';
import { csvMoney, downloadCsv } from './exportCsv';

let conteudo: string;
async function exportar(linha: (string | number | null)[]) {
  let blob: Blob | undefined;
  vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { blob = b; return 'blob:x'; }, revokeObjectURL: () => {} });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  downloadCsv('teste', ['A'], [linha]);
  conteudo = await new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsText(blob!);
  });
  return conteudo.split('\r\n')[1];
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('exportar CSV', () => {
  it('nome que parece fórmula abre como texto na planilha', async () => {
    expect(await exportar(['=HYPERLINK("http://x")', '@soma', '+cmd'])).toBe(`"'=HYPERLINK(""http://x"")";'@soma;'+cmd`);
  });

  it('número negativo e porcentagem continuam números', async () => {
    expect(await exportar([csvMoney(-10.5), -3, '-2.5%', null])).toBe('-10,50;-3;-2.5%;');
  });
});
