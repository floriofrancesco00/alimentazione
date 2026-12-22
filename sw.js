/* Che Alimentazione Devastante — fa funzionare l'app senza rete (come Che Conti Devastanti).
   Tiene in memoria i file dell'app (non i dati: quelli stanno nel localStorage).
   A ogni pubblicazione cambia VERSIONE, il telefono scarica i file nuovi e butta i vecchi. */
importScripts('edizione.js');
const PREFISSO = (self.EDIZIONE && self.EDIZIONE.cache) || 'alim-';
const VERSIONE = '2026.12.22-1504';
const CACHE = PREFISSO + VERSIONE;
const FILE = [
  './',
  './index.html',
  './edizione.js',
  './stile.css',
  './cibi.js',
  './analizza.js',
  './etichetta.js',
  './ocr-lavoro.js',
  './voce.js',
  './voce-lavoro.js',
  './suoni.js',
  './app.js',
  './manifest.webmanifest',
  './campioni/campioni.json',
  './suoni/suoni.json',
  // i suoni (01/12/2026): piccoli, 8-35 KB l'uno, così suonano anche senza rete
  ...['sigla-arena', 'sigla-ferro', 'sigla-corno', 'sigla-fanfara', 'salva-morso', 'salva-sfrigolio', 'peso', 'campione',
    'obiettivo', 'elimina'].map(n => './suoni/' + n + '.mp3'),
  './font/anton.woff2',
  './icone/icona-180.png',
  './icone/icona-192.png',
  './icone/icona-512.png'
];
// Le foto dei campioni (fai_campioni.py) stanno in una memoria a parte che non cambia a ogni versione: si scaricano una
// volta sola. Se cambiano le foto, cambia CAMPIONI_CACHE.
const CAMPIONI_CACHE = PREFISSO + 'campioni-2';   // 2: dal 01/12/2026 più foto per campione (nomi nuovi)
// all'installazione si tengono la prima foto e la miniatura di ogni campione; le altre quando si guardano
const fotoDaTenere = () => fetch('./campioni/campioni.json?v=' + VERSIONE, { cache: 'reload' }).then(r => r.json())
  .then(l => l.flatMap(c => (c.foto && c.foto.length ? ['./campioni/' + c.foto[0].f, './campioni/' + c.mini] : [])))
  .catch(() => []);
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
      .then(() => Promise.all([caches.open(CAMPIONI_CACHE), fotoDaTenere()]))
      .then(([cache, foto]) => Promise.all(foto.map(async u => {
        try { if (!(await cache.match(u))) await cache.add(new Request(u, { cache: 'no-cache' })); }
        catch (e) { /* senza rete: la si tiene la prossima volta che si vede */ }
      })))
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
      .then(chiavi => Promise.all(chiavi.filter(k => (mia(k) && k !== CACHE) || (k.startsWith(PREFISSO + 'campioni-') && k !== CAMPIONI_CACHE)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// La libreria della voce (transformers.js) arriva da jsDelivr la prima volta che si usa Whisper: la si tiene, così poi
// la voce va anche senza rete. Il modello lo tiene la libreria nella sua memoria «transformers-cache».
const VOCE_CACHE = PREFISSO + 'voce-1';
const LETTORE_CACHE = PREFISSO + 'lettore-1';   // il lettore dei codici a barre (1 MB): si tiene dal primo uso
const ETICHETTA_CACHE = PREFISSO + 'etichetta-1';   // il lettore delle etichette (Tesseract, 8 MB): dal primo uso (05/12/2026)
const OCR_CACHE = PREFISSO + 'ocr-1';   // il lettore delle foto (PaddleOCR, 38 MB): dal primo uso (16/12/2026)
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
  if (indirizzo.pathname.includes('/lettore/') || indirizzo.pathname.includes('/etichetta/')) {
    evento.respondWith(caches.open(indirizzo.pathname.includes('/etichetta/') ? ETICHETTA_CACHE : LETTORE_CACHE).then(cache => cache.match(richiesta, { ignoreSearch: true }).then(trovata => trovata ? isolata(trovata) :
      fetch(richiesta).then(risposta => { if (risposta.ok) cache.put(richiesta, risposta.clone()); return isolata(risposta); }))));
    return;
  }
  if (indirizzo.pathname.includes('/ocr/')) {
    evento.respondWith(caches.open(OCR_CACHE).then(cache => cache.match(richiesta, { ignoreSearch: true }).then(trovata => trovata ? isolata(trovata) :
      fetch(richiesta).then(risposta => { if (risposta.ok) cache.put(richiesta, risposta.clone()); return isolata(risposta); }))));
    return;
  }
  evento.respondWith(
    caches.match(richiesta, { ignoreSearch: true, cacheName: CACHE })
      .then(trovata => trovata || (indirizzo.pathname.includes('/campioni/') ? caches.match(richiesta, { ignoreSearch: true, cacheName: CAMPIONI_CACHE }) : null))
      .then(trovata => {
      if (trovata) return isolata(trovata);
      return fetch(richiesta).then(risposta => {
        // una foto non ancora in memoria: la si tiene per la prossima volta senza rete
        if (risposta.ok && indirizzo.pathname.includes('/campioni/') && /\.webp$/.test(indirizzo.pathname)) {
          const copia = risposta.clone();
          caches.open(CAMPIONI_CACHE).then(c => c.put(richiesta, copia));
        }
        return isolata(risposta);
      })
        .catch(() => richiesta.mode === 'navigate' ? caches.match('./', { ignoreSearch: true, cacheName: CACHE }).then(isolata) : Response.error());
    })
  );
});
