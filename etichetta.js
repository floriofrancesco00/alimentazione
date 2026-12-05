/* Che Alimentazione Devastante — la tabella nutrizionale letta da una foto (05/12/2026).

   Sua richiesta: «se faccio una foto a un qualcosa, l'app capisce cosa può trovare e salva i dati di quello che ho
   mangiato»: il pacchetto di Baiocchi al pistacchio mangiato intero, con la tabella sul retro. Scelta sua: niente
   modello a pagamento, la lettura del testo sul telefono (Tesseract, in `etichetta/`).

   Qui c'è solo il testo → numeri, senza browser (si prova con Node: prova_etichetta.js). Il testo che esce da una
   foto di una confezione è sporco: la «g» diventa «9» («25g» → «259»), le virgole spariscono («7,0g» → «709»), le
   righe si perdono. Per questo ogni numero ha più letture possibili, e si sceglie quella che torna:
   - con la colonna della porzione (28 g: «25g | 7,0g» dice che 259 era 25 e 709 era 7,0);
   - con le calorie: 4 × proteine + 4 × carboidrati + 9 × grassi + 2 × fibra ≈ kcal (e kcal ≈ kJ ÷ 4,184).
   Quello che non si legge si ricava dalla porzione o dalle calorie, e si segna come da controllare: l'ultima parola
   è sempre sua, sui campi che può correggere. */
(function (radice) {
  'use strict';

  const piatto = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // un numero letto, con le sue letture possibili e quanto «costa» ognuna (0 = com'è scritto)
  function letture(tok) {
    const out = [];
    const metti = (v, costo) => { if (isFinite(v) && v >= 0 && !out.some(x => Math.abs(x.v - v) < 1e-9)) out.push({ v, costo }); };
    const s = tok.s.replace(/\s/g, '').replace(/[oO]/g, '0');
    const val = x => parseFloat(x.replace(',', '.'));
    const conSep = /[.,]/.test(s);
    metti(val(s), tok.u === 'g' || tok.u === '%' || tok.u === 'kcal' || tok.u === 'kj' ? 0 : 0.6);
    if (tok.u === 'kcal' || tok.u === 'kj' || tok.u === '%') return out;
    // la «g» letta come «9»: «259» → 25, «0,709» → 0,70
    if (!tok.u && /\d9$/.test(s)) {
      const t = s.slice(0, -1);
      metti(val(t), 0.3);
      // e la virgola persa: «709» → 7,0
      if (!/[.,]/.test(t) && t.length >= 2) metti(val(t.slice(0, -1) + '.' + t.slice(-1)), 0.8);
    }
    // la virgola persa: «90g» → 9,0; «46» → 4,6; «100» → 10,0 o 1,00
    if (!conSep && s.length >= 2 && s.length <= 4) for (let i = s.length - 1; i >= 1; i--) metti(val(s.slice(0, i) + '.' + s.slice(i)), (tok.u === 'g' ? 1.2 : 1) + 0.2 * (s.length - 1 - i));
    return out;
  }

  // i numeri di una riga, nell'ordine: «25g | 7,0g | 10%» → tre gettoni
  function gettoni(riga) {
    const out = [];
    const re = /(<\s*)?(\d+(?:\s?[.,]\s?\d+)?)\s*(kcal|kca1|keal|kcai|kcat|kal|kj|kl|g\b|gr\b|%)?/gi;
    let m;
    while ((m = re.exec(riga))) {
      let u = (m[3] || '').toLowerCase();
      if (/^k[a-z1]*l$|^kal$/.test(u)) u = 'kcal';
      else if (u === 'kl') u = 'kj';
      else if (u === 'gr') u = 'g';
      out.push({ s: m[2], u: u || null, meno: !!m[1], i: m.index });
    }
    return out;
  }

  const CAMPI = [
    ['g', r => /grass[il1i]|grasses|lipid|\bfat\b/.test(r) && !/satur|di cui|acidi|dont|of which/.test(r)],
    ['c', r => /ca[rt]b[o0][il1i]?d|glucid|carbohydr/.test(r) && !/zucch|sucres|sugar|di cui|dont/.test(r)],
    ['fib', r => /fibr/.test(r)],
    ['p', r => /prot[eé]|protei/.test(r)],
    ['sale', r => /\bsale\b|\bsel\b|\bsalt\b/.test(r)],
  ];

  function leggiTabella(testo) {
    const righe = String(testo || '').split(/\r?\n/).map(r => r.trim()).filter(Boolean);
    const tutto = piatto(righe.join('\n'));
    const ris = { k: null, kj: null, p: null, c: null, g: null, fib: null, sale: null, porzione: null, netto: null, nome: '', incerti: [], ricavati: [], trovati: 0 };

    // la porzione: «(6x28g)», «per porzione (28 g)», «100g | 28g»
    let porzioni = null;
    const mx = tutto.match(/(\d{1,2})\s*[x×]\s*(\d{1,3}(?:[.,]\d)?)\s*[g9]/);
    if (mx) { porzioni = +mx[1]; ris.porzione = parseFloat(mx[2].replace(',', '.')); }
    if (!ris.porzione) {
      const mp = tutto.match(/porzione[^0-9\n]{0,12}(\d{1,3}(?:[.,]\d)?)\s*(g|ml)/) || tutto.match(/\b100\s*[g9]\s*[|\]\[l(]?\s*(\d{1,3})\s*(g|9)\b/);
      if (mp) { let v = mp[1]; if (mp[2] === '9' && /\d9$/.test(v)) v = v.slice(0, -1); const n = parseFloat(v.replace(',', '.')); if (n > 0 && n <= 400 && n !== 100) ris.porzione = n; }
    }
    // il peso della confezione: «168 g ℮», «peso netto 168 g», o porzioni × porzione
    const mn = tutto.match(/(?:peso netto|contenuto netto|net wt|poids net|peso)\s*:?\s*(\d{2,4}(?:[.,]\d)?)\s*(g|kg|ml)/);
    if (mn) ris.netto = parseFloat(mn[1].replace(',', '.')) * (mn[2] === 'kg' ? 1000 : 1);
    if (!ris.netto) {
      const me = tutto.match(/\b(\d{2,4})\s*(g\s*)?[e€℮](?=\s|$|\))/m);
      // (non la data di scadenza: «10/07/2027 (P)» dava una confezione da 2027 g)
      if (me && !(/^(19|20)\d\d$/.test(me[1]) && !me[2])) { let v = me[1]; if (!me[2] && /\d9$/.test(v)) v = v.slice(0, -1); const n = +v; if (n >= 10 && n <= 5000) ris.netto = n; }
    }
    if (!ris.netto && porzioni && ris.porzione) ris.netto = Math.round(porzioni * ris.porzione * 10) / 10;
    // il nome: la denominazione prima di «Ingredienti» («Biscotti farciti con crema al pistacchio - Ingredienti: …»)
    const mnome = righe.join(' ').match(/([A-ZÀ-Úa-zà-ú][A-Za-zÀ-ú' ,]{6,70}?)\s*[-–—:]\s*Ingredient[ie]/);
    if (mnome) ris.nome = mnome[1].replace(/^[^A-ZÀ-Ú]*(?=[A-ZÀ-Ú])/, '').replace(/\s+/g, ' ').trim();

    // calorie e kJ: anche su due righe («Energia 2112 kJ 591 kJ» / «505 kcal 141 kcal»)
    const iEn = righe.findIndex(r => /energ|valore energetico/.test(piatto(r)));
    const zona = iEn >= 0 ? righe.slice(iEn, iEn + 3).join(' ') : righe.join(' ');
    const gEn = gettoni(zona);
    const kcalT = gEn.filter(t => t.u === 'kcal'), kjT = gEn.filter(t => t.u === 'kj');
    const candK = [];   // { v, costo }
    const P = ris.porzione;
    const daColonne = (lista, fattore) => {
      // il primo è per 100 g, il secondo per porzione
      if (lista[0]) for (const l of letture(lista[0])) candK.push({ v: l.v * fattore, costo: l.costo });
      if (lista[1] && P) for (const l of letture(lista[1])) candK.push({ v: l.v * fattore * 100 / P, costo: l.costo + 0.7 });
    };
    daColonne(kcalT, 1);
    daColonne(kjT, 1 / 4.184);
    if (kjT[0]) ris.kj = parseFloat(kjT[0].s.replace(',', '.'));

    // i grammi di ogni campo: prima colonna (100 g), seconda (porzione) per controllo
    const cand = {};
    for (const [campo, prova] of CAMPI) {
      const i = righe.findIndex(r => prova(piatto(r)));
      if (i < 0) continue;
      // i numeri dopo la parola; se la riga non ne ha, quelli della riga dopo (l'OCR a volte va a capo)
      const toks = gettoni(righe[i]).filter(t => t.u !== '%' && t.u !== 'kcal' && t.u !== 'kj');
      const lista = [];
      const a = toks[0], b = toks[1];
      if (a) {
        for (const la of letture(a)) {
          let costo = la.costo;
          if (b && P) {
            // la colonna della porzione conferma o smentisce
            const best = Math.min(...letture(b).map(lb => Math.abs(lb.v - la.v * P / 100) / Math.max(0.3, la.v * P / 100) + lb.costo * 0.3));
            costo += best < 0.12 ? -0.5 : 0.6;
          }
          if (la.v > 100) costo += 5;
          // quello che un'etichetta non dice quasi mai: più di 30 g di fibra, più di 10 g di sale, più di 50 di proteine
          if ((campo === 'fib' && la.v > 30) || (campo === 'sale' && la.v > 10) || (campo === 'p' && la.v > 50)) costo += 1.5;
          if (a.meno) la.v = la.v / 2;   // «<0,5 g»
          lista.push({ v: la.v, costo });
        }
        // la prima colonna letta male («20» per 25) ma la porzione buona («7,0g»): il valore dalla porzione
        if (b && P) for (const lb of letture(b)) { const v = lb.v * 100 / P; if (v <= 100 && !lista.some(x => Math.abs(x.v - v) < 0.6)) lista.push({ v, costo: lb.costo + 1.1 }); }
      } else if (b && P) {
        for (const lb of letture(b)) lista.push({ v: lb.v * 100 / P, costo: lb.costo + 0.8 });
      }
      // solo la colonna della porzione letta (la prima persa): «Carboidrati … 17g | 6%»
      if (a && !b && P && toks.length === 1) for (const lb of letture(a)) lista.push({ v: lb.v * 100 / P, costo: lb.costo + 1.5 });
      if (lista.length) cand[campo] = lista.sort((x, y) => x.costo - y.costo).slice(0, 4);
    }
    if (cand.sale && cand.sale[0].v <= 20) ris.sale = Math.round(cand.sale[0].v * 100) / 100;

    // la combinazione che torna con le calorie
    const campi = ['p', 'c', 'g', 'fib'];
    const opz = campi.map(c => cand[c] && cand[c].length ? cand[c] : [null]);
    const kOpz = candK.length ? candK.filter(x => x.v > 0 && x.v <= 900).sort((x, y) => x.costo - y.costo).slice(0, 6) : [];
    let migliore = null;
    const giro = (i, scelti) => {
      if (i < campi.length) { for (const o of opz[i]) giro(i + 1, scelti.concat([o])); return; }
      const [p, c, g, f] = scelti;
      const somma = scelti.reduce((s, x) => s + (x ? x.v : 0), 0);
      if (somma > 105) return;
      let costo = scelti.reduce((s, x) => s + (x ? x.costo : 0), 0);
      const pieni = p && c && g;
      const macro = pieni ? 4 * p.v + 4 * c.v + 9 * g.v + 2 * (f ? f.v : 0) : null;
      let k = null;
      if (kOpz.length) {
        let mk = null;
        for (const ko of kOpz) {
          const err = macro !== null ? Math.abs(ko.v - macro) / Math.max(40, ko.v) : 0;
          const ck = ko.costo + err * 12;
          if (!mk || ck < mk.ck) mk = { ck, v: ko.v };
        }
        costo += mk.ck; k = mk.v; scelti.kCosto = mk.ck;
      } else costo += 2;
      if (!migliore || costo < migliore.costo) migliore = { costo, p, c, g, f, k, macro, kCosto: scelti.kCosto };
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
    // da controllare: i campi letti con un'ipotesi, o i conti che non tornano
    for (const x of ['k', 'p', 'c', 'g', 'fib']) {
      if (ris[x] === null) ris.incerti.push(x);
      else if (migliore && x !== 'k' && migliore[x === 'fib' ? 'f' : x] && migliore[x === 'fib' ? 'f' : x].costo > 0.5) ris.incerti.push(x);
    }
    // i conti tornano davvero solo se le calorie sono lette (non ricavate) e nessun numero è un'ipotesi pesante: un
    // testo sporco può dare numeri sbagliati che tornano fra loro per caso
    const sicuri = migliore && !ris.ricavati.length && migliore.kCosto !== undefined && migliore.kCosto <= 0.9 &&
      ['p', 'c', 'g', 'f'].every(x => !migliore[x] || migliore[x].costo <= 0.6);
    ris.torna = controlla(ris) && !!sicuri;
    // calorie ricavate da numeri incerti: meglio il campo vuoto che un numero sbagliato che sembra letto
    if (!ris.torna && ris.ricavati.includes('k')) { ris.k = null; ris.ricavati = ris.ricavati.filter(x => x !== 'k'); }
    if (!ris.torna) for (const x of ['k', 'p', 'c', 'g']) if (!ris.incerti.includes(x)) ris.incerti.push(x);
    return ris;
  }

  // le calorie tornano coi macro? (entro il 12%, o 20 kcal per le cose leggere)
  function controlla(v) {
    if (![v.k, v.p, v.c, v.g].every(x => x !== null && x !== undefined && isFinite(x))) return false;
    const macro = 4 * v.p + 4 * v.c + 9 * v.g + 2 * (v.fib || 0);
    return Math.abs(macro - v.k) <= Math.max(20, 0.12 * v.k);
  }

  // dove sta la tabella nella foto: le parole della prima lettura (con il riquadro) → il ritaglio da rileggere
  function riquadroTabella(parole, larg, alt) {
    const chiave = parole.filter(w => /^(energ|valore|grass|ca[rt]bo|protei|prot[eé]|fibr|dichiaraz|informaz|nutriz)/.test(piatto(w.t)));
    if (chiave.length < 2) return null;
    // la parola più in alto fra quelle che hanno altre parole chiave sotto, entro 12 righe
    chiave.sort((a, b) => a.y0 - b.y0);
    let best = null;
    for (const w of chiave) {
      const h = Math.max(8, w.y1 - w.y0);
      const vicine = chiave.filter(x => x.y0 >= w.y0 - h && x.y0 <= w.y0 + 14 * h * 1.5 && Math.abs(x.x0 - w.x0) < larg * 0.35);
      if (!best || vicine.length > best.vicine.length) best = { w, h, vicine };
    }
    const xs = best.vicine.map(x => x.x0), ys = best.vicine.map(x => x.y1);
    const h = best.h;
    const x0 = Math.max(0, Math.min(...xs) - h * 2);
    const y0 = Math.max(0, best.w.y0 - h * 3);
    // la tabella ha una decina di righe: anche se la prima lettura ne ha trovate solo le prime (05/12: si fermava ai
    // carboidrati, fuori proteine e sale) il ritaglio arriva almeno a 22 righe dalla prima parola
    const y1 = Math.min(alt, Math.max(Math.max(...ys) + h * 8, best.w.y0 + h * 22));
    return { x: x0, y: y0, w: larg - x0, h: y1 - y0 };
  }

  const E = { leggiTabella, controlla, riquadroTabella, letture, gettoni };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  radice.Etichetta = E;
})(typeof self !== 'undefined' ? self : this);
