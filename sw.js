/* Che Alimentazione Devastante — fa funzionare l'app senza rete (come Che Conti Devastanti).
   Tiene in memoria i file dell'app (non i dati: quelli stanno nel localStorage).
   A ogni pubblicazione cambia VERSIONE, il telefono scarica i file nuovi e butta i vecchi. */
importScripts('edizione.js');
const PREFISSO = (self.EDIZIONE && self.EDIZIONE.cache) || 'alim-';
const VERSIONE = '2026.11.30-2011';
const CACHE = PREFISSO + VERSIONE;
const FILE = [
  './',
  './index.html',
  './edizione.js',
  './stile.css',
  './cibi.js',
  './analizza.js',
  './voce.js',
  './voce-lavoro.js',
  './app.js',
  './manifest.webmanifest',
  './font/anton.woff2',
  './icone/icona-180.png',
  './icone/icona-192.png',
  './icone/icona-512.png'
];
// solo le memorie di questa app: sullo stesso dominio c'è anche Che Conti Devastanti («conti-…»)
const mia = k => k.startsWith(PREFISSO) && /^\d/.test(k.slice(PREFISSO.length));

self.addEventListener('install', evento => {
  evento.waitUntil(
    Promise.all(FILE.map(u =>
      // «?v=» salta anche la memoria di GitHub; ogni file si legge subito e si mette in memoria solo se sono arrivati
      // tutti, della stessa versione (un app.js di un'altra versione romperebbe l'app)
      fetch(new Request(u + '?v=' + VERSIONE, { cache: 'reload' })).then(async r => {
        if (!r.ok) throw new Error(u + ' ' + r.status);
        const corpo = await r.blob();
        if (u === './app.js' && !(await corpo.text()).includes("const VERSIONE = '" + VERSIONE + "'")) throw new Error('app.js di un\'altra versione');
        return [u, new Response(corpo, { status: r.status, statusText: r.statusText, headers: r.headers })];
      })))
      .then(coppie => caches.open(CACHE).then(cache => Promise.all(coppie.map(([u, r]) => cache.put(u, r)))))
      .then(() => self.skipWaiting())
  );
});

// la pagina chiede quale versione ha il service worker («Cerca aggiornamenti»): Safari non lo dice da solo
self.addEventListener('message', evento => {
  if (evento.data === 'versione' && evento.ports && evento.ports[0]) evento.ports[0].postMessage(VERSIONE);
});

self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches.keys()
      .then(chiavi => Promise.all(chiavi.filter(k => mia(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// La libreria della voce (transformers.js) arriva da jsDelivr la prima volta che si usa Whisper: la si tiene, così poi
// la voce va anche senza rete. Il modello lo tiene la libreria nella sua memoria «transformers-cache».
const VOCE_CACHE = PREFISSO + 'voce-1';
const VOCE_HOST = 'cdn.jsdelivr.net';

// Intestazioni che rendono la pagina «isolata»: Whisper può usare più thread insieme (2,5-3 volte più veloce).
function isolata(risposta) {
  if (!risposta || risposta.type === 'opaque' || risposta.type === 'opaqueredirect' || !risposta.status) return risposta;
  const h = new Headers(risposta.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(risposta.body, { status: risposta.status, statusText: risposta.statusText, headers: h });
}

self.addEventListener('fetch', evento => {
  const richiesta = evento.request;
  if (richiesta.method !== 'GET') return;
  const indirizzo = new URL(richiesta.url);
  if (indirizzo.hostname === VOCE_HOST && /^\/npm\/(@huggingface\/transformers|onnxruntime-web)@/.test(indirizzo.pathname)) {
    evento.respondWith(caches.open(VOCE_CACHE).then(cache => cache.match(richiesta).then(trovata => trovata ||
      fetch(richiesta).then(risposta => { if (risposta.ok) cache.put(richiesta, risposta.clone()); return risposta; }))));
    return;
  }
  if (indirizzo.origin !== self.location.origin) return;
  evento.respondWith(
    caches.match(richiesta, { ignoreSearch: true, cacheName: CACHE }).then(trovata => {
      if (trovata) return isolata(trovata);
      return fetch(richiesta).then(isolata)
        .catch(() => richiesta.mode === 'navigate' ? caches.match('./', { ignoreSearch: true, cacheName: CACHE }).then(isolata) : Response.error());
    })
  );
});
