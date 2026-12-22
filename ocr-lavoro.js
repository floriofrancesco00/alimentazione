/* Che Alimentazione Devastante — il lettore delle foto (16/12/2026): PaddleOCR (PP-OCRv6: det «tiny», rec «small», Apache 2.0) fatto
   girare sul telefono con onnxruntime-web (MIT). Gratis, niente chiavi, la foto non esce dal telefono.

   Ha preso il posto di Tesseract, che sulle etichette perdeva le virgole («4,0 g» → «40 g», «1,5» → «15»): sua critica
   «così fa veramente cagare», con la tabella dei biscotti alla mela letta 40 proteine e 4 carboidrati.

   Gira in un Web Worker che si chiude dopo ogni foto: così la memoria dei modelli torna libera (Safari chiude le app
   che ne tengono troppa). Due passi:
     1. «det» trova le strisce di testo nella foto (anche un po' storte);
     2. «rec» legge ogni striscia, ritagliata dalla foto a piena risoluzione.
   Le parole escono già raddrizzate (la pendenza della foto tolta), pronte per etichetta.js. */
/* global ort */
'use strict';
importScripts('ocr/ort.wasm.min.js');

const BASE = new URL('ocr/', self.location.href).href;
ort.env.wasm.wasmPaths = BASE;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

let sessioni = null, caratteri = null;
// i pesi dei file (per la percentuale mentre si scaricano la prima volta)
const PESI = { 'ort-wasm-simd-threaded.wasm': 14848852, 'det.onnx': 1780590, 'rec.onnx': 21159378 };
const TOTALE = Object.values(PESI).reduce((a, b) => a + b, 0);
let presi = 0;
async function prendi(nome) {
  const r = await fetch(BASE + nome);
  if (!r.ok) throw new Error(nome + ' ' + r.status);
  if (!PESI[nome] || !r.body) return new Uint8Array(await r.arrayBuffer());
  const pezzi = [], lettore = r.body.getReader();
  let lungo = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    pezzi.push(value); lungo += value.length; presi += value.length;
    self.postMessage({ passo: 'carico', quanto: Math.min(1, presi / TOTALE) });
  }
  const tutto = new Uint8Array(lungo);
  let i = 0;
  for (const p of pezzi) { tutto.set(p, i); i += p.length; }
  return tutto;
}
function carica() {
  if (!sessioni) sessioni = (async () => {
    const opz = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false };
    caratteri = JSON.parse(new TextDecoder().decode(await prendi('caratteri.json')));
    ort.env.wasm.wasmBinary = await prendi('ort-wasm-simd-threaded.wasm');
    const det = await ort.InferenceSession.create(await prendi('det.onnx'), opz);
    const rec = await ort.InferenceSession.create(await prendi('rec.onnx'), opz);
    return { det, rec };
  })().catch(e => { sessioni = null; throw e; });
  return sessioni;
}

// Le immagini sono semplici mappe di punti { w, h, d: RGBA }: niente tele nel lavoratore (OffscreenCanvas non c'è
// dappertutto), e così si prova uguale su ogni motore.
// Il riquadro W×H il cui punto (x, y) viene dal punto (ox + x·ax − y·ay, oy + x·ay + y·ax) della foto: ridotto,
// ingrandito o ruotato. Restituisce l'ingresso del modello: canali BGR uno dopo l'altro, normalizzati.
function tensore(img, W, H, ox, oy, ax, ay, media, dev) {
  const { w, h, d } = img, n = W * H, out = new Float32Array(3 * n);
  // se si riduce molto, più campioni per punto (se no le virgole e i tratti sottili si perdono)
  const passi = Math.min(3, Math.max(1, Math.round(Math.hypot(ax, ay))));
  const somma = [0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    somma[0] = somma[1] = somma[2] = 0;
    for (let sy = 0; sy < passi; sy++) for (let sx = 0; sx < passi; sx++) {
      const u = x + (sx + 0.5) / passi, v = y + (sy + 0.5) / passi;
      let px = ox + u * ax - v * ay - 0.5, py = oy + u * ay + v * ax - 0.5;
      if (px < -1 || py < -1 || px > w || py > h) { somma[0] += 255; somma[1] += 255; somma[2] += 255; continue; }   // fuori dalla foto: bianco
      px = px < 0 ? 0 : px > w - 1 ? w - 1 : px; py = py < 0 ? 0 : py > h - 1 ? h - 1 : py;
      const x0 = px | 0, y0 = py | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0, fx = px - x0, fy = py - y0;
      const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4;
      for (let k = 0; k < 3; k++) somma[k] += (d[a + k] * (1 - fx) + d[b + k] * fx) * (1 - fy) + (d[c + k] * (1 - fx) + d[e + k] * fx) * fy;
    }
    const i = y * W + x, q = passi * passi * 255;
    out[i] = (somma[2] / q - media[0]) / dev[0];
    out[n + i] = (somma[1] / q - media[1]) / dev[1];
    out[2 * n + i] = (somma[0] / q - media[2]) / dev[2];
  }
  return new ort.Tensor('float32', out, [1, 3, H, W]);
}

const mediana = a => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };

// le macchie di testo della mappa di «det»: per ognuna centro, direzione, lunghezza e altezza (nella scala della mappa)
let SOGLIA = 0.2, MINP = 10, MEDIA = 0.45;
function macchie(mappa, W, H) {
  const visti = new Uint8Array(W * H), pila = new Int32Array(W * H), punti = new Int32Array(W * H), out = [];
  for (let s = 0; s < W * H; s++) {
    if (visti[s] || mappa[s] <= SOGLIA) continue;
    let cima = 0, n = 0, somma = 0;
    pila[cima++] = s; visti[s] = 1;
    while (cima) {
      const i = pila[--cima], x = i % W, y = (i / W) | 0;
      punti[n++] = i; somma += mappa[i];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy, j = yy * W + xx;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || visti[j] || mappa[j] <= SOGLIA) continue;
        visti[j] = 1; pila[cima++] = j;
      }
    }
    if (n < MINP || somma / n < MEDIA) continue;
    let mx = 0, my = 0;
    for (let k = 0; k < n; k++) { mx += punti[k] % W; my += (punti[k] / W) | 0; }
    mx /= n; my /= n;
    let xx = 0, yy = 0, xy = 0;
    for (let k = 0; k < n; k++) { const x = punti[k] % W - mx, y = ((punti[k] / W) | 0) - my; xx += x * x; yy += y * y; xy += x * y; }
    out.push({ punti: punti.slice(0, n), mx, my, ang: 0.5 * Math.atan2(2 * xy, xx - yy) });
  }
  return out;
}

// il rettangolo di una macchia, lungo la direzione data; poi allargato (la mappa segna il cuore della scritta)
function rettangolo(m, ang, W) {
  const co = Math.cos(ang), si = Math.sin(ang);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const i of m.punti) {
    const x = i % W - m.mx, y = ((i / W) | 0) - m.my, u = x * co + y * si, v = -x * si + y * co;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  const w = u1 - u0 + 1, h = v1 - v0 + 1, d = w * h * 1.4 / (2 * (w + h)), cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { cx: m.mx + cu * co - cv * si, cy: m.my + cu * si + cv * co, w: w + 2 * d, h: h + 2 * d, ang, lungo: w / h };
}

async function trova(det, img, zona, lato) {
  const f = Math.min(lato / Math.max(zona.w, zona.h), 2.5);
  const W = Math.max(32, Math.round(zona.w * f / 32) * 32), H = Math.max(32, Math.round(zona.h * f / 32) * 32);
  // (la scala orizzontale e quella verticale possono differire di poco per il multiplo di 32: si tiene conto di ognuna)
  const kx = zona.w / W, ky = zona.h / H;
  const ingresso = tensore(img, W, H, zona.x, zona.y, kx, 0, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
  if (Math.abs(ky - kx) > 0.001) {
    const giusto = riscalato(img, zona, W, H);
    ingresso.data.set(tensore(giusto, W, H, 0, 0, 1, 0, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]).data);
  }
  const esce = await det.run({ [det.inputNames[0]]: ingresso });
  const mappa = esce[det.outputNames[0]].data;
  const ms = macchie(mappa, W, H);
  // la pendenza della foto: dalle strisce lunghe (una cifra da sola non ha una direzione affidabile)
  const lunghe = ms.map(m => rettangolo(m, m.ang, W)).filter(r => r.lungo >= 3);
  const pend = mediana(lunghe.map(r => r.ang));
  const sx = zona.w / W, sy = zona.h / H;
  const scatole = ms.map(m => {
    let r = rettangolo(m, m.ang, W);
    if (r.lungo < 3 || Math.abs(r.ang - pend) > 0.2) r = rettangolo(m, pend, W);
    return { cx: zona.x + r.cx * sx, cy: zona.y + r.cy * sy, w: r.w * sx, h: r.h * sy, ang: r.ang };
  }).filter(r => r.h >= 6 && r.w >= 4);
  return { scatole, pend };
}

async function leggiStriscia(rec, img, r) {
  const H = 48, W = Math.min(2400, Math.max(16, Math.ceil(H * r.w / r.h / 8) * 8));
  const k = r.h / H, ax = k * Math.cos(r.ang), ay = k * Math.sin(r.ang);
  const ox = r.cx - (W / 2) * ax + (H / 2) * ay, oy = r.cy - (W / 2) * ay - (H / 2) * ax;
  const esce = await rec.run({ [rec.inputNames[0]]: tensore(img, W, H, ox, oy, ax, ay, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]) });
  const u = esce[rec.outputNames[0]], [, T, C] = u.dims, d = u.data;
  let testo = '', somma = 0, n = 0, prima = 0;
  for (let t = 0; t < T; t++) {
    let best = 0, val = d[t * C];
    for (let c = 1; c < C; c++) if (d[t * C + c] > val) { val = d[t * C + c]; best = c; }
    if (best && best !== prima) { testo += best - 1 < caratteri.length ? caratteri[best - 1] : ' '; somma += val; n++; }
    prima = best;
  }
  return { t: testo.trim(), c: n ? somma / n : 0 };
}

// la zona di una foto ridotta o ingrandita a W×H (due scale diverse)
function riscalato(img, z, W, H) {
  const d = new Uint8ClampedArray(W * H * 4), kx = z.w / W, ky = z.h / H;
  for (let y = 0; y < H; y++) {
    const py = Math.max(0, Math.min(img.h - 1, z.y + (y + 0.5) * ky - 0.5)), y0 = py | 0, y1 = Math.min(img.h - 1, y0 + 1), fy = py - y0;
    for (let x = 0; x < W; x++) {
      const px = Math.max(0, Math.min(img.w - 1, z.x + (x + 0.5) * kx - 0.5)), x0 = px | 0, x1 = Math.min(img.w - 1, x0 + 1), fx = px - x0;
      for (let k = 0; k < 3; k++) d[(y * W + x) * 4 + k] = (img.d[(y0 * img.w + x0) * 4 + k] * (1 - fx) + img.d[(y0 * img.w + x1) * 4 + k] * fx) * (1 - fy)
        + (img.d[(y1 * img.w + x0) * 4 + k] * (1 - fx) + img.d[(y1 * img.w + x1) * 4 + k] * fx) * fy;
    }
  }
  return { w: W, h: H, d };
}

// una foto girata di uno, due o tre quarti (in senso orario)
function girata(img, quarti) {
  const { w, h, d } = img, W = quarti % 2 ? h : w, H = quarti % 2 ? w : h, out = new Uint8ClampedArray(W * H * 4);
  const da = new Uint32Array(d.buffer, d.byteOffset, w * h), a = new Uint32Array(out.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xx = quarti === 1 ? h - 1 - y : quarti === 2 ? w - 1 - x : y, yy = quarti === 1 ? x : quarti === 2 ? h - 1 - y : w - 1 - x;
    a[yy * W + xx] = da[y * w + x];
  }
  return { w: W, h: H, d: out };
}

async function leggi(img, zona, lato, sens) {
  SOGLIA = sens ? sens[0] : 0.2; MEDIA = sens ? sens[1] : 0.45; MINP = sens ? sens[2] : 10;
  const { det, rec } = await carica();
  const z = zona || { x: 0, y: 0, w: img.w, h: img.h };
  const { scatole, pend } = await trova(det, img, z, lato || 1280);
  self.postMessage({ passo: 'leggo', quanto: 0 });
  const tg = Math.tan(pend), parole = [];
  // 22/12/2026, la bustina gialla storta: il rilevatore univa due righe vicine in una macchia sola (box alto il doppio) e il
  // riconoscitore ne leggeva spazzatura («CA CrtG-9» al posto di «CARBOIDRATI … 67 g»). Una macchia molto più alta delle
  // altre righe si divide in tante strisce quante ne contiene e ognuna si legge da sola.
  const alt = mediana(scatole.filter(r => r.w >= 3 * r.h).map(r => r.h));
  const strisce = [];
  for (const r of scatole) {
    const n = alt && r.w >= 3 * r.h && r.h > 1.5 * alt ? Math.min(4, Math.max(2, Math.round(r.h / alt))) : 1;
    if (n === 1) { strisce.push(r); continue; }
    const passo = r.h / n, co = Math.cos(r.ang), si = Math.sin(r.ang);
    for (let k = 0; k < n; k++) {
      const d = (k - (n - 1) / 2) * passo;
      strisce.push({ cx: r.cx - d * si, cy: r.cy + d * co, w: r.w, h: passo * 1.25, ang: r.ang, diviso: true });
    }
  }
  for (let i = 0; i < strisce.length; i++) {
    const r = strisce[i];
    const { t, c } = await leggiStriscia(rec, img, r);
    if (i % 5 === 4) self.postMessage({ passo: 'leggo', quanto: (i + 1) / strisce.length });
    if (!t || c < 0.5) continue;
    const y = r.cy - r.cx * tg;   // raddrizzata
    parole.push({ t, c: Math.round(c * 1000) / 1000, x0: r.cx - r.w / 2, x1: r.cx + r.w / 2, y0: y - r.h / 2, y1: y + r.h / 2, yf: r.cy });
  }
  return { parole, pend, scatole: strisce };
}

// { foto: { w, h, d } } arriva una volta sola; poi le richieste: «quarti» = girata di 90° per volta (la chiede la pagina
// se dritta non si capisce), «zona» = solo quel riquadro (della foto già girata), ingrandito, se la tabella è piccola
let originale = null;
self.onmessage = async e => {
  const { foto: nuova, zona, lato, quarti, id, sens } = e.data || {};
  if (nuova) originale = { w: nuova.w, h: nuova.h, d: nuova.d };
  if (id === undefined) return;
  try {
    const foto = quarti ? girata(originale, quarti) : originale;
    const ris = await leggi(foto, zona, lato, sens);
    self.postMessage({ id, fatto: true, parole: ris.parole, scatole: ris.scatole, largo: foto.w, alto: foto.h });
  } catch (err) {
    self.postMessage({ id, errore: String((err && err.message) || err) });
  }
};
