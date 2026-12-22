/* Che Alimentazione Devastante — la tabella nutrizionale letta da una foto (05/12/2026, rifatta l'11/12/2026).

   Sua richiesta: «se faccio una foto a un qualcosa, l'app capisce cosa può trovare e salva i dati di quello che ho
   mangiato»: il pacchetto di Baiocchi al pistacchio mangiato intero, con la tabella sul retro. Scelta sua: niente
   modello a pagamento, la lettura del testo sul telefono (Tesseract, in `etichetta/`).

   Qui c'è solo il testo → numeri, senza browser (si prova con Node: prova_etichetta.js). Il testo che esce da una
   foto di una confezione è sporco: la «g» diventa «9», «8» o «€» («25g» → «259», «58g» → «588»), le virgole
   spariscono («7,0g» → «709»), «11g» diventa «lg» o «ug», le righe si perdono o si spezzano. Per questo ogni numero ha
   più letture possibili, e si sceglie quella che torna:
   - con la colonna della porzione (28 g: «25g | 7,0g» dice che 259 era 25 e 709 era 7,0);
   - con le calorie: 4 × proteine + 4 × carboidrati + 9 × grassi + 2 × fibra ≈ kcal (e kcal ≈ kJ ÷ 4,184);
   - (dall'11/12) con più letture della stessa foto: la foto intera, il ritaglio della tabella, il ritaglio coi
     colori invertiti (testo chiaro su fondo scuro, come la Vitalis). Un numero su cui due letture concordano vale di
     più. Dalle parole con la loro posizione si ricostruiscono anche le righe della tabella, che la lettura della
     foto intera spezza in colonne.
   Quello che non si legge si ricava dalla porzione o dalle calorie, e si segna come da controllare: l'ultima parola
   è sempre sua, sui campi che può correggere.

   11/12/2026, sua critica sulla Vitalis («ha dato dei valori totalmente sballati, deve essere nettamente
   migliorato»): proteine 32 invece di 11, carboidrati 6 invece di 58, confezione 100 invece di 310 g. */
(function (radice) {
  'use strict';

  const piatto = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const val = x => parseFloat(String(x).replace(',', '.'));

  // le storpiature di Tesseract dentro e intorno ai numeri, prima di cercarli
  function pulisci(riga) {
    return String(riga || '')
      .replace(/(\d)\s?[€&](?=[\s|\]\)}.,;:'"*]|$)/g, '$1g')            // «58€» → 58g
      .replace(/(\d)q(?=[\s|\])}.,;]|$)/g, '$1g')                          // «58q» → 58g
      .replace(/(\d)[oO](?=\d)/g, '$10').replace(/(\d)[oO](?=\d)/g, '$10') // «2O1» → 201
      .replace(/(^|[\s|(\[\]:;=])[oO](?=\s?[g9]\b|[.,]\d)/g, '$10')     // «O g», «Og», «O,5» → 0
      .replace(/(\d)[lI|](?=\d)/g, '$11')                                  // «8l1» → 811
      .replace(/(^|[\s|(\[\]])S(?=\d{2})/g, '$15')                        // «S97» → 597
      .replace(/\bk\s?[jil1d)]\b/gi, 'kJ');                                // «kI», «Kd», «KJ» → kJ
  }

  // un numero letto, con le sue letture possibili e quanto «costa» ognuna (0 = com'è scritto)
  function letture(tok) {
    const out = [];
    const metti = (v, costo) => {
      if (!isFinite(v) || v < 0) return;
      const g = out.find(x => Math.abs(x.v - v) < 1e-9);
      if (g) g.costo = Math.min(g.costo, costo); else out.push({ v, costo });
    };
    // la virgola persa («709» → 7,0; «042» → 0,42): ogni posizione, l'ultima costa meno
    const virgole = (s, c0, cUlt) => {
      if (s.length < 2 || s.length > 4) return;
      if (s[0] === '0') { metti(val('0.' + s.slice(1)), c0 + Math.min(0.5, cUlt)); return; }
      for (let i = s.length - 1; i >= 1; i--) metti(val(s.slice(0, i) + '.' + s.slice(i)), c0 + cUlt + 0.2 * (s.length - 1 - i));
    };
    const s = tok.s.replace(/\s/g, '').replace(/[oO]/g, '0');
    const sep = /[.,]/.test(s);
    const conUnita = tok.u === 'g' || tok.u === '%' || tok.u === 'kcal' || tok.u === 'kj';
    const zeroDavanti = !sep && /^0\d/.test(s);
    // «lg», «ug»: solo le letture delle lettere, mai «com'è scritto»
    if (tok.alt) { for (const a of tok.alt) metti(val(a.s), a.costo); return out; }
    metti(val(s), (conUnita ? 0 : 0.6) + (zeroDavanti ? 1.5 : 0));
    if (tok.u === 'kcal' || tok.u === 'kj' || tok.u === '%') return out;
    // la «g» letta come «9» o «8»: «259» → 25, «588» → 58, «0,709» → 0,70, «748» → 7,4
    if (!tok.u && /\d[98]$/.test(s) && s.replace(/[.,]/, '').length >= 2) {
      const t = s.slice(0, -1), c = s.endsWith('9') ? 0.3 : 0.45;
      if (!/[.,]$/.test(t)) {
        metti(val(t), c + (!/[.,]/.test(t) && /^0\d/.test(t) ? 1.5 : 0));
        if (!/[.,]/.test(t)) virgole(t, c, 0.5);
      }
    }
    // la virgola persa: «90g» → 9,0; «46» → 4,6; «100» → 10,0 o 1,00
    if (!sep) virgole(s, 0, tok.u === 'g' ? 1.2 : 1);
    return out;
  }

  // i numeri di una riga, nell'ordine: «25g | 7,0g | 10%» → tre gettoni
  function gettoni(riga) {
    const out = [];
    const t = pulisci(riga);
    const re = /(<\s*)?(\d+(?:\s?[.,]\s?\d+)?)\s*(kcal|kca1|keal|kcai|kcat|kcol|kcel|kal|kj|kl|mg|ml|g\b|gr\b|%)?/gi;
    let m;
    while ((m = re.exec(t))) {
      let u = (m[3] || '').toLowerCase();
      if (/^k[a-z1]*l$|^kal$/.test(u)) u = 'kcal';
      else if (u === 'kl') u = 'kj';
      else if (u === 'gr') u = 'g';
      out.push({ s: m[2], u: u || null, meno: !!m[1], i: m.index });
    }
    // «11g» letto come «lg», «ug», «Ilg»: lettere al posto delle cifre, solo se subito dopo c'è la «g»
    const re2 = /(^|[\s|(\[\]:])([lI|u1]{1,3})\s?[g9€](?=[\s|\])}.,;:'"]|$)/g;
    while ((m = re2.exec(t))) {
      const lettere = m[2];
      if (/^1+$/.test(lettere)) continue;   // già preso sopra
      const uni = lettere.replace(/u/g, '11').replace(/[lI|]/g, '1');
      const alt = [{ s: uni, costo: 0.7 }];
      if (/^[lI|]$/.test(lettere)) alt.push({ s: '11', costo: 0.8 });
      out.push({ s: uni, u: 'g', meno: false, i: m.index + m[1].length, alt, lettere: true });
    }
    return out.sort((a, b) => a.i - b.i);
  }

  const CAMPI = [
    ['g', r => /gr?ass|[gcq]ras[sg5]|grasa|lipid|\bfat\b|matieres gr/.test(r) && !/satur|di cui|acidi|dont|of which|insatur|monoins|polins/.test(r)],
    ['c', r => /ca[rt]b[o0]|[gc]atb[o0]|b[o0]idr|rb[o0]id|glucid|carbohydr/.test(r) && !/zucch|sucres|sugar|di cui|dont|poliol/.test(r)],
    ['fib', r => /fibr|fibe/.test(r)],
    ['p', r => /prot[eé]|protei|rotein|otein|\bote ?ine\b|\bteine\b/.test(r)],
    ['sale', r => /\bsale\b|\bsel\b|\bsalt\b/.test(r)],
  ];
  const RIGA_ENERGIA = r => /energ|nergia|valore energ/.test(r);
  const RIGA_RIFERIMENTO = r => /riferimento|assunzion|adulto|reference|8400|2000 kcal/.test(r);

  // le righe della tabella dalle parole con la loro posizione (la lettura della foto intera le spezza in colonne):
  // si raggruppano per altezza, tenendo conto della foto storta (la pendenza delle righe di Tesseract)
  function righeDaParole(parole) {
    const ps = (parole || []).filter(w => w && w.t && String(w.t).trim());
    if (!ps.length) return [];
    const hs = ps.map(w => w.y1 - w.y0).sort((a, b) => a - b);
    const h = Math.max(4, hs[hs.length >> 1] || 10);
    const perLinea = new Map();
    for (const w of ps) if (w.l !== undefined) { if (!perLinea.has(w.l)) perLinea.set(w.l, []); perLinea.get(w.l).push(w); }
    const pend = [];
    for (const ws of perLinea.values()) {
      if (ws.length < 2) continue;
      ws.sort((a, b) => a.x0 - b.x0);
      const a = ws[0], b = ws[ws.length - 1], dx = (b.x0 + b.x1) / 2 - (a.x0 + a.x1) / 2;
      if (dx > 3 * h) pend.push(((b.y0 + b.y1) / 2 - (a.y0 + a.y1) / 2) / dx);
    }
    pend.sort((a, b) => a - b);
    const s = pend.length ? Math.max(-0.2, Math.min(0.2, pend[pend.length >> 1])) : 0;
    const yc = w => (w.y0 + w.y1) / 2 - s * (w.x0 + w.x1) / 2;
    const righe = [];
    for (const w of ps.slice().sort((a, b) => yc(a) - yc(b))) {
      const r = righe.length && Math.abs(yc(w) - righe[righe.length - 1].y) < h * 0.55 ? righe[righe.length - 1] : null;
      if (r) { r.ws.push(w); r.y = (r.y * (r.ws.length - 1) + yc(w)) / r.ws.length; } else righe.push({ y: yc(w), ws: [w] });
    }
    return righe.map(r => r.ws.sort((a, b) => a.x0 - b.x0).map(w => w.t).join(' '));
  }

  // porzione, peso della confezione e nome: dal testo di tutte le letture insieme
  function confezione(testi) {
    const ris = { porzione: null, netto: null, nome: '', porzioni: null };
    const righe = testi.flatMap(t => String(t || '').split(/\r?\n/)).map(r => r.trim()).filter(Boolean);
    const tutto = piatto(righe.map(pulisci).join('\n'));
    const num = x => parseFloat(String(x).replace(',', '.'));
    const ok = n => n > 0 && n <= 1000 && n !== 100;
    // la porzione: «(6x28g)», «una porzione = 30 g», «per porzione (30 g)», «porzione di 250 ml», «6 porzioni da 250 ml».
    // Il numero si prende intero e poi, se finisce con 9 o 8 senza unità, si toglie la «g» letta male («289» → 28):
    // l'11/12 «(6x28» senza la g diventava 2 + «8» e la porzione 2 g mandava fuori strada tutti i conti.
    const N = String.raw`(\d{1,4}(?:[.,]\d{1,2})?)(?![\d.,]*\d)\s*(g\b|m[li1]\b|m\b)?`;
    const numero = (v, u) => {
      v = String(v);
      if (!u && !/[.,]/.test(v) && v.length >= 3 && /[98]$/.test(v)) v = v.slice(0, -1);
      return num(v);
    };
    // tutte le porzioni scritte in tutte le letture, e poi la più credibile: con l'unità, trovata più volte, e mai
    // quella con l'ultima cifra persa (l'11/12 su WebKit «6 porzioni da 25 a» in due letture batteva «da 250 MI.»)
    const candP = [];
    const aggiungi = (s, u, punti, porzioni) => {
      const v = numero(s, u);
      if (ok(v)) candP.push({ v, cifre: String(s).replace(/[.,].*$/, ''), punti: punti + (u ? 1.5 : 0), porzioni });
    };
    for (const m of tutto.matchAll(new RegExp(String.raw`(\d{1,2})\s*[x×]\s*` + N, 'g'))) {
      aggiungi(m[2], m[3], 1, +m[1]);
      // «(6x280)»: la g letta 0 (11/12, WebKit sui Baiocchi): anche 28, e decide il peso della confezione
      if (!m[3] && /^\d{2}0$/.test(m[2])) aggiungi(m[2].slice(0, -1), null, 0.5, +m[1]);
    }
    const prove = [
      String.raw`porzione\s*(?:=|:|da|di|\()?\s*` + N,
      String.raw`porzioni?\s*(?:da|di)\s*` + N,
      String.raw`porzione[^0-9\n]{0,14}\(\s*` + N + String.raw`\s*\)`,
      String.raw`\b100\s*(?:g|ml|9)\s*[|\]\[l(]?\s*` + N,
    ];
    for (const re of prove) for (const m of tutto.matchAll(new RegExp(re, 'g'))) aggiungi(m[1], m[2], 0);
    const perValore = new Map();
    for (const c of candP) {
      const o = perValore.get(c.v);
      if (!o) perValore.set(c.v, { ...c, volte: 1 });
      else { o.volte++; if (c.punti > o.punti) o.punti = c.punti; if (c.porzioni) o.porzioni = c.porzioni; }
    }
    const valoriP = [...perValore.values()];
    // i pesi scritti con l'unità («168g», «310 g ℮», «1689» con la g letta 9): porzioni × porzione che ci torna = +2
    const pesi = [...tutto.matchAll(/(?:^|[^\d.,])(\d{2,4})(?:[.,]\d+)?\s*(g|ml|℮|9|8)?(?![\d.,]*\d)/g)]
      .flatMap(m => m[2] === '9' || m[2] === '8' ? [+m[1]] : m[2] ? [+m[1]] : /^\d{3,4}$/.test(m[1]) && /[98]$/.test(m[1]) ? [+m[1].slice(0, -1)] : []);
    for (const o of valoriP) {
      if (o.porzioni && pesi.some(x => Math.abs(x - o.porzioni * o.v) <= 0.01 * o.porzioni * o.v)) o.punti += 2;
      o.punti += 0.5 * Math.min(2, o.volte - 1);
      if (valoriP.some(x => x !== o && x.cifre.length === o.cifre.length + 1 && x.cifre.startsWith(o.cifre))) o.punti -= 1.2;
    }
    valoriP.sort((a, b) => b.punti - a.punti);
    if (valoriP.length) { ris.porzione = valoriP[0].v; if (valoriP[0].porzioni) ris.porzioni = valoriP[0].porzioni; }
    // le porzioni nella confezione: «contiene circa 10 porzioni», «contiene 6 porzioni da 250 ml»
    const mc = tutto.match(/contien[ei]\s*(?:circa\s*)?(\d{1,3})\s*porzion/);
    if (mc && !ris.porzioni) ris.porzioni = +mc[1];
    if (!ris.porzione) {
      // «6 porzioni da 250,» senza l'unità letta
      const md = tutto.match(/porzioni?\s*da\s*(\d{2,3})(?=[\s,.;:|)]|$)/);
      if (md && ok(+md[1])) ris.porzione = +md[1];
    }
    // il peso della confezione, fra più candidati col loro punteggio (11/12: «Fibre 748 228 e» dava 228, «Energia 3420 è»
    // dava 3420, «6% = 5 LE» 5 litri). Mai dalle righe dei valori; il segno ℮ vale solo con l'unità («310g e», «1,5 L e»)
    // o su una riga corta; i litri solo coi decimali o fino a 3 («1,5 L»).
    const sicure = righe.filter(r => { const p = piatto(r); return !CAMPI.some(([, f]) => f(p)) && !RIGA_ENERGIA(p) && !/satur|zucch|sucres|kcal|kj\b/.test(p); }).map(r => piatto(pulisci(r)));
    const conv = (n, u) => n * (/^(kg|l|lt|litri?)$/.test(u) ? 1000 : u === 'cl' ? 10 : 1);
    const cand = [];
    for (const r of sicure) {
      let m = r.match(/(?:peso netto|contenuto netto|net wt|poids net|peso)\s*:?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(kg|g|ml|cl|l|lt)\b/);
      if (m) cand.push({ v: conv(num(m[1]), m[2]), punti: 3 });
      const re = /(?:^|[^\d.,])(\d{1,4}(?:[.,]\d{1,2})?)\s*(kg|g|gr|ml|cl|l|lt)\s*[e€℮](?=\s|$|[)|.,;'"])/g;
      while ((m = re.exec(r))) {
        const u = m[2] === 'gr' ? 'g' : m[2];
        if (/^(l|lt)$/.test(u) && !/[.,]/.test(m[1]) && num(m[1]) > 3) continue;
        cand.push({ v: conv(num(m[1]), u), punti: 2 + (r.length <= 30 ? 0.5 : 0) });
      }
      // senza unità: «168 ℮», o «168 e» su una riga corta; mai la data di scadenza («10/07/2027 (P)»)
      const mu = r.match(/(?:^|[^\d/.,])(\d{2,4})\s*(℮|e(?=\s*$|\s*[)(]))/);
      if (mu && !/^(19|20)\d\d$/.test(mu[1]) && (mu[2] === '℮' || r.length <= 24)) cand.push({ v: +mu[1], punti: mu[2] === '℮' ? 1.2 : 0.8 });
    }
    if (ris.porzioni && ris.porzione) cand.push({ v: Math.round(ris.porzioni * ris.porzione * 10) / 10, punti: 1.5 });
    const stima = ris.porzioni && ris.porzione ? ris.porzioni * ris.porzione : null;
    for (const c of cand) {
      if (stima && Math.abs(c.v - stima) <= stima * 0.15) c.punti += 1;          // torna con «circa 10 porzioni da 30 g»
      if (ris.porzione && c.v < ris.porzione) c.punti -= 3;                       // una confezione più piccola della porzione
    }
    const buoni = cand.filter(c => c.v >= 10 && c.v <= 10000 && c.punti > 0).sort((a, b) => b.punti - a.punti);
    const netto = buoni.length ? buoni[0].v : null;
    ris.netto = netto;
    // il nome: la denominazione prima di «Ingredienti» («Biscotti farciti con crema al pistacchio - Ingredienti: …»)
    const mnome = righe.join(' ').match(/([A-ZÀ-Úa-zà-ú][A-Za-zÀ-ú' ,]{6,70}?)\s*[-–—:]\s*Ingredient[ie]/);
    if (mnome) ris.nome = mnome[1].replace(/^[^A-ZÀ-Ú]*(?=[A-ZÀ-Ú])/, '').replace(/\s+/g, ' ').trim();
    return ris;
  }

  // da un testo: le calorie possibili e i grammi possibili di ogni campo, con la porzione P (se si conosce)
  function candidatiDi(testo, P) {
    const righe = String(testo || '').split(/\r?\n/).map(r => r.trim()).filter(Boolean);
    const piatte = righe.map(piatto);
    const candK = [];
    // calorie e kJ: dalla riga dell'energia fino ai grassi (anche su più righe: «Energia 2112 kJ 591 kJ» / «505 kcal»);
    // mai i 2000 kcal delle assunzioni di riferimento
    // (tutte le righe con «energia», non solo la prima: l'11/12 sui Baiocchi le calorie stavano sotto la seconda)
    const inizi = piatte.map((p, i) => RIGA_ENERGIA(p) ? i : -1).filter(i => i >= 0).slice(0, 3);
    const iEn = inizi.length ? inizi[0] : -1;
    const inZona = new Set();
    for (const i0 of inizi) {
      let fine = Math.min(righe.length, i0 + 7);
      for (let j = i0 + 2; j < fine; j++) if (CAMPI.some(([c, f]) => c !== 'sale' && f(piatte[j]))) { fine = j; break; }
      for (let j = i0; j < fine; j++) if (!RIGA_RIFERIMENTO(piatte[j])) inZona.add(j);
    }
    if (!inizi.length) righe.forEach((r, j) => { if (!RIGA_RIFERIMENTO(piatte[j])) inZona.add(j); });
    const gEn = [...inZona].sort((a, b) => a - b).flatMap(j => gettoni(righe[j]));
    const kcalT = gEn.filter(t => t.u === 'kcal'), kjT = gEn.filter(t => t.u === 'kj');
    const daColonne = (lista, fattore, extra) => {
      // due valori nel rapporto della porzione («13 kcal 33 kcal» con 250 ml): il piccolo è per 100, l'altro per porzione
      const coppia = new Map();
      if (P) for (const x of lista.slice(0, 3)) for (const y of lista.slice(0, 3)) {
        const a = val(x.s), b = val(y.s);
        // (prova forte: l'11/12 sui Baiocchi numeri sbagliati della colonna della porzione tornavano con 141 kcal)
        if (x !== y && a > 0 && Math.abs(b - a * P / 100) <= Math.max(1, 0.06 * a * P / 100)) { coppia.set(x, -1.2); if (!coppia.has(y)) coppia.set(y, 1.5); }
      }
      // la prima colonna con una cifra persa davanti («05 kcal | 141 kcal» con 28 g: 141 → 502-505, e «05» è la coda
      // di 505): la seconda è la porzione (11/12, Baiocchi)
      if (P && P < 100 && lista.length >= 2) {
        const [x, y] = lista, b = val(y.s);
        if (/^\d{2,3}$/.test(x.s) && b > 0) {
          for (let n = Math.ceil((b - 0.5) * 100 / P); n <= Math.floor((b + 0.5) * 100 / P); n++) {
            if (String(n).length > x.s.length && String(n).endsWith(x.s)) { coppia.set(y, 1.5); candK.push({ v: n * fattore, costo: -0.6 + extra, kj: fattore !== 1 }); break; }
          }
        }
      }
      lista.slice(0, 3).forEach((t, n) => {
        const cp = coppia.get(t) || 0;
        for (const l of letture(t)) {
          candK.push({ v: l.v * fattore, costo: l.costo + extra + [0, 0.4, 0.8][n] + cp, kj: fattore !== 1 });
          if (P) candK.push({ v: l.v * fattore * 100 / P, costo: l.costo + extra + [1, 0.7, 1][n] - (cp > 0 ? 1.2 : 0), kj: fattore !== 1 });
        }
      });
    };
    daColonne(kcalT, 1, iEn >= 0 ? 0 : 0.5);
    daColonne(kjT, 1 / 4.184, iEn >= 0 ? 0.1 : 0.6);
    // kcal e kJ che concordano: più sicuri
    for (const x of candK) if (!x.kj && candK.some(y => y.kj && Math.abs(y.v - x.v) <= Math.max(1.5, 0.015 * x.v))) x.costo -= 0.3;
    const kj = kjT[0] ? val(kjT[0].s) : null;

    // i grammi di ogni campo: prima colonna (100 g), seconda (porzione) per controllo
    const cand = {};
    for (const [campo, prova] of CAMPI) {
      const lista = [];
      let rango = 0;
      for (let i = 0; i < righe.length && rango < 3; i++) {
        const p = piatte[i];
        if (!prova(p)) continue;
        // i numeri dopo la parola; se la riga non ne ha, quelli della riga dopo (l'OCR a volte va a capo)
        const parola = p.match(campo === 'g' ? /gr?ass|[gcq]ras[sg5]|grasa|lipid|fat|matieres/ : campo === 'c' ? /ca[rt]b[o0]|[gc]atb[o0]|b[o0]idr|rb[o0]id|glucid|carbohydr/ :
          campo === 'fib' ? /fibr|fibe/ : campo === 'p' ? /prot|otein|rotei|ote ?ine|teine/ : /sale|sel|salt/);
        const dopo = parola ? p.slice(parola.index) : p;
        let fonte = dopo;
        let toks = gettoni(dopo).filter(t => t.u !== '%' && t.u !== 'kcal' && t.u !== 'kj' && t.u !== 'mg' && t.u !== 'ml');
        let costoRiga = 0.4 * rango + (righe[i].length > 70 ? 0.6 : 0);
        if (!toks.length && i + 1 < righe.length && !CAMPI.some(([, f]) => f(piatte[i + 1])) && !RIGA_ENERGIA(piatte[i + 1])) {
          fonte = piatte[i + 1];
          toks = gettoni(fonte).filter(t => t.u !== '%' && t.u !== 'kcal' && t.u !== 'kj' && t.u !== 'mg' && t.u !== 'ml');
          costoRiga += 0.3;
        }
        rango++;
        if (!toks.length) continue;
        const a = toks[0];
        // la seconda colonna è la porzione solo se viene prima della percentuale della prima: «79] 6% … +2» (11/12,
        // Baiocchi) col 2 dei disegni accanto confermava 7 g di carboidrati
        const tuttiDopo = gettoni(fonte);
        const b = toks[1] && !tuttiDopo.some(t => t.u === '%' && t.i > toks[0].i && t.i < toks[1].i) ? toks[1] : null;
        for (const la of letture(a)) {
          let costo = la.costo + costoRiga, confermato = false, smentito = false;
          let v = la.v;
          if (b && P) {
            // la colonna della porzione conferma o smentisce
            // (una lettura della porzione che torna entro l'8%, o 0,15 g: conferma; meno se anche lei è un'ipotesi)
            const atteso = v * P / 100;
            const conferme = letture(b).filter(lb => lb.costo <= 1.25 && Math.abs(lb.v - atteso) <= Math.max(0.15, 0.08 * atteso)).map(lb => lb.costo);
            costo += conferme.length ? -0.7 + 0.25 * Math.min(...conferme) : (b.lettere || a.lettere ? 0.3 : 0.6);
            confermato = conferme.length > 0;
            // smentito: la porzione è letta bene (un numero vero, non un'ipotesi) e dice un'altra cosa
            smentito = !confermato && letture(b).some(lb => lb.costo <= 0.3);
          }
          if (v > 100) costo += 5;
          // quello che un'etichetta non dice quasi mai: più di 30 g di fibra, più di 10 g di sale, più di 50 di proteine
          if ((campo === 'fib' && v > 30) || (campo === 'sale' && v > 10) || (campo === 'p' && v > 50)) costo += 1.5;
          if (a.meno) v = v / 2;   // «<0,5 g»
          lista.push({ v, costo, conf: !!confermato, smentito });
        }
        if (b && P) {
          // la prima colonna letta male («20» per 25) ma la porzione buona («7,0g»): il valore dalla porzione
          for (const lb of letture(b)) { const v = lb.v * 100 / P; if (v <= 100 && !lista.some(x => Math.abs(x.v - v) < 0.6)) lista.push({ v, costo: lb.costo + costoRiga + 1.1 }); }
        }
        // solo la colonna della porzione letta (la prima persa): «Carboidrati … 17g | 6%»
        if (!b && P) for (const lb of letture(a)) lista.push({ v: lb.v * 100 / P, costo: lb.costo + costoRiga + 1.5 });
      }
      if (lista.length) cand[campo] = lista;
    }
    // i numeri delle calorie letti così come sono (anche dai kJ), per la prova delle due colonne fra letture diverse
    const diretti = kcalT.flatMap(t => letture(t).filter(l => l.costo <= 0.5).map(l => l.v))
      .concat(kjT.flatMap(t => letture(t).filter(l => l.costo <= 0.5).map(l => l.v / 4.184)));
    return { candK, cand, kj, diretti };
  }

  // più letture della stessa foto: lo stesso valore trovato da più letture costa meno
  // (accordo = false: il testo di Tesseract e le righe ricostruite dalle sue parole sono la stessa lettura, non due prove;
  // l'11/12 su WebKit «Fibre 4g» trovato in tutti e due valeva come confermato)
  function unisci(liste, tolleranza, accordo = true) {
    const out = [];
    liste.forEach((lista, n) => {
      for (const x of lista) {
        let o = out.find(y => Math.abs(y.v - x.v) <= tolleranza(x.v));
        if (!o) { o = { v: x.v, costo: x.costo, conf: false, smentito: true, solo: x.solo !== undefined ? x.solo : x.costo, da: new Map() }; out.push(o); }
        o.solo = Math.min(o.solo, x.solo !== undefined ? x.solo : x.costo);
        if (!x.smentito) o.smentito = false;
        if (x.costo < o.costo) { o.costo = x.costo; o.v = x.v; }
        if (x.conf) o.conf = true;
        o.da.set(n, Math.min(o.da.has(n) ? o.da.get(n) : Infinity, x.costo));
      }
    });
    for (const o of out) {
      const accordi = [...o.da.values()].filter(c => c <= 1).length;
      if (accordo) o.costo -= Math.min(0.7, 0.35 * Math.max(0, accordi - 1));
      delete o.da;
    }
    return out.sort((a, b) => a.costo - b.costo);
  }

  // input: un testo, o più letture ([testo, …] o [{ testo, parole }, …])
  function leggiTabella(input) {
    const lettureFoto = (Array.isArray(input) ? input : [input]).map(x => typeof x === 'string' || !x ? { testo: x || '' } : x);
    const gruppi = lettureFoto.map(l => {
      const t = [String(l.testo || '')];
      if (l.parole && l.parole.length) t.push(righeDaParole(l.parole).join('\n'));
      return t;
    });
    const conf = confezione(gruppi.flat());
    const ris = { k: null, kj: null, p: null, c: null, g: null, fib: null, sale: null, porzione: conf.porzione, netto: conf.netto, nome: conf.nome,
      incerti: [], ricavati: [], trovati: 0 };

    // la porzione dalle due colonne dell'energia, se non è scritta: 597 kJ / 1991 kJ → 30 g
    if (!ris.porzione) {
      for (const t of gruppi.flat()) {
        const righe = String(t).split(/\r?\n/);
        const i = righe.findIndex(r => RIGA_ENERGIA(piatto(r)));
        if (i < 0) continue;
        const kj = righe.slice(i, i + 3).flatMap(r => gettoni(r)).filter(x => x.u === 'kj');
        if (kj.length >= 2) {
          const a = val(kj[0].s), b = val(kj[1].s), P = 100 * b / a;
          if (a > 0 && P >= 5 && P <= 500 && P !== 100) { ris.porzione = Math.abs(P - Math.round(P / 5) * 5) <= P * 0.03 ? Math.round(P / 5) * 5 : Math.round(P); ris.porzioneRicavata = true; break; }
        }
      }
    }
    const P = ris.porzione;

    // i candidati di ogni lettura (testo di Tesseract e righe ricostruite insieme), poi tutte le letture insieme
    const perLettura = gruppi.map(ts => {
      const parti = ts.map(t => candidatiDi(t, P));
      const cand = {};
      for (const [campo] of CAMPI) cand[campo] = unisci(parti.map(x => x.cand[campo] || []), () => 1e-6, false).map(x => ({ v: x.v, costo: x.costo, conf: x.conf, smentito: x.smentito, solo: x.solo }));
      return { candK: unisci(parti.map(x => x.candK), () => 1e-6, false), cand, kj: parti.map(x => x.kj).find(x => x !== null) };
    });
    ris.kj = perLettura.map(x => x.kj).find(x => x !== null && x !== undefined) || null;
    const tolG = v => Math.max(0.051, 0.012 * v);
    const cand = {};
    for (const [campo] of CAMPI) {
      const u = unisci(perLettura.map(x => x.cand[campo]), tolG);
      if (u.length) cand[campo] = u.slice(0, 5);
    }
    const candK = unisci(perLettura.map(x => x.candK), v => Math.max(1, 0.01 * v));
    // le due colonne anche fra letture diverse: «33 kcal» in una e «13 kcal» in un'altra, con 250 ml, dicono che 13 è
    // per 100 e 33 per porzione (11/12, tè Matcha: vinceva il 33)
    if (P && P !== 100) {
      const diretti = gruppi.flatMap(ts => ts.flatMap(t => candidatiDi(t, P).diretti));
      const vicino = (a, b) => Math.abs(a - b) <= Math.max(1, 0.06 * b);
      for (const x of candK) {
        if (diretti.some(d => vicino(d, x.v * P / 100))) x.costo -= 0.6;
        if (diretti.some(d => vicino(x.v, d * P / 100))) x.costo += 0.8;
      }
      candK.sort((a, b) => a.costo - b.costo);
    }
    if (cand.sale && cand.sale[0].v <= 20) ris.sale = Math.round(cand.sale[0].v * 100) / 100;

    // la combinazione che torna con le calorie
    const campi = ['p', 'c', 'g', 'fib'];
    const opz = campi.map(c => cand[c] && cand[c].length ? cand[c] : [null]);
    const kOpz = candK.filter(x => x.v > 0 && x.v <= 900).slice(0, 8);
    let migliore = null;
    const giro = (i, scelti) => {
      if (i < campi.length) { for (const o of opz[i]) giro(i + 1, scelti.concat([o])); return; }
      const [p, c, g, f] = scelti;
      const somma = scelti.reduce((s, x) => s + (x ? x.v : 0), 0);
      if (somma > 105) return;
      let costo = scelti.reduce((s, x) => s + (x ? x.costo : 0), 0);
      const pieni = p && c && g;
      const macro = pieni ? 4 * p.v + 4 * c.v + 9 * g.v + 2 * (f ? f.v : 0) : null;
      let k = null, kCosto;
      if (kOpz.length) {
        let mk = null;
        for (const ko of kOpz) {
          const err = macro !== null ? Math.abs(ko.v - macro) / Math.max(40, ko.v) : 0;
          const ck = ko.costo + err * 12;
          if (!mk || ck < mk.ck) mk = { ck, v: ko.v };
        }
        costo += mk.ck; k = mk.v; kCosto = mk.ck;
      } else costo += 2;
      if (!migliore || costo < migliore.costo) migliore = { costo, p, c, g, f, k, macro, kCosto };
    };
    giro(0, []);
    const r1 = x => Math.round(x * 10) / 10;
    if (migliore) {
      if (migliore.p) ris.p = r1(migliore.p.v);
      if (migliore.c) ris.c = r1(migliore.c.v);
      if (migliore.g) ris.g = r1(migliore.g.v);
      if (migliore.f) ris.fib = r1(migliore.f.v);
      if (migliore.k !== null) ris.k = Math.round(migliore.k);
    }
    ris.trovati = ['k', 'p', 'c', 'g'].filter(x => ris[x] !== null).length;
    if (migliore) ris.costi = { k: migliore.kCosto, p: migliore.p && migliore.p.costo, c: migliore.c && migliore.c.costo, g: migliore.g && migliore.g.costo, fib: migliore.f && migliore.f.costo };
    // quello che manca si ricava, e si segna
    const fib = ris.fib || 0;
    if (ris.k === null && ris.p !== null && ris.c !== null && ris.g !== null) { ris.k = Math.round(4 * ris.p + 4 * ris.c + 9 * ris.g + 2 * fib); ris.ricavati.push('k'); }
    else if (ris.k !== null && ris.c === null && ris.p !== null && ris.g !== null) {
      const c = (ris.k - 4 * ris.p - 9 * ris.g - 2 * fib) / 4;
      if (c >= 0 && c <= 100) { ris.c = r1(c); ris.ricavati.push('c'); }
    } else if (ris.k !== null && ris.g === null && ris.p !== null && ris.c !== null) {
      const g = (ris.k - 4 * ris.p - 4 * ris.c - 2 * fib) / 9;
      if (g >= 0 && g <= 100) { ris.g = r1(g); ris.ricavati.push('g'); }
    } else if (ris.k !== null && ris.p === null && ris.c !== null && ris.g !== null) {
      const p = (ris.k - 4 * ris.c - 9 * ris.g - 2 * fib) / 4;
      if (p >= 0 && p <= 100) { ris.p = r1(p); ris.ricavati.push('p'); }
    }
    // (11/12/2026) il conto fine: dalle calorie e dagli altri valori, quanto dovrebbe valere ognuno. Le proteine pesano
    // poco (4 kcal al grammo): «7,8» letto «2,8» in tutte le letture passava il controllo delle calorie. Un valore che si
    // scosta di più di 1,2 g (o del 12%) da quello ricavato va in giallo, se la colonna della porzione non l'ha confermato.
    // Senza la fibra letta, fino a 16 kcal in più si danno alla fibra che non si vede.
    if (migliore && ris.k !== null && ris.p !== null && ris.c !== null && ris.g !== null && !ris.ricavati.length) {
      let R = ris.k - (4 * ris.p + 4 * ris.c + 9 * ris.g + 2 * (ris.fib || 0));
      if (ris.fib === null && R > 0) R = Math.max(0, R - 16);
      ris.residuo = Math.round(R * 10) / 10;
      const fuori = { p: Math.abs(R) / 4 > Math.max(1.2, 0.12 * ris.p), c: Math.abs(R) / 4 > Math.max(3, 0.06 * ris.c), g: Math.abs(R) / 9 > Math.max(1.5, 0.08 * ris.g) };
      for (const x of ['p', 'c', 'g']) if (fuori[x] && !(migliore[x] && migliore[x].conf) && !ris.incerti.includes(x)) ris.incerti.push(x);
    }
    // (11/12) la colonna della porzione, letta bene, smentisce il valore in ogni lettura: «Proteine | 309 | 250]» con
    // 28 g, tre letture uguali davano 30 g di proteine sicuri, e coi conti per porzione (141 kcal) tornava tutto
    let smentiti = 0;
    if (migliore) for (const x of ['p', 'c', 'g', 'f']) {
      const m = migliore[x];
      if (m && m.smentito && !m.conf) { smentiti++; const nome = x === 'f' ? 'fib' : x; if (!ris.incerti.includes(nome)) ris.incerti.push(nome); }
    }
    // (11/12) l'accordo fra le letture aiuta a scegliere ma da solo non rende sicuro un numero che in ogni lettura era
    // un'ipotesi: i ritagli della stessa foto sbagliano allo stesso modo («309» → 30 g di proteine in tre letture, su WebKit)
    // (soglia 0,85: una «g» letta 9 più la porzione che non conferma fa 0,9 e resta gialla anche se tre letture concordano;
    // più in basso andavano in giallo una decina di valori giusti sulle 40 etichette di prova)
    const dubbio = (m, soglia) => m.costo > soglia || (!m.conf && m.solo !== undefined && m.solo > Math.max(soglia, 0.85));
    // da controllare: i campi letti con un'ipotesi, o i conti che non tornano
    for (const x of ['k', 'p', 'c', 'g', 'fib']) {
      if (ris[x] === null) ris.incerti.push(x);
      else if (migliore && x !== 'k' && migliore[x === 'fib' ? 'f' : x] && dubbio(migliore[x === 'fib' ? 'f' : x], 0.5)) ris.incerti.push(x);
    }
    // i conti tornano davvero solo se le calorie sono lette (non ricavate) e nessun numero è un'ipotesi pesante: un
    // testo sporco può dare numeri sbagliati che tornano fra loro per caso
    const sicuri = migliore && !ris.ricavati.length && migliore.kCosto !== undefined && migliore.kCosto <= 0.9 &&
      ['p', 'c', 'g', 'f'].every(x => !migliore[x] || !dubbio(migliore[x], 0.6));
    ris.torna = controlla(ris) && !!sicuri && smentiti === 0;
    // calorie ricavate da numeri incerti: meglio il campo vuoto che un numero sbagliato che sembra letto
    if (!ris.torna && ris.ricavati.includes('k')) { ris.k = null; ris.ricavati = ris.ricavati.filter(x => x !== 'k'); }
    if (!ris.torna) for (const x of ['k', 'p', 'c', 'g']) if (!ris.incerti.includes(x)) ris.incerti.push(x);
    ris.incerti = [...new Set(ris.incerti)];
    return ris;
  }

  // le calorie tornano coi macro? (entro il 12%, o 20 kcal per le cose leggere)
  function controlla(v) {
    if (![v.k, v.p, v.c, v.g].every(x => x !== null && x !== undefined && isFinite(x))) return false;
    const macro = 4 * v.p + 4 * v.c + 9 * v.g + 2 * (v.fib || 0);
    return Math.abs(macro - v.k) <= Math.max(20, 0.12 * v.k);
  }

  // ---------------------------------------------------------------- il testo pulito (16/12/2026)
  // Col lettore nuovo (ocr-lavoro.js) il testo è quasi sempre giusto, virgole comprese: non serve più indovinare.
  // Si va in ordine: la parola del campo, poi il primo numero prima della parola successiva (la colonna dei 100 g).
  // Vale per le tabelle a colonne e per le etichette scritte di fila («Grassi 31,6 g, di cui…»).
  const PAROLE_CAMPO = [
    ['g', String.raw`grass[ioe]|gras[sh]?es|grasimi|graisses|lipid[ie]s?|\bfat\b|matieres grasses|\bfett\b`],
    ['c', String.raw`carboidrat[io]|carbohydrat\w*|carbo-?hydrates?|glucid[ies]+|kohlenhydrate|hidratos`],
    ['p', String.raw`protei?n[aei]s?\b|proteines?\b|protidi|eiwei\w*`],
    ['fib', String.raw`fibr[aei]s?\b|fibres?\b|fib[er]{2}\b|fiber\b|ballaststoffe`],
    ['sale', String.raw`\bsale\b|\bsalt\b|\bsel\b|\bsalz\b`],
    // le righe sotto («di cui…»): chiudono il campo di prima, e il loro numero non è di nessuno
    ['sotto', String.raw`di cui|of which|\bdont\b|saturi|saturates|satures|insatur|monoins|polins|polioli|zuccheri|sucres|sugars?\b|amido|sodio|vitamin\w*|calcio|magnesio|ferro\b|potassio|fosforo`],
    ['en', String.raw`energ\w*|kcal|\bkj\b`],
  ];

  function leggiPulito(testo) {
    let t = piatto(testo)
      .replace(/(^|[^a-z])(?:ll|ii|il|li)\s?g(?![a-z])/g, '$111g')          // «llg» → 11g
      .replace(/(^|[^a-z0-9.,])o\s?g(?![a-z])/g, '$10g')                    // «og» → 0g
      .replace(/(\d)[o](?=[.,\d])/g, '$10')
      .replace(/(\d)\s*([.,])\s+(\d)(?=\s?g\b)/g, '$1$2$3');                // «7, 4g»
    const tutte = new RegExp(PAROLE_CAMPO.map(([, r]) => '(' + r + ')').join('|'), 'g');
    const trovate = [];
    let m;
    while ((m = tutte.exec(t))) {
      const campo = PAROLE_CAMPO[m.slice(1).findIndex(x => x !== undefined)][0];
      trovate.push({ campo, i: m.index, fine: m.index + m[0].length });
    }
    // «acidi grassi», «grassi saturi»: è la riga sotto, non i grassi
    for (let j = 0; j < trovate.length; j++) {
      const x = trovate[j];
      if (x.campo !== 'g') continue;
      if (/(acidi|fatty acids|di cui|dont|of which)\s*\S{0,6}$/.test(t.slice(Math.max(0, x.i - 22), x.i)) ||
          /^\S{0,3}\s*(satur|insatur|monoins|polins)/.test(t.slice(x.fine, x.fine + 16))) x.campo = 'sotto';
    }
    const numeri = (da, a) => {
      const out = [], re = /(<\s*)?(\d{1,4}(?:[.,]\d{1,2})?)(?![\d])\s*(kcal|kj|mg|mcg|µg|ml|%|g\b)?/g;
      const pezzo = t.slice(da, a);
      let n;
      while ((n = re.exec(pezzo))) {
        const u = n[3] || '';
        if (u && u !== 'g') continue;
        let v = val(n[2]);
        if (v === 100 && /(per|su|ogni|\/)\s*$/.test(pezzo.slice(0, n.index))) continue;    // «per 100 g»
        if (!u && v > 100 && /9$/.test(n[2])) v = val(n[2].slice(0, -1));                   // «129» = 12 g
        if (v > 100) continue;
        if (n[1]) v = v / 2;
        out.push(v);
      }
      return out;
    };
    const ris = { p: null, c: null, g: null, fib: null, sale: null, k: null };
    const colonne = {};
    for (const campo of ['p', 'c', 'g', 'fib', 'sale']) {
      for (let j = 0; j < trovate.length && ris[campo] === null; j++) {
        if (trovate[j].campo !== campo) continue;
        // fino alla parola di un altro campo («Grassi - Matières grasses 4,6g»: le due parole sono lo stesso campo)
        let k = j + 1;
        while (k < trovate.length && trovate[k].campo === campo) k++;
        const nn = numeri(trovate[j].fine, k < trovate.length ? trovate[k].i : t.length);
        if (nn.length) { ris[campo] = nn[0]; colonne[campo] = nn; }
      }
    }
    // le calorie: i numeri con «kcal», le coppie «1612/383», i kJ divisi per 4,184
    const candK = [];
    for (const x of t.matchAll(/(\d{1,4}(?:[.,]\d)?)\s*kcal/g)) candK.push({ v: val(x[1]), peso: 0 });
    for (const x of t.matchAll(/(\d{2,4})\s*(?:kj)?\s*[\/\-–|]\s*(\d{1,4})/g)) {
      const a = +x[1], b = +x[2];
      if (b > 0 && Math.abs(a / b - 4.184) < 0.15) candK.push({ v: b, peso: -1 });
    }
    for (const x of t.matchAll(/(\d{2,4})\s*kj/g)) candK.push({ v: Math.round(+x[1] / 4.184), peso: 2 });
    const completi = ris.p !== null && ris.c !== null && ris.g !== null;
    const macro = completi ? 4 * ris.p + 4 * ris.c + 9 * ris.g + 2 * (ris.fib || 0) : null;
    const buoni = candK.filter(x => x.v > 0 && x.v <= 900);
    if (buoni.length) {
      buoni.forEach((x, n) => { x.costo = macro === null ? x.peso * 10 + n : Math.abs(x.v - macro) + x.peso; });
      buoni.sort((a, b) => a.costo - b.costo);
      ris.k = Math.round(buoni[0].v);
    }
    ris.colonne = colonne;
    return ris;
  }

  // La stessa cosa guardando dove stanno le parole (le bottiglie curve e le confezioni storte spostano i numeri nella
  // riga sbagliata): ogni numero va all'etichetta più vicina in altezza fra quelle alla sua sinistra; per ogni campo
  // vale il primo da sinistra, che è la colonna dei 100 g.
  // una parola lunga con una o due lettere sbagliate («Prcteine», «abdrat»): si riconosce lo stesso
  const NOMI = [['p', 'proteine'], ['c', 'carboidrati'], ['g', 'grassi'], ['fib', 'fibre']];
  function distanza(a, b) {
    let prima = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const ora = [i];
      for (let j = 1; j <= b.length; j++) ora[j] = Math.min(prima[j] + 1, ora[j - 1] + 1, prima[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prima = ora;
    }
    return prima[b.length];
  }
  function quasiCampo(t) {
    for (const w of t.split(/[^a-z]+/)) {
      if (w.length < 6) continue;
      for (const [campo, n] of NOMI) if (w[0] !== 's' && distanza(w, n) <= (n.length >= 8 ? 2 : 1)) return campo;
    }
    return null;
  }
  // «kca!», «kcai», «kca1»: sono kcal
  const kcalPulito = t => t.replace(/kc[a4][l1i!|)\]]/g, 'kcal');

  function leggiPosizioni(parole, pendenza) {
    const s = pendenza || 0;
    const etichette = [], valori = [];
    const re = new RegExp(PAROLE_CAMPO.filter(([c]) => c !== 'sotto').map(([c, r]) => '(?<' + c + '>' + r + ')').join('|'));
    for (const w of parole || []) {
      const t = piatto(w.t).replace(/(^|[^a-z])(?:ll|ii|il|li)\s?g(?![a-z])/g, '$111g').replace(/^o\s?g\b/, '0g').trim();
      const x = (w.x0 + w.x1) / 2, y = (w.y0 + w.y1) / 2 - s * x, h = w.y1 - w.y0;
      if (/^[<(]?\s*\d/.test(t)) { valori.push({ t, x0: w.x0, x, y, h }); continue; }
      const m = t.match(re), sotto = /di ?cui|of which|\bdont|satur|zuccher|sucres|sugar|polio|insatur|monoins/.test(t);
      const quasi = m || sotto ? null : quasiCampo(t);
      if (!m && !sotto && !quasi) continue;
      const campo = sotto ? 'sotto' : quasi || Object.keys(m.groups).find(k => m.groups[k] !== undefined);
      etichette.push({ campo, x0: w.x0, x, y, h });
      const resto = m && !sotto ? t.slice(m.index + m[0].length) : '';       // «Proteine 40 g» in un pezzo solo
      const nel = resto.match(/(?:^|[^\d])(\d{1,3}(?:[.,]\d{1,2})?)\s*g\b/);
      if (nel) valori.push({ t: nel[1] + 'g', x0: w.x1, x: w.x1, y, h, di: etichette[etichette.length - 1] });
    }
    const perCampo = {};
    for (const v of valori) {
      let meglio = v.di || null;
      if (!meglio) for (const e of etichette) {
        if (e.x0 >= v.x0) continue;
        const d = Math.abs(e.y - v.y);
        if (d < 1.1 * Math.max(e.h, v.h) && (!meglio || d < meglio.d)) meglio = { e, d };
      }
      if (!meglio) continue;
      const campo = (meglio.e || meglio).campo;
      (perCampo[campo] = perCampo[campo] || []).push(v);
    }
    const ris = { p: null, c: null, g: null, fib: null, sale: null, colonne: {}, k: [] };
    for (const campo of ['p', 'c', 'g', 'fib', 'sale']) {
      const nn = [];
      for (const v of (perCampo[campo] || []).sort((a, b) => a.x0 - b.x0)) {
        const m = v.t.match(/^[(]?\s*(<\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\s*(.*)$/);
        if (!m || /^(%|mg|mcg|µg|kj|kcal|ml|x)/.test(m[3])) continue;
        let n = val(m[2]);
        if (n === 100 && /^(g|ml)?$/.test(m[3].trim())) continue;
        if (!m[3] && n > 100 && /9$/.test(m[2])) n = val(m[2].slice(0, -1));
        if (n <= 100) nn.push(m[1] ? n / 2 : n);
      }
      if (nn.length) { ris[campo] = nn[0]; ris.colonne[campo] = nn; }
    }
    // le calorie: tutti i «kcal», prima quelli più a sinistra
    for (const w of (parole || []).slice().sort((a, b) => a.x0 - b.x0)) {
      const t = kcalPulito(piatto(w.t));
      for (const m of t.matchAll(/(\d{1,4}(?:[.,]\d)?)\s*kcal/g)) ris.k.push(val(m[1]));
      for (const m of t.matchAll(/(\d{2,4})\s*(?:kj)?\s*\/\s*(\d{1,4})/g)) if (Math.abs(+m[1] / +m[2] - 4.184) < 0.15) ris.k.push(+m[2]);
      if (/^kcal$/.test(t.trim())) {      // «383» e «kcal» in due pezzi
        const v = valori.filter(v => v.x0 < w.x0 && Math.abs(v.y - ((w.y0 + w.y1) / 2 - s * (w.x0 + w.x1) / 2)) < v.h * 0.7).sort((a, b) => b.x0 - a.x0)[0];
        const m = v && v.t.match(/(\d{1,3}(?:[.,]\d)?)\s*$/);
        if (m) ris.k.push(val(m[1]));
      }
    }
    ris.k = ris.k.filter(v => v !== 2000 && v !== 8400);
    return ris;
  }

  // Il risultato finale dalle parole del lettore nuovo. Tre modi di leggere le stesse parole (per posizione, per riga,
  // e il vecchio interprete): vince la combinazione in cui le calorie tornano coi macro; se non torna, va in giallo.
  // Se i conti non tornano, si prova a «ruotare» un po' le righe (barattoli e confezioni in prospettiva: le etichette a
  // sinistra stanno più in alto dei loro numeri), e si tiene la pendenza con cui tornano.
  function leggiChiara(parole) {
    const testo = kcalPulito(righeDaParole(parole).join('\n'));
    const r = leggiPulito(testo), b = leggiTabella([{ testo, parole: [] }]);
    let meglio = null;
    for (const s of [0, -0.025, 0.025, -0.05, 0.05, -0.075, 0.075, -0.1, 0.1]) {
      const x = componi(leggiPosizioni(parole, s), r, b);
      x.voto = (x.torna ? 0 : x.tornano ? 1 : 10) + (4 - x.trovati) * 5 + x.incerti.length + Math.abs(s) * 10;
      if (!meglio || x.voto < meglio.voto) meglio = x;
      if (meglio.torna) break;
    }
    meglio.testo = testo;
    // molte tabelle non hanno la riga della fibra: se la parola non c'è in tutto il testo e il resto della tabella è stato
    // letto, la fibra «non c'è» e non è un campo da controllare (conta 0)
    meglio.fibraAssente = false;
    if (meglio.fib === null && meglio.tornano && !/fibr|fibe|ballast|fiber/.test(piatto(testo))) {
      meglio.fibraAssente = true;
      meglio.incerti = meglio.incerti.filter(x => x !== 'fib');
    }
    // «1,5 L ℮», «310 g e»: il peso della confezione scritto da solo, in un pezzo suo
    if (!meglio.netto) for (const w of parole) {
      const m = piatto(w.t).replace(/\s+/g, '').match(/^(\d{1,4}(?:[.,]\d{1,2})?)(kg|g|ml|cl|l)[e℮]$/) || piatto(w.t).match(/(?:^|\s)(\d[.,]\d{1,2}) ?(l)(?=$|\s|[e℮])/);      // «1,5 L» da solo
      if (m) { const n = val(m[1]) * (m[2] === 'kg' || m[2] === 'l' ? 1000 : m[2] === 'cl' ? 10 : 1); if (n >= 10 && n <= 10000) { meglio.netto = n; break; } }
    }
    return meglio;
  }

  function componi(a, r, b) {
    const scelte = (x, vecchio) => {
      const out = [];
      const metti = (v, costo, da) => { if (v !== null && v !== undefined && !out.some(o => o.v === v)) out.push({ v, costo, da }); };
      metti(a[x], 0, 'posizione'); metti(r[x], 2, 'riga'); metti(vecchio, 7, 'vecchio');
      return out.length ? out : [null];
    };
    const ks = a.k.concat(r.k !== null ? [r.k] : []).filter(v => v > 0 && v <= 900);
    if (!ks.length && b.k !== null && !b.ricavati.includes('k')) ks.push(b.k);
    const tol = k => Math.max(8, 0.08 * k);
    let meglio = null;
    for (const p of scelte('p', b.ricavati.includes('p') ? null : b.p)) for (const c of scelte('c', b.ricavati.includes('c') ? null : b.c))
      for (const g of scelte('g', b.ricavati.includes('g') ? null : b.g)) for (const f of scelte('fib', b.incerti.includes('fib') ? null : b.fib)) {
        const pieni = p && c && g;
        const macro = pieni ? 4 * p.v + 4 * c.v + 9 * g.v + 2 * (f ? f.v : 0) : null;
        let k = ks.length ? Math.round(ks[0]) : null, errore = 0;
        if (pieni && ks.length) {
          let min = Infinity;
          ks.forEach((v, n) => {
            let R = v - macro;
            if (!f && R > 0) R = Math.max(0, R - 16);      // la fibra che non si vede
            const e = Math.max(0, Math.abs(R) - tol(v)) + Math.abs(v - macro) * 0.1 + n;
            if (e < min) { min = e; k = Math.round(v); errore = e; }
          });
        }
        const somma = (p ? p.v : 0) + (c ? c.v : 0) + (g ? g.v : 0) + (f ? f.v : 0);
        const costo = errore + [p, c, g, f].reduce((s, o) => s + (o ? o.costo : 0), 0) + (somma > 103 ? 1000 : 0) + (f ? 0 : 1);
        if (!meglio || costo < meglio.costo) meglio = { costo, p, c, g, f, k };
      }
    const val1 = o => o ? o.v : null;
    const ris = { k: meglio.k, kj: b.kj, p: val1(meglio.p), c: val1(meglio.c), g: val1(meglio.g), fib: val1(meglio.f),
      sale: a.sale !== null ? a.sale : r.sale, porzione: b.porzione, netto: b.netto, nome: b.nome, incerti: [], ricavati: [] };
    if (ris.k === null && ris.p !== null && ris.c !== null && ris.g !== null) {
      ris.k = Math.round(4 * ris.p + 4 * ris.c + 9 * ris.g + 2 * (ris.fib || 0)); ris.ricavati.push('k');
    }
    // 22/12/2026, la bustina gialla storta (la riga dei carboidrati non si leggeva): se manca UN solo macro, le calorie lette e
    // confermate dai kJ (kJ ÷ 4,184) lo danno da sole: (kcal − 4·P − 4·C − 9·G) con le altre due. Si segna «ricavato» e in
    // giallo, ma gli altri tre numeri restano buoni.
    ris.calcolato = null;
    const mancanti = ['p', 'c', 'g'].filter(x => ris[x] === null);
    const kjDice = ris.k !== null && b.kj > 0 && Math.abs(b.kj / 4.184 - ris.k) <= Math.max(6, 0.03 * ris.k);
    if (mancanti.length === 1 && ris.k !== null && !ris.ricavati.includes('k') && kjDice) {
      const x = mancanti[0], peso = { p: 4, c: 4, g: 9 };
      const altri = ['p', 'c', 'g'].filter(y => y !== x).reduce((t, y) => t + peso[y] * ris[y], 0) + 2 * (ris.fib || 0);
      const v = Math.round((ris.k - altri) / peso[x] * 10) / 10;
      if (v >= 0 && v <= 100 && (ris.p || 0) + (ris.c || 0) + (ris.g || 0) + v <= 103) { ris[x] = v; ris.ricavati.push(x); ris.calcolato = x; }
    }
    ris.trovati = ['k', 'p', 'c', 'g'].filter(x => ris[x] !== null).length;
    let tornano = ris.trovati === 4 && (!ris.ricavati.length || (ris.ricavati.length === 1 && !!ris.calcolato)) && (ris.p + ris.c + ris.g + (ris.fib || 0)) <= 103;
    if (tornano) {
      let R = ris.k - (4 * ris.p + 4 * ris.c + 9 * ris.g + 2 * (ris.fib || 0));
      if (ris.fib === null && R > 0) R = Math.max(0, R - 16);
      tornano = Math.abs(R) <= tol(ris.k);
    }
    // conti quasi esatti e kcal = kJ ÷ 4,184: tre numeri che tornano così per caso sono rari, non serve il giallo
    const perfetto = tornano && !ris.ricavati.length && kjDice &&
      Math.abs(ris.k - (4 * ris.p + 4 * ris.c + 9 * ris.g + 2 * (ris.fib || 0))) <= Math.max(3, 0.012 * ris.k);
    for (const x of ['p', 'c', 'g']) {
      const o = meglio[x];
      let dubbio = !o || (o.da === 'vecchio' && !perfetto);
      // la colonna della porzione, se c'è, deve dire la stessa cosa
      const nn = a.colonne[x];
      let conferma = false;
      if (o && ris.porzione && ris.porzione !== 100 && nn && nn.length > 1 && o.v === nn[0]) {
        const atteso = o.v * ris.porzione / 100;
        conferma = Math.abs(nn[1] - atteso) <= Math.max(0.3, 0.1 * atteso);
        if (Math.abs(nn[1] - atteso) > Math.max(0.6, 0.15 * atteso)) dubbio = true;
      }
      // i due modi di leggere dicono cose diverse: lo guarda lui, a meno che la porzione lo confermi
      if (o && !conferma && !perfetto && a[x] !== null && r[x] !== null && a[x] !== r[x] && Math.abs(a[x] - r[x]) * (x === 'g' ? 9 : 4) > 6) dubbio = true;
      if (dubbio) ris.incerti.push(x);
    }
    for (const x of ['k', 'p', 'c', 'g']) if ((ris[x] === null || !tornano) && !ris.incerti.includes(x)) ris.incerti.push(x);
    if (ris.fib === null) ris.incerti.push('fib');
    if (ris.calcolato && !ris.incerti.includes(ris.calcolato)) ris.incerti.push(ris.calcolato);
    // le calorie che fanno tornare i conti non sono quelle della prima colonna: forse si sono presi i numeri della
    // porzione o di un altro prodotto accanto, lo guarda lui
    if (tornano && ks.length && Math.abs(ris.k - ks[0]) > 0.1 * ks[0]) tornano = false;
    ris.tornano = tornano;
    ris.torna = tornano && ['k', 'p', 'c', 'g'].every(x => !ris.incerti.includes(x));
    return ris;
  }

  // le parole che dicono «qui c'è la tabella»
  // (non «carbonato» né «zucchero» degli ingredienti: tiravano il ritaglio fuori dalla tabella)
  const CHIAVE = /^(energ|nergia|valore|grass[ie]|[gcq]ras[sg]|ca[rt]b[o0]i|[gc]atb[o0]|b[o0]idr|protei|prot[eé]in|fibr[ea]|dichiaraz|ichiaraz|informaz|nutriz|utriz|kcal)/;
  function paroleChiave(parole) { return (parole || []).filter(w => CHIAVE.test(piatto(w.t).replace(/^[^a-z]+/, ''))); }

  // dove sta la tabella nella foto: le parole della prima lettura (con il riquadro) → il ritaglio da rileggere
  function riquadroTabella(parole, larg, alt) {
    const chiave = paroleChiave(parole);
    if (chiave.length < 2) return null;
    // la parola più in alto fra quelle che hanno altre parole chiave sotto, entro 14 righe
    chiave.sort((a, b) => a.y0 - b.y0);
    let best = null;
    for (const w of chiave) {
      const h = Math.max(8, w.y1 - w.y0);
      const vicine = chiave.filter(x => x.y0 >= w.y0 - h && x.y0 <= w.y0 + 14 * h * 1.5 && Math.abs(x.x0 - w.x0) < larg * 0.35);
      if (!best || vicine.length > best.vicine.length) best = { w, h, vicine };
    }
    const xs = best.vicine.map(x => x.x0), ys = best.vicine.map(x => x.y1);
    const hs = best.vicine.map(x => x.y1 - x.y0).sort((a, b) => a - b);
    const h = Math.max(8, hs[hs.length >> 1]);
    const x0 = Math.max(0, Math.min(...xs) - h * 3);
    // sopra la prima parola trovata ci può essere ancora la riga dell'energia o il titolo (11/12: la Vitalis partiva dai
    // grassi e perdeva le calorie): si sale di 6 righe
    const y0 = Math.max(0, Math.min(...best.vicine.map(x => x.y0)) - h * 6);
    // la tabella ha una decina di righe: anche se la prima lettura ne ha trovate solo le prime (05/12: si fermava ai
    // carboidrati, fuori proteine e sale) il ritaglio arriva almeno a 16 righe dalla prima parola
    // (11/12: 16 righe e 6 dopo l'ultima parola trovata; con 22 e 8 la bottiglia del tè si portava dietro tappo e loghi)
    const y1 = Math.min(alt, Math.max(Math.max(...ys) + h * 6, best.w.y0 + h * 16));
    // a destra: fino all'ultima colonna di numeri della tabella («25g», «591 kJ», «7,0»), non fino al bordo della foto
    // (11/12: i Baiocchi si portavano dietro icone e codice a barre, una lettura lenta e sporca)
    const xMaxChiave = Math.max(...best.vicine.map(x => x.x1));
    const numeri = (parole || []).filter(x => x.y0 >= y0 && x.y1 <= y1 && x.x0 > x0 && /\d/.test(x.t) && /\d\s*(g|kj|kcal)\b|\d[.,]\d|^(kj|kcal)$/i.test(piatto(x.t)));
    let x1 = larg;
    if (numeri.length >= 3) x1 = Math.min(larg, Math.max(xMaxChiave + h * 12, Math.max(...numeri.map(x => x.x1)) + h * 4));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // le righe della tabella da rileggere una per una (11/12/2026): dalle parole di tutte le letture dentro il ritaglio,
  // per ogni campo l'altezza mediana della sua parola; per l'energia due righe (kJ e kcal, la seconda dalla parola «kcal»
  // se c'è, se no subito sotto). Coordinate della foto.
  function righeTabella(parole, riq) {
    const dentro = (parole || []).filter(w => w && w.t && w.x0 >= riq.x - 2 && w.y0 >= riq.y - 2 && w.y1 <= riq.y + riq.h + 2 && w.x1 <= riq.x + riq.w + 2);
    const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
    const out = [];
    const prova = [['energia', p => RIGA_ENERGIA(p)], ...CAMPI.filter(([c]) => c !== 'sale').map(([c, f]) => [c, f])];
    for (const [campo, f] of prova) {
      const ws = dentro.filter(w => { const p = piatto(w.t).replace(/[^a-z]/g, ''); return p.length >= 4 && f(p); });
      if (!ws.length) continue;
      const y0 = med(ws.map(w => w.y0)), y1 = med(ws.map(w => w.y1)), x0 = med(ws.map(w => w.x0)), h = Math.max(6, y1 - y0);
      out.push({ campo, x0: Math.max(riq.x, x0 - h * 0.6), y0: y0 - h * 0.45, y1: y1 + h * 0.45, h });
      if (campo === 'energia') {
        const kc = dentro.filter(w => /kcal|kca1|keal/i.test(w.t) && w.y0 > y0 + h * 0.5 && w.y0 < y1 + h * 2.5);
        const ky0 = kc.length ? med(kc.map(w => w.y0)) : y1 + h * 0.15, ky1 = kc.length ? med(kc.map(w => w.y1)) : y1 + h * 1.15;
        out.push({ campo: 'kcal', x0: Math.max(riq.x, x0 - h * 0.6), y0: ky0 - h * 0.45, y1: ky1 + h * 0.45, h });
      }
    }
    return out;
  }

  const E = { leggiTabella, leggiChiara, leggiPulito, leggiPosizioni, righeTabella, controlla, riquadroTabella, paroleChiave, righeDaParole, letture, gettoni, pulisci, candidatiDi };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  radice.Etichetta = E;
})(typeof self !== 'undefined' ? self : this);
