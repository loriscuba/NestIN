/* Service worker del gestionale NestIN: lo rende installabile e riceve le notifiche push
   (prenotazioni, spostamenti e annullamenti dei colloqui fatti dai genitori in NestApp).
   Niente cache offline: il gestionale mostra sempre l'ultima versione pubblicata e i dati veri da Supabase. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* rete diretta */ });

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'NestIN', {
    body: data.body || '',
    icon: 'icon-192.png',
    badge: 'badge-96.png',
    tag: data.tag || 'nestin',
    data: { url: data.url || './#/agenda' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || './#/agenda', self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope)) {
        // App già aperta: le diciamo quale pagina mostrare (cambio di pagina interno, senza ricaricare).
        await c.focus();
        c.postMessage({ type: 'open-url', url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
