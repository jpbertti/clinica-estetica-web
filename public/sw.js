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
  const title = data.title || 'Lembrê';
  const avisos = [
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      // Avisos do mesmo tipo se agrupam (o novo substitui o anterior, com som).
      tag: typeof data.tipo === 'string' && data.tipo ? 'lembre-' + data.tipo : undefined,
      renotify: !!data.tipo,
      data: { url: data.url || null, id: data.id || null },
    }),
  ];
  // Número de não lidas no ícone do app, onde o aparelho aceita.
  if (typeof data.naoLidas === 'number' && self.navigator && self.navigator.setAppBadge) {
    avisos.push(
      (data.naoLidas > 0 ? self.navigator.setAppBadge(data.naoLidas) : self.navigator.clearAppBadge()).catch(() => undefined),
    );
  }
  event.waitUntil(Promise.all(avisos));
});

// Aviso sem link: o app abre o sino nele (/?aviso=<id> → a área de quem está logado).
function linkDoAviso(dados) {
  if (!dados) return null;
  if (typeof dados.url === 'string' && dados.url !== '') return dados.url;
  if (typeof dados.id === 'string' && /^[0-9a-f-]{36}$/i.test(dados.id)) return '/?aviso=' + dados.id;
  return null;
}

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
  const target = destinoDoAviso(linkDoAviso(event.notification.data));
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
