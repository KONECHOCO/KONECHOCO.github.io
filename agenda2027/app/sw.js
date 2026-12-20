// Service worker minimo: rende l'app installabile (PWA / Microsoft Store) e
// mostra una pagina semplice senza rete. I dati restano nel browser (IndexedDB).
const OFFLINE_HTML = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
  '<body style="background:#2B1A0E;color:#eee;font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0">' +
  '<p>Agenda 2027 needs an internet connection to start.</p>';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html' } })));
});
