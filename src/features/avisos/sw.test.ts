// Avisos por push, PR B: o service worker agrupa por tipo, põe o número no
// ícone e, no aviso sem link, abre o sino no próprio aviso (/?aviso=<id>).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const ID = '33333333-3333-4333-8333-333333333333';

function carregarSw() {
  const handlers: Record<string, (e: unknown) => void> = {};
  const openWindow = vi.fn(async () => null);
  const showNotification = vi.fn(async () => undefined);
  const setAppBadge = vi.fn(async () => undefined);
  const clearAppBadge = vi.fn(async () => undefined);
  const fakeSelf = {
    location: { href: 'https://app.lembre.test/sw.js?v=1', origin: 'https://app.lembre.test' },
    addEventListener: (tipo: string, fn: (e: unknown) => void) => { handlers[tipo] = fn; },
    clients: { matchAll: async () => [], openWindow, claim: async () => undefined },
    registration: { showNotification },
    navigator: { setAppBadge, clearAppBadge },
    skipWaiting: async () => undefined,
  };
  new Function('self', 'caches', readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8'))(fakeSelf, {});
  const esperar = async (evento: string, e: Record<string, unknown>) => {
    let espera: Promise<unknown> = Promise.resolve();
    handlers[evento]({ ...e, waitUntil: (p: Promise<unknown>) => { espera = p; } });
    await espera;
  };
  return {
    openWindow, showNotification, setAppBadge, clearAppBadge,
    receber: (dados: unknown) => esperar('push', { data: { json: () => dados, text: () => '' } }),
    clicar: (data: unknown) => esperar('notificationclick', { notification: { close: () => undefined, data } }),
  };
}

describe('service worker: avisos', () => {
  it('mostra o aviso agrupado pelo tipo e guarda link e id', async () => {
    const sw = carregarSw();
    await sw.receber({ title: 'Novo agendamento', body: 'Amanhã', url: null, tipo: 'agendamento', id: ID, naoLidas: 4 });
    expect(sw.showNotification).toHaveBeenCalledWith('Novo agendamento', expect.objectContaining({
      body: 'Amanhã', tag: 'lembre-agendamento', renotify: true, data: { url: null, id: ID },
    }));
    expect(sw.setAppBadge).toHaveBeenCalledWith(4);
  });

  it('zero não lidas apaga o número do ícone; sem o número, não mexe', async () => {
    const sw = carregarSw();
    await sw.receber({ title: 'x', naoLidas: 0 });
    expect(sw.clearAppBadge).toHaveBeenCalled();
    await sw.receber({ title: 'y' });
    expect(sw.setAppBadge).not.toHaveBeenCalled();
  });

  it('aviso sem link abre o sino nele', async () => {
    const sw = carregarSw();
    await sw.clicar({ url: null, id: ID });
    expect(sw.openWindow).toHaveBeenCalledWith(`https://app.lembre.test/?aviso=${ID}`);
  });

  it('aviso com link abre o link; sem nada, a página inicial', async () => {
    const sw = carregarSw();
    await sw.clicar({ url: '/agenda?id=1', id: ID });
    expect(sw.openWindow).toHaveBeenLastCalledWith('https://app.lembre.test/agenda?id=1');
    await sw.clicar({ url: null, id: 'nao-e-id' });
    expect(sw.openWindow).toHaveBeenLastCalledWith('https://app.lembre.test/');
  });
});
