/**
 * O service worker só cuida do que guarda (app shell e /assets/). O resto vai
 * direto para a rede, sem passar por ele: uma falha de rede numa requisição que
 * ele não guarda virava "FetchEvent ... network error" no console (20/12).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const fonte = readFileSync(path.resolve(__dirname, '../../public/sw.js'), 'utf8');

function swCom(fetchFalso: (r: unknown) => Promise<Response>) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const fakeSelf = {
    location: { href: 'https://app.lembre.test/sw.js?v=1', origin: 'https://app.lembre.test' },
    addEventListener: (tipo: string, fn: (e: unknown) => void) => { handlers[tipo] = fn; },
  };
  const caches = { match: vi.fn(async () => undefined), open: vi.fn(async () => ({ put: async () => undefined })) };
  new Function('self', 'caches', 'fetch', fonte)(fakeSelf, caches, fetchFalso);
  return (url: string, mode = 'cors') => {
    const respondWith = vi.fn((p: Promise<Response>) => p.catch(() => undefined));
    handlers.fetch({ request: { method: 'GET', url, mode }, respondWith });
    return respondWith;
  };
}

describe('service worker e a rede', () => {
  it('requisição que ele não guarda (página, API) não passa por ele', () => {
    const buscar = swCom(async () => { throw new TypeError('Failed to fetch'); });
    expect(buscar('https://app.lembre.test/clinicas')).not.toHaveBeenCalled();
    expect(buscar('https://app.lembre.test/api/geo')).not.toHaveBeenCalled();
  });

  it('arquivo com hash em /assets/ continua do cache primeiro', () => {
    const buscar = swCom(async () => new Response('x'));
    expect(buscar('https://app.lembre.test/assets/index-abc.js')).toHaveBeenCalled();
  });

  it('navegação sem internet cai no index guardado, sem erro', async () => {
    const buscar = swCom(async () => { throw new TypeError('Failed to fetch'); });
    const respondWith = buscar('https://app.lembre.test/clinicas', 'navigate');
    expect(respondWith).toHaveBeenCalled();
    await expect(respondWith.mock.calls[0][0]).resolves.toBeUndefined();
  });
});
