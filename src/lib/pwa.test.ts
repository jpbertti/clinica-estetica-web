// A landing carregava duas vezes na primeira visita: o service worker novo
// assume a página (clients.claim) e o controllerchange recarregava a aba.
import { describe, expect, it, vi } from 'vitest';
import { recarregarQuandoTrocarSW } from './pwa';

function swFalso(controleInicial: object | null) {
  const ouvintes: Array<() => void> = [];
  const sw = {
    controller: controleInicial,
    addEventListener: (_: 'controllerchange', fn: () => void) => void ouvintes.push(fn),
  };
  const trocar = (novo: object) => {
    sw.controller = novo;
    ouvintes.forEach((fn) => fn());
  };
  return { sw, trocar };
}

describe('recarregarQuandoTrocarSW', () => {
  it('primeira visita (a página não tinha service worker): não recarrega', () => {
    const { sw, trocar } = swFalso(null);
    const recarregar = vi.fn();
    recarregarQuandoTrocarSW(sw, recarregar);
    trocar({});
    expect(recarregar).not.toHaveBeenCalled();
  });

  it('deploy novo (um service worker troca o outro): recarrega uma vez', () => {
    const { sw, trocar } = swFalso({});
    const recarregar = vi.fn();
    recarregarQuandoTrocarSW(sw, recarregar);
    trocar({});
    trocar({});
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it('primeira visita e, depois, um deploy novo na mesma aba: recarrega no deploy', () => {
    const { sw, trocar } = swFalso(null);
    const recarregar = vi.fn();
    recarregarQuandoTrocarSW(sw, recarregar);
    trocar({});
    expect(recarregar).not.toHaveBeenCalled();
    trocar({});
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
});
