import { afterEach, describe, expect, it, vi } from 'vitest';
import { focarPrimeiroErro } from './focarErro';

const quadro = () => new Promise((r) => requestAnimationFrame(() => r(null)));
const rolar = vi.fn();
Element.prototype.scrollIntoView = rolar;

afterEach(() => {
  document.body.innerHTML = '';
  rolar.mockClear();
});

describe('foco no campo com erro (P-18)', () => {
  it('vai ao primeiro campo com erro e o traz para o meio da tela', async () => {
    document.body.innerHTML = '<input id="a"><select id="b" aria-invalid="true"></select><input id="c" aria-invalid="true">';
    focarPrimeiroErro();
    await quadro();
    expect(document.activeElement?.id).toBe('b');
    expect(rolar).toHaveBeenCalledWith({ block: 'center' });
  });

  it('aviso de um bloco sem campo também recebe o foco', async () => {
    document.body.innerHTML = '<p id="aviso" data-erro>Escolha um item</p>';
    focarPrimeiroErro();
    await quadro();
    expect(document.activeElement?.id).toBe('aviso');
  });

  it('com uma janela aberta, só ela conta', async () => {
    document.body.innerHTML = '<input id="fora" aria-invalid="true"><div role="dialog"><input id="dentro" aria-invalid="true"></div>';
    focarPrimeiroErro();
    await quadro();
    expect(document.activeElement?.id).toBe('dentro');
  });

  it('sem erro na tela, não mexe no foco', async () => {
    document.body.innerHTML = '<input id="a">';
    focarPrimeiroErro();
    await quadro();
    expect(document.activeElement).toBe(document.body);
  });
});
