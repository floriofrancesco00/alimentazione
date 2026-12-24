/* Che Alimentazione Devastante — l'app (dal 30/11/2026).
   Si scrive o si detta cosa si è mangiato; l'interprete (analizza.js) lo trasforma in alimenti con grammi, calorie e
   macro, presi dalla base dati (cibi.js). Più il peso di ogni mattina, il ricalcolo delle calorie dal peso vero, il
   profilo di chi la usa e la copia da incollare a Claude.
   I dati stanno SOLO nel telefono (localStorage): il codice è pubblico, quindi qui dentro niente di personale.
   Il profilo (esami, allenamenti, obiettivi) lo incolla lui una volta dall'app: resta nel telefono. */
(function () {
  'use strict';
  const VERSIONE = '2026.12.24-2007';
  const NOVITA = 'Salse e lasagne: il ketchup in tutti i modi di dirlo, mostarda di Cremona e vicentina, senape (italiana, di Digione, in grani, americana), barbecue, tartara, yogurt, curry, tonnata, cren e altre 40 salse coi valori veri. 35 tipi di lasagne (radicchio, pasticcio veneto, funghi, zucca, napoletane, vincisgrassi…): ognuna è una voce sola, anche quelle col ripieno detto da te.';
  const ED = self.EDIZIONE || { chiave: 'alimentazione.v1', chiavePref: 'alimentazione.preferenze', titolo: 'Che Alimentazione Devastante' };
  const CHIAVE = ED.chiave, CHIAVE_PREF = ED.chiavePref;
  // 15/12/2026: la «scatola nera». Finché l'app è davanti c'è un segno in memoria con quello che sta facendo; uscendo,
  // ricaricando o andando in sottofondo si toglie. Se riaprendo il segno c'è ancora, l'app è stata chiusa da Safari («Si è
  // verificato ripetutamente un errore»): si annota quando, dopo quanti secondi e in che punto (le ultime 12, che arrivano in
  // «Copia per Claude»), e per un giorno si parte leggeri: niente foto di sfondo, riletture, suoni preparati e rimisure.
  // Safari dopo una chiusura riapre la pagina da solo: già quella riapertura è leggera. Una versione nuova riparte normale.
  const CHIAVE_AVVIO = CHIAVE + '.avvio', CHIAVE_CHIUSURE = CHIAVE + '.chiusure';
  const leggiJson = (k, base) => { try { const x = JSON.parse(localStorage.getItem(k)); return x && typeof x === 'object' ? x : base; } catch (e) { return base; } };
  const apertaAlle = Date.now();
  let faseOra = 'avvio', ultimaChiusura = null;
  const chiusure = () => { const l = leggiJson(CHIAVE_CHIUSURE, []); return Array.isArray(l) ? l : []; };
  const togliSegno = () => { try { localStorage.removeItem(CHIAVE_AVVIO); } catch (e) {} };
  function segna(f) {
    if (f) faseOra = f;
    if (document.hidden) return;
    try { localStorage.setItem(CHIAVE_AVVIO, JSON.stringify({ da: apertaAlle, ora: Date.now(), fase: faseOra, v: VERSIONE })); } catch (e) { /* senza memoria: niente scatola nera */ }
  }
  (function guardaChiusura() {
    const x = leggiJson(CHIAVE_AVVIO, null);
    if (!x || !x.da || !x.fase) return;
    ultimaChiusura = { quando: x.ora, dopo: Math.round((x.ora - x.da) / 1000), fase: x.fase, v: x.v };
    try { localStorage.setItem(CHIAVE_CHIUSURE, JSON.stringify(chiusure().concat(ultimaChiusura).slice(-12))); } catch (e) {}
  })();
  const avvioProtetto = chiusure().some(x => x.v === VERSIONE && Date.now() - x.quando < 86400000);
  segna('avvio');
  setInterval(() => segna(), 5000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) togliSegno(); else segna(); });
  window.addEventListener('pagehide', togliSegno);
  window.addEventListener('pageshow', e => { if (e.persisted) segna(); });
  // 15/12/2026 sera: gli errori di programma che l'app si tiene da sola (la lettura di una frase, il microfono) si annotano qui,
  // le ultime 8, e arrivano in «Copia per Claude». Così, se qualcosa si pianta, c'è scritto cosa e dove.
  const CHIAVE_ERRORI = CHIAVE + '.errori';
  function annotaErrore(dove, e, frase) {
    try {
      const l = leggiJson(CHIAVE_ERRORI, []);
      const x = { quando: Date.now(), dove, v: VERSIONE, messaggio: String((e && e.message) || e).slice(0, 90), frase: String(frase || '').slice(-70) };
      const ultimo = Array.isArray(l) ? l[l.length - 1] : null;
      if (ultimo && ultimo.dove === dove && ultimo.messaggio === x.messaggio && ultimo.frase === x.frase) return;   // la stessa riga di prima: non si ripete
      localStorage.setItem(CHIAVE_ERRORI, JSON.stringify((Array.isArray(l) ? l : []).concat(x).slice(-8)));
    } catch (x) { /* senza memoria: niente annotazione */ }
  }
  window.addEventListener('error', e => annotaErrore('pagina', e && (e.error || e.message), ''));
  window.addEventListener('unhandledrejection', e => annotaErrore('promessa', e && e.reason, ''));
  const A = self.Analizza;
  const E = self.Etichetta;   // la tabella nutrizionale letta da una foto (05/12/2026)
  const V = self.Voce;
  const S = self.Suoni;   // dal 01/12/2026: il motore di Che Conti Devastanti, suoni a tema (fai_suoni.py)
  const KCAL_KG = 7700;          // energia di un chilo di peso corporeo: la stima classica, usata nel ricalcolo
  const PASTI = ['colazione', 'pranzo', 'spuntino', 'cena', 'mezzanotte'];
  const NOMI_PASTI = { colazione: 'Colazione', pranzo: 'Pranzo', spuntino: 'Spuntini', cena: 'Cena' };
  const NOME_PASTO_1 = { colazione: 'Colazione', pranzo: 'Pranzo', spuntino: 'Spuntino', cena: 'Cena' };
  // Lo spuntino di mezzanotte (03/12/2026 sera). Sua richiesta: ogni giorno un nome diverso («ieri goliardico, altre
  // volte simpatico… trova tu degli epiteti simpatici»). Il 02/12 è goliardico, il 03/12 svagante, il 04/12 simpatico,
  // poi la lista gira. Il nome dipende dal giorno guardato.
  const EPITETI = ['goliardico', 'svagante', 'simpatico', 'scanzonato', 'festaiolo', 'birbante', 'sornione', 'spensierato',
    'gaudente', 'clandestino', 'furtivo', 'ribelle', 'epicureo', 'sbarazzino', 'malandrino', 'rocambolesco', 'dionisiaco',
    'carbonaro', 'guascone', 'godereccio', 'nottambulo', 'pantagruelico', 'luculliano', 'burlone', 'giocondo', 'beffardo',
    'sfacciato', 'impunito', 'spavaldo', 'galeotto', 'stravagante', 'briccone', 'edonista', 'leggendario', 'epico',
    'vagabondo', 'scapestrato', 'gagliardo', 'peccaminoso', 'gioviale'];
  function epiteto(giorno) {
    const [a, m, g] = String(giorno).split('-').map(Number);
    const n = Math.round((Date.UTC(a, m - 1, g) - Date.UTC(2026, 11, 2)) / 86400000);
    return EPITETI[((n % EPITETI.length) + EPITETI.length) % EPITETI.length];
  }
  const nomeMezzanotte = () => {
    let g;
    try { g = giornoVisto; } catch (e) { g = null; }
    return 'Spuntino di mezzanotte ' + epiteto(g || oggi());
  };
  Object.defineProperty(NOMI_PASTI, 'mezzanotte', { get: nomeMezzanotte, enumerable: true });
  Object.defineProperty(NOME_PASTO_1, 'mezzanotte', { get: nomeMezzanotte, enumerable: true });
  // nei tasti per scegliere il pasto basta una parola
  const pastoBreve = p => (p === 'mezzanotte' ? 'Mezzanotte 🌙' : NOME_PASTO_1[p]);

  // ================================================================ piccoli aiuti
  const $ = id => document.getElementById(id);
  function el(tag, cls, testo) { const e = document.createElement(tag); if (cls) e.className = cls; if (testo !== undefined && testo !== null) e.textContent = testo; return e; }
  function tasto(cls, testo, fn) { const b = el('button', cls, testo); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  const nf0 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const n0 = x => nf0.format(Math.round(x || 0)).replace(/^(-?\d)(\d{3})$/, '$1.$2');   // 2.850 anche a quattro cifre
  const n1 = x => nf1.format(x || 0);
  const g1 = x => (Math.round((x || 0) * 10) / 10).toLocaleString('it-IT', { maximumFractionDigits: 1 });
  const numIt = t => { const v = parseFloat(String(t || '').replace(/\s/g, '').replace(',', '.')); return isFinite(v) ? v : null; };

  // il giorno «logico»: fino alle 4 di notte è ancora ieri (lo spuntino dopo mezzanotte va col giorno prima)
  const ORA_CAMBIO = 4;
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function daIso(s) { const [a, m, g] = s.split('-').map(Number); return new Date(a, m - 1, g, 12); }
  function oggi() { const d = new Date(Date.now() - ORA_CAMBIO * 3600000); return iso(d); }
  function piu(s, giorni) { const d = daIso(s); d.setDate(d.getDate() + giorni); return iso(d); }
  function giorniFra(a, b) { return Math.round((daIso(b) - daIso(a)) / 86400000); }
  const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  function dataLunga(s) { const d = daIso(s); return GIORNI[d.getDay()] + ' ' + d.getDate() + ' ' + MESI[d.getMonth()]; }
  function dataCorta(s) { const d = daIso(s); return d.getDate() + '/' + (d.getMonth() + 1); }
  function nomeGiorno(s) {
    const o = oggi();
    if (s === o) return 'Oggi';
    if (s === piu(o, -1)) return 'Ieri';
    if (s === piu(o, -2)) return "L'altro ieri";
    const d = daIso(s);
    return GIORNI[d.getDay()].replace(/^./, c => c.toUpperCase()) + ' ' + d.getDate() + ' ' + MESI[d.getMonth()].slice(0, 3);
  }
  function pastoDellOra() {
    const h = new Date().getHours() + new Date().getMinutes() / 60;
    if (h < ORA_CAMBIO) return 'mezzanotte';
    if (h >= ORA_CAMBIO && h < 10.5) return 'colazione';
    if (h < 12) return 'spuntino';
    if (h < 15.5) return 'pranzo';
    if (h < 19) return 'spuntino';
    return 'cena';
  }

  // ================================================================ dati
  // stato: { schema, voci: [...], pesi: { 'AAAA-MM-GG': kg }, obiettivo: { kcal, proteine, ritmo, inizio },
  //          storico: [{ dal, kcal, proteine }], profilo: { testo, campi }, cibiMiei, imparati, porzioni }
  function statoVuoto() {
    return { schema: 1, voci: [], pesi: {}, obiettivo: { kcal: null, proteine: null, ritmo: 0.5, inizio: null }, storico: [],
      profilo: { testo: '', campi: {} }, cibiMiei: [], imparati: [], porzioni: {}, ignora: [], fissi: [], fissiFatti: {} };
  }
  let datiIlleggibili = false;
  function leggi(k, vuoto) {
    let t = null;
    try { t = localStorage.getItem(k); return t ? JSON.parse(t) : vuoto; }
    catch (e) {
      // 17/12/2026: se i dati sul telefono fossero rovinati, l'app partiva vuota e al primo salvataggio li sovrascriveva. Ora
      // il testo rovinato resta da parte (e c'è anche la copia di ogni giorno, vedi «copie di sicurezza»)
      try { if (t) localStorage.setItem(k + '.illeggibile', t); } catch (x) { /* non c'è spazio: pazienza */ }
      if (t) datiIlleggibili = true;
      return vuoto;
    }
  }
  // In memoria la frase intera sta una volta sola per salvataggio (non in ogni voce: una giornata dettata in una frase
  // da 700 caratteri con 14 alimenti pesava 14.400 caratteri, e Safari ne tiene circa 2,5 milioni: sei mesi), e si
  // tolgono i campi vuoti. Dentro l'app le voci restano intere (`espandi` all'apertura e all'importazione).
  function compatta(s) {
    const prima = new Map();
    const voci = s.voci.map(v => {
      const w = {};
      for (const [k, x] of Object.entries(v)) if (x !== null && x !== undefined && x !== false && !(k === 'misura' && x === 1)) w[k] = x;
      if (w.gid && w.testo) {
        if (!prima.has(w.gid)) prima.set(w.gid, w.testo);
        else if (prima.get(w.gid) === w.testo) { delete w.testo; w.tg = 1; }
      }
      if (w.nome && w.nome === nomeBase(w.cibo)) delete w.nome;
      return w;
    });
    return Object.assign({}, s, { voci });
  }
  // il nome di un alimento della base (non dei suoi: quelli si possono cancellare)
  let nomiBase = null;
  function nomeBase(id) {
    if (!nomiBase) nomiBase = new Map((self.CIBI || []).map(c => [c.id, c.n]));
    return nomiBase.get(id);
  }
  function espandi(s) {
    if (!s || !Array.isArray(s.voci)) return s;
    const frasi = new Map();
    for (const v of s.voci) if (v.gid && v.testo && !frasi.has(v.gid)) frasi.set(v.gid, v.testo);
    for (const v of s.voci) {
      if (v.tg) { v.testo = frasi.get(v.gid) || ''; delete v.tg; }
      if (!v.nome) v.nome = nomeBase(v.cibo) || v.cibo;
    }
    return s;
  }
  // il testo com'era prima che questa versione lo tocchi: va nelle copie di sicurezza (più sotto)
  let testoPrima = null;
  try { testoPrima = localStorage.getItem(CHIAVE); } catch (e) { testoPrima = null; }
  let stato = Object.assign(statoVuoto(), espandi(leggi(CHIAVE, {})));
  for (const k of Object.keys(statoVuoto())) if (stato[k] === undefined || stato[k] === null) stato[k] = statoVuoto()[k];
  let pref = leggi(CHIAVE_PREF, {});
  let memoriaPiena = false, memoriaUsata = 0;
  const MEMORIA_SAFARI = 2500000;   // caratteri: Safari dà circa 5 MB a sito, 2 byte a carattere (stima, come in Conti)
  function scrivi() {
    try { const testo = JSON.stringify(compatta(stato)); localStorage.setItem(CHIAVE, testo); memoriaUsata = testo.length; memoriaPiena = false; return true; }
    catch (e) { memoriaPiena = true; mostraToast('Memoria del telefono piena: non ho salvato. Esporta i dati dal menù'); return false; }
  }
  function scriviPref() { try { localStorage.setItem(CHIAVE_PREF, JSON.stringify(pref)); } catch (e) { /* le preferenze non sono vitali */ } }
  // Il peso di partenza (02/12/2026, sua richiesta: la prima pesata nell'app era «una semplice oscillazione», il peso di
  // partenza è quello della BIA). Prima la media partiva dalla prima pesata segnata nell'app. Ora parte da
  // obiettivo.pesoInizio, nel giorno d'inizio della massa: si scrive in Profilo, o arriva dal profilo incollato (riga
  // «peso inizio: …», se no la riga «Peso … kg» della composizione corporea). Non è una pesata: non finisce in stato.pesi né nell'elenco delle pesate.
  function pesoDalProfilo(pr) {
    if (!pr) return null;
    const c = pr.campi || {};
    let kg = numIt(c['peso inizio'] || c['peso di partenza'] || c['peso partenza'] || '');
    if (!kg) { const m = String(pr.testo || '').match(/\bpeso\s+(\d{2,3}(?:[.,]\d+)?)\s*kg/i); if (m) kg = numIt(m[1]); }
    return kg >= 30 && kg <= 250 ? Math.round(kg * 10) / 10 : null;
  }
  if (!stato.obiettivo.pesoInizio && !stato.obiettivo.pesoInizioTolto) {
    const kg = pesoDalProfilo(stato.profilo);
    if (kg) { stato.obiettivo.pesoInizio = kg; scrivi(); }
  }
  // 15/12/2026: ogni frase si rilegge una volta sola per apertura (la usano in due: «Da sistemare» e «Aggiorna le voci vecchie»)
  const LETTURE = new Map();
  const chiaveLettura = (testo, quote) => testo + '|' + JSON.stringify(quote || {});
  function leggiFrase(testo, quote) {
    const k = chiaveLettura(testo, quote);
    if (!LETTURE.has(k)) LETTURE.set(k, A.analizza(testo, { quote }));
    return LETTURE.get(k);
  }
  const riletture = new Map();   // gid → la frase riletta con l'interprete di adesso (per «Da sistemare»)
  function ricaricaInterprete() { riletture.clear(); LETTURE.clear(); A.carica(self.CIBI || [], { cibiMiei: stato.cibiMiei, imparati: stato.imparati, porzioni: stato.porzioni, ignora: stato.ignora || [] }); }
  ricaricaInterprete();

  // <solo-francesco> correzioni una tantum dei suoi dati: le edizioni degli amici non le hanno (pubblica.py le toglie)
  // 10/12/2026, sua richiesta: il pesto alla genovese Despar (codice 8001300223283) deve esserci già, senza rifare la
  // foto. Valori per 100 g di Open Food Facts, gli stessi del suo foglio: 576 kcal, 7 proteine, 7,7 carboidrati, 57 grassi
  // (le calorie tornano: 572); la fibra non è scritta e resta a zero. Entra fra «I tuoi alimenti» come se l'avesse salvato
  // lui; se poi lo toglie con ✕ non ritorna. `d` = 30 g è quanto ne conta quando nella frase non dice i grammi (il vasetto
  // è da 190 g e non è mai un solo piatto); se li dice, vincono i suoi.
  // Lo stesso giorno, sua segnalazione: «pesto di basilico despar» non lo riconosceva (aveva solo «pesto alla genovese
  // despar») e il generico faceva 125 kcal invece di 173. Ora tutti i modi di dirlo che si dettano («pesto di basilico»,
  // «al basilico», «genovese», con «Despar», «De Spar», «Di Spar», «della Despar»); vale anche per chi l'ha già.
  (function pestoDespar() {
    if (stato.pestoDespar1012b) return;
    const id = 'off_8001300223283';
    const modi = new Set(['despar pesto', 'pesto al basilico genovese']);
    for (const m of ['despar', 'de spar', 'di spar', 'd espar', 'desparra', 'spar'])
      for (const n of ['pesto', 'pesto genovese', 'pesto alla genovese', 'pesto al basilico genovese', 'pesto di basilico genovese', 'pesto al basilico', 'pesto di basilico', 'pesto basilico'])
        { modi.add(n + ' ' + m); modi.add(n + ' della ' + m); }
    const mio = { id, n: 'Pesto alla genovese Despar', cat: 'miei', k: 576, p: 7, c: 7.7, g: 57, fib: 0, d: 30, s: [...modi],
      f: 'Open Food Facts 8001300223283', mio: true, codice: '8001300223283',
      u: { vasetto: 190, barattolo: 190, confezione: 190, cucchiaio: 15, cucchiaino: 5 } };
    const gia = (stato.cibiMiei || []).find(c => c.id === id);
    if (gia) { gia.s = [...new Set((gia.s || []).concat(mio.s))]; gia.u = Object.assign({}, mio.u, gia.u); }
    else if (!stato.pestoDespar1012) stato.cibiMiei = (stato.cibiMiei || []).concat(mio);   // tolto da lui: non ritorna
    stato.pestoDespar1012 = stato.pestoDespar1012b = true;
    scrivi(); ricaricaInterprete();
  })();
  // 10/12/2026, sua richiesta con la foto della bottiglia (la foto della confezione non aveva letto la tabella): il Thè
  // verde Matcha San Benedetto, bottiglia da 1,5 l. Valori dell'etichetta per 100 ml: 13 kcal, 3 g di carboidrati (tutti
  // zuccheri), grassi, proteine e sale a zero; la fibra non è scritta e resta a zero. 100 ml contati come 100 g, come le
  // altre bevande. Il bicchiere è da 200 ml come in tutta l'app (l'etichetta chiama «porzione» 250 ml). Come il pesto:
  // «tè verde» o «tè matcha» senza la marca restano il tè generico; «tè freddo matcha» è questo.
  (function teMatchaSanBenedetto() {
    if (stato.teMatchaProdotto1012) return;   // se lo toglie con ✕ non ritorna
    const id = 'mio_te_matcha_san_benedetto';
    const modi = new Set();
    const nomi = ['te verde matcha', 'te verde al matcha', 'te matcha', 'te al matcha', 'matcha', 'te verde', 'te freddo matcha',
      'te freddo al matcha', 'te freddo verde matcha', 'te verde matcha freddo', 'te matcha freddo'];
    for (const n0 of nomi) for (const n of [n0, n0.replace(/\bte\b/, 'the')]) {
      for (const m of ['san benedetto', 'sanbenedetto', 'della san benedetto', 'di san benedetto']) modi.add(n + ' ' + m);
      if (!/ della | di /.test(n)) modi.add('san benedetto ' + n);
      if (/freddo/.test(n)) modi.add(n);
    }
    const mio = { id, n: 'Thè verde Matcha San Benedetto', cat: 'miei', k: 13, p: 0, c: 3, g: 0, fib: 0, d: 200, s: [...modi],
      f: 'etichetta della bottiglia (per 100 ml)', mio: true, u: { bicchiere: 200, bottiglia: 1500, porzione: 250 } };
    if (!(stato.cibiMiei || []).some(c => c.id === id)) stato.cibiMiei = (stato.cibiMiei || []).concat(mio);
    stato.teMatchaProdotto1012 = true;
    scrivi(); ricaricaInterprete();
  })();
  // 11/12/2026, sua richiesta con le foto della scatola: la foto della confezione aveva letto la Vitalis sbagliata
  // (proteine 32, carboidrati 6, confezione 100). Cameo Vitalis Il Müesli Croccante Miele e Mandorle, scatola da 310 g.
  // Valori dell'etichetta per 100 g: 475 kcal (1991 kJ), 11 proteine, 58 carboidrati (19 zuccheri), 21 grassi, 7,4 fibra;
  // porzione 30 g. Come il pesto: «müesli croccante» senza la marca resta la granola generica. Se l'aveva già salvata
  // dalla foto coi numeri sbagliati, quel prodotto prende i valori giusti (e le voci che lo usano si rifanno, più sotto).
  const VITALIS = 'mio_vitalis_miele_mandorle';
  const eVitalis = c => c && (c.id === VITALIS || /vitalis|m[uü]e?sli croccante miele/i.test(c.n || '') || (c.mio && Math.round(c.k) === 475 && c.p === 32 && c.c === 6));
  (function vitalis() {
    if (stato.vitalis1112) return;
    const modi = new Set(['muesli croccante miele e mandorle', 'muesli croccante al miele e mandorle', 'muesli croccante miele mandorle']);
    for (const n of ['vitalis', 'muesli vitalis', 'muesli croccante vitalis', 'vitalis muesli', 'vitalis muesli croccante', 'vitalis croccante',
      'cereali vitalis', 'cereali croccanti vitalis', 'vitalis miele e mandorle', 'vitalis al miele e mandorle', 'muesli vitalis miele e mandorle',
      'muesli croccante vitalis miele e mandorle', 'vitalis cameo', 'cameo vitalis', 'muesli cameo', 'muesli croccante cameo', 'musli vitalis',
      'musli croccante vitalis', 'vitalis musli', 'vitali', 'vitalys']) {
      modi.add(n);
      if (!/cameo/.test(n)) modi.add(n + ' cameo');
    }
    const mio = { id: VITALIS, n: 'Müesli croccante miele e mandorle Vitalis (Cameo)', cat: 'miei', k: 475, p: 11, c: 58, g: 21, fib: 7.4, d: 30,
      s: [...modi], f: 'etichetta della scatola', mio: true, u: { porzione: 30, scatola: 310, confezione: 310, pacco: 310, pacchetto: 310, ciotola: 45 } };
    const miei = stato.cibiMiei || [];
    const sbagliati = miei.filter(c => c.id !== VITALIS && eVitalis(c));
    for (const c of sbagliati) {
      Object.assign(c, { k: 475, p: 11, c: 58, g: 21, fib: 7.4 });
      c.s = [...new Set((c.s || []).concat(mio.s))];
      c.u = Object.assign({}, mio.u, c.u);
    }
    if (!sbagliati.length && !miei.some(c => c.id === VITALIS)) stato.cibiMiei = miei.concat(mio);
    stato.vitalis1112 = true;
    scrivi(); ricaricaInterprete();
  })();

  // </solo-francesco>
  // I fissi e lo scoop (03/12/2026). I fissi salvano i grammi letti il giorno in cui si scrivono: con lo scoop generico
  // da 25 g, «2 scoop di creatina» erano 50 g e la whey 25 g a scoop invece dei suoi 30 (sua regola: whey 30 g, creatina
  // 3,4 g a scoop). Una volta sola si sistemano i fissi e le voci che hanno già messo. Da adesso un fisso tiene anche la
  // sua frase e a ogni apertura si rilegge con l'interprete di adesso.
  function rifaiVoceFissa(v, g) {
    const c = A.cibo(v.cibo);
    if (!c) return;
    const r = A.misura(c, g, 'g', 1, '');
    Object.assign(v, { g: r.g, k: r.k, p: r.p, c: r.c, gr: r.gr, fib: r.fib, n: r.g });
  }
  (function sistemaFissi() {
    let cambiato = false;
    // <solo-francesco>
    if (!stato.fissiScoop) {
      const giusto = (cibo, g) => {
        if (cibo === 'creatina' && g >= 20 && g % 25 === 0) return Math.round(g / 25 * 3.4 * 10) / 10;
        if (cibo === 'whey' && g % 25 === 0 && g % 30 !== 0) return g / 25 * 30;
        return null;
      };
      for (const f of stato.fissi || []) { const g = giusto(f.cibo, f.g); if (g !== null) f.g = g; }
      for (const v of stato.voci) if (v.fisso) { const g = giusto(v.cibo, v.g); if (g !== null) rifaiVoceFissa(v, g); }
      stato.fissiScoop = true;
      cambiato = true;
    }
    // Sua richiesta del 03/12 sera: «fai capire che attualmente sto mangiando 6,8 g di creatina e 60 g di whey». Una
    // volta sola i due fissi diventano questi (se mancano si aggiungono), con le voci dei fissi già entrate.
    if (!stato.fissiDic3 && (stato.voci.length || (stato.fissi || []).length)) {
      stato.fissi = stato.fissi || [];
      const nuovi = [];
      for (const [cibo, g, frase] of [['whey', 60, '60 g di whey'], ['creatina', 6.8, '6,8 g di creatina']]) {
        let f = stato.fissi.find(x => x.cibo === cibo);
        if (!f) { f = { cibo, g, pasto: 'spuntino' }; stato.fissi.push(f); nuovi.push(cibo); }
        Object.assign(f, { g, frase });
        for (const v of stato.voci) if (v.fisso && v.cibo === cibo && !v.mano && Math.abs(v.g - g) > 0.05) rifaiVoceFissa(v, g);
      }
      if (nuovi.length) stato.fissiDaMettere = nuovi;
      stato.fissiDic3 = true;
      cambiato = true;
    }
    // </solo-francesco>
    for (const f of stato.fissi || []) {
      if (!f.frase) continue;
      const v = A.analizza(f.frase).voci.find(x => x.cibo === f.cibo && x.g > 0);
      if (v && Math.abs(v.g - f.g) > 0.05) { f.g = v.g; cambiato = true; }
    }
    // le voci dei fissi di oggi seguono il fisso (quelle dei giorni passati restano com'erano)
    for (const v of stato.voci) {
      if (!v.fisso || v.mano || v.d < oggi()) continue;
      const f = (stato.fissi || []).find(x => x.cibo === v.cibo);
      if (f && Math.abs(v.g - f.g) > 0.05) { rifaiVoceFissa(v, f.g); cambiato = true; }
    }
    // <solo-francesco>
    // «il panettone di ieri deve andare nello spuntino di mezzanotte goliardico» (03/12/2026 sera)
    if (!stato.mezzanotte0212) {
      for (const v of stato.voci) if (v.d === '2026-12-02' && v.cibo === 'panettone') { v.pasto = 'mezzanotte'; cambiato = true; }
      stato.mezzanotte0212 = true;
    }
    // 03/12/2026 sera, sua richiesta: la cena del 02/12 era solo la zuppa tradizionale Knorr, 250 g (d'orzo e farro).
    // L'interprete di allora aveva contato a parte orzo e farro crudi (circa 550 kcal). Una volta sola.
    if (!stato.zuppa0212) {
      const ieri = v => v.d === '2026-12-02';
      const gids = new Set(stato.voci.filter(v => ieri(v) && (v.cibo === 'orzo' || v.cibo === 'farro') && (/zupp/i.test(v.testo || '') || v.pasto === 'cena')).map(v => v.gid));
      const cz = A.cibo('zuppa_knorr');
      const sue = stato.voci.filter(v => ieri(v) && gids.has(v.gid));
      const via = new Set(sue.filter(v => v.cibo === 'orzo' || v.cibo === 'farro').map(v => v.id));
      if (cz && via.size) {
        // una zuppa sola: quella già salvata, se c'è, altrimenti una nuova al posto dell'orzo
        let z = sue.find(v => !via.has(v.id) && (A.cibo(v.cibo) || {}).zuppa);
        if (!z) {
          const m = sue.find(v => via.has(v.id));
          z = Object.assign({}, m, { id: 'zuppa' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: (m.t || 0) + 1, pezzo: 'zuppa tradizionale Knorr' });
          stato.voci.push(z);
        }
        Object.assign(z, { cibo: 'zuppa_knorr', nome: cz.n, come: 'peso', unita: 'g', misura: 1, scelto: true });
        rifaiVoceFissa(z, 250);
        stato.voci = stato.voci.filter(v => !via.has(v.id));
        cambiato = true;
      }
      stato.zuppa0212 = true;
    }
    // 03/12/2026 notte, sua richiesta: la vellutata di stasera era fatta di quelle verdure; l'interprete di allora le
    // aveva contate anche a parte, crude. Nella stessa frase della zuppa via le verdure e i legumi (non quelli aggiunti
    // a mano). Una volta sola.
    if (!stato.vellutata0312) {
      const zuppe = stato.voci.filter(v => v.d === '2026-12-03' && v.gid && (A.cibo(v.cibo) || {}).zuppa);
      for (const z of zuppe) {
        let restano = new Set();
        try { restano = new Set(A.analizza(z.testo || '').voci.map(x => x.cibo)); } catch (e) { continue; }
        const via = new Set(stato.voci.filter(v => v.gid === z.gid && v.id !== z.id && v.pasto === z.pasto && !v.mano && !v.fisso && !restano.has(v.cibo) &&
          ['verdura', 'legumi'].includes((A.cibo(v.cibo) || {}).cat) && !(A.cibo(v.cibo) || {}).insalata).map(v => v.id));
        if (!via.size) continue;
        stato.voci = stato.voci.filter(v => !via.has(v.id));
        cambiato = true;
      }
      stato.vellutata0312 = true;
    }
    // </solo-francesco>
    if (cambiato) scrivi();
  })();

  const nuovoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const vociDel = giorno => stato.voci.filter(v => v.d === giorno);
  function totali(voci) {
    const t = { k: 0, p: 0, c: 0, gr: 0, fib: 0 };
    for (const v of voci) { t.k += v.k || 0; t.p += v.p || 0; t.c += v.c || 0; t.gr += v.gr || 0; t.fib += v.fib || 0; }
    return t;
  }

  // ================================================================ obiettivi del giorno (01/12/2026)
  // Calorie e proteine li mette lui. Carboidrati e grassi, se non li mette, si ricavano: grassi un quarto delle calorie,
  // carboidrati il resto (la divisione più comune in massa; è una stima, si cambia in Profilo → Obiettivi).
  // «Preso»: calorie da 50 sotto l'obiettivo in su, i grammi da mezzo grammo sotto in su (come si vedono arrotondati).
  const cinque = x => Math.round(x / 5) * 5;
  function obiettiviDel(giorno) {
    let ob = stato.obiettivo;
    if (giorno && stato.storico && stato.storico.length) {
      const allora = stato.storico.filter(s => s.dal <= giorno).pop();
      if (allora && allora.kcal) ob = Object.assign({}, stato.obiettivo, { kcal: allora.kcal, proteine: allora.proteine || stato.obiettivo.proteine },
        allora.carboidrati !== undefined ? { carboidrati: allora.carboidrati } : {}, allora.grassi !== undefined ? { grassi: allora.grassi } : {},
        allora.fibra !== undefined ? { fibra: allora.fibra } : {});
    }
    const k = ob.kcal || null, p = ob.proteine || null;
    const gr = ob.grassi || (k ? cinque(k * 0.25 / 9) : null);
    const cAuto = k && p && gr ? cinque((k - p * 4 - gr * 9) / 4) : null;
    const c = ob.carboidrati || (cAuto > 0 ? cAuto : null);
    // fibra: la sua, se no 14 g ogni 1.000 kcal fino ai 38 g dei maschi adulti (IOM), 30 senza calorie
    const fib = ob.fibra || (k ? Math.min(38, cinque(k * 14 / 1000)) : 30);
    return { k, p, c, gr, fib, cAuto: !ob.carboidrati, grAuto: !ob.grassi, fibAuto: !ob.fibra };
  }
  function presi(t, ob) {
    const r = { k: !!ob.k && t.k >= ob.k - 50, p: !!ob.p && t.p >= ob.p - 0.5, c: !!ob.c && t.c >= ob.c - 0.5, gr: !!ob.gr && t.gr >= ob.gr - 0.5 };
    r.tutti = !!(ob.k && ob.p && ob.c && ob.gr) && r.k && r.p && r.c && r.gr;
    return r;
  }
  function totaliPerGiorno() {
    const m = new Map();
    for (const v of stato.voci) {
      let t = m.get(v.d);
      if (!t) { t = { k: 0, p: 0, c: 0, gr: 0, fib: 0 }; m.set(v.d, t); }
      t.k += v.k || 0; t.p += v.p || 0; t.c += v.c || 0; t.gr += v.gr || 0; t.fib += v.fib || 0;
    }
    return m;
  }
  // i giorni di fila con le calorie prese, fino a oggi (oggi conta solo se è già preso: è ancora aperto)
  function diFila(per) {
    per = per || totaliPerGiorno();
    const preso = d => { const ob = obiettiviDel(d), t = per.get(d); return !!(t && ob.k && t.k >= ob.k - 50); };
    let d = oggi(), n = 0;
    if (!preso(d)) d = piu(d, -1);
    while (n < 1000 && preso(d)) { n++; d = piu(d, -1); }
    return n;
  }
  const NOMI_OB = { k: 'calorie', p: 'proteine', c: 'carboidrati', gr: 'grassi' };
  function appenaPresi(prima, dopo, ob) {
    const a = presi(prima, ob), b = presi(dopo, ob);
    return { quali: ['k', 'p', 'c', 'gr'].filter(k => b[k] && !a[k]), completo: b.tutti && !a.tutti };
  }
  // la festa quando un obiettivo si prende: il riquadro si accende, suona «obiettivo», e lo dice
  function festa(ap) {
    const id = { k: 'riepilogo', p: 'tileP', c: 'tileC', gr: 'tileG' };
    const accendi = e => { if (!e) return; e.classList.remove('festa'); void e.offsetWidth; e.classList.add('festa'); setTimeout(() => e.classList.remove('festa'), 2200); };
    for (const k of ap.quali) accendi($(id[k]));
    if (ap.completo) accendi($('riepilogo'));
  }
  function fraseFesta(ap) {
    if (ap.completo) return '🏆 Giornata completa: hai preso tutto';
    const nomi = ap.quali.map(k => NOMI_OB[k]);
    if (!nomi.length) return '';
    const uomo = ap.quali.some(k => k === 'c' || k === 'gr');   // «carboidrati presi», «calorie prese»
    return (ap.quali.includes('k') ? '🔥 ' : '💪 ') + (nomi.length === 1 ? nomi[0].replace(/^./, c => c.toUpperCase()) + (uomo ? ' presi' : ' prese') : (uomo ? 'Presi: ' : 'Prese: ') + nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1]);
  }

  // ================================================================ vista: quale giorno, quale scheda
  let giornoVisto = oggi();
  let schedaAttiva = 'Oggi';
  function vai(nome) {
    schedaAttiva = nome;
    for (const v of ['Oggi', 'Peso', 'Profilo']) $('vista' + v).hidden = v !== nome;
    document.querySelectorAll('.scheda').forEach(b => { if (b.dataset.vista === nome) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    window.scrollTo(0, 0);
    if (nome === 'Oggi') adattaTestate();
    if (nome === 'Peso') disegnaPeso();
    if (nome === 'Profilo') disegnaProfilo();
  }
  document.querySelectorAll('.scheda').forEach(b => b.addEventListener('click', () => vai(b.dataset.vista)));

  // ================================================================ testata e giorni
  function giornoDellaMassa(g) {
    const ini = stato.obiettivo.inizio;
    if (!ini || g < ini) return null;
    return giorniFra(ini, g) + 1;
  }
  function disegnaTestata() {
    const o = oggi();
    const n = giornoDellaMassa(o);
    $('dataGiorno').textContent = dataLunga(o).replace(/^./, c => c.toUpperCase()) + (n ? ' · giorno ' + n + ' della massa' : '');
    $('giornoNome').textContent = nomeGiorno(giornoVisto) + (giornoVisto !== o ? (giornoVisto >= piu(o, -2) ? ' ' + dataCorta(giornoVisto) : '') + ' · torna a oggi' : '');
    $('giornoNome').classList.toggle('non-oggi', giornoVisto !== o);
    $('giornoDopo').disabled = giornoVisto >= o;
  }
  // 14/12/2026: nelle edizioni degli amici che hanno `saluti` (Totto), una frase di saluto in piccolo sotto il titolo,
  // nuova a ogni apertura (e quando si torna all'app dopo 10 minuti). Fasce: mattina 4-12, giorno 12-18, sera 18-24,
  // notte 0-4; più le frasi buone sempre. {A} = un titolo con un nome («messer Tottuz») o un appellativo intero
  // («General Tottic»), {N} = solo il nome. Mai la stessa frase due volte di fila.
  function nuovoSaluto() {
    const sal = ED.saluti, p = $('saluto');
    if (!sal || !p) return;
    const caso = l => l[Math.floor(Math.random() * l.length)];
    const h = new Date().getHours();
    const fascia = h < 4 ? 'notte' : h < 12 ? 'mattina' : h < 18 ? 'giorno' : 'sera';
    const tutte = (sal.frasi[fascia] || []).concat(sal.frasi.sempre || []);
    if (!tutte.length) return;
    let ultima = '';
    try { ultima = localStorage.getItem(CHIAVE + '.saluto') || ''; } catch (e) {}
    const scelta = tutte.length > 1 ? caso(tutte.filter(f => f !== ultima)) : tutte[0];
    try { localStorage.setItem(CHIAVE + '.saluto', scelta); } catch (e) {}
    const appellativo = () => (Math.random() < (sal.quotaSoli || 0.15) && (sal.soli || []).length ? caso(sal.soli) : caso(sal.titoli) + ' ' + caso(sal.nomi));
    const testo = scelta.replace(/\{A\}/g, appellativo).replace(/\{N\}/g, () => caso(sal.nomi));
    p.textContent = testo.charAt(0).toUpperCase() + testo.slice(1);
    p.hidden = false;
  }
  nuovoSaluto();
  let nascostaDal = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) nascostaDal = Date.now();
    else if (nascostaDal && Date.now() - nascostaDal > 10 * 60000) nuovoSaluto();
  });
  $('giornoPrima').addEventListener('click', () => cambiaGiorno(piu(giornoVisto, -1)));
  $('giornoDopo').addEventListener('click', () => { if (giornoVisto < oggi()) cambiaGiorno(piu(giornoVisto, 1)); });
  $('giornoNome').addEventListener('click', () => { if (giornoVisto !== oggi()) cambiaGiorno(oggi()); else apriCalendario(); });
  function cambiaGiorno(g) { giornoVisto = g; giornoScelto = null; disegnaOggi(); rileggi(); }
  function apriCalendario() {
    let mese = giornoVisto.slice(0, 7);
    apriFoglio('Il mese', corpo => {
      const box = el('div', 'calendario');
      corpo.appendChild(box);
      const disegna = () => disegnaMese(box, mese, d => { chiudiFoglio(); cambiaGiorno(d); }, m => { mese = m; disegna(); });
      disegna();
    });
  }
  const meseDi = (a, m) => { const d = new Date(a, m - 1, 1, 12); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  // Giorno per giorno, come il calendario di Conti: le calorie del giorno, il riquadro pieno quanto ti sei avvicinato,
  // verde se le calorie sono prese, il pallino se le proteine sono prese, 🔥 se è presa tutta la giornata.
  function disegnaMese(box, mese, alGiorno, alMese) {
    box.textContent = '';
    const [a, m] = mese.split('-').map(Number);
    const giorniMese = new Date(a, m, 0).getDate();
    const testa = el('div', 'cal-testa');
    const prima = tasto('tasto-giorno', '‹', () => alMese(meseDi(a, m - 1)));
    const dopo = tasto('tasto-giorno', '›', () => alMese(meseDi(a, m + 1)));
    prima.setAttribute('aria-label', 'Mese prima'); dopo.setAttribute('aria-label', 'Mese dopo');
    dopo.disabled = mese >= oggi().slice(0, 7);
    testa.append(prima, el('b', 'cal-titolo', MESI[m - 1].replace(/^./, c => c.toUpperCase()) + ' ' + a), dopo);
    box.appendChild(testa);
    const griglia = el('div', 'cal-griglia');
    for (const g of ['L', 'M', 'M', 'G', 'V', 'S', 'D']) griglia.appendChild(el('span', 'cal-sett', g));
    const vuoti = (new Date(a, m - 1, 1, 12).getDay() + 6) % 7;
    for (let i = 0; i < vuoti; i++) griglia.appendChild(el('span', 'cal-vuoto'));
    const per = totaliPerGiorno();
    const conta = { segnati: 0, k: 0, p: 0, tutti: 0 };
    for (let g = 1; g <= giorniMese; g++) {
      const d = mese + '-' + String(g).padStart(2, '0');
      const t = per.get(d);
      const b = tasto('cal-giorno', '');
      b.dataset.giorno = d;
      b.appendChild(el('span', 'cal-num', String(g)));
      let etichetta = dataLunga(d);
      if (t && t.k > 0) {
        const ob = obiettiviDel(d), pr = presi(t, ob);
        b.appendChild(el('span', 'cal-kcal', n0(t.k)));
        b.style.setProperty('--pieno', (ob.k ? Math.min(100, t.k / ob.k * 100) : 50).toFixed(0) + '%');
        b.classList.add('segnato');
        if (pr.k) b.classList.add('preso');
        if (pr.p) b.appendChild(el('i', 'cal-prot'));
        if (pr.tutti) { b.classList.add('completo'); b.appendChild(el('span', 'cal-fuoco', '🔥')); }
        conta.segnati++; if (pr.k) conta.k++; if (pr.p) conta.p++; if (pr.tutti) conta.tutti++;
        etichetta += ': ' + n0(t.k) + ' kcal' + (pr.k ? ', calorie prese' : '') + (pr.p ? ', proteine prese' : '') + (pr.tutti ? ', giornata completa' : '');
      }
      b.setAttribute('aria-label', etichetta);
      if (d === oggi()) b.classList.add('oggi');
      if (d === giornoVisto) b.classList.add('visto');
      if (d > oggi()) b.disabled = true; else b.addEventListener('click', () => alGiorno(d));
      griglia.appendChild(b);
    }
    box.appendChild(griglia);
    const somma = el('p', 'cal-somma');
    if (!conta.segnati) somma.textContent = 'Niente segnato in questo mese.';
    else {
      somma.append('Su ', el('b', '', conta.segnati + (conta.segnati === 1 ? ' giorno segnato' : ' giorni segnati')), ': calorie prese ',
        el('b', '', String(conta.k)), ', proteine prese ', el('b', '', String(conta.p)), ', giornate complete ', el('b', '', String(conta.tutti)), '.');
      if (mese === oggi().slice(0, 7)) { const f = diFila(per); if (f >= 1) somma.append(' Di fila adesso: ', el('b', '', f + (f === 1 ? ' giorno' : ' giorni')), ' con le calorie prese.'); }
    }
    box.appendChild(somma);
    box.appendChild(el('p', 'cal-legenda', 'Verde: calorie prese · pallino: proteine prese · 🔥 tutto preso · più è pieno, più ti sei avvicinato.'));
  }

  // ================================================================ riepilogo del giorno e pasti
  function disegnaOggi() {
    disegnaTestata();
    const voci = vociDel(giornoVisto);
    const t = totali(voci);
    const ob = obiettiviDel(giornoVisto);
    const pr = presi(t, ob);
    $('kcalFatte').textContent = n0(t.k);
    $('kcalObiettivo').textContent = ob.k ? 'di ' + n0(ob.k) + ' kcal' : 'kcal';
    const frazione = ob.k ? Math.min(1, t.k / ob.k) : 0;
    $('kcalBarra').style.width = (frazione * 100).toFixed(1) + '%';
    $('riepilogo').classList.toggle('preso', pr.k);
    $('riepilogo').classList.toggle('completo', pr.tutti);
    const m = $('mancano');
    m.textContent = '';
    if (ob.k) {
      const manca = [];
      if (!pr.k) manca.push(n0(ob.k - t.k) + ' kcal');
      if (ob.p && !pr.p) manca.push(n0(ob.p - t.p) + ' g di proteine');
      if (ob.c && !pr.c) manca.push(n0(ob.c - t.c) + ' g di carboidrati');
      if (ob.gr && !pr.gr) manca.push(n0(ob.gr - t.gr) + ' g di grassi');
      const elenco = () => manca.forEach((x, i) => { if (i) m.append(i === manca.length - 1 ? ' e ' : ', '); m.appendChild(el('b', '', x)); });
      if (pr.tutti) m.appendChild(el('b', 'fatto grande', '🏆 Giornata completa: preso tutto'));
      else if (pr.k) { m.appendChild(el('b', 'fatto grande', '🔥 Calorie prese')); if (manca.length) { m.append(' · mancano '); elenco(); } }
      else { m.append('Mancano '); elenco(); }
      if (t.k - ob.k > 300) m.append(' · ', el('b', 'sopra', n0(t.k - ob.k) + ' kcal sopra'));
    } else {
      // senza obiettivi non si può dire niente: si chiedono qui, in grande (02/12/2026: sul suo telefono mancavano)
      m.appendChild(el('b', 'senza-obiettivi', 'Mancano gli obiettivi: senza, non so dirti quanto ti manca.'));
      const r = el('span', 'scelte-obiettivi');
      r.appendChild(tasto('chip', '📥 Incolla il profilo', () => $('incollaProfilo').click()));
      r.appendChild(tasto('chip', '✏️ Scrivili', () => vai('Profilo')));
      m.appendChild(r);
    }
    const macro = (k, val, obiettivo) => {
      const id = { p: 'P', c: 'C', gr: 'G' }[k];
      $('macro' + id).textContent = n0(val);
      $('macro' + id + 'Obiettivo').textContent = obiettivo ? '/ ' + n0(obiettivo) + ' g' : 'g';
      $('barra' + id).style.width = obiettivo ? Math.min(100, val / obiettivo * 100).toFixed(1) + '%' : '0%';
      $('barra' + id).parentElement.hidden = !obiettivo;
      $('tile' + id).classList.toggle('preso', !!pr[k]);
      // sotto ogni riquadro: quanto manca, o preso (02/12/2026: «come la fibra, che si vede chiaramente»)
      const st = $('stato' + id);
      st.textContent = !obiettivo ? 'obiettivo?' : pr[k] ? '✓ fatto' + (val - obiettivo >= 1 ? ' · +' + n0(val - obiettivo) : '') : 'mancano ' + n0(obiettivo - val);
      st.className = 'macro-stato' + (!obiettivo ? ' manca-obiettivo' : pr[k] ? ' fatto' : '');
      st.onclick = obiettivo ? null : () => vai('Profilo');
    };
    macro('p', t.p, ob.p); macro('c', t.c, ob.c); macro('gr', t.gr, ob.gr);
    // la fibra: indicazione delle linee guida americane, 14 g ogni 1.000 kcal (01/12/2026, chiesta da lui)
    const obFib = ob.fib;
    $('fibra').hidden = !voci.length;
    $('fibra').textContent = '';
    if (voci.length) {
      $('fibra').append('🌾 Fibra ', el('b', '', n0(t.fib) + ' g'), ' / ' + n0(obFib) + ' g');
      if (t.fib >= obFib - 0.5) $('fibra').appendChild(el('b', 'fatto', ' ✓ presa'));
      else $('fibra').append(' · mancano ' + n0(obFib - t.fib) + ' g');
      $('fibra').classList.toggle('preso', t.fib >= obFib - 0.5);
    }
    const fila = giornoVisto === oggi() && ob.k ? diFila() : 0;
    $('diFila').hidden = fila < 2;
    $('diFila').textContent = fila >= 2 ? '🔥 ' + fila + ' giorni di fila con le calorie prese' : '';
    disegnaPasti(voci);
    // il peso veloce: oggi, se non è ancora segnato
    $('pesoVeloce').hidden = !(giornoVisto === oggi() && stato.pesi[oggi()] === undefined);
    disegnaSolite();
    disegnaDaSistemare();
    disegnaCartaSettimana();
  }

  // ================================================================ la settimana (01/12/2026)
  // Da lunedì a domenica: medie dei giorni segnati, obiettivi presi, peso, cosa ha mangiato di più. Il lunedì (o alla
  // prima apertura della settimana) quella appena finita compare in Oggi finché non la chiude; sempre dal Menù.
  const lunediDi = g => { const d = daIso(g); return piu(g, -((d.getDay() + 6) % 7)); };
  function riassuntoSettimana(lun) {
    const giorni = [];
    for (let i = 0; i < 7; i++) giorni.push(piu(lun, i));
    const per = totaliPerGiorno();
    const segnati = giorni.filter(d => d <= oggi() && per.get(d) && per.get(d).k > 0);
    const pieni = segnati.filter(d => d !== oggi() && per.get(d).k >= 1200);
    const media = k => pieni.length ? pieni.reduce((a, d) => a + per.get(d)[k], 0) / pieni.length : 0;
    const presiN = { k: 0, p: 0, c: 0, gr: 0, tutti: 0 };
    for (const d of segnati) { const pr = presi(per.get(d), obiettiviDel(d)); for (const k of ['k', 'p', 'c', 'gr', 'tutti']) if (pr[k]) presiN[k]++; }
    const pesi = giorni.filter(d => stato.pesi[d] !== undefined).map(d => [d, stato.pesi[d]]);
    const voci = stato.voci.filter(v => v.d >= lun && v.d <= giorni[6]);
    const conta = new Map();
    for (const v of voci) { const x = conta.get(v.nome) || { n: 0, k: 0 }; x.n++; x.k += v.k || 0; conta.set(v.nome, x); }
    const piu_ = [...conta.entries()].sort((a, b) => b[1].k - a[1].k).slice(0, 5);
    const migliore = segnati.slice().sort((a, b) => per.get(b).p - per.get(a).p)[0];
    const ob = obiettiviDel(giorni[6] <= oggi() ? giorni[6] : oggi());
    return { lun, dom: giorni[6], segnati, pieni, media: { k: media('k'), p: media('p'), c: media('c'), gr: media('gr'), fib: media('fib') },
      presi: presiN, pesi, piu: piu_, migliore, ob, per, fila: diFila(per) };
  }
  function testoSettimana(s) {
    const r = [];
    r.push('📊 Settimana ' + dataCorta(s.lun) + ' – ' + dataCorta(s.dom) + ' · Che Alimentazione Devastante');
    if (!s.segnati.length) { r.push('Niente segnato.'); return r.join('\n'); }
    r.push('Giorni segnati: ' + s.segnati.length + ' su 7' + (s.pieni.length !== s.segnati.length ? ' (nelle medie ' + s.pieni.length + ': quelli finiti e da almeno 1.200 kcal)' : ''));
    if (s.pieni.length) r.push('Media al giorno: ' + n0(s.media.k) + ' kcal' + (s.ob.k ? ' (obiettivo ' + n0(s.ob.k) + ')' : '') + ' · proteine ' + n0(s.media.p) + ' g · carboidrati ' + n0(s.media.c) + ' g · grassi ' + n0(s.media.gr) + ' g · fibra ' + n0(s.media.fib) + ' g');
    if (s.ob.k) r.push('Obiettivi presi: calorie ' + s.presi.k + ' giorni · proteine ' + s.presi.p + ' · carboidrati ' + s.presi.c + ' · grassi ' + s.presi.gr + ' · giornate complete ' + s.presi.tutti);
    if (s.pesi.length >= 2) { const df = s.pesi[s.pesi.length - 1][1] - s.pesi[0][1]; r.push('Peso: da ' + g1(s.pesi[0][1]) + ' a ' + g1(s.pesi[s.pesi.length - 1][1]) + ' kg (' + (df >= 0 ? '+' : '−') + g1(Math.abs(df)) + ')'); }
    else if (s.pesi.length === 1) r.push('Peso: ' + g1(s.pesi[0][1]) + ' kg (una pesata)');
    if (s.piu.length) r.push('Le calorie venivano soprattutto da: ' + s.piu.map(([n, x]) => n.toLowerCase() + ' (' + n0(x.k) + ' kcal)').join(', '));
    if (s.migliore) r.push('Giorno con più proteine: ' + nomeGiorno(s.migliore).toLowerCase() + ' (' + n0(s.per.get(s.migliore).p) + ' g)');
    return r.join('\n');
  }
  function contenutoSettimana(corpo, s) {
    const righe = testoSettimana(s).split('\n');
    const ul = el('ul', 'settimana-righe');
    for (const x of righe.slice(1)) ul.appendChild(el('li', '', x));
    corpo.appendChild(ul);
    const r = el('div', 'riga-tasti');
    if (navigator.share) r.appendChild(tasto('tasto-primario', 'Condividi…', () => navigator.share({ text: testoSettimana(s) }).catch(() => {})));
    r.appendChild(tasto(navigator.share ? 'tasto-secondario' : 'tasto-primario', 'Copia', () => copia(testoSettimana(s), 'Copiato')));
    corpo.appendChild(r);
  }
  function apriSettimana(lun) {
    lun = lun || lunediDi(oggi());
    apriFoglio('La settimana', corpo => {
      const nav = el('div', 'cal-testa');
      const prima = tasto('tasto-giorno', '‹', () => { chiudiFoglio(); apriSettimana(piu(lun, -7)); });
      const dopo = tasto('tasto-giorno', '›', () => { chiudiFoglio(); apriSettimana(piu(lun, 7)); });
      dopo.disabled = piu(lun, 7) > oggi();
      nav.append(prima, el('b', 'cal-titolo', dataCorta(lun) + ' – ' + dataCorta(piu(lun, 6)) + (lun === lunediDi(oggi()) ? ' (in corso)' : '')), dopo);
      corpo.appendChild(nav);
      contenutoSettimana(corpo, riassuntoSettimana(lun));
    });
  }
  function disegnaCartaSettimana() {
    const box = $('settimanaCarta');
    box.textContent = '';
    const lun = piu(lunediDi(oggi()), -7);
    const s = giornoVisto === oggi() && pref.settimanaVista !== lun ? riassuntoSettimana(lun) : null;
    box.hidden = !(s && s.segnati.length);
    if (box.hidden) return;
    const testa = el('div', 'titolo-riga');
    testa.appendChild(el('h2', 'titolo-sez', 'La settimana scorsa'));
    testa.appendChild(tasto('chip', 'Chiudi', () => { pref.settimanaVista = lun; scriviPref(); disegnaCartaSettimana(); }));
    box.appendChild(testa);
    contenutoSettimana(box, s);
  }

  // ================================================================ frasi da sistemare (01/12/2026)
  // La sua prima giornata era stata salvata con l'interprete vecchio (whey quattro volte, verdure doppie) e per di più in
  // ieri invece che oggi. Ogni frase degli ultimi 14 giorni si rilegge con l'interprete di adesso: se viene diversa, o se
  // la frase dice un giorno («questa mattina») diverso da quello in cui è salvata, compare qui e si sistema con un tocco.
  const giornoDiOra = ms => iso(new Date(ms - ORA_CAMBIO * 3600000));
  // il giorno di cui parla una frase scritta in quel momento. «Stanotte» e «questa notte» detti fra le 4 e le 15 sono la notte
  // di ieri (17/12/2026: l'interprete lo diceva già, ma l'app se lo perdeva e la segnava in oggi)
  const notteDiIeri = ms => { const h = new Date(ms).getHours(); return h >= ORA_CAMBIO && h < 15; };
  const giornoDellaFrase = (r, ms) => piu(giornoDiOra(ms), r.notte && notteDiIeri(ms) ? -1 : r.giorno || 0);
  const firma = voci => voci.map(x => x.cibo + ':' + Math.round(x.g)).sort().join(',');
  const oraDi = ms => { const d = new Date(ms); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const doveE = v => nomeGiorno(v.d).toLowerCase() + ' (' + dataCorta(v.d) + ')' + (v.t ? ' alle ' + oraDi(v.t) : '');
  function frasiDaSistemare() {
    const dal = piu(oggi(), -14);
    const tutti = new Map();
    for (const v of stato.voci) {
      if (!v.gid || !v.testo || v.d < dal) continue;
      if (!tutti.has(v.gid)) tutti.set(v.gid, []);
      tutti.get(v.gid).push(v);
    }
    const gruppi = new Map([...tutti].filter(([, voci]) => !voci.some(x => x.rivista)));
    const fuori = [];
    // la stessa frase salvata due volte (una lunga, o due salvataggi a meno di 15 minuti): si tiene quella letta con
    // l'interprete più nuovo, a pari quella salvata dopo; l'altra si propone di cancellarla
    const perTesto = new Map();
    for (const [gid, voci] of tutti) {
      const k = voci[0].testo.trim().toLowerCase();
      if (!perTesto.has(k)) perTesto.set(k, []);
      perTesto.get(k).push({ gid, voci });
    }
    const doppioni = new Set();
    for (const [k, lista] of perTesto) {
      if (lista.length < 2) continue;
      const meglio = (a, b) => ((b.voci[0].iv || 0) - (a.voci[0].iv || 0)) || ((b.voci[0].t || 0) - (a.voci[0].t || 0));
      lista.sort(meglio);
      const tiene = lista[0];
      for (const x of lista.slice(1)) {
        if (!gruppi.has(x.gid)) continue;
        const vicini = Math.abs((x.voci[0].t || 0) - (tiene.voci[0].t || 0)) < 15 * 60000;
        if (k.length < 40 && !vicini) continue;   // «una banana» due volte in un giorno può essere vera
        doppioni.add(x.gid);
        fuori.push({ gid: x.gid, voci: x.voci, doppione: true, tiene: tiene.voci, prima: totali(x.voci), dopo: totali(tiene.voci) });
      }
    }
    for (const [gid, voci] of gruppi) {
      if (doppioni.has(gid)) continue;
      const v0 = voci[0];
      const quote = {};
      for (const x of voci) if (x.ricetta && x.quota) quote[x.ricetta] = x.quota;
      const chiaveC = v0.testo + '|' + voci.length + '|' + JSON.stringify(quote);
      let r = riletture.get(gid);
      if (!r || r.chiave !== chiaveC) { r = Object.assign({}, leggiFrase(v0.testo, quote), { chiave: chiaveC }); riletture.set(gid, r); }
      const buone = r.voci.filter(x => !x.sconosciuto && x.g > 0);
      if (!buone.length) continue;
      const scritta = v0.t ? giornoDiOra(v0.t) : v0.d;
      const giusto = !r.giornoDetto && !r.notte ? v0.d : v0.t ? giornoDellaFrase(r, v0.t) : piu(scritta, r.giorno || 0);
      const spostare = giusto !== v0.d && giusto <= oggi();
      const tv = totali(voci), tb = totali(buone);
      const cambia = (!v0.iv || v0.iv < A.VERSIONE) && firma(voci) !== firma(buone) && (Math.abs(tv.k - tb.k) >= 40 || Math.abs(tv.p - tb.p) >= 5);
      if (!spostare && !cambia) continue;
      fuori.push({ gid, voci, r, buone, giusto: spostare ? giusto : v0.d, spostare, cambia, prima: totali(voci), dopo: totali(buone), mano: voci.some(x => x.mano) });
    }
    return fuori.sort((a, b) => (b.voci[0].t || 0) - (a.voci[0].t || 0));
  }
  function sistemaFrase(f) {
    const prima = stato.voci.slice();
    const via = new Set(f.voci.map(x => x.id));
    if (f.doppione) {
      stato.voci = stato.voci.filter(x => !via.has(x.id));
      if (!scrivi()) { stato.voci = prima; return; }
      riletture.delete(f.gid);
      disegnaOggi();
      mostraToast('Cancellato il doppione (' + n0(f.prima.k) + ' kcal)', 'Annulla', () => { stato.voci = prima; scrivi(); disegnaOggi(); }, 10000);
      return;
    }
    const vecchioPasto = cibo => (f.voci.find(x => x.cibo === cibo) || f.voci[0]).pasto;
    const ora = f.voci[0].t || Date.now();
    const nuove = f.cambia
      ? f.buone.map((x, i) => vocePronta(x, i, f.gid, f.giusto, ora, x.pasto || f.r.pasto || vecchioPasto(x.cibo), f.voci[0].testo))
      : f.voci.map(x => Object.assign({}, x, { d: f.giusto }));
    stato.voci = stato.voci.filter(x => !via.has(x.id)).concat(nuove);
    if (!scrivi()) { stato.voci = prima; return; }
    riletture.delete(f.gid);
    giornoVisto = f.giusto;
    disegnaOggi();
    suonaGesto(suonoSalva());   // 02/12: era il bilanciere del peso
    mostraToast('Sistemata: ' + n0(totali(nuove).k) + ' kcal in ' + nomeGiorno(f.giusto).toLowerCase(), 'Annulla', () => { stato.voci = prima; scrivi(); disegnaOggi(); }, 10000);
  }
  // ================================================================ aggiorna le voci vecchie (03/12/2026 sera)
  // Sua richiesta: «fai qualcosa che posso schiacciare, una cosa sola dentro l'app, per modificare la zuppa di ieri, il
  // pesce che deve diventare branzino…». Ogni frase salvata si rilegge con l'interprete e gli alimenti di adesso. Le
  // voci che ha toccato lui (grammi corretti, alimento scelto, confermate, prodotti suoi) restano come le ha lasciate; le
  // altre prendono la lettura nuova. Se una voce sua non si ritrova nella lettura nuova, la frase non si tocca: meglio
  // lasciarla che contare due volte. Il giorno e il pasto restano quelli.
  const sua = x => !!(x.mano || x.toccata || x.confermato || x.scelto || (A.cibo(x.cibo) || {}).mio || !A.cibo(x.cibo));
  const firmaK = voci => voci.map(x => x.cibo + ':' + Math.round(x.g) + ':' + Math.round(x.k)).sort().join(',');
  const aggiornate = new Map();   // gid|testo|versione → risultato (per non rileggere a ogni disegno)
  function vociDaAggiornare(salta) {
    const gruppi = new Map();
    for (const v of stato.voci) {
      if (!v.gid || !v.testo || v.fisso || (salta && salta.has(v.gid))) continue;
      if (!gruppi.has(v.gid)) gruppi.set(v.gid, []);
      gruppi.get(v.gid).push(v);
    }
    const fuori = [];
    for (const [gid, voci] of gruppi) {
      const v0 = voci[0];
      if (voci.some(x => x.aggiornataNo === A.VERSIONE)) continue;   // «Lascia così» su questa frase
      if (voci.some(x => x.spostata)) continue;   // l'ha spostata lui in un altro giorno (05/12/2026): la frase non si tocca
      const chiaveC = gid + '|' + voci.length + '|' + firmaK(voci) + '|' + A.VERSIONE;
      if (aggiornate.has(chiaveC)) { const r = aggiornate.get(chiaveC); if (r) fuori.push(r); continue; }
      const quote = {};
      for (const x of voci) if (x.ricetta && x.quota) quote[x.ricetta] = x.quota;
      const r = leggiFrase(v0.testo, quote);
      const nuove = r.voci.filter(x => !x.sconosciuto && x.g > 0);
      let ris = null;
      const protette = voci.filter(sua);
      const resto = nuove.slice();
      let sicuro = !!nuove.length;
      for (const pv of protette) {
        let i = resto.findIndex(x => x.cibo === pv.cibo && pv.pezzo && x.testo === pv.pezzo);
        if (i < 0 && pv.pezzo) i = resto.findIndex(x => x.testo === pv.pezzo);
        if (i < 0) i = resto.findIndex(x => x.cibo === pv.cibo);
        if (i < 0) { sicuro = false; break; }
        resto.splice(i, 1);
      }
      const vecchie = voci.filter(x => !sua(x));
      if (sicuro && firmaK(vecchie) !== firmaK(resto)) {
        const pastoDi = x => { const w = vecchie.find(y => y.cibo === x.cibo); return w ? w.pasto : (x.pasto || r.pasto || v0.pasto); };
        ris = { gid, vecchie, resto, v0, pastoDi, prima: totali(vecchie), dopo: totali(resto) };
      }
      aggiornate.set(chiaveC, ris);
      if (ris) fuori.push(ris);
    }
    return fuori.sort((a, b) => (b.v0.t || 0) - (a.v0.t || 0));
  }
  function aggiornaTutte(lista) {
    const prima = stato.voci.slice();
    let n = 0;
    for (const f of lista) {
      const via = new Set(f.vecchie.map(x => x.id));
      const ora = f.v0.t || Date.now();
      const nuove = f.resto.map((x, i) => vocePronta(x, i, f.gid, f.v0.d, ora + 50 + i, f.pastoDi(x), f.v0.testo));
      stato.voci = stato.voci.filter(x => !via.has(x.id)).concat(nuove);
      n++;
    }
    if (!scrivi()) { stato.voci = prima; return; }
    riletture.clear(); aggiornate.clear();
    disegnaOggi();
    suonaGesto(suonoSalva());
    mostraToast(n === 1 ? 'Aggiornata una frase' : 'Aggiornate ' + n + ' frasi', 'Annulla', () => { stato.voci = prima; scrivi(); aggiornate.clear(); disegnaOggi(); }, 12000);
  }
  // <solo-francesco> correzioni una tantum dei suoi dati: le edizioni degli amici non le hanno (pubblica.py le toglie)
  // 05/12/2026, sua segnalazione: la pizza del 04/12 («Pizza con pomodorini, salsiccia e grana») era quattro voci, e
  // la fetta del 03/12 contata due volte. Una volta sola le frasi con la pizza di quei due giorni si rileggono con
  // l'interprete di adesso, come farebbe «Aggiorna le voci vecchie» (le voci che ha corretto lui restano).
  (function pizze0512() {
    if (stato.pizze0512) return;
    try {
      const lista = vociDaAggiornare().filter(f => (f.v0.d === '2026-12-03' || f.v0.d === '2026-12-04') && /pizz/i.test(f.v0.testo || ''));
      for (const f of lista) {
        const via = new Set(f.vecchie.map(x => x.id));
        const ora = f.v0.t || Date.now();
        const nuove = f.resto.map((x, i) => vocePronta(x, i, f.gid, f.v0.d, ora + 50 + i, f.pastoDi(x), f.v0.testo));
        stato.voci = stato.voci.filter(x => !via.has(x.id)).concat(nuove);
      }
    } catch (e) { /* se qualcosa non va, resta la carta «Aggiorna le voci vecchie» */ }
    stato.pizze0512 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 06/12/2026, sua richiesta («sistema i tortelli di zucca, il whisky, le Vigorsol, la vellutata, l'insalata mista, il
  // McDonald's»): dal 03 al 06/12 quelle frasi si rileggono una volta con gli alimenti nuovi. Prima le voci sue che
  // erano finite sull'alimento sbagliato (Vigorsol su «Caramelle», negroni su «Superalcolico»…) prendono l'alimento
  // nuovo, coi grammi e i valori della lettura nuova; poi il resto della frase si rilegge come «Aggiorna le voci
  // vecchie». Le voci aggiunte a mano e i fissi non si toccano.
  function correggiUnaVolta(flag, GIORNI, QUALI, NUOVI) {
    if (stato[flag]) return;
    const parole = s => new Set((s || '').toLowerCase().split(/[^a-zàèéìòù]+/).filter(w => w.length > 3));
    try {
      const gruppi = new Map();
      for (const v of stato.voci) if (v.gid && (!GIORNI || GIORNI.has(v.d)) && !v.fisso && QUALI.test(v.testo || '')) {
        if (!gruppi.has(v.gid)) gruppi.set(v.gid, []);
        gruppi.get(v.gid).push(v);
      }
      // 22/12/2026: nessuna frase che somigli a quelle da correggere = niente da fare (rileggere ogni frase salvata, per
      // trovarlo, costa secondi con un anno di voci: la prova d'apertura è salita da 1,8 a 5 s con una correzione in più)
      if (!gruppi.size) { stato[flag] = true; scrivi(); return; }
      for (const [gid, voci] of gruppi) {
        let nuove;
        try { nuove = A.analizza(voci[0].testo).voci.filter(x => !x.sconosciuto && x.g > 0); } catch (e) { continue; }
        const usate = new Set(), doppie = new Set();
        // 08/12/2026: prima le voci che la frase riletta conferma (stesso alimento), così una voce in più («1 gianduiotto
        // cioccolatino»: gianduiotto + cioccolato) diventa un doppione da togliere e non un secondo gianduiotto; poi dalla più
        // grande, che si prende la voce nuova (il panettone, non le gocce di cioccolato). Le voci non sue la prenotano
        // soltanto: le rilegge «Aggiorna le voci vecchie» qui sotto
        const confermate = new Set();
        for (const v of voci) {
          const y = nuove.find(z => !usate.has(z) && z.cibo === v.cibo);
          if (y) { usate.add(y); confermate.add(v); }
        }
        for (const v of voci.slice().sort((a, b) => (b.g || 0) - (a.g || 0))) {
          if (confermate.has(v) || v.mano) continue;   // anche il «pesce» del pasticcio: conta che diventi un alimento nuovo
          const pv = parole(v.pezzo);
          const simile = y => y.testo === v.pezzo || [...parole(y.testo)].some(w => pv.has(w));
          const x = nuove.find(y => !usate.has(y) && y.testo === v.pezzo) || nuove.find(y => !usate.has(y) && simile(y)) || nuove.find(simile);
          if (!x || x.cibo === v.cibo || !NUOVI.test(x.cibo)) continue;
          if (!sua(v)) { usate.add(x); continue; }
          // «pasticcio di pesce» erano due voci (lasagne + pesce): la seconda era un pezzo della stessa cosa
          if (usate.has(x)) { doppie.add(v.id); continue; }
          usate.add(x);
          const nv = vocePronta(x, 0, gid, v.d, v.t || Date.now(), v.pasto, v.testo);
          Object.assign(v, { cibo: nv.cibo, nome: nv.nome, g: nv.g, k: nv.k, p: nv.p, c: nv.c, gr: nv.gr, fib: nv.fib, stima: nv.stima,
            come: nv.come, unita: nv.unita, n: nv.n, misura: nv.misura, dentro: nv.dentro, iv: A.VERSIONE });
          delete v.scelto; delete v.toccata; delete v.confermato;
        }
        if (doppie.size) stato.voci = stato.voci.filter(v => !doppie.has(v.id));
      }
      aggiornate.clear();
      const lista = vociDaAggiornare().filter(f => gruppi.has(f.gid));
      for (const f of lista) {
        const via = new Set(f.vecchie.map(x => x.id));
        const ora = f.v0.t || Date.now();
        const nuove = f.resto.map((x, i) => vocePronta(x, i, f.gid, f.v0.d, ora + 50 + i, f.pastoDi(x), f.v0.testo));
        stato.voci = stato.voci.filter(x => !via.has(x.id)).concat(nuove);
      }
    } catch (e) { /* se qualcosa non va, resta la carta «Aggiorna le voci vecchie» */ }
    stato[flag] = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  }
  correggiUnaVolta('correzioni0612', new Set(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']),
    /whisk|negroni|gin ?tonic|vigorsol|air ?action|chewing|gomm|tortell|vellutat|passato di verdur|ma?c ?donald|big ?mac|crispy|ricche|insalat/i,
    /^(whisky|gin|vodka|rum|negroni|gin_tonic|cocktail|gomme|tortelli_zucca|vellutata|crispy_mcbacon|ricche_cheese_bacon|ricche_cheddar|big_mac|insalata_mista|insalata)$/);
  // 07/12/2026, sua segnalazione: l'hamburger vegetale era un hamburger di manzo, il pasticcio di pesce del 06/12 lasagne
  // al ragù più 200 g di pesce. Stessa correzione una volta, dal 04 al 07/12.
  correggiUnaVolta('correzioni0712', new Set(['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']),
    /vegetal|vegan|veggie|\bveg\b|di soia|di legumi|pasticcio|lasagn/i,
    /^(burger_vegetale|panino_burger_vegetale|lasagne_pesce)$/);
  // 07/12/2026 pomeriggio, sua segnalazione: la pasta al pomodoro di oggi 188 kcal. «120 g di pasta al pomodoro» erano
  // 120 g di piatto condito; sono 120 g di pasta cruda col sugo. Tutte le frasi con i grammi di un piatto di pasta o riso
  // si rileggono una volta (le voci che ha corretto lui restano).
  correggiUnaVolta('pasta0712', null,
    /\d+\s*(?:g|gr|grammi|etti?)\b[^,.;]{0,25}(?:pasta|spaghett|penne|fusill|rigaton|maccheron|linguin|bucatin|tagliatell|orecchiett|trofie|paccheri|mezze maniche|farfalle|risott|carbonar|amatrician|gricia|cacio|paella)/i,
    /^$/);
  // 08/12/2026, controllo delle sue giornate: il würstel ripieno contava anche 40 g di formaggio, il gingerino era un
  // ginger ale, il latte vegetale latte vaccino, il panettone con le gocce e «1 gianduiotto cioccolatino» avevano 20 g di
  // cioccolato al latte in più, le gomme del 03/12 erano caramelle. Una volta, dal 01 all'08/12.
  correggiUnaVolta('correzioni0812', new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']),
    /wuestel|w[uü]e?rstel col|gingerin|vegetlae|latte vegetal|panettone con gocce|gianduiott|vigorsol|air ?action/i,
    /^(wurstel_formaggio|gingerino|latte_vegetale|panettone_cioccolato|gianduiotto|gomme)$/);
  // 08/12/2026 pomeriggio, sue richieste esplicite (valgono anche sulle voci che ha toccato o corretto):
  // - la pasta: «350 g di pasta al ragù» era salvata come 350 g di piatto (574 kcal). Ogni voce di pasta o riso salvata coi
  //   grammi del piatto uguali a quelli detti nella frase si rilegge con la regola di adesso (pasta cruda), qualsiasi giorno;
  // - la torta rosegota del 07/12: «sì, l'ho mangiata tutta», 300 g e non 180;
  // - le Vigorsol del 03/12: gomme senza zucchero, non caramelle.
  (function sistemaUnaVolta0812() {
    if (stato.sistemate0812) return;
    try {
      const riletta = v => { try { return A.analizza(v.testo).voci.filter(x => !x.sconosciuto && x.g > 0); } catch (e) { return []; } };
      const metti = (v, x) => {
        const nv = vocePronta(x, 0, v.gid, v.d, v.t || Date.now(), v.pasto, v.testo);
        Object.assign(v, { cibo: nv.cibo, nome: nv.nome, g: nv.g, k: nv.k, p: nv.p, c: nv.c, gr: nv.gr, fib: nv.fib, stima: nv.stima,
          come: nv.come, unita: nv.unita, n: nv.n, misura: nv.misura, dentro: nv.dentro, iv: A.VERSIONE });
      };
      for (const v of stato.voci) {
        if (v.fisso || !v.testo) continue;
        const c = A.cibo(v.cibo);
        // pasta e riso coi grammi del piatto uguali a quelli detti
        if (c && c.ric && !v.dentro && /^(pasta|pasta_integrale|riso)$/.test((c.ric[0] || [])[0])) {
          const detti = [...v.testo.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grammi)\b/gi)].map(m => parseFloat(m[1].replace(',', '.')));
          if (!detti.some(n => Math.abs(n - v.g) < 0.6)) continue;
          const x = riletta(v).find(y => y.cibo === v.cibo && y.dentro && (y.testo === v.pezzo || detti.some(n => (y.nome || '').includes(Math.round(n) + ' g di'))));
          if (x) metti(v, x);
          continue;
        }
        if (v.d === '2026-12-07' && /rosegot/i.test(v.testo) && /300\s*(?:g|gr|grammi)/i.test(v.testo) && v.g > 0 && Math.abs(v.g - 300) > 1) {
          const f = 300 / v.g, r1 = x => Math.round((x || 0) * f * 10) / 10;
          Object.assign(v, { g: 300, k: Math.round((v.k || 0) * f), p: r1(v.p), c: r1(v.c), gr: r1(v.gr), fib: r1(v.fib), come: 'peso', mano: true });
          continue;
        }
        if (/vigorsol|air ?action/i.test(v.testo) && v.cibo !== 'gomme') {
          const x = riletta(v).find(y => y.cibo === 'gomme');
          if (x) { metti(v, x); delete v.mano; delete v.scelto; delete v.toccata; delete v.confermato; }
        }
      }
    } catch (e) { /* se qualcosa non va, resta la carta «Aggiorna le voci vecchie» */ }
    stato.sistemate0812 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 08/12/2026 sera, sua critica («impegnati, devi fare le cose fatte bene»): controllo largo dell'interprete. Le bevande
  // vegetali erano latte vaccino + la pianta come cibo («latte di nocciole e avena» 516 kcal invece di 189); i formati di
  // pasta col condimento («fusilli al pomodoro», «pasta con zucchine») una porzione fissa di sugo senza olio; la pasta al
  // forno e la pasta fredda pesate come piatto; «marmellata di fragole» con 150 g di fragole in più; «panino 150 g»,
  // «insalata 200 g», «hamburger 200 g con pane e formaggio» prendevano i grammi per il numero dei pezzi (12 kg di pane,
  // 16 kg di insalata, 6 kg di formaggio); il secondo gusto del gelato era cioccolato vero. Tutte le frasi di questo tipo,
  // di qualsiasi giorno, si rileggono una volta (le voci che ha corretto lui restano, salvo se cambia l'alimento).
  correggiUnaVolta('correzioni0812sera', null,
    new RegExp([
      '\\b(?:latt[ei]|bevand[ae]|drink)\\b[^,.;]{0,25}(?:nocciol|avena|riso|cocco|mandorl|soia|anacard|farro|canapa|pistacch|castagn|kamut|miglio|quinoa|\\bnoc[ei]\\b|arachid|orzo)',
      '(?:spaghett|penne|pennett|fusill|rigaton|maccheron|linguin|farfall|mezze ?maniche|paccher|orecchiett|bucatin|tortiglion|sedanin|trofie|ditalin|conchigli|casarecc|strozzapret|\\bziti\\b|calamarat|\\bpici\\b|tonnarell|gnocchett|tagliatell|fettuccin|pappardell|tagliolin|integral)[^,.;]{0,6}\\b(?:al|alla|allo|ai|alle|all|agli|col|coi|con|in)\\b',
      '\\bpasta (?:con|col|coi|al forno|fredda|pasticciata|estiva)\\b|riso al latte|insalata di pasta',
      '(?:marmellat|confettur|cracker|gallett|grissin|fette biscottate|\\bpane\\b|piadin|focacc|farin|\\bolio\\b|pancake|biscott|\\btort[ae]\\b|crostat|budin|yogurt|gelat|barrett|wafer|succ[oh]i?\\b|cereal|muesli|granola)[^,.;]{0,12}\\b(?:di|d|del|della|dei|delle)\\b',
      'seitan|cioccolata|acqua di cocco|olio di cocco',
      '(?:panin|insalat|hamburger|cotolett|burger|toast)[^,.;]{0,20}\\d+\\s*(?:g|gr|grammi)\\b',
      '(?:gelat|\\bcon[oi]\\b|coppett|pallin)[^,.;]{0,30}\\be\\b'
    ].join('|'), 'i'),
    /^(latte_avena_nocciola|latte_nocciola|latte_riso|latte_cocco|latte_cocco_lattina|latte_vegetale|latte_avena|latte_soia|latte_mandorla|latte_orzo|riso_latte|pasta_forno|insalata_pasta|olio_cocco|acqua_cocco|farina_mandorle|seitan|cioccolata_calda|pasta_[a-z_]+|carbonara|amatriciana|gricia|cacio_pepe|orecchiette_cime|bigoli_salsa|gelato)$/);
  // 09/12/2026, sua segnalazione: «pasta al grana e olio» non era un piatto (pasta + grana + olio a porzione fissa, che
  // non seguivano i grammi della pasta), «pasta olio e parmigiano» era col burro, «pasta all'olio» aglio olio e
  // peperoncino; «riso con olio e grana 80 grammi» contava 80 g di grana, «… con il grana 120 grammi» perdeva i grammi
  // della pasta, «olio di oliva» contava 30 g di olive. Tutte le frasi di pasta o riso conditi in bianco, o coi grammi
  // detti in fondo dopo un formaggio, si rileggono una volta (le voci che ha corretto lui restano).
  correggiUnaVolta('correzioni0912', null,
    /(?:pasta|spaghett|penne|pennett|fusill|rigaton|maccheron|linguin|farfall|mezze ?maniche|paccher|orecchiett|bucatin|tortiglion|sedanin|trofie|ditalin|tagliatell|\briso\b|tortellin)[^.;]{0,40}(?:\bgran[ae]\b|parmigian|pecorin|formaggi|\bolio\b|\bburro\b|in bianco)|olio (?:di|d) oliva/i,
    /^(pasta_[a-z_]+|riso_[a-z_]+|ravioli_burro_salvia|cacio_pepe|aglio_olio|pasta_bianco|olio)$/);
  // 09/12/2026 sera, sua regola: i grammi della carne sono sempre crudi («200 g di pollo alla griglia» era pollo già
  // cotto, un terzo di calorie in più) e sopra c'è un filo d'olio con sale e spezie. Le frasi con la carne si rileggono
  // una volta, di qualsiasi giorno (le voci che ha corretto lui restano).
  correggiUnaVolta('carne0912', null,
    /pollo|tacchino|manzo|bistecc|fettin|vitello|maiale|lonza|arista|arrosto|filetto|tagliata|costata|agnello|abbacchio|coniglio|cavallo|cinghiale|faraona|anatra|braciol|scaloppin|girello|\bcarne\b/i,
    /^(pollo|pollo_coscia|tacchino|manzo|vitello|maiale|filetto_maiale|filetto_manzo|tagliata|agnello|coniglio|macinato|macinato_magro|hamburger|hamburger_pollo|tacchino_macinato|salsiccia|arista|condimento_carne)$/);
  // 10/12/2026, sua richiesta: «ho bevuto due bicchieri oggi» del Thè verde Matcha San Benedetto (prodotto qui sopra, in
  // teMatchaSanBenedetto). Una volta sola, nel pranzo del 10/12 (la foto è delle 13:43, a tavola), come se l'avesse detto
  // lui; se nel 10/12 c'è già una voce col matcha o San Benedetto non si aggiunge niente. Se la toglie, non torna. Su
  // un'app appena installata (nessuna voce) non entra niente.
  (function dueBicchieriMatcha1012() {
    if (stato.teMatcha1012) return;
    try {
      const giorno = '2026-12-10', testo = 'due bicchieri di tè verde Matcha San Benedetto';
      const gia = !stato.voci.length || stato.voci.some(v => v.d === giorno && (v.cibo === 'mio_te_matcha_san_benedetto' || /matcha|benedett/i.test((v.testo || '') + ' ' + (v.pezzo || ''))));
      const x = A.analizza(testo).voci.find(v => v.cibo === 'mio_te_matcha_san_benedetto' && v.g > 0);
      if (!gia && x) stato.voci.push(vocePronta(x, 0, nuovoId(), giorno, new Date(2026, 11, 10, 13, 43).getTime(), 'pranzo', testo));
    } catch (e) { /* se qualcosa non va, la frase la può dire lui */ }
    stato.teMatcha1012 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 11/12/2026, suo controllo della copia: le Vigorsol del 03/12 erano ancora «Caramelle o gomme» 28 g, 109 kcal. Il 03/12
  // «air action vigorsol» non si conosceva e lui aveva detto «caramelle»: la parola imparata vinceva sulle gomme nuove, e
  // le correzioni del 06 e dell'08/12 rileggevano sempre caramelle. Si toglie la parola imparata (solo se dice caramelle)
  // e le voci con le Vigorsol diventano gomme senza zucchero (7 × 1,4 g = 17 kcal), anche se toccate a mano.
  (function vigorsol1112() {
    if (stato.vigorsol1112) return;
    try {
      const VIG = /vigorsol|air ?action/i;
      const prima = stato.imparati.length;
      stato.imparati = stato.imparati.filter(x => !(VIG.test(String(x.parole || '')) && x.cibo !== 'gomme'));
      if (stato.imparati.length !== prima) ricaricaInterprete();
      for (const v of stato.voci) {
        if (v.fisso || v.cibo === 'gomme' || !VIG.test((v.testo || '') + ' ' + (v.pezzo || ''))) continue;
        if (!/^(caramelle|cioccolato|cioccolato_latte)$/.test(v.cibo) && !(A.cibo(v.cibo) || {}).mio) continue;
        const x = A.analizza(v.testo || v.pezzo).voci.find(y => y.cibo === 'gomme' && y.g > 0);
        if (!x) continue;
        const nv = vocePronta(x, 0, v.gid, v.d, v.t || Date.now(), v.pasto, v.testo);
        Object.assign(v, { cibo: nv.cibo, nome: nv.nome, g: nv.g, k: nv.k, p: nv.p, c: nv.c, gr: nv.gr, fib: nv.fib, stima: nv.stima,
          come: nv.come, unita: nv.unita, n: nv.n, misura: nv.misura, dentro: nv.dentro, iv: A.VERSIONE });
        delete v.mano; delete v.scelto; delete v.toccata; delete v.confermato;
      }
    } catch (e) { /* se qualcosa non va, la voce la può correggere lui */ }
    stato.vigorsol1112 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 11/12/2026 alle 00:15, sua richiesta: «aggiungi che ho mangiato 300 grammi di questi qua, salva tu». Fino alle 4 è
  // ancora il 10/12: nello spuntino di mezzanotte del 10/12. Le voci che usano già la Vitalis (salvata dalla foto coi
  // numeri sbagliati) si rifanno coi valori giusti; se lui ha già segnato la Vitalis il 10 o l'11/12, non si aggiunge niente.
  (function vitalis300() {
    if (stato.vitalis300 || !stato.voci.length) { stato.vitalis300 = true; return; }
    try {
      const idsVitalis = new Set((stato.cibiMiei || []).filter(eVitalis).map(c => c.id));
      for (const v of stato.voci) if (idsVitalis.has(v.cibo) && v.g > 0) {
        const c = A.cibo(v.cibo);
        if (c) { const r = A.misura(c, v.g, 'g', 1, ''); Object.assign(v, { k: r.k, p: r.p, c: r.c, gr: r.gr, fib: r.fib, nome: c.n }); }
      }
      const gia = stato.voci.some(v => (v.d === '2026-12-10' || v.d === '2026-12-11') && (idsVitalis.has(v.cibo) || /vitalis/i.test((v.testo || '') + ' ' + (v.pezzo || ''))));
      const testo = '300 grammi di müesli croccante Vitalis miele e mandorle';
      const x = A.analizza(testo).voci.find(v => idsVitalis.has(v.cibo) && v.g > 0);
      if (!gia && x) stato.voci.push(vocePronta(x, 0, nuovoId(), '2026-12-10', new Date(2026, 11, 11, 0, 15).getTime(), 'mezzanotte', testo));
    } catch (e) { /* se qualcosa non va, la frase la può dire lui */ }
    stato.vitalis300 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 14/12/2026 sera, sua richiesta: dal 12 al 14/12 l'app non si apriva (vedi adattaTestate) e mi ha mandato i pasti da
  // aggiungere. Una volta sola, riga per riga come li ha scritti lui (letti insieme, «zuppa di legumi e verdure miste» si
  // mangiava le verdure). Un pasto in cui c'è già qualcosa (salvato da lui) si salta; se lo toglie, non torna.
  (function pasti1314() {
    if (stato.pasti1314 || !stato.voci.length) { stato.pasti1314 = true; return; }
    const PASTI_DA_AGGIUNGERE = [
      ['2026-12-13', 'cena', [2026, 11, 13, 20, 30], ['400 grammi di minestra con pastina, patate, cipolla, carota, aglio e fagioli']],
      ['2026-12-14', 'pranzo', [2026, 11, 14, 13, 0], ['270 grammi di lonza di maiale', '180 grammi di pasta al sugo', 'verdure miste con condimento']],
      ['2026-12-14', 'cena', [2026, 11, 14, 20, 30], ['260 grammi di bistecca di tonno', 'piatto abbondante di zuppa di legumi', 'verdure miste con condimento']],
      ['2026-12-14', 'mezzanotte', [2026, 11, 14, 23, 30], ['30 grammi di latte d\'avena']]
    ];
    for (const [giorno, pasto, ora, righe] of PASTI_DA_AGGIUNGERE) {
      try {
        if (stato.voci.some(v => v.d === giorno && v.pasto === pasto && !v.fisso)) continue;
        const t0 = new Date(...ora).getTime();
        righe.forEach((testo, r) => {
          const buone = A.analizza(testo).voci.filter(v => !v.sconosciuto && v.g > 0);
          const gid = nuovoId();
          buone.forEach((x, i) => stato.voci.push(vocePronta(x, i, gid, giorno, t0 + r * 60000, pasto, testo)));
        });
      } catch (e) { /* se qualcosa non va, il pasto lo può dire lui */ }
    }
    stato.pasti1314 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 15/12/2026, dalla sua copia: l'11/12 i «tortellini di carne» avevano anche una bistecca da 150 g, e i «biscotti dei morti»
  // del 12/12 erano frollini. Quelle due frasi si rileggono una volta; le voci toccate da lui restano.
  correggiUnaVolta('ripieni1512', new Set(['2026-12-11', '2026-12-12']), /tortellini di carne|biscotti dei morti/i, /^(tortellini|biscotti_morti)$/);
  // 15/12/2026, sua segnalazione: la torta salata di oggi era mezza torta tipica (500 g) PIÙ gli ingredienti a parte. «Quella
  // mezza torta salata probabilmente pesava intorno ai 400 grammi»: una voce sola da 400 g con le sue cose dentro. Le altre cose
  // della stessa frase restano.
  (function torta1512() {
    if (stato.torta1512) return;
    try {
      const gruppi = new Map();
      for (const v of stato.voci) if (v.gid && v.d === '2026-12-15' && !v.fisso && /tort[ae] (?:salat|rustic|pasqual|di verdur)|quiche|erbazzone/i.test(v.testo || '')) {
        if (!gruppi.has(v.gid)) gruppi.set(v.gid, []);
        gruppi.get(v.gid).push(v);
      }
      for (const [gid, voci] of gruppi) {
        if (voci.some(v => v.cibo === 'torta_salata' && v.dentro)) continue;
        const letta = A.analizza(voci[0].testo).voci.filter(x => !x.sconosciuto && x.g > 0);
        const torta = voci.find(v => v.cibo === 'torta_salata');
        let nuove = letta.filter(x => x.ricetta);
        if (!nuove.length && !torta) continue;
        let altre = letta.filter(x => !x.ricetta && x.cibo !== 'torta_salata');
        if (!nuove.length) {
          // la frase non dice chiaro cosa c'era dentro: valgono le voci senza quantità che erano finite accanto alla torta
          const dentro = voci.filter(v => v !== torta && v.come === 'porzione' && /^(verdura|latticini|uova|salumi)$/.test((A.cibo(v.cibo) || {}).cat) || v.cibo === 'pasta_sfoglia');
          const x = A.analizza('mezza torta salata ' + (dentro.length ? 'con dentro ' + dentro.map(v => A.cibo(v.cibo).s[0]).join(', ') : 'da 400 g')).voci[0];
          if (!x || x.cibo !== 'torta_salata') continue;
          nuove = [x];
          altre = altre.filter(y => !dentro.some(v => v.cibo === y.cibo));
        }
        if (nuove.length === 1 && nuove[0].cibo === 'torta_salata') {
          const x = A.ricalcola(nuove[0], 400);
          nuove = [Object.assign(x, { come: 'ricetta', ricetta: x.ricetta || 'torta salata', quota: 0.5, intero: { g: 800, k: x.k * 2, come: 'ricetta', n: 800, unita: null, misura: 1 } })];
        }
        const parti = new Set(nuove.flatMap(x => [x.cibo].concat((x.dentro || []).map(y => y.cibo))).concat('torta_salata', 'pasta_sfoglia'));
        const resta = altre.slice(), via = new Set();
        for (const v of voci) {
          const i = resta.findIndex(x => x.cibo === v.cibo);
          if (i >= 0) { resta.splice(i, 1); continue; }
          if (parti.has(v.cibo) || /^condimento_/.test(v.cibo) || (v.come === 'porzione' && !v.mano)) via.add(v.id);
        }
        const pasto = (torta || voci[0]).pasto, ora = voci[0].t || Date.now();
        const pronte = nuove.map((x, i) => Object.assign(vocePronta(x, i, gid, '2026-12-15', ora, pasto, voci[0].testo), { toccata: true, aggiornataNo: A.VERSIONE }));
        stato.voci = stato.voci.filter(v => !via.has(v.id)).concat(pronte);
      }
    } catch (e) { /* se qualcosa non va, la voce si corregge a mano */ }
    stato.torta1512 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 15/12/2026 sera, sua richiesta (il microfono gli si era piantato mentre la dettava): cena di oggi = 338 grammi di manzo, 350 di
  // crema di zucca, 100 di taralli e 180 di torta salata, «la stessa identica di oggi a pranzo». La torta è quella del pranzo
  // (stessi ingredienti dentro) scalata a 180 g; il resto si legge dalle frasi, una riga per volta. Se la cena di oggi ha già
  // qualcosa (l'ha segnata lui), non si aggiunge niente; se la toglie, non torna.
  (function cena1512() {
    if (stato.cena1512 || !stato.voci.length) { stato.cena1512 = true; return; }
    try {
      const giorno = '2026-12-15';
      if (!stato.voci.some(v => v.d === giorno && v.pasto === 'cena' && !v.fisso)) {
        const t0 = new Date(2026, 11, 15, 20, 30).getTime();
        const nuove = [];
        ['338 grammi di manzo', '350 grammi di crema di zucca', '100 grammi di taralli'].forEach((testo, r) => {
          const gid = nuovoId();
          A.analizza(testo).voci.filter(v => !v.sconosciuto && v.g > 0).forEach((x, i) => nuove.push(vocePronta(x, i, gid, giorno, t0 + r * 60000, 'cena', testo)));
        });
        const gid = nuovoId(), testo = '180 grammi di torta salata, la stessa del pranzo';
        const pranzo = stato.voci.find(v => v.d === giorno && v.pasto === 'pranzo' && v.cibo === 'torta_salata' && !v.fisso && v.g > 0)
          || stato.voci.find(v => v.d === giorno && v.cibo === 'torta_salata' && !v.fisso && v.g > 0);
        if (pranzo) {
          const q = ricalcolaVoce(pranzo, 180);
          const torta = Object.assign({}, q, { id: nuovoId() + 'x', gid, d: giorno, t: t0 + 3 * 60000, pasto: 'cena', testo, pezzo: '180 grammi di torta salata', iv: A.VERSIONE, toccata: true, aggiornataNo: A.VERSIONE });
          if (torta.intero && torta.intero.g) torta.quota = 180 / torta.intero.g;
          delete torta.confermato; delete torta.scelto; delete torta.mano;
          nuove.push(torta);
        } else {
          A.analizza('180 grammi di torta salata').voci.filter(v => !v.sconosciuto && v.g > 0).forEach((x, i) => nuove.push(vocePronta(x, i, gid, giorno, t0 + 3 * 60000, 'cena', testo)));
        }
        stato.voci.push(...nuove);
      }
    } catch (e) { /* se qualcosa non va, la cena la può dire lui */ }
    stato.cena1512 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 16/12/2026, sue richieste. Il pranzo «minestra con brodo di pollo, mezza cipolla, mezza carota» era la pastina in
  // brodo fatta a metà con sua madre: 150 g di pasta sono suoi. La barretta energetica della colazione (23 g di
  // carboidrati, 0 il resto) non l'aveva salvata: l'app la leggeva come barretta ai cereali più Red Bull. La tabella dei
  // biscotti alla mela era letta senza virgole (40 proteine, 4 carboidrati, 15 di fibra): si corregge il prodotto salvato
  // e quello che ne ha già segnato (dall'etichetta della foto: 383 kcal, 4 p, 64 c, 12 g, 1,5 fibra).
  (function giorno1612() {
    if (stato.giorno1612 || !stato.voci.length) { stato.giorno1612 = true; return; }
    try {
      const giorno = '2026-12-16';
      const detto = v => (v.testo || '') + ' ' + (v.pezzo || '');
      const metti = (pasto, ora, testo) => {
        const gid = nuovoId();
        A.analizza(testo).voci.filter(v => !v.sconosciuto && v.g > 0)
          .forEach((x, i) => stato.voci.push(vocePronta(x, i, gid, giorno, ora, pasto, testo)));
      };
      const giaGiusto = (cibo, prova) => stato.voci.some(v => v.d === giorno && v.cibo === cibo && prova(v));
      if (!giaGiusto('pastina_brodo_pollo', v => /150 g/.test(v.nome))) {
        const via = new Set(stato.voci.filter(v => v.d === giorno && !v.fisso && v.pasto === 'pranzo' && /minestr|brodo|pastina/i.test(detto(v))
          && /^(minestrone|brodo|cipolla|carote|pasta|pastina_brodo\w*)$/.test(v.cibo)));
        stato.voci = stato.voci.filter(v => !via.has(v));
        metti('pranzo', new Date(2026, 11, 16, 13, 10).getTime(), 'pastina in brodo di pollo con 150 grammi di pasta, mezza cipolla e mezza carota');
      }
      if (!giaGiusto('barretta_energetica', v => Math.abs(v.c - 23) < 0.5)) {
        const via = new Set(stato.voci.filter(v => v.d === giorno && !v.fisso && /barretta energetica/i.test(detto(v)) && /^(barretta|red_bull|barretta_energetica)$/.test(v.cibo)));
        stato.voci = stato.voci.filter(v => !via.has(v));
        metti('colazione', new Date(2026, 11, 16, 9, 55).getTime(), 'barretta energetica 23 grammi di carboidrati');
      }
      const r1 = x => Math.round(x * 10) / 10;
      let toccati = false;
      for (const c of stato.cibiMiei || []) {
        if (c.k !== 383 || !(c.p > 30 || c.c < 10 || c.fib >= 10 || c.g > 18)) continue;
        Object.assign(c, { p: 4, c: 64, g: 12, fib: 1.5 });
        toccati = true;
        for (const v of stato.voci) {
          if (v.cibo !== c.id || !(v.g > 0)) continue;
          const f = v.g / 100;
          Object.assign(v, { k: Math.round(383 * f), p: r1(4 * f), c: r1(64 * f), gr: r1(12 * f), fib: r1(1.5 * f) });
        }
      }
      if (toccati) ricaricaInterprete();
    } catch (e) { /* se qualcosa non va, le voci le può dire lui */ }
    stato.giorno1612 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 17/12/2026, sua richiesta: l'hamburger della cena del 16/12 era di coniglio, segnato di manzo perché «hamburger di coniglio»
  // contava un hamburger di manzo più un coniglio. Diventa hamburger di coniglio coi grammi che aveva messo lui; se non li
  // aveva detti, un pezzo pesa 100 g (etichette) invece dei 120 di quello di manzo. Anche la frase salvata dice coniglio.
  (function coniglio1612() {
    if (stato.coniglio1612 || !stato.voci.length) { stato.coniglio1612 = true; return; }
    try {
      const giorno = '2026-12-16';
      const diventa = { hamburger: 'hamburger_coniglio', hamburger_cotto: 'hamburger_coniglio_cotto', hamburger_panino: 'panino_hamburger_coniglio', cheeseburger: 'cheeseburger_coniglio' };
      const burger = stato.voci.filter(v => v.d === giorno && !v.fisso && diventa[v.cibo]);
      const cena = burger.filter(v => v.pasto === 'cena');
      const quali = cena.length ? cena : burger;
      if (!stato.voci.some(v => v.d === giorno && /hamburger_coniglio|cheeseburger_coniglio/.test(v.cibo))) for (const v of quali) {
        const prima = A.cibo(v.cibo), c = A.cibo(diventa[v.cibo]);
        if (!prima || !c) continue;
        const pezzo = x => (x.u && x.u.pezzo) || x.d;
        const g = v.mano || v.come === 'peso' || v.come === 'grammi' || !v.come ? v.g : Math.round(v.g * pezzo(c) / pezzo(prima));
        const m = A.misura(c, g, 'g', 1, '');
        const dillo = s => String(s || '').replace(/\b(hamburger|hamburgher|amburger|burger|svizzera)\b(?:\s+(?:di|del)\s+(?:manzo|bovino|carne(?:\s+di\s+manzo)?))?/i, '$1 di coniglio');
        const vecchia = v.testo;
        for (const x of stato.voci) if (x.gid === v.gid && x.testo === vecchia) x.testo = dillo(vecchia);
        Object.assign(v, { cibo: c.id, nome: c.n, g: m.g, k: m.k, p: m.p, c: m.c, gr: m.gr, fib: m.fib, stima: m.stima, pezzo: dillo(v.pezzo),
          dentro: null, toccata: true, aggiornataNo: A.VERSIONE, iv: A.VERSIONE });
        // se c'era anche il coniglio intero della stessa frase, era lo stesso hamburger
        stato.voci = stato.voci.filter(x => !(x.d === giorno && x.gid === v.gid && /^coniglio(_cotto)?$/.test(x.cibo)));
      }
    } catch (e) { /* se qualcosa non va, la voce la può correggere lui */ }
    stato.coniglio1612 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 17/12/2026 sera, sua richiesta: il minestrone con ceci, patate, cipolla, aglio e carote valeva come uno qualsiasi. Se
  // l'aveva già salvato si rilegge una volta, diviso fra quello che c'era dentro.
  correggiUnaVolta('minestrone1712', new Set(['2026-12-17']), /minestr|zupp|vellutat/i, /^$/);
  // 18/12/2026, sua regola: la pasta al forno si pesa già fatta, quindi i grammi detti sono il piatto intero. «450 g di pasta
  // al forno» erano contati come 450 g di pasta cruda (1.620 g di piatto, 3.069 kcal). Le voci di pasta al forno coi grammi
  // detti si rifanno una volta coi grammi del piatto (quelle che ha corretto lui a mano restano; se dice «cruda» resta com'è).
  (function pastaForno1812() {
    if (stato.pastaForno1812 || !stato.voci.length) { stato.pastaForno1812 = true; return; }
    try {
      const c = A.cibo('pasta_forno');
      for (const v of stato.voci) {
        if (!c || v.cibo !== 'pasta_forno' || v.fisso || v.mano || !(v.come === 'peso' || v.come === 'grammi')) continue;
        if (/\bcrud[aoie]|\bsecc[aoih]/i.test(v.testo || '')) continue;
        const m = String(v.pezzo || v.testo || '').match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grammi)\b/i);
        const detti = m ? parseFloat(m[1].replace(',', '.')) : 0;
        // solo se la voce era contata come pasta cruda (grammi del piatto = 3,6 volte i detti)
        if (!(detti > 0) || Math.abs(v.g - detti * c.d / 100) > 2) continue;
        const x = A.misura(c, detti, 'g', 1, '');
        Object.assign(v, { nome: c.n, g: x.g, k: x.k, p: x.p, c: x.c, gr: x.gr, fib: x.fib, stima: x.stima, dentro: null, iv: A.VERSIONE });
      }
    } catch (e) { /* se qualcosa non va, la voce la può correggere lui */ }
    stato.pastaForno1812 = true;
    scrivi(); riletture.clear(); aggiornate.clear();
  })();
  // 18/12/2026, sua segnalazione: «100 grammi di crespella al salmone» era una crêpe + 150 g di salmone fresco a parte. Le frasi
  // con crespelle o crepes salvate prima si rileggono una volta (la crespella col suo ripieno è un piatto solo); le voci che
  // ha corretto lui restano.
  correggiUnaVolta('crespelle1812', null, /crespell|\bcrepe|\bcrêpe/i, /^(crespella_|crepe$)/);
  // 21/12/2026, sua segnalazione: «650 grammi di pasta cotta al ragù» (pranzo) era pasta cotta in bianco + 100 g di ragù a parte.
  // Pesa il piatto già condito: le frasi salvate con pasta o riso COTTI e un condimento si rileggono una volta e diventano
  // il piatto solo (stesso peso detto). Le voci che ha corretto lui restano.
  correggiUnaVolta('pastaCotta2112', null,
    /\b(?:pasta|riso|spaghetti|penne|fusilli|rigatoni|tagliatelle|linguine|farfalle|maccheroni|bucatini|paccheri|orecchiette)\b[^.;]{0,14}\b(?:cott[aoie]|pront[aoie])\b/i,
    /^(pasta_|carbonara|amatriciana|gricia|cacio_pepe|riso_|risotto|orecchiette_|linguine_|bigoli_)|^riso_cotto$|^pasta_cotta$/);
  // 22/12/2026, sua richiesta: «avocado toast» è quello che ha scritto la mattina del 22/12 (2 fette di pane = 100 g, mezzo
  // avocado, 2 uova, 50 g di salmone affumicato, mezzo limone: 574 kcal), non una fetta di pane con l'avocado (294 kcal).
  // Le frasi salvate con «avocado toast» si rileggono una volta (le voci che ha corretto lui restano; le frasi dette con gli
  // ingredienti uno per uno erano già giuste).
  correggiUnaVolta('avocadoToast2212', null, /avocado ?toast|toast (?:con |all?'?\s?)?avocado/i, /^avocado_toast$/);
  // 24/12/2026 sera, sua richiesta: «Aggiorna tutte le voci vecchie sul telefono» (dopo i valori nuovi CREA/Ciqual di carni,
  // latte, formaggi, pesci). Una volta sola si fa da sé quello che farebbe «Aggiorna tutto» sulla carta, su tutte le frasi;
  // poi le voci che ha corretto lui (grammi, alimento scelto, confermate) tengono grammi e alimento ma prendono i valori di
  // adesso. Restano come sono i fissi, i valori detti da lui, i piatti coi pezzi dentro (pizza coi condimenti) e i suoi
  // prodotti. Parte da disegnaDaSistemare, quando le frasi sono già state rilette con calma: l'apertura non rallenta.
  // Il toast ha «Annulla» (e allora torna la carta, con la scelta a lui).
  function tuttoAggiornato2412(salta) {
    if (stato.tuttoAggiornato2412) return false;
    const prima = stato.voci.slice();
    let frasi = 0, voci = 0;
    try {
      for (const f of vociDaAggiornare(salta)) {
        const via = new Set(f.vecchie.map(x => x.id));
        const ora = f.v0.t || Date.now();
        const nuove = f.resto.map((x, i) => vocePronta(x, i, f.gid, f.v0.d, ora + 50 + i, f.pastoDi(x), f.v0.testo));
        stato.voci = stato.voci.filter(x => !via.has(x.id)).concat(nuove);
        frasi++;
      }
      const diverso = (a, b) => Math.abs((a || 0) - (b || 0)) >= 0.1;
      stato.voci = stato.voci.map(v => {
        if (v.fisso || v.detto || (v.dentro && v.dentro.length) || !(v.g > 0)) return v;
        const c = A.cibo(v.cibo);
        if (!c || c.mio) return v;
        const r = A.misura(c, v.g, 'g', 1, v.testo || '');
        if (!(r && r.k >= 0) || Math.abs(r.g - v.g) > 0.5) return v;
        if (Math.round(r.k) === Math.round(v.k || 0) && !diverso(r.p, v.p) && !diverso(r.c, v.c) && !diverso(r.gr, v.gr)) return v;
        voci++;
        return Object.assign({}, v, { k: r.k, p: r.p, c: r.c, gr: r.gr, fib: r.fib, stima: !!r.stima });
      });
    } catch (e) { stato.voci = prima; frasi = voci = 0; }
    stato.tuttoAggiornato2412 = true;
    if (!scrivi()) { stato.voci = prima; return false; }
    riletture.clear(); aggiornate.clear();
    if (!frasi && !voci) return false;
    const detto = [frasi ? (frasi === 1 ? 'una frase' : frasi + ' frasi') : '', voci ? (voci === 1 ? 'una voce' : voci + ' voci') + ' coi tuoi grammi' : ''];
    mostraToast('Aggiornate coi valori nuovi: ' + detto.filter(Boolean).join(' e '),
      'Annulla', () => { stato.voci = prima; scrivi(); riletture.clear(); aggiornate.clear(); disegnaOggi(); }, 15000);
    return true;
  }
  // </solo-francesco>
  function cartaAggiorna(box, salta) {
    const lista = vociDaAggiornare(salta);
    if (!lista.length) return false;
    const c = el('div', 'carta aggiorna');
    c.appendChild(el('h2', 'titolo-sez', 'Aggiorna le voci vecchie'));
    const tot = lista.reduce((s, f) => s + f.dopo.k - f.prima.k, 0);
    c.appendChild(el('p', 'confronto', lista.length + (lista.length === 1 ? ' frase salvata si legge' : ' frasi salvate si leggono') +
      ' meglio con gli alimenti di adesso (' + (tot >= 0 ? '+' : '−') + n0(Math.abs(tot)) + ' kcal in tutto). Le voci che hai corretto tu restano come sono.'));
    const det = el('details', 'come-adesso');
    det.appendChild(el('summary', '', 'Cosa cambia'));
    const scelte = new Set(lista);
    for (const f of lista) {
      const riga = el('label', 'riga-aggiorna');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = true;
      cb.addEventListener('change', () => { if (cb.checked) scelte.add(f); else scelte.delete(f); });
      riga.appendChild(cb);
      const tx = el('span', 'tx');
      tx.appendChild(el('b', '', nomeGiorno(f.v0.d) + ' · '));
      const nomi = xs => xs.map(x => (x.nome || (A.cibo(x.cibo) || {}).n || x.cibo) + ' ' + g1(x.g) + ' g').join(', ') || 'niente';
      tx.append(nomi(f.vecchie) + ' → ', el('b', '', nomi(f.resto)), ' (' + n0(f.prima.k) + ' → ' + n0(f.dopo.k) + ' kcal)');
      tx.appendChild(el('small', '', '«' + (f.v0.testo.length > 90 ? f.v0.testo.slice(0, 88) + '…' : f.v0.testo) + '»'));
      riga.appendChild(tx);
      det.appendChild(riga);
    }
    c.appendChild(det);
    const r = el('div', 'riga-tasti');
    r.appendChild(tasto('tasto-primario', 'Aggiorna tutto', () => aggiornaTutte([...scelte])));
    r.appendChild(tasto('tasto-secondario', 'Lascia così', () => {
      for (const f of lista) for (const x of f.vecchie) x.aggiornataNo = A.VERSIONE;
      scrivi(); aggiornate.clear(); disegnaOggi();
    }));
    c.appendChild(r);
    box.appendChild(c);
    return true;
  }
  // 15/12/2026: tutte le frasi salvate si rileggevano PRIMA di mostrare l'app, e ogni giorno erano di più. Ora l'app compare
  // subito, le frasi si rileggono dopo, a pezzetti di pochi millesimi di secondo, e la carta arriva alla fine.
  function frasiDaLeggere() {
    const gruppi = new Map();
    for (const v of stato.voci) {
      if (!v.gid || !v.testo) continue;
      if (!gruppi.has(v.gid)) gruppi.set(v.gid, { testo: v.testo, quote: {} });
      if (v.ricetta && v.quota) gruppi.get(v.gid).quote[v.ricetta] = v.quota;
    }
    return [...gruppi.values()].filter(f => !LETTURE.has(chiaveLettura(f.testo, f.quote)));
  }
  let timerLetture = null;
  function leggiConCalma(lista, attesa) {
    clearTimeout(timerLetture);
    timerLetture = setTimeout(() => {
      const t0 = performance.now();
      while (lista.length && performance.now() - t0 < 8) { const f = lista.pop(); leggiFrase(f.testo, f.quote); }
      if (lista.length) leggiConCalma(lista, 25); else disegnaDaSistemare();
    }, attesa);
  }
  function disegnaDaSistemare() {
    const box = $('daSistemare');
    box.textContent = '';
    if (avvioProtetto) { box.hidden = true; return; }
    const daLeggere = frasiDaLeggere();
    if (daLeggere.length > 2) { box.hidden = true; leggiConCalma(daLeggere, LETTURE.size ? 25 : 700); return; }
    // le frasi che vanno solo rilette le prende «Aggiorna le voci vecchie»; qui restano i doppioni e i giorni sbagliati,
    // che non compaiono anche nella carta dell'aggiornamento
    const lista = frasiDaSistemare().filter(f => f.doppione || f.spostare);
    // <solo-francesco>
    if (!stato.tuttoAggiornato2412 && tuttoAggiornato2412(new Set(lista.flatMap(f => f.doppione ? [f.gid, f.tiene[0].gid] : [f.gid])))) { disegnaOggi(); return; }
    // </solo-francesco>
    const c1 = cartaAggiorna(box, new Set(lista.flatMap(f => f.doppione ? [f.gid, f.tiene[0].gid] : [f.gid])));
    box.hidden = !lista.length && !c1;
    for (const f of lista.slice(0, 3)) {
      const c = el('div', 'carta');
      c.appendChild(el('h2', 'titolo-sez', 'Da sistemare'));
      const testo = f.voci[0].testo;
      c.appendChild(el('p', 'frase-vecchia', '«' + (testo.length > 120 ? testo.slice(0, 118) + '…' : testo) + '»'));
      if (f.doppione) {
        const p = el('p', 'confronto');
        p.append('Questa frase è salvata due volte: in ', el('b', '', doveE(f.voci[0])), ' (' + n0(f.prima.k) + ' kcal) e in ',
          el('b', '', doveE(f.tiene[0])), ' (' + n0(f.dopo.k) + ' kcal). Tengo la seconda e cancello la prima.');
        c.appendChild(p);
        const r = el('div', 'riga-tasti');
        r.appendChild(tasto('tasto-primario', 'Cancella il doppione', () => sistemaFrase(f)));
        r.appendChild(tasto('tasto-secondario', 'Lascia così', () => { f.voci.forEach(x => { x.rivista = true; }); scrivi(); disegnaOggi(); }));
        c.appendChild(r);
        box.appendChild(c);
        continue;
      }
      if (!f.spostare) {
        const p = el('p', 'confronto');
        p.append('Salvata in ', el('b', '', doveE(f.voci[0])), '.');
        c.appendChild(p);
      }
      if (f.spostare) {
        const p = el('p', 'confronto');
        p.append('È salvata in ', el('b', '', doveE(f.voci[0])), ', ma la frase parla di ',
          el('b', '', nomeGiorno(f.giusto).toLowerCase() + ' (' + dataCorta(f.giusto) + ')'), '.');
        c.appendChild(p);
      }
      if (f.cambia) {
        const p = el('p', 'confronto');
        p.append('Letta con l’interprete vecchio: ', el('b', '', n0(f.prima.k) + ' kcal'), ' in ' + f.voci.length + ' voci. Riletta adesso: ',
          el('b', '', n0(f.dopo.k) + ' kcal'), ' in ' + f.buone.length + ' voci, proteine ' + n0(f.dopo.p) + ' g.');
        c.appendChild(p);
        const det = el('details', 'come-adesso');
        det.appendChild(el('summary', '', 'Come la leggo adesso'));
        const ul = el('ul', 'voci');
        for (const x of f.buone) ul.appendChild(rigaVoce(Object.assign({}, x, { nome: NOME_PASTO_1[x.pasto || f.r.pasto || f.voci[0].pasto] + ' · ' + x.nome }), () => {}, 'anteprima'));
        det.appendChild(ul);
        c.appendChild(det);
        if (f.mano) c.appendChild(el('p', 'nota', 'Le correzioni che hai fatto a mano su questa frase si perdono: rifalle dopo, se servono.'));
      }
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-primario', f.cambia ? (f.spostare ? 'Rileggila e spostala' : 'Rileggila') : 'Spostala in ' + nomeGiorno(f.giusto).toLowerCase(), () => sistemaFrase(f)));
      r.appendChild(tasto('tasto-secondario', 'Lascia così', () => { f.voci.forEach(x => { x.rivista = true; }); scrivi(); disegnaOggi(); }));
      c.appendChild(r);
      box.appendChild(c);
    }
  }

  // 24/12/2026, «rendila più bella»: ogni voce ha l'icona del suo tipo di cibo e una barretta che dice da dove vengono le
  // calorie (proteine blu, carboidrati ambra, grassi oliva). L'icona viene dalla categoria della base dati e, per i cibi
  // più riconoscibili, dal nome (pizza, sushi, gamberi…).
  let catPerId = null;
  const ICONA_CAT = { cereali: '🌾', verdura: '🥦', snack: '🥨', piatti: '🍲', carne: '🥩', dolci: '🍰', integratori: '💊', pesce: '🐟',
    legumi: '🫘', condimenti: '🫒', secca: '🥜', salumi: '🥓', uova: '🥚', latticini: '🧀', frutta: '🍎', bevande: '🥤' };
  const ICONA_NOME = [
    [/^condimento_/, '🫒'], [/pizza|calzone|cobra_kebab/, '🍕'], [/hamburger|cheeseburger|burger|panino|big_mac|mc/, '🍔'],
    [/sushi|nigiri|uramaki|sashimi|onigiri|temaki|hosomaki/, '🍣'], [/ramen|pho|noodle|udon|soba|lamian/, '🍜'],
    [/gamber|scampi|mazzanc/, '🦐'], [/calamar|totan|seppi|moscardin/, '🦑'], [/polpo|polipo/, '🐙'], [/cozz|vongol|ostric|cannolicch|fasolar|capesant/, '🦪'],
    [/granchi|granseol/, '🦀'], [/aragost|astice/, '🦞'], [/^(pollo|tacchino|ali_|galletto|cappone|gallina|nuggets|fagiano|quaglia|faraona)/, '🍗'],
    [/^(pasta|spaghett|lasagn|gnocch|tortellin|ravioli|carbonara|amatriciana)/, '🍝'], [/^(riso|risotto|risi|congee)/, '🍚'],
    [/^(pane|pancarr|piadin|focacc|grissin|crackers|fette_bisc|toast)/, '🍞'], [/^(patat|pure)/, '🥔'], [/^(latte|bevanda|kefir|actimel)/, '🥛'],
    [/^yogurt|skyr|activia/, '🥛'], [/gelat/, '🍦'], [/^(caffe|cappuccin|espresso)/, '☕'], [/^(birra)/, '🍺'], [/^(vino|prosecco|spumante|champagne)/, '🍷'],
    [/^(whisky|gin|vodka|rum|negroni|grappa|amaro|spritz|baijiu)/, '🥃'], [/^(acqua)/, '💧'], [/^(banan)/, '🍌'], [/^(mela|mele)/, '🍎'], [/^(aranc|mandarin|clementin)/, '🍊'],
    [/^(fragol)/, '🍓'], [/^(uva)/, '🍇'], [/^(anguria|melone)/, '🍉'], [/^(avocado)/, '🥑'], [/^(pomodor)/, '🍅'], [/^(carot)/, '🥕'], [/^(cioccolat|nutella|bacio|gianduiott)/, '🍫'],
    [/^(cornett|brioche|croissant)/, '🥐'], [/^(biscott|cookie)/, '🍪'], [/^(torta|crostat|tiramisu|cheesecake)/, '🍰'], [/^(whey|proteine|caseine|eaa|creatina)/, '💪'],
    [/^(uovo|uova|frittat|albume|tuorlo|omelette)/, '🥚'], [/^(prosciutto|speck|bresaola|mortadella|salame|culatello|coppa\b|lardo|pancetta|guanciale|bacon)/, '🥓'],
  ];
  function iconaCibo(v) {
    if (v.sconosciuto) return '❔';
    const id = String(v.cibo || '');
    for (const [re, ic] of ICONA_NOME) if (re.test(id)) return ic;
    if (!catPerId) catPerId = new Map((self.CIBI || []).map(c => [c.id, c.cat]));
    const mio = !catPerId.has(id) && (stato.cibiMiei || []).find(c => c.id === id);
    return ICONA_CAT[catPerId.get(id) || (mio && mio.cat)] || '🍽️';
  }
  function barraMacro(p, c, g) {
    const kp = Math.max(0, p || 0) * 4, kc = Math.max(0, c || 0) * 4, kg = Math.max(0, g || 0) * 9, tot = kp + kc + kg;
    const b = el('span', 'voce-barra');
    if (!(tot > 0)) return b;
    for (const [k, cl] of [[kp, 'p'], [kc, 'c'], [kg, 'g']]) {
      if (k <= 0) continue;
      const s = el('span', 'vb-' + cl);
      s.style.width = (k / tot * 100).toFixed(1) + '%';
      b.appendChild(s);
    }
    return b;
  }
  function rigaVoce(v, alTocco, nuova) {
    const li = el('li', 'voce' + (v.sconosciuto ? ' ignota' : '') + (nuova ? ' nuova' : ''));
    const nome = el('span', 'voce-nome');
    nome.appendChild(el('span', 'voce-ic', iconaCibo(v)));
    nome.appendChild(document.createTextNode(v.sconosciuto ? 'Non lo conosco: «' + v.parole + '»' : v.nome));
    if (!v.sconosciuto && v.stima) nome.appendChild(el('span', 'stima', 'stima'));
    if (v.fisso) nome.appendChild(el('span', 'stima', 'fisso'));
    li.appendChild(nome);
    li.appendChild(el('span', 'voce-kcal', v.sconosciuto ? 'tocca' : n0(v.k) + ' kcal'));
    const dett = el('span', 'voce-dett');
    if (v.sconosciuto) dett.textContent = 'Toccalo per dirmi cos\'è: lo imparo.';
    else {
      dett.textContent = descriviQuanto(v) + ' · prot ' + g1(v.p) + ' · carb ' + g1(v.c) + ' · grassi ' + g1(v.gr);
      const da = v.pezzo !== undefined ? v.pezzo : (nuova === 'anteprima' ? v.testo : '');
      if (da) li.appendChild(el('span', 'voce-da', '«' + estratto(da, v) + '»'));
      // il minestrone diviso fra le cose che ha detto (17/12/2026): si vede quanto ne conta di ognuna
      if (v.dentro && v.dentro.length && /^(minestrone|zuppa|vellutata)/.test(v.cibo))
        li.appendChild(el('span', 'voce-dett voce-parti', v.dentro.map(x => x.nome.toLowerCase() + '\u00a0' + n0(x.g) + '\u00a0g').join(' · ')));
      if (v.incerto) { const f = el('span', 'forse', ' · hai detto «' + v.sentito + '»?'); dett.appendChild(f); }
    }
    li.appendChild(dett);
    if (!v.sconosciuto && v.k > 0) li.appendChild(barraMacro(v.p, v.c, v.gr));
    li.addEventListener('click', alTocco);
    return li;
  }
  // il pezzo di frase da cui viene una voce, corto: le parole attorno al nome del cibo («…delle olive per primo…»)
  function estratto(pezzo, v) {
    const s = String(pezzo || '').trim();
    if (s.length <= 48) return s;
    const piatta = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const parole = s.split(/\s+/), basse = parole.map(piatta);
    const cerca = piatta(v.paroleNome || v.nome || '').split(/\s+/).filter(w => w.length >= 3);
    let i = basse.findIndex(w => cerca.some(c => w.startsWith(c.slice(0, Math.max(3, c.length - 2)))));
    if (i < 0) i = 0;
    let da = i, a = i;
    // prima: fino a 4 parole (la quantità sta lì: «2 scoop di…»), dopo: fino a 3
    while (da > 0 && i - da < 4 && parole.slice(da - 1, a + 1).join(' ').length <= 44) da--;
    while (a < parole.length - 1 && a - i < 3 && parole.slice(da, a + 2).join(' ').length <= 48) a++;
    return (da > 0 ? '…' : '') + parole.slice(da, a + 1).join(' ') + (a < parole.length - 1 ? '…' : '');
  }
  // «2 scoop da 25 g = 50 g», «mezza porzione = 140 g», «1 pezzo = 120 g»: si vede da dove vengono i grammi
  function descriviQuanto(v) {
    if (v.quota && v.quota !== 1 && v.intero) return quotaTesto(v.quota) + ' di ' + g1(v.intero.g) + ' g → ' + g1(v.g) + ' g';
    const g = g1(v.g) + ' g';
    if (v.come === 'peso' || v.come === 'grammi' || v.come === 'ricetta' || !v.come) return g;
    const mis = v.misura && v.misura !== 1 ? v.misura : 1;
    if (v.come === 'porzione') return (mis === 0.5 ? 'mezza porzione' : mis !== 1 ? g1(mis) + ' porzioni' : '1 porzione') + ' = ' + g;
    const n = (v.n === null || v.n === undefined ? 1 : v.n) * mis;
    const u = v.come === 'pezzi' ? 'pezzo' : v.unita || v.come;
    const nomeU = n === 1 || n === 0.5 ? u : (PLURALI_UNITA[u] || u);
    const una = n > 0 ? v.g / n : 0;
    return (n === 0.5 ? 'mezzo ' + nomeU : g1(n) + ' ' + nomeU) + (n !== 1 && n !== 0.5 && una ? ' da ' + g1(una) + ' g' : '') + ' = ' + g;
  }
  const PLURALI_UNITA = { cucchiaio: 'cucchiai', cucchiaino: 'cucchiaini', tazza: 'tazze', tazzina: 'tazzine', bicchiere: 'bicchieri',
    fetta: 'fette', fettina: 'fettine', pezzo: 'pezzi', vasetto: 'vasetti', scatoletta: 'scatolette', misurino: 'misurini',
    manciata: 'manciate', piatto: 'piatti', porzione: 'porzioni', ciotola: 'ciotole', panino: 'panini', lattina: 'lattine',
    bottiglia: 'bottiglie', pallina: 'palline', biscotto: 'biscotti', quadratino: 'quadratini', etto: 'etti', litro: 'litri' };

  function disegnaPasti(voci) {
    const box = $('pasti');
    box.textContent = '';
    if (!voci.length) {
      box.appendChild(el('p', 'pasti-vuoti', giornoVisto === oggi() ? 'Niente segnato oggi. Scrivi o detta qui sopra.' : 'Niente segnato in questo giorno.'));
      return;
    }
    const recenti = new Set(ultimaRegistrazione ? ultimaRegistrazione.ids : []);
    for (const p of PASTI) {
      const qui = voci.filter(v => v.pasto === p).sort((a, b) => a.t - b.t);
      if (!qui.length) continue;
      const carta = el('section', 'carta pasto');
      const testa = el('div', 'pasto-testa');
      const tot = totali(qui);
      testa.appendChild(el('h3', '', NOMI_PASTI[p]));
      // 11/12/2026: a destra del nome, a sinistra delle kcal: proteine, carboidrati, grassi e grammi totali del pasto, in piccolo
      const macro = el('div', 'pasto-macro');
      macro.setAttribute('aria-label', 'Proteine ' + n0(tot.p) + ' grammi, carboidrati ' + n0(tot.c) + ', grassi ' + n0(tot.gr) + ', peso totale ' + n0(qui.reduce((s, v) => s + (v.g || 0), 0)) + ' grammi');
      for (const [cl, lettera, val] of [['p', 'P', tot.p], ['c', 'C', tot.c], ['g', 'G', tot.gr]]) {
        const m = el('span', 'pm pm-' + cl);
        m.appendChild(el('i', '', lettera));
        m.appendChild(document.createTextNode(n0(val)));
        macro.appendChild(m);
      }
      macro.appendChild(el('span', 'pm pm-peso', n0(qui.reduce((s, v) => s + (v.g || 0), 0)) + ' g'));
      testa.appendChild(macro);
      testa.appendChild(el('span', 'pasto-kcal', n0(tot.k) + ' kcal'));
      // cancellare tutto il pasto in un colpo (01/12/2026: la cena segnata tre volte, sbagliata e sovrapposta)
      const via = tasto('tasto-icona piccolo', '🗑', () => cancellaPasto(p, qui));
      via.setAttribute('aria-label', 'Cancella ' + NOMI_PASTI[p].toLowerCase());
      testa.appendChild(via);
      carta.appendChild(testa);
      const ul = el('ul', 'voci');
      for (const v of qui) ul.appendChild(rigaVoce(v, () => modificaVoce(v), recenti.has(v.id)));
      carta.appendChild(ul);
      box.appendChild(carta);
    }
    adattaTestate();
  }

  // 12/12/2026: sul telefono vero i caratteri sono più larghi e grammi e kcal si sovrapponevano. Se nome + macro + kcal + cestino
  // non stanno su una riga, le macro scendono su una seconda riga sotto il nome (mai sovrapposte). Si rimisura quando
  // arrivano i font, si torna su «Oggi» o si gira lo schermo.
  // 14/12/2026: QUESTA rimisura bloccava l'app sull'iPhone («Si è verificato ripetutamente un errore», dal 12 al 14/12).
  // Tolto «due» per misurare, la riga dello spuntino di mezzanotte allargava la pagina (588 px su 375); iOS allora allarga lo
  // schermo e manda «resize», che rimisurava, rimetteva «due», la pagina tornava stretta, altro «resize»… all'infinito.
  // Ora: la testata non può più allargare la pagina (overflow nascosto in stile.css), si rimisura solo quando si gira il
  // telefono (non a ogni «resize») e mai più di 6 volte in 2 secondi.
  let rimisure = [];
  function adattaTestate() {
    const testate = document.querySelectorAll('#pasti .pasto-testa');
    const ora = Date.now();
    rimisure = rimisure.filter(t => ora - t < 2000);
    if (avvioProtetto || rimisure.length >= 6) { testate.forEach(t => t.classList.add('due')); return; }
    rimisure.push(ora);
    for (const t of testate) {
      t.classList.remove('due');
      if (t.clientWidth && t.scrollWidth > t.clientWidth + 1) t.classList.add('due');
    }
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(adattaTestate);
  try { matchMedia('(orientation: portrait)').addEventListener('change', () => setTimeout(adattaTestate, 300)); } catch (e) { /* iOS vecchi: niente */ }

  function cancellaPasto(p, qui) {
    const nome = NOMI_PASTI[p].toLowerCase();
    apriFoglio('Cancellare ' + nome + '?', corpo => {
      corpo.appendChild(el('p', '', 'Tolgo ' + (qui.length === 1 ? 'la voce' : 'tutte le ' + qui.length + ' voci') + ' di ' + nome + ' di ' + nomeGiorno(giornoVisto).toLowerCase() + ' (' + n0(totali(qui).k) + ' kcal). Poi la riscrivi giusta.'));
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-secondario', 'Lascia', chiudiFoglio));
      r.appendChild(tasto('tasto-pericolo', 'Cancella ' + nome, () => {
        const prima = stato.voci.slice();
        const ids = new Set(qui.map(v => v.id));
        stato.voci = stato.voci.filter(v => !ids.has(v.id));
        if (!scrivi()) { stato.voci = prima; return; }
        chiudiFoglio(); disegnaOggi(); suonaGesto('elimina');
        mostraToast('Cancellata ' + nome, 'Annulla', () => { stato.voci = prima; scrivi(); disegnaOggi(); }, 10000);
      }));
      corpo.appendChild(r);
    });
  }

  // ================================================================ la frase e l'anteprima
  const campoFrase = $('frase');
  // la foto della confezione (05/12/2026): il tasto accanto al microfono
  document.body.appendChild(tastoFotoConfezione());
  $('fotoTasto').addEventListener('click', () => $('fotoConfezione').click());
  let anteprima = null;           // { voci, pasto, giorno, testo }
  let pastoScelto = null;         // scelto a mano nell'anteprima
  let giornoScelto = null;        // idem
  let ultimaRegistrazione = null; // { ids, quando } per «Annulla»
  let quoteScelte = {};           // { 'torta salata': 0.5 }: la parte di una ricetta scelta a mano

  function adattaAltezza() { campoFrase.style.height = 'auto'; campoFrase.style.height = Math.min(campoFrase.scrollHeight + 2, window.innerHeight * 0.4) + 'px'; }

  // «colazione solita», «il solito pranzo»: la registrazione che fa più spesso per quel pasto
  // 17/12/2026: «una mela e il solito caffè» diventava TUTTA la frase più ripetuta degli ultimi giorni, e la mela spariva. Vale
  // solo quando «solito» sta col nome di un pasto; quello che c'è attorno resta. «Il solito caffè» è un caffè.
  const SOLITO = /\b(?:(?:la|il|lo|i|gli|mia|mio)\s+)*(?:solit[oaie]\s+(colazione|pranzo|cena|spuntin[oi]|merenda)|(colazione|pranzo|cena|spuntin[oi]|merenda)\s+(?:di\s+sempre|solit[oaie]))/i;
  function sostituisciSolita(testo) {
    if (!/\bsolit[oaie]\b|di sempre\b/i.test(testo)) return testo;
    const m = SOLITO.exec(testo);
    if (m) {
      const nome = (m[1] || m[2]).toLowerCase(), pasto = /^(merenda|spuntin)/.test(nome) ? 'spuntino' : nome;
      const s = soliteSpese().filter(x => x.pasto === pasto)[0];
      return s ? testo.slice(0, m.index) + s.testo + testo.slice(m.index + m[0].length) : testo;
    }
    const senza = testo.replace(/\bsolit[oaie]\b/ig, ' ').replace(/\s+/g, ' ').trim();
    if (A.analizza(senza).voci.length) return senza;
    // «il solito»: la frase più ripetuta in quel momento della giornata
    const s = soliteSpese().filter(x => x.pasto === pastoDellOra())[0] || soliteSpese()[0];
    return s ? s.testo : testo;
  }

  function rileggi() {
    adattaAltezza();
    const testo = campoFrase.value.trim();
    if (!testo) { anteprima = null; $('anteprima').hidden = true; $('solite').hidden = !$('solite').children.length; return; }
    $('solite').hidden = true;
    // 15/12/2026 sera: dettando, la frase si rilegge a ogni parola e una frase tagliata a metà («…torta salata composta da»)
    // mandava in eccezione l'interprete in mezzo alla dettatura. Ora un errore di lettura non rompe mai la schermata: la
    // lettura salta (niente anteprima, niente Salva su una lettura vecchia), si riprova alla parola dopo, e resta annotato.
    let r;
    try {
      const vero = sostituisciSolita(testo);
      nuovoGiorno();
      r = A.analizza(vero, { quote: quoteScelte });
      r.__vero = vero;
    } catch (e) {
      annotaErrore('lettura', e, testo);
      anteprima = null; $('anteprima').hidden = true;
      return;
    }
    const vero = r.__vero;
    // le correzioni fatte a mano nell'anteprima restano se la frase non cambia gli alimenti
    const prima = anteprima;
    const ignote = [...new Set((r.avvisi || []).flatMap(a => a.ignote || []))];
    anteprima = { voci: r.voci, pasto: r.pasto, giorno: r.giorno, giornoDetto: r.giornoDetto, notte: !!r.notte, ricette: r.ricette || [], testo, solita: vero !== testo ? vero : null, ignote, saltati: r.saltati || [] };
    // (17/12/2026: prima solo se gli alimenti erano tanti quanti prima; correggere il pollo e poi dettare «e una mela» rimetteva
    // il pollo di prima, e una voce tolta dalla lista tornava)
    anteprima.voci.forEach(v => { if (!v.origine) v.origine = v.cibo || v.parole; });
    if (prima) {
      anteprima.tolte = (prima.tolte || []).slice();
      for (const x of anteprima.tolte) {
        const i = anteprima.voci.findIndex(v => v.origine === x.origine && v.testo === x.testo);
        if (i >= 0) anteprima.voci.splice(i, 1);
      }
      const usate = new Set(), uguali = prima.voci.length === r.voci.length;
      prima.voci.forEach((p, j) => {
        if (!p.toccata) return;
        let i = anteprima.voci.findIndex((v, k) => !usate.has(k) && v.origine === p.origine && v.testo === p.testo);
        if (i < 0 && uguali && anteprima.voci[j] && anteprima.voci[j].origine === p.origine && !usate.has(j)) i = j;
        if (i < 0) return;
        usate.add(i); anteprima.voci[i] = p;
      });
    }
    disegnaAnteprima();
  }
  function pastoFinale(v) { return pastoScelto || v.pasto || anteprima.pasto || pastoDellOra(); }
  function giornoFinale() {
    if (giornoScelto) return giornoScelto;
    // «stanotte» detto la mattina (dalle 4 alle 15) è la notte di ieri
    if (anteprima && anteprima.notte) return giornoDellaFrase(anteprima, Date.now());
    if (anteprima && (anteprima.giorno || anteprima.giornoDetto)) return piu(oggi(), anteprima.giorno || 0);
    return giornoVisto;
  }
  function disegnaAnteprima() {
    const box = $('anteprima');
    if (!anteprima) { box.hidden = true; return; }
    box.hidden = false;
    const voci = anteprima.voci;
    const pasti = new Set(voci.map(pastoFinale));
    $('sceltaPasto').textContent = (pasti.size > 1 ? 'Più pasti' : pastoBreve([...pasti][0] || pastoDellOra())) + ' ▾';
    const g = giornoFinale();
    $('sceltaGiorno').hidden = g === oggi();
    $('sceltaGiorno').textContent = nomeGiorno(g) + ' ▾';
    const ag = $('anteprimaGiorno');
    ag.textContent = '';
    ag.hidden = g === oggi();
    if (!ag.hidden) {
      const perche = giornoScelto ? 'l’hai scelto tu' : anteprima.giorno || anteprima.notte ? 'l’hai detto nella frase' : 'è il giorno che stai guardando';
      ag.append('📅 La salvo in ', el('b', '', nomeGiorno(g).toLowerCase() + ', ' + dataLunga(g)), ' (' + perche + ').');
      ag.appendChild(tasto('chip', 'Mettila in oggi', () => { giornoScelto = oggi(); disegnaAnteprima(); }));
    }
    const t = totali(voci.filter(v => !v.sconosciuto));
    $('anteprimaTotale').textContent = voci.length ? n0(t.k) + ' kcal · P ' + n0(t.p) : '';
    const ul = $('anteprimaVoci');
    ul.textContent = '';
    voci.forEach((v, i) => ul.appendChild(rigaVoce(v, () => (v.sconosciuto ? sconosciuto(i) : modificaAnteprima(i)), 'anteprima')));
    const ignote = voci.filter(v => v.sconosciuto).length;
    const avv = $('anteprimaAvviso');
    avv.hidden = !ignote && voci.length;
    if (!voci.length && (anteprima.saltati || []).length) avv.hidden = true;
    avv.textContent = !voci.length ? 'Non ho trovato alimenti in questa frase.' : ignote ? (ignote === 1 ? 'Una parte non la conosco: toccala, o salvo il resto.' : ignote + ' parti non le conosco: toccale, o salvo il resto.') : '';
    // parole che non ha capito, accanto agli alimenti trovati: prima sparivano in silenzio (le olive del 01/12/2026)
    const ig = $('anteprimaIgnote');
    ig.textContent = '';
    const saltati = anteprima.saltati || [];
    ig.hidden = !(anteprima.ignote && anteprima.ignote.length) && !saltati.length;
    // 02/12/2026: «ho saltato la colazione» si capisce e lo si dice (prima era un alimento sconosciuto)
    if (saltati.length) ig.appendChild(el('span', 'saltati', '⏭️ ' + saltati.map(p => (NOME_PASTO_1[p] || p) + (/^(pranzo|spuntino)$/.test(p) ? ' saltato' : ' saltata')).join(', ')));
    if (anteprima.ignote && anteprima.ignote.length) {
      ig.appendChild(el('span', '', 'Non ho capito:'));
      for (const w of anteprima.ignote) ig.appendChild(tasto('', '«' + w + '» ?', () => parolaIgnota(w)));
    }
    disegnaDubbi();
    disegnaRicette();
    $('salva').disabled = !voci.some(v => !v.sconosciuto);
    $('salva').textContent = 'Salva' + (g !== oggi() ? ' in ' + nomeGiorno(g).toLowerCase() : '') + (voci.some(v => !v.sconosciuto) ? ' · ' + n0(t.k) + ' kcal' : '');
  }
  campoFrase.addEventListener('input', () => { if (!campoFrase.value.trim()) { pastoScelto = null; giornoScelto = null; quoteScelte = {}; } rileggi(); });
  campoFrase.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); salva(); } });
  // con la tastiera aperta la barra in basso si nasconde (sull'iPhone finirebbe a metà schermo o sopra Salva)
  document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('textarea, input')) document.body.classList.add('scrive'); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || !document.activeElement.matches('textarea, input')) document.body.classList.remove('scrive'); }, 50));
  // 21/12/2026, sua segnalazione (screenshot delle 17:52): scorrendo, la barra Oggi/Peso/Profilo restava sospesa a metà
  // schermo, circa 320 pt sopra il fondo, cioè quanto è alta la tastiera dell'iPhone. È il guasto noto di Safari: dopo la
  // tastiera (anche solo toccata o dettata) la vista dei `fixed` resta quella ridotta e la barra non torna giù. Sul PC non
  // si riproduce. Quindi la barra si controlla da sola: misura dove sta rispetto al fondo dello schermo visibile e, se è
  // più su, prima scuote la pagina di un pixel, poi la rimette al suo posto a forza (translateY). Non agisce con la
  // tastiera aperta (la barra è nascosta) né con lo zoom a due dita.
  // 22/12/2026, sua segnalazione: «se premo sulla barra e vado verso l'alto, a volte succede ancora». Due cause possibili,
  // entrambe sistemate: (1) trascinando dalla barra la pagina parte (e rimbalza), quindi la barra ora non fa partire
  // nessuno scorrimento (touch-action: none + touchmove annullato; i tocchi normali restano); (2) il controllo qui sotto
  // misurava anche a pagina in movimento, o col dito ancora giù, e poteva «correggere» uno spostamento che era solo del
  // rimbalzo: ora misura solo a dito alzato, a pagina ferma e dentro i bordi, e agisce solo se la stessa misura esce due volte.
  (function barraInBasso() {
    const barra = document.querySelector('.schede');
    if (!barra) return;
    const vv = window.visualViewport;
    let spostamento = 0, pendente = 0, scossa = 0, dito = 0, mossa = 0, prima = null;
    function scarto() {
      const r = barra.getBoundingClientRect();
      const fondo = vv ? vv.offsetTop + vv.height : window.innerHeight;
      return fondo - r.bottom;
    }
    function ferma() {
      if (dito || Date.now() - mossa < 250) return false;
      const el = document.scrollingElement || document.documentElement, y = window.scrollY;
      return !(y < 0 || y > el.scrollHeight - window.innerHeight + 1);   // né rimbalzo in alto né in basso
    }
    function controlla(subito) {
      pendente = 0;
      if (document.hidden || document.body.classList.contains('scrive') || (vv && vv.scale > 1.02)) { prima = null; return; }
      if (!subito && !ferma()) { prima = null; programma(300); return; }
      const d = scarto();
      if (Math.abs(d) <= 2) { scossa = 0; prima = null; return; }
      // la stessa misura due volte di seguito, a distanza: una sola misura può essere presa a metà di un movimento
      if (!subito && (prima === null || Math.abs(prima - d) > 1)) { prima = d; programma(150); return; }
      prima = null;
      if (!scossa) {
        // primo tentativo: una scossa alla pagina, che spesso basta a far ricalcolare i `fixed`
        scossa = 1;
        const y = window.scrollY;
        window.scrollTo(0, y > 0 ? y - 1 : y + 1);
        window.scrollTo(0, y);
        programma(120);
        return;
      }
      spostamento += d;
      barra.style.transform = 'translateY(' + spostamento + 'px)';
      scossa = 0;
      programma(250);
    }
    function programma(ms) { if (!pendente) pendente = setTimeout(controlla, ms || 0); }
    function dopoUnPo() { for (const ms of [60, 300, 700, 1400]) setTimeout(controlla, ms); }
    // lo scorrimento e i tocchi: si annota quando, e si controlla a cose ferme
    window.addEventListener('scroll', () => { mossa = Date.now(); programma(300); }, { passive: true });
    if (vv) { vv.addEventListener('resize', dopoUnPo); vv.addEventListener('scroll', () => { mossa = Date.now(); programma(300); }, { passive: true }); }
    document.addEventListener('touchstart', () => { dito++; }, { passive: true });
    const alzato = () => { dito = 0; mossa = Date.now(); programma(400); };
    document.addEventListener('touchend', alzato, { passive: true });
    document.addEventListener('touchcancel', alzato, { passive: true });
    // trascinando dalla barra non parte la pagina (un tocco semplice funziona come prima)
    barra.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    document.addEventListener('focusout', dopoUnPo);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) dopoUnPo(); });
    window.addEventListener('pageshow', dopoUnPo);
    window.addEventListener('orientationchange', () => setTimeout(() => { spostamento = 0; barra.style.transform = ''; dopoUnPo(); }, 400));
    window.__barraInBasso = { controlla: () => controlla(true), controllaPrudente: () => controlla(false), scarto, stato: () => ({ dito, ferma: ferma(), spostamento }) };
  })();
  $('salva').addEventListener('click', salva);
  $('sceltaPasto').addEventListener('click', () => {
    apriFoglio('Quale pasto?', corpo => {
      const g = el('div', 'elenco-azioni');
      const attuale = anteprima ? new Set(anteprima.voci.map(pastoFinale)) : new Set();
      for (const p of PASTI) {
        const b = tasto('azione', '', () => { pastoScelto = p; chiudiFoglio(); disegnaAnteprima(); });
        b.appendChild(el('span', 'tx', pastoBreve(p)));
        b.setAttribute('aria-pressed', String(attuale.size === 1 && attuale.has(p)));
        g.appendChild(b);
      }
      corpo.appendChild(g);
    });
  });
  $('sceltaGiorno').addEventListener('click', () => {
    apriFoglio('Quale giorno?', corpo => {
      const g = el('div', 'elenco-azioni');
      for (let i = 0; i < 7; i++) {
        const d = piu(oggi(), -i);
        const b = tasto('azione', '', () => { giornoScelto = d; chiudiFoglio(); disegnaAnteprima(); });
        b.appendChild(el('span', 'tx', nomeGiorno(d) + (i > 1 ? '' : ' · ' + dataCorta(d))));
        b.setAttribute('aria-pressed', String(giornoFinale() === d));
        g.appendChild(b);
      }
      corpo.appendChild(g);
    });
  });

  // ---- le ricette dette («mezza torta salata fatta con…», 01/12/2026): quanta ne conto, e si cambia con un tocco
  const QUOTE = [[1, 'tutta'], [0.75, 'tre quarti'], [2 / 3, 'due terzi'], [0.5, 'metà'], [1 / 3, 'un terzo'], [0.25, 'un quarto'], [1 / 6, 'un sesto'], [0.125, 'un ottavo']];
  function quotaTesto(q) {
    const x = QUOTE.find(([v]) => Math.abs(v - q) < 0.004);
    return x ? x[1] : n0(q * 100) + '%';
  }
  function disegnaRicette() {
    const box = $('anteprimaRicette');
    box.textContent = '';
    const lista = (anteprima && anteprima.ricette) || [];
    box.hidden = !lista.length;
    for (const r of lista) {
      const riga = el('div', 'ricetta');
      const p = el('p');
      const nome = r.nome.replace(/^./, c => c.toUpperCase());
      if (r.composta) {
        const tonda = QUOTE.some(([v]) => Math.abs(v - r.q) < 0.004);
        p.append('🥧 ', el('b', '', nome), ': quello che hai detto è dentro la torta, non a parte. Conto ', el('b', '', (tonda ? quotaTesto(r.q) + ', ' : '') + n0(r.g) + ' g'), ' su ' + n0(r.tutta) + '.');
      } else if (r.intera && quoteScelte[r.nome] === undefined) p.append('🥧 ', el('b', '', nome), ': ho contato la torta intera, con tutti gli ingredienti. Se ne hai mangiata una parte, toccala:');
      else {
        p.append('🥧 ', el('b', '', nome), ': conto ', el('b', '', quotaTesto(r.q)), ' di ogni ingrediente');
        if (r.fette && r.tot) p.append(' (' + r.fette + (r.fette === 1 ? ' fetta' : ' fette') + ' su ' + r.tot + ')');
        p.append(r.assunto ? '. Non hai detto di quante fette era: ho pensato 8.' : '.');
      }
      riga.appendChild(p);
      const s = el('div', 'scelte');
      const scegli = q => { quoteScelte[r.nome] = q; rileggi(); };
      for (const [q, nomeQ] of QUOTE.filter(([v]) => [1, 0.5, 1 / 3, 0.25].some(x => Math.abs(x - v) < 0.004))) {
        const b = tasto('chip', nomeQ.replace(/^./, c => c.toUpperCase()), () => scegli(q));
        b.setAttribute('aria-pressed', String(Math.abs(q - r.q) < 0.004));
        s.appendChild(b);
      }
      if (r.fette) for (const n of [6, 8, 10, 12]) if (n >= r.fette) {
        const b = tasto('chip', 'Era di ' + n + ' fette', () => scegli(Math.min(1, r.fette / n)));
        b.setAttribute('aria-pressed', String(r.tot === n));
        s.appendChild(b);
      }
      riga.appendChild(s);
      box.appendChild(riga);
    }
  }

  // ---- i dubbi: «200 di pollo» (letto come 200 grammi: a pezzi sarebbero 30 kg) o «20 banane» (2,4 kg). Lui ha detto
  // che un numero da solo vuol dire quanti, e che quando l'app non è sicura deve chiederlo prima di salvare.
  const dubbiAperti = () => anteprima ? anteprima.voci.map((v, i) => [v, i]).filter(([v]) => v.dubbio && !v.confermato && !v.sconosciuto) : [];
  function scelteDubbio(v, i, dopo) {
    const d = v.dubbio, quanti = v.n;
    const nome = v.nome.toLowerCase();
    const riga = el('div', 'dubbio');
    const testo = d.grammi !== undefined
      ? ['«' + quanti + ' ' + (v.paroleNome || nome) + '»: li conto come ', el('b', '', quanti + ' pezzi = ' + n0(v.g) + ' g'), '. Giusto?']
      : ['«' + quanti + '» di ' + nome + ': li conto come ', el('b', '', quanti + ' grammi'), ' (non hai detto «grammi»). Giusto?'];
    const p = el('p'); p.append('❓ ', ...testo); riga.appendChild(p);
    const r = el('div', 'scelte');
    const conferma = () => { v.confermato = true; v.toccata = true; dopo(); };
    const cambia = (grammi, come) => {
      const q = v.quota || 1;
      const nuovo = Object.assign(ricalcolaVoce(v, grammi * q), { come, n: come === 'pezzi' ? quanti : grammi, unita: null, dubbio: null, confermato: true, toccata: true, origine: v.origine, pasto: v.pasto });
      if (v.intero) nuovo.intero = Object.assign({}, v.intero, { g: grammi, come, n: come === 'pezzi' ? quanti : grammi, unita: null, misura: 1 });
      anteprima.voci[i] = nuovo; dopo();
    };
    if (d.grammi !== undefined) {
      r.appendChild(tasto('chip', 'Sì, ' + quanti + ' pezzi', conferma));
      r.appendChild(tasto('chip', 'No, ' + quanti + ' grammi', () => cambia(quanti, 'grammi')));
    } else {
      r.appendChild(tasto('chip', 'Sì, ' + quanti + ' g', conferma));
      if (d.pezzi) r.appendChild(tasto('chip', 'No, ' + quanti + ' pezzi (' + n0(d.pezzi) + ' g)', () => cambia(d.pezzi, 'pezzi')));
    }
    r.appendChild(tasto('chip', 'Altro…', () => modificaAnteprima(i)));
    riga.appendChild(r);
    return riga;
  }
  function disegnaDubbi() {
    const box = $('anteprimaDubbi');
    box.textContent = '';
    const aperti = dubbiAperti();
    box.hidden = !aperti.length;
    for (const [v, i] of aperti) box.appendChild(scelteDubbio(v, i, () => disegnaAnteprima()));
  }
  // Salva con un dubbio aperto: prima la domanda, poi salva da solo quando ha risposto a tutto
  function chiediDubbi() {
    apriFoglio('Prima di salvare', corpo => {
      const lista = el('div', 'dubbi');
      corpo.appendChild(lista);
      const giro = () => {
        lista.textContent = '';
        const aperti = dubbiAperti();
        if (!aperti.length) { chiudiFoglio(); disegnaAnteprima(); salva(); return; }
        for (const [v, i] of aperti) lista.appendChild(scelteDubbio(v, i, giro));
      };
      giro();
    });
  }

  function vocePronta(v, i, gid, giorno, ora, pasto, testo) {
    return {
      id: nuovoId() + i, gid, d: giorno, t: ora + i, pasto, cibo: v.cibo, nome: v.nome, g: v.g, k: v.k, p: v.p, c: v.c,
      gr: v.gr, fib: v.fib, stima: !!v.stima, come: v.come, unita: v.unita, n: v.n, misura: v.misura, testo,
      pezzo: v.testo || '', iv: A.VERSIONE,
      ricetta: v.ricetta || null, quota: v.ricetta ? v.quota : null, intero: v.ricetta && v.intero ? v.intero : null,
      dentro: v.dentro && v.dentro.length ? v.dentro : null, detto: v.detto || undefined
    };
  }
  function salva() {
    if (!anteprima) return;
    nuovoGiorno();
    const buone = anteprima.voci.filter(v => !v.sconosciuto && v.g > 0);
    if (!buone.length) { if (anteprima.voci.length) mostraToast('Dimmi prima cos\'è la parte che non conosco'); return; }
    if (dubbiAperti().length) { campoFrase.blur(); chiediDubbi(); return; }
    const giorno = giornoFinale();
    const gid = nuovoId(), ora = Date.now();
    const nuove = buone.map((v, i) => vocePronta(v, i, gid, giorno, ora, pastoFinale(v), anteprima.solita || anteprima.testo));
    const primaDiTutto = stato.voci.slice();
    // un fisso di quel giorno detto anche nella frase («oggi 3 scoop di whey»): vale quello detto, il fisso esce
    const detti = new Set(nuove.map(v => v.cibo));
    const fissiVia = stato.voci.filter(v => v.fisso && v.d === giorno && detti.has(v.cibo));
    if (fissiVia.length) stato.voci = stato.voci.filter(v => !fissiVia.includes(v));
    const primaDelPasto = totali(vociDel(giorno));
    stato.voci.push(...nuove);
    if (!scrivi()) { stato.voci = primaDiTutto; return; }
    fissiDelGiornoSaltato(giorno);
    const ap = appenaPresi(primaDelPasto, totali(vociDel(giorno)), obiettiviDel(giorno));
    suonaGesto(ap.quali.length ? 'obiettivo' : suonoSalva());
    ultimaRegistrazione = { ids: nuove.map(v => v.id), quando: ora };
    const tot = totali(nuove);
    campoFrase.value = '';
    anteprima = null; pastoScelto = null; giornoScelto = null; quoteScelte = {};
    rileggi();
    if (giornoVisto !== giorno) giornoVisto = giorno;
    disegnaOggi();
    campoFrase.blur();
    if (ap.quali.length) festa(ap);
    const evviva = fraseFesta(ap);
    mostraToast((evviva ? evviva + ' · ' : 'Segnato: ') + n0(tot.k) + ' kcal' + (evviva ? '' : ' · P ' + n0(tot.p)) + (giorno !== oggi() ? ' (' + nomeGiorno(giorno).toLowerCase() + ')' : '') +
      (fissiVia.length ? ' · al posto del fisso' : ''), 'Annulla', () => {
      const via = new Set(nuove.map(v => v.id));
      stato.voci = stato.voci.filter(v => !via.has(v.id)).concat(fissiVia);
      scrivi(); disegnaOggi(); mostraToast('Annullato');
    }, 7000);
  }

  // ================================================================ i fissi di ogni giorno (02/12/2026)
  // Sua idea: «come in Che Conti Devastanti ci sono i movimenti fissi, le cose che mangio fisse ogni giorno, così senza
  // che li aggiorno ogni volta» (gli integratori). Ogni giorno, la prima volta che l'app è
  // aperta (o a mezzanotte, se è aperta), entrano da sole in oggi; si tolgono come le altre voci e quel giorno non
  // tornano. Se in una frase li dice lui, vale quello che ha detto: il fisso di quel giorno esce (salva()). Un fisso che
  // nel giorno c'è già detto a voce non entra. Si scrivono in Profilo → Fissi di ogni giorno, come una frase.
  function mettiFissi(giorno, soloQuesti) {
    const lista = soloQuesti || stato.fissi || [];
    if (!lista.length) return 0;
    stato.fissiFatti = stato.fissiFatti || {};
    if (!soloQuesti && stato.fissiFatti[giorno]) return 0;
    const gia = new Set(stato.voci.filter(v => v.d === giorno).map(v => v.cibo));
    const ora = Date.now();
    let n = 0;
    lista.forEach((f, i) => {
      const c = A.cibo(f.cibo);
      if (!c || gia.has(c.id)) return;
      const r = A.misura(c, f.g, 'g', 1, '');
      stato.voci.push({ id: nuovoId() + 'f' + i, gid: 'fissi-' + giorno, d: giorno, t: ora + i, pasto: f.pasto || 'spuntino', cibo: c.id,
        nome: c.n, g: r.g, k: r.k, p: r.p, c: r.c, gr: r.gr, fib: r.fib, stima: !!r.stima, come: 'peso', unita: null, n: r.g,
        misura: 1, testo: '', pezzo: '', iv: A.VERSIONE, fisso: true });
      n++;
    });
    stato.fissiFatti[giorno] = true;
    for (const d of Object.keys(stato.fissiFatti)) if (d < piu(oggi(), -20)) delete stato.fissiFatti[d];
    scrivi();
    return n;
  }
  // 17/12/2026: un giorno in cui l'app non si è mai aperta non aveva i fissi, e segnandolo il giorno dopo mancavano whey e
  // creatina. Ora entrano con la prima cosa segnata in quel giorno (solo dopo il primo giorno coi fissi, entro due settimane).
  function fissiDelGiornoSaltato(giorno) {
    const fatti = Object.keys(stato.fissiFatti || {}).sort();
    if (giorno >= oggi() || giorno < piu(oggi(), -14) || !fatti.length || giorno < fatti[0] || stato.fissiFatti[giorno]) return;
    mettiFissi(giorno);
  }
  function disegnaFissi() {
    const box = $('fissi');
    if (!box) return;
    box.textContent = '';
    const ul = el('ul', 'lista-semplice');
    const fissi = stato.fissi || [];
    if (!fissi.length) ul.appendChild(el('li', 'nota', 'Nessuno.'));
    fissi.forEach((f, i) => {
      const c = A.cibo(f.cibo);
      const li = el('li');
      const r = c ? A.misura(c, f.g, 'g', 1, '') : null;
      li.appendChild(el('span', '', (c ? c.n : f.cibo) + ' · ' + g1(f.g) + ' g' + (r ? ' · ' + n0(r.k) + ' kcal · P ' + g1(r.p) : '') + ' · ' + (NOME_PASTO_1[f.pasto] || 'Spuntino').toLowerCase()));
      li.appendChild(tasto('', '✕', () => togliDalProfilo('fissi', () => stato.fissi.splice(i, 1), 'Tolto dai fissi (le voci già segnate restano)')));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    box.appendChild(tasto('tasto-secondario', '➕ Aggiungi un fisso', nuovoFisso));
  }
  function nuovoFisso() {
    apriFoglio('Fisso di ogni giorno', corpo => {
      const campo = el('textarea', 'campo-fisso');
      campo.rows = 2;
      campo.placeholder = 'Cosa prendi ogni giorno';
      corpo.appendChild(campo);
      const prova = el('ul', 'voci');
      corpo.appendChild(prova);
      let pasto = 'spuntino', letti = [];
      const scelte = el('div', 'scelte');
      const disegnaScelte = () => {
        scelte.textContent = '';
        for (const p of A.PASTI) {
          const b = tasto('', pastoBreve(p), () => { pasto = p; disegnaScelte(); });
          b.setAttribute('aria-pressed', String(p === pasto));
          scelte.appendChild(b);
        }
      };
      disegnaScelte();
      corpo.appendChild(el('div', 'sottotitolo', 'In quale pasto'));
      corpo.appendChild(scelte);
      const leggi = () => {
        const r = A.analizza(campo.value);
        letti = r.voci.filter(v => !v.sconosciuto && v.g > 0);
        if (r.pasto) { pasto = r.pasto; disegnaScelte(); }
        prova.textContent = '';
        for (const v of r.voci) prova.appendChild(rigaVoce(v, () => {}, 'anteprima'));
      };
      campo.addEventListener('input', leggi);
      const riga = el('div', 'riga-tasti');
      riga.appendChild(tasto('tasto-secondario', 'Lascia', chiudiFoglio));
      riga.appendChild(tasto('tasto-primario', 'Aggiungi', () => {
        leggi();
        if (!letti.length) { mostraToast('Non ho trovato alimenti: scrivilo come una frase'); return; }
        const nuovi = letti.map(v => ({ cibo: v.cibo, g: v.g, pasto, frase: campo.value.trim() }));
        stato.fissi = (stato.fissi || []).filter(f => !nuovi.some(n => n.cibo === f.cibo)).concat(nuovi);
        // da oggi: se i fissi di oggi sono già entrati, questi si aggiungono adesso
        const n = stato.fissiFatti && stato.fissiFatti[oggi()] ? mettiFissi(oggi(), nuovi) : mettiFissi(oggi());
        scrivi();
        chiudiFoglio(); disegnaProfilo(); disegnaOggi(); suonaGesto(suonoSalva());
        mostraToast(nuovi.length === 1 ? 'Fisso aggiunto' + (n ? ', anche in oggi' : '') : nuovi.length + ' fissi aggiunti' + (n ? ', anche in oggi' : ''));
      }));
      corpo.appendChild(riga);
      setTimeout(() => campo.focus(), 50);
    });
  }

  // ================================================================ «le solite»: le frasi ripetute, a un tocco
  function soliteSpese() {
    const dal = piu(oggi(), -45);
    const conta = new Map();
    const visti = new Set();
    for (const v of stato.voci) {
      if (v.d < dal || !v.gid || visti.has(v.gid)) continue;
      visti.add(v.gid);
      const chiaveT = A.norm(v.testo || '');
      if (!chiaveT) continue;
      const r = conta.get(chiaveT) || { testo: v.testo, volte: 0, ultima: 0, pasto: v.pasto, k: 0, gid: v.gid };
      r.volte++;
      if (v.t > r.ultima) { r.ultima = v.t; r.testo = v.testo; r.pasto = v.pasto; r.gid = v.gid; }
      conta.set(chiaveT, r);
    }
    const scelte = [...conta.values()].filter(r => r.volte >= 2).sort((a, b) => b.volte - a.volte || b.ultima - a.ultima).slice(0, 6);
    for (const r of scelte) r.k = totali(stato.voci.filter(x => x.gid === r.gid)).k;
    return scelte;
  }
  function disegnaSolite() {
    const box = $('solite');
    box.textContent = '';
    const s = soliteSpese();
    for (const r of s) {
      const b = tasto('solita', '', () => { campoFrase.value = r.testo; rileggi(); });
      b.appendChild(el('b', '', NOME_PASTO_1[r.pasto] + ' · ' + n0(r.k) + ' kcal'));
      b.appendChild(el('span', '', r.testo));
      box.appendChild(b);
    }
    box.hidden = !s.length || !!campoFrase.value.trim();
  }

  // ================================================================ correggere una voce (anteprima o già salvata)
  // impara la porzione: se aveva usato una porzione o un'unità e lui cambia i grammi, la prossima volta usa i suoi
  // l'ultima porzione imparata, per «Solo stavolta» (02/12/2026: il risotto avanzato era meno di mezza porzione,
  // ma non per questo la sua porzione di risotto è più piccola)
  let ultimaImparata = null;
  function toastImparata(frase, prefisso) {
    const u = ultimaImparata;
    mostraToast((prefisso ? prefisso + ' · ' : '') + 'Imparato: ' + frase, 'Solo stavolta', () => {
      if (!u) return;
      if (u.prima === undefined) delete stato.porzioni[u.chiave]; else stato.porzioni[u.chiave] = u.prima;
      scrivi(); ricaricaInterprete();
      mostraToast('Va bene: corretta solo questa volta');
    }, 8000);
  }
  function imparaPorzione(v, grammi) {
    if (!v.cibo || !(grammi > 0)) return null;
    if (v.quota && v.quota !== 1) return null;   // una parte di una ricetta non dice niente sulla porzione
    if (v.dentro && v.dentro.length) return null;   // la pizza coi condimenti (05/12/2026) non è la porzione della margherita
    const mis = v.misura || 1;
    let chiaveP = null, valore = null, frase = '';
    if (v.come === 'porzione') { chiaveP = v.cibo; valore = grammi / mis / (v.n || 1); frase = 'la tua porzione di ' + v.nome.toLowerCase(); }
    else if (v.come === 'pezzi') { chiaveP = v.cibo + '|pezzo'; valore = grammi / mis / (v.n || 1); frase = 'un pezzo di ' + v.nome.toLowerCase(); }
    else if (v.unita && !['peso', 'grammi', 'ricetta'].includes(v.come)) { chiaveP = v.cibo + '|' + v.unita; valore = grammi / mis / (v.n || 1); frase = '«' + v.unita + '» di ' + v.nome.toLowerCase(); }
    if (!chiaveP) return null;
    ultimaImparata = { chiave: chiaveP, prima: stato.porzioni[chiaveP] };
    stato.porzioni[chiaveP] = valore < 20 ? Math.round(valore * 10) / 10 : Math.round(valore);   // 3,4 g di creatina non sono 3
    ricaricaInterprete();
    return frase + ' = ' + g1(stato.porzioni[chiaveP]) + ' g';
  }
  function ricalcolaVoce(v, grammi) {
    const c = A.cibo(v.cibo);
    if (c) {
      const r = A.ricalcola(v, grammi);
      return Object.assign({}, v, { g: r.g, k: r.k, p: r.p, c: r.c, gr: r.gr, fib: r.fib }, r.dentro ? { dentro: r.dentro } : {});
    }
    const f = v.g ? grammi / v.g : 0;   // un alimento non più nella base (cancellato): si scala
    const r1 = x => Math.round((x || 0) * f * 10) / 10;
    return Object.assign({}, v, { g: grammi, k: Math.round((v.k || 0) * f), p: r1(v.p), c: r1(v.c), gr: r1(v.gr), fib: r1(v.fib) });
  }

  function foglioGrammi(corpo, v, alSalvare, extra) {
    if (v.dentro && v.dentro.length && v.g > 0) {
      // la pizza coi condimenti (05/12/2026): i valori della voce intera e le parti
      const f = 100 / v.g;
      corpo.appendChild(el('p', 'nota', 'Valori stimati · per 100 g: ' + n0(v.k * f) + ' kcal · prot ' + g1(v.p * f) + ' · carb ' + g1(v.c * f) + ' · grassi ' + g1(v.gr * f)));
      corpo.appendChild(el('p', 'nota', 'Dentro: ' + v.dentro.map(x => x.nome.toLowerCase() + ' ' + g1(x.g) + ' g (' + n0(x.k) + ' kcal, prot ' + g1(x.p || 0) + ')').join(', ') + '. Cambiando i grammi cambia tutto in proporzione.'));
    } else if (v.detto && v.g > 0) {
      const f = 100 / v.g;   // i valori li ha detti lui nella frase (16/12/2026): non quelli dell'app
      corpo.appendChild(el('p', 'nota', 'Valori detti da te · per 100 g: ' + n0(v.k * f) + ' kcal · prot ' + g1(v.p * f) + ' · carb ' + g1(v.c * f) + ' · grassi ' + g1(v.gr * f)));
    } else corpo.appendChild(el('p', 'nota', daDove(v.cibo) + ' · per 100 g: ' + valori100(v.cibo)));
    const riga = el('div', 'grammi');
    const meno = tasto('', '−'), campo = el('input'), piuB = tasto('', '+');
    campo.inputMode = 'decimal'; campo.value = g1(v.g); campo.id = 'campoGrammi'; campo.setAttribute('aria-label', 'Grammi');
    const passo = () => (numIt(campo.value) || 0) >= 100 ? 10 : 5;
    meno.addEventListener('click', () => { campo.value = g1(Math.max(0, (numIt(campo.value) || 0) - passo())); aggiorna(); });
    piuB.addEventListener('click', () => { campo.value = g1((numIt(campo.value) || 0) + passo()); aggiorna(); });
    riga.append(meno, campo, piuB);
    corpo.appendChild(riga);
    const nota = el('p', 'grammi-nota');
    corpo.appendChild(nota);
    const aggiorna = () => {
      const g = numIt(campo.value);
      if (!(g >= 0)) { nota.textContent = 'Scrivi i grammi'; return; }
      const r = ricalcolaVoce(v, g);
      nota.textContent = 'grammi · ' + n0(r.k) + ' kcal · prot ' + g1(r.p) + ' · carb ' + g1(r.c) + ' · grassi ' + g1(r.gr);
    };
    campo.addEventListener('input', aggiorna);
    aggiorna();
    if (extra) extra(corpo);
    const r = el('div', 'riga-tasti');
    r.appendChild(tasto('tasto-primario', 'Fatto', () => {
      const g = numIt(campo.value);
      if (!(g > 0)) { mostraToast('Scrivi quanti grammi'); return; }
      alSalvare(g);
    }));
    corpo.appendChild(r);
  }
  // 17/12/2026: prima c'era scritto «Valori USDA» anche sui prodotti con l'etichetta. Adesso la fonte vera, con la nota
  // («51 etichette», «senza pelle», «valori del fagiano»…)
  function daDove(id) {
    const c = A.cibo(id);
    if (!c) return 'Alimento tolto';
    const f = String(c.f || 'tuo');
    const fonte = /^USDA/.test(f) ? 'Valori USDA' : /^Open Food Facts/.test(f) ? 'Valori di etichetta (Open Food Facts)' : /^etichetta/.test(f) ? 'Valori dell’etichetta'
      : /^CREA/.test(f) ? 'Valori CREA (tabelle italiane)' : /^Ciqual/.test(f) ? 'Valori Ciqual (tabelle francesi, ANSES)'
      : f === 'tuo' ? 'Valori messi da te' : f === 'piatto' ? 'Stima dagli ingredienti' : 'Valori stimati';
    return fonte + (c.nota ? ' · ' + c.nota : '');
  }
  function valori100(id) {
    const c = A.cibo(id);
    if (!c) return '—';
    return n0(c.k) + ' kcal · prot ' + g1(c.p) + ' · carb ' + g1(c.c) + ' · grassi ' + g1(c.g);
  }

  function modificaAnteprima(i) {
    const v = anteprima.voci[i];
    apriFoglio(v.nome, corpo => {
      foglioGrammi(corpo, v, g => {
        const nuovo = ricalcolaVoce(v, g);
        nuovo.toccata = true; nuovo.come = 'peso'; nuovo.unita = null; nuovo.n = g; nuovo.origine = v.origine; nuovo.dubbio = null; nuovo.confermato = true; nuovo.quota = null; nuovo.intero = null;
        const imparata = Math.abs(g - v.g) >= 1 ? imparaPorzione(v, g) : null;
        anteprima.voci[i] = nuovo;
        chiudiFoglio(); disegnaAnteprima();
        if (imparata) toastImparata(imparata);
      }, corpoX => {
        const g = el('div', 'elenco-azioni');
        const b1 = tasto('azione', '', () => scegliAlimento(v.paroleNome || v.nome, c => {
          const r = A.misura(c, null, null, 1, v.testo);
          anteprima.voci[i] = Object.assign(r, { pasto: v.pasto, toccata: true, origine: v.origine });
          if (v.paroleNome) impara(v.paroleNome, c.id);
          chiudiFoglio(); disegnaAnteprima();
        }));
        b1.append(el('span', 'ic', '🔁'), el('span', 'tx', 'Non è questo: scegli un altro alimento'));
        g.appendChild(b1);
        const b2 = tasto('azione', '', () => {
          const via = anteprima.voci.splice(i, 1)[0];
          (anteprima.tolte = anteprima.tolte || []).push({ origine: via.origine, testo: via.testo });
          chiudiFoglio(); disegnaAnteprima();
        });
        b2.append(el('span', 'ic', '✕'), el('span', 'tx', 'Togli dalla lista'));
        g.appendChild(b2);
        corpoX.appendChild(g);
      });
    });
  }

  function modificaVoce(v) {
    apriFoglio(v.nome, corpo => {
      corpo.appendChild(el('p', 'nota', NOME_PASTO_1[v.pasto] + ' · ' + nomeGiorno(v.d).toLowerCase() + (v.testo ? ' · «' + v.testo + '»' : '')));
      foglioGrammi(corpo, v, g => {
        const nuovo = ricalcolaVoce(v, g);
        const imparata = Math.abs(g - v.g) >= 1 ? imparaPorzione(v, g) : null;
        const primaT = totali(vociDel(v.d));
        Object.assign(v, nuovo, { come: 'peso', unita: null, n: g, mano: true, quota: null, intero: null });
        scrivi(); chiudiFoglio(); disegnaOggi();
        const ap = appenaPresi(primaT, totali(vociDel(v.d)), obiettiviDel(v.d));
        if (ap.quali.length) { festa(ap); suonaGesto('obiettivo'); } else suonaGesto(suonoSalva());   // 02/12: anche correggere i grammi suona
        if (imparata) toastImparata(imparata, fraseFesta(ap)); else mostraToast(fraseFesta(ap) || 'Corretto');
      }, corpoX => {
        corpoX.appendChild(el('div', 'sottotitolo', 'Pasto'));
        const s = el('div', 'scelte');
        for (const p of PASTI) {
          const b = tasto('', pastoBreve(p), () => { v.pasto = p; scrivi(); chiudiFoglio(); disegnaOggi(); mostraToast('Spostato in ' + NOME_PASTO_1[p].toLowerCase()); });
          b.setAttribute('aria-pressed', String(v.pasto === p));
          s.appendChild(b);
        }
        corpoX.appendChild(s);
        // 05/12/2026, sua richiesta: «i Baiocchi li ho messi in oggi per sbaglio, voglio spostarli a ieri senza dover
        // cancellare e rifare». Il giorno si cambia come il pasto; se nella stessa frase c'erano altre cose dello stesso
        // giorno, un tocco sposta anche quelle. Le voci spostate non tornano indietro con «Da sistemare» o «Aggiorna».
        corpoX.appendChild(el('div', 'sottotitolo', 'Giorno'));
        const sg = el('div', 'scelte');
        const o = oggi();
        const sposta = d => {
          if (d === v.d) { chiudiFoglio(); return; }
          const da = v.d;
          const altre = v.gid ? stato.voci.filter(x => x !== v && x.gid === v.gid && x.d === da) : [];
          const prima = stato.voci.map(x => Object.assign({}, x));
          Object.assign(v, { d, spostata: true, rivista: true });
          scrivi(); chiudiFoglio(); disegnaOggi(); suonaGesto(suonoSalva());
          const annulla = () => { stato.voci = prima; scrivi(); disegnaOggi(); };
          if (altre.length) {
            mostraToast('In ' + nomeGiorno(d).toLowerCase() + '. Dalla stessa frase: ' + altre.map(x => x.nome.toLowerCase()).slice(0, 3).join(', ') + (altre.length > 3 ? '…' : ''),'Sposta anche ' + (altre.length === 1 ? 'quella' : 'quelle'), () => {
              for (const x of altre) Object.assign(x, { d, spostata: true, rivista: true });
              for (const x of stato.voci) if (x.gid === v.gid) x.rivista = true;
              scrivi(); disegnaOggi();
              mostraToast('Spostata tutta la frase in ' + nomeGiorno(d).toLowerCase(), 'Annulla', annulla, 8000);
            }, 10000);
          } else mostraToast('Spostato in ' + nomeGiorno(d).toLowerCase() + ' (' + dataCorta(d) + ')', 'Annulla', annulla, 8000);
        };
        for (const d of [piu(o, -2), piu(o, -1), o]) {
          const b = tasto('', nomeGiorno(d), () => sposta(d));
          b.setAttribute('aria-pressed', String(v.d === d));
          sg.appendChild(b);
        }
        const altro = el('input');
        altro.type = 'date'; altro.max = o; altro.value = v.d; altro.className = 'data-voce'; altro.setAttribute('aria-label', 'Un altro giorno');
        altro.addEventListener('change', () => { if (/^\d{4}-\d{2}-\d{2}$/.test(altro.value) && altro.value <= o) sposta(altro.value); });
        const la = el('label', 'altro-giorno');
        la.append(el('span', '', 'Altro giorno: '), altro);
        sg.appendChild(la);
        corpoX.appendChild(sg);
        const g = el('div', 'elenco-azioni');
        const b1 = tasto('azione', '', () => scegliAlimento(v.nome, c => {
          const r = A.misura(c, v.g, 'g', 1, v.testo);
          Object.assign(v, { cibo: r.cibo, nome: r.nome, k: r.k, p: r.p, c: r.c, gr: r.gr, fib: r.fib, stima: r.stima, scelto: true, dentro: null, ricetta: null, quota: null, intero: null });
          delete v.detto;
          scrivi(); chiudiFoglio(); disegnaOggi(); suonaGesto(suonoSalva()); mostraToast('Cambiato in ' + c.n);
        }));
        b1.append(el('span', 'ic', '🔁'), el('span', 'tx', 'Non è questo: scegli un altro alimento'));
        g.appendChild(b1);
        const b2 = tasto('azione', '', () => {
          const idx = stato.voci.indexOf(v);
          if (idx < 0) { chiudiFoglio(); disegnaOggi(); return; }   // non c'è più: senza questo si toglieva l'ultima voce
          stato.voci.splice(idx, 1);
          suonaGesto('elimina');
          scrivi(); chiudiFoglio(); disegnaOggi();
          mostraToast('Eliminato', 'Annulla', () => { stato.voci.splice(idx, 0, v); scrivi(); disegnaOggi(); }, 6000);
        });
        b2.append(el('span', 'ic', '🗑️'), el('span', 'tx', 'Elimina'));
        g.appendChild(b2);
        // 01/12/2026: la sua prima giornata era stata letta male (whey contata 4 volte). Rileggere la frase intera con
        // l'interprete di adesso: via tutte le voci salvate con lei, la frase torna nel riquadro, lui controlla e salva.
        const stessa = v.gid ? stato.voci.filter(x => x.gid === v.gid) : [v];
        if (v.testo) {
          const b3 = tasto('azione', '', () => {
            const via = new Set(stessa.map(x => x.id));
            const prima = stato.voci.slice();
            stato.voci = stato.voci.filter(x => !via.has(x.id));
            scrivi(); chiudiFoglio();
            const rr = A.analizza(v.testo);   // se la frase dice il giorno («questa mattina»), conta quello del giorno in cui l'ha scritta
            giornoScelto = (rr.giornoDetto || rr.notte) && v.t ? giornoDellaFrase(rr, v.t) : v.d;
            campoFrase.value = v.testo;
            disegnaOggi(); rileggi();
            window.scrollTo(0, 0);
            mostraToast('Frase riletta: controlla e salva', 'Annulla', () => { stato.voci = prima; scrivi(); campoFrase.value = ''; giornoScelto = null; rileggi(); disegnaOggi(); }, 10000);
          });
          b3.append(el('span', 'ic', '🔁'), el('span', 'tx', 'Rileggi la frase'));
          b3.lastChild.appendChild(el('small', '', 'Toglie ' + (stessa.length === 1 ? 'questa voce' : 'le ' + stessa.length + ' voci di questa frase') + ' e la rilegge da capo'));
          g.appendChild(b3);
        }
        if (stessa.length > 1) {
          const b4 = tasto('azione', '', () => {
            const via = new Set(stessa.map(x => x.id));
            const prima = stato.voci.slice();
            stato.voci = stato.voci.filter(x => !via.has(x.id));
            suonaGesto('elimina');
            scrivi(); chiudiFoglio(); disegnaOggi();
            mostraToast('Eliminate ' + stessa.length + ' voci', 'Annulla', () => { stato.voci = prima; scrivi(); disegnaOggi(); }, 8000);
          });
          b4.append(el('span', 'ic', '🧹'), el('span', 'tx', 'Elimina tutta la frase (' + stessa.length + ' voci)'));
          g.appendChild(b4);
        }
        corpoX.appendChild(g);
      });
    });
  }

  // una parola che non conosceva: si sceglie l'alimento giusto (e lo impara) o se ne crea uno nuovo
  function impara(parole, id) {
    const k = A.chiave(parole).join(' ');
    if (!k) return;
    stato.imparati = stato.imparati.filter(x => A.chiave(x.parole).join(' ') !== k);
    stato.imparati.push({ parole, cibo: id });
    scrivi();
    ricaricaInterprete();
  }
  function sconosciuto(i) {
    const v = anteprima.voci[i];
    scegliAlimento(v.parole, c => {
      impara(v.parole, c.id);
      chiudiFoglio();
      rileggi();
      mostraToast('Imparato: «' + v.parole + '» = ' + c.n);
    }, () => nuovoAlimento(v.parole, c => {
      impara(v.parole, c.id);
      chiudiFoglio();
      rileggi();
      mostraToast('Aggiunto: ' + c.n);
    }));
  }

  // ================================================================ prodotti confezionati: Open Food Facts (01/12/2026)
  // La banca dati libera dei prodotti col codice a barre (licenza ODbL: «© Open Food Facts contributors»). Serve la rete.
  // Cerca per nome (search.openfoodfacts.org) o dal codice a barre di una foto; i valori per 100 g vengono dalla scheda
  // del prodotto. Il prodotto scelto diventa uno dei suoi alimenti (stato.cibiMiei), col nome come sinonimo: la volta
  // dopo «30 g di gocciole» lo trova da solo, anche senza rete.
  const OFF_CERCA = 'https://search.openfoodfacts.org/search';
  const OFF_PRODOTTO = 'https://world.openfoodfacts.org/api/v2/product/';
  const pulisciMarca = b => String(Array.isArray(b) ? b[0] || '' : b || '').split(',')[0].replace(/^[a-z]{2}:/, '').trim();
  async function offCerca(q) {
    const u = OFF_CERCA + '?' + new URLSearchParams({ q, page_size: '20', fields: 'code,product_name,product_name_it,brands,quantity' });
    const r = await fetch(u);
    if (!r.ok) throw new Error('Open Food Facts risponde ' + r.status);
    const d = await r.json();
    return (d.hits || []).filter(p => p.code && (p.product_name_it || p.product_name));
  }
  async function offProdotto(code) {
    const r = await fetch(OFF_PRODOTTO + encodeURIComponent(code) + '?fields=code,product_name,product_name_it,brands,nutriments,serving_quantity,quantity');
    if (!r.ok) throw new Error(r.status === 404 ? 'prodotto non trovato' : 'Open Food Facts risponde ' + r.status);
    const d = await r.json();
    if (!d.product) throw new Error('prodotto non trovato');
    return d.product;
  }
  // Le calorie per 100 g di un'etichetta, controllate (05/12/2026). Su Open Food Facts chiunque scrive le schede: i
  // Baiocchi al pistacchio avevano 5054 kcal invece di 505 (kJ 2108), e l'app le prendeva: un pacchetto da 168 g faceva
  // 8.500 kcal. Le calorie si confrontano con i kJ (÷ 4,184) e con i macro (4 proteine + 4 carboidrati + 9 grassi + 2
  // fibra); se non tornano vince il numero su cui gli altri due vanno d'accordo. Sopra 900 kcal per 100 g non esiste
  // niente (l'olio è 884). Serve anche per la foto dell'etichetta.
  function kcalCredibili(kcal, kj, p, c, g, fib) {
    const daKj = kj > 0 ? kj / 4.184 : null;
    const daMacro = p !== null && c !== null && g !== null ? 4 * p + 4 * c + 9 * g + 2 * (fib || 0) : null;
    const vicino = (a, b) => a !== null && b !== null && Math.abs(a - b) <= Math.max(15, 0.15 * Math.max(a, b));
    const buono = x => x !== null && x >= 0 && x <= 900;
    if (buono(kcal) && (vicino(kcal, daKj) || vicino(kcal, daMacro) || (daKj === null && daMacro === null))) return kcal;
    if (buono(daKj) && (vicino(daKj, daMacro) || daMacro === null)) return daKj;
    if (buono(daMacro) && daMacro > 0) return daMacro;
    if (buono(kcal)) return kcal;
    return buono(daKj) ? daKj : null;
  }
  // i prodotti già presi da Open Food Facts con calorie impossibili (prima di questo controllo) si sistemano coi macro
  for (const c of stato.cibiMiei || []) {
    if (!c.codice || !(c.k > 900)) continue;
    const k = kcalCredibili(c.k, null, c.p, c.c, c.g, c.fib);
    if (k !== null && k !== c.k) { c.k = Math.round(k); scrivi(); }
  }
  // un prodotto di Open Food Facts → un suo alimento (o quello che c'era già con lo stesso codice)
  function prodottoInCibo(p) {
    const id = 'off_' + p.code;
    const gia = stato.cibiMiei.find(c => c.id === id);
    if (gia) return gia;
    const nu = p.nutriments || {};
    const num = k => { const v = parseFloat(nu[k]); return isFinite(v) ? v : null; };
    const k = kcalCredibili(num('energy-kcal_100g'), num('energy-kj_100g') !== null ? num('energy-kj_100g') : num('energy_100g'),
      num('proteins_100g'), num('carbohydrates_100g'), num('fat_100g'), num('fiber_100g'));
    if (k === null) throw new Error('il prodotto non ha i valori nutrizionali');
    const nome = (p.product_name_it || p.product_name || 'Prodotto').trim();
    // il nome per la frase, senza pesi e numeri («Gocciole classiche pav 500 gr» → «gocciole classiche pav»)
    const parlato = nome.toLowerCase().replace(/\d+([.,]\d+)?\s*(g|gr|kg|ml|cl|l|x)?\b/g, ' ').replace(/[^a-zàèéìòù' ]/g, ' ').replace(/\s+/g, ' ').trim() || 'prodotto ' + p.code;
    const marca = pulisciMarca(p.brands);
    const porz = parseFloat(p.serving_quantity);
    const c = { id, n: nome + (marca && !nome.toLowerCase().includes(marca.toLowerCase()) ? ' (' + marca + ')' : ''), cat: 'miei',
      k: Math.round(k), p: num('proteins_100g') || 0, c: num('carbohydrates_100g') || 0, g: num('fat_100g') || 0, fib: num('fiber_100g') || 0,
      d: porz > 0 && porz < 2000 ? porz : 100, s: [parlato].concat(marca ? [(marca.toLowerCase() + ' ' + parlato)] : []),
      f: 'Open Food Facts ' + p.code, mio: true, codice: p.code };
    if (porz > 0 && porz < 2000) c.u = { pezzo: porz, porzione: porz };
    stato.cibiMiei.push(c);
    scrivi(); ricaricaInterprete();
    return c;
  }
  // il codice a barre da una foto: BarcodeDetector del telefono, se no la stessa cosa in WebAssembly (si scarica una volta)
  // (il lettore del telefono a volte c'è ma non funziona, «service unavailable»: allora si passa a quello di riserva)
  const FORMATI = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  let lettoreRiserva = null;
  // 16/12/2026, contro le chiusure di Safari: una foto dell'iPhone aperta intera sono quasi 200 MB. Si riduce subito e
  // l'originale si libera.
  async function fotoRidotta(file, lato) {
    const g = await createImageBitmap(file);
    const f = Math.min(1, lato / Math.max(g.width, g.height));
    const t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(g.width * f)); t.height = Math.max(1, Math.round(g.height * f));
    const x = t.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
    x.drawImage(g, 0, 0, t.width, t.height);
    if (g.close) g.close();
    return t;
  }
  async function leggiCodice(file) {
    const img = await fotoRidotta(file, 2600);
    let trovati = null;
    if (window.BarcodeDetector) {
      try { trovati = await new window.BarcodeDetector({ formats: FORMATI }).detect(img); } catch (e) { trovati = null; }
    }
    if (!trovati || !trovati.length) {
      // il lettore è dentro l'app (lettore/: barcode-detector 2.3.1 «pure» + zxing-wasm 1.3.4, MIT): niente siti esterni,
      // va anche senza rete. «pure»: usa sempre il suo, mai quello del sistema (che su WebKit c'è ma è rotto)
      if (!lettoreRiserva) lettoreRiserva = import('./lettore/barcode-detector.js')
       .then(m => { m.setZXingModuleOverrides({ locateFile: (file, prefisso) => /\.wasm$/.test(file) ? new URL('lettore/' + file, location.href).href : prefisso + file }); return m.BarcodeDetector; })
        .catch(e => { lettoreRiserva = null; throw new Error(navigator.onLine === false ? 'serve la rete la prima volta' : 'il lettore non si scarica, riprova'); });
      try { trovati = await new (await lettoreRiserva)({ formats: FORMATI }).detect(img); }
      catch (e) { lettoreRiserva = null; throw new Error(/lettore|rete/.test(e.message) ? e.message : 'il lettore non si è scaricato del tutto (serve la rete la prima volta): riprova'); }
    }
    img.width = img.height = 1;
    if (!trovati.length) throw new Error('non vedo nessun codice a barre: rifai la foto più vicina e dritta');
    return trovati[0].rawValue;
  }
  // il tasto della foto: un campo file che sull'iPhone apre direttamente la fotocamera
  function tastoFotoCodice(alProdotto) {
    const campo = el('input');
    campo.type = 'file'; campo.accept = 'image/*'; campo.setAttribute('capture', 'environment'); campo.hidden = true; campo.id = 'fotoCodice';
    campo.addEventListener('change', async () => {
      const f = campo.files && campo.files[0];
      campo.value = '';
      if (!f) return;
      mostraToast('Leggo il codice…', null, null, 15000);
      try {
        const codice = await leggiCodice(f);
        mostraToast('Codice ' + codice + ': cerco il prodotto…', null, null, 15000);
        const c = prodottoInCibo(await offProdotto(codice));
        alProdotto(c);
      } catch (e) { mostraToast('Codice a barre: ' + (e && e.message ? e.message : 'non riuscito'), null, null, 6000); }
    });
    const b = tasto('azione', '', () => campo.click());
    b.append(el('span', 'ic', '📷'), el('span', 'tx', 'Fotografa il codice a barre'));
    b.lastChild.appendChild(el('small', '', 'Prodotto confezionato: i valori dell’etichetta da Open Food Facts'));
    return [campo, b];
  }
  // ================================================================ la foto della confezione (05/12/2026)
  // Sua richiesta: «se faccio una foto a un qualcosa, l'app capisce cosa può trovare e salva i dati di quello che ho
  // mangiato» (il pacchetto intero di Baiocchi al pistacchio, la tabella sul retro). Scelta sua (strada A): niente
  // modello a pagamento, tutto sul telefono. Una foto sola:
  //   1. se si vede il codice a barre e Open Food Facts conosce il prodotto, i valori vengono da lì (controllati con
  //      kcalCredibili: la scheda dei Baiocchi diceva 5054 kcal);
  //   2. se no si legge la tabella: Tesseract (etichetta/, Apache 2.0) legge la foto intera per trovare dove sta la
  //      tabella, poi rilegge quel pezzo ingrandito; etichetta.js trasforma il testo in numeri e li controlla con la
  //      colonna della porzione e con le calorie.
  // Poi un foglio coi valori da controllare (i dubbi in giallo), il peso della confezione e quanto ne ha mangiato. Il
  // prodotto diventa uno dei suoi alimenti (la volta dopo «un pacchetto di baiocchi» lo trova a voce) e finisce nella
  // frase, da salvare come il resto: pasto e giorno si scelgono lì.
  let lettoreTesto = null, progressoTesto = null;
  const simdOk = () => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } };
  function caricaScript(src) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error('non si scarica'));
      document.head.appendChild(s);
    });
  }
  function lettoreEtichette() {
    if (!lettoreTesto) lettoreTesto = (async () => {
      if (!window.Tesseract) await caricaScript('etichetta/tesseract.min.js');
      const base = new URL('etichetta/', location.href).href;
      return window.Tesseract.createWorker('ita', 1, {
        workerPath: base + 'worker.min.js', corePath: base + (simdOk() ? 'tesseract-core-simd-lstm.js' : 'tesseract-core-lstm.js'),
        langPath: base.replace(/\/$/, ''), gzip: true, workerBlobURL: false,
        logger: m => { if (progressoTesto) progressoTesto(m); }
      });
    })().catch(e => { lettoreTesto = null; throw new Error(navigator.onLine === false ? 'la prima volta serve la rete (8 MB, poi resta sul telefono)' : 'il lettore non si scarica, riprova'); });
    return lettoreTesto;
  }
  // la foto su una tela, al massimo `lato` pixel sul lato lungo, in grigi con il contrasto tirato. Dall'11/12/2026 anche:
  // `come.locale` = contrasto locale (la luce non è uguale su tutta la foto: riflessi, bottiglie curve; la finestra è il
  // lato corto diviso per questo numero) e `come.inverti` = colori invertiti (testo chiaro su fondo scuro, come la
  // Vitalis: Tesseract legge bene solo il testo scuro su chiaro). `tela.scuro` dice se il fondo è scuro.
  async function telaDa(sorgente, lato, ritaglio, come) {
    come = come || {};
    const r = ritaglio || { x: 0, y: 0, w: sorgente.width, h: sorgente.height };
    const f = Math.min(lato / Math.max(r.w, r.h), ritaglio ? 3 : 1.6);
    const tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(r.w * f)); tela.height = Math.max(1, Math.round(r.h * f));
    const cx = tela.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(sorgente, r.x, r.y, r.w, r.h, 0, 0, tela.width, tela.height);
    const W = tela.width, H = tela.height;
    const im = cx.getImageData(0, 0, W, H), d = im.data;
    const isto = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = y; isto[y]++; }
    const n = d.length / 4;
    let lo = 0, hi = 255, s = 0;
    for (; lo < 255 && (s += isto[lo]) < n * 0.02; lo++);
    s = 0;
    for (; hi > 0 && (s += isto[hi]) < n * 0.02; hi--);
    const k = hi > lo ? 255 / (hi - lo) : 1;
    const g = new Float32Array(n);
    const isto2 = new Uint32Array(256);
    for (let i = 0; i < n; i++) { const y = Math.max(0, Math.min(255, (d[i * 4] - lo) * k)); g[i] = y; isto2[y | 0]++; }
    // il fondo: la mediana (il testo è sempre la parte più piccola)
    let med = 0; s = 0;
    for (; med < 255 && (s += isto2[med]) < n / 2; med++);
    tela.scuro = med < 110;
    if (come.locale) {
      // (y - media) / deviazione su una finestra, con le immagini integrali
      const R = Math.max(8, Math.round(Math.min(W, H) / come.locale)), W1 = W + 1;
      const I = new Float64Array(W1 * (H + 1)), I2 = new Float64Array(W1 * (H + 1));
      for (let y = 0; y < H; y++) { let r1 = 0, r2 = 0; for (let x = 0; x < W; x++) { const v = g[y * W + x]; r1 += v; r2 += v * v; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + r1; I2[(y + 1) * W1 + x + 1] = I2[y * W1 + x + 1] + r2; } }
      const S = (A, x0, y0, x1, y1) => A[y1 * W1 + x1] - A[y0 * W1 + x1] - A[y1 * W1 + x0] + A[y0 * W1 + x0];
      const out = new Float32Array(n);
      for (let y = 0; y < H; y++) {
        const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R);
        for (let x = 0; x < W; x++) {
          const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R), nn = (x1 - x0) * (y1 - y0);
          const m = S(I, x0, y0, x1, y1) / nn, sd = Math.sqrt(Math.max(0, S(I2, x0, y0, x1, y1) / nn - m * m));
          out[y * W + x] = Math.max(0, Math.min(255, 160 + 70 * (g[y * W + x] - m) / (sd + 12)));
        }
      }
      g.set(out);
    }
    for (let i = 0; i < n; i++) { const y = come.inverti ? 255 - g[i] : g[i]; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = y; }
    cx.putImageData(im, 0, 0);
    return tela;
  }
  // 11/12/2026, sua critica sulla Vitalis (proteine 32 invece di 11, carboidrati 6 invece di 58, confezione 100 invece
  // di 310 g) e la bottiglia del tè Matcha mai letta: una lettura sola non basta. Ora più letture della stessa foto, e
  // etichetta.js le mette insieme (un numero su cui concordano vale di più):
  //   1. la foto intera, per trovare la tabella (e il peso della confezione, che spesso è fuori dalla tabella);
  //   1b. se le parole della tabella trovate sono poche: la foto più grande col contrasto locale (riflessi, bottiglie),
  //       e se ancora non basta coi colori invertiti (tabelle bianche su fondo nero), poi le due cose insieme;
  //   2. il ritaglio della tabella ingrandito: prima com'è (o invertito, se il fondo è scuro), poi col contrasto locale,
  //      poi nell'altro verso, poi a parole sparse;
  //   3. se ancora non torna, ogni riga della tabella da sola.
  //   Ci si ferma appena i conti tornano senza numeri incerti.
  // ---- dal 16/12/2026 le foto le legge PaddleOCR (ocr-lavoro.js): sua critica, «così fa veramente cagare» (Tesseract
  // sulla tabella dei biscotti alla mela leggeva 40 proteine invece di 4,0). Tesseract resta di riserva.
  // Il lavoratore vive il tempo di una foto, poi si chiude e la memoria dei modelli torna libera.
  function lettoreNuovo() {
    const w = new Worker('ocr-lavoro.js');
    let attesa = null, id = 0, orologio = 0;
    const scade = () => { clearTimeout(orologio); orologio = setTimeout(() => attesa && attesa[1](new Error('non risponde')), 90000); };
    w.onmessage = e => {
      const d = e.data || {};
      scade();
      if (d.passo) { if (progressoTesto) progressoTesto(d); return; }
      if (!attesa || d.id !== id) return;
      clearTimeout(orologio);
      if (d.errore) attesa[1](new Error(d.errore)); else attesa[0](d);
    };
    w.onerror = e => { clearTimeout(orologio); if (attesa) attesa[1](new Error((e && e.message) || 'il lettore non parte')); };
    return {
      leggi: richiesta => new Promise((ok, no) => { attesa = [ok, no]; scade(); w.postMessage(Object.assign({ id: ++id }, richiesta)); }),
      manda: f => w.postMessage({ foto: f }, [f.d.buffer]),
      chiudi: () => { clearTimeout(orologio); w.terminate(); }
    };
  }
  async function leggiColNuovo(file, leggera) {
    // una foto dell'iPhone è di 12-48 milioni di punti: ne bastano 2600 sul lato lungo, e si risparmia memoria
    const foto = await fotoRidotta(file, leggera ? 1800 : 2600);
    const fx = foto.getContext('2d', { willReadFrequently: true });
    const L = lettoreNuovo();
    const voto = d => (d.torna ? 100 : d.tornano ? 60 : 0) + d.trovati * 10 - d.incerti.length;
    let meglio = null;
    const confezione = {};   // peso, porzione e nome: spesso stanno fuori dalla tabella, li dà la foto intera
    const prova = async (quarti, zona) => {
      const r = await L.leggi({ quarti, zona, lato: leggera ? 960 : 1280 });
      const dati = E.leggiChiara(r.parole);
      for (const k of ['netto', 'porzione', 'nome']) if (!zona && dati[k] && !confezione[k]) confezione[k] = dati[k];
      if (!meglio || voto(dati) > voto(meglio.dati)) meglio = { dati, parole: r.parole, quarti, largo: r.largo, alto: r.alto };
      // la tabella è una parte piccola della foto: la si rilegge ingrandita
      if (!zona && !dati.torna) {
        const riq = E.riquadroTabella(r.parole, r.largo, r.alto);
        if (riq && riq.w * riq.h < 0.55 * r.largo * r.alto) await prova(quarti, riq);
      }
    };
    try {
      const im = fx.getImageData(0, 0, foto.width, foto.height);
      L.manda({ w: im.width, h: im.height, d: im.data });
      await prova(0);
      // di traverso o sottosopra: quasi nessun valore capito → si gira
      for (const q of [1, 3, 2]) { if (meglio.dati.trovati >= 3) break; await prova(q); }
    } finally { L.chiudi(); }
    for (const k in confezione) if (!meglio.dati[k]) meglio.dati[k] = confezione[k];
    window.__testoEtichetta = [meglio.dati.testo];   // per il banco di prova
    window.__paroleEtichetta = [meglio.parole];
    // l'anteprima della tabella, da mettere nel foglio accanto ai numeri
    const tela = document.createElement('canvas');
    const q = meglio.quarti, W = q % 2 ? foto.height : foto.width, H = q % 2 ? foto.width : foto.height;
    const riq = E.riquadroTabella(meglio.parole, W, H) || { x: 0, y: 0, w: W, h: H };
    const g = Math.min(1, 1100 / Math.max(riq.w, riq.h));
    tela.width = Math.max(1, Math.round(riq.w * g)); tela.height = Math.max(1, Math.round(riq.h * g));
    const cx = tela.getContext('2d');
    cx.scale(g, g); cx.translate(-riq.x, -riq.y); cx.translate(W / 2, H / 2); cx.rotate(q * Math.PI / 2);
    cx.drawImage(foto, -foto.width / 2, -foto.height / 2);
    foto.width = foto.height = 1;   // libera la memoria della tela
    return { dati: meglio.dati, tela };
  }
  async function leggiTabellaDaFoto(file) {
    const foto = await fotoRidotta(file, 3200);
    const w = await lettoreEtichette();
    progressoTesto = null;
    const letture = [];
    const leggi = async (tela, psm, f, dx, dy) => {
      await w.setParameters({ tessedit_pageseg_mode: String(psm) });
      const r = await w.recognize(tela, {}, { text: true, blocks: true });
      const parole = [];
      let l = 0;
      for (const b of r.data.blocks || []) for (const p of b.paragraphs || []) for (const li of p.lines || []) {
        for (const x of li.words || []) parole.push({ t: x.text, l, x0: x.bbox.x0 * f + dx, y0: x.bbox.y0 * f + dy, x1: x.bbox.x1 * f + dx, y1: x.bbox.y1 * f + dy });
        l++;
      }
      const lettura = { testo: r.data.text || '', parole };
      letture.push(lettura);
      if (window.__provaEtichette) (window.__teleEtichetta = window.__teleEtichetta || []).push({ psm, png: tela.toDataURL('image/jpeg', 0.8) });   // per il banco di prova
      return lettura;
    };
    const finita = () => { const d = E.leggiTabella(letture); return d.torna && !d.incerti.length; };
    const passo = (n, tot) => mostraToast('Leggo la tabella… ' + n + '/' + tot, null, null, 60000);
    passo(1, 3);
    const t1 = await telaDa(foto, 1600);
    const l1 = await leggi(t1, 3, foto.width / t1.width, 0, 0);
    let parole = l1.parole.slice();
    for (const come of [{ locale: 40 }, { inverti: true }, { locale: 40, inverti: true }]) {
      if (E.paroleChiave(parole).length >= 4) break;
      const t = await telaDa(foto, 2400, null, come);
      parole = parole.concat((await leggi(t, 3, foto.width / t.width, 0, 0)).parole);
    }
    let tela = t1;
    const riq = E.riquadroTabella(parole, foto.width, foto.height);
    if (window.__provaEtichette) window.__riquadroEtichetta = { riq, foto: [foto.width, foto.height], chiave: E.paroleChiave(parole).map(x => x.t) };
    if (riq) {
      const chiave = E.paroleChiave(parole).map(x => x.y1 - x.y0).sort((a, b) => a - b);
      const h = Math.max(8, chiave[chiave.length >> 1] || 8);
      // righe alte circa 34 pixel, e al massimo 5 milioni di pixel (sul telefono ogni lettura costa secondi)
      const lato = Math.min(3200, Math.max(riq.w, riq.h) * Math.min(3, Math.max(1, 34 / h)), Math.max(riq.w, riq.h) * Math.sqrt(5e6 / (riq.w * riq.h)));
      const base = await telaDa(foto, lato, riq);
      tela = base;
      // (psm 6 = un blocco di testo; psm 11 = parole sparse, che trova i numeri anche quando il blocco si confonde)
      const prove = [{ inverti: base.scuro }, { locale: 20, inverti: base.scuro }, { inverti: !base.scuro }, { locale: 20, inverti: base.scuro, psm: 11 }];
      for (let i = 0; i < prove.length; i++) {
        passo(i + 2, prove.length + 1);
        const t = !prove[i].inverti && !prove[i].locale ? base : await telaDa(foto, lato, riq, prove[i]);
        await leggi(t, prove[i].psm || 6, riq.w / t.width, riq.x, riq.y);
        if (finita()) break;
      }
      // 3. se i conti ancora non tornano, riga per riga: ogni riga della tabella ritagliata da sola e letta come una riga
      // (Tesseract sbaglia molto meno una riga sola che una tabella con bordi e colonne). Le righe diventano una lettura.
      if (!finita()) {
        const righe = E.righeTabella(letture.flatMap(x => x.parole), riq);
        const testi = [];
        for (const r of righe) {
          const rit = { x: r.x0, y: Math.max(0, r.y0), w: riq.x + riq.w - r.x0, h: Math.min(foto.height, r.y1) - Math.max(0, r.y0) };
          if (rit.w < 10 || rit.h < 4) continue;
          const t = await telaDa(foto, Math.max(rit.w, rit.h) * Math.min(3, 44 / r.h), rit, { inverti: base.scuro });
          await w.setParameters({ tessedit_pageseg_mode: '7' });
          const res = await w.recognize(t);
          testi.push(String(res.data.text || '').replace(/\s*\n\s*/g, ' ').trim());
          if (window.__provaEtichette) (window.__teleEtichetta = window.__teleEtichetta || []).push({ psm: 7, png: t.toDataURL('image/jpeg', 0.8) });
        }
        if (testi.length) letture.push({ testo: testi.join('\n'), parole: [] });
      }
    }
    window.__testoEtichetta = letture.map(x => x.testo);   // per il banco di prova
    window.__paroleEtichetta = letture.map(x => x.parole);
    return { dati: E.leggiTabella(letture), tela };
  }
  // Una foto alla volta: due lettori insieme sono il doppio della memoria, e Safari chiude l'app. Se si è già chiusa
  // leggendo una foto, la volta dopo la legge in modo leggero; alla seconda, col lettore vecchio. Mai in tondo.
  let leggendoFoto = false;
  async function leggiFotoConfezione(file) {
    if (leggendoFoto) { mostraToast('Sto ancora leggendo la foto di prima: un attimo'); return; }
    leggendoFoto = true;
    const cadute = chiusure().filter(x => x.fase === 'foto' && x.v === VERSIONE && Date.now() - x.quando < 86400000).length;
    try {
      segna('foto');
      if (V && V.libera) V.libera();   // il modello della voce, se è in memoria, si scarica: si ricarica al prossimo 🎙️
      await leggiUnaFoto(file, cadute);
    } finally { leggendoFoto = false; segna('aperta'); }
  }
  async function leggiUnaFoto(file, cadute) {
    mostraToast('Guardo la foto…', null, null, 60000);
    // il codice a barre, se c'è e se il prodotto è su Open Food Facts
    let codice = null;
    try { codice = await leggiCodice(file); } catch (e) { codice = null; }
    if (codice) {
      try {
        mostraToast('Codice ' + codice + ': cerco il prodotto…', null, null, 20000);
        const p = await offProdotto(codice);
        const nu = p.nutriments || {};
        const num = k => { const v = parseFloat(nu[k]); return isFinite(v) ? v : null; };
        const k = kcalCredibili(num('energy-kcal_100g'), num('energy-kj_100g') !== null ? num('energy-kj_100g') : num('energy_100g'),
          num('proteins_100g'), num('carbohydrates_100g'), num('fat_100g'), num('fiber_100g'));
        if (k !== null) {
          const q = String(p.quantity || '').toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl|l)\b/);
          const netto = q ? parseFloat(q[1].replace(',', '.')) * ({ kg: 1000, l: 1000, cl: 10 }[q[2]] || 1) : null;
          const porz = parseFloat(p.serving_quantity);
          const marca = pulisciMarca(p.brands);
          const nome = (p.product_name_it || p.product_name || '').trim();
          chiudiToast();
          // se l'ha già salvato (il pesto Despar c'è dal 10/12), il foglio parte dal suo nome e dalla sua porzione
          const gia = (stato.cibiMiei || []).find(x => x.id === 'off_' + codice);
          foglioConfezione({ k: Math.round(k), p: num('proteins_100g'), c: num('carbohydrates_100g'), g: num('fat_100g'), fib: num('fiber_100g'),
            netto, porzione: porz > 0 && porz < 2000 ? porz : null, nome: gia ? gia.n : nome + (marca && nome && !nome.toLowerCase().includes(marca.toLowerCase()) ? ' ' + marca : ''),
            incerti: [], torna: true, fonte: 'Open Food Facts ' + codice, codice });
          return;
        }
      } catch (e) { /* senza rete o prodotto che non c'è: si legge la tabella */ }
    }
    try {
      mostraToast('Leggo la tabella…', null, null, 120000);
      progressoTesto = m => {
        if (m.passo === 'carico' && m.quanto < 1) mostraToast('Scarico il lettore delle foto (solo la prima volta, 38 MB)… ' + Math.round(m.quanto * 100) + '%', null, null, 120000);
        else if (m.passo === 'leggo') mostraToast('Leggo la tabella… ' + Math.round(m.quanto * 100) + '%', null, null, 120000);
      };
      let letto;
      try {
        if (cadute >= 2) throw new Error('chiusa due volte leggendo una foto');
        letto = await leggiColNuovo(file, cadute === 1);
      } catch (e) {
        annotaErrore('foto', e);
        progressoTesto = null;
        mostraToast('Provo col lettore di riserva…', null, null, 120000);
        try { letto = await leggiTabellaDaFoto(file); }
        finally {   // anche lui, finito il lavoro, libera la memoria
          if (lettoreTesto) { const t = lettoreTesto; lettoreTesto = null; t.then(w => w.terminate()).catch(() => {}); }
        }
      }
      progressoTesto = null;
      chiudiToast();
      foglioConfezione(Object.assign(letto.dati, { fonte: 'etichetta', codice }), letto.tela);
    } catch (e) {
      annotaErrore('foto', e);
      mostraToast('Foto: ' + (e && e.message ? e.message : 'non riuscita'), null, null, 6000);
    }
  }
  function chiudiToast() { clearTimeout(timerToast); $('toast').hidden = true; }
  function tastoFotoConfezione() {
    const campo = el('input');
    campo.type = 'file'; campo.accept = 'image/*'; campo.hidden = true; campo.id = 'fotoConfezione';
    campo.addEventListener('change', () => {
      const f = campo.files && campo.files[0];
      campo.value = '';
      if (f) leggiFotoConfezione(f);
    });
    return campo;
  }
  // il foglio coi valori letti: si controllano, si dice quanto se n'è mangiato, si aggiunge alla frase
  function foglioConfezione(d, tela) {
    apriFoglio('Dalla foto', corpo => {
      const daEtichetta = d.fonte === 'etichetta';
      const letti = ['k', 'p', 'c', 'g'].filter(x => d[x] !== null && d[x] !== undefined).length;
      corpo.appendChild(el('p', 'nota', !daEtichetta ? 'Valori di Open Food Facts (codice ' + d.codice + '), per 100 g. Controllali con l’etichetta.'
        : letti === 0 ? 'Non sono riuscito a leggere la tabella: scrivi i valori per 100 g, oppure rifai la foto più vicina, dritta e senza riflessi.'
        : d.torna ? 'Letti dalla tabella, per 100 g: i conti tornano. Dai comunque un’occhiata.'
        : 'Letti dalla tabella, per 100 g. Quelli in giallo non sono sicuri: controllali con l’etichetta.'));
      if (tela && daEtichetta) {
        const img = el('img', 'foto-tabella');
        img.alt = 'La tabella letta'; img.src = tela.toDataURL('image/jpeg', 0.7);
        corpo.appendChild(img);
      }
      const nome = el('input', 'campo-largo');
      nome.value = d.nome || ''; nome.placeholder = 'Come si chiama? (es. Baiocchi al pistacchio)'; nome.id = 'confNome';
      corpo.appendChild(nome);
      const campi = {};
      const box = el('div', 'valori');
      const r1 = x => Math.round(x * 10) / 10;
      for (const [k, etichetta] of [['k', 'Calorie (kcal)'], ['p', 'Proteine (g)'], ['c', 'Carboidrati (g)'], ['g', 'Grassi (g)'], ['fib', 'Fibra (g)']]) {
        const l = el('label');
        l.appendChild(el('span', '', etichetta + ((d.ricavati || []).includes(k) ? ' · ricavate' : '')));
        const i = el('input'); i.inputMode = 'decimal'; i.id = 'conf_' + k;
        if (d[k] !== null && d[k] !== undefined) i.value = k === 'k' ? n0(d[k]) : g1(r1(d[k]));
        if ((d.incerti || []).includes(k) && daEtichetta) l.classList.add('incerto');
        i.addEventListener('input', () => { l.classList.remove('incerto'); conti(); });
        l.appendChild(i); box.appendChild(l); campi[k] = i;
      }
      corpo.appendChild(box);
      const verifica = el('p', 'nota verifica');
      corpo.appendChild(verifica);
      const conti = () => {
        const v = k => numIt(campi[k].value);
        quanto();
        if ([v('k'), v('p'), v('c'), v('g')].some(x => x === null)) { verifica.textContent = 'Servono calorie, proteine, carboidrati e grassi.'; verifica.className = 'nota verifica'; return; }
        const macro = 4 * v('p') + 4 * v('c') + 9 * v('g') + 2 * (v('fib') || 0);
        const ok = Math.abs(macro - v('k')) <= Math.max(20, 0.12 * v('k'));
        verifica.textContent = ok ? '✓ Le calorie tornano con proteine, carboidrati e grassi (' + n0(macro) + ' kcal).'
          : '⚠ Con questi macro sarebbero ' + n0(macro) + ' kcal, non ' + n0(v('k')) + ': c’è un numero sbagliato.';
        verifica.className = 'nota verifica ' + (ok ? 'ok' : 'no');
      };
      corpo.appendChild(el('div', 'sottotitolo', 'La confezione'));
      const box2 = el('div', 'valori');
      const campoN = el('input'), campoP = el('input');
      for (const [i, etichetta, val, id] of [[campoN, 'Peso della confezione (g)', d.netto, 'confNetto'], [campoP, 'Una porzione (g)', d.porzione, 'confPorzione']]) {
        const l = el('label');
        l.appendChild(el('span', '', etichetta));
        i.inputMode = 'decimal'; i.id = id; if (val) i.value = g1(val);
        i.addEventListener('input', () => { scelte(); quanto(); });
        l.appendChild(i); box2.appendChild(l);
      }
      corpo.appendChild(box2);
      corpo.appendChild(el('div', 'sottotitolo', 'Quanto ne hai mangiato?'));
      const s = el('div', 'scelte');
      corpo.appendChild(s);
      const riga = el('div', 'grammi');
      const campoG = el('input'); campoG.inputMode = 'decimal'; campoG.id = 'confGrammi'; campoG.placeholder = 'grammi';
      campoG.addEventListener('input', quanto);
      riga.appendChild(campoG);
      corpo.appendChild(riga);
      const nota = el('p', 'grammi-nota');
      corpo.appendChild(nota);
      function scelte() {
        s.textContent = '';
        const n = numIt(campoN.value), p = numIt(campoP.value);
        const opz = [];
        if (n > 0) opz.push(['Tutta la confezione', n], ['Metà', n / 2]);
        if (p > 0) for (const x of [1, 2, 3]) if (!(n > 0) || x * p < n) opz.push([x === 1 ? '1 porzione' : x + ' porzioni', x * p]);
        for (const [t, g] of opz) s.appendChild(tasto('', t + ' · ' + g1(r1(g)) + ' g', () => { campoG.value = g1(r1(g)); quanto(); }));
      }
      function quanto() {
        const g = numIt(campoG.value), k = numIt(campi.k.value);
        nota.textContent = g > 0 && k !== null ? n0(k * g / 100) + ' kcal · prot ' + g1(r1((numIt(campi.p.value) || 0) * g / 100)) : '';
      }
      scelte(); conti();
      // Due modi (10/12/2026, sua richiesta: «sto per pranzare, voglio solo ricordare i valori di quel pesto»):
      //   «Aggiungi alla frase»  l'ha mangiato: i grammi servono e finiscono nella frase;
      //   «Lo mangio dopo»       lo sta per mangiare: il prodotto entra fra i suoi alimenti coi valori e basta, niente
      //                          nella frase. Poi nella frase lo chiama per nome («150 g di riso crudo con pesto alla
      //                          genovese Despar»). I grammi qui sono facoltativi: se li scrive, sono la porzione che
      //                          conta quando nella frase non dice quanti.
      const salva = dopo => {
        const n = nome.value.trim().replace(/\s+/g, ' '), k = numIt(campi.k.value), g = numIt(campoG.value);
        if (!n) { mostraToast('Scrivi come si chiama'); nome.focus(); return; }
        if (k === null || !(k >= 0 && k <= 900)) { mostraToast('Servono le calorie per 100 g'); return; }
        if (!dopo && !(g > 0)) { mostraToast('Scegli quanto ne hai mangiato'); return; }
        const netto = numIt(campoN.value), porz = numIt(campoP.value);
        const parlato = n.toLowerCase().replace(/[^a-zàèéìòù' ]/g, ' ').replace(/\s+/g, ' ').trim();
        // coi numeri: «Yogurt 0%» e «Yogurt 5%» sono due prodotti (il secondo cancellava il primo). Quelli salvati prima del
        // 17/12/2026 tengono il loro nome interno
        const vecchioId = 'foto_' + parlato.replace(/[^a-z]+/g, '_').slice(0, 40);
        const gia = !d.codice && (stato.cibiMiei || []).find(x => x.id === vecchioId && A.norm(x.n) === A.norm(n));
        const id = d.codice ? 'off_' + d.codice : gia ? vecchioId : 'foto_' + A.norm(n).replace(/[^a-z0-9]+/g, '_').slice(0, 50);
        const prima = (stato.cibiMiei || []).find(x => x.id === id);
        const u = {};
        if (porz > 0) { u.porzione = porz; u.pezzo = porz; }
        if (netto > 0) { u.confezione = netto; u.pacchetto = netto; u.busta = netto; u.scatola = netto; u.vaschetta = netto; }
        if (dopo && g > 0 && !(porz > 0)) u.porzione = g;
        const c = { id, n: n.replace(/^./, x => x.toUpperCase()), cat: 'miei', k: Math.round(k), p: numIt(campi.p.value) || 0, c: numIt(campi.c.value) || 0,
          g: numIt(campi.g.value) || 0, fib: numIt(campi.fib.value) || 0, d: porz > 0 ? porz : netto > 0 ? netto : 100, s: [parlato],
          f: d.codice && !daEtichetta ? 'Open Food Facts ' + d.codice : 'etichetta (foto)', mio: true, u };
        if (d.codice) c.codice = d.codice;
        // un prodotto che c'era già (rifacendo la foto) tiene i suoi modi di dirlo e la sua porzione: non torna alla
        // confezione intera (190 g di pesto) né perde i nomi
        if (prima) { c.s = [...new Set((prima.s || []).concat(c.s))]; c.u = Object.assign({}, prima.u, c.u); if (prima.d > 0) c.d = prima.d; }
        if (dopo && g > 0) c.d = g;
        stato.cibiMiei = (stato.cibiMiei || []).filter(x => x.id !== id).concat(c);
        scrivi(); ricaricaInterprete();
        chiudiFoglio();
        window.scrollTo(0, 0);
        if (dopo) {
          rileggi();
          mostraToast('Salvato: ' + c.n + ' · ' + n0(c.k) + ' kcal, ' + g1(r1(c.p)) + ' g di proteine, ' + g1(r1(c.c)) + ' di carboidrati, ' + g1(r1(c.g)) + ' di grassi per 100 g. '
            + 'Quando lo mangi scrivilo così: «' + (c.s[0] || parlato) + '», coi grammi (senza, ne conto ' + n0(c.d) + ' g)', null, null, 14000);
          return;
        }
        campoFrase.value = (campoFrase.value.trim() ? campoFrase.value.trim().replace(/[,.\s]+$/, '') + ', ' : '') + g1(r1(g)) + ' g di ' + parlato;
        rileggi();
        mostraToast('Aggiunto: ' + c.n + '. Scegli pasto e giorno, poi Salva');
      };
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-primario', 'Aggiungi alla frase', () => salva(false)));
      corpo.appendChild(r);
      corpo.appendChild(el('p', 'nota', 'Non l’hai ancora mangiato? «Lo mangio dopo» salva il prodotto coi suoi valori senza segnare niente: quando mangi lo scrivi nella frase col suo nome. I grammi qui sopra, se li metti, sono la porzione che conto quando non dici quanti.'));
      const r2 = el('div', 'riga-tasti');
      r2.appendChild(tasto('tasto-secondario', 'Lo mangio dopo: salvalo e basta', () => salva(true)));
      corpo.appendChild(r2);
    });
  }
  function apriRicercaProdotti(q, alProdotto) {
    apriFoglio('Prodotti confezionati', corpo => {
      corpo.appendChild(el('p', 'nota', 'Da Open Food Facts, la banca dati libera dei prodotti. Serve la rete.'));
      const campo = el('input', 'cerca');
      campo.type = 'search'; campo.value = q || ''; campo.placeholder = 'Gocciole, Fage, Rio Mare…';
      campo.setAttribute('autocomplete', 'off'); campo.setAttribute('autocorrect', 'off');
      corpo.appendChild(campo);
      const ul = el('ul', 'risultati');
      corpo.appendChild(ul);
      let giro = 0;
      const cerca = async () => {
        const qq = campo.value.trim();
        if (qq.length < 2) return;
        const mio = ++giro;
        ul.textContent = '';
        ul.appendChild(el('li', 'nota', 'Cerco…'));
        try {
          const lista = await offCerca(qq);
          if (mio !== giro) return;
          ul.textContent = '';
          if (!lista.length) ul.appendChild(el('li', 'nota', 'Nessun prodotto con questo nome.'));
          for (const p of lista) {
            const li = el('li');
            li.appendChild(el('span', '', p.product_name_it || p.product_name));
            li.appendChild(el('small', '', [pulisciMarca(p.brands), p.quantity].filter(Boolean).join(' · ')));
            li.addEventListener('click', async () => {
              li.appendChild(el('small', '', 'Prendo i valori…'));
              try { alProdotto(prodottoInCibo(await offProdotto(p.code))); }
              catch (e) { mostraToast('Questo prodotto: ' + e.message, null, null, 5000); }
            });
            ul.appendChild(li);
          }
        } catch (e) {
          if (mio !== giro) return;
          ul.textContent = '';
          ul.appendChild(el('li', 'nota', navigator.onLine === false ? 'Senza rete Open Food Facts non si raggiunge.' : 'Open Food Facts non risponde: riprova tra poco.'));
        }
      };
      let attesa = null;
      campo.addEventListener('input', () => { clearTimeout(attesa); attesa = setTimeout(cerca, 450); });
      campo.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(attesa); cerca(); } });
      const g = el('div', 'elenco-azioni');
      const bf = tasto('azione', '', () => $('fotoConfezione').click());
      bf.append(el('span', 'ic', '🏷️'), el('span', 'tx', 'Fotografa la confezione'));
      bf.lastChild.appendChild(el('small', '', 'La tabella dei valori (o il codice a barre): poi dici quanto ne hai mangiato'));
      g.append(bf, ...tastoFotoCodice(alProdotto));
      corpo.appendChild(g);
      corpo.appendChild(el('p', 'nota', 'Dati © Open Food Facts contributors, licenza ODbL.'));
      if (q) cerca();
    });
  }
  // dal menù: un prodotto dritto nella frase («30 g di Gocciole»), da salvare come il resto
  function prodottoNellaFrase(c) {
    chiudiFoglio();
    const pezzo = Math.round(c.d) + ' g di ' + c.s[0];
    campoFrase.value = (campoFrase.value.trim() ? campoFrase.value.trim().replace(/[,.\s]+$/, '') + ', ' : '') + pezzo;
    rileggi();
    window.scrollTo(0, 0);
    mostraToast('Aggiunto: ' + c.n + ' (' + n0(c.k) + ' kcal/100 g). Correggi i grammi se serve');
  }

  // una parola non capita: è un alimento (lo si sceglie e lo impara) o no (la ignora sempre)
  function parolaIgnota(w) {
    apriFoglio('«' + w + '»', corpo => {
      corpo.appendChild(el('p', 'nota', 'Nella frase c’era questa parola e non l’ho capita.'));
      const g = el('div', 'elenco-azioni');
      const b1 = tasto('azione', '', () => scegliAlimento(w, c => { impara(w, c.id); chiudiFoglio(); rileggi(); mostraToast('Imparato: «' + w + '» = ' + c.n); },
        () => nuovoAlimento(w, c => { impara(w, c.id); chiudiFoglio(); rileggi(); mostraToast('Aggiunto: ' + c.n); })));
      b1.append(el('span', 'ic', '🍽️'), el('span', 'tx', 'È un alimento: dimmi quale'));
      const b2 = tasto('azione', '', () => {
        stato.ignora = (stato.ignora || []).filter(x => x !== w).concat(w);
        scrivi(); ricaricaInterprete(); chiudiFoglio(); rileggi();
        mostraToast('Da ora «' + w + '» la ignoro');
      });
      b2.append(el('span', 'ic', '🙈'), el('span', 'tx', 'Non è un alimento: ignorala sempre'));
      g.append(b1, b2);
      corpo.appendChild(g);
    });
  }

  function scegliAlimento(testoIniziale, alScegliere, alNuovo) {
    apriFoglio('Quale alimento?', corpo => {
      const campo = el('input', 'cerca');
      campo.type = 'search'; campo.placeholder = 'Cerca: pollo, yogurt, gocciole…'; campo.value = testoIniziale || '';
      campo.setAttribute('autocomplete', 'off'); campo.setAttribute('autocorrect', 'off'); campo.setAttribute('spellcheck', 'false');
      corpo.appendChild(campo);
      const ul = el('ul', 'risultati');
      corpo.appendChild(ul);
      const disegna = () => {
        ul.textContent = '';
        const q = campo.value.trim();
        let lista = q ? A.cerca(q, 25) : [];
        if (q && !lista.length) {
          // niente con tutte le parole: si prova parola per parola
          const visti = new Set();
          for (const w of q.split(/\s+/)) for (const c of A.cerca(w, 8)) if (!visti.has(c.id)) { visti.add(c.id); lista.push(c); }
        }
        for (const c of lista.slice(0, 25)) {
          const li = el('li');
          li.appendChild(el('span', '', c.n));
          li.appendChild(el('small', '', n0(c.k) + ' kcal ogni 100 g · porzione ' + n0(c.d) + ' g' + (c.f === 'tuo' ? ' · tuo' : c.f === 'piatto' ? ' · piatto' : '')));
          li.addEventListener('click', () => alScegliere(c));
          ul.appendChild(li);
        }
        if (!lista.length) ul.appendChild(el('li', 'nota', q ? 'Nessuno con questo nome.' : 'Scrivi un nome.'));
      };
      campo.addEventListener('input', disegna);
      disegna();
      const g = el('div', 'elenco-azioni');
      const bo = tasto('azione', '', () => apriRicercaProdotti(campo.value.trim(), c => alScegliere(c)));
      bo.append(el('span', 'ic', '🛒'), el('span', 'tx', 'Cerca nei prodotti confezionati'), el('small', '', ''));
      bo.lastChild.textContent = 'Open Food Facts: marca e valori dell’etichetta';
      g.appendChild(bo);
      g.append(...tastoFotoCodice(c => alScegliere(c)));
      const b = tasto('azione', '', () => nuovoAlimento(campo.value, alNuovo || (c => { alScegliere(c); })));
      b.append(el('span', 'ic', '➕'), el('span', 'tx', 'Nuovo alimento'), el('small', '', ''));
      b.lastChild.textContent = 'Con i valori dell\'etichetta, per 100 g';
      g.appendChild(b);
      corpo.appendChild(g);
    });
  }

  function nuovoAlimento(nomeIniziale, alSalvare) {
    apriFoglio('Nuovo alimento', corpo => {
      corpo.appendChild(el('p', 'nota', 'I valori dell\'etichetta, per 100 g. Restano sul telefono.'));
      const campi = {};
      const nome = el('input', 'campo-largo');
      nome.value = (nomeIniziale || '').replace(/^./, c => c.toUpperCase()); nome.placeholder = 'Nome';
      corpo.appendChild(nome);
      const box = el('div', 'valori');
      for (const [k, etichetta] of [['k', 'Calorie (kcal)'], ['p', 'Proteine (g)'], ['c', 'Carboidrati (g)'], ['g', 'Grassi (g)'], ['d', 'Porzione (g)'], ['pz', 'Un pezzo pesa (g)']]) {
        const l = el('label');
        l.appendChild(el('span', '', etichetta));
        const i = el('input'); i.inputMode = 'decimal'; i.placeholder = k === 'pz' ? 'se si conta a pezzi' : '';
        l.appendChild(i); box.appendChild(l); campi[k] = i;
      }
      corpo.appendChild(box);
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-primario', 'Aggiungi', () => {
        const n = nome.value.trim(), k = numIt(campi.k.value);
        if (!n || k === null) { mostraToast('Servono almeno nome e calorie'); return; }
        const c = { id: 'mio_' + nuovoId(), n, cat: 'miei', k, p: numIt(campi.p.value) || 0, c: numIt(campi.c.value) || 0, g: numIt(campi.g.value) || 0, fib: 0,
          d: numIt(campi.d.value) || numIt(campi.pz.value) || 100, s: [n.toLowerCase()], f: 'tuo', mio: true };
        const pz = numIt(campi.pz.value);
        if (pz) c.u = { pezzo: pz };
        stato.cibiMiei.push(c);
        scrivi(); ricaricaInterprete();
        alSalvare(c);
      }));
      corpo.appendChild(r);
    });
  }

  // ================================================================ peso
  let periodoPeso = 30;
  function pesiOrdinati() { return Object.entries(stato.pesi).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
  // la media «che conta»: esponenziale, con i giorni senza peso che pesano come giorni passati
  // le pesate con in più il peso di partenza nel giorno d'inizio della massa (quel giorno vince lui)
  function pesiConPartenza() {
    const p = pesiOrdinati(), ob = stato.obiettivo;
    if (!(ob.pesoInizio > 0) || !ob.inizio) return p;
    return p.filter(([d]) => d !== ob.inizio).concat([[ob.inizio, ob.pesoInizio, true]]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  function tendenza() {
    const p = pesiConPartenza();
    const out = [];
    let m = null, giorno = null;
    for (const [d, kg, partenza] of p) {
      if (m === null) m = kg;
      else { const salto = Math.max(1, giorniFra(giorno, d)); const a = 1 - Math.pow(0.9, salto); m = m + a * (kg - m); }
      giorno = d;
      out.push({ d, kg, m, partenza: !!partenza });
    }
    return out;
  }
  // pendenza in kg al giorno: la retta che passa meglio fra le pesate vere (non fra le medie, che vanno in ritardo di
  // qualche giorno e su un aumento costante lo sottostimano: sul banco 0,17 kg invece di 0,5 in 4 settimane)
  function pendenza(pesi) {
    if (pesi.length < 2) return null;
    const x0 = pesi[0][0];
    const xs = pesi.map(([d]) => giorniFra(x0, d)), ys = pesi.map(([, kg]) => kg);
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    let num = 0, den = 0;
    xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
    return den ? num / den : null;
  }
  // ritmo in kg a settimana sugli ultimi `giorni`
  function ritmo(giorni) {
    const p = pesiConPartenza();
    if (p.length < 2) return null;
    const fine = p[p.length - 1][0], ini = piu(fine, -giorni);
    const qui = p.filter(([d]) => d >= ini);
    if (qui.length < 4 || giorniFra(qui[0][0], fine) < 7) return null;
    const s = pendenza(qui);
    return s === null ? null : s * 7;
  }
  // il dispendio vero: quanto ha mangiato in media meno (o più) quello che il peso dice di aver messo da parte
  function dispendio() {
    const fine = piu(oggi(), -1), ini = piu(fine, -27);
    const giorni = [];
    for (let d = ini; d <= fine; d = piu(d, 1)) {
      const k = totali(vociDel(d)).k;
      if (k >= 1200) giorni.push(k);   // sotto le 1.200 kcal per lui vuol dire che ha dimenticato di segnare
    }
    const t = pesiConPartenza().filter(([d]) => d >= ini && d <= fine);
    const mancanoGiorni = Math.max(0, 14 - giorni.length), mancanoPesi = Math.max(0, 8 - t.length);
    if (mancanoGiorni || mancanoPesi || t.length < 2 || giorniFra(t[0][0], t[t.length - 1][0]) < 14) {
      return { pronto: false, giorni: giorni.length, pesi: t.length, mancanoGiorni, mancanoPesi };
    }
    const media = giorni.reduce((a, b) => a + b) / giorni.length;
    const span = giorniFra(t[0][0], t[t.length - 1][0]);
    const delta = pendenza(t) * span;
    const tdee = media - delta * KCAL_KG / span;
    const r = stato.obiettivo.ritmo || 0;
    const proposta = Math.round((tdee + r * KCAL_KG / 30.44) / 10) * 10;
    return { pronto: true, media, delta, span, tdee, proposta, giorni: giorni.length, pesi: t.length };
  }

  function salvaPeso(valore, giorno) {
    const kg = numIt(valore);
    if (!(kg >= 30 && kg <= 250)) { mostraToast('Scrivi il peso in kg, per esempio 78,9'); return false; }
    stato.pesi[giorno || oggi()] = Math.round(kg * 10) / 10;
    scrivi();
    suonaGesto('peso');
    mostraToast('Peso segnato: ' + g1(kg) + ' kg');
    return true;
  }
  $('pesoVeloceSalva').addEventListener('click', () => { if (salvaPeso($('pesoVeloceCampo').value)) { $('pesoVeloceCampo').value = ''; disegnaOggi(); } });
  $('pesoVeloceCampo').addEventListener('keydown', e => { if (e.key === 'Enter') $('pesoVeloceSalva').click(); });
  $('pesoSalva').addEventListener('click', () => { if (salvaPeso($('pesoCampo').value)) disegnaPeso(); });
  $('pesoCampo').addEventListener('keydown', e => { if (e.key === 'Enter') $('pesoSalva').click(); });

  let mesePeso = null;
  function disegnaPeso() {
    if (!mesePeso) mesePeso = oggi().slice(0, 7);
    const alMese = m => { mesePeso = m; disegnaMese($('meseInPeso'), mesePeso, d => { vai('Oggi'); cambiaGiorno(d); }, alMese); };
    alMese(mesePeso);
    const oggiKg = stato.pesi[oggi()];
    $('pesoCampo').value = oggiKg ? g1(oggiKg) : '';
    const per = $('periodoPeso');
    per.textContent = '';
    for (const [n, etich] of [[30, '30 g'], [90, '90 g'], [0, 'Tutto']]) {
      const b = tasto('', etich, () => { periodoPeso = n; disegnaPeso(); });
      b.setAttribute('aria-pressed', String(periodoPeso === n));
      per.appendChild(b);
    }
    disegnaGrafico();
    const t = tendenza(), st = $('statPeso');
    st.textContent = '';
    const casella = (titolo, valore, nota, cls) => {
      const d = el('div'); d.appendChild(el('small', '', titolo)); d.appendChild(el('b', cls || '', valore));
      if (nota) d.appendChild(el('em', '', nota)); st.appendChild(d);
    };
    if (!t.length) { st.appendChild(el('p', 'nota', 'Segna il peso ogni mattina: dopo una settimana qui c\'è la media, dopo due il ritmo.')); }
    else {
      const ultimo = t[t.length - 1];
      casella('Media di oggi', g1(ultimo.m) + ' kg', 'ultimo peso ' + g1(ultimo.kg) + ' kg');
      const r = ritmo(14);
      const voluto = stato.obiettivo.ritmo;
      if (r === null) casella('Ritmo', '—', 'servono 2 settimane di pesi');
      else {
        const alMese = r * 30.44 / 7;
        const bene = voluto ? Math.abs(alMese - voluto) <= Math.max(0.2, voluto * 0.4) : true;
        casella('Ritmo', (r >= 0 ? '+' : '−') + nf2.format(Math.abs(r)) + ' kg/sett', (alMese >= 0 ? '+' : '−') + n1(Math.abs(alMese)) + ' kg al mese' + (voluto ? ' · voluto +' + n1(voluto) : ''), bene ? 'bene' : 'male');
      }
      const ini = stato.obiettivo.inizio;
      if (ini) {
        const primo = t.find(x => x.d >= ini) || t[0];
        casella('Dall\'inizio', (ultimo.m - primo.m >= 0 ? '+' : '−') + n1(Math.abs(ultimo.m - primo.m)) + ' kg', primo.partenza ? 'partenza ' + g1(primo.kg) + ' kg il ' + dataCorta(primo.d) : 'media dal ' + dataCorta(primo.d));
      }
      const vere = t.filter(x => !x.partenza);
      if (vere.length) casella('Pesate', String(vere.length), 'dal ' + dataCorta(vere[0].d));
    }
    disegnaCalorie();
    disegnaRicalcolo();
    const ul = $('listaPesi');
    ul.textContent = '';
    const p = pesiOrdinati().slice(-14).reverse();
    if (!p.length) ul.appendChild(el('li', 'nota', 'Ancora nessun peso.'));
    p.forEach(([d, kg], i) => {
      const li = el('li');
      li.appendChild(el('span', '', nomeGiorno(d)));
      const dx = el('span', '', g1(kg) + ' kg');
      const prec = p[i + 1];
      if (prec) { const df = Math.round((kg - prec[1]) * 10) / 10; dx.appendChild(el('span', 'diff', df === 0 ? '=' : (df > 0 ? '+' : '−') + g1(Math.abs(df)))); }
      li.appendChild(dx);
      li.addEventListener('click', () => modificaPeso(d));
      ul.appendChild(li);
    });
  }
  function modificaPeso(d) {
    apriFoglio('Peso di ' + nomeGiorno(d).toLowerCase(), corpo => {
      const riga = el('div', 'peso-campo grande');
      const campo = el('input'); campo.inputMode = 'decimal'; campo.value = g1(stato.pesi[d]);
      riga.append(campo, el('span', '', 'kg'));
      corpo.appendChild(riga);
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-pericolo', 'Elimina', () => { delete stato.pesi[d]; scrivi(); chiudiFoglio(); disegnaPeso(); disegnaOggi(); }));
      r.appendChild(tasto('tasto-primario', 'Salva', () => { if (salvaPeso(campo.value, d)) { chiudiFoglio(); disegnaPeso(); } }));
      corpo.appendChild(r);
    });
  }
  function disegnaGrafico() {
    const s = $('graficoPeso');
    const W = s.clientWidth, H = s.clientHeight;
    if (!W) return;
    let t = tendenza();
    if (periodoPeso) { const da = piu(oggi(), -periodoPeso); t = t.filter(x => x.d >= da); }
    if (!t.length) { s.innerHTML = '<text x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle">Ancora nessun peso</text>'; return; }
    const L = 38, R = 8, T = 10, B = 24;
    const vals = t.flatMap(x => [x.kg, x.m]);
    let mn = Math.min(...vals), mx = Math.max(...vals);
    if (mx - mn < 1) { const c = (mx + mn) / 2; mn = c - 0.5; mx = c + 0.5; }
    mn -= 0.2; mx += 0.2;
    const d0 = t[0].d, dN = t[t.length - 1].d, span = Math.max(1, giorniFra(d0, dN));
    const X = d => L + (W - L - R) * giorniFra(d0, d) / span, Y = v => T + (H - T - B) * (mx - v) / (mx - mn);
    const colK = getComputedStyle(document.body).getPropertyValue('--kcal').trim() || '#e2531d';
    const colT = getComputedStyle(document.body).getPropertyValue('--testo-2').trim() || '#888';
    const filo = getComputedStyle(document.body).getPropertyValue('--filo').trim() || 'rgba(0,0,0,.1)';
    let h = '';
    const passo = (mx - mn) > 4 ? 1 : 0.5;
    for (let v = Math.ceil(mn / passo) * passo; v <= mx; v += passo) {
      h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + filo + '"/>';
      h += '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + n1(v) + '</text>';
    }
    const etichette = span < 3 ? [d0] : [d0, piu(d0, Math.round(span / 2)), dN];
    etichette.forEach((d, i) => { h += '<text x="' + X(d).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (i === 0 ? 'start' : i === etichette.length - 1 ? 'end' : 'middle') + '">' + dataCorta(d) + '</text>'; });
    h += '<polyline fill="none" stroke="' + colK + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="' + t.map(x => X(x.d).toFixed(1) + ',' + Y(x.m).toFixed(1)).join(' ') + '"/>';
    // il peso di partenza: un cerchio vuoto (non è una pesata)
    h += t.map((x, i) => x.partenza
      ? '<circle cx="' + X(x.d).toFixed(1) + '" cy="' + Y(x.kg).toFixed(1) + '" r="4" fill="none" stroke="' + colK + '" stroke-width="2"/>'
      : '<circle cx="' + X(x.d).toFixed(1) + '" cy="' + Y(x.kg).toFixed(1) + '" r="' + (i === t.length - 1 ? 4.5 : 3) + '" fill="' + colT + '" opacity="' + (i === t.length - 1 ? 1 : 0.55) + '"/>').join('');
    s.innerHTML = h;
  }
  if (window.ResizeObserver) new ResizeObserver(() => { if (schedaAttiva === 'Peso') disegnaGrafico(); }).observe($('graficoPeso'));

  // le calorie degli ultimi 14 giorni (01/12/2026): una colonna per giorno, la linea dell'obiettivo, le medie della settimana
  function disegnaCalorie() {
    const s = $('graficoKcal'), st = $('statKcal');
    const giorni = [];
    for (let i = 13; i >= 0; i--) { const d = piu(oggi(), -i); giorni.push({ d, t: totali(vociDel(d)) }); }
    const ob = stato.obiettivo.kcal || 0, obP = stato.obiettivo.proteine || 0;
    const W = s.clientWidth, H = s.clientHeight;
    if (W >= 120 && H >= 60) {   // mentre la scheda si apre o si chiude è larga pochi pixel: si aspetta
      const L = 34, R = 6, T = 10, B = 22;
      const mx = Math.max(ob * 1.15, ...giorni.map(g => g.t.k), 1000);
      const passo = (W - L - R) / giorni.length;
      const Y = v => T + (H - T - B) * (1 - v / mx);
      const css = n => getComputedStyle(document.body).getPropertyValue(n).trim();
      let h = '';
      for (const v of [1000, 2000, 3000, 4000].filter(v => v < mx)) h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + css('--filo') + '"/><text x="' + (L - 5) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + (v / 1000) + 'k</text>';
      giorni.forEach((g, i) => {
        if (!g.t.k) return;
        const x = L + i * passo + passo * 0.18, w = passo * 0.64, y = Y(g.t.k);
        const obG = obiettiviDel(g.d).k;
        const vicino = obG && g.t.k >= obG - 50;
        h += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (Y(0) - y).toFixed(1) + '" rx="3" fill="' + (vicino ? css('--ok') : css('--kcal')) + '" opacity="' + (g.d === oggi() ? 0.55 : 0.95) + '"/>';
      });
      if (ob) h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(ob).toFixed(1) + '" y2="' + Y(ob).toFixed(1) + '" stroke="' + css('--testo') + '" stroke-dasharray="5 4" opacity="0.7"/>';
      [0, 7, 13].forEach(i => { h += '<text x="' + (L + i * passo + passo / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + dataCorta(giorni[i].d) + '</text>'; });
      s.innerHTML = h;
    }
    st.textContent = '';
    $('notaKcal').textContent = ob ? 'Verde: calorie prese (l’obiettivo, ' + n0(ob) + ', è la linea tratteggiata). Oggi è più chiaro: è ancora aperto.' : '';
    const casella = (titolo, valore, nota, cls) => { const d = el('div'); d.appendChild(el('small', '', titolo)); d.appendChild(el('b', cls || '', valore)); if (nota) d.appendChild(el('em', '', nota)); st.appendChild(d); };
    const sett = giorni.slice(6, 13).filter(g => g.t.k >= 1200);   // gli ultimi 7 giorni finiti (oggi è a metà)
    if (!sett.length) { st.appendChild(el('p', 'nota', 'Qui le medie della settimana, appena ci sono giorni completi.')); return; }
    const mk = sett.reduce((a, g) => a + g.t.k, 0) / sett.length, mp = sett.reduce((a, g) => a + g.t.p, 0) / sett.length;
    casella('Media 7 giorni', n0(mk) + ' kcal', ob ? (mk >= ob ? '+' : '−') + n0(Math.abs(mk - ob)) + ' sull\u2019obiettivo' : sett.length + ' giorni', ob && mk >= ob - 50 ? 'bene' : '');
    casella('Proteine', n0(mp) + ' g', obP ? 'obiettivo ' + obP + ' g' : 'media 7 giorni', !obP ? '' : mp >= obP * 0.95 ? 'bene' : 'male');
    if (ob) casella('Calorie prese', sett.filter(g => g.t.k >= (obiettiviDel(g.d).k || ob) - 50).length + ' giorni su ' + sett.length, 'nell\u2019ultima settimana');
    // la settimana prima, come il confronto col mese prima di Conti
    const prima7 = [];
    for (let i = 14; i >= 8; i--) { const d = piu(oggi(), -i); const tt = totali(vociDel(d)); if (tt.k >= 1200) prima7.push(tt); }
    if (prima7.length >= 3) {
      const mk0 = prima7.reduce((a, x) => a + x.k, 0) / prima7.length, df = mk - mk0;
      casella('Settimana prima', (df >= 0 ? '▲ +' : '▼ −') + n0(Math.abs(df)) + ' kcal', 'media ' + n0(mk0) + ' kcal', '');
    }
    casella('Giorni segnati', String(giorni.filter(g => g.t.k > 0).length) + ' su 14', 'contano quelli da 1.200 kcal');
  }
  if (window.ResizeObserver) new ResizeObserver(() => { if (schedaAttiva === 'Peso') disegnaCalorie(); }).observe($('graficoKcal'));

  function disegnaRicalcolo() {
    const box = $('ricalcolo');
    box.textContent = '';
    box.appendChild(el('h2', 'titolo-sez', 'Le calorie giuste per te'));
    const r = dispendio();
    if (!r.pronto) {
      const cosa = [];
      if (r.mancanoGiorni) cosa.push(r.mancanoGiorni + (r.mancanoGiorni === 1 ? ' giorno segnato' : ' giorni segnati'));
      if (r.mancanoPesi) cosa.push(r.mancanoPesi + (r.mancanoPesi === 1 ? ' pesata' : ' pesate'));
      box.appendChild(el('p', '', 'Dal peso vero e da quello che mangi calcolo quanto bruci davvero, e ti propongo le calorie per il ritmo che vuoi.'));
      box.appendChild(el('p', 'nota', cosa.length ? 'Mancano ancora ' + cosa.join(' e ') + ' (negli ultimi 28 giorni; contano i giorni da almeno 1.200 kcal).' : 'Serve un periodo di almeno due settimane fra la prima e l\'ultima pesata.'));
      return;
    }
    const ob = stato.obiettivo;
    box.appendChild(el('p', '', 'Ultimi 28 giorni: hai mangiato in media ' + n0(r.media) + ' kcal (' + r.giorni + ' giorni segnati) e la media del peso è ' + (r.delta >= 0 ? 'salita' : 'scesa') + ' di ' + n1(Math.abs(r.delta)) + ' kg in ' + r.span + ' giorni.'));
    const p = el('p'); p.append('Quindi bruci circa ', el('b', '', n0(Math.round(r.tdee / 10) * 10) + ' kcal'), ' al giorno.');
    box.appendChild(p);
    box.appendChild(el('p', '', 'Per ' + (ob.ritmo >= 0 ? 'salire' : 'scendere') + ' di ' + n1(Math.abs(ob.ritmo || 0)) + ' kg al mese:'));
    box.appendChild(el('div', 'proposta', n0(r.proposta) + ' kcal'));
    const diff = ob.kcal ? r.proposta - ob.kcal : null;
    if (diff !== null && Math.abs(diff) < 30) { box.appendChild(el('p', 'nota', 'È quasi uguale a quella che hai: va bene così.')); return; }
    if (ob.kcal) box.appendChild(el('p', 'nota', 'Adesso hai ' + n0(ob.kcal) + ' kcal (' + (diff > 0 ? '+' : '−') + n0(Math.abs(diff)) + '). Stima: il peso di un giorno balla, e conta solo quello che hai segnato.'));
    const riga = el('div', 'riga-tasti');
    riga.appendChild(tasto('tasto-primario', 'Usa ' + n0(r.proposta) + ' kcal', () => {
      cambiaObiettivo({ kcal: r.proposta });
      mostraToast('Nuovo obiettivo: ' + n0(r.proposta) + ' kcal');
      disegnaPeso(); disegnaOggi();
    }));
    box.appendChild(riga);
  }
  function cambiaObiettivo(nuovo) {
    Object.assign(stato.obiettivo, nuovo);
    stato.storico.push({ dal: oggi(), kcal: stato.obiettivo.kcal, proteine: stato.obiettivo.proteine, carboidrati: stato.obiettivo.carboidrati || null, grassi: stato.obiettivo.grassi || null, fibra: stato.obiettivo.fibra || null, ritmo: stato.obiettivo.ritmo });
    scrivi();
  }

  // ================================================================ profilo
  // ✕ su una porzione, una parola o un alimento: via subito, ma con «Annulla» (17/12/2026: un tocco storto e il prodotto coi
  // valori dell'etichetta era perso)
  function togliDalProfilo(chiave, cambia, detto) {
    const prima = JSON.stringify(stato[chiave]);
    cambia(); scrivi(); ricaricaInterprete(); disegnaProfilo();
    mostraToast(detto, 'Annulla', () => { stato[chiave] = JSON.parse(prima); scrivi(); ricaricaInterprete(); disegnaProfilo(); }, 8000);
  }
  function disegnaProfilo() {
    const ob = stato.obiettivo;
    $('obKcal').value = ob.kcal || '';
    $('obProteine').value = ob.proteine || '';
    const obG = obiettiviDel();
    $('obCarbo').value = ob.carboidrati || '';
    $('obGrassi').value = ob.grassi || '';
    $('obFibra').value = ob.fibra || '';
    $('obFibra').placeholder = obG.fib ? 'auto: ' + n0(obG.fib) : '—';
    $('obCarbo').placeholder = obG.c ? 'auto: ' + n0(obG.c) : '—';
    $('obGrassi').placeholder = obG.gr ? 'auto: ' + n0(obG.gr) : '—';
    $('notaObiettivi').textContent = (obG.cAuto || obG.grAuto) && obG.k ? 'Carboidrati e grassi lasciati vuoti si calcolano da soli: grassi un quarto delle calorie, carboidrati il resto. È una stima di partenza: se vuoi altri numeri, scrivili.' : '';
    $('obRitmo').value = ob.ritmo !== null && ob.ritmo !== undefined ? String(ob.ritmo).replace('.', ',') : '';
    $('obInizio').value = ob.inizio || '';
    $('obPesoInizio').value = ob.pesoInizio ? g1(ob.pesoInizio) : '';
    const box = $('profiloTesto');
    box.textContent = '';
    const testo = (stato.profilo && stato.profilo.testo) || '';
    if (!testo) box.appendChild(el('span', 'vuoto', 'Ancora niente. Incolla il profilo che ti preparo io: chi sei, allenamenti, esami del sangue. Resta solo sul telefono e finisce nella copia per Claude.'));
    else for (const riga of testo.split('\n')) {
      if (/^#{1,3}\s/.test(riga)) box.appendChild(el('h4', '', riga.replace(/^#+\s*/, '')));
      else box.appendChild(document.createTextNode(riga + '\n'));
    }
    disegnaFissi();
    const imp = $('imparato');
    imp.textContent = '';
    const porz = Object.entries(stato.porzioni);
    imp.appendChild(el('div', 'sottotitolo', 'Le tue porzioni'));
    const ul1 = el('ul', 'lista-semplice');
    if (!porz.length) ul1.appendChild(el('li', 'nota', 'Quando correggi i grammi di una porzione, la imparo e la trovi qui.'));
    for (const [k, g] of porz) {
      const [id, u] = k.split('|');
      const c = A.cibo(id);
      const li = el('li');
      li.appendChild(el('span', '', (u ? (u === 'pezzo' ? 'Un pezzo' : 'Un «' + u + '»') + ' di ' : 'Porzione di ') + (c ? c.n.toLowerCase() : id) + ': ' + g1(g) + ' g'));
      li.appendChild(tasto('', '✕', () => togliDalProfilo('porzioni', () => { delete stato.porzioni[k]; }, 'Porzione dimenticata')));
      ul1.appendChild(li);
    }
    imp.appendChild(ul1);
    imp.appendChild(el('div', 'sottotitolo', 'Parole imparate'));
    const ul2 = el('ul', 'lista-semplice');
    if (!stato.imparati.length) ul2.appendChild(el('li', 'nota', 'Quando mi dici cos\'è una parola che non conosco, la trovi qui.'));
    stato.imparati.forEach((x, i) => {
      const c = A.cibo(x.cibo);
      const li = el('li');
      li.appendChild(el('span', '', '«' + x.parole + '» → ' + (c ? c.n : x.cibo)));
      li.appendChild(tasto('', '✕', () => togliDalProfilo('imparati', () => stato.imparati.splice(i, 1), 'Parola dimenticata')));
      ul2.appendChild(li);
    });
    imp.appendChild(ul2);
    imp.appendChild(el('div', 'sottotitolo', 'Parole ignorate'));
    const ul4 = el('ul', 'lista-semplice');
    if (!(stato.ignora || []).length) ul4.appendChild(el('li', 'nota', 'Le parole che gli dici di ignorare (marche, posti, modi di dire).'));
    (stato.ignora || []).forEach((w, i) => {
      const li = el('li');
      li.appendChild(el('span', '', '«' + w + '»'));
      li.appendChild(tasto('', '✕', () => togliDalProfilo('ignora', () => stato.ignora.splice(i, 1), 'Non la ignoro più')));
      ul4.appendChild(li);
    });
    imp.appendChild(ul4);
    imp.appendChild(el('div', 'sottotitolo', 'I tuoi alimenti'));
    const ul3 = el('ul', 'lista-semplice');
    if (!stato.cibiMiei.length) ul3.appendChild(el('li', 'nota', 'Gli alimenti che aggiungi tu, con i valori dell\'etichetta.'));
    stato.cibiMiei.forEach((c, i) => {
      const li = el('li');
      // 10/12/2026: anche i macro, per «ricordare i valori» di un prodotto salvato per dopo
      li.appendChild(el('span', '', c.n + ' · ' + n0(c.k) + ' kcal · P ' + g1(Math.round((c.p || 0) * 10) / 10) + ' · C ' + g1(Math.round((c.c || 0) * 10) / 10)
        + ' · G ' + g1(Math.round((c.g || 0) * 10) / 10) + ' per 100 g'));
      li.appendChild(tasto('', '✕', () => togliDalProfilo('cibiMiei', () => stato.cibiMiei.splice(i, 1), 'Tolto: ' + c.n)));
      ul3.appendChild(li);
    });
    imp.appendChild(ul3);
    imp.appendChild(tasto('tasto-secondario', '➕ Nuovo alimento', () => nuovoAlimento('', () => { chiudiFoglio(); disegnaProfilo(); mostraToast('Aggiunto'); })));
  }
  $('salvaObiettivi').addEventListener('click', () => {
    const kcal = numIt($('obKcal').value), pr = numIt($('obProteine').value), rit = numIt($('obRitmo').value), ini = $('obInizio').value || null;
    const cb = numIt($('obCarbo').value), gs = numIt($('obGrassi').value), fb = numIt($('obFibra').value);
    if (fb !== null && !(fb >= 10 && fb <= 80)) { mostraToast('Fibra fra 10 e 80 g'); return; }
    if (cb !== null && !(cb >= 50 && cb <= 900)) { mostraToast('Carboidrati fra 50 e 900 g'); return; }
    if (gs !== null && !(gs >= 20 && gs <= 300)) { mostraToast('Grassi fra 20 e 300 g'); return; }
    if (kcal !== null && !(kcal >= 1000 && kcal <= 6000)) { mostraToast('Calorie fra 1.000 e 6.000'); return; }
    if (pr !== null && !(pr >= 30 && pr <= 400)) { mostraToast('Proteine fra 30 e 400 g'); return; }
    if (rit !== null && !(rit >= -4 && rit <= 4)) { mostraToast('Ritmo fra −4 e +4 kg al mese'); return; }
    const pIni = numIt($('obPesoInizio').value);
    if (pIni !== null && !(pIni >= 30 && pIni <= 250)) { mostraToast('Peso di partenza fra 30 e 250 kg'); return; }
    cambiaObiettivo({ kcal: kcal ? Math.round(kcal) : null, proteine: pr ? Math.round(pr) : null, carboidrati: cb ? Math.round(cb) : null, grassi: gs ? Math.round(gs) : null, fibra: fb ? Math.round(fb) : null, ritmo: rit === null ? 0 : rit, inizio: ini,
      pesoInizio: pIni ? Math.round(pIni * 10) / 10 : null, pesoInizioTolto: !pIni });
    mostraToast('Obiettivi salvati');
    disegnaOggi();
  });

  // Il profilo che prepara Claude: «chiave: valore» in cima (calorie, proteine, ritmo, inizio massa), poi una riga «---»
  // e il testo libero. Si incolla una volta; resta sul telefono.
  function leggiProfilo(testo) {
    const righe = String(testo || '').replace(/\r/g, '').split('\n');
    const campi = {};
    let i = 0;
    for (; i < righe.length; i++) {
      const r = righe[i].trim();
      if (r === '---') { i++; break; }
      if (!r || r.startsWith('#')) continue;
      const m = r.match(/^([^:]{2,30}):\s*(.+)$/);
      if (m) campi[A.norm(m[1])] = m[2].trim();
    }
    const libero = righe.slice(i).join('\n').trim();
    return { campi, libero };
  }
  function applicaProfilo(testo) {
    const { campi, libero } = leggiProfilo(testo);
    if (!Object.keys(campi).length && !libero) { mostraToast('Non è un profilo: incolla il testo che ti ho preparato'); return false; }
    const ob = {};
    const n = k => numIt(campi[k]);
    if (n('calorie')) ob.kcal = Math.round(n('calorie'));
    if (n('proteine')) ob.proteine = Math.round(n('proteine'));
    if (n('carboidrati')) ob.carboidrati = Math.round(n('carboidrati'));
    if (n('grassi')) ob.grassi = Math.round(n('grassi'));
    if (n('fibra')) ob.fibra = Math.round(n('fibra'));
    if (campi.ritmo) ob.ritmo = n('ritmo');
    const ini = campi['inizio massa'] || campi.inizio;
    if (ini && /^\d{4}-\d{2}-\d{2}$/.test(ini)) ob.inizio = ini;
    const pIni = pesoDalProfilo({ campi, testo: libero });
    if (pIni) { ob.pesoInizio = pIni; ob.pesoInizioTolto = false; }
    if (Object.keys(ob).length) cambiaObiettivo(ob);
    // pesi del passato: «peso 2026-11-10: 79,5»
    for (const [k, v] of Object.entries(campi)) {
      const m = k.match(/^peso (\d{4}) (\d{2}) (\d{2})$/);
      if (m && numIt(v)) stato.pesi[m[1] + '-' + m[2] + '-' + m[3]] = numIt(v);
    }
    stato.profilo = { testo: libero, campi, quando: Date.now() };
    scrivi();
    return true;
  }
  $('incollaProfilo').addEventListener('click', () => incollaTesto('Incolla il profilo', 'Il testo che ti ho preparato, così com\'è.', t => {
    if (applicaProfilo(t)) { chiudiFoglio(); disegnaProfilo(); disegnaOggi(); mostraToast('Profilo salvato'); }
  }));
  // legge gli appunti (iOS mostra «Incolla»): se non può, un riquadro dove incollare a mano
  function incollaTesto(titolo, nota, alTesto) {
    apriFoglio(titolo, corpo => {
      corpo.appendChild(el('p', 'nota', nota));
      const area = el('textarea', 'campo-largo');
      area.placeholder = 'Tieni premuto qui e scegli Incolla';
      corpo.appendChild(area);
      const r = el('div', 'riga-tasti');
      if (navigator.clipboard && navigator.clipboard.readText) {
        r.appendChild(tasto('tasto-secondario', '📋 Dagli appunti', async () => {
          try { const t = await navigator.clipboard.readText(); if (t) area.value = t; else mostraToast('Gli appunti sono vuoti'); }
          catch (e) { mostraToast('Il telefono non mi lascia leggere gli appunti: incolla a mano'); }
        }));
      }
      r.appendChild(tasto('tasto-primario', 'Usa questo testo', () => { if (area.value.trim()) alTesto(area.value); else mostraToast('Incolla prima il testo'); }));
      corpo.appendChild(r);
    });
  }

  // ================================================================ copia per Claude, esporta, importa
  function riassuntoGiorno(d) {
    const voci = vociDel(d);
    const t = totali(voci);
    const peso = stato.pesi[d];
    let s = dataCorta(d) + ' ' + GIORNI[daIso(d).getDay()].slice(0, 3) + ': ' + (voci.length ? n0(t.k) + ' kcal · P ' + n0(t.p) + ' · C ' + n0(t.c) + ' · G ' + n0(t.gr) : 'niente segnato') + (peso ? ' · peso ' + g1(peso) : '');
    for (const p of PASTI) {
      const qui = voci.filter(v => v.pasto === p);
      if (qui.length) s += '\n  ' + NOME_PASTO_1[p].toLowerCase() + ': ' + qui.map(v => v.nome + ' ' + g1(v.g) + ' g ' + n0(v.k) + ' kcal' + (v.quota && v.quota !== 1 ? ' (' + quotaTesto(v.quota) + ' di ' + g1(v.intero ? v.intero.g : v.g / v.quota) + ' g)' : '')).join('; ');
    }
    // le frasi dette, per controllare che le abbia lette giuste (02/12/2026)
    const frasi = [...new Set(voci.map(v => v.testo).filter(Boolean))];
    for (const f of frasi) s += '\n  frase: «' + f + '»';
    return s;
  }
  function testoClaude(giorni) {
    giorni = giorni || 14;
    const ob = stato.obiettivo, t = tendenza(), r = ritmo(14), dsp = dispendio();
    const righe = ['# ' + ED.titolo + ' — per Claude (' + dataCorta(oggi()) + '/' + daIso(oggi()).getFullYear() + ')'];
    const obM = obiettiviDel();
    righe.push('Obiettivo: ' + (ob.kcal ? n0(ob.kcal) + ' kcal' : 'calorie non impostate') + (ob.proteine ? ' · ' + ob.proteine + ' g proteine' : '') + (obM.c ? ' · ' + obM.c + ' g carboidrati' + (obM.cAuto ? ' (auto)' : '') : '') + (obM.gr ? ' · ' + obM.gr + ' g grassi' + (obM.grAuto ? ' (auto)' : '') : '') + ' · ' + obM.fib + ' g fibra' + (ob.ritmo !== null && ob.ritmo !== undefined ? ' · ritmo voluto ' + (ob.ritmo >= 0 ? '+' : '') + n1(ob.ritmo) + ' kg/mese' : '') + (ob.inizio ? ' · massa dal ' + ob.inizio : '') + (ob.pesoInizio ? ' · peso di partenza ' + g1(ob.pesoInizio) + ' kg' : ''));
    if (t.length) righe.push('Peso: media ' + g1(t[t.length - 1].m) + ' kg (ultimo ' + g1(t[t.length - 1].kg) + ' il ' + dataCorta(t[t.length - 1].d) + ')' + (r !== null ? ' · ritmo ' + (r >= 0 ? '+' : '') + nf2.format(r) + ' kg/sett' : ''));
    if (dsp.pronto) righe.push('Dispendio stimato: ' + n0(dsp.tdee) + ' kcal (28 giorni, ' + dsp.giorni + ' segnati, peso ' + (dsp.delta >= 0 ? '+' : '') + n1(dsp.delta) + ' kg) · proposta ' + n0(dsp.proposta) + ' kcal');
    else righe.push('Dispendio stimato: non ancora (' + dsp.giorni + ' giorni segnati e ' + dsp.pesi + ' pesate negli ultimi 28)');
    righe.push('App: versione ' + VERSIONE + (avvioProtetto ? ', aperta leggera' : '') + (chiusure().length ? '' : ' · nessuna chiusura improvvisa annotata'));
    const ch = chiusure();
    if (ch.length) righe.push('App chiusa da Safari ' + ch.length + (ch.length === 1 ? ' volta' : ' volte') + ' (versione ' + VERSIONE + '): ' + ch.map(x => { const d = new Date(x.quando); return dataCorta(iso(d)) + ' ' + oraDi(x.quando) + ' dopo ' + x.dopo + ' s, fase «' + x.fase + '», v. ' + x.v; }).join(' · '));
    try { righe.push('Microfono: ' + descriviVoce() + (V ? (V.apple ? ' · Apple disponibile' : ' · Apple non disponibile') : ' · non disponibile') + (pref.voceModello ? ' · modello scelto «' + pref.voceModello + '»' : '')); } catch (e) { /* la riga è solo una diagnosi */ }
    const errori = leggiJson(CHIAVE_ERRORI, []);
    if (Array.isArray(errori) && errori.length) righe.push('Errori annotati dall\'app (' + errori.length + '): ' + errori.map(x => dataCorta(iso(new Date(x.quando))) + ' ' + oraDi(x.quando) + ' ' + x.dove + ': ' + x.messaggio + (x.frase ? ' [«…' + x.frase + '»]' : '')).join(' · '));
    const ultimi = [];
    for (let i = 0; i < giorni; i++) ultimi.push(piu(oggi(), -i));
    const conDati = ultimi.filter(d => vociDel(d).length || stato.pesi[d]);
    if (conDati.length) {
      const medie = conDati.filter(d => d !== oggi() && totali(vociDel(d)).k >= 1200).map(d => totali(vociDel(d)));
      if (medie.length) righe.push('Media dei giorni completi (' + medie.length + '): ' + n0(medie.reduce((a, b) => a + b.k, 0) / medie.length) + ' kcal · P ' + n0(medie.reduce((a, b) => a + b.p, 0) / medie.length) + ' g');
      righe.push('', '## Ultimi ' + giorni + ' giorni');
      for (const d of conDati) righe.push(riassuntoGiorno(d));
    }
    if (stato.profilo && stato.profilo.testo) righe.push('', '## Profilo', stato.profilo.testo);
    return righe.join('\n');
  }
  function apriCopiaClaude() {
    apriFoglio('Copia per Claude', corpo => {
      corpo.appendChild(el('p', 'nota', 'Obiettivi, peso, calorie vere e gli ultimi 14 giorni, col profilo. Incollalo a Claude.'));
      const pre = el('pre', 'copia', testoClaude(14));
      corpo.appendChild(pre);
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-primario', 'Copia', () => copia(pre.textContent, 'Copiato: incollalo a Claude')));
      corpo.appendChild(r);
    });
  }
  async function copia(testo, avviso) {
    try { await navigator.clipboard.writeText(testo); mostraToast(avviso || 'Copiato'); }
    catch (e) {
      // ripiego: selezione a mano
      const t = el('textarea'); t.value = testo; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
      t.remove();
      mostraToast(ok ? (avviso || 'Copiato') : 'Non riesco a copiare: tieni premuto sul testo');
    }
  }
  const INTESTAZIONE = '# ' + 'Che Alimentazione Devastante — copia completa';
  function testoEsportazione() { return INTESTAZIONE + ' ' + new Date().toISOString().slice(0, 16) + '\n' + JSON.stringify(compatta(stato)); }
  function importaTesto(testo) {
    const i = testo.indexOf('{');
    if (i < 0) throw new Error('non trovo i dati');
    const dati = espandi(JSON.parse(testo.slice(i)));
    if (!dati || !Array.isArray(dati.voci)) throw new Error('non sono dati di questa app');
    const prima = JSON.stringify(stato);
    // si uniscono: voci e pesi che non ci sono si aggiungono, il resto prende quello importato se qui è vuoto
    const ids = new Set(stato.voci.map(v => v.id));
    let aggiunte = 0;
    for (const v of dati.voci) if (!ids.has(v.id)) { stato.voci.push(v); aggiunte++; }
    for (const [d, kg] of Object.entries(dati.pesi || {})) if (stato.pesi[d] === undefined) stato.pesi[d] = kg;
    if (!stato.obiettivo.kcal && dati.obiettivo) stato.obiettivo = dati.obiettivo;
    if ((!stato.profilo || !stato.profilo.testo) && dati.profilo) stato.profilo = dati.profilo;
    const idMiei = new Set(stato.cibiMiei.map(c => c.id));
    for (const c of dati.cibiMiei || []) if (!idMiei.has(c.id)) stato.cibiMiei.push(c);
    const parole = new Set(stato.imparati.map(x => x.parole));
    for (const x of dati.imparati || []) if (!parole.has(x.parole)) stato.imparati.push(x);
    stato.porzioni = Object.assign({}, dati.porzioni || {}, stato.porzioni);
    // 17/12/2026: i fissi, le parole ignorate e gli obiettivi di prima non passavano sul telefono nuovo
    const idFissi = new Set((stato.fissi || []).map(f => f.cibo));
    stato.fissi = (stato.fissi || []).concat((dati.fissi || []).filter(f => f && !idFissi.has(f.cibo)));
    stato.fissiFatti = Object.assign({}, dati.fissiFatti || {}, stato.fissiFatti || {});
    stato.ignora = [...new Set((stato.ignora || []).concat(dati.ignora || []))];
    if (!(stato.storico || []).length) stato.storico = dati.storico || [];
    if (!scrivi()) { stato = JSON.parse(prima); return 0; }
    ricaricaInterprete();
    return aggiunte;
  }

  // ================================================================ menù
  $('apriMenu').addEventListener('click', apriMenu);
  function apriMenu() {
    apriFoglio('Menù', corpo => {
      const g = el('div', 'elenco-azioni');
      const voce = (ic, testo, nota, fn) => { const b = tasto('azione', '', fn); b.append(el('span', 'ic', ic)); const tx = el('span', 'tx', testo); if (nota) tx.appendChild(el('small', '', nota)); b.appendChild(tx); g.appendChild(b); return b; };
      voce('🤖', 'Copia per Claude', 'Peso, calorie e ultimi 14 giorni', apriCopiaClaude);
      voce('🔍', 'Cerca nei pasti', 'Quando hai mangiato una cosa, e quanto', apriCercaPasti);
      voce('📅', 'Il mese', 'Giorno per giorno, obiettivi presi', () => { chiudiFoglio(); setTimeout(apriCalendario, 50); });
      voce('📊', 'La settimana', 'Medie, obiettivi presi, peso: da condividere', () => { chiudiFoglio(); setTimeout(() => apriSettimana(), 50); });
      voce('📖', 'La dispensa', (self.CIBI || []).length.toLocaleString('it-IT') + ' alimenti: cerca e guarda i valori', apriDispensa);
      voce('🛒', 'Prodotto confezionato', 'Per nome o col codice a barre (Open Food Facts)', () => apriRicercaProdotti('', prodottoNellaFrase));
      voce('🎨', 'Stile', document.documentElement.dataset.stile === 'classico' ? 'Classico' : 'Brace', apriStile);
      voce('🔊', 'Suoni', !S ? 'Non disponibili' : (pref.siglaAccesa === false ? 'Sigla spenta' : 'Sigla: ' + (S.SIGLE.find(s => s.id === suonoSigla()) || {}).nome), apriSuoni);
      voce('💪', 'Foto e campioni', { giorno: 'Il campione del giorno', caso: 'A caso', nessuna: 'Nessuna foto' }[modoFoto()], apriFoto);
      voce('🎙️', 'Microfono', descriviVoce(), apriImpostazioniVoce);
      voce('📤', 'Esporta tutto', 'Una copia completa da tenere', () => apriFoglio('Esporta tutto', c2 => {
        c2.appendChild(el('p', 'nota', 'Tutti i dati, da incollare in «Importa» su un telefono nuovo. Tienila in una nota.'));
        const r = el('div', 'riga-tasti');
        r.appendChild(tasto('tasto-primario', 'Copia', () => { pref.ultimaEsportazione = Date.now(); scriviPref(); copia(testoEsportazione(), 'Copiato: incollalo in una nota'); }));
        c2.appendChild(r);
      }));
      voce('📥', 'Importa', 'Da una copia completa', () => incollaTesto('Importa', 'Incolla la copia completa: si unisce a quello che c\'è.', t => {
        try { const n = importaTesto(t); chiudiFoglio(); disegnaOggi(); mostraToast('Importato: ' + n + ' voci nuove'); }
        catch (e) { mostraToast('Non riesco a leggerla: ' + e.message); }
      }));
      if (window.indexedDB) voce('🛟', 'Copie di sicurezza', 'Una al giorno, da sola', apriCopie);
      voce('💾', 'Memoria usata', descriviMemoria(), apriMemoria);
      voce('🔄', 'Cerca aggiornamenti', 'Versione ' + VERSIONE, cercaAggiornamenti);
      voce('📚', 'Da dove vengono i numeri', 'CREA, USDA, Ciqual, etichette, piatti', apriCrediti);
      voce('🧹', 'Ricomincia da zero', 'Cancella i pasti e i pesi', ricominciaDaZero);
      corpo.appendChild(g);
    });
  }
  // ---- copie di sicurezza (17/12/2026). I dati stanno solo sul telefono, in un posto solo: un testo rovinato o una correzione
  // sbagliata di un aggiornamento e non si tornava indietro. Ora la prima volta che si apre l'app in un giorno, e alla prima
  // apertura di ogni versione nuova, si mette da parte una copia (in un'altra memoria, IndexedDB, che non pesa su quella dei
  // pasti). Si tengono le ultime 8. Dal menù si torna a una di quelle; quello che c'era diventa a sua volta una copia.
  function magazzino(modo, fai) {
    return new Promise((ok, no) => {
      const r = indexedDB.open(CHIAVE + '.copie', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('copie', { keyPath: 'id' });
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const db = r.result, tr = db.transaction('copie', modo), ris = fai(tr.objectStore('copie'));
        tr.oncomplete = () => { db.close(); ok(ris && ris.result); };
        tr.onerror = tr.onabort = () => { db.close(); no(tr.error); };
      };
    });
  }
  const elencoCopie = async () => ((await magazzino('readonly', s => s.getAll())) || []).sort((a, b) => b.quando - a.quando);
  async function mettiCopia(testo, id) {
    let dati;
    try { dati = JSON.parse(testo); } catch (e) { return; }
    if (!dati || !Array.isArray(dati.voci) || !dati.voci.length) return;
    const copie = await elencoCopie();
    if (copie.some(c => c.id === id)) return;
    await magazzino('readwrite', s => {
      s.put({ id, quando: Date.now(), v: VERSIONE, voci: dati.voci.length, pesi: Object.keys(dati.pesi || {}).length, testo });
      for (const c of copie.slice(7)) s.delete(c.id);
    });
  }
  if (window.indexedDB) setTimeout(() => {
    const testo = testoPrima; testoPrima = null;
    if (testo) mettiCopia(testo, oggi() + ' ' + VERSIONE).catch(e => annotaErrore('copia', e));
    if (datiIlleggibili) mostraToast('I dati sul telefono erano rovinati. Ho una copia', 'Vedi', apriCopie, 20000);
    // chiede al telefono di non buttare via i dati quando gli manca spazio
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* non c'è */ }
  }, 2500);
  function apriCopie() {
    apriFoglio('Copie di sicurezza', corpo => {
      corpo.appendChild(el('p', 'nota', 'L’app ne fa una da sola ogni giorno che la apri e prima di ogni aggiornamento. Tengo le ultime 8, solo su questo telefono: per un telefono nuovo serve «Esporta tutto».'));
      const ul = el('ul', 'lista-semplice');
      corpo.appendChild(ul);
      elencoCopie().then(copie => {
        if (!copie.length) ul.appendChild(el('li', 'nota', 'Ancora nessuna: la prima si fa la prossima volta che apri l’app.'));
        for (const c of copie) {
          const li = el('li');
          li.appendChild(el('span', '', dataLunga(iso(new Date(c.quando))) + ', ' + oraDi(c.quando) + ' · ' + c.voci + ' voci, ' + c.pesi + ' pesate'));
          li.appendChild(tasto('', 'Torna qui', () => apriFoglio('Tornare a questa copia?', c2 => {
            c2.appendChild(el('p', '', 'Pasti, pesi, profilo e alimenti tornano com’erano ' + dataLunga(iso(new Date(c.quando))) + ' alle ' + oraDi(c.quando) + '. Quello che c’è adesso lo metto fra le copie, così puoi tornare indietro.'));
            const r = el('div', 'riga-tasti colonna');
            r.appendChild(tasto('tasto-pericolo', 'Sì, torna a questa copia', async () => {
              try {
                await mettiCopia(JSON.stringify(compatta(stato)), 'prima ' + Date.now());
                localStorage.setItem(CHIAVE, c.testo);
                location.reload();
              } catch (e) { annotaErrore('copia', e); mostraToast('Non ci riesco: i dati di adesso sono rimasti come sono'); }
            }));
            r.appendChild(tasto('tasto-secondario', 'No, lascia così', apriCopie));
            c2.appendChild(r);
          })));
          ul.appendChild(li);
        }
      }).catch(() => ul.appendChild(el('li', 'nota', 'Qui il telefono non lascia tenere le copie.')));
    });
  }
  // ---- memoria del telefono (come in Conti): quanta ne usa, e per quanto basta al ritmo degli ultimi 30 giorni
  function statoMemoria() {
    const usata = memoriaUsata || JSON.stringify(compatta(stato)).length;
    const dal = piu(oggi(), -30);
    const recenti = stato.voci.filter(v => v.d >= dal);
    const giorni = new Set(recenti.map(v => v.d)).size;
    const alGiorno = giorni >= 3 ? JSON.stringify(compatta({ voci: recenti }).voci).length / Math.max(giorni, 1) : 0;
    const mesi = alGiorno ? (MEMORIA_SAFARI - usata) / alGiorno / 30.44 : null;
    return { usata, quota: usata / MEMORIA_SAFARI, mesi };
  }
  function descriviMemoria() {
    const m = statoMemoria();
    return Math.max(1, Math.round(m.quota * 100)) + '%' + (m.mesi !== null ? ' · basta per circa ' + (m.mesi >= 24 ? Math.floor(m.mesi / 12) + ' anni' : Math.max(1, Math.floor(m.mesi)) + ' mesi') : '');
  }
  function apriMemoria() {
    apriFoglio('Memoria usata', corpo => {
      const m = statoMemoria();
      corpo.appendChild(el('p', '', 'L’app usa ' + n0(m.usata) + ' caratteri su circa ' + n0(MEMORIA_SAFARI) + ' (' + g1(m.quota * 100) + '%).'));
      corpo.appendChild(el('p', 'nota', m.mesi !== null ? 'Al ritmo degli ultimi 30 giorni basta per circa ' + (m.mesi >= 24 ? Math.floor(m.mesi / 12) + ' anni' : Math.max(1, Math.floor(m.mesi)) + ' mesi') + '. È una stima: Safari dà circa 5 MB a ogni app web. Al 60% te lo dico qui in alto.' : 'Servono qualche giorno di pasti per dire quanto basta.'));
    });
  }
  function avvisoMemoria() {
    const m = statoMemoria();
    if (m.quota >= 0.6 && (!pref.avvisoMemoria || Date.now() - pref.avvisoMemoria > 7 * 86400000)) {
      pref.avvisoMemoria = Date.now(); scriviPref();
      setTimeout(() => mostraToast('Memoria al ' + Math.round(m.quota * 100) + '%: dillo a Claude, va spostata in uno spazio più grande', null, null, 12000), 1500);
    }
  }
  // ---- cerca nei pasti (come «Tutti i movimenti» di Conti): quando e quanto hai mangiato una cosa
  function apriCercaPasti() {
    apriFoglio('Cerca nei pasti', corpo => {
      const campo = el('input', 'campo-largo');
      campo.type = 'search'; campo.placeholder = 'kebab, whey, pasta…';
      campo.setAttribute('autocorrect', 'off'); campo.setAttribute('autocapitalize', 'off'); campo.spellcheck = false;
      corpo.appendChild(campo);
      const esito = el('div', 'cerca-esito');
      corpo.appendChild(esito);
      const piatta = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const cerca = () => {
        esito.textContent = '';
        const parole = piatta(campo.value).split(/\s+/).filter(w => w.length >= 2);
        if (!parole.length) { esito.appendChild(el('p', 'nota', 'Scrivi un alimento o una parola della frase.')); return; }
        const trovate = stato.voci.filter(v => { const s = piatta(v.nome + ' ' + v.cibo + ' ' + (/^condimento_/.test(v.cibo) ? '' : v.pezzo || '')); return parole.every(w => s.includes(w)); })
          .sort((a, b) => (b.d < a.d ? -1 : b.d > a.d ? 1 : (b.t || 0) - (a.t || 0)));
        if (!trovate.length) { esito.appendChild(el('p', 'nota', 'Mai segnato.')); return; }
        const giorni = new Set(trovate.map(v => v.d));
        const tot = totali(trovate), g = trovate.reduce((a, v) => a + (v.g || 0), 0);
        const r = el('p', 'cerca-somma');
        r.append(el('b', '', trovate.length + (trovate.length === 1 ? ' volta' : ' volte')), ' in ' + giorni.size + (giorni.size === 1 ? ' giorno' : ' giorni') + ' · in media ' + n0(g / trovate.length) + ' g e ' + n0(tot.k / trovate.length) + ' kcal');
        esito.appendChild(r);
        let giorno = null, ul = null, mostrate = 0;
        for (const v of trovate) {
          if (mostrate++ >= 120) { esito.appendChild(el('p', 'nota', 'Le altre più vecchie non le mostro: scrivi qualcosa di più preciso.')); break; }
          if (v.d !== giorno) { giorno = v.d; esito.appendChild(el('div', 'sottotitolo', nomeGiorno(v.d) + (v.d < piu(oggi(), -2) ? '' : ' · ' + dataCorta(v.d)))); ul = el('ul', 'voci'); esito.appendChild(ul); }
          ul.appendChild(rigaVoce(Object.assign({}, v, { nome: NOME_PASTO_1[v.pasto] + ' · ' + v.nome }), () => { chiudiFoglio(); vai('Oggi'); cambiaGiorno(v.d); }));
        }
      };
      campo.addEventListener('input', cerca);
      cerca();
      setTimeout(() => campo.focus(), 60);
    });
  }
  function apriStile() {
    apriFoglio('Stile', corpo => {
      const g = el('div', 'elenco-azioni');
      for (const [k, nome, nota] of [['brace', '🔥 Brace', 'Scuro, infuocato, numeri giganti'], ['classico', '🍽️ Classico', 'Pulito come Che Conti Devastanti, chiaro o scuro col telefono']]) {
        const b = tasto('azione', '', () => { pref.stile = k; scriviPref(); document.documentElement.dataset.stile = k; chiudiFoglio(); disegnaOggi(); if (schedaAttiva === 'Peso') disegnaGrafico(); });
        b.append(el('span', 'tx', nome));
        b.lastChild.appendChild(el('small', '', nota));
        b.setAttribute('aria-pressed', String((document.documentElement.dataset.stile || 'brace') === k));
        g.appendChild(b);
      }
      corpo.appendChild(g);
    });
  }
  // ---- la dispensa (24/12/2026, «prendi molti più cibi… voglio che diventi sempre più figa»): tutta la base dati da sfogliare,
  // per tipo o per nome, coi valori per 100 g, la fonte, la porzione, le unità e i modi di dirlo. Mostra al massimo 80 righe
  // alla volta: duemila righe in un foglio pesano sull'iPhone.
  const CAT_DISPENSA = [['tutti', 'Tutto'], ['carne', '🥩 Carne'], ['pesce', '🐟 Pesce'], ['latticini', '🧀 Latte e formaggi'], ['salumi', '🥓 Salumi'],
    ['uova', '🥚 Uova'], ['cereali', '🌾 Cereali'], ['legumi', '🫘 Legumi'], ['verdura', '🥦 Verdura'], ['frutta', '🍎 Frutta'], ['secca', '🥜 Frutta secca'],
    ['condimenti', '🫒 Condimenti'], ['piatti', '🍲 Piatti'], ['dolci', '🍰 Dolci'], ['snack', '🥨 Snack'], ['bevande', '🥤 Bevande'], ['integratori', '💊 Integratori']];
  function fonteCorta(f) {
    f = String(f || '');
    if (/^CREA/.test(f)) return ['CREA', 'crea'];
    if (/^USDA/.test(f)) return ['USDA', 'usda'];
    if (/^Ciqual/.test(f)) return ['Ciqual', 'usda'];
    if (/Open Food Facts/.test(f)) return ['etichette', ''];
    if (f === 'piatto') return ['ricetta', ''];
    return ['stima', ''];
  }
  function apriDispensa(catIniziale) {
    let cat = typeof catIniziale === 'string' ? catIniziale : 'tutti';
    apriFoglio('La dispensa', corpo => {
      const tutti = self.CIBI || [];
      corpo.appendChild(el('p', 'nota', tutti.length.toLocaleString('it-IT') + ' alimenti, valori per 100 g. Tocca un alimento per vedere porzioni, unità e come dirlo.'));
      const campo = el('input', 'campo-largo');
      campo.type = 'search'; campo.placeholder = 'parmigiano, orata, latte di capra…';
      campo.setAttribute('autocorrect', 'off'); campo.setAttribute('autocapitalize', 'off'); campo.spellcheck = false;
      corpo.appendChild(campo);
      const chips = el('div', 'disp-cat');
      const tasti = [];
      for (const [k, nome] of CAT_DISPENSA) {
        const n = k === 'tutti' ? tutti.length : tutti.filter(c => c.cat === k).length;
        if (!n) continue;
        const b = tasto('chip', nome, () => { cat = k; tasti.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.k === k))); cerca(); });
        b.dataset.k = k; b.setAttribute('aria-pressed', String(k === cat));
        tasti.push(b); chips.appendChild(b);
      }
      corpo.appendChild(chips);
      const conta = el('p', 'disp-conta');
      corpo.appendChild(conta);
      const lista = el('div', '');
      corpo.appendChild(lista);
      const piatta = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’-]/g, ' ');
      const cerca = () => {
        lista.textContent = '';
        const parole = piatta(campo.value).split(/\s+/).filter(Boolean);
        let trovati = tutti.filter(c => cat === 'tutti' || c.cat === cat);
        if (parole.length) {
          trovati = trovati.map(c => {
            const nome = piatta(c.n), sin = piatta((c.s || []).join(' | '));
            if (!parole.every(w => nome.includes(w) || sin.includes(w))) return null;
            const punti = (nome.startsWith(parole[0]) ? 0 : parole.every(w => nome.includes(w)) ? 1 : 2) * 1000 + nome.length;
            return [punti, c];
          }).filter(Boolean).sort((a, b) => a[0] - b[0]).map(x => x[1]);
        } else trovati = trovati.slice().sort((a, b) => a.n.localeCompare(b.n, 'it'));
        conta.textContent = trovati.length ? trovati.length.toLocaleString('it-IT') + (trovati.length === 1 ? ' alimento' : ' alimenti') + (trovati.length > 80 ? ' · ne mostro 80: scrivi per restringere' : '') : 'Nessun alimento con queste parole.';
        for (const c of trovati.slice(0, 80)) {
          const r = el('div', 'disp-riga');
          r.appendChild(el('span', 'ic', iconaCibo({ cibo: c.id })));
          const nm = el('span', 'nm', c.n);
          const [fc, cl] = fonteCorta(c.f);
          nm.appendChild(el('span', 'disp-fonte ' + cl, fc));
          nm.appendChild(el('small', '', 'P ' + g1(c.p) + ' · C ' + g1(c.c) + ' · G ' + g1(c.g)));
          r.appendChild(nm);
          const kc = el('span', 'kc', n0(c.k));
          kc.appendChild(el('small', '', 'kcal/100 g'));
          r.appendChild(kc);
          r.appendChild(barraMacro(c.p, c.c, c.g));
          r.addEventListener('click', () => apriAlimento(c, cat));
          lista.appendChild(r);
        }
      };
      campo.addEventListener('input', cerca);
      cerca();
    });
  }
  function apriAlimento(c, catDispensa) {
    apriFoglio(iconaCibo({ cibo: c.id }) + ' ' + c.n, corpo => {
      const fonte = /^CREA/.test(c.f) ? 'Tabelle del CREA (italiane), codice ' + c.f.replace(/^CREA\s*/, '')
        : /^USDA/.test(c.f) ? 'USDA FoodData Central, n. ' + c.f.replace(/^USDA\s*/, '')
        : /^Ciqual/.test(c.f) ? 'Tabella Ciqual (ANSES), codice ' + c.f.replace(/^Ciqual\s*/, '')
        : c.f === 'piatto' ? 'Calcolato dalla ricetta qui sotto (una stima: le dosi di casa cambiano)'
        : /Open Food Facts/.test(c.f) ? c.f : 'Stima da etichette tipiche';
      corpo.appendChild(el('p', 'nota', 'Per 100 g · fonte: ' + fonte));
      const m = el('div', 'disp-macro');
      for (const [cl, val, nome] of [['k', n0(c.k), 'kcal'], ['p', g1(c.p), 'proteine'], ['c', g1(c.c), 'carboidrati'], ['g', g1(c.g), 'grassi']]) {
        const d = el('div', cl); d.appendChild(el('b', '', val)); d.appendChild(el('small', '', nome)); m.appendChild(d);
      }
      corpo.appendChild(m);
      corpo.appendChild(barraMacro(c.p, c.c, c.g));
      if (c.fib) corpo.appendChild(el('p', 'nota', 'Fibra ' + g1(c.fib) + ' g per 100 g.'));
      if (c.nota) corpo.appendChild(el('p', '', 'Nota: ' + c.nota));
      const q = c.d || 100;
      corpo.appendChild(el('div', 'sottotitolo', 'Se non dici quanto'));
      corpo.appendChild(el('p', '', g1(q) + ' g = ' + n0(c.k * q / 100) + ' kcal · P ' + g1(c.p * q / 100) + ' · C ' + g1(c.c * q / 100) + ' · G ' + g1(c.g * q / 100)));
      const unita = Object.entries(c.u || {}).filter(([k]) => k !== 'piatto' || c.cat === 'piatti');
      if (unita.length) {
        const u = el('div', 'disp-unita');
        for (const [k, gr] of unita) u.appendChild(el('span', '', '1 ' + k + ' = ' + g1(gr) + ' g · ' + n0(c.k * gr / 100) + ' kcal'));
        corpo.appendChild(u);
      }
      if (c.ric && c.ric.length) {
        if (!nomiDispensa) nomiDispensa = new Map((self.CIBI || []).map(x => [x.id, x.n]));
        corpo.appendChild(el('div', 'sottotitolo', 'Ricetta di una porzione'));
        const ul = el('ul', 'lista-semplice');
        for (const [id, gr] of c.ric) ul.appendChild(el('li', '', (nomiDispensa.get(id) || id) + ' · ' + g1(gr) + ' g'));
        corpo.appendChild(ul);
      }
      const altro = c.cotto || c.crudo;
      if (altro) {
        const x = (self.CIBI || []).find(y => y.id === altro);
        if (x) {
          const r = el('div', 'riga-tasti');
          r.appendChild(tasto('tasto-secondario', (c.cotto ? 'Da cotto: ' : 'Da crudo: ') + n0(x.k) + ' kcal/100 g →', () => apriAlimento(x, catDispensa)));
          corpo.appendChild(r);
        }
      }
      if ((c.s || []).length) {
        corpo.appendChild(el('div', 'sottotitolo', 'Come dirlo'));
        corpo.appendChild(el('p', 'nota', c.s.slice(0, 14).map(s => '«' + s + '»').join(' · ') + (c.s.length > 14 ? ' e altri ' + (c.s.length - 14) + ' modi' : '')));
      }
      const r = el('div', 'riga-tasti colonna');
      r.appendChild(tasto('tasto-primario', 'Aggiungilo alla frase', () => prodottoNellaFrase(c)));
      r.appendChild(tasto('tasto-secondario', '← Torna alla dispensa', () => apriDispensa(catDispensa)));
      corpo.appendChild(r);
    });
  }
  let nomiDispensa = null;
  function apriCrediti() {
    apriFoglio('Da dove vengono i numeri', corpo => {
      const n = (self.CIBI || []).length;
      const usda = (self.CIBI || []).filter(c => /^USDA/.test(c.f)).length;
      corpo.appendChild(el('p', '', n + ' alimenti. ' + usda + ' con i valori del Dipartimento dell\'Agricoltura americano (USDA FoodData Central, SR Legacy, pubblico dominio), per 100 g di parte mangiabile.'));
      corpo.appendChild(el('p', '', 'Quelli segnati «stima» sono prodotti italiani che l\'USDA non ha (prosciutto crudo, mozzarella, fette biscottate, panettone…), con i valori tipici delle etichette, e i piatti di casa, calcolati dagli ingredienti di una porzione.'));
      const crea = (self.CIBI || []).filter(c => /^CREA/.test(c.f)).length, ciq = (self.CIBI || []).filter(c => /^Ciqual/.test(c.f)).length;
      corpo.appendChild(el('p', '', crea + ' (carni, salumi, pesci, latte, formaggi, uova) con le Tabelle di composizione degli alimenti del CREA (Centro di ricerca Alimenti e Nutrizione, alimentinutrizione.it): per i prodotti italiani sono la fonte migliore. ' + ciq + ' (formaggi d\'oltralpe e le specie che il CREA non ha) con la tabella Ciqual dell\'ANSES (Francia, Licence Ouverte).'));
      corpo.appendChild(el('p', '', 'I carboidrati sono senza fibra, come sulle etichette europee.'));
      corpo.appendChild(el('p', '', 'Prodotti confezionati: dati © Open Food Facts contributors, licenza ODbL (openfoodfacts.org).'));
      corpo.appendChild(el('p', '', 'Lettore dei codici a barre: barcode-detector e zxing-wasm di Ze-Zheng Wu (licenza MIT), su ZXing-C++ (Apache 2.0).'));
      corpo.appendChild(el('p', 'nota', 'Carattere «Anton» di Vernon Adams, licenza SIL Open Font License 1.1.'));
      if (CREDITI_SUONI) {
        corpo.appendChild(el('div', 'sottotitolo', 'Suoni'));
        corpo.appendChild(el('p', 'nota', 'Registrazioni vere con licenza CC0 (Freesound), tagliate e pareggiate di volume.'));
        const ul = el('ul', 'lista-semplice');
        const visti = new Set();
        for (const s of CREDITI_SUONI) for (const f of s.fonti) if (!visti.has(f.fonte)) { visti.add(f.fonte); ul.appendChild(el('li', '', '«' + f.titolo + '» di ' + f.autore)); }
        corpo.appendChild(ul);
      }
      if (CAMPIONI) {
        corpo.appendChild(el('div', 'sottotitolo', 'Foto e frasi dei campioni'));
        corpo.appendChild(el('p', 'nota', 'Foto da Wikimedia Commons, con la loro licenza (le altre sono foto date da Francesco); frasi da Wikiquote, con la fonte, tradotte in italiano.'));
        const ul = el('ul', 'lista-semplice');
        for (const c of CAMPIONI) for (const f of c.foto || []) ul.appendChild(el('li', '', c.nome + ': foto di ' + f.autore + ' · ' + f.licenza));
        corpo.appendChild(ul);
      }
    });
  }
  // Tre tocchi per cancellare tutto (02/12/2026, sua richiesta, come in Conti): il menù, «Conferma», «Sì, cancella tutto».
  // Nel terzo foglio al posto di «Conferma» c'è «No, tieni tutto», e il tasto rosso si accende dopo un attimo: un doppio
  // tocco veloce non arriva fino in fondo.
  function ricominciaDaZero() {
    apriFoglio('Ricomincia da zero', corpo => {
      corpo.appendChild(el('p', '', 'Cancella pasti e pesi. Restano obiettivi, profilo, porzioni, parole imparate e i tuoi alimenti.'));
      const r = el('div', 'riga-tasti colonna');
      r.appendChild(tasto('tasto-pericolo', 'Conferma', ricominciaSicuro));
      r.appendChild(tasto('tasto-secondario', 'Annulla', () => chiudiFoglio()));
      corpo.appendChild(r);
    });
  }
  function ricominciaSicuro() {
    const nVoci = stato.voci.length, nPesi = Object.keys(stato.pesi).length;
    const giorni = new Set(stato.voci.map(v => v.d)).size;
    apriFoglio('Sei davvero sicuro?', corpo => {
      corpo.appendChild(el('p', 'allarme', '🧨 Stai per cancellare ' + (nVoci === 1 ? '1 voce' : nVoci + ' voci') +
        (giorni ? ' di ' + (giorni === 1 ? '1 giorno' : giorni + ' giorni') : '') + ' e ' + (nPesi === 1 ? '1 pesata' : nPesi + ' pesate') + '.'));
      const r = el('div', 'riga-tasti colonna');
      r.appendChild(tasto('tasto-secondario', 'No, tieni tutto', () => chiudiFoglio()));
      const si = tasto('tasto-pericolo pieno', 'Sì, cancella tutto', () => {
        if (si.disabled) return;
        const copiaPrima = { voci: stato.voci, pesi: stato.pesi };
        stato.voci = []; stato.pesi = {};
        scrivi(); chiudiFoglio(); disegnaOggi();
        mostraToast('Cancellato tutto', 'Annulla', () => { stato.voci = copiaPrima.voci; stato.pesi = copiaPrima.pesi; scrivi(); disegnaOggi(); }, 12000);
      });
      si.disabled = true;
      setTimeout(() => { si.disabled = false; }, 700);
      r.appendChild(si);
      corpo.appendChild(r);
    });
  }

  // ================================================================ foglio dal basso
  let alChiudereFoglio = null;
  function apriFoglio(titolo, costruisci, alChiudere) {
    // 12/12/2026: su iOS, con la tastiera appena chiusa i tocchi nel foglio finivano sulla riga sotto: prima si toglie il focus
    try { if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    const corpo = $('foglioCorpo');
    $('foglio').scrollTop = 0;
    corpo.textContent = '';
    const h = el('h2', '', titolo); h.id = 'foglioTitolo';
    corpo.appendChild(h);
    costruisci(corpo);
    alChiudereFoglio = alChiudere || null;
    $('velo').hidden = false;
    const f = $('foglio');
    f.hidden = false;
    f.style.transform = '';
  }
  function chiudiFoglio() {
    if ($('foglio').hidden) return;
    $('foglio').hidden = true;
    $('velo').hidden = true;
    const fn = alChiudereFoglio; alChiudereFoglio = null;
    if (fn) fn();
  }
  const foglioAperto = () => !$('foglio').hidden;
  $('velo').addEventListener('click', chiudiFoglio);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') chiudiFoglio(); });
  // 12/12/2026: il 12/12 sul telefono premere «Cerca aggiornamenti» apriva la riga sotto («Da dove vengono i numeri»): iOS sbagliava
  // il bersaglio del tocco. Dentro il foglio il clic va al pulsante che occupa DAVVERO il punto toccato.
  $('foglio').addEventListener('click', e => {
    if (!e.detail || !e.target.closest) return;
    const dentro = (r, x, y) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1;
    const x = e.clientX, y = e.clientY;
    const mio = e.target.closest('button, a, input, select, label');
    if (mio && dentro(mio.getBoundingClientRect(), x, y)) return;
    const giusto = [...$('foglio').querySelectorAll('button:not([disabled]), a[href]')].find(b => dentro(b.getBoundingClientRect(), x, y));
    if (!giusto || giusto === mio) return;
    e.stopPropagation(); e.preventDefault();
    giusto.click();
  }, true);
  // trascinarlo in giù lo chiude, come i fogli dell'iPhone (solo se è già in cima)
  (function trascina() {
    const f = $('foglio');
    let y0 = null, dy = 0;
    f.addEventListener('touchstart', e => { if (f.scrollTop > 0 || e.touches.length !== 1 || (e.target.closest && e.target.closest('.galleria'))) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; }, { passive: true });
    f.addEventListener('touchmove', e => {
      if (y0 === null) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) { f.style.transform = 'translateY(' + dy + 'px)'; }
    }, { passive: true });
    f.addEventListener('touchend', () => {
      if (y0 === null) return;
      if (dy > 90) chiudiFoglio();
      f.style.transform = '';
      y0 = null;
    });
  })();

  // ================================================================ avviso in basso
  let timerToast = null;
  function mostraToast(testo, azione, fn, ms) {
    const t = $('toast'), b = $('toastAzione');
    $('toastTesto').textContent = testo;
    b.hidden = !azione;
    b.textContent = azione || '';
    b.onclick = azione ? () => { t.hidden = true; fn(); } : null;
    t.hidden = false;
    clearTimeout(timerToast);
    timerToast = setTimeout(() => { t.hidden = true; }, ms || 3200);
  }

  // ================================================================ microfono (lo stesso di Che Conti Devastanti)
  // Prima il riconoscimento di Apple (le parole arrivano mentre parla); se sul telefono non c'è, Whisper dentro il
  // telefono, da scaricare una volta. L'audio non esce mai dal telefono.
  const bottoneVoce = $('microfono');
  let statoVoce = 'fermo', ascoltoInCorso = null, timerVoce = null, inizioFase = 0;
  const onda = [];
  const scaricati = () => Object.assign({}, pref.voceScaricati || {});
  const modelloVoce = () => (pref.voceModello && scaricati()[pref.voceModello]) ? pref.voceModello : null;
  let appleSaltaUnaVolta = false;
  const usaApple = () => !!(V && V.apple) && pref.voceMotore !== 'whisper' && pref.appleNo !== navigator.userAgent && !appleSaltaUnaVolta;
  const secondi = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
  function descriviVoce() {
    if (usaApple()) return 'Apple';
    const m = modelloVoce();
    if (!m) return 'Da scaricare una volta';
    const t = (pref.voceTempi || []).slice(-1)[0];
    return V.MODELLI[m].nome + (t ? ' · ultima trascrizione ' + secondi(t) : '');
  }
  function mostraStatoVoce(testo, livello) {
    $('statoVoce').hidden = !testo;
    $('statoVoceTesto').textContent = testo || '';
    const o = $('ondaVoce');
    o.hidden = livello === undefined;
    if (livello === undefined) return;
    onda.push(livello);
    while (onda.length > 24) onda.shift();
    if (o.children.length !== 24) { o.textContent = ''; for (let i = 0; i < 24; i++) o.appendChild(el('span')); }
    const pad = 24 - onda.length;
    Array.from(o.children).forEach((s, i) => { const v = i < pad ? 0 : onda[i - pad]; s.style.transform = 'scaleY(' + Math.max(0.08, v).toFixed(3) + ')'; });
  }
  function fase(nome, testo) {
    statoVoce = nome;
    inizioFase = performance.now();
    clearInterval(timerVoce);
    bottoneVoce.classList.toggle('ascolta', nome === 'ascolto');
    bottoneVoce.classList.toggle('lavora', nome === 'scarico' || nome === 'trascrivo');
    bottoneVoce.setAttribute('aria-label', nome === 'ascolto' ? 'Basta, ho finito' : 'Detta a voce');
    if (nome === 'trascrivo') {
      const scriviT = () => mostraStatoVoce('✍️ Trascrivo… ' + secondi(performance.now() - inizioFase));
      scriviT();
      timerVoce = setInterval(scriviT, 200);
    } else if (testo !== undefined) mostraStatoVoce(testo);
  }
  function fineVoce() { segna('aperta'); if (S) S.libera(); fase('fermo'); ascoltoInCorso = null; onda.length = 0; mostraStatoVoce(''); }
  // parole che usa di più: aiutano Whisper a scriverle giuste
  function paroleFrequenti() {
    const conta = new Map();
    for (const v of stato.voci.slice(-150)) conta.set(v.nome, (conta.get(v.nome) || 0) + 1);
    return [...conta.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p.split(' (')[0]).slice(0, 14);
  }
  function guidaMicrofono(motivo) {
    apriFoglio('Microfono', corpo => {
      corpo.appendChild(el('p', '', motivo));
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-primario', 'Ho capito', () => { chiudiFoglio(); campoFrase.focus(); }));
      corpo.appendChild(r);
    });
  }
  function sceltaModelli(corpo, alScegliere) {
    const g = el('div', 'elenco-azioni');
    const s = scaricati(), attuale = modelloVoce();
    const testi = { rapido: 'Il più veloce. Consigliato.', preciso: 'Sbaglia meno.' + (V.gpu ? '' : ' Consigliato.'), veloce: 'Più rapido, sbaglia di più.' };
    const icone = { rapido: '🚀', preciso: '🎯', veloce: '⚡' };
    for (const k of (V.gpu ? ['rapido', 'preciso', 'veloce'] : ['preciso', 'veloce'])) {
      const M = V.MODELLI[k];
      const peso = k === 'rapido' && !s.preciso ? M.mbDaZero : M.mb;
      const b = tasto('azione', '', () => alScegliere(k));
      b.append(el('span', 'ic', icone[k]));
      const tx = el('span', 'tx', M.nome + (s[k] ? (attuale === k ? ' · in uso' : ' · scaricato') : ' · ' + peso + ' MB da scaricare'));
      tx.appendChild(el('small', '', testi[k]));
      b.appendChild(tx);
      b.setAttribute('aria-pressed', String(attuale === k));
      g.appendChild(b);
    }
    corpo.appendChild(g);
  }
  function usaModello(k) {
    if (V.apple && pref.appleNo !== navigator.userAgent) pref.voceMotore = 'whisper';
    if (!scaricati()[k]) { scaricaVoce(k); return; }
    pref.voceModello = k; scriviPref(); chiudiFoglio(); preparaVoce();
    mostraToast('Microfono: ' + V.MODELLI[k].nome + '. Tocca 🎙️ e parla');
  }
  function apriImpostazioniVoce() {
    apriFoglio('Microfono', corpo => {
      if (V.apple) {
        const g = el('div', 'elenco-azioni');
        const appleNo = pref.appleNo === navigator.userAgent;
        const bA = tasto('azione', '', () => { pref.voceMotore = 'apple'; if (appleNo) pref.appleNo = null; scriviPref(); chiudiFoglio(); mostraToast('Microfono: Apple. Tocca 🎙️ e parla'); });
        bA.append(el('span', 'ic', '🍎'));
        const tx = el('span', 'tx', 'Apple, come la dettatura' + (appleNo ? ' · qui non va' : pref.voceMotore !== 'whisper' ? ' · in uso' : ''));
        tx.appendChild(el('small', '', appleNo ? 'Qui non va. Tocca per riprovare.' : 'Le parole arrivano mentre parli.'));
        bA.appendChild(tx);
        bA.setAttribute('aria-pressed', String(!appleNo && pref.voceMotore !== 'whisper'));
        g.appendChild(bA);
        corpo.appendChild(g);
        corpo.appendChild(el('div', 'sottotitolo', 'Oppure Whisper, dentro il telefono'));
      }
      sceltaModelli(corpo, usaModello);
      const tempi = (pref.voceTempi || []).slice(-5);
      corpo.appendChild(el('p', 'nota', 'Ultime trascrizioni: ' + (tempi.length ? tempi.map(secondi).join(' · ') : 'nessuna ancora')));
    });
  }
  function preparaVoce() {
    const k = modelloVoce();
    if (usaApple() && pref.appleSi) return;
    if (!k || !V || !V.disponibile || V.caricato(k) || leggendoFoto) return;
    segna('voce ' + k);
    V.prepara(k).catch(() => {}).then(() => segna('aperta'));
  }
  async function scaricaVoce(k) {
    chiudiFoglio();
    const M = V.MODELLI[k];
    const mb = k === 'rapido' && !scaricati().preciso ? M.mbDaZero : M.mb;
    fase('scarico');
    mostraStatoVoce('Scarico «' + M.nome + '» (' + mb + ' MB)… 0%', 0);
    try {
      segna('voce ' + k);
      await V.prepara(k, p => { if (statoVoce === 'scarico') { onda.length = 0; mostraStatoVoce('Scarico «' + M.nome + '» (' + mb + ' MB)… ' + Math.round(p * 100) + '%', p); } });
      pref.voceScaricati = Object.assign({}, scaricati(), { [k]: true });
      pref.voceModello = k; scriviPref(); fineVoce();
      mostraToast('Pronto: tocca 🎙️ e parla');
    } catch (e) { fineVoce(); mostraToast('Scaricamento non riuscito: controlla la rete e riprova'); }
  }
  function erroreMicrofono(e) {
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) guidaMicrofono('Microfono negato: Impostazioni → Safari → Microfono → Consenti.');
    else mostraToast('Microfono non disponibile' + (e && e.message ? ': ' + e.message.slice(0, 50) : ''));
  }
  const unisciFrase = (prima, nuovo) => (prima ? prima.replace(/[,.\s]+$/, '') + ', ' + nuovo : nuovo);
  async function microfonoApple() {
    segna('mic apple');   // scatola nera: se Safari chiude l'app mentre ascolta, la fase dice che era Apple (fineVoce la toglie)
    const prima = campoFrase.value.trim();
    const tempo = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
    let a;
    try {
      a = V.ascoltaApple({
        alVia: () => { if (statoVoce === 'ascolto') { inizioFase = performance.now(); mostraStatoVoce('🎙️ 0:00 · parla pure'); } },
        alTempo: (s, sentito) => { if (statoVoce === 'ascolto') mostraStatoVoce((sentito ? '🔴 ' : '🎙️ ') + tempo(s) + (sentito ? ' · tocca ■ quando hai finito' : ' · parla pure')); },
        alTesto: testo => {
          if (statoVoce !== 'ascolto') return;
          campoFrase.value = unisciFrase(prima, testo);
          try { rileggi(); } catch (e) { annotaErrore('dettatura', e, testo); }   // mai un errore in mezzo alla dettatura
        }
      });
    } catch (e) { if (S) S.libera(); appleNonVa(e); return; }
    ascoltoInCorso = a;
    fase('ascolto');
    onda.length = 0;
    mostraStatoVoce('🎙️ Apro il microfono…');
    let ris;
    try { ris = await a.finito; }
    catch (e) { fineVoce(); campoFrase.value = prima; rileggi(); appleNonVa(e); return; }
    fineVoce();
    if (ris.annullato) { campoFrase.value = prima; rileggi(); return; }
    if (!pref.appleSi) { pref.appleSi = true; scriviPref(); }
    if (!ris.parlato) { campoFrase.value = prima; rileggi(); mostraToast('Non ho sentito niente: riprova, un po\' più vicino'); return; }
    campoFrase.value = unisciFrase(prima, ris.testo);
    rileggi();
  }
  function appleNonVa(e) {
    const codice = (e && e.codice) || '';
    if (V.APPLE_ASSENTE.includes(codice) || !codice) {
      pref.appleNo = navigator.userAgent; pref.appleSi = false; scriviPref();
      apriFoglio('Microfono', corpo => {
        corpo.appendChild(el('p', '', 'Il riconoscimento di Apple qui non va (' + (codice || 'errore') + '): uso Whisper, dentro il telefono.'));
        corpo.appendChild(el('p', 'nota', 'Si scarica una volta, meglio col Wi-Fi.'));
        sceltaModelli(corpo, usaModello);
      });
      return;
    }
    appleSaltaUnaVolta = true;
    setTimeout(() => { appleSaltaUnaVolta = false; }, 60000);
    mostraToast(codice === 'network' ? 'Senza rete Apple non riconosce la voce: tocca di nuovo 🎙️ per Whisper' : 'Apple non ha risposto (' + codice + '): tocca di nuovo 🎙️', null, null, 6000);
  }
  async function microfono() {
    if (statoVoce === 'ascolto') { if (ascoltoInCorso) ascoltoInCorso.ferma(); return; }
    if (statoVoce !== 'fermo') return;
    if (!V) { guidaMicrofono('Questo telefono non lascia usare il microfono all\'app.'); return; }
    // 02/12/2026: i suoni si fermano solo quando il microfono parte davvero, e ripartono su ogni strada d'uscita (come in
    // Conti). Prima S.ferma() stava in cima: senza modello scaricato, con Apple che non partiva o col microfono negato i
    // suoni restavano spenti fino alla dettatura dopo.
    if (usaApple()) { if (S) S.ferma(); microfonoApple(); return; }
    if (!V.disponibile) { guidaMicrofono('Questo telefono non lascia usare il microfono all\'app.'); return; }
    const chiave = modelloVoce();
    if (!chiave) {
      apriFoglio('Microfono', corpo => {
        corpo.appendChild(el('p', 'nota', 'Si scarica una volta, meglio col Wi-Fi. La voce resta sul telefono.'));
        sceltaModelli(corpo, usaModello);
      });
      return;
    }
    if (S) S.ferma();   // il microfono tutto alla voce: i suoni tacciono
    let a;
    try {
      a = V.ascolta({
        alVia: () => { if (statoVoce === 'ascolto') inizioFase = performance.now(); },
        alLivello: (l, parlato, t) => {
          if (statoVoce !== 'ascolto') return;
          const tempo = Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
          mostraStatoVoce((parlato ? '🔴 ' : '🎙️ ') + tempo + (parlato ? ' · tocca ■ quando hai finito' : ' · parla pure'), l);
        }
      });
    } catch (e) { if (S) S.libera(); erroreMicrofono(e); return; }
    ascoltoInCorso = a;
    fase('ascolto');
    onda.length = 0;
    mostraStatoVoce('🎙️ Apro il microfono…', 0);
    segna('voce ' + chiave);
    const modello = V.prepara(chiave).then(() => null, e => e);
    let ris;
    try { ris = await a.finito; }
    catch (e) { fineVoce(); erroreMicrofono(e); return; }
    ascoltoInCorso = null;
    if (!ris.parlato) { fineVoce(); if (!ris.annullato) mostraToast('Non ho sentito niente: riprova, un po\' più vicino'); return; }
    fase('trascrivo');
    try {
      const errore = await modello;
      if (errore) throw errore;
      const r = await V.trascrivi(chiave, ris.audio, paroleFrequenti());
      pref.voceTempi = (pref.voceTempi || []).concat(r.ms).slice(-10); scriviPref();
      if (!r.testo) mostraToast('Non ho capito: riprova, un po\' più vicino');
      else { campoFrase.value = unisciFrase(campoFrase.value.trim(), r.testo); rileggi(); }
    } catch (e) { mostraToast('Trascrizione non riuscita: ' + (e && e.message ? e.message.slice(0, 60) : 'errore')); }
    fineVoce();
  }
  bottoneVoce.addEventListener('click', microfono);
  // 15/12/2026: il modello della voce (fino a 250 MB, di più in memoria) non si carica più da solo all'apertura, ma solo toccando
  // il microfono. In Che Conti Devastanti c'era la protezione per quando fa chiudere l'app, qui non era stata copiata. Se
  // Safari ha chiuso l'app mentre il modello lavorava, si passa a uno più leggero.
  if (ultimaChiusura && /^voce /.test(ultimaChiusura.fase)) {
    const k = ultimaChiusura.fase.slice(5), s = scaricati();
    const altro = k === 'rapido' && s.preciso ? 'preciso' : k !== 'veloce' && s.veloce ? 'veloce' : null;
    // 15/12/2026 sera: dopo una chiusura di Whisper, se il telefono ha il riconoscimento di Apple (leggero, e capisce meglio
    // l'italiano) si torna a quello; Whisper resta solo dove Apple non c'è.
    const appleOk = !!(V && V.apple) && pref.appleNo !== navigator.userAgent;
    const haScelto = pref.voceMotore === 'whisper';
    if (pref.voceModello === k) pref.voceModello = altro;   // se poi torna a Whisper, è già il modello leggero
    if (appleOk && haScelto) pref.voceMotore = 'apple';
    scriviPref();
    setTimeout(() => mostraToast(appleOk && haScelto ? 'Whisper riempiva la memoria del telefono: ora il microfono è quello di Apple' : altro ? 'Il microfono «' + V.MODELLI[k].nome + '» riempiva la memoria: ora uso «' + V.MODELLI[altro].nome + '»' : 'Il microfono riempiva la memoria del telefono: tocca 🎙️ e scegli «Veloce»', null, null, 7000), 1200);
  }
  // Se è il riconoscimento di Apple a far chiudere l'app (due volte con questa versione), Apple va messo su «qui non va»: il
  // microfono torna a Whisper, e da Menù → Microfono si può riprovare.
  if (ultimaChiusura && ultimaChiusura.fase === 'mic apple' && V && V.apple) {
    const volte = chiusure().filter(x => x.fase === 'mic apple' && x.v === VERSIONE && Date.now() - x.quando < 86400000).length;
    if (volte >= 2 && pref.appleNo !== navigator.userAgent) {
      pref.appleNo = navigator.userAgent; pref.appleSi = false; scriviPref();
      setTimeout(() => mostraToast('Il microfono di Apple ha fatto chiudere l\'app due volte: da ora Whisper. Menù → Microfono per riprovare', null, null, 7000), 1200);
    } else setTimeout(() => mostraToast('L\'app si è chiusa mentre ascoltava: tocca 🎙️ e riprova. Se succede ancora, passo a Whisper', null, null, 6000), 1200);
  }

  // ================================================================ aggiornamenti da soli (come Che Conti Devastanti)
  // All'apertura, tornando sull'app, tornando la rete e ogni 2 minuti: legge la versione pubblicata; se è più nuova la
  // fa installare e si ricarica appena non gli toglie niente (frase vuota, niente fogli, microfono fermo, fermo da 2 s).
  const CHIAVE_AGG = CHIAVE + '.aggiornamento';
  let versionePronta = false, timerPronta = null, controlloInCorso = null, ultimoTocco = 0;
  ['pointerdown', 'keydown', 'input'].forEach(n => document.addEventListener(n, () => { ultimoTocco = Date.now(); }, true));
  const puoRicaricare = () => !campoFrase.value.trim() && statoVoce === 'fermo' && !foglioAperto() && !(S && S.staSuonando()) && ($('toast').hidden || $('toastAzione').hidden);
  function ricarica() {
    let g = {};
    try { g = JSON.parse(sessionStorage.getItem(CHIAVE_AGG) || '{}'); } catch (e) { g = {}; }
    if (g.da === VERSIONE && g.volte >= 2 && Date.now() - g.quando < 300000) return false;
    try { sessionStorage.setItem(CHIAVE_AGG, JSON.stringify({ da: VERSIONE, volte: g.da === VERSIONE ? (g.volte || 0) + 1 : 1, quando: Date.now() })); } catch (e) {}
    // prima si chiude l'audio per bene: su iOS quello della pagina di prima resterebbe a metà (come in Conti, 24/11/2026)
    if (S && S.aperto()) Promise.race([S.riposa(), new Promise(ok => setTimeout(ok, 700))]).then(() => location.reload());
    else location.reload();
    return true;
  }
  function ricaricaSePuoi(senzaAttesa) {
    if (!versionePronta || !puoRicaricare()) return false;
    if (!senzaAttesa && !document.hidden && (Date.now() - ultimoTocco < 2000 || window.scrollY > 80 || schedaAttiva !== 'Oggi')) return false;
    return ricarica();
  }
  function prontaLaNuova() {
    if (versionePronta) return;
    versionePronta = true;
    if (ricaricaSePuoi()) return;
    clearInterval(timerPronta);
    timerPronta = setInterval(() => { if (ricaricaSePuoi()) clearInterval(timerPronta); }, 2000);
  }
  function versioneDelServiceWorker(reg) {
    const sw = (reg && reg.active) || navigator.serviceWorker.controller;
    if (!sw) return Promise.resolve(null);
    return new Promise(ok => {
      const canale = new MessageChannel();
      canale.port1.onmessage = e => ok(e.data);
      sw.postMessage('versione', [canale.port2]);
      setTimeout(() => ok(null), 3000);
    });
  }
  async function versionePubblicata() {
    try {
      const r = await fetch('sw.js?controllo=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return null;
      const m = (await r.text()).match(/const VERSIONE = '([^']+)'/);
      return m ? m[1] : null;
    } catch (e) { return null; }
  }
  function aspettaAttivo(sw, ms) {
    return new Promise(ok => {
      if (!sw) return ok();
      const guarda = () => { if (sw.state === 'activated' || sw.state === 'redundant') ok(); };
      sw.addEventListener('statechange', guarda);
      guarda();
      setTimeout(ok, ms);
    });
  }
  async function installa(reg, v) {
    const ce = async r => (await versioneDelServiceWorker(r) || '') >= v;
    await reg.update().catch(() => {});
    await aspettaAttivo(reg.installing || reg.waiting, 60000);
    if (await ce(reg)) return true;
    const forzata = await navigator.serviceWorker.register('sw.js?v=' + v, { updateViaCache: 'none' }).catch(() => null);
    if (!forzata) return false;
    await aspettaAttivo(forzata.installing || forzata.waiting, 60000);
    return ce(forzata);
  }
  function controllaVersione() {
    if (versionePronta) return Promise.resolve('pronta');
    if (controlloInCorso) return controlloInCorso;
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return Promise.resolve('nessuna');
    controlloInCorso = (async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return 'nessuna';
      const attiva = await versioneDelServiceWorker(reg);
      if (attiva && attiva > VERSIONE) { prontaLaNuova(); return 'pronta'; }
      const v = await versionePubblicata();
      if (!v) return 'senza rete';
      if (v <= VERSIONE) return 'ultima';
      if (!(await installa(reg, v))) return 'non arrivata';
      prontaLaNuova();
      return 'pronta';
    })().catch(() => 'non arrivata').finally(() => { controlloInCorso = null; });
    return controlloInCorso;
  }
  async function cercaAggiornamenti() {
    chiudiFoglio();
    mostraToast('Cerco la versione nuova…');
    const esito = await controllaVersione();
    if (esito === 'pronta') { if (puoRicaricare()) { mostraToast('Aggiorno…'); setTimeout(() => { if (!ricarica()) mostraToast('Non riesco a ricaricare adesso: riprova tra un minuto'); }, 300); } else mostraToast('Versione nuova pronta: si mette da sola appena finisci'); return; }
    mostraToast({ 'senza rete': 'Senza rete: ci riprova da sola quando torna', 'non arrivata': 'Non è arrivata: ci riprova da sola tra poco', nessuna: 'Qui gli aggiornamenti non si controllano' }[esito] || 'È già l\'ultima versione');
  }
  (function avvisoAggiornata() {
    const k = CHIAVE + '.versioneVista';
    let prima = null;
    try { prima = localStorage.getItem(k); localStorage.setItem(k, VERSIONE); } catch (e) { prima = null; }
    if (!prima || prima >= VERSIONE) return;
    const avvisa = () => mostraToast('✓ Aggiornata da sola' + (NOVITA ? '. Novità: ' + NOVITA : ''), null, null, NOVITA ? 4500 : 4000);
    if (!document.hidden) { setTimeout(avvisa, 500); return; }
    const quando = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', quando); setTimeout(avvisa, 500); };
    document.addEventListener('visibilitychange', quando);
  })();

  // il giorno cambia mentre l'app è aperta (o riaperta il mattino dopo)
  let giornoAperto = oggi();
  mettiFissi(giornoAperto);
  if (stato.fissiDaMettere) {
    // i fissi aggiunti oggi dall'aggiornamento entrano anche in oggi (se non li ha già detti)
    mettiFissi(giornoAperto, (stato.fissi || []).filter(f => stato.fissiDaMettere.includes(f.cibo)));
    delete stato.fissiDaMettere;
    scrivi();
  }
  function nuovoGiorno() {
    const o = oggi();
    if (o === giornoAperto) return;
    if (giornoVisto === giornoAperto) giornoVisto = o;
    giornoAperto = o;
    LETTURE.clear();   // «lunedì», «ieri»: cambiano col giorno
    mettiFissi(o);
    disegnaOggi();
  }
  // dopo più di 20 minuti fuori dall'app si riparte da oggi (il 01/12 una frase di stamattina era finita in ieri)
  let fuoriDa = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { fuoriDa = Date.now(); return; }
    nuovoGiorno();
    if (fuoriDa && Date.now() - fuoriDa > 20 * 60000 && giornoVisto !== oggi() && !campoFrase.value.trim()) { giornoVisto = oggi(); disegnaOggi(); }
  });
  window.addEventListener('pageshow', () => nuovoGiorno());
  window.addEventListener('focus', () => nuovoGiorno());
  setInterval(nuovoGiorno, 60000);

  // ================================================================ il bodybuilder del giorno e le foto (30/11/2026)
  // Sua richiesta: «delle belle immagini di bodybuilder importanti… al posto del santo il bodybuilder del giorno, magari
  // una citazione motivazionale presa tassativamente da bodybuilder». campioni/campioni.json lo fa fai_campioni.py: foto
  // da Wikimedia Commons con licenza libera (autore e licenza nei crediti), frasi da Wikiquote con la loro fonte,
  // tradotte in italiano (l'originale si legge toccandola). Ogni giorno un altro campione, e a giro le sue frasi.
  let CAMPIONI = null, fotoOra = null;
  const numeroGiorno = s => Math.round(daIso(s).getTime() / 86400000);
  function ordineCampioni() {   // un ordine fisso ma mescolato, così due giorni di fila non sono simili
    const h = s => { let x = 2166136261; for (const ch of s) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
    // solo chi ha almeno una frase con la fonte (Jay Cutler è solo una foto)
    return CAMPIONI.filter(c => c.frasi && c.frasi.length).sort((a, b) => h(a.id) - h(b.id));
  }
  function campioneDi(s) {
    if (!CAMPIONI || !CAMPIONI.length) return null;
    const ordine = ordineCampioni(), n = numeroGiorno(s);
    if (!ordine.length) return null;
    const c = ordine[((n % ordine.length) + ordine.length) % ordine.length];
    const giro = Math.floor(n / ordine.length);
    return { c, f: c.frasi[((giro % c.frasi.length) + c.frasi.length) % c.frasi.length] };
  }
  const modoFoto = () => pref.foto || 'giorno';
  // dal 01/12/2026 ogni campione ha una lista di foto (anche vuota: chi non ne ha di libere mostra la brace).
  // fotoOra = { c, f }: il campione e la sua foto in alto.
  function scegliFoto(nuovaApertura) {
    if (!CAMPIONI || modoFoto() === 'nessuna') return null;
    if (modoFoto() === 'caso') {
      if (fotoOra && !nuovaApertura) return fotoOra;
      const tutte = CAMPIONI.flatMap(c => (c.foto || []).map(f => ({ c, f })));
      const altre = tutte.filter(x => !fotoOra || x.f.f !== fotoOra.f.f);
      return altre.length ? altre[Math.floor(Math.random() * altre.length)] : null;
    }
    const g = campioneDi(oggi());
    return g && g.c.foto && g.c.foto.length ? { c: g.c, f: g.c.foto[0] } : null;
  }
  function mettiFoto(x) {
    const f = $('foto');
    document.body.classList.toggle('con-foto', !!x);
    if (!x) { f.classList.remove('pronta'); f.style.backgroundImage = ''; fotoOra = null; return; }
    if (fotoOra && fotoOra.f.f === x.f.f && f.classList.contains('pronta')) return;
    fotoOra = x;
    const img = new Image();
    img.onload = () => { if (fotoOra !== x) return; f.style.backgroundImage = 'url("campioni/' + x.f.f + '")'; f.classList.add('pronta'); };
    img.onerror = () => { if (fotoOra === x) { document.body.classList.remove('con-foto'); f.classList.remove('pronta'); } };
    img.src = 'campioni/' + x.f.f;
    $('fotoNome').textContent = x.c.nome;
  }
  function disegnaCampione() {
    const g = campioneDi(oggi());
    const b = $('campione');
    b.hidden = !g;
    if (!g) return;
    $('campioneNome').textContent = 'Bodybuilder del giorno · ' + g.c.nome;
    $('campioneFrase').textContent = '«' + g.f.it + '»';
  }
  // la scheda: le sue foto in una galleria da scorrere col dito (sua richiesta del 01/12/2026), poi titoli e frasi
  function schedaCampione(corpo, c, frasi) {
    const foto = c.foto || [];
    if (foto.length) {
      const gal = el('div', 'galleria' + (foto.length > 1 ? ' piu-foto' : ''));
      for (const f of foto) {
        const d = el('div', 'galleria-foto');
        d.style.backgroundImage = 'url("campioni/' + f.f + '")';
        gal.appendChild(d);
      }
      corpo.appendChild(gal);
      // 02/12/2026: con Tom Platz «appare solamente un'immagine, non si possono scorrere le altre»: su Commons ce n'è una
      // sola con licenza libera (le altre sono di fotografi e riviste). Lo si dice, se no sembra una galleria rotta.
      const conto = el('p', 'galleria-conto', foto.length > 1 ? '1 di ' + foto.length + ' · scorri per le altre' : 'L\'unica sua foto con licenza libera');
      const credito = el('p', 'nota', '');
      // i pallini (02/12/2026): si vede a colpo d'occhio che ci sono altre foto e a quale sei
      const pallini = el('div', 'galleria-pallini', '');
      if (foto.length > 1) for (let i = 0; i < foto.length; i++) pallini.appendChild(el('span', i === 0 ? 'on' : '', ''));
      const aggiorna = () => {
        const passo = Math.max(1, (gal.firstChild ? gal.firstChild.offsetWidth : gal.clientWidth) + 10);
        const n = Math.min(foto.length - 1, Math.max(0, Math.round(gal.scrollLeft / passo)));
        [...pallini.children].forEach((p, i) => p.classList.toggle('on', i === n));
        if (foto.length > 1) conto.textContent = (n + 1) + ' di ' + foto.length + (n === 0 ? ' · scorri per le altre' : '');
        credito.textContent = 'Foto: ' + foto[n].autore + ' · ' + foto[n].licenza + (foto[n].locale ? '' : ' (Wikimedia Commons)');
      };
      gal.addEventListener('scroll', aggiorna, { passive: true });
      if (foto.length > 1) corpo.appendChild(pallini);
      corpo.appendChild(conto);
      aggiorna();
      corpo.appendChild(el('p', 'nota', c.titoli));
      for (const f of frasi) {
        corpo.appendChild(el('p', 'citazione', '«' + f.it + '»'));
        corpo.appendChild(el('p', 'originale', '“' + f.en + '”'));
        corpo.appendChild(el('p', 'nota', 'Fonte: ' + f.fonte));
      }
      corpo.appendChild(credito);
      return;
    }
    corpo.appendChild(el('p', 'nota', c.titoli + ' · nessuna foto libera da mostrare'));
    for (const f of frasi) {
      corpo.appendChild(el('p', 'citazione', '«' + f.it + '»'));
      corpo.appendChild(el('p', 'originale', '“' + f.en + '”'));
      corpo.appendChild(el('p', 'nota', 'Fonte: ' + f.fonte));
    }
  }
  function apriCampione() {
    const g = campioneDi(oggi());
    if (!g) return;
    apriFoglio(g.c.nome, corpo => {
      schedaCampione(corpo, g.c, [g.f]);
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-secondario', 'Tutti i campioni', apriFoto));
      corpo.appendChild(r);
    });
  }
  $('campione').addEventListener('click', () => { if (S && pref.suonoCampione !== false && statoVoce !== 'ascolto') S.suona('campione'); apriCampione(); });
  function apriFoto() {
    apriFoglio('Foto e campioni', corpo => {
      const g = el('div', 'elenco-azioni');
      for (const [k, nome, nota] of [['giorno', '💪 Il campione del giorno', 'La foto di chi ha la frase di oggi'],
        ['caso', '🎲 A caso', 'Una foto diversa ogni volta che apri l\'app'], ['nessuna', '⬛ Nessuna foto', 'Solo la brace']]) {
        const b = tasto('azione', '', () => { pref.foto = k; scriviPref(); mettiFoto(scegliFoto(true)); chiudiFoglio(); });
        const tx = el('span', 'tx', nome); tx.appendChild(el('small', '', nota));
        b.appendChild(tx);
        b.setAttribute('aria-pressed', String(modoFoto() === k));
        g.appendChild(b);
      }
      corpo.appendChild(g);
      if (!CAMPIONI) return;
      corpo.appendChild(el('div', 'sottotitolo', 'I campioni (' + CAMPIONI.length + ')'));
      const m = el('div', 'miniature');
      for (const c of CAMPIONI) {
        const b = tasto('', '', () => apriFoglio(c.nome, c2 => schedaCampione(c2, c, c.frasi)));
        if (c.mini) b.style.backgroundImage = 'url("campioni/' + c.mini + '")';
        else { b.classList.add('senza-foto'); b.appendChild(el('b', '', c.nome.split(' ').map(p => p[0]).join(''))); }
        b.appendChild(el('span', '', c.nome + (c.foto && c.foto.length > 1 ? ' · ' + c.foto.length : '')));
        m.appendChild(b);
      }
      corpo.appendChild(m);
    });
  }
  let uscitaFoto = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { uscitaFoto = Date.now(); return; }
    // «a caso»: una foto nuova tornando sull'app dopo almeno 3 minuti, come gli sfondi di Conti
    if (avvioProtetto) { disegnaCampione(); return; }
    if (modoFoto() === 'caso' && Date.now() - uscitaFoto > 180000) mettiFoto(scegliFoto(true));
    else if (modoFoto() === 'giorno') mettiFoto(scegliFoto());
    disegnaCampione();
  });
  fetch('campioni/campioni.json').then(r => r.ok ? r.json() : null).then(d => {
    if (!Array.isArray(d) || !d.length) return;
    CAMPIONI = d;
    disegnaCampione();
    if (!avvioProtetto) mettiFoto(scegliFoto(true));
  }).catch(() => {});

  // ================================================================ suoni (01/12/2026)
  // Sua richiesta: «aggiungi anche i suoni come in Che Conti Devastanti, ma a tema dell'applicazione». Stesso motore
  // (suoni.js, quello collaudato sul suo iPhone il 25/11: non si tocca senza la sua diagnosi), suoni nuovi da
  // registrazioni CC0. La sigla all'apertura: subito se l'iPhone lo lascia fare, se no al primo tocco entro 12 s (mai sul
  // microfono); tornando dopo almeno 3 minuti, di nuovo. Salvare un pasto: il morso (o lo sfrigolio); se con quel pasto
  // arriva all'obiettivo del giorno, la fanfara. Il peso: il bilanciere sul rack. Il campione: la folla. Elimina: la carta.
  let CREDITI_SUONI = null;
  const sceltaS = (lista, v, base) => (S && lista.some(a => a.id === v) ? v : base);
  const suonoSigla = () => sceltaS(S ? S.SIGLE : [], pref.suonoSigla, 'sigla-arena');
  const suonoSalva = () => sceltaS(S ? S.SALVA : [], pref.suonoSalva, 'salva-morso');
  function suonaGesto(nome) { if (S && pref.suoniGesti !== false && statoVoce !== 'ascolto') S.suona(nome); }
  let togliSigla = null, nascostaDa = 0;
  function sigla() {
    if (!S) return;
    if (togliSigla) { togliSigla(); togliSigla = null; }
    if (pref.siglaAccesa === false) return;
    const nome = suonoSigla();
    S.provaSubito(nome).then(subito => {
      if (pref.siglaSubito !== subito) { pref.siglaSubito = subito; scriviPref(); }
      if (subito) return;
      togliSigla = S.alPrimoTocco(e => {
        togliSigla = null;
        const t = e && e.target && e.target.closest ? e.target : null;
        if (statoVoce === 'ascolto' || (t && t.closest('#microfono'))) return;
        if (t && t.closest('#campione, #salva, #pesoSalva, #pesoVeloceSalva')) return;   // quei tasti hanno il loro suono
        S.suona(nome);
      }, 12000);
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (!S) return;
    if (document.hidden) { nascostaDa = Date.now(); return; }
    if (nascostaDa && Date.now() - nascostaDa > 180000) sigla();
  });
  function apriSuoni() {
    if (!S) return;
    apriFoglio('Suoni', corpo => {
      const levette = el('div', 'elenco-azioni');
      for (const [chiave, testo] of [['siglaAccesa', 'Sigla all\'apertura'], ['suoniGesti', 'Salva, peso ed elimina'], ['suonoCampione', 'La folla sul campione']]) {
        const acceso = pref[chiave] !== false;
        const b = tasto('azione', '', () => { pref[chiave] = !acceso; scriviPref(); S.nota(testo + ': ' + (!acceso ? 'acceso' : 'spento')); apriSuoni(); });
        b.append(el('span', 'ic', acceso ? '🔊' : '🔇'), el('span', 'tx', testo));
        b.lastChild.appendChild(el('small', '', acceso ? 'Acceso: tocca per spegnere' : 'Spento: tocca per accendere'));
        levette.appendChild(b);
      }
      corpo.appendChild(levette);
      const gruppo = (titolo, lista, attuale, salvaScelta) => {
        corpo.appendChild(el('div', 'sottotitolo', titolo));
        const g = el('div', 'elenco-azioni');
        for (const a of lista) {
          const b = tasto('azione', '', () => { salvaScelta(a.id); scriviPref(); S.suona(a.id); apriSuoni(); });
          b.append(el('span', 'ic', '▶'), el('span', 'tx', a.nome));
          b.setAttribute('aria-pressed', String(a.id === attuale));
          b.dataset.suono = a.id;
          g.appendChild(b);
        }
        corpo.appendChild(g);
      };
      gruppo('Sigla', S.SIGLE, suonoSigla(), id => { pref.suonoSigla = id; });
      corpo.appendChild(el('p', 'nota', pref.siglaSubito === true ? 'Su questo iPhone parte appena apri l\'app.' : pref.siglaSubito === false ? 'Su questo iPhone parte al primo tocco.' : 'Parte all\'apertura o al primo tocco.'));
      gruppo('Quando salvi un pasto', S.SALVA, suonoSalva(), id => { pref.suonoSalva = id; });
      corpo.appendChild(el('div', 'sottotitolo', 'Gli altri'));
      const altri = el('div', 'scelte');
      for (const [id, nome] of [['peso', '🏋️ Peso'], ['campione', '📣 Campione'], ['obiettivo', '🎉 Obiettivo'], ['elimina', '🗑️ Elimina']]) {
        const b = tasto('', '▶ ' + nome, () => S.suona(id));
        b.dataset.suono = id;
        altri.appendChild(b);
      }
      corpo.appendChild(altri);
      const sal = S.salute();
      corpo.appendChild(el('p', 'nota', 'Col silenzioso non suonano.' + (sal.chiesti ? ' Persi ' + sal.persi + ' su ' + sal.chiesti + '.' : '')));
      const r = el('div', 'riga-tasti');
      r.appendChild(tasto('tasto-secondario', 'Copia diagnosi', () => copia('Versione ' + VERSIONE + '\n' + S.diario(), 'Diagnosi copiata: incollala a Claude')));
      corpo.appendChild(r);
    });
  }
  if (S) {
    S.nota('aperta ' + VERSIONE + ' · sigla ' + (pref.siglaAccesa === false ? 'spenta' : suonoSigla()));
    if (!avvioProtetto) S.prepara([suonoSigla(), suonoSalva(), 'peso', 'campione', 'obiettivo', 'elimina']);
    sigla();
    fetch('suoni/suoni.json').then(r => r.ok ? r.json() : null).then(d => { if (Array.isArray(d)) CREDITI_SUONI = d; }).catch(() => {});
  }

  // ================================================================ via
  segna('disegno');
  disegnaOggi();
  rileggi();
  avvisoMemoria();
  setTimeout(() => segna('aperta'), 0);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const avevaController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', async () => {
      if (!avevaController || versionePronta) return;
      const v = await versioneDelServiceWorker();
      if (v && v <= VERSIONE) return;
      prontaLaNuova();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
    setTimeout(controllaVersione, 1500);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { ricaricaSePuoi(true); return; }
      if (!ricaricaSePuoi(true)) controllaVersione();
    });
    window.addEventListener('online', () => controllaVersione());
    setInterval(() => { if (!document.hidden) controllaVersione(); }, 120000);
  }

  // per il banco di prova
  window.__alim = {
    versione: VERSIONE, stato: () => stato, pref: () => pref, testoClaude, testoEsportazione, importaTesto, applicaProfilo,
    dispendio, tendenza, ritmo, vai, cambiaGiorno, salva, rileggi, anteprima: () => anteprima, statoVoce: () => statoVoce,
    controllaVersione, versionePronta: () => versionePronta, soliteSpese, oggi, frasiDaSistemare, elencoCopie, apriCopie,
    ridisegna: () => { scrivi(); disegnaOggi(); }, mettiFissi, obiettiviDel, statoMemoria, compatta, espandi, apriCalendario, apriCercaPasti, apriDispensa, apriAlimento, diFila, riassuntoSettimana, testoSettimana, apriSettimana
  };
})();
