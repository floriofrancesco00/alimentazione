/* Che Alimentazione Devastante — l'interprete delle frasi: «a pranzo 120 g di riso, 200 di pollo e un cucchiaio d'olio»
   diventa una lista di alimenti con i grammi, le calorie e i macro. Funzioni pure: le usa la pagina (self.Analizza) e il
   banco di prova in Node (module.exports). Gira tutto sul telefono, senza rete e senza Claude.

   Come legge una frase:
   1. normalizza (minuscole, niente accenti, «200g» → «200 g», «1,5» resta un numero) e riconosce pasto e giorno
      («a colazione», «ieri sera»);
   2. incolla i nomi che contengono «e» o «con» («pasta e fagioli», «panino col crudo»), poi divide ai separatori
      (virgola, «e», «con», «più»…);
   3. in ogni pezzo cerca gli alimenti (il nome più lungo vince: «yogurt greco» batte «yogurt»), con plurali, accenti e
      una lettera sbagliata; poi quanto: numero, unità («fette», «cucchiaio», «etto»), misura («abbondante»);
   4. senza quantità usa la porzione di quell'alimento, o quella che gli è stata insegnata correggendo.
   Quello che non conosce lo restituisce come «sconosciuto»: la pagina chiede cos'è e lo impara. */
(function (radice) {
  'use strict';

  // ------------------------------------------------------------------ testo
  function norm(t) {
    return String(t || '').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[’'`´‘]/g, ' ')
      .replace(/(\d),(\d)/g, '$1.$2')          // «1,5» è un numero, non una virgola
      .replace(/(\d)\s*%/g, '$1 ')
      .replace(/(\d)([a-z])/g, '$1 $2')         // «200g» → «200 g»
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/[^a-z0-9.,;+\s]/g, ' ')
      .replace(/\.(?!\d)/g, ' . ')
      .replace(/([,;+])/g, ' $1 ')
      .replace(/\s+/g, ' ').trim();
  }
  // la radice di una parola: plurali e femminili insieme («banane» = «banana», «pesche» = «pesca»)
  // parole che con la regola generale si confonderebbero: «pesche» (frutta) e «pesce» darebbero tutte e due «pesc»
  const ECCEZIONI = { pesce: 'pesce_', pesci: 'pesce_' };
  function rad(p) {
    if (ECCEZIONI[p]) return ECCEZIONI[p];
    if (p.length < 4 || /^\d/.test(p)) return p;
    if (/(che|chi)$/.test(p)) return p.slice(0, -3) + 'c';
    if (/(ghe|ghi)$/.test(p)) return p.slice(0, -3) + 'g';
    return p.replace(/[aeio]$/, '');
  }

  // parole che non dicono niente sul cibo (ma «e» e «con» separano: vedi SEPARATORI)
  const VUOTE = new Set(('di del dello della dei degli delle d l il lo la i gli le al allo alla ai agli alle all a ' +
    'in nel nello nella nei negli nelle su sul sullo sulla sui sugli sulle per da dal dallo dalla dai dagli dalle ' +
    'ho hai ha abbiamo avete hanno mangiato mangiata mangiati mangiate mangio mangiare bevuto bevuta bevuti bevute bevo ' +
    'preso presa presi prese prendo fatto fatta fatti fatte poi anche circa tipo quasi ancora solo solamente ma mi me ' +
    'sono era erano stato stata ci ne c oggi un una uno qualcosa cosa roba po tra fra sopra dentro insieme ' +
    'mio mia miei mie suo sua tuo tua ed oppure o ovvero cioe pure tanto tanta tanti tante bel bella bello belle ' +
    'stamattina stamani stasera stanotte ieri altroieri avantieri sera mattina pomeriggio notte giorno verso ore alle ' +
    'pasto pasti spuntino spuntini colazione pranzo cena merenda snack dopocena brunch aperitivo ' +
    'mamma madre nonna nonno casa casalingo casalinga casereccio papa padre zia ' +
    // riempitivi della dettatura
    'allora dunque quindi praticamente cioe ecco niente comunque invece perche adesso ora appena anzi ok okay va bene ' +
    'si no credo forse magari sicuramente diciamo insomma beh boh vabbe ehm uhm eh mah totale ultimo ultima tutto tutta ' +
    'qui li la quello quella questi queste questo questa dei dell volta volte stato ancora gia sempre ' +
    // 01/12/2026, dalla sua prima giornata vera: «per primo mangio», «sto per mangiare», «diversa verdura tra cui»,
    // «che dovrebbero essere», marchi e gusti («Myprotein», «impact», «gusto tropical»)
    'primo prima secondo seconda mangio mangero mangeremo berro bevo beviamo sto stavo invece diversa diverso diverse ' +
    'diversi vari varie vario varia tra cui dovrebbe dovrebbero essere sara saranno quindi meta tardi durante dopo ' +
    'myprotein impact impasto tropical bovino bovina suino tipo circa almeno ogni inoltre infine dunque ci sono stamani ' +
    'avro avra andato andata andati mangiare bere fatto fare ne piu meno sera letto dormire uscito usciti ristorante bar ' +
    'pizzeria trattoria fuori'
  ).split(' '));
  // le parole che lui ha detto di ignorare sempre (stato.ignora), oltre a quelle vuote di partenza
  let IGNORA = new Set();
  const vuota = p => VUOTE.has(p) || IGNORA.has(p);
  const CASA = new Set(['mamma', 'madre', 'nonna', 'casa', 'casalingo', 'casalinga', 'papa', 'padre', 'zia']);

  // ------------------------------------------------------------------ numeri
  const UNITA_NUM = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8,
    nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17,
    diciotto: 18, diciannove: 19 };
  const DECINE = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };
  // «centoventi», «duecentocinquanta», «trentatré»: si legge a pezzi
  function numeroParola(p) {
    if (p in UNITA_NUM) return UNITA_NUM[p];
    let resto = p, tot = 0, trovato = false;
    const m = resto.match(/^(due|tre|quattro|cinque|sei|sette|otto|nove)?cento/);
    if (m) { tot += (m[1] ? UNITA_NUM[m[1]] : 1) * 100; resto = resto.slice(m[0].length); trovato = true; }
    if (resto.startsWith('mille')) { tot = (tot || 1) * 1000; resto = resto.slice(5); trovato = true; }
    for (const [d, v] of Object.entries(DECINE)) {
      const corta = d.slice(0, -1);   // «ventuno», «trentotto»: la vocale cade
      if (resto.startsWith(d)) { tot += v; resto = resto.slice(d.length); trovato = true; break; }
      if (resto.startsWith(corta) && /^(uno|otto)/.test(resto.slice(corta.length))) { tot += v; resto = resto.slice(corta.length); trovato = true; break; }
    }
    if (resto) {
      if (resto in UNITA_NUM && UNITA_NUM[resto] < 20) { tot += UNITA_NUM[resto]; trovato = true; resto = ''; }
      else return null;
    }
    return trovato ? tot : null;
  }
  function numero(p) {
    if (/^\d+(\.\d+)?$/.test(p)) return parseFloat(p);
    if (p === 'mezzo' || p === 'mezza') return 0.5;
    if (p === 'paio') return 2;
    const STIME = { decina: 10, dozzina: 12, quindicina: 15, ventina: 20, trentina: 30, quarantina: 40, cinquantina: 50, centinaio: 100 };
    if (p in STIME) return STIME[p];
    if (p === 'quarto') return 0.25;
    return numeroParola(p);
  }

  // ------------------------------------------------------------------ unità
  // peso: grammi per unità. Le unità «a porzione» valgono quello che dice l'alimento (u), se no questi grammi
  // (null = la porzione dell'alimento).
  const PESO = { g: 1, gr: 1, grammo: 1, grammi: 1, gramma: 1, grm: 1, kg: 1000, chilo: 1000, chili: 1000, kilo: 1000, kili: 1000,
    chilogrammo: 1000, chilogrammi: 1000, etto: 100, etti: 100, hg: 100, ml: 1, millilitri: 1, millilitro: 1, cl: 10,
    centilitri: 10, dl: 100, decilitro: 100, decilitri: 100, l: 1000, litro: 1000, litri: 1000, lt: 1000 };
  const PORZIONI = { cucchiaio: 15, cucchiaino: 5, cucchiaiata: 15, tazza: 200, tazzina: 40, bicchiere: 200, bicchierino: 40,
    fetta: 30, fettina: 80, pezzo: null, vasetto: 125, scatoletta: 80, scatola: 240, barattolo: 240, misurino: 25, scoop: 25,
    dose: null, manciata: 30, piatto: null, piattino: null, porzione: null, ciotola: null, scodella: null, panino: null,
    spicchio: 5, noce: 10, pizzico: 1, lattina: 330, bottiglia: 500, bottiglietta: 500, brick: 200, filo: 5, giro: 5, goccio: 10,
    mestolo: 80, confezione: null, pacchetto: null, busta: null, bustina: 5, sacchetto: null, cestino: 125, vaschetta: 125,
    quadratino: 5, quadretto: 5, riga: 20, tavoletta: 100, pallina: 60, gusto: 60, cono: null, coppetta: null, grappolo: 150,
    acino: 5, mazzo: 250, gambo: 40, filetto: null, trancio: null, braciola: null, panetto: null, nido: 25, calice: 150,
    pinta: 500, boccale: 500, shot: 40, cubetto: 10, scaglie: 10, spolverata: 5, contorno: null, monoporzione: 25,
    rosetta: 60, michetta: 60, ciabatta: 90, biscotto: null, caramella: 4, cioccolatino: 12, barretta: null, unita: null,
    capsula: 1, compressa: 1 };
  // plurali delle unità → singolare
  const UNITA_PLURALI = { cucchiai: 'cucchiaio', cucchiaini: 'cucchiaino', cucchiaiate: 'cucchiaiata', tazze: 'tazza',
    tazzine: 'tazzina', bicchieri: 'bicchiere', bicchierini: 'bicchierino', fette: 'fetta', fettine: 'fettina', pezzi: 'pezzo',
    vasetti: 'vasetto', scatolette: 'scatoletta', scatole: 'scatola', barattoli: 'barattolo', misurini: 'misurino',
    dosi: 'dose', manciate: 'manciata', piatti: 'piatto', piattini: 'piattino', porzioni: 'porzione', ciotole: 'ciotola',
    scodelle: 'scodella', panini: 'panino', spicchi: 'spicchio', noci: 'noce', pizzichi: 'pizzico', lattine: 'lattina',
    bottiglie: 'bottiglia', bottigliette: 'bottiglietta', mestoli: 'mestolo', confezioni: 'confezione', pacchetti: 'pacchetto',
    buste: 'busta', bustine: 'bustina', sacchetti: 'sacchetto', cestini: 'cestino', vaschette: 'vaschetta',
    quadratini: 'quadratino', quadretti: 'quadretto', righe: 'riga', tavolette: 'tavoletta', palline: 'pallina',
    gusti: 'gusto', coni: 'cono', coppette: 'coppetta', grappoli: 'grappolo', acini: 'acino', mazzi: 'mazzo', gambi: 'gambo',
    filetti: 'filetto', tranci: 'trancio', braciole: 'braciola', panetti: 'panetto', nidi: 'nido', calici: 'calice',
    pinte: 'pinta', boccali: 'boccale', cubetti: 'cubetto', rosette: 'rosetta', michette: 'michetta', ciabatte: 'ciabatta',
    biscotti: 'biscotto', caramelle: 'caramella', cioccolatini: 'cioccolatino', barrette: 'barretta', scoops: 'scoop',
    capsule: 'capsula', compresse: 'compressa', unita: 'unita', grappolini: 'grappolo', bicchierone: 'bicchiere' };
  const unitaDi = p => (p in PESO || p in PORZIONI) ? p : (UNITA_PLURALI[p] || null);
  // «l», «g», «ml»…: unità solo subito dopo un numero («l'olio» non è un litro d'olio)
  const SIGLE = new Set(['g', 'gr', 'grm', 'kg', 'hg', 'ml', 'cl', 'dl', 'l', 'lt']);

  // misure a parole: moltiplicano la porzione
  const MISURE = { piccolo: 0.7, piccola: 0.7, piccoli: 0.7, piccole: 0.7, piccolino: 0.6, piccolina: 0.6, medio: 1, media: 1,
    medi: 1, medie: 1, normale: 1, grande: 1.3, grandi: 1.3, abbondante: 1.3, abbondanti: 1.3, grosso: 1.3, grossa: 1.3,
    bello: 1.2, scarso: 0.8, scarsa: 0.8, scarsi: 0.8, scarse: 0.8, doppio: 2, doppia: 2, doppi: 2, doppie: 2, triplo: 3,
    tripla: 3, enorme: 1.6, enormi: 1.6, gigante: 1.6, mini: 0.5, assaggio: 0.3, abbondantissimo: 1.6, abbondantissima: 1.6 };

  // cotto e crudo, se l'alimento ha l'altra versione
  const COTTO = /^(cott[oaie]|less[oaie]|bollit[oaie]|grigliat[oaie]|griglia|ferri|piastra|arrost[oi]|forno|vapore|saltat[oaie]|padella|cucinat[oaie]|scottat[oaie]|stufat[oaie])$/;
  const CRUDO = /^(crud[oaie]|secc[oaie]|secchi|secche|pesat[oaie])$/;

  // separatori fra un alimento e l'altro
  const SEPARATORI = new Set([',', ';', '+', 'e', 'ed', 'con', 'col', 'coi', 'piu', 'poi', 'insieme', '.', 'accompagnato',
    'accompagnata', 'contorno']);
  const CON = new Set(['con', 'col', 'coi']);

  // ------------------------------------------------------------------ pasti e giorno
  const PASTI_FRASI = [
    [/\b(pre|prima del(l|la)?) ?(allenamento|workout|palestra|scherma|partita)\b/, 'spuntino'],
    [/\b(post|dopo (la |l |il )?)(allenamento|workout|palestra|scherma|partita)\b/, 'spuntino'],
    [/\bdopo ?cena\b/, 'spuntino'],
    [/\bdurante (la |l |il )?(allenamento|workout|palestra|scherma|partita)\b/, 'spuntino'],
    [/\b(meta pomeriggio|nel pomeriggio|di pomeriggio|pomeriggio)\b/, 'spuntino'],
    [/\bprima di (dormire|andare a letto|andare a dormire)\b/, 'spuntino'],
    [/\bcolazion[ei]\b/, 'colazione'], [/\bbrunch\b/, 'pranzo'], [/\bpranz[oi]\b/, 'pranzo'],
    [/\b(cen[ae]|cenato)\b/, 'cena'], [/\b(spuntin[oi]|merend[ae]|snack|aperitivo)\b/, 'spuntino']
  ];
  const PASTI = ['colazione', 'pranzo', 'spuntino', 'cena'];

  // ------------------------------------------------------------------ l'indice degli alimenti
  let CIBI = [], PER_ID = {}, INDICE = new Map(), SINGOLE = new Map(), FRASI_SEP = [], MAX_LUNG = 1;
  let PORZ_MIE = {};   // { 'pasta': 120, 'pasta|piatto': 120 }: le porzioni corrette a mano
  // la chiave di un nome: le radici delle parole che contano, in fila
  const chiave = t => norm(t).split(' ').filter(p => p && !vuota(p) && !SEPARATORI.has(p)).map(rad);

  function carica(cibi, extra) {
    extra = extra || {};
    CIBI = (cibi || []).concat(extra.cibiMiei || []);
    PER_ID = {};
    INDICE = new Map(); SINGOLE = new Map(); FRASI_SEP = []; MAX_LUNG = 1;
    PORZ_MIE = Object.assign({}, extra.porzioni || {});
    IGNORA = new Set((extra.ignora || []).map(w => norm(w)));
    const metti = (testo, c, debole, imparato) => {
      const k = chiave(testo);
      if (!k.length) return;
      const id = k.join(' ');
      // i nomi con dentro un separatore si incollano prima di dividere la frase («pasta e fagioli»)
      const tutte = norm(testo).split(' ').filter(p => p !== ',' && p !== ';');
      if (tutte.some(p => SEPARATORI.has(p)) && !FRASI_SEP.some(f => f.c === c && f.parole.join(' ') === tutte.map(rad).join(' ')))
        FRASI_SEP.push({ parole: tutte.map(rad), c });
      const prima = INDICE.get(id);
      // un nome imparato o un alimento suo vince su quello della base; fra due della base resta il primo
      if (prima && !imparato && !c.mio) return;
      INDICE.set(id, { c, debole: !!debole, n: k.length, imparato: !!imparato });
      MAX_LUNG = Math.max(MAX_LUNG, k.length);
      if (k.length === 1 && k[0].length >= 4) SINGOLE.set(k[0], c);
    };
    for (const c of CIBI) {
      PER_ID[c.id] = c;
      metti(c.n, c, false);
      for (const s of c.s || []) metti(s, c, false);
      for (const s of c.sd || []) metti(s, c, true);
    }
    for (const im of extra.imparati || []) {
      const c = PER_ID[im.cibo];
      if (c) metti(im.parole, c, false, true);
    }
    FRASI_SEP.sort((a, b) => b.parole.length - a.parole.length);
  }

  // distanza fra due parole, fino a 2 (oltre non serve)
  function distanza(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const r = []; for (let j = 0; j <= b.length; j++) r[j] = j;
    for (let i = 1; i <= a.length; i++) {
      let prec = r[0]; r[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const t = r[j];
        r[j] = Math.min(r[j] + 1, r[j - 1] + 1, prec + (a[i - 1] === b[j - 1] ? 0 : 1));
        prec = t;
      }
    }
    return r[b.length];
  }
  function quasiUguale(p) {
    if (p.length < 4) return null;
    let migliore = null, d0 = p.length >= 7 ? 2 : 1;
    for (const [k, c] of SINGOLE) {
      const d = distanza(p, k);
      if (d <= d0 && (!migliore || d < migliore.d)) migliore = { c, d, k };
    }
    return migliore;
  }

  // ------------------------------------------------------------------ una frase
  function analizza(frase, opz) {
    opz = opz || {};
    const testo = String(frase || '').trim();
    let t = ' ' + norm(testo) + ' ';
    const avvisi = [];
    // «un etto e mezzo», «due e mezzo»: il mezzo si unisce al numero prima di dividere
    t = t.replace(/ (un|uno|una|\d+(?:\.\d+)?|due|tre|quattro|cinque) (etti|etto|chili|chilo|kg|litri|litro|l|fette|fetta|bicchieri|bicchiere|cucchiai|cucchiaio|piatti|piatto|pezzi|pezzo|panini|panino|uova|uovo)? ?e mezz[oa] /g,
      (m, n, u) => ' ' + ((numero(n) || 1) + 0.5) + ' ' + (u || '') + ' ');

    // giorno
    let giorno = 0;
    if (/ (l )?altro ?ieri | avantieri /.test(t)) giorno = -2;
    else if (/ ieri /.test(t)) giorno = -1;
    // il giorno detto: «questa mattina», «stamani», «adesso», «oggi» vogliono dire oggi anche se sta guardando un altro
    // giorno (01/12/2026: la sua frase «Questa mattina ho mangiato…» era finita in ieri)
    const giornoDetto = giorno !== 0 || / (oggi|stamattina|stamani|stamane|stasera|stanotte|questa mattina|questa sera|adesso|in questo momento) /.test(t);

    // pasti: dove sono nella frase
    const segni = [];
    for (const [re, pasto] of PASTI_FRASI) {
      const g = new RegExp(re.source, 'g');
      let m;
      while ((m = g.exec(t))) { segni.push({ pos: m.index, fine: m.index + m[0].length, pasto }); }
    }
    segni.sort((a, b) => a.pos - b.pos);
    // «prima della palestra» contiene «palestra»: si tiene il segno che comincia prima, senza sovrapposti
    const pastiTrovati = [];
    for (const s of segni) if (!pastiTrovati.some(q => s.pos < q.fine && s.fine > q.pos)) pastiTrovati.push(s);
    let pastoUnico = null;
    if (!pastiTrovati.length) {
      if (/ (stamattina|stamani) /.test(t)) pastoUnico = 'colazione';
      else if (/ (stasera|ieri sera|stanotte) /.test(t)) pastoUnico = 'cena';
    } else if (new Set(pastiTrovati.map(s => s.pasto)).size === 1) pastoUnico = pastiTrovati[0].pasto;
    // le parole dei pasti escono dalla frase (restano i segni per sapere a chi tocca cosa)
    let pulito = t;
    for (const s of pastiTrovati.slice().reverse()) pulito = pulito.slice(0, s.pos) + ' §' + PASTI.indexOf(s.pasto) + ' ' + pulito.slice(s.fine);

    // parole, con i nomi che contengono separatori già incollati
    let parole = pulito.split(' ').filter(Boolean);
    const radici = parole.map(rad);
    const incollate = [];   // per ogni parola: null, o { c, fine } se da lì parte un nome incollato
    for (let i = 0; i < parole.length; i++) {
      for (const f of FRASI_SEP) {
        const n = f.parole.length;
        if (i + n > parole.length) continue;
        let ok = true;
        for (let j = 0; j < n; j++) if (radici[i + j] !== f.parole[j]) { ok = false; break; }
        if (ok) { incollate[i] = { c: f.c, fine: i + n }; break; }
      }
    }

    // pezzi fra un separatore e l'altro
    const pezzi = [];
    let corrente = { parole: [], pasto: null, dopoCon: false };
    let pastoOra = null;
    const chiudi = (sep) => {
      if (corrente.parole.length) pezzi.push(corrente);
      corrente = { parole: [], pasto: pastoOra, dopoCon: CON.has(sep) };
    };
    for (let i = 0; i < parole.length; i++) {
      const p = parole[i];
      if (incollate[i]) {
        corrente.parole.push({ p: parole.slice(i, incollate[i].fine).join(' '), r: '#' + incollate[i].c.id, incollata: incollate[i].c });
        i = incollate[i].fine - 1;
        continue;
      }
      if (/^§\d$/.test(p)) { pastoOra = PASTI[+p[1]]; chiudi(','); corrente.pasto = pastoOra; continue; }
      if (SEPARATORI.has(p)) {
        // «e» dentro un numero o fra due misure («un etto e mezzo» è già fatto): qui separa sempre
        chiudi(p);
        continue;
      }
      if (!corrente.parole.length && corrente.pasto === null) corrente.pasto = pastoOra;
      corrente.parole.push({ p, r: rad(p) });
    }
    chiudi(',');

    // ogni pezzo → alimenti con quantità
    const voci = [];
    for (let k = 0; k < pezzi.length; k++) {
      const pz = pezzi[k];
      const trovate = leggiPezzo(pz.parole, avvisi);
      if (!trovate.length) {
        const ultima = voci[voci.length - 1];
        const q = soloQuantita(pz.parole);
        if (q && ultima && !ultima.sconosciuto && ['porzione', 'pezzi'].includes(ultima.come) && PER_ID[ultima.cibo]) {
          const pasto = ultima.pasto;
          Object.assign(ultima, misura(PER_ID[ultima.cibo], q.num, q.unita, q.misura, ultima.testo), { pasto });
        }
        continue;
      }
      for (const v of trovate) v.pasto = pz.pasto || pastoUnico || (pastiTrovati.length ? pastiTrovati[0].pasto : null);
      // «pizza con la bufala», «panino con la bresaola»: dopo «con» il primo alimento decide
      const prima = voci[voci.length - 1];
      if (pz.dopoCon && prima && !prima.sconosciuto) {
        const cp = PER_ID[prima.cibo];
        if (prima.paroleNome === 'panino' && prima.cibo === 'panino_crudo' && !trovate[0].sconosciuto) {
          // «un panino con la bresaola»: il panino è il pane, la bresaola a parte
          const pasto = prima.pasto;
          Object.assign(prima, misura(PER_ID.pane, prima.n || 1, 'panino', 1, prima.testo), { pasto, paroleNome: 'panino' });
        } else if (cp && (cp.id === 'pizza' || cp.id === 'focaccia' || cp.cat === 'piatti')) {
          const ingredienti = new Set((cp.ric || []).map(([id]) => id));
          const insalata = /^insalata/.test(cp.id);
          const dentro = v => !v.sconosciuto && (ingredienti.has(v.cibo) || (!insalata && ['condimenti', 'latticini', 'salumi'].includes((PER_ID[v.cibo] || {}).cat)) ||
            ((cp.id === 'pizza' || cp.id === 'focaccia') && (PER_ID[v.cibo] || {}).cat === 'verdura'));
          if (trovate.every(dentro)) {
            scalaPiatti([prima].concat(trovate));   // «… con 120 g di pasta» misura il piatto
            continue;   // condimenti della pizza o del piatto: già dentro
          }
        }
      }
      voci.push(...trovate);
    }
    // «hamburger con patatine», «kebab e patatine»: lì le patatine sono quelle fritte, non quelle del sacchetto
    if (voci.some(v => /^(hamburger|hamburger_panino|kebab|cotoletta|bastoncini|pizza)$/.test(v.cibo))) {
      for (const v of voci) {
        if (v.cibo === 'patatine_sacchetto' && v.come === 'porzione') {
          const pasto = v.pasto;
          Object.assign(v, misura(PER_ID.patatine_fritte, null, null, v.misura, v.testo), { pasto });
        }
      }
    }
    const vaga = v => v.come === 'porzione' || ((v.n === null || v.n === undefined || v.n === 1) && (v.misura || 1) === 1 && v.come !== 'peso' && v.come !== 'grammi');
    const precisa = v => v.come === 'peso' || v.come === 'grammi' || (v.n !== null && v.n !== undefined && v.n !== 1);
    for (let i = 0; i < voci.length; i++) {
      const v = voci[i];
      if (v.sconosciuto || !vaga(v)) continue;
      if (voci.some((w, j) => j !== i && !w.via && w.cibo === v.cibo && w.pasto === v.pasto && precisa(w))) v.via = true;
    }
    for (let i = voci.length - 1; i >= 0; i--) if (voci[i].via) voci.splice(i, 1);
    const conCalorie = voci.filter(v => v.sconosciuto || v.cibo !== 'senza_calorie');
    return { voci: conCalorie.length ? conCalorie : voci, pasto: pastoUnico, giorno, giornoDetto, avvisi, testo };
  }

  // «una frittata di 3 uova», «pasta al ragù con 120 g di pasta»: un ingrediente del piatto detto con la sua quantità
  // non si somma al piatto, lo misura. Il piatto si scala sulla ricetta, l'ingrediente sparisce.
  function scalaPiatti(voci) {
    for (const d of voci) {
      const cd = PER_ID[d.cibo];
      if (!cd || !cd.ric || d.scalato) continue;
      for (const v of voci) {
        if (v === d || v.sconosciuto || v.via) continue;
        const ing = cd.ric.find(([id]) => id === v.cibo || (PER_ID[v.cibo] && (PER_ID[v.cibo].crudo === id)));
        if (!ing) continue;
        // «spaghetti aglio e olio»: gli spaghetti senza quantità sono già nel piatto
        if (v.come === 'porzione') { v.via = true; continue; }
        // grammi crudi dell'ingrediente detto (se l'ha detto cotto si torna al crudo con le calorie)
        const crudo = PER_ID[ing[0]];
        const gCrudi = v.cibo === ing[0] ? v.g : v.k / Math.max(1, crudo.k) * 100;
        const fattore = gCrudi / ing[1];
        if (!(fattore > 0)) continue;
        const nuovo = misura(cd, cd.d * fattore, 'g', 1, d.testo);
        const pasto = d.pasto;
        Object.assign(d, nuovo, { pasto, scalato: true, come: 'ricetta' });
        v.via = true;
        break;
      }
    }
    return voci.filter(v => !v.via);
  }

  // Un pezzo senza alimenti: c'è almeno una quantità? (numero, unità o misura)
  function soloQuantita(parole) {
    let num = null, unita = null, mis = 1, trovato = false;
    for (let i = 0; i < parole.length; i++) {
      const p = parole[i].p;
      if (['un', 'una', 'uno'].includes(p) && parole[i + 1] && numero(parole[i + 1].p) !== null && !['un', 'una', 'uno'].includes(parole[i + 1].p)) continue;
      const n = numero(p);
      if (n !== null && num === null) { num = n; trovato = true; continue; }
      const u = unitaDi(p);
      if (u && !unita && !SIGLE.has(p)) { unita = u; trovato = true; continue; }
      if (p in MISURE) { mis *= MISURE[p]; trovato = true; }
    }
    if (!trovato || (num === null && !unita && mis === 1)) return null;
    if (num === 1 && !unita && mis === 1) return null;   // «una» da sola non dice niente
    return { num, unita, misura: mis };
  }

  // Un pezzo di frase: trova gli alimenti (i nomi più lunghi prima) e dà a ciascuno la sua quantità.
  function leggiPezzo(parole, avvisi) {
    const n = parole.length;
    const usate = new Array(n).fill(false);
    const cibiTrovati = [];   // { c, da, a, debole, incerto }
    // 1. nomi incollati
    parole.forEach((w, i) => { if (w.incollata) { cibiTrovati.push({ c: w.incollata, da: i, a: i + 1, nomeParole: w.p }); usate[i] = true; } });
    // 2. nomi esatti, dal più lungo: si confrontano solo le parole che contano, saltando quelle vuote
    const utili = [];   // indici delle parole che contano
    parole.forEach((w, i) => { if (!w.incollata && !vuota(w.p) && !(w.p in MISURE && !SINGOLE.has(w.r))) utili.push(i); });
    for (let lung = Math.min(MAX_LUNG, utili.length); lung >= 1; lung--) {
      for (let s = 0; s + lung <= utili.length; s++) {
        const idx = utili.slice(s, s + lung);
        if (idx.some(i => usate[i])) continue;
        // le parole di un nome devono stare vicine (al massimo due parole vuote in mezzo: «petto di pollo»)
        if (idx[idx.length - 1] - idx[0] > lung - 1 + 2 * (lung - 1)) continue;
        const k = idx.map(i => parole[i].r).join(' ');
        const hit = INDICE.get(k);
        if (!hit) continue;
        cibiTrovati.push({ c: hit.c, da: idx[0], a: idx[idx.length - 1] + 1, debole: hit.debole, lung, nomeParole: idx.map(i => parole[i].p).join(' ') });
        idx.forEach(i => { usate[i] = true; });
      }
    }
    // 3. i deboli valgono solo da soli
    const forti = cibiTrovati.filter(x => !x.debole);
    let scelti = forti.length ? forti : cibiTrovati;
    if (forti.length) cibiTrovati.filter(x => x.debole).forEach(x => { for (let i = x.da; i < x.a; i++) usate[i] = false; });
    // 4. parole rimaste: unità, numeri, misure, cotto/crudo; le altre si provano con una lettera sbagliata
    const restanti = [];
    for (let i = 0; i < n; i++) if (!usate[i] && !parole[i].incollata) restanti.push(i);
    const ignote = [];
    for (const i of restanti) {
      const w = parole[i];
      if (vuota(w.p) || numero(w.p) !== null || unitaDi(w.p) || w.p in MISURE || COTTO.test(w.p) || CRUDO.test(w.p)) continue;
      if (/^\d/.test(w.p)) continue;
      ignote.push(i);
    }
    if (!scelti.length) {
      for (const i of ignote) {
        const q = quasiUguale(parole[i].r);
        if (q) { scelti.push({ c: q.c, da: i, a: i + 1, incerto: true, nomeParole: parole[i].p }); usate[i] = true; break; }
      }
    }
    // 5. un'unità che è anche un alimento («noce di burro», «barretta di cioccolato», «cono di gelato»): se il nome
    //    dopo la conosce come unità, è un'unità
    scelti.sort((a, b) => a.da - b.da);
    for (let j = 0; j + 1 < scelti.length; j++) {
      const a = scelti[j], b = scelti[j + 1];
      const parolaA = (a.nomeParole || '').split(' ');
      if (parolaA.length !== 1) continue;
      const u = UNITA_PLURALI[parolaA[0]] || parolaA[0];
      if (b.c.u && u in b.c.u && a.c.id !== b.c.id) {
        a.diventaUnita = u;
      }
    }
    const veri = scelti.filter(x => !x.diventaUnita);
    if (veri.length) {
      const nonCapite = ignote.filter(i => !usate[i] && parole[i].p.length >= 3).map(i => parole[i].p);
      if (nonCapite.length) avvisi.push({ ignote: nonCapite });
    }
    if (!veri.length) {
      const parlate = parole.filter(w => !vuota(w.p) && numero(w.p) === null && !unitaDi(w.p) && !(w.p in MISURE)).map(w => w.p);
      if (!parlate.length) return [];
      return [{ sconosciuto: true, testo: parole.map(w => w.p).join(' '), parole: parlate.join(' '), g: 0, k: 0, p: 0, c: 0, gr: 0, fib: 0 }];
    }
    // 6. le quantità: gruppi «numero [unità]» o «unità» da sola; ognuno va all'alimento dopo, se no a quello prima
    const gruppi = [];
    for (let i = 0; i < n; i++) {
      if (usate[i] && !scelti.some(x => x.diventaUnita && x.da === i)) continue;
      const w = parole[i];
      const unitaCibo = scelti.find(x => x.diventaUnita && x.da === i);
      const num = numero(w.p);
      if (['un', 'una', 'uno'].includes(w.p) && parole[i + 1] && (/^mezz[oa]$/.test(parole[i + 1].p) || (numero(parole[i + 1].p) !== null && !['un', 'una', 'uno'].includes(parole[i + 1].p)))) continue;
      // «qualche patatina», «qualche mandorla»: poco, metà della porzione
      if (w.p === 'qualche') { gruppi.push({ da: i, a: i + 1, num: null, unita: null, misura: 0.5 }); continue; }
      if (num !== null && !(w.p === 'un' || w.p === 'una' || w.p === 'uno') || ['un', 'una', 'uno'].includes(w.p)) {
        const g = { da: i, num: num, unita: null, misura: 1 };
        // «un po' di»
        if (['un', 'una', 'uno'].includes(w.p) && parole[i + 1] && parole[i + 1].p === 'po') { g.num = null; g.misura = 0.5; g.unPo = true; i++; }
        let j = i + 1;
        while (j < n && (vuota(parole[j].p) && !['un', 'una', 'uno'].includes(parole[j].p))) j++;
        const unitaAlimento = j < n ? (scelti.find(x => x.diventaUnita && x.da === j) || {}).diventaUnita : null;
        if (j < n && (!usate[j] || unitaAlimento)) {
          const u = unitaAlimento || unitaDi(parole[j].p);
          if (u) { g.unita = u; i = j; }
          else if (parole[j].p in MISURE && !SINGOLE.has(parole[j].r)) { g.misuraParola = parole[j].p; }
        }
        g.a = i + 1;
        gruppi.push(g);
      } else if (unitaCibo || (unitaDi(w.p) && !SIGLE.has(w.p) && parole[i + 1] && /^(di|d|del|della|dello|dei|degli|delle|dell)$/.test(parole[i + 1].p))) {
        gruppi.push({ da: i, a: i + 1, num: null, unita: unitaCibo ? unitaCibo.diventaUnita : unitaDi(w.p), misura: 1 });
      }
    }
    // misure e cotto/crudo: valgono per l'alimento più vicino
    const misure = [], stati = [];
    for (let i = 0; i < n; i++) {
      if (usate[i]) continue;
      const p = parole[i].p;
      if (p in MISURE) misure.push({ i, p });
      if (COTTO.test(p)) stati.push({ i, cotto: true });
      if (CRUDO.test(p)) stati.push({ i, cotto: false });
    }
    const vicino = (i) => {
      let best = null, bd = 1e9;
      for (const x of veri) {
        const d = i < x.da ? x.da - i : (i >= x.a ? i - x.a + 1 : 0);
        if (d < bd) { bd = d; best = x; }
      }
      return best;
    };
    // «120 g di riso» → quello dopo; «riso 120 g» → quello prima. Decide il «di»: se fra la quantità e l'alimento
    // dopo c'è un «di» (o non c'è niente prima), è suo; se no è di quello prima.
    const DI = new Set(['di', 'd', 'del', 'dello', 'della', 'dei', 'degli', 'delle', 'dell']);
    for (const g of gruppi) {
      const dopo = veri.find(x => x.da >= g.a && !x.gruppo);
      let primaDi = null;
      for (const x of veri) if (x.a <= g.da && !x.gruppo) primaDi = x;
      let x = null;
      const conDi = dopo && parole.slice(g.a, dopo.da).some(w => DI.has(w.p));
      if (dopo && (conDi || !primaDi)) x = dopo;
      else if (primaDi) x = primaDi;
      else x = dopo;
      if (x) x.gruppo = g;
      else if (g.unita && g.unita in PESO) {
        const y = veri.find(z => z.da >= g.a) || primaDi || veri[veri.length - 1];
        if (y && !(y.gruppo && y.gruppo.unita in PESO)) y.gruppo = g;
      }
    }
    for (const m of misure) { const x = vicino(m.i); if (x) x.misura = (x.misura || 1) * 1, x.misuraParola = m.p; }
    for (const s of stati) { const x = vicino(s.i); if (x) x.stato = s.cotto; }

    const fuori = [];
    for (const x of veri) {
      let c = x.c;
      if (x.stato === true && c.cotto && !COTTO.test((x.nomeParole || '').split(' ').pop())) c = PER_ID[c.cotto] || c;
      if (x.stato === false && c.crudo) c = PER_ID[c.crudo] || c;
      const g = x.gruppo || { num: null, unita: null, misura: 1 };
      let mis = g.misura || 1, unita = g.unita;
      const num0 = g.num === 0 ? null : g.num;
      // «un'ombra», «un cono», «un calice»: il nome stesso è un'unità di quell'alimento
      const nomeUnico = (x.nomeParole || '').split(' ');
      if (!unita && num0 !== null && nomeUnico.length === 1 && c.u) {
        // anche al plurale: «10 pomodorini» sono dieci pomodorini, non dieci pomodori
        const w0 = nomeUnico[0];
        const u1 = [UNITA_PLURALI[w0], w0, w0.replace(/i$/, 'o'), w0.replace(/e$/, 'a')].find(u => u && u in c.u);
        if (u1) unita = u1;
      }
      const parolaMisura = g.misuraParola || x.misuraParola;
      if (parolaMisura) {
        // «birra media», «patatine grandi»: se l'alimento ha quella misura come unità, è un'unità
        const sing = UNITA_PLURALI[parolaMisura] || parolaMisura.replace(/i$/, 'e');
        if (c.u && (parolaMisura in c.u || sing in c.u) && !unita) unita = parolaMisura in c.u ? parolaMisura : sing;
        else mis *= MISURE[parolaMisura];
      }
      const voce = misura(c, num0, unita, mis, parole.map(w => w.p).join(' '), x.nomeParole);
      voce.incerto = !!x.incerto;
      voce.paroleNome = x.nomeParole || '';
      if (x.incerto) voce.sentito = x.nomeParole;
      fuori.push(voce);
    }
    // lo stesso alimento più volte nello stesso pezzo («proteine in polvere impact whey protein», «aminoacidi eaa»): una
    // voce sola, quella con la quantità a peso, se no quella con una quantità, se no la prima
    const peso = v => (v.come === 'peso' ? 2 : v.come === 'porzione' ? 0 : 1);
    const unici = [];
    for (const v of fuori) {
      const j = unici.findIndex(u => u.cibo === v.cibo);
      if (j < 0) unici.push(v);
      else if (peso(v) > peso(unici[j])) unici[j] = v;
    }
    // «diversa verdura tra cui pomodorini, insalata e carote»: la verdura generica era solo il titolo
    const generico = { verdure: 'verdura', frutta: 'frutta' };
    const senzaTitolo = unici.filter(v => !(generico[v.cibo] && v.come === 'porzione' &&
      unici.some(u => u !== v && PER_ID[u.cibo] && PER_ID[u.cibo].cat === generico[v.cibo])));
    return scalaPiatti(senzaTitolo);
  }

  // I grammi di un alimento da numero, unità e misura; poi calorie e macro.
  // parole al singolare che finiscono in -e: per loro la -e non vuol dire plurale
  const SINGOLARI_IN_E = new Set(['pane', 'latte', 'te', 'the', 'caffe', 'miele', 'sale', 'pesce', 'salmone', 'carne', 'dolce',
    'bevande', 'cereale']);
  function misura(c, num, unita, mis, testo, detto) {
    mis = mis || 1;
    let g, come;
    const pz = c.u && c.u.pezzo;
    const mia = (k) => PORZ_MIE[c.id + (k ? '|' + k : '')];
    if (unita && unita in PESO) {
      g = (num === null ? 1 : num) * PESO[unita] * (c.id === 'olio' && /^(ml|cl|dl|l|litr)/.test(unita) ? 0.92 : 1);
      come = 'peso';
    } else if (unita) {
      const perUnita = mia(unita) || (c.u && c.u[unita]) || PORZIONI[unita] || mia() || c.d;
      g = (num === null ? 1 : num) * perUnita;
      come = unita;
    } else if (num !== null) {
      // un numero senza unità: grammi se grande, pezzi se piccolo (e per le cose minuscole come mandorle o acini).
      // Al plurale sono pezzi anche da 10 in su: «10 banane», «12 uova», «20 fragole» (01/12/2026: «10 banane» erano
      // diventate 10 grammi), finché il totale è da mangiare; «200 di pollo» e «150 patate» restano grammi.
      const minuscolo = pz && pz <= 5;
      const ultima = String(detto || '').trim().split(' ').pop();
      const plurale = !!ultima && !SINGOLARI_IN_E.has(ultima) && (ultima === 'uova' || /[ei]$/.test(ultima));
      const aPezzi = pz && plurale && num <= 60 && num * pz <= 3000;
      if (!aPezzi && ((num >= 10 && !(minuscolo && num <= 60)) || (num >= 10 && !pz && c.d >= 20))) { g = num; come = 'grammi'; }
      else { g = num * (mia('pezzo') || pz || mia() || c.d); come = 'pezzi'; }
    } else {
      g = mia() || c.d;
      come = 'porzione';
    }
    g = Math.max(0, g * mis);
    const f = g / 100;
    const r1 = x => Math.round(x * 10) / 10;
    return {
      cibo: c.id, nome: c.n, g: Math.round(g * 10) / 10, k: Math.round(c.k * f), p: r1(c.p * f), c: r1(c.c * f), gr: r1(c.g * f),
      fib: r1((c.fib || 0) * f), n: num, unita: unita || null, come, misura: mis, stima: c.f !== undefined && !/^USDA/.test(c.f),
      fonte: c.f || 'tuo', testo
    };
  }

  // Ricalcola una voce con grammi nuovi (la pagina, quando si corregge)
  function ricalcola(voce, grammi) {
    const c = PER_ID[voce.cibo];
    if (!c) return voce;
    const r = misura(c, grammi, 'g', 1, voce.testo);
    return Object.assign({}, voce, { g: r.g, k: r.k, p: r.p, c: r.c, gr: r.gr, fib: r.fib, come: 'peso' });
  }

  // Cerca fra gli alimenti per nome (la ricerca a mano): esatti, poi per inizio, poi con una lettera sbagliata
  function cerca(q, max) {
    max = max || 20;
    const k = chiave(q);
    if (!k.length) return [];
    const punti = new Map();
    for (const [id, hit] of INDICE) {
      const parti = id.split(' ');
      let p = 0;
      for (const w of k) {
        if (parti.includes(w)) p += 3;
        else if (parti.some(x => x.startsWith(w) || w.startsWith(x))) p += 2;
        else if (w.length >= 4 && parti.some(x => distanza(x, w) <= 1)) p += 1;
        else { p = 0; break; }
      }
      if (!p) continue;
      p -= parti.length * 0.1;
      const c = hit.c;
      if (!punti.has(c.id) || punti.get(c.id).p < p) punti.set(c.id, { c, p });
    }
    return [...punti.values()].sort((a, b) => b.p - a.p).slice(0, max).map(x => x.c);
  }

  const A = { VERSIONE: 2, carica, analizza, misura, ricalcola, cerca, norm, rad, chiave, numero, cibo: id => PER_ID[id], tutti: () => CIBI,
    PASTI, porzioni: () => PORZ_MIE };
  if (typeof module !== 'undefined' && module.exports) module.exports = A;
  radice.Analizza = A;
})(typeof self !== 'undefined' ? self : this);
