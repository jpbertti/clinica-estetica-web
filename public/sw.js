/* Service worker da Clínica Estética (PWA).
 * - App shell em cache (offline básico).
 * - Navegações: network-first com fallback ao index em cache.
 * - Assets com hash (/assets/...) e app shell: cache-first. O resto não passa pelo SW.
 * - Push: exibe notificação e foca/abre a janela ao clicar.
 */
// Versão vinda da query do registro (/sw.js?v=BUILD_ID) — muda a cada deploy,
// então o cache antigo é descartado no activate e a aba recarrega na versão nova.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE = `clinica-${VERSION}`;
const APP_SHELL = ['/', '/index.html', '/favicon.ico', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(APP_SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // só same-origin

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html').then((r) => r || caches.match('/'))),
    );
    return;
  }

  // Só passa por aqui o que o SW guarda: /assets/ (hash, imutáveis) e o app shell.
  // O resto (API, imagens, outras páginas) vai direto para a rede, sem o SW no
  // meio: uma falha de rede ali virava "FetchEvent ... network error".
  const guardado = url.pathname.startsWith('/assets/') || APP_SHELL.includes(url.pathname);
  if (!guardado) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res && res.ok && url.pathname.startsWith('/assets/')) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      });
    }),
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Clínica Estética';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/' },
    }),
  );
});

// O clique só abre páginas do próprio app. Link de outro site (ou "//site",
// "javascript:") vira a página inicial (C21).
function destinoDoAviso(url) {
  const inicio = new URL('/', self.location.origin).href;
  if (typeof url !== 'string' || url === '') return inicio;
  try {
    const destino = new URL(url, self.location.origin);
    return destino.origin === self.location.origin ? destino.href : inicio;
  } catch (e) {
    return inicio;
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = destinoDoAviso(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
