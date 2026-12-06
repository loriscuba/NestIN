/* Service worker del gestionale NestIN: serve solo a renderlo installabile sul telefono.
   Niente cache offline: il gestionale mostra sempre l'ultima versione pubblicata e i dati veri da Supabase. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* rete diretta */ });
