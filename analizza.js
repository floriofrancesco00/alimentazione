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
    return String(t || '').replace(/pur[èéÈÉ]/gi, 'purea')   // «purè» senza accento sarebbe «pure» (= anche)
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[’'`´‘]/g, ' ')
      // «1/2 pizza», «½ torta», «1/4 di torta» (15/12/2026): la barra spariva e restava «1 2»
      .replace(/(\d) ?(?:½|1\/2)(?!\d)/g, '$1.5').replace(/½|(^|[^\d/])1\/2(?![\d/])/g, '$1 mezzo ')
      .replace(/(?:¼|(^|[^\d/])1\/4(?![\d/]))(?: di)?/g, '$1 un quarto di ').replace(/(?:¾|(^|[^\d/])3\/4(?![\d/]))(?: di)?/g, '$1 tre quarti di ')
      .replace(/(\d),(\d)/g, '$1.$2')          // «1,5» è un numero, non una virgola
      .replace(/(\d)\s*%/g, '$1 ')
      .replace(/(\d)([a-z])/g, '$1 $2')         // «200g» → «200 g»
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/(\D):/g, '$1 , ')              // «sushi: 6 nigiri…»: i due punti chiudono un titolo (non «13:30»)
      .replace(/[^a-z0-9.,;+\s]/g, ' ')
      .replace(/\.(?!\d)/g, ' . ')
      .replace(/([,;+])/g, ' $1 ')
      .replace(/\s+/g, ' ').trim();
  }
  // la radice di una parola: plurali e femminili insieme («banane» = «banana», «pesche» = «pesca»)
  // parole che con la regola generale si confonderebbero: «pesche» (frutta) e «pesce» darebbero tutte e due «pesc»
  // 02/12/2026: anche girella (merendina) e girello (manzo), parmigiana e parmigiano, galletto e galletta, ciliegine
  // (mozzarella) e ciliegini (pomodori)
  const ECCEZIONI = { pesce: 'pesce_', pesci: 'pesce_', girella: 'girella_', girelle: 'girella_',
    parmigiana: 'parmigiana_', parmigiane: 'parmigiana_', galletto: 'galletto_', galletti: 'galletto_',
    ciliegina: 'ciliegina_', ciliegine: 'ciliegina_', ciliegino: 'ciliegino_', ciliegini: 'ciliegino_',
    // «6 digestive» (il biscotto) e «un digestivo» (il liquore) avevano la stessa radice (11/12/2026)
    digestive: 'digestive_',
    // il bufalo (la carne) e la bufala (la mozzarella), 17/12/2026
    bufalo: 'bufalo_', bufali: 'bufalo_' };
  const RADICI = new Map();   // le stesse parole tornano migliaia di volte: la radice si calcola una volta sola (15/12/2026)
  function rad(p) {
    let r = RADICI.get(p);
    if (r === undefined) { r = calcolaRad(p); if (RADICI.size < 30000) RADICI.set(p, r); }
    return r;
  }
  function calcolaRad(p) {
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
    'pizzeria trattoria fuori ' +
    // 01/12/2026 sera: «quindi fai metà di tutto questo», «composta da»
    'fai fa fate calcola calcolare conta contare considera considerare metti mettere segna segnare dividi dividere tutto ' +
    'tutti questo questa quello quella composta composto composte ' +
    // 02/12/2026, «che» e «saltato» non capiti: le parole di contorno di una frase detta, una volta per tutte
    'che cui chi quale quali quanto quanta quanti quante come quando dove mentre se pero sia nemmeno neanche neppure ' +
    'nonche ovviamente esattamente probabilmente sinceramente veramente davvero proprio piuttosto abbastanza molto ' +
    'parecchio parecchi troppo troppa troppi troppe altro altra altri altre stesso stessa stessi stesse ' +
    'tanto tanta tanti tante tantissimo tantissima tantissimi tantissime molto molta molti molte parecchia parecchie ' +
    'io tu lui lei noi voi loro gli lo le ce ve si ti vi mi ne lo la li le mio mia ' +
    'cinese giapponese indiano indiana messicano messicana thailandese asporto domicilio ' +
    'glovo deliveroo justeat naturale frizzante liscia mensa ufficio lavoro palestra scherma treno macchina auto ' +
    'amici amico amica ragazza fidanzata famiglia nonni zii non so sai preciso precisione esatto esatta sicuro sicura ' +
    'ho hai ha abbiamo hanno avevo aveva avevamo avrei avremmo ebbi sono sei siamo ero eri eravamo sara sarei saremmo ' +
    'faccio fai facciamo facevo faceva farei faro fatto fatta presa preso prendero prendo prendevo bevuto bevevo berro ' +
    'saltato saltata saltati saltate salto saltero skippato skippata ' +
    'voglio volevo vorrei devo dovevo dovrei posso potevo potrei penso pensavo credevo ricordo ricordavo dimenticato ' +
    'dimenticata scordato scordata aggiunto aggiunta aggiungi aggiungo aggiungere segna segnato segnata ripeto detto ' +
    'dico dire provato provata assaggiato assaggiata finito finita finisco iniziato iniziata cominciato cominciata ' +
    'comprato comprata ordinato ordinata servito servita offerto offerta portato portata ' +
    'mangiando bevendo mangiamo mangiate mangiava mangiavo mangeremo mangiarlo mangiarla mangiata mangiato ' +
    'sempre mai spesso ultimamente solito solita soliti solite normalmente generalmente ' +
    'domani dopodomani settimana scorsa scorso prossima prossimo mezzogiorno mezzanotte ore ora minuti ' +
    'esempio cosa cose roba fatto sopra sotto vicino lontano dietro davanti accanto fino ' +
    'grazie ciao allora appunto inoltre poi infine ultimo ultima'
  ).split(' '));
  // 02/12/2026: una parola che sembra un verbo («saltato», «finito», «dimenticavo») o un avverbio («velocemente») non è
  // un alimento sconosciuto. Fanno eccezione i piatti che finiscono come i verbi e che la base non ha ancora.
  const PIATTI_COME_VERBI = new Set(('burrito burritos mojito margarita granita spremuta tagliata grigliata aranciata ' +
    'limonata affettato affettati brasato bollito fritto fritti fritta panato panata panati panate tonnato gratinato ' +
    'stufato sformato gelato macinato macinata trito sorbetto frappe frullato frullata centrifugato centrifugata ' +
    'estratto passata insalata frittata patata crostata cioccolata marmellata piadina tapenade').split(' '));
  const sembraVerbo = p => p.length >= 6 && !PIATTI_COME_VERBI.has(p) &&
    /(at[oaie]|ut[oaie]|it[oaie]|ando|endo|are|ere|ire|avo|evo|ivo|avamo|evamo|ivamo|avano|evano|erei|eremo|iamo|mente)$/.test(p);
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
    // 15/12/2026 sera: dettando «…torta salata composta da» e fermandosi lì, la parola dopo non c'è (undefined) e numeroParola
    // andava in eccezione a metà dettatura. Una parola che non c'è non è un numero.
    if (typeof p !== 'string' || !p) return null;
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
    quadratino: 5, quadretto: 5, riga: 20, tavoletta: 100, pallina: 60, gusto: 60, cono: null, coppetta: null, coppa: null, grappolo: 150,
    acino: 5, mazzo: 250, gambo: 40, filetto: null, trancio: null, braciola: null, panetto: null, nido: 25, calice: 150,
    pinta: 500, boccale: 500, shot: 40, cubetto: 10, scaglie: 10, spolverata: 5, contorno: null, monoporzione: 25,
    rosetta: 60, michetta: 60, ciabatta: 90, biscotto: null, caramella: 4, cioccolatino: 12, barretta: null, unita: null,
    capsula: 1, compressa: 1, cespo: 300, cartoccio: null, spiedino: null };
  // plurali delle unità → singolare
  const UNITA_PLURALI = { spiedini: 'spiedino', cespi: 'cespo', cartocci: 'cartoccio', cucchiai: 'cucchiaio', cucchiaini: 'cucchiaino', cucchiaiate: 'cucchiaiata', tazze: 'tazza',
    tazzine: 'tazzina', bicchieri: 'bicchiere', bicchierini: 'bicchierino', fette: 'fetta', fettine: 'fettina', pezzi: 'pezzo',
    vasetti: 'vasetto', scatolette: 'scatoletta', scatole: 'scatola', barattoli: 'barattolo', misurini: 'misurino',
    dosi: 'dose', manciate: 'manciata', piatti: 'piatto', piattini: 'piattino', porzioni: 'porzione', ciotole: 'ciotola',
    scodelle: 'scodella', panini: 'panino', spicchi: 'spicchio', noci: 'noce', pizzichi: 'pizzico', lattine: 'lattina',
    bottiglie: 'bottiglia', bottigliette: 'bottiglietta', mestoli: 'mestolo', confezioni: 'confezione', pacchetti: 'pacchetto',
    buste: 'busta', bustine: 'bustina', sacchetti: 'sacchetto', cestini: 'cestino', vaschette: 'vaschetta',
    quadratini: 'quadratino', quadretti: 'quadretto', righe: 'riga', tavolette: 'tavoletta', palline: 'pallina',
    gusti: 'gusto', coni: 'cono', coppette: 'coppetta', coppe: 'coppa', grappoli: 'grappolo', acini: 'acino', mazzi: 'mazzo', gambi: 'gambo',
    filetti: 'filetto', tranci: 'trancio', braciole: 'braciola', panetti: 'panetto', nidi: 'nido', calici: 'calice',
    pinte: 'pinta', boccali: 'boccale', cubetti: 'cubetto', rosette: 'rosetta', michette: 'michetta', ciabatte: 'ciabatta',
    biscotti: 'biscotto', caramelle: 'caramella', cioccolatini: 'cioccolatino', barrette: 'barretta', scoops: 'scoop',
    capsule: 'capsula', compresse: 'compressa', unita: 'unita', grappolini: 'grappolo', bicchierone: 'bicchiere',
    pugno: 'manciata', pugni: 'manciata', pugnetto: 'manciata', pugnata: 'manciata' };
  const unitaDi = p => (p in PESO || p in PORZIONI) ? p : (UNITA_PLURALI[p] || null);
  // «l», «g», «ml»…: unità solo subito dopo un numero («l'olio» non è un litro d'olio)
  const SIGLE = new Set(['g', 'gr', 'grm', 'kg', 'hg', 'ml', 'cl', 'dl', 'l', 'lt']);

  // misure a parole: moltiplicano la porzione
  const MISURE = { piccolo: 0.7, piccola: 0.7, piccoli: 0.7, piccole: 0.7, piccolino: 0.6, piccolina: 0.6, medio: 1, media: 1,
    medi: 1, medie: 1, normale: 1, grande: 1.3, grandi: 1.3, abbondante: 1.3, abbondanti: 1.3, grosso: 1.3, grossa: 1.3,
    bello: 1.2, scarso: 0.8, scarsa: 0.8, scarsi: 0.8, scarse: 0.8, doppio: 2, doppia: 2, doppi: 2, doppie: 2, triplo: 3,
    tripla: 3, enorme: 1.6, enormi: 1.6, gigante: 1.6, mini: 0.5, assaggio: 0.3, abbondantissimo: 1.6, abbondantissima: 1.6,
    poco: 0.5, poca: 0.5, pochino: 0.4, pochina: 0.4 };

  // cotto e crudo, se l'alimento ha l'altra versione
  const COTTO = /^(cott[oaie]|less[oaie]|bollit[oaie]|grigliat[oaie]|griglia|ferri|piastra|arrost[oi]|forno|vapore|saltat[oaie]|padella|cucinat[oaie]|scottat[oaie]|stufat[oaie])$/;
  const CRUDO = /^(crud[oaie]|secc[oaie]|secchi|secche|pesat[oaie])$/;

  // separatori fra un alimento e l'altro
  const SEPARATORI = new Set([',', ';', '+', 'e', 'ed', 'con', 'col', 'coi', 'piu', 'poi', 'insieme', '.', 'accompagnato',
    'accompagnata', 'contorno']);
  const CON = new Set(['con', 'col', 'coi']);
  // quanti pezzi sono (08/12/2026 sera): coi grammi detti («panino 150 g», «insalata 200 g», «hamburger 200 g») il numero
  // sono i grammi, non i pezzi. Erano 150 panini (12 kg di pane), 16 kg di insalata, 6 kg di formaggio su un hamburger.
  const pezziDi = v => v.come === 'peso' || v.come === 'grammi' || /^(g|gr|grammi|kg|etti?|chil[oi]|ml|cl|l|litr[oi]|millilitri)$/.test(v.unita || '') ? 1 : Math.max(1, v.n || 1);
  // 09/12/2026: «pasta al ragù con il grana 120 grammi», «riso con olio e grana 80 grammi», «pasta con un cucchiaio d'olio
  // e due cucchiai di grana 120 grammi»: i grammi detti IN FONDO, dopo un formaggio o un condimento, sono della pasta o del
  // riso. Erano 120 g di grana (o sparivano col formaggio dentro il piatto). Solo coi grammi in fondo («grana 120 grammi»):
  // «120 grammi di grana» detto così resta grana.
  const condimentoFuoriScala = v => {
    const c = PER_ID[v.cibo];
    if (!c || v.sconosciuto || !(v.come === 'peso' || v.come === 'grammi') || !(v.g >= 40)) return false;
    if (!(['condimenti', 'latticini'].includes(c.cat) || /^(olio|burro|olio_semi)$/.test(c.id))) return false;
    if (/^(latte|latte_|yogurt|ricotta|mozzarella|burrata|stracchino|fiocchi|skyr|kefir|panna)/.test(c.id)) return false;
    const t = (v.testo || '').trim();
    return !/^(?:(?:e|ed|con|col|poi|circa|tipo|sono|erano) )*\d/.test(t) && /\d+(?:\.\d+)? ?(?:g|gr|grammi|etti?)$/.test(t);
  };
  const baseCereale = c => !!c && (/^(pasta|pasta_integrale|riso)$/.test(c.id) ||
    (!!c.ric && !c.zuppa && /^(pasta|pasta_integrale|riso)$/.test((c.ric[0] || [])[0]) && (c.ric[0] || [])[1] >= 70));
  // i formati di pasta (08/12/2026 sera): davanti a un condimento conosciuto sono «pasta»
  const FORMATI = 'pasta|spaghetti|spaghettini|spaghettoni|penne|pennette|fusilli|rigatoni|maccheroni|linguine|farfalle|' +
    'mezze maniche|mezzemaniche|paccheri|orecchiette|bucatini|tortiglioni|sedanini|trofie|ditalini|conchiglie|casarecce|' +
    'strozzapreti|ziti|calamarata|mafaldine|bigoli|pici|tonnarelli|gnocchetti sardi|gnocchetti|malloreddus|fregola|' +
    'tagliatelle|fettuccine|pappardelle|tagliolini|maltagliati|vermicelli|lumaconi|chitarra|spaghetti alla chitarra|' +
    'reginette|garganelli|cavatelli|fusilloni|penne rigate|pipe|gramigna|stelline|anelletti';
  // «caffè senza zucchero», «a pranzo niente pasta»: quello che segue non si conta (02/12/2026)
  const NEGA = new Set(['senza', 'niente', 'nessun', 'nessuna', 'nessuno', 'perche', 'siccome', 'poiche']);

  // ------------------------------------------------------------------ pasti e giorno
  const PASTI_FRASI = [
    // lo spuntino di mezzanotte (03/12/2026 sera): un pasto suo, dopo cena
    [/\b(spuntin[oi] (di|della|a|dopo) mezzanotte|di mezzanotte|a mezzanotte|dopo (la )?mezzanotte|verso mezzanotte|nel cuore della notte|in piena notte|nella notte|di notte|stanotte|questa notte|ieri notte|l altra notte)\b/, 'mezzanotte'],
    [/\b(pre|prima del(l|la)?) ?(allenamento|workout|palestra|scherma|partita)\b/, 'spuntino'],
    [/\b(post|dopo (la |l |il )?)(allenamento|workout|palestra|scherma|partita)\b/, 'spuntino'],
    [/\bdopo ?cena\b/, 'spuntino'],
    [/\bdurante (la |l |il )?(allenamento|workout|palestra|scherma|partita)\b/, 'spuntino'],
    [/\b(meta pomeriggio|nel pomeriggio|di pomeriggio|pomeriggio)\b/, 'spuntino'],
    [/\bprima di (dormire|andare a letto|andare a dormire)\b/, 'spuntino'],
    [/\b(la sera|di sera|in serata|alla sera|nella serata|stasera|questa sera)\b/, 'cena'], [/\b(a mezzogiorno|all ora di pranzo)\b/, 'pranzo'],
    [/\bcolazion[ei]\b/, 'colazione'], [/\bbrunch\b/, 'pranzo'], [/\bpranz[oi]\b/, 'pranzo'],
    [/\b(cen[ae]|cenato)\b/, 'cena'], [/\b(spuntin[oi]|merend[ae]|snack|aperitivo)\b/, 'spuntino']
  ];
  const PASTI = ['colazione', 'pranzo', 'spuntino', 'cena', 'mezzanotte'];

  // ------------------------------------------------------------------ i valori detti da lui (16/12/2026)
  // «barretta energetica 23 grammi di carboidrati»: aveva letto l'etichetta e voleva segnare quelli. L'app ci metteva una
  // barretta ai cereali più un Red Bull di 23 g («energetica»). Ora comandano i valori detti, ma solo quando è chiaro che
  // sono un'etichetta letta, se no si rompono frasi di tutti i giorni (16/12 pomeriggio: «2 scoop da 30 g di proteine»
  // spariva, «yogurt greco 0 grammi di grassi» valeva 0 kcal):
  //   - i carboidrati detti, o due valori insieme: quello che non dice vale 0 (sua richiesta);
  //   - solo le proteine: contano solo dopo una barretta e cambiano le proteine, il resto resta (se no sono la whey);
  //   - solo le calorie: dopo «da», o dopo una barretta;
  //   - solo i grassi, o tutto zero («0 grassi»): è il tipo di prodotto, non si tocca niente.
  // Vanno subito dopo l'alimento (dopo una barretta anche con la virgola); uno scoop o un misurino restano una quantità.
  const SEGNAPOSTO = 'abcdefgh';
  const MACRO = String.raw`\d+(?:\.\d+)? ?(?:g|gr|grammi) (?:di )?(?:carboidrati|carbo|carbs|proteine|grassi)`;
  const KCAL = String.raw`\d+(?:\.\d+)? ?(?:kcal|calorie|chilocalorie)`;
  function valoriDetti(t, detti) {
    const uno = '(?:' + MACRO + '|' + KCAL + ')';
    const gruppo = new RegExp(' (?:(?:che )?(?:ha|contiene|sono) |(da|con|di|per) )?(' + uno + '(?:(?: ,| e| ed| piu| \\+)? (?:di )?' + uno + ')*)(?= )', 'g');
    return t.replace(gruppo, (m, conn, valori, off, tutto) => {
      if (detti.length >= SEGNAPOSTO.length) return m;
      const v = {};
      for (const x of valori.matchAll(new RegExp('(\\d+(?:\\.\\d+)?) ?(?:g |gr |grammi )?(?:di )?(carboidrati|carbo|carbs|proteine|grassi|kcal|calorie|chilocalorie)', 'g')))
        v[/^carb/.test(x[2]) ? 'c' : x[2] === 'proteine' ? 'p' : x[2] === 'grassi' ? 'gr' : 'k'] = parseFloat(x[1]);
      const quanti = Object.keys(v).length;
      // «0 g di grassi»: descrive il prodotto. Si toglie, se no lo zero diventa il peso dell'alimento
      if (Object.values(v).every(x => !x)) return v.k === undefined ? ' ' : m;
      const prima = tutto.slice(0, off).trim();
      if (!prima || /(^| )(scoops?|misurin[oi]|dos[ei]|cucchiai[a-z]*|bustin[ae]|polvere)$/.test(prima)) return m;
      const barretta = /barrett[ae][^,.;+]*[ ,]*$/.test(prima);
      const attaccato = barretta || !/(^| )([,.;+]|e|ed|poi|piu|ho|abbiamo|mangiato|preso|bevuto|fatto)$/.test(prima);
      if (!attaccato) return m;
      if (quanti === 1 && v.gr !== undefined) return ' ';
      if (quanti === 1 && v.p !== undefined && !barretta) return m;
      if (quanti === 1 && v.k !== undefined && !(conn === 'da' || barretta)) return m;
      v.ciascuno = conn === 'da';
      v.detto = m.trim();
      detti.push(v);
      return ' zzvalori' + SEGNAPOSTO[detti.length - 1];
    });
  }
  // il segnaposto si fonde nell'alimento che ha davanti (o, se la frase comincia coi valori, in quello dopo)
  function applicaDetti(voci, detti) {
    const r1 = x => Math.round(x * 10) / 10;
    for (let i = 0; i < voci.length; i++) {
      const m = voci[i];
      if (!/^detto_/.test(m.cibo || '')) continue;
      const d = detti[SEGNAPOSTO.indexOf(m.cibo.slice(6))];
      const v = voci[i - 1];
      // senza un alimento subito prima quello che ha detto non sparisce: resta come parte non capita
      if (!d || !v || v.sconosciuto || v.detto || /^detto_/.test(v.cibo || '') || v.pasto !== m.pasto) {
        Object.assign(m, { sconosciuto: true, parole: d ? d.detto : '', k: 0, p: 0, c: 0, gr: 0, g: 0 });
        continue;
      }
      voci.splice(i, 1); i--;
      // «due barrette da 23 g di carboidrati»: ognuna
      const n = d.ciascuno && v.come === 'pezzi' && v.n > 1 ? v.n : 1;
      const scritti = [];
      if (d.c !== undefined) scritti.push(r1(d.c * n) + ' g di carboidrati');
      if (d.p !== undefined) scritti.push(r1(d.p * n) + ' g di proteine');
      if (d.gr !== undefined) scritti.push(r1(d.gr * n) + ' g di grassi');
      if (scritti.length === 1 && d.p !== undefined && d.k === undefined) {
        // solo le proteine di una barretta: cambiano quelle, il resto dell'alimento resta
        const p = r1(d.p * n);
        Object.assign(v, { k: Math.round(Math.max(4 * p, v.k + 4 * (p - v.p))), p });
      } else if (scritti.length) {
        const p = r1((d.p || 0) * n), c = r1((d.c || 0) * n), gr = r1((d.gr || 0) * n);
        Object.assign(v, { p, c, gr, fib: 0, k: Math.round(d.k !== undefined ? d.k * n : 4 * p + 4 * c + 9 * gr) });
      } else {
        const f = v.k > 0 ? d.k * n / v.k : 0;
        scritti.push(Math.round(d.k * n) + ' kcal');
        Object.assign(v, { k: Math.round(d.k * n), p: r1(v.p * f), c: r1(v.c * f), gr: r1(v.gr * f), fib: r1((v.fib || 0) * f) });
      }
      const nome = String(v.nome).replace(/\s*\(.*\)\s*$/, '');
      Object.assign(v, { nome: nome + ' (' + scritti.join(', ').replace(/\./g, ',') + ')', stima: false, detto: true, dentro: undefined });
    }
    return voci;
  }

  // ------------------------------------------------------------------ l'indice degli alimenti
  let CIBI = [], PER_ID = {}, INDICE = new Map(), SINGOLE = new Map(), FRASI_SEP = [], SEP_PER_PRIMA = new Map(), MAX_LUNG = 1;
  let PORZ_MIE = {};   // { 'pasta': 120, 'pasta|piatto': 120 }: le porzioni corrette a mano
  // per i nomi scritti con una lettera sbagliata (08/12/2026): tutte le radici dei nomi, e i nomi di due o più parole
  // per la parte senza l'ultima (SEGUE) o senza la prima (PRECEDE)
  let PAROLE_NOTE = new Set(), SEGUE = new Map(), PRECEDE = new Map();
  // la chiave di un nome: le radici delle parole che contano, in fila
  const chiaveDi = parole => parole.filter(p => p && !vuota(p) && !SEPARATORI.has(p)).map(rad);
  const chiave = t => chiaveDi(norm(t).split(' '));

  function carica(cibi, extra) {
    extra = extra || {};
    CIBI = (cibi || []).concat(extra.cibiMiei || []);
    PER_ID = {};
    INDICE = new Map(); SINGOLE = new Map(); FRASI_SEP = []; MAX_LUNG = 1;
    PAROLE_NOTE = new Set(); SEGUE = new Map(); PRECEDE = new Map();
    PORZ_MIE = Object.assign({}, extra.porzioni || {});
    IGNORA = new Set((extra.ignora || []).map(w => norm(w)));
    // 15/12/2026: QUI l'app restava ferma 3-4 secondi a ogni apertura (sul PC) dal 10/12, e sull'iPhone Safari la chiudeva. Per
    // non mettere due volte lo stesso nome si confrontava ognuno con tutti gli altri: coi piatti di pasta e riso i nomi sono
    // passati da 3.000 a 10.000 e il lavoro è cresciuto col quadrato. Ora i nomi già messi stanno in un insieme.
    // `prova_avvio.py` ferma la pubblicazione se il caricamento torna lento.
    const giaMessi = new Map();   // alimento → i suoi nomi con un separatore già messi
    const metti = (testo, c, debole, imparato) => {
      const pulite = norm(testo).split(' ');
      const k = chiaveDi(pulite);
      if (!k.length) return;
      const id = k.join(' ');
      for (const p of k) PAROLE_NOTE.add(p);
      for (const p of pulite) PAROLE_NOTE.add(rad(p));
      // i nomi con dentro un separatore si incollano prima di dividere la frase («pasta e fagioli»); dal 24/12/2026 anche
      // quelli con «senza»: «latte senza lattosio» era latte e basta, perché dopo «senza» la frase non conta più niente
      const tutte = pulite.filter(p => p !== ',' && p !== ';');
      if (tutte.some(p => SEPARATORI.has(p) || NEGA.has(p))) {
        const parole = tutte.map(rad), nome = parole.join(' ');
        if (!giaMessi.has(c)) giaMessi.set(c, new Set());
        if (!giaMessi.get(c).has(nome)) { giaMessi.get(c).add(nome); FRASI_SEP.push({ parole, c }); }
      }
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
    // 08/12/2026 sera: ogni piatto di pasta si può dire anche con la pasta integrale («pasta integrale al pomodoro»)
    for (const c of CIBI) {
      if (!c.ric || !/^(pasta|pasta_integrale)$/.test((c.ric[0] || [])[0]) || c.zuppa) continue;
      for (const s of c.s || []) {
        const m = /^pasta (al|alla|allo|ai|agli|alle|all|in) (.+)$/.exec(norm(s));
        if (m) metti('pasta integrale ' + m[1] + ' ' + m[2], c, false);
        // 09/12/2026: anche senza «al» e con «con» («pasta olio e grana», «pasta con olio e grana» → «pasta integrale…»)
        else if (/^pasta (?!integral)[a-z]/.test(norm(s))) metti('pasta integrale ' + norm(s).slice(6), c, false);
      }
    }
    for (const im of extra.imparati || []) {
      const c = PER_ID[im.cibo];
      if (c) metti(im.parole, c, false, true);
    }
    // i segnaposto dei valori detti da lui (`valoriDetti`): non sono alimenti, non escono nelle ricerche
    for (const l of SEGNAPOSTO) {
      const c = { id: 'detto_' + l, n: 'zzvalori' + l, k: 0, p: 0, c: 0, g: 0, d: 1 };
      PER_ID[c.id] = c;
      metti(c.n, c, false);
      const z = { id: 'zuppadi_' + l, n: 'zzzuppa' + l, k: 0, p: 0, c: 0, g: 0, d: 1 };   // quelli di `componiZuppe`
      PER_ID[z.id] = z;
      metti(z.n, z, false);
    }
    FRASI_SEP.sort((a, b) => b.parole.length - a.parole.length);
    // gli stessi nomi, nello stesso ordine, divisi per la prima parola: leggendo una frase si guardano solo quelli che possono andare
    SEP_PER_PRIMA = new Map();
    for (const f of FRASI_SEP) {
      if (!SEP_PER_PRIMA.has(f.parole[0])) SEP_PER_PRIMA.set(f.parole[0], []);
      SEP_PER_PRIMA.get(f.parole[0]).push(f);
    }
    caricaAnimali();
    for (const [id, hit] of INDICE) {
      if (hit.n < 2 || hit.debole) continue;
      const k = id.split(' ');
      const testa = k.slice(0, -1).join(' '), coda = k.slice(1).join(' ');
      if (!SEGUE.has(testa)) SEGUE.set(testa, []);
      SEGUE.get(testa).push({ w: k[k.length - 1], hit });
      if (!PRECEDE.has(coda)) PRECEDE.set(coda, []);
      PRECEDE.get(coda).push({ w: k[0], hit });
    }
  }
  // una parola scritta male che il nome conosce: ignota, lunga almeno 5 lettere, a una lettera (due se è lunga) da quella giusta
  const scrittaMale = (r, giusta) => r.length >= 5 && !PAROLE_NOTE.has(r) && r !== giusta && distanza(r, giusta) <= (r.length >= 7 ? 2 : 1);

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
  // parole vere che somigliano a un cibo ma non lo sono («cervello fritto» era frutta, «salad» salame)
  const NON_SOMIGLIA = new Set('fritt salad saporit condit ripien gratinat cott crud fresc secc pront congelat panat impanat bollit tostat tritat arrotolat'.split(' '));
  function quasiUguale(p) {
    if (NON_SOMIGLIA.has(p)) return null;
    if (p.length < 4) return null;
    // 17/12/2026: era troppo larga e metteva cibi mai detti («petto» = pesto, «chianina» = funghi, «ribeye» = ribes, «piccione» =
    // ricciola, «strano» = sorana). Meglio «non l'ho capito» di un alimento inventato: due lettere diverse solo nelle parole
    // lunghe, e l'inizio della parola deve essere quello (tranne una lettera sola in una parola di almeno 7)
    let migliore = null;
    const d0 = p.length >= 8 ? 2 : 1;
    for (const [k, c] of SINGOLE) {
      const inizio = p[0] === k[0] && p[1] === k[1];
      if (!inizio && !(p.length >= 7 && k.length >= 6) && !(p.length >= 5 && (p === k.slice(1) || k === p.slice(1)))) continue;
      if (p.length < 5 && k.length < 5 && p.length !== k.length + 1 && k.length !== p.length + 1) continue;
      const d = distanza(p, k);
      if (d > 1 && (!inizio || Math.abs(p.length - k.length) > 1)) continue;
      if (d <= d0 && (!migliore || d < migliore.d)) migliore = { c, d, k };
    }
    return migliore;
  }

  // grammi delle cose in un'insalata (una porzione, non un contorno) e il succo di ogni frutto in una centrifuga
  const IN_INSALATA = { insalata: 60, lattuga: 60, iceberg: 60, romana: 60, valeriana: 40, rucola: 30, radicchio: 50, indivia: 50,
    crescione: 30, pomodori: 60, pomodorini: 60, carote: 40, cetrioli: 50, finocchio: 60, peperoni: 40, cipolla: 15, cipollotto: 15,
    ravanelli: 30, sedano: 30, mais: 30, olive: 15, mozzarella: 60, mozzarelline: 50, feta: 40, tonno: 50, tonno_olio: 50,
    verdura: 50, legumi: 60, pesce: 60, latticini: 40, uova: 50, secca: 10, carne: 80, salumi: 40, frutta: 60 };
  // la testa di una zuppa nella frase, e quello che dentro una zuppa non è un piatto a parte (03/12/2026 sera)
  const ZUPPA_TESTA = '(?:zupp[ae]|minestr[ae]|minestrone|vellutat[ae])(?: (?:tradizional[ei]|knorr|star|pront[ae]|confezionat[ae]|' +
    'del contadino|contadina|calda|surgelat[ae]|in brick|di legumi|di cereali|ai cereali|di verdure))*|passat[oi] di verdur[ae]';
  const INSALATA_TESTA = '(?:insalat[ae](?: mist[ae])?|insalatona)';
  const DENTRO_ZUPPA = new Set(['orzo', 'farro', 'quinoa', 'couscous', 'riso', 'pasta', 'avena']);
  const SUCCO_DI = { carote: 'succo_carota', mela: 'succo_mela', arancia: 'succo_arancia', ananas: 'succo_ananas', pompelmo: 'succo_pompelmo' };
  // grammi di una farcitura in un panino (per categoria) e dei condimenti su una pizza intera da 330 g (03/12/2026 sera)
  const FARCITURA = { salumi: 50, carne: 100, pesce: 50, latticini: 30, verdura: 25, condimenti: 15, uova: 50,
    mozzarella: 60, mozzarella_bufala: 60, mozzarella_light: 60, burrata: 60, stracciatella: 40, stracchino: 40, squacquerone: 40 };
  const SU_PIZZA = { salumi: 40, carne: 50, pesce: 40, latticini: 40, verdura: 40, condimenti: 10, uova: 50, snack: 60,
    rucola: 15, olive: 15, acciughe: 10, pomodori_secchi: 25, carciofini: 30, nduja: 20, cipolla: 30, pomodorini: 50,
    parmigiano: 10, grana_padano: 10, patatine_fritte: 60, patatine_sacchetto: 60, cime_rapa: 50, fiori_zucca: 30, olio: 5 };

  // ------------------------------------------------------------------ il minestrone fatto di quello che dice (17/12/2026)
  // Sua richiesta: «800 grammi di minestrone con ceci, patate, cipolla, aglio, carote» valeva come un minestrone qualsiasi,
  // gli ingredienti sparivano. «Minestrone» da solo resta la ricetta di sempre; se dice cosa c'è dentro, i grammi si
  // dividono fra quelle cose e le calorie sono le loro, in una voce sola con le parti in `dentro`. Vale anche per minestra,
  // minestrino, zuppa, vellutata, passato e crema di verdure. Quelle confezionate (Knorr, Findus…) restano la loro etichetta.
  // - chi ha i suoi grammi («con 150 g di ceci») li tiene; gli altri si dividono il resto secondo quanto se ne mette di solito;
  // - circa un terzo è acqua di cottura, e c'è un filo d'olio (1,5%) se non dice «senza olio»: sono stime.
  // Nel testo la lista diventa un segnaposto subito dopo la zuppa, come per i valori detti.
  const Z_TESTA = /(^| )(minestron[ei]|minestrin[aoei]|minestr[ae]|zupp[ae]|zuppett[ae]|vellutat[ae]|passat[oi]|crem[ae])((?: (?:di verdur[ae](?: mist[ae])?|di legumi(?: misti)?|di cereali|ai cereali|contadin[ao]|rustic[ao]|casalingh?[ao]|cald[ao]|dens[ao]|frullat[ao]|legger[ao]|fatt[ao] in casa|di (?:mia )?(?:mamma|madre|nonna)))*)((?:(?: ,)? (?:da |di )?\d+(?:\.\d+)? ?(?:g|gr|grammi|ml))?)(?= )/g;
  const Z_CONN = /^(?: ,)?(?: (?:e|che|dove|in cui|e|era|erano|era fatt[ao]|sono|ci|con))* ?(?:(con dentro|c erano dentro|c era dentro|dentro c erano|dentro c era|dentro ci sono|c erano|c era|ci sono|contenente|contenev[ao]|contiene|a base di|(?:fatt|preparat|compost|realizzat|cucinat)[aoie] (?:con|di|da|a base di)|con|col|coi)|(di|d|ai|alle|al|alla)|(,)) (?:(?:il|lo|la|i|gli|le|dei|delle|degli|del|della|un po di) )?/;
  const Z_FERMA = /^(ho|abbiamo|poi|dopo|inoltre|infine|per|a|oggi|ieri|stasera|stamattina|mangiato|preso|bevuto|insieme|accanto|contorno|piatto|piatti|porzione|bicchiere|fetta|fette|tazza|colazione|pranzo|cena|spuntino|merenda|come|secondo|ne|§\d|¤\d+|;|\.|:)$/;
  const Z_PIATTO = / (al forno|fritt[aeio]|grigliat[aeio]|alla griglia|arrosto|pure|purea|insalata|in padella|gratinat[aeio]|crud[aeio]|contorno|ripassat[aeio]|alla piastra|in scatola a parte) /;
  const Z_CEREALI = /^(orzo|farro|quinoa|couscous|riso|riso_integrale|pasta|pasta_integrale|avena|miglio|bulgur|grano_saraceno|amaranto|kamut)$/;
  const Z_NO = /^(hummus|tofu|tempeh|seitan|burger_vegetale|patate_forno|pure|insalata|crescione|alga)$/;
  const Z_SALUMI = /^(pancetta|speck|guanciale|lardo|salsiccia|pancetta_affumicata|bacon|prosciutto_crudo)$/;
  // quanto se ne mette di solito, in proporzione (grammi in una pentola per due piatti)
  const Z_PESI = { patate: 80, patate_lesse: 80, patate_dolci: 80, verdure: 180, zucca: 120, carote: 50, cipolla: 25, porro: 40, scalogno: 15, cipollotto: 20, aglio: 2, sedano: 25,
    pomodori: 40, pomodorini: 40, passata: 40, piselli: 50, mais: 30, lenticchie_secche: 25, pancetta: 15, speck: 15, guanciale: 15, lardo: 8, bacon: 15, prosciutto_crudo: 15,
    salsiccia: 40, crostini: 15, parmigiano: 8, grana_padano: 8, pecorino: 8, funghi: 40, peperoni: 40, spinaci: 50, bietole: 50 };
  const pesoZuppa = c => Z_PESI[c.id] || (c.cat === 'legumi' ? 60 : Z_CEREALI.test(c.id) ? 30 : c.cat === 'carne' || c.cat === 'pesce' ? 60 : c.cat === 'latticini' ? 10 : 60);

  // «ceci», «100 g di patate», «mezza cipolla»: le voci di un pezzetto della lista, o null se non è roba da zuppa
  function ingredienteZuppa(seg) {
    if (/^(?:(?:dei|di|i|tante|varie|altre) )?(legumi|legumi misti|legumi vari)$/.test(seg)) return ['fagioli', 'ceci', 'lenticchie'].map(id => ({ c: PER_ID[id], w: 25 })).filter(x => x.c);
    if (/^(?:(?:dei|di|i|vari|altri) )?(cereali|cereali misti|cereali vari)$/.test(seg)) return ['orzo', 'farro'].map(id => ({ c: PER_ID[id], w: 15 })).filter(x => x.c);
    if (/^(?:(?:le|qualche|un po di|varie) )?(spezie|erbe|erbe aromatiche|erbette aromatiche|aromi|odori|brodo|brodo vegetale|brodo di verdure|brodo di pollo|brodo di carne|acqua|dado)$/.test(seg)) return [];
    if (Z_PIATTO.test(' ' + seg + ' ')) return null;
    const r = analizza(seg, { dentroRicetta: true });
    if (!r.voci.length || r.avvisi.some(a => a.ignote && a.ignote.length)) return null;
    const out = [];
    for (const v of r.voci) {
      const c = PER_ID[v.cibo];
      if (v.sconosciuto || !c || v.dentro) return null;
      if (c.id === 'senza_calorie') continue;
      const suo = v.come !== 'porzione' || (v.misura && v.misura !== 1);
      out.push({ c, g: suo ? v.g : null, peso: v.come === 'peso' || v.come === 'grammi', w: pesoZuppa(c) });
    }
    return out;
  }
  const daZuppa = c => (c.cat === 'legumi' || c.cat === 'verdura' || Z_CEREALI.test(c.id) || /^(passata|olio|pomodori_pelati)$/.test(c.id)) && !c.insalata && !Z_NO.test(c.id);

  function componiZuppe(t, zuppe) {
    let da = 0;
    // «minestrone di verdure 500 g» è un minestrone, e ne contava due; «minestrone con parmigiano 300 g»: i grammi sono del piatto
    t = t.replace(/ (minestron[ei]) di verdur[ae](?: mist[ae])?(?= \d| *$)/g, ' $1')
      .replace(/ (minestron[ei]|minestr[ae]|zupp[ae]|vellutat[ae]) (?:con|e) ((?:il |del |un po di )?(?:parmigiano|grana|pecorino|crostini)(?: grattugiato)?) (\d{3,4}) ?(?:g|gr|grammi)(?= )/g, ' $1 $3 g con $2');
    for (let giro = 0; giro < 12 && zuppe.length < SEGNAPOSTO.length; giro++) {
      Z_TESTA.lastIndex = da;
      const m = Z_TESTA.exec(t);
      if (!m) break;
      const fineTesta = m.index + m[0].length;
      da = fineTesta;
      const dopo = t.slice(fineTesta);
      // «minestrone (ceci, patate, carote)», «minestrone ceci patate carote»: la lista attaccata, senza «con»
      let conn = Z_CONN.exec(dopo);
      if (!conn) { const h = conosce(dopo.trim().split(' ')[0] || ''); if (h && daZuppa(h.c)) conn = [' ']; }
      if (!conn || /^(?: ,)? (tradizional|knorr|star |findus|orogel|pront|confezionat|surgelat|in brick|in busta|liofilizzat|del super)/.test(dopo)) continue;
      const testa = m[2], forte = !!conn[1], di = !!conn[2];
      if (/^(crem|passat)/.test(testa) && !forte && !di && !/verdur/.test(m[3])) continue;
      // «passato di verdure di/con…» sì; «ho passato…», «crema con…» no
      if (/^crem/.test(testa) && !di && !/verdur/.test(m[3])) continue;
      if (/^passat/.test(testa) && !di && !/verdur/.test(m[3])) continue;
      const toks = dopo.slice(conn[0].length).split(' ').filter(Boolean);
      // i pezzetti della lista, con dove finiscono
      const segs = [];
      let cur = [], sep = 'con', k = 0, ferma = false;
      for (; k <= toks.length && !ferma; k++) {
        const w = toks[k];
        const tagl = w === undefined || /^(,|e|ed|\+|piu|con|senza)$/.test(w) || Z_FERMA.test(w);
        if (!tagl) { cur.push(w); continue; }
        if (w === 'senza') {
          if (cur.length) segs.push({ s: cur.join(' '), sep, fine: k });
          const q = toks.slice(k + 1, k + 3).join(' ');
          if (/^(olio|grassi|condimento|condire)\b/.test(q)) { segs.push({ senzaOlio: true, sep, fine: k + 2 }); k += 1; cur = []; sep = ','; continue; }
          cur = []; break;
        }
        if (cur.length) segs.push({ s: cur.join(' '), sep, fine: k });
        cur = [];
        if (w !== undefined && Z_FERMA.test(w)) { ferma = true; break; }
        sep = w;
      }
      // letti uno per uno; i grammi in fondo («…, 400 g», «carote 500 g») possono essere quelli del piatto
      const pre = t.slice(0, m.index + m[1].length);
      const conPeso = /\d/.test(m[4]) || / \d+(?:\.\d+)? ?(?:g|gr|grammi|ml|etto|etti|kg|chil[oi]|litr[oi])(?: abbondanti| circa)? (?:di |d |del |della |dello )?$/.test(' ' + pre);
      let tot = null, senzaOlio = false;
      const buono = l => !!l && l.every(y => daZuppa(y.c) || Z_SALUMI.test(y.c.id));
      for (const x of segs) {
        if (x.senzaOlio) continue;
        const q = x.s.match(/^(?:(?:da|di|circa|erano|sono|in tutto|totale) )*(\d+(?:\.\d+)?) ?(?:g|gr|grammi|ml)(?: (?:in tutto|totali|circa|di (?:minestr|zupp|vellut|pass|crem)[a-z]*))*$/);
        if (q) { x.totale = +q[1]; continue; }
        x.l = ingredienteZuppa(x.s);
        x.ok = buono(x.l);
        const f = x.s.match(/^([a-z][a-z ]*?) (?:(?:da|circa|sono|erano) )?(\d+(?:\.\d+)?) ?(?:g|gr|grammi|ml)(?: (?:in tutto|totali|circa))?$/);
        if (f) { x.coda = +f[2]; x.lb = ingredienteZuppa(f[1]); }
        x.mezzo = !!x.l && !x.ok && x.sep !== 'e' && x.sep !== 'ed' && x.l.every(y => !y.peso && ['carne', 'salumi', 'latticini', 'pesce'].includes(y.c.cat));
        // «e un piatto di…» è già fermato; «e una mela» non è da zuppa e ferma la lista
      }
      // «ceci, patate, carote 500 g»: i grammi in fondo, i primi che dice, sono quelli del piatto. Se dopo viene un altro
      // ingrediente («ceci 100 g, patate 200 g») sono del suo
      const c0 = segs.findIndex(x => x.s && /\d/.test(x.s));
      if (!conPeso && c0 >= 0 && segs[c0].coda >= 100 && segs[c0].coda <= 2000 && buono(segs[c0].lb) && !(segs[c0 + 1] && segs[c0 + 1].ok)) {
        tot = segs[c0].coda; segs[c0].l = segs[c0].lb; segs[c0].ok = true;
      }
      // fino a dove arriva la lista: un pollo o un formaggio in mezzo alle verdure ci sta, in fondo no
      let fine = -1; const fuori = [];
      const usati = [];
      for (let i = 0; i < segs.length; i++) {
        const x = segs[i];
        if (x.senzaOlio) { if (usati.length) { senzaOlio = true; fine = i; } continue; }
        if (x.totale) { if (!usati.length || x.totale < 100 || conPeso || tot) break; tot = x.totale; fine = i; continue; }
        if (x.ok) { usati.push(x); fine = i; continue; }
        const segue = segs.slice(i + 1).some(y => y.ok);
        if (segue && x.mezzo) { usati.push(x); fine = i; continue; }
        // in fondo alla lista: il formaggio grattugiato e i crostini stanno nel piatto; la carne o il pesce senza grammi pure,
        // se la lista non era già chiusa da una «e» («con ceci, patate e pollo» sì, «con ceci e patate, pollo» no)
        if (forte && usati.length && x.l && x.l.length && !/^(un|uno|una|due|tre|\d)/.test(x.s) && (x.l.every(y => /^(parmigiano|grana_padano|grana|pecorino|crostini)$/.test(y.c.id)) ||
          (usati.length > 1 && !segs.slice(0, i).some(y => y.sep === 'e' || y.sep === 'ed') && x.l.every(y => (y.g === null || y.g === undefined) && ['carne', 'salumi', 'pesce'].includes(y.c.cat))))) { usati.push(x); fine = i; continue; }
        // una parola sola che non conosce, in mezzo alla lista: resta da insegnargli, ma non spezza il minestrone
        if (segue && i > 0 && !x.l && /^[a-z]+$/.test(x.s) && !conosce(x.s)) { fuori.push(x.s); continue; }
        break;
      }
      if (fine < 0 || !usati.length) continue;
      const voci = usati.flatMap(x => x.l);
      const veri = [...new Set(voci.filter(x => x.c.id !== 'olio').map(x => x.c.id))];
      // quella parte del testo com'è detta, per capire se è già il nome di un piatto («minestra di pasta e patate»)
      const testo = toks.slice(0, segs[fine].fine).join(' ');
      const testoN = testo.replace(/ (?:da )?\d+(?:\.\d+)? ?(?:g|gr|grammi|ml)$/, '');
      const nota = conosce(testa + ' ' + (conn[1] || conn[2] || '') + ' ' + testoN) || conosce(testa + ' ' + testoN);
      if (!veri.length || (nota && !nota.debole && !voci.some(x => x.peso) && veri.length < 3 && !/^minestron/.test(testa))) continue;
      if (nota && !nota.debole && veri.length === 1 && !voci.some(x => x.peso)) continue;
      if (veri.length === 1 && !forte) continue;
      if (!forte && !di && (voci.some(x => x.g !== null && x.g !== undefined) || usati.some(x => !x.ok))) continue;   // «minestrone, 200 g di ceci»: un'altra cosa
      if (/^crem/.test(testa) && usati.some(x => x.l.some(y => !/^(legumi|verdura)$/.test(y.c.cat) && y.c.id !== 'olio'))) continue;
      let resto = toks.slice(segs[fine].fine).join(' '), quota = 1;
      // «… ne ho mangiato metà», «… ne ho mangiati 400 g»: gli ingredienti sono della pentola
      const ne = resto.match(/^(?:[,.;] |e |poi )*(?:io )?ne ho (?:mangiat|pres)[oaie] (?:solo |circa |piu o meno )*(?:(?:la )?(meta|mezz[oa]|un terzo|un quarto|due terzi|tre quarti)|(\d+(?:\.\d+)?) ?(?:g|gr|grammi|ml))(?= |$)/);
      if (ne) {
        resto = resto.slice(ne[0].length).trim();
        if (ne[2]) tot = +ne[2]; else quota = { meta: 0.5, mezzo: 0.5, mezza: 0.5, 'un terzo': 1 / 3, 'un quarto': 0.25, 'due terzi': 2 / 3, 'tre quarti': 0.75 }[ne[1]];
      }
      zuppe.push({ testa, voci, tot, quota, senzaOlio, una: veri.length === 1, lista: testo });
      const nuova = /^minestrin/.test(testa) ? 'minestrone' : /^crem|^passat/.test(testa) ? 'vellutata' : /^zuppett/.test(testa) ? 'zuppa' : testa;
      const inizio = pre + nuova + (/^(vellutat|crem|passat)/.test(testa) ? '' : m[3]) + m[4] + ' , zzzuppa' + SEGNAPOSTO[zuppe.length - 1];
      t = inizio + fuori.map(x => ' , ' + x).join('') + ' , ' + resto + ' ';
      da = inizio.length;
    }
    return t.replace(/ minestrin[oi](?= |$)/g, ' minestrone');
  }

  // i grammi del piatto divisi fra quello che c'è dentro
  function applicaZuppe(voci, zuppe) {
    const r1 = x => Math.round(x * 10) / 10;
    for (let i = 0; i < voci.length; i++) {
      if (!/^zuppadi_/.test(voci[i].cibo || '')) continue;
      const z = zuppe[SEGNAPOSTO.indexOf(voci[i].cibo.slice(8))], v = voci[i - 1], cv = v && PER_ID[v.cibo];
      voci.splice(i, 1); i--;
      if (!z || !cv || !cv.zuppa || v.dentro) continue;
      const passata = /^(vellutat|crem|passat)/.test(z.testa), ACQUA = passata ? 0.3 : 0.35;
      let parti = z.voci.map(x => ({ c: x.c, g: x.g === undefined ? null : x.g, w: x.w }));
      // un ingrediente solo («minestrone con ceci»): il minestrone di sempre, con quella cosa in più
      if (z.una && cv.ric) {
        const id = z.voci.find(x => x.c.id !== 'olio').c.id;
        parti = parti.map(x => x.c.id === id ? Object.assign(x, { w: x.w * 1.5 }) : x)
          .concat(cv.ric.filter(([r]) => r !== id && r !== 'olio' && PER_ID[r]).map(([r, g]) => ({ c: PER_ID[r], g: null, w: g * (r === 'verdure' ? 0.6 : 1) })));
      }
      // la stessa cosa detta due volte («legumi, ceci») è una parte sola
      const unite = [];
      for (const x of parti) { const y = unite.find(u => u.c.id === x.c.id); if (!y) unite.push(x); else if (x.g !== null) y.g = (y.g || 0) + x.g; }
      parti = unite;
      const beve = x => Z_CEREALI.test(x.c.id) ? 2.3 : /_secch/.test(x.c.id) ? 2.2 : 1;   // i cereali crudi si bevono l'acqua
      const fissi = parti.filter(x => x.g !== null), liberi = parti.filter(x => x.g === null);
      const suoi = v.come === 'peso' || v.come === 'grammi';
      let T = z.tot || v.g;
      const F = () => fissi.reduce((s, x) => s + x.g * beve(x), 0), W = liberi.reduce((s, x) => s + x.w * beve(x), 0);
      // senza il peso del piatto, gli ingredienti pesati dicono quanto viene grande
      if (!suoi && !z.tot && fissi.length) T = Math.max(liberi.length ? T : 0, (F() + (liberi.length ? W : 0)) / (1 - ACQUA));
      // più ingredienti che piatto: sono quelli della pentola, e lui ne ha mangiato una parte
      if (F() > T * 0.95) { const f = T * (1 - ACQUA) / (F() + W); fissi.forEach(x => { x.g *= f; }); }
      const olio = parti.find(x => x.c.id === 'olio');
      const filo = z.senzaOlio || olio ? 0 : T * 0.015;
      const spazio = liberi.length ? Math.max(T * (1 - ACQUA) - F() - filo, Math.min(W, T * 0.15), 0) : 0;
      for (const x of liberi) x.g = x.c.id === 'olio' ? T * 0.015 : spazio * x.w / W;
      if (filo && PER_ID.olio) parti.push({ c: PER_ID.olio, g: filo });
      const dentro = parti.map(({ c, g }) => { const q = g / 100;
        return { cibo: c.id, nome: c.n.replace(/\s*\(.*?\)\s*/g, ' ').trim(), g: r1(g), k: Math.round(c.k * q), p: r1(c.p * q), c: r1(c.c * q), gr: r1(c.g * q), fib: r1((c.fib || 0) * q) }; });
      const solidi = parti.reduce((s, x) => s + x.g, 0);
      if (solidi > T) T = solidi;
      if (T - solidi >= 1) dentro.push({ cibo: 'senza_calorie', nome: 'Acqua di cottura', g: r1(T - solidi), k: 0, p: 0, c: 0, gr: 0, fib: 0 });
      const ids = z.voci.map(x => x.c.id), somma = k => dentro.reduce((s, x) => s + (x[k] || 0), 0);
      const legumi = z.voci.some(x => x.c.cat === 'legumi'), cereali = ids.some(x => Z_CEREALI.test(x));
      let id = v.cibo;
      if (passata) id = 'vellutata';
      else if (/^zupp/.test(z.testa)) id = cereali ? 'zuppa_cereali' : legumi ? 'zuppa_legumi' : 'minestrone';
      else id = ids.some(x => /^pasta/.test(x)) ? 'minestrone_pasta' : ids.some(x => /^riso/.test(x)) ? 'minestrone_riso' : 'minestrone';
      if (!PER_ID[id]) id = v.cibo;
      const NOME = { mi: /^minestra$|^minestre$/.test(z.testa) ? 'Minestra' : /^minestrin/.test(z.testa) ? 'Minestrino' : 'Minestrone', zu: 'Zuppa', ve: 'Vellutata', pa: 'Passato', cr: 'Crema' }[z.testa.slice(0, 2)];
      const nomi = [...new Set(z.voci.filter(x => x.c.id !== 'olio').map(x => x.c.n.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase()))];
      const elenco = nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi[0];
      Object.assign(v, { cibo: id, nome: NOME + (z.una ? ' con ' : ': ') + elenco, g: r1(T), k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')),
        fib: r1(somma('fib')), stima: true, fonte: 'piatto', dentro, composta: true, testo: ((v.testo || '') + ' con ' + z.lista).replace(/ ,/g, ',') });
      if (z.tot || T !== v.g) v.come = 'peso';
      if (z.quota && z.quota !== 1) Object.assign(v, ricalcola(v, v.g * z.quota));
    }
    return voci;
  }

  // ------------------------------------------------------------------ i menù del fast food (17/12/2026)
  // «menu Big Mac»: panino, patatine e bibita. Le patatine e la bibita che dice lui vincono («con patatine grandi e coca
  // zero»); se non le dice sono patatine medie e Coca-Cola media, e si cambiano o si tolgono toccandole.
  const FAST = '(?:big mac|bigmac|mc ?chicken|crispy mc ?bacon|mc ?bacon|filet o fish|mc ?crispy|cheeseburger|doppiocheeseburger|hamburger|whopper|doublewhopper|mc ?nuggets?|nuggets?|chicken burger|panino|mc ?donald(?: ?s)?|mc|burger king)';
  const BIBITE = 'coca cola|cocacola|coca|fanta|sprite|pepsi|te freddo|estathe|bibita|aranciata';
  function menuFastFood(t) {
    const pezzi = t.split(/( (?:\.|;|poi|dopo|inoltre|infine|colazione|pranzo|cena|spuntino|merenda|stasera|stamattina) )/);
    for (let i = 0; i < pezzi.length; i += 2) {
      let p = ' ' + pezzi[i].trim() + ' ';
      const happy = / happy ?meal /.test(p);
      if (!happy && !(/ menu /.test(p) && new RegExp(' ' + FAST + ' ').test(p))) { pezzi[i] = pezzi[i].replace(/ menu (?:fisso|del giorno|degustazione|completo)(?= |$)/g, ' '); continue; }
      const misura = p.match(/ (?:menu|happy ?meal) (grande|maxi|large|medio|medium|piccolo|small) | (grande|maxi|large|medio|medium|piccolo|small) menu /);
      const parola = misura ? misura[1] || misura[2] : happy ? 'piccolo' : 'medio';
      const tg = /^(grande|maxi|large)$/.test(parola) ? ['grande', 'grande'] : /^(piccolo|small)$/.test(parola) ? ['piccola', 'piccola'] : ['media', 'media'];
      const q = p.match(/ (due|tre|quattro|2|3|4) (?:menu|happy ?meal) /);
      const n = q ? q[1] : '';
      if (misura) p = p.replace(misura[0], misura[0].replace(' ' + parola, ''));
      p = p.replace(/ (?:menu|happy ?meal) (?:(?:del|al|da|di|d|dal|con) )?/, happy ? ' happymeal ' : ' ').replace(/ menu /g, ' ');
      p = p.replace(/ (?:(?:del|al|da|dal|di) )?(?:mc ?donald(?: ?s)?|burger king|mc)(?= )/g, ' ');
      if (!happy) p = p.replace(/ (\d+ |sei |nove |quattro |dieci |venti )?(?:chicken )?(?:mc ?)?nuggets? /, ' $1mcnuggets ');
      const panino = new RegExp(' ' + FAST + ' ').test(p);
      if (happy) p = p.replace(/ happymeal /, ' ').replace(/ hamburger /, ' hamburger del mcdonald ').replace(/ cheeseburger /, ' cheeseburger del mcdonald ').replace(/ (\d+ |quattro |sei )nuggets? /, ' $1mcnuggets ').replace(/ nuggets /, ' 4 mcnuggets ');
      if (!panino) p = ' ' + (n && happy ? n + ' ' : '') + (happy ? 'hamburger del mcdonald' : (n ? n + ' ' : '') + 'hamburger nel panino') + ' ,' + p.replace(new RegExp('^ (?:un|uno|una|due|tre|quattro|\\d|il|del) '), ' ');
      const PATATE = / (?:patatine|patate fritte|fries|ricche) /, DA_BERE = new RegExp(' (?:' + BIBITE + '|acqua|birra|te|the|succo|caffe|milkshake|frappe|cola) ');
      const senzaP = / senza (?:le )?(?:patatine|patate)/.test(p), senzaB = / senza (?:la )?(?:bibita|coca|bere)/.test(p);
      p = p.replace(/ patatine(?: fritte)?(?= )(?! (?:fritte )?(?:piccol|medi|grand|al |col |con il|ricche|\d))/g, ' patatine fritte ' + tg[0])
        .replace(/ patatine(?: fritte)? (piccol|medi|grand)[a-z]+(?= )/g, (m, x) => ' patatine fritte ' + { piccol: 'piccola', medi: 'media', grand: 'grande' }[x])
        .replace(/ bibita(?= )/g, ' coca cola')
        .replace(new RegExp(' (' + BIBITE + ')( zero| light)?(?= )(?! (?:zero|light|cola|piccol|medi|grand|da |in |\\d))', 'g'), (m, b, zz) => ' ' + b + (zz || '') + ' ' + tg[1]);
      const di = n ? n + ' ' : '';
      // «due menu con coca grande»: le coche sono due
      if (n) p = p.replace(new RegExp(' (con|e|,) ((?:una |la |le )?)(' + BIBITE + '|acqua|birra|patatine|patate fritte)(?= )', 'g'), (m, c, art, b) => / una /.test(m) ? m : ' ' + c + ' ' + n + ' ' + b);
      if (!PATATE.test(p) && !senzaP) p += ', ' + di + 'patatine fritte ' + tg[0] + ' ';
      if (!DA_BERE.test(p) && !senzaB) p += ', ' + di + (happy ? 'acqua ' : 'coca cola ' + tg[1] + ' ');
      pezzi[i] = p;
    }
    return pezzi.join('').replace(/ {2,}/g, ' ');
  }

  // ------------------------------------------------------------------ una frase
  function analizza(frase, opz) {
    opz = opz || {};
    const testo = String(frase || '').trim();
    // «mezza torta salata: bieta, scamorza, uova» (15/12/2026): dopo i due punti c'è quello che ha dentro
    let t = ' ' + norm(testo.replace(/((?:tort[ae]\s+(?:salat|rustic|pasqualin)[a-z]+|quiche|erbazzone)[^.:,;\n]{0,30}):(?=\s*[a-zà-ù])(?!\s*(?:ne|ho|mezz|met|un[ao]?\s+(?:fett|quart|terz|porz))[a-zà-ù]*\s)/gi, '$1 con dentro ')) + ' ';
    const avvisi = [];
    // «un etto e mezzo», «due e mezzo»: il mezzo si unisce al numero prima di dividere
    t = t.replace(/ (un|uno|una|\d+(?:\.\d+)?|due|tre|quattro|cinque) (etti|etto|chili|chilo|kg|litri|litro|l|fette|fetta|bicchieri|bicchiere|cucchiai|cucchiaio|piatti|piatto|pezzi|pezzo|panini|panino|uova|uovo)? ?e mezz[oa](?= )/g,
      (m, n, u, off, tutto) => {
        // «un panino e mezza pizza»: dopo «mezza» c'è un altro alimento, quindi non è un panino e mezzo
        const dopo = tutto.slice(off + m.length).trim().split(' ')[0] || '';
        if (dopo && dopo !== 'di' && (SINGOLE.has(rad(dopo)) || INDICE.has(rad(dopo)))) return m;
        return ' ' + ((numero(n) || 1) + 0.5) + ' ' + (u || '');
      });

    // «una birra da 66», «una coca da 33», «un vino da 0,75» (11/12/2026): dopo una bevanda, «da» e un numero senza unità sono la misura della bottiglia: 66 era letto come niente e la birra valeva 330 (mezza). Intero = cl, con la virgola = litri
    t = t.replace(/ (birra|birre|birretta|coca cola|coca|fanta|sprite|pepsi|aranciata|limonata|chinotto|cedrata|acqua|vino|succo|the|te|estathe|monster|red bull|redbull|bibita|latte|lattina|bottiglia|bottiglietta) da (\d+(?:[.,]\d+)?)(?= |$)(?! ?(?:g|gr|grammi|ml|cl|dl|l|lt|litri|litro|kg|etti|hg)(?: |$))/g,
      (m, b, n) => /[.,]/.test(n) ? ' ' + b + ' da ' + n + ' l' : ['20', '25', '33', '40', '50', '66', '75'].includes(n) ? ' ' + b + ' da ' + n + ' cl' : m);
    // «olio extravergine di oliva», «olio evo», «olio d'oliva» (09/12/2026): è l'olio, una parola sola («pasta con olio di
    // oliva e grana» contava 30 g di olive e perdeva il piatto)
    // 15/12/2026, dalla sua copia: «200 grammi di tortellini di carne» contava anche una bistecca da 150 g. Dopo un piatto ripieno
    // (o fatto con quella cosa) il ripieno è già nelle sue calorie e non è un secondo alimento. La zucca e il pesce nelle lasagne
    // hanno voci loro; «panna e prosciutto» e «burro e salvia» sono condimenti e restano.
    t = t.replace(/^((?:.* )?(?!(?:\d+(?:\.\d+)?|un|uno|due|tre|quattro|cinque|sei|di) )[^ ]* )?spiedini di carne(?: mista)?(?= )/, (m, b) => (b || ' ') + 'carne');
    t = t.replace(/ (?:ho|abbiamo|avevo) passat[oa] (?:(?:la|il|una|un|tutta la|tutto il) )?(?:bella |bel )?(?:giornata|serata|pomeriggio|mattinata|mattina|tempo|notte|weekend)(?= |$)/g, ' ');
    if (/ (?:menu|happy ?meal) /.test(t)) t = menuFastFood(t);
    // 17/12/2026: «pollo al curry 200 g», «petto di pollo con spezie 250 grammi»: i grammi finivano alla spezia (che non conta
    // niente) e il pollo restava la porzione di sempre. Tornano all'alimento; se lui i grammi li ha già detti prima, o nello
    // stesso pezzo c'è un altro numero, non si tocca niente («100 g di riso con 10 g di curry» non passa di qui).
    t = t.replace(/ (al|allo|alla|all|ai|alle|con|col|coi|con la|con il|con le|con gli|con un po di) (curry|paprika|paprica|curcuma|rosmarino|salvia|timo|origano|basilico|menta|prezzemolo|aneto|erbe(?: aromatiche| fini| provenzali)?|spezie|aromi|odori|cannella|zenzero|peperoncino|pepe(?: verde| nero| rosa)?|senape|limone|lime|arancia|birra|vino(?: bianco| rosso)?|marsala|barolo|aceto(?: balsamico)?|aglio|sesamo|sale|salsa di soia|soia) (\d+(?:\.\d+)? ?(?:g|gr|grammi|etti|etto|kg))(?= |$)/g,
      (m, al, cosa, quanto, off, tutto) => {
        const pezzo = tutto.slice(0, off).split(/ (?:[,;.+]|e|ed|poi|piu|con|a colazione|a pranzo|a cena|ho mangiato) /).pop();
        if (!pezzo.trim() || /\d| (?:un|uno|una|due|tre|quattro|cinque|sei|mezzo|mezza|etto|etti) /.test(' ' + pezzo + ' ')) return m;
        return ' ' + quanto + ' ' + al + ' ' + cosa;
      });
    // nomi in cui la parola che conta è fra quelle che l'interprete salta (17/12/2026)
    t = t.replace(/ protein bar(?= |$)/g, ' barretta proteica').replace(/ snack ai cereali(?= |$)/g, ' barretta ai cereali')
      .replace(/ patate (?:saltate|arrosto|in padella)(?= |$)/g, ' patate al forno')
      .replace(/ pasta (?:di|ai) (?:ceci|lenticchie(?: rosse)?|piselli|legumi)(?= |$)/g, ' pasta di legumi');
    // «pollo alla birra», «scaloppine al vino bianco»: il vino o la birra di cottura, non un bicchiere da bere (era una birra
    // intera in più). «Anatra all'arancia»: il sugo, non un'arancia intera.
    t = t.replace(/ ([a-z]+)((?: \d+(?:\.\d+)? ?(?:g|gr|grammi|etti|etto|kg))?) (al|alla|allo|all) (birra|vino(?: bianco| rosso)?|marsala|barolo|prosecco|brandy|cognac|porto|chianti|amarone|arancia)(?= |$)/g,
      (m, w, quanto, al, cosa) => FRESCHI.has(w) || ANIMALI.has(rad(w)) || /^(risotto|scaloppin[ae]|brasato|spezzatino|saltimbocca|gamberi|cozze|pesce)$/.test(w)
        ? (conosce(w + ' ' + cosa) ? (quanto || (conosce(w) || {}).c === conosce(w + ' ' + cosa).c ? ' ' + w + quanto : m) : ' ' + w + quanto + (cosa === 'arancia' ? ' con 30 g di arancia' : '')) : m);
    // «pollo alla diavola» non porta una pizza; «tagliata rucola e grana 250 g» sono 250 g di tagliata, non di grana
    t = t.replace(/ (pollo|galletto|coniglio|gamberi|uova) alla diavola(?= |$)/g, ' $1');
    t = t.replace(/ (tagliata|carpaccio|bresaola|straccetti|bistecca|filetto|roastbeef|roast beef)( [^\d,;]*?)?( (?:con )?(?:rucola|pomodorini|funghi|scaglie)(?:,? (?:e |con |di )?(?:rucola|pomodorini|funghi|grana|parmigiano|scaglie|aceto balsamico))+) (\d{3}) ?(g|gr|grammi)(?= |$)/g,
      (m, w, mezzo, resto, n, g) => ` ${n} ${g} di ${w}${mezzo || ''}${resto}`);
    // «hamburger fatto con carne di coniglio», «hamburger con coniglio»; «un hamburger di coniglio e uno di manzo»
    t = t.replace(/ (hamburgers?|burger|polpett[ae]|polpettone|ragu|svizzer[ae]) (?:fatt[oaie] )?(?:con|a base di) (?:la |il |della )?(?:carne (?:macinata )?di )?([a-z]+)(?= |$)/g,
      (m, w, a) => ANIMALI.has(rad(a)) && conosce(w + ' di ' + a) && !conosce(w + ' di ' + a).debole ? ` ${w} di ${a}` : m);
    // 21/12/2026, sua segnalazione (screenshot del 21/12): «650 grammi di pasta cotta al ragù» erano 650 g di pasta cotta in
    // bianco (1.027 kcal) + 100 g di ragù a parte: ma lui ha pesato il piatto già condito, ragù compreso. Il «cotta» (o
    // «cruda») in mezzo al nome del piatto lo spezzava: «pasta cotta al ragù» → «pasta al ragù cotta», che l'interprete già
    // sa leggere come il piatto (i grammi detti sono del piatto cotto; con «cruda», della pasta cruda).
    t = t.replace(new RegExp(' (' + FORMATI + '|riso) (?:(?:gia|ormai) )?(cott[aoie]|pront[aoie]|crud[aoie]) (?:condit[aoie] )?((?:al|alla|allo|all|ai|agli|alle|col|con|coi)(?: (?:il|lo|la|l|i|gli|le))? [a-z]+(?: (?:di|d|del|della) [a-z]+)?)(?= |$)', 'g'),
      (m, base, stato, cond) => {
        const senzaArt = cond.replace(/^(\w+) (?:il|lo|la|l|i|gli|le) /, '$1 ');
        const h = conosce(base + ' ' + cond) || conosce(base + ' ' + senzaArt);
        return h && !h.debole && h.c.f === 'piatto' && h.c.ric ? ` ${base} ${cond} ${stato}` : m;
      });
    // 24/12/2026, controllo largo: «pasta 120 grammi al ragù» erano pasta + 100 g di ragù a parte; i grammi in mezzo
    // spezzavano il piatto come il «cotta» qui sopra. → «pasta al ragù 120 grammi» (la pasta cruda, come sempre). Solo con
    // «al/alla/ai…»: dopo «con» può cominciare una lista («riso 100 g con pollo e zucchine» sono tre cose)
    t = t.replace(new RegExp(' (' + FORMATI + '|riso) (\\d+(?:\\.\\d+)? ?(?:g|gr|grammi)) ((?:al|alla|allo|all|ai|agli|alle)(?: (?:il|lo|la|l|i|gli|le))? [a-z]+(?: (?:di|d|del|della) [a-z]+)?)(?= |$)', 'g'),
      (m, base, quanto, cond) => {
        const senzaArt = cond.replace(/^(\w+) (?:il|lo|la|l|i|gli|le) /, '$1 ');
        const h = conosce(base + ' ' + cond) || conosce(base + ' ' + senzaArt);
        return h && !h.debole && h.c.f === 'piatto' && h.c.ric ? ` ${base} ${cond} ${quanto}` : m;
      });
    // «pasta con il ragù, già cotta»: un «cotta/cotte/cotti/pronta» staccato da una virgola è lo stato del piatto detto
    // prima, non il prosciutto cotto (la forma femminile o plurale non può essere il «cotto»)
    t = t.replace(/ [,;] (?:(?:gia|ormai|tutta|tutto) )?(cott[aie]|pront[aoie])(?= |$)/g, ' $1');
    for (let giro = 0; giro < 3; giro++) {
      t = t.replace(/ ([a-z]+) (di|d|al|alla) ([a-z]+)((?: [a-z]+){0,3}?) (e|ed|piu|,) (uno|una|un altro|un altra|due|tre|quattro|\d) (di|d|al|alla) ([a-z]+)(?= |$)/g, (m, w, d1, a, mezzo, e, n, d2, b) =>
        (PRODOTTI.has(w) || (FRESCHI.has(w) && ANIMALI.has(rad(b)))) && conosce(w) && / (e|ed|piu) /.test(mezzo + ' ') === false ? ` ${w} ${d1} ${a}${mezzo} ${e} ${n.replace('un altro', 'uno').replace('un altra', 'una')} ${w} ${d2} ${b}` : m);
    }
    // «gallette di riso con burro di arachidi»: era «riso con burro» e poi arachidi
    t = t.replace(/ burro (?:di|d|all|alle|con) arachid[ie](?= |$)/g, ' crema di arachidi');
    // «1 l di latte», «1l d'acqua», «1.5 l»: la elle col numero davanti sono litri (era un bicchiere)
    t = t.replace(/ (\d+(?:\.\d+)?) ?l(?= |$)/g, ' $1 litri');
    // «birra 0.66», «una coca da 0.5»: litri
    t = t.replace(/ (birra|coca cola|coca|acqua|vino|latte|bottiglia|lattina) (da )?(0\.\d{1,2})(?= |$)(?! (?:l|litri|g|kg))/g, ' $1 $2$3 litri');
    // «pancake con 2 uova, 50 g di avena e una banana»: i pancake SONO quegli ingredienti (contavano due volte); lo shaker è la borraccia
    t = t.replace(/ (?:\d+ |due |tre |quattro |dei |i )?pancakes? (?:proteici )?(?:fatt[oi] )?con (?=(?:\d+(?:\.\d+)?|un|uno|una|due|tre|quattro) (?:(?:g|gr|grammi|ml) (?:di |d )?)?(?:uov[ao]|album[ei]|avena|farina|fiocchi|proteine|whey|banana|yogurt)(?= |$))/g, ' ')
      .replace(/ (?:uno |lo |il mio )?shaker (?:con|di|da|d) /g, ' ');
    // «tre quarti di pizza» erano tre pizze, «due terzi di lasagna» due
    t = t.replace(/ (due|tre|2|3) (terzi|quarti) (?:di|d|della|del|dello|dell) (?:una |un |la |il )?(?!tort|crostat|quiche|frittat|teglia|panetton|pandor|chil|litr|or[ae] )/g,
      (m, n, u) => ` ${Math.round(({ due: 2, tre: 3 }[n] || +n) / (u === 'terzi' ? 3 : 4) * 100) / 100} `);
    // «10 ravioli», «20 tortellini in brodo», «6 gnocchi»: sono pezzi, non grammi (né piatti). Pesi tipici di un pezzo crudo.
    t = t.replace(/ (\d+|[a-z]+) (ravioli|ravioloni|tortellini|tortelloni|tortelli|cappelletti|cappellacci|agnolotti|plin|anolini|gnocchi)(?= |$)(?! (?:al vapore|alla piastra|cinesi|giapponesi|alla griglia))((?: (?:di|ai|al|alle|con|ricotta|spinaci|carne|zucca|e) ?[a-z]*)*? in brodo(?= |$))?/g, (m, q, w, brodo) => {
      const n = numero(q);
      if (n === null || n < 2 || n > 49 || n % 1 || (w === 'gnocchi' && n < 5)) return m;
      const uno = { ravioli: 12, ravioloni: 20, tortelloni: 15, tortelli: 12, cappellacci: 15, agnolotti: 10, gnocchi: 6 }[w] || 5;
      return ` ${Math.round(n * uno * (brodo ? 3.5 : 1))} g di ${w}${brodo || ''}`;
    });
    // «fiorentina 1 kg in due», «una pizza in due», «una costata divisa in tre»: la sua parte
    t = t.replace(/ (?:(un|una|uno) |(\d+(?:\.\d+)?) (kg|g|gr|grammi|chil[oi]|etti) (?:di )?)((?:[a-z]+ ){1,3}?)(?:(\d+(?:\.\d+)?) ?(kg|g|gr|grammi|chil[oi]|etti) )?(?:(?:da )?(?:divis[aoi]|dividere|condivis[ao]|smezzat[ao]) )?in (due|tre|quattro|2|3|4)(?: persone)?(?= *(?:[,;.]|$))/g,
      (m, un, q1, u1, cosa, q2, u2, quanti) => {
        if (/(tagliat|fett|pezz|part|siamo|volte|mangiat)/.test(cosa) || !conosce(cosa.trim().split(' ')[0])) return m;
        const k = { due: 2, tre: 3, quattro: 4 }[quanti] || +quanti, q = q2 || q1, u = u2 || u1;
        return q ? ` ${Math.round(q / k * 1000) / 1000} ${u} di ${cosa.trim()}` : ` ${Math.round(100 / k) / 100} ${cosa.trim()}`;
      });
    t = t.replace(/ (\d+(?:\.\d+)?) ?(kg|g|gr|grammi|chil[oi]|etti) (?:(?:da )?(?:divis[aoi]|dividere|condivis[ao]) )?in (due|tre|quattro|2|3|4)(?: persone)?(?= *(?:[,;.]|$))/g,
      (m, q, u, quanti) => ` ${Math.round(q / ({ due: 2, tre: 3, quattro: 4 }[quanti] || +quanti) * 1000) / 1000} ${u}`)
      .replace(/ (?:divis[ao]|condivis[ao]|smezzat[ao]) in due (?:una |un )(?=[a-z])/g, ' mezza ')
      .replace(/ tagliat[ao] (?:in (?:due|tre|quattro)|a meta|a fette|a pezzi|a cubetti|a listarelle|a strisce)(?= |$)/g, '');
    // «un pollo intero» non è un quarto di pollo: cotto e senza ossa sono circa 800 g (mezzo, nell'app, è 400)
    t = t.replace(/ (?:un |1 )?pollo (?:intero(?: arrosto| allo spiedo| alla brace)?|(?:arrosto|allo spiedo) intero)(?! \d)(?= |$)/g, ' 800 g di pollo arrosto');
    // «panino mortadella e stracciatella», «panino tonno e pomodoro»: dentro non c'è anche il prosciutto crudo
    t = t.replace(/ panin([oi]) ([a-z]+)(?= |$)((?: [a-z]+)?(?: [a-z]+)?)/g, (m, o, w, resto) => {
      if (/^(con|col|coi|al|allo|alla|all|ai|alle|di|d|da|del|della|dal|e|ed|in|imbottit[oi]|farcit[oi]|vuot[oi]|piccol[oi]|grand[ei]|integral[ei]|senza|ho|poi|a|per|burger|hamburger)$/.test(w)) return m;
      const h = conosce(w), tutto = conosce('panino ' + w) || conosce('panino ' + w + resto);
      return h && !h.debole && !(tutto && !tutto.debole && tutto.c.id !== 'panino_crudo') && !/^(prosciutto|crudo)$/.test(w) ? ` panin${o} con ${w}${resto}` : m;
    });
    // «soia» da sola sono i fagioli; «cappuccino di soia» è il latte, «sushi con soia» la salsa
    t = t.replace(/ (cappuccin[oi]|caffelatte|latte macchiato|macchiato|frappe|frullato)( [^,;]*?)? (?:di|con|alla|con la) soia(?= |$)/g, ' $1$2 con latte di soia')
      .replace(/ con (?:la |un po di |poca |della )?soia(?= |$)/g, ' con salsa di soia');
    t = t.replace(/ chil[iy] (?:con carne|messicano|alla messicana|vegetariano)(?= |$)/g, ' chilli con carne')   // non «due chili di manzo»
      .replace(/ (?:bistecc|cotolett|fettin)(?:a|he|e) di soia(?= |$)/g, ' burger di soia').replace(/ panin([oi]) integral[ei](?= |$)/g, ' panin$1 di pane integrale');
    t = t.replace(/ cenone(?= |$)/g, ' cena').replace(/ ravioli (?:(?:al vapore|alla piastra|cinesi|giapponesi)(?= |$) ?)+/g, ' gyoza ');
    t = t.replace(/ cic(?:c?)hetti(?! (?:di |veneziani))(?= |$)/g, ' cicchetti veneziani');   // in laguna si mangiano, non si bevono
    // «coniglio in umido con olive 250 g»: due etti e mezzo di coniglio, non di olive
    t = t.replace(/ ([a-z]+)((?: (?:in umido|al forno|in padella|alla ligure|alla cacciatora|arrosto))?) con (olive|capperi|pinoli)((?: e (?:olive|capperi|pinoli))?) ((?:1[5-9]|[2-9]\d)\d) ?(?:g|gr|grammi)(?= |$)/g,
      (m, w, come, a, b, n) => ANIMALI.has(rad(w)) ? ` ${n} g di ${w}${come} con ${a}${b}` : m);
    // «trippa alla romana», «carciofi alla romana»: un modo di cucinare, non la lattuga romana
    t = t.replace(/ ([a-z]+) alla romana(?= |$)/g, (m, w) => conosce(w + ' alla romana') ? m : ' ' + w);
    t = tagliDi(t, avvisi);
    // 24/12/2026 notte, le lasagne descritte: «lasagne al radicchio piene di besciamella e grana», «pasticcio con besciamella,
    // grana, radicchio e sfoglie»: «piene di» vuol dire «con», e le sfoglie sono la lasagna stessa (non la pasta sfoglia
    // né le sfogliatelle). Vale fino al prossimo pasto, «poi» o punto.
    t = t.replace(/ (lasagn[ae]|lasagnette|pasticcio|crespell[ae]|cannellon[ie])((?:(?! (?:poi|a pranzo|a cena|a colazione|a merenda|spuntino)(?= )|[.;]).)*)/g, (m, b, resto) => {
      resto = resto.replace(/ (?:piene|pieni|piena|pieno|ricche|ricca|ricchi|farcite|farcita|condite|condita|fatte|fatta|preparate|preparata|ripiene|ripiena) (?:di|con|col|coi)(?: (?:tanta|tanto|tante|tanti|molta|molto|molte|molti|un sacco di))?(?= )/g, ' con');
      // (non «e una sfogliatella», «e due sfogliatelle»: quelle sono il dolce)
      if (/^(lasagn|pasticcio)/.test(b)) resto = resto.replace(/ (?:,|e|con|col)?(?: (?:le|la|delle|della|di|tante|tanti))? ?(?:sfogli[a-z]*|pasta sfoglia|pasta all uovo|pasta fresca|strati di pasta|strati)(?: (?:all uovo|di pasta|fresche|fresca|di lasagne|di lasagna))?(?= |$)/g,
        (x, off, tutto) => / (?:un|una|uno|due|tre|quattro|cinque|\d+(?:\.\d+)?)$/.test(tutto.slice(0, off)) && !/^ (?:,|e|con|col) /.test(x) ? x : /^ co[nl] /.test(x) ? ' con' : '')
        .replace(/ con(?: (?:,|e|ed))+(?= )/g, ' con').replace(/ con$/, '');
      return ' ' + b + resto;
    });
    // «hot dog con ketchup e mostarda»: vicino al fast food la mostarda è la senape gialla (da sola è quella di frutta)
    t = t.replace(/ mostarda(?! (?:di|vicentina|veneta|mantovana|cremonese|alla|della|col|con la frutta|per il bollito|per bollito))(?= |$)/g, (m, off, tutto) =>
      /(hot ?dogs?|wurstel|wuerstel|hamburger|burger|cheeseburger|ketchup|maionese|patatine|bratwurst|panino|panini|piadina)/.test(tutto.slice(Math.max(0, off - 50), off + 50)) &&
      !/(cotechin|zampon|bollit|less[oi]|brasat|arrost|lenticchi|formagg|grana|parmigian|taleggio|gorgonzola|pecorino|tacchin|cappone|faraona)/.test(tutto.slice(Math.max(0, off - 50), off + 50)) ? ' senape' : m);
    t = t.replace(/ salsa (yogurt|bianca|allo yogurt|kebab|al curry|curry|rosa|tzatziki) e (?:la |un po di )?piccante(?= |$)/g, ' salsa $1 e salsa piccante');
    const CARNI = '(?:carne|manzo|vitello|maiale|macinato|brasato|stufato|arrosto|pollo|tacchino|selvaggina|cinghiale)';
    const RIPIENO = '(?:' + CARNI + '|pesce|magro|salmone|gamberi|ricotta|prosciutto(?: crudo| cotto)?|mortadella|formaggio|formaggi|patate|funghi|spinaci|verdure|verdura|radicchio|carciofi|asparagi|erbette)';
    const DI = '(?:di|del|della|al|alla|ai|alle|con ripieno di|ripien[oaie] di|ripien[oaie] con|con la|con dentro)';
    t = t.replace(new RegExp(' (tortellin[io]|tortellon[ie]|tortell[io]|raviol[io]|raviolin[io]|ravioloni|agnolott[io]|cappellett[io]|cappellacci|anolin[io]|plin) ' + DI + ' ' +
      RIPIENO + '(?: (?:e|con) ' + RIPIENO + ')?(?! (?:e|con) panna)(?= |$)', 'g'), (m, b) => ' ' + (/^tortell[io]$/.test(b) ? 'tortellini' : b));
    // le lasagne (24/12/2026 notte): «al ragù» resta scritto (dice che non sono in bianco), «al ragù bianco» ha la sua voce,
    // e un ripieno senza voce sua non sparisce più: lo prende la lasagna più sotto («lasagne con pollo e funghi»)
    t = t.replace(/ (lasagn[ae]|cannellon[ie]) (?:al|col|con il|con) (?:ragu|sugo)( bianco)?(?: di (?:carne|[a-z]+)(?: e (?:manzo|maiale|vitello|salsiccia))?)?(?= |$)/g,
      (m, b, bianco) => /^lasagn/.test(b) ? (bianco ? ' ' + b + ' al ragu bianco' : ' ' + b + ' al ragu') : ' ' + b);
    t = t.replace(new RegExp(' (cannellon[ie]|lasagn[ae]) (?:' + DI + ' )?(?!(?:pesce|salmone|gamberi))' + RIPIENO + '(?: (?:e|con) ' + RIPIENO + ')?(?= |$)', 'g'), (m, b) => { const h = conosce(m); return h && !h.debole && h.c.id !== 'lasagne' ? m : /^lasagn/.test(b) && !/ (?:di|del|della) (?:carne|manzo|vitello|maiale|macinato)(?= |$)/.test(m) ? m : ' ' + b; });
    t = t.replace(new RegExp(' (arancin[aoie]|polpett[ae]|polpettin[ae]|polpetton[ie]|kebab|kebap|doner) (?:' + DI + ') (?:' + CARNI + '|tonno|pesce|melanzane|verdure|lenticchie|ceci|ricotta)(?= |$)', 'g'),
      (m, b) => { const h = conosce(m); return h && !h.debole ? m : ' ' + b; });   // «polpette di tacchino» hanno la loro voce (17/12/2026)
    t = t.replace(new RegExp(' ((?:peperon[ei]|zucchin[ae]|melanzan[ae]|pomodor[io]|cipoll[ae]|verdure) ripien[aeio]) (?:di|con|con la) (?:' + CARNI + '|riso|tonno)(?= |$)', 'g'), ' $1');
    t = t.replace(/ gnocchi (?:di (?:patate|zucca|spinaci|ricotta)|alla romana)(?= |$)/g, ' gnocchi');
    // «bistecca di pesce spada», «bistecca di salmone», «bistecca di tacchino» (14/12/2026): contavano un manzo in più
    // («bistecca» è il manzo) più il pesce o la carne detta. Se dopo «bistecca di» c'è un altro animale, la bistecca è solo il
    // taglio: resta quell'animale (solo quelli della lista: «bistecca di roastbeef», sua frase vera, resta manzo; il tonno ha la sua voce).
    t = t.replace(/ (bistecc(?:a|he|hina|hine)) (?:di|del|della|d) (?=(?:pesce spada|spada|salmone|ricciola|ricciole|palombo|verdesca|cernia|merluzzo|dentice|ombrina|pesce|tacchino|pollo|vitello|struzzo|cervo|cinghiale|capriolo|seitan|tofu|soia|cavolfiore|cavolo|melanzana|melanzane|sedano rapa|zucca)(?= |$))/g,
      (m, b) => /^bistecch/.test(b) ? ' tranci di ' : ' trancio di ');
    t = t.replace(/ olio (?:(?:extra ?vergine|evo|e v o|extra vergine)(?: (?:di|d) oliva)?|(?:di|d) oliva)(?= )/g, ' olio');
    // formati di pasta (08/12/2026 sera). Sua critica: la pasta va contata bene sempre. «120 g di fusilli al pomodoro»,
    // «rigatoni al ragù», «pasta con le zucchine», «spaghetti integrali al sugo» erano 120 g di pasta + una porzione
    // fissa di sugo (senza olio né formaggio, e uguale per 80 o per 350 g di pasta): i piatti di pasta conosciuti li
    // conoscevano solo con «pasta» o con il formato scritto nella ricetta. Qualsiasi formato, integrale o no, davanti al
    // condimento di un piatto di pasta che l'app conosce diventa quel piatto, e i grammi restano la pasta cruda.
    // 09/12/2026: anche senza «al/con» («spaghetti olio e grana», «penne burro e parmigiano»), ma solo per un formato
    // che non sia «pasta» e se la parola dopo non è un separatore («spaghetti e polpette» resta com'è)
    t = t.replace(new RegExp(' (' + FORMATI + ')(?: (integral[ei]))? (?:(al|alla|allo|ai|agli|alle|all|in|col|coi|con(?: il| la| lo| i| gli| le| l)?) )?((?:[a-z]+ ){1,4})', 'g'),
      (m, f, integ, conn, resto) => {
        const parole = resto.trim().split(' ');
        if (!conn && (f === 'pasta' || SEPARATORI.has(parole[0]) || vuota(parole[0]))) return m;
        // un nome che l'app conosce già così com'è detto vince («bigoli in salsa» è il piatto veneto, non pasta al sugo)
        let conosciuto = null;
        for (let k = parole.length; k >= 1 && !conosciuto; k--)
          conosciuto = INDICE.get(chiave(f + (integ ? ' ' + integ : '') + ' ' + parole.slice(0, k).join(' ')).join(' ')) || null;
        for (let k = parole.length; k >= 1; k--) {
          const chiaveResto = parole.slice(0, k).filter(p => !vuota(p) && !SEPARATORI.has(p)).map(rad);
          if (!chiaveResto.length) continue;
          const hit = INDICE.get(['past'].concat(integ ? ['integral'] : [], chiaveResto).join(' '));
          if (!hit || hit.debole || !hit.c.ric || !/^(pasta|pasta_integrale)$/.test((hit.c.ric[0] || [])[0])) continue;
          if (conosciuto && conosciuto.c !== hit.c) return m;
          // detto già così com'è un nome conosciuto («pasta con olio e grana»): non si riscrive («al olio» non lo è)
          if (conosciuto && f === 'pasta') {
            const detto = m.trim().split(' ').filter(p => p !== ',' && p !== ';').map(rad).join(' ');
            if (FRASI_SEP.some(x => x.c === hit.c && detto.startsWith(x.parole.join(' ')))) return m;
          }
          const lega = !conn ? '' : /^(col|coi|con)/.test(conn) ? 'al' : conn;
          return ' pasta' + (integ ? ' integrale' : '') + ' ' + (lega ? lega + ' ' : '') + parole.slice(0, k).join(' ') + ' ' + parole.slice(k).join(' ') + (k < parole.length ? ' ' : '');
        }
        return m;
      });
    // «un panino da 150 g» (08/12/2026 sera): «panino» è anche la misura di un panino di qualcosa («un panino da 150 g di
    // pane»); da solo o prima di «con» è il panino, e spariva del tutto (con «con prosciutto» restava solo il prosciutto)
    t = t.replace(/ (panin[oi]) da (\d+(?:\.\d+)? ?(?:g|gr|grammi)) (?=con |col |coi |[,.;] |e |$)/g, ' $1 di $2 ');
    // «gelato al pistacchio e cioccolato», «cono fragola e limone» (08/12/2026 sera): il secondo è un altro gusto, non
    // 120 g di cioccolato in più
    for (let i = 0; i < 3; i++)
      t = t.replace(/ ((?:gelat[oi]|con[oi]|coppett[ae]|copp[ae]|pallin[ae]|vaschett[ae]) (?:(?:al|alla|allo|ai|alle|all|gusto|gusti|ai gusti) )?(?:[a-z]+ (?:al|alla|allo|ai|alle|all) )*[a-z]+) (?:e|ed) (?:(?:al|alla|allo|ai|alle|all) )?(?=[a-z])(?!(?:un|una|uno|due|tre|quattro|poi|dopo|anche|del|della|dei|delle|degli|il|la|lo|le|gli|i)\b)/g,
        (m, primo) => / (al|alla|allo|ai|alle|all|gusto|gusti) /.test(' ' + primo + ' ') ? ' ' + primo + ' al ' : m);
    // panini e pizze (03/12/2026 sera)
    // «pizza ai 4 formaggi», «quattro stagioni»: il numero fa parte del nome (erano quattro pizze)
    t = t.replace(/ (?:4|quattro) (formaggi|stagioni) /g, ' quattro$1 ');
    // «delle fette di formaggio», «qualche fetta di pomodoro»: più d'una
    t = t.replace(/ (?:delle|alcune|qualche) fett[ae] /g, ' 2 fette ');
    // «un pezzo di pizza» è una fetta, non la pizza intera
    t = t.replace(/ pezz(o|i) (di|della|delle|dalla) (?=pizz)/g, (m, n, d) => ' fett' + (n === 'o' ? 'a' : 'e') + ' ' + d + ' ');
    // «una fetta di pizza con i pomodori secchi, calcola che questa fetta di pizza era pari a un quarto di una pizza
    // normale» (05/12/2026): «questa», «quella», «la stessa» davanti a un alimento già detto aprono una spiegazione, non
    // un'altra cosa da contare (la fetta si contava due volte). La spiegazione va fino a «poi», a un altro «e un/una» o
    // alla punteggiatura.
    t = t.replace(/ (?:(?:calcola|considera|conta|pensa|tieni conto) )?(?:che )?(?:questa|questo|queste|questi|quella|quello|quelle|quelli|la stessa|lo stesso|le stesse|gli stessi) (?:(?:fetta|fette|pezzo|pezzi|porzione|porzioni|piatto|parte|ciotola|tazza|bicchiere|trancio|tranci) (?:di |della |del |dello |dei |delle )?)?([a-z]+)((?:(?! (?:poi|dopo|inoltre|infine|e un|e una|e uno|ed un|ed una) | [,.;+] ).)*)(?= )/g,
      (m, w, resto, off, tutto) => {
        const r = rad(w);
        const giaDetto = tutto.slice(0, off).split(' ').some(x => x && rad(x) === r);
        return giaDetto && (INDICE.has(r) || SINGOLE.has(r)) ? ' ' : m;
      });
    // «insalata scondita», «senza condimento»: niente condimento a parte
    const scondita = / (scondit[aoie]|non condit[aoie]|senza (?:condimento|condimenti|condirla|condire|olio)|al naturale) /.test(t);
    // «del formaggio un po' fuso»: com'è il formaggio, non un fuso di pollo
    t = t.replace(/ (formaggi?o?|sottilett[ae]|cheddar|mozzarell[ae]|scamorz[ae]|provol[ae]|fontina|emmental) (?:(?:un )?po |leggermente |appena |ben |tutto |tutta )?(?:fus[oaie]|sciolt[oaie]|filante|filanti|fondente|squagliat[oaie]) /g, ' $1 ');
    // «centrifuga di carota, mela e zenzero», «insalata mista di lattuga e carote»: quello che c'è dentro (03/12 sera)
    t = t.replace(/ (centrifuga|centrifughe|centrifugato|centrifugati|estratto|estratti|insalata mista|insalate miste|insalatona) (?:a base di|fatt[ao] (?:con|di)|di|d|alla|al|ai|alle|allo) /g, ' $1 con ');
    // «insalata mista pomodorini e insalata» (06/12, detta senza «con»): sono le cose dentro l'insalata, non tre piatti
    t = t.replace(/ (insalata mista|insalate miste|insalatona) ([a-zàèéìòù]+) /g, (m, a, w) => {
      const r = rad(w);
      return !/^(e|ed|con|condit|scondit|mist|grand|piccol|abbondant)/.test(w) && (INDICE.has(r) || SINGOLE.has(r)) ? ' ' + a + ' con ' + w + ' ' : m;
    });
    // zuppe (03/12/2026 sera): «zuppa tradizionale Knorr composta da orzo perlato e farro», «a base di», «con dentro»,
    // «, era di orzo e farro», «zuppa Knorr di orzo e farro»: dicono com'è fatta la zuppa. Erano una ricetta di casa
    // (orzo 80 g + farro 80 g crudi, 552 kcal) o piatti a parte. Diventano «con», e la zuppa li assorbe. Resta una
    // ricetta di casa solo se gli ingredienti hanno i grammi («zuppa fatta con 200 g di lenticchie e 100 g di farro»).
    // «minestra in brodo con la pastina», «brodo di pollo con i tortellini»: il piatto che c'è già
    // 16/12/2026, la sua «minestra con brodo di pollo, mezza cipolla, mezza carota» era minestrone più brodo in due voci:
    // era la pastina in brodo. «Pastina», «minestrina», «minestra» col brodo (di pollo, di carne, vegetale) è un piatto solo
    const diChe = b => !b ? '' : /pollo|gallina|cappone/.test(b) ? ' di pollo' : /carne|manzo/.test(b) ? ' di carne' : ' di verdure';
    const BRODO = String.raw`brodo(?: (?:di (pollo|carne|gallina|manzo|cappone|verdure|verdura)|(vegetale)))?`;
    // il minestrone (o la minestra di verdure) «col brodo»: il brodo è dentro
    t = t.replace(new RegExp(' (minestrone|minestra di verdure|zuppa di verdure) (?:con|col|in) (?:il )?' + BRODO + '(?= )', 'g'), ' $1');
    t = t.replace(new RegExp(' (?:una )?(?:pastina|minestrina|minestra|stelline) (?:in|con|col|nel|al) (?:il )?' + BRODO + '(?: con (?:la |le |dei |delle )?(?:pastina|stelline|anellini|ditalini|pasta))?(?= )', 'g'),
      (m, b, veg) => ' pastina in brodo' + diChe(b || veg))
      .replace(new RegExp(' ' + BRODO + ' con (?:la |le |dei |delle )?(?:pastina|stelline|anellini|ditalini)(?= )', 'g'), (m, b, veg) => ' pastina in brodo' + diChe(b || veg))
      .replace(/ brodo(?: di (?:pollo|carne|gallina|manzo|cappone|verdure))? con (?:i |dei |qualche )?(tortellini|cappelletti|passatelli) /g, ' $1 in brodo ');
    // «pastina in brodo di pollo con 150 grammi di pasta»: quei grammi sono la pasta del piatto, non un ingrediente che
    // il piatto si mangia senza contarlo (restavano i 40 g della ricetta)
    t = t.replace(/ (pastina in brodo(?: di (?:pollo|carne|verdure))?) con (?=\d+(?:\.\d+)? ?(?:g|gr|grammi) (?:di )?(?:pasta|pastina)(?= |$))/g, ' $1 , ');
    const zuppe = [];
    if (!opz.dentroRicetta) t = componiZuppe(t, zuppe);
    t = t.replace(new RegExp(' (' + ZUPPA_TESTA + '|' + INSALATA_TESTA + ')((?: (?:da |di )?\\d+(?:[.,]\\d+)? ?(?:g|gr|grammi|ml))?)(?: ,)? (?:che )?(?:(?:era|erano|e|sono) )?' +
      '(a base di|con dentro|(?:fatt|preparat|compost|realizzat|cucinat)[aoie] (?:con|di|da|a base di)|di|d|ai|al|alla|alle|allo)(?= )', 'g'), (m, z, q, conn, off, tutto) => {
      const insalata = /^insalat/.test(z);
      // «zuppa di pesce», «insalata di riso»: è il suo nome
      if (!/ /.test(conn) && (insalata || !/ (tradizional|knorr|star|pront|confezionat|contadin|surgelat|brick)/.test(' ' + z))) return m;
      let resto = tutto.slice(off + m.length).split(/ (?:\.|;|poi|dopo|inoltre|infine|colazione|pranzo|cena|spuntino|merenda) /)[0];
      resto = resto.replace(/(?: ,)? (?:da |di |circa |sono |erano )?\d+(?:[.,]\d+)? ?(?:g|gr|grammi|ml|cl)?(?: (?:di zuppa|in tutto|totali))? *$/, ' ');
      if (/\d/.test(resto)) return m;   // ingredienti coi grammi: una zuppa fatta in casa
      return ' ' + z + q + ' con';
    });
    // dentro un'insalata «pomodori e mozzarella» sono due cose della lista, non una caprese in più (03/12/2026 sera)
    if (/ insalat/.test(t)) t = t.replace(/ (insalat[a-z]* (?:[^ ]+ ){0,10}?)(pomodor[a-z]*) e (?:la |le )?(mozzarell[a-z]*) /g, ' $1$2 , $3 ');
    // «un poke a base di riso, salmone e avocado», «una pasta a base di pomodoro»: dice com'è fatto
    t = t.replace(/ a base (?:di|d) /g, ' con ');
    // «insalata di carote»: una parola sola (la lista «insalata carote» invece sono due cose)
    t = t.replace(/ insalat[ae] (?:di|d|coi|con i|con le) (pomodor|carot|finocch|cetriol)[a-z]* /g, (m, x) => ' insalata' + { pomodor: 'pomodori', carot: 'carote', finocch: 'finocchi', cetriol: 'cetrioli' }[x] + ' ')
      .replace(/ insalatapomodori(?= )/g, m => m).replace(/ insalata di pomodorini /g, ' insalatapomodorini ');
    // «una carota singola», «l'insalata condita»: com'è, non un altro cibo
    t = t.replace(/ (singol[oaie]|condit[oaie]|condita bene) /g, ' ');
    // «un doppio cheeseburger»: un panino, non due
    t = t.replace(/ (?:doppio|double) (?:cheese ?burger|chesburger|hamburger|burger|smash ?burger) (?!di )/g, ' doppiocheeseburger ')
      .replace(/ (?:doppio|double) whopper /g, ' doublewhopper ');
    // «la pizza che ha fatto mia madre ieri sera», «pizza fatta in casa», «la pizza di mia madre»: la pizza di casa, in
    // teglia, a fette più grandi. Il giorno in cui è stata fatta non è quello in cui la mangia. Una ricetta vera («pizza
    // fatta in casa con 500 g di farina…») resta una ricetta.
    t = t.replace(new RegExp(' (pizz[ae]) (?:(?:avanzat|rimast)[aoie] )?(?:che (?:ha|aveva|avevo|ho|abbiamo|avevamo) (?:fatto|preparato|cucinato)(?: ' + FATTA_DA + ')?' +
      '|(?:fatt|preparat|cucinat)[ae] (?:da |a )?' + FATTA_DA + '|(?:di|della|dalla|da|a) ' + FATTA_DA + ')(?: ' + P_GIORNO + ')?(?= )', 'g'),
      (m, pz, off, tutto) => (/^ con (?:\d|un |una |mezz)/.test(tutto.slice(off + m.length)) ? m : ' pizzacasalinga'));

    // ricette dette (01/12/2026): «mezza torta salata fatta con una scamorza, 3 uova, 230 g di pasta sfoglia…»: gli
    // ingredienti sono della torta intera, e lui ne ha mangiato una parte
    const ricette = [];
    if (!opz.dentroRicetta) {
      const quote = Object.assign({}, opz.quote);
      t = estraiRicette(componiTorte(t, ricette, quote), ricette, quote);
    }

    // 02/12/2026, la sua frase «Oggi ho saltato la colazione e per pranzo ho mangiato 268 g di pollo una fetta da 150 g
    // della torta salata che ho mangiato anche ieri sera»: «saltato» era un alimento sconosciuto, «che» una parola non
    // capita e «ieri sera» spostava tutto in ieri. Prima di cercare giorno e pasti escono dalla frase:
    // - i pasti saltati («ho saltato la colazione», «non ho cenato», «a pranzo niente»): si ricordano in `saltati`;
    // - i rimandi a un altro giorno («che ho mangiato anche ieri sera», «come ieri», «avanzata da ieri», «quella di
    //   ieri»): dicono di quale torta parla, non quando l'ha mangiata.
    const saltati = [];
    if (!opz.dentroRicetta) t = togliSaltati(t, saltati);
    t = togliRimandi(t);
    t = t.replace(/ (caffe|espresso|te|the|tisana) amar[oai] /g, ' $1 ');
    t = t.replace(/ pure di (patate|patata|zucca|carote|piselli) /g, ' purea di $1 ');   // scritto senza accento
    // «120 grammi di pasta, anzi no 150»: vale il numero corretto (02/12/2026)
    t = t.replace(/ (\d+(?:[.,]\d+)?)((?: [a-z]+){0,4}?) ?,? anzi(?: no)? ?,? (\d+(?:[.,]\d+)?) /g, ' $3$2 ');
    // «metà del pollo», «la pizza di ieri, metà»: metà è mezzo; «a metà mattina» resta un'ora
    t = t.replace(/ meta (?!(pomeriggio|mattina|mattinata|giornata|serata|notte|settimana|strada|pasto) )/g, ' mezzo ');
    t = t.replace(/ omega ?3 /g, ' omegatre ');   // il 3 non è una quantità
    t = t.replace(/ primo sale /g, ' primosale ');   // il formaggio, non «per primo» + sale (03/12/2026)
    t = t.replace(new RegExp(' (?:(?:verso|per|tipo|circa|intorno|fino|dopo|prima) )?(?:alle|dalle|ore) ' + ORA_DETTA, 'g'), ' ')
      .replace(new RegExp(' (?:verso|per|tipo|circa|intorno a|intorno|fino a|dopo|prima de) le ' + ORA_DETTA, 'g'), ' ');   // «caffè amaro» non è l'amaro (il liquore)
    const detti = [];
    t = valoriDetti(t, detti);   // prima delle unità col peso: «due barrette da 23 g di carboidrati» non sono 46 g di barrette
    t = unitaConPeso(t);
    t = eMezzo(t);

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
      while ((m = g.exec(t))) {
        // «la palestra di stasera»: «stasera» dice quando, il pasto lo dice la parola prima (02/12/2026)
        if (/^(stasera|questa sera|stanotte)$/.test(m[0]) && / di $/.test(t.slice(Math.max(0, m.index - 4), m.index))) continue;
        segni.push({ pos: m.index, fine: m.index + m[0].length, pasto });
      }
    }
    segni.sort((a, b) => a.pos - b.pos);
    // «prima della palestra» contiene «palestra»: si tiene il segno che comincia prima, senza sovrapposti
    const pastiTrovati = [];
    for (const s of segni) if (!pastiTrovati.some(q => s.pos < q.fine && s.fine > q.pos)) pastiTrovati.push(s);
    let pastoUnico = null;
    if (!pastiTrovati.length) {
      if (/ (stamattina|stamani) /.test(t)) pastoUnico = 'colazione';
      else if (/ (stasera|ieri sera) /.test(t)) pastoUnico = 'cena';
    } else if (new Set(pastiTrovati.map(s => s.pasto)).size === 1) pastoUnico = pastiTrovati[0].pasto;
    // le parole dei pasti escono dalla frase (restano i segni per sapere a chi tocca cosa)
    let pulito = t;
    for (const s of pastiTrovati.slice().reverse()) pulito = pulito.slice(0, s.pos) + ' §' + PASTI.indexOf(s.pasto) + ' ' + pulito.slice(s.fine);

    // parole, con i nomi che contengono separatori già incollati
    let parole = pulito.split(' ').filter(Boolean);
    const radici = parole.map(rad);
    const incollate = [];   // per ogni parola: null, o { c, fine } se da lì parte un nome incollato
    for (let i = 0; i < parole.length; i++) {
      for (const f of SEP_PER_PRIMA.get(radici[i]) || []) {
        const n = f.parole.length;
        if (i + n > parole.length) continue;
        let ok = true;
        for (let j = 0; j < n; j++) if (radici[i + j] !== f.parole[j]) { ok = false; break; }
        if (ok) { incollate[i] = { c: f.c, fine: i + n }; break; }
      }
    }
    // «un wuestel col formaggio dentro» (08/12/2026): un nome con «con» dentro e una parola scritta male non si incollava,
    // e il formaggio diventava 40 g in più. Una parola sola sbagliata, in un nome di almeno tre parole
    for (let i = 0, coperta = 0; i < parole.length; i++) {
      if (incollate[i]) { coperta = incollate[i].fine; continue; }
      if (i < coperta) continue;
      // se la prima parola è giusta bastano i nomi che cominciano così; tutti, solo se può essere lei quella scritta male
      const primaStorta = radici[i].length >= 5 && !PAROLE_NOTE.has(radici[i]);
      for (const f of primaStorta ? FRASI_SEP : SEP_PER_PRIMA.get(radici[i]) || []) {
        const n = f.parole.length;
        if (n < 3 || i + n > parole.length || incollate.slice(i, i + n).some(Boolean)) continue;
        let male = 0;
        for (let j = 0; j < n && male < 2; j++) {
          if (radici[i + j] === f.parole[j]) continue;
          if (SEPARATORI.has(f.parole[j]) || !scrittaMale(radici[i + j], f.parole[j])) { male = 2; break; }
          male++;
        }
        if (male === 1) { incollate[i] = { c: f.c, fine: i + n, sentito: parole.slice(i, i + n).join(' ') }; coperta = i + n; break; }
      }
    }

    // pezzi fra un separatore e l'altro
    const pezzi = [];
    let corrente = { parole: [], pasto: null, dopoCon: false };
    let pastoOra = null;
    const chiudi = (sep) => {
      if (corrente.parole.length) pezzi.push(corrente);
      corrente = { parole: [], pasto: pastoOra, dopoCon: CON.has(sep), dopoE: sep === 'e' || sep === 'ed',
        dopoVirgola: sep === ',' || sep === '+' };
    };
    for (let i = 0; i < parole.length; i++) {
      const p = parole[i];
      if (/^¤\d+$/.test(p)) { chiudi('¤'); pezzi.push({ parole: [], pasto: pastoOra, ricetta: +p.slice(1) }); continue; }
      if (incollate[i]) {
        corrente.parole.push({ p: parole.slice(i, incollate[i].fine).join(' '), r: '#' + incollate[i].c.id, incollata: incollate[i].c,
          sentito: incollate[i].sentito });
        i = incollate[i].fine - 1;
        continue;
      }
      if (/^§\d$/.test(p)) { pastoOra = PASTI[+p[1]]; chiudi('§'); corrente.pasto = pastoOra; continue; }
      if (NEGA.has(p)) { chiudi(','); corrente.negato = true; continue; }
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
    // il piatto che ha appena preso un ingrediente: «zuppa con orzo perlato e farro», «piadina con crudo e squacquerone»
    // (03/12/2026): anche dopo «e» il piatto continua a prendere i suoi ingredienti
    let piattoAperto = null;
    // il panino o la pizza che sta prendendo farcitura e condimenti (03/12/2026 sera), e il pezzo di frase di ogni voce
    let aperto = null;
    const daPezzo = new Map();
    const farciti = new Set(), insalate = [], centrifughe = [];
    const rimisuraV = (v, g) => Object.assign(v, misura(PER_ID[v.cibo], Math.max(1, Math.round(g)), 'g', 1, v.testo), { pasto: v.pasto, come: 'ricetta' });
    for (let k = 0; k < pezzi.length; k++) {
      const pz = pezzi[k];
      if (pz.negato) continue;
      if (pz.ricetta !== undefined) {
        for (const v of ricette[pz.ricetta].voci) { v.pasto = pz.pasto || pastoUnico || (pastiTrovati.length ? pastiTrovati[0].pasto : null); voci.push(v); }
        continue;
      }
      const trovate = leggiPezzo(pz.parole, avvisi);
      if (!trovate.length) {
        let ultima = voci[voci.length - 1];
        // «gnocchi al ragù, 250 grammi»: la quantità è del primo, non del suo sugo
        if (ultima && ultima.sugo && voci.length > 1) ultima = voci[voci.length - 2];
        const q = soloQuantita(pz.parole);
        if (q && ultima && !ultima.sconosciuto && ['porzione', 'pezzi'].includes(ultima.come) && PER_ID[ultima.cibo]) {
          const pasto = ultima.pasto;
          Object.assign(ultima, misura(PER_ID[ultima.cibo], q.num, q.unita, q.misura, ultima.testo), { pasto });
        }
        continue;
      }
      for (const v of trovate) { v.pasto = pz.pasto || pastoUnico || (pastiTrovati.length ? pastiTrovati[0].pasto : null); daPezzo.set(v, k); }
      // «pizza con la bufala», «panino con la bresaola»: dopo «con» il primo alimento decide
      const prima = voci[voci.length - 1];
      const cpPrima = prima && !(prima.ricetta && prima.dentro) && PER_ID[prima.cibo];   // una torta salata coi suoi ingredienti è chiusa
      if (farcisci(pz, k, trovate, prima, cpPrima)) { piattoAperto = null; continue; }
      // dopo «e» solo un piatto con la ricetta (o una zuppa che ha appena preso qualcosa): «una pizza e una mozzarella»
      // restano due cose
      // dopo la virgola solo il piatto che sta già prendendo i suoi ingredienti, e non se riparte con «un/una»:
      // «minestrone con patate, carote e zucchine» (03/12/2026 sera) contava carote e zucchine a parte
      const eAperto = (pz.dopoE && cpPrima && ((piattoAperto && piattoAperto === prima) || cpPrima.ric)) ||
        (pz.dopoVirgola && piattoAperto && piattoAperto === prima && !/^(un|una|uno|poi)$/.test((pz.parole[0] || {}).p || ''));
      if ((pz.dopoCon || eAperto) && prima && !prima.sconosciuto) {
        const cp = cpPrima;
        if (pz.dopoCon && /^(pasticcino|biscotti|torta)$/.test(prima.cibo) && trovate.every(v => v.cibo === 'mandorle')) {
          // «un pasticcino con le mandorle» (03/12/2026): è il pasticcino di pasta di mandorle, non 30 g di mandorle in più
          const pasto = prima.pasto;
          Object.assign(prima, misura(PER_ID.pasta_mandorle, prima.n, prima.unita === 'pasticcino' ? 'pezzo' : prima.unita, prima.misura, prima.testo), { pasto });
          continue;
        } else if (pz.dopoCon && prima.paroleNome === 'panino' && prima.cibo === 'panino_crudo' && !trovate[0].sconosciuto) {
          // «un panino con la bresaola»: il panino è il pane, la bresaola a parte
          const pasto = prima.pasto;
          Object.assign(prima, misura(PER_ID.pane, pezziDi(prima), 'panino', 1, prima.testo), { pasto, paroleNome: 'panino' });
        } else if (cp && (cp.id === 'pizza' || cp.id === 'focaccia' || cp.cat === 'piatti') && !/^(crepe|crespella_)/.test(cp.id)) {   // le crespelle: ripieni letti più sotto (18/12/2026)
          const ingredienti = new Set((cp.ric || []).flatMap(([id]) => [id, (PER_ID[id] || {}).crudo].filter(Boolean)));
          const insalata = /^insalata/.test(cp.id);
          // un piatto con la ricetta assorbe solo i suoi ingredienti: «minestrone con parmigiano» (02/12/2026) perdeva il
          // parmigiano, che nel minestrone non c'è. Senza ricetta (pizza, focaccia, piadina…) vale ancora la regola larga.
          // una zuppa assorbe i cereali, i legumi e le verdure detti dopo «con»: «250 g di zuppa con orzo perlato e farro»
          // (03/12/2026) erano 80 g di orzo crudo e 80 di farro in più, 550 kcal
          const generico = v => cp.zuppa && /^(?:(?:dei|di|i|e) )?(cereali|legumi|cereali misti|legumi misti|spezie|erbe|erbe aromatiche)$/.test((v.testo || '').trim());
          const dentro = v => generico(v) || !v.sconosciuto && (ingredienti.has(v.cibo) || (pz.dopoCon && !insalata && !cp.ric && !cp.zuppa && ['condimenti', 'latticini', 'salumi'].includes((PER_ID[v.cibo] || {}).cat)) ||
            // (non il pane: «minestrone e pane» perdeva il pane, 03/12/2026 sera)
            // (non l'insalata: «minestrone e insalata» la perdeva)
            (cp.zuppa && (DENTRO_ZUPPA.has(v.cibo) || ['legumi', 'verdura'].includes((PER_ID[v.cibo] || {}).cat)) && !(PER_ID[v.cibo] || {}).insalata) ||
            // un formaggio al posto di quello della ricetta: «piadina con crudo e squacquerone» (la ricetta dice stracchino)
            ((PER_ID[v.cibo] || {}).cat === 'latticini' && (cp.lasagne ? /^(parmigiano|grana_padano|pecorino|formaggio_grattugiato)$/.test(v.cibo) && [...ingredienti].some(i => /^(parmigiano|grana_padano|pecorino)$/.test(i))
              : [...ingredienti].some(i => (PER_ID[i] || {}).cat === 'latticini'))) ||
            (pz.dopoCon && (cp.id === 'pizza' || cp.id === 'focaccia') && (PER_ID[v.cibo] || {}).cat === 'verdura'));
          // dopo «e» con «un/una» o coi grammi è un altro piatto: «una vellutata e un piatto di verdure grigliate»,
          // «minestrone e 200 g di patate al forno» (03/12/2026 notte)
          const staccato = cp.zuppa && !pz.dopoCon && (/^(un|una|uno|poi)$/.test((pz.parole[0] || {}).p || '') ||
            trovate.some(v => v.come === 'peso' || v.come === 'grammi'));
          if (!staccato && trovate.every(dentro)) {
            piattoAperto = prima;
            scalaPiatti([prima].concat(trovate));   // «… con 120 g di pasta» misura il piatto
            const gr = trovate.find(condimentoFuoriScala);
            if (gr && baseCereale(cp) && !['peso', 'grammi', 'ricetta'].includes(prima.come)) {
              const pasto = prima.pasto;
              Object.assign(prima, misura(cp, gr.g, 'g', 1, prima.testo), { pasto });
            }
            continue;   // condimenti della pizza o del piatto: già dentro
          }
        }
      }
      piattoAperto = null;
      voci.push(...trovate);
    }
    applicaZuppe(voci, zuppe);
    // ---------------------------------------------------------------- zuppe (03/12/2026 sera)
    // «zuppa Knorr orzo perlato e farro 250 g», «una zuppa Knorr, orzo e farro»: il cereale o il legume subito dopo una
    // zuppa (senza «un/una» davanti) dice com'è fatta, non è un altro piatto; i grammi detti per lui sono della zuppa.
    for (let i = 0; i < voci.length; i++) {
      const z = voci[i], cz = PER_ID[z.cibo];
      if (!cz || !cz.zuppa || z.sconosciuto || z.dentro) continue;
      // anche le verdure (03/12/2026 notte): «a cena una vellutata di zucca, carote, patate e porri», «un minestrone di
      // verdure: carote, zucchine…», «dentro c'erano…» contavano ogni verdura cruda in più della vellutata
      let ultimo = daPezzo.get(z);
      while (i + 1 < voci.length) {
        const v = voci[i + 1], c = PER_ID[v.cibo];
        // «… orzo, farro e legumi»: le parole generiche dentro una zuppa
        const generica = v.sconosciuto && /^(?:(?:dei|dai|di|e) )?(legumi|cereali|legumi misti|cereali misti|spezie|erbe|erbe aromatiche)$/.test((v.testo || '').trim());
        // «… orzo e farro, 250 grammi di zuppa»: la stessa zuppa detta di nuovo coi grammi
        const doppia = c && c.zuppa && daPezzo.get(v) === daPezzo.get(z);
        const ancora = doppia || c && c.zuppa && /^[\d.,\s]*(?:g|gr|grammi)?\s*(?:di )?(?:zupp[ae]|minestr[ae])$/.test((v.testo || '').trim());
        if (!generica && (!c || v.sconosciuto || v.pasto !== z.pasto || !(DENTRO_ZUPPA.has(v.cibo) || c.cat === 'legumi' || (c.cat === 'verdura' && !c.insalata) || ancora))) break;
        const kz = daPezzo.get(z), kv = daPezzo.get(v);
        if (kz === undefined || kv === undefined || ultimo === undefined || kv - ultimo > 3) break;
        // «una zuppa e poi 80 g di riso»: coi suoi grammi (che non sono quelli della zuppa) è un piatto a parte
        if (!ancora && !generica && (v.come === 'peso' || v.come === 'grammi') && !(v.g >= 100 && v.g <= 800 && !(z.come === 'peso' || z.come === 'grammi'))) break;
        if (kv !== kz && /^(un|una|uno|poi)$/.test((pezzi[kv].parole[0] || {}).p || '')) break;
        const gv = v.come === 'peso' || v.come === 'grammi', gz = z.come === 'peso' || z.come === 'grammi';
        // «e 200 g di patate al forno»: i grammi detti prima del cibo sono i suoi, è un altro piatto; «farro 250 g»
        // (i grammi in fondo) sono della zuppa
        if (gv && !ancora && /^(?:e |ed )?[0-9]/.test((v.testo || '').trim())) break;
        if (gv && !gz && v.g >= 100 && v.g <= 800) {
          const pasto = z.pasto;
          Object.assign(z, misura(cz, v.g, 'g', 1, z.testo), { pasto });
        }
        ultimo = kv;
        voci.splice(i + 1, 1);
      }
    }
    // ---------------------------------------------------------------- panini e pizze (03/12/2026 sera)
    // «un cheeseburger con due fette di pane, hamburger, due fette di formaggio, pomodoro e maionese»: era il
    // cheeseburger intero PIÙ ogni ingrediente (il doppio). «Una fetta di pizza con pomodori secchi e mozzarella»: i
    // pomodori secchi sparivano e la mozzarella era una mozzarella intera in più.
    // - pizza: quello che c'è già in ogni pizza (mozzarella, pomodoro, olio) non si conta; il resto è un condimento con
    //   i grammi tipici di una pizza intera, in proporzione al pezzo mangiato (una fetta prende un quarto);
    // - panino col suo ricettario (cheeseburger, toast, piadina…): quello che c'è già non si conta, il resto si aggiunge
    //   coi grammi di una farcitura (non la porzione da piatto: 30 g di formaggio, non 40; 25 g di verdura, non 200);
    // - se nomina il pane, il panino lo sta descrivendo tutto: valgono solo le cose che dice, coi grammi della ricetta
    //   quando non li dice;
    // - «panino con…» e «hamburger con pane, …»: il pane più le cose dette, coi grammi di una farcitura.
    // Dopo «con» la lista continua con «,» ed «e»; un «un/una» apre un'altra cosa («una pizza con la bufala, una birra»).
    function farcisci(pz, k, trovate, prima, cp) {
      const art = /^(un|una|uno)$/.test((pz.parole[0] || {}).p || '');
      if (aperto && !(k === aperto.k + 1 && (pz.dopoE || pz.dopoVirgola || (pz.dopoCon && aperto.tipo === 'insalata')) && pz.pasto === aperto.pzPasto)) aperto = null;
      if (!aperto) {
        if (!prima || prima.sconosciuto || !cp || daPezzo.get(prima) !== k - 1 || pz.pasto !== pezzi[k - 1].pasto) return false;
        const tipo = cp.pizza ? 'pizza' : cp.panino || prima.cibo === 'panino_crudo' ? 'panino' : /^(hamburger|cotoletta)(_|$)/.test(prima.cibo) ? 'carne'
          : cp.insalata ? 'insalata' : cp.centrifuga ? 'centrifuga' : null;
        if (!tipo || farciti.has(prima)) return false;
        if (tipo === 'insalata' || tipo === 'centrifuga') {
          // la lista continua anche senza «con»: «insalata, carote e cetrioli»
          if (!pz.dopoCon && !((pz.dopoE || pz.dopoVirgola) && !art)) return false;
          aperto = { tipo, voce: prima, cp, pzPasto: pz.pasto, messe: new Set([prima.cibo]), membri: [], condito: false, base: null,
            quota: cp.ric ? prima.g / cp.d : pezziDi(prima) };
          return mescola(pz, k, trovate, art);
        }
        // senza «con» si apre solo un panino detto col nome («panino con prosciutto e mozzarella»: il «con» è nel nome)
        if (!pz.dopoCon && !(tipo !== 'carne' && (pz.dopoE || pz.dopoVirgola) && /\b(con|col|coi)\b/.test(prima.testo || '') && !art)) return false;
        aperto = { tipo, voce: prima, cp, pzPasto: pz.pasto, descritto: false, ass: [], debole: !pz.dopoCon,
          // più panini, più farcitura; due fette di pane fanno un panino
          quota: tipo === 'pizza' ? prima.g / (cp.ric ? cp.d : 330) : cp.ric ? prima.g / cp.d :
            /^fett/.test(prima.unita || '') ? Math.max(1, (prima.n || 1) / 2) :
            // 08/12/2026 sera: «hamburger di manzo 200 g con pane e formaggio» erano 200 hamburger di farcitura (6 kg di
            // formaggio, 23.580 kcal): i grammi detti sono un pezzo solo, non il numero dei pezzi
            pezziDi(prima), messe: new Set() };
        // «panino con…»: il panino è il pane
        if (prima.cibo === 'panino_crudo' && /^panin[oi]$/.test(prima.paroleNome)) {
          Object.assign(prima, misura(PER_ID.pane, pezziDi(prima), 'panino', 1, prima.testo), { pasto: prima.pasto, paroleNome: 'panino' });
          Object.assign(aperto, { cp: PER_ID.pane, descritto: true, quota: pezziDi(prima) });
        }
      } else if (aperto.tipo === 'insalata' || aperto.tipo === 'centrifuga') return mescola(pz, k, trovate, art);
      else if (art && !aperto.descritto) { aperto = null; return false; }
      const a = aperto;
      const pane = v => (PER_ID[v.cibo] || {}).cat === 'cereali' && /^(pane|pancarre|piadina|wrap|pan_|focaccia)/.test(v.cibo);
      const va = v => {
        const c = PER_ID[v.cibo];
        if (v.sconosciuto || !c) return false;
        if (a.tipo === 'pizza') return pz.dopoCon ? !/^(bevande|dolci|frutta|integratori|piatti)$/.test(c.cat) || /^patatine/.test(v.cibo)
          : /^(salumi|latticini|condimenti|carne|pesce|verdura|uova)$/.test(c.cat) || /^patatine/.test(v.cibo);
        if (pane(v)) return true;
        if (a.debole) return /^(salumi|latticini|condimenti|verdura)$/.test(c.cat);
        // le patatine accanto al panino sono un contorno, non una farcitura
        return /^(salumi|latticini|condimenti|carne|pesce|verdura|uova)$/.test(c.cat) || (pz.dopoCon && !/^(bevande|dolci|frutta|integratori|snack)$/.test(c.cat));
      };
      if (!trovate.length || !trovate.every(va)) { aperto = null; return false; }
      // la carne («un hamburger con…») diventa un panino solo se c'è il pane
      if (a.tipo === 'carne' && !a.descritto) {
        if (!trovate.some(pane)) { aperto = null; return false; }
        a.descritto = true; a.cp = { ric: [] };
      }
      a.k = k;
      const ric = a.cp.ric || [];
      const grammiRic = v => {
        const c = PER_ID[v.cibo];
        const r = ric.find(([id]) => id === v.cibo) || (pane(v) ? ric.find(([id]) => pane({ cibo: id })) : null) ||
          ric.find(([id]) => (PER_ID[id] || {}).cat === c.cat && !/^(verdura|condimenti)$/.test(c.cat));
        return r ? r[1] * a.quota : null;
      };
      const rimisura = (v, g) => Object.assign(v, misura(PER_ID[v.cibo], Math.max(1, Math.round(g)), 'g', 1, v.testo), { pasto: v.pasto, come: 'ricetta' });
      const detto = v => v.come !== 'porzione';
      for (const v of trovate) {
        const c = PER_ID[v.cibo];
        // detto due volte senza quantità («delle fette di formaggio, del formaggio fuso»): è lo stesso
        if (!detto(v) && a.messe.has(v.cibo)) continue;
        a.messe.add(v.cibo);
        if (a.tipo === 'pizza') {
          // c'è già in ogni pizza (e nel suo ricettario)
          if (/^(mozzarella|mozzarelline|passata|sugo_pronto|pomodori|olio|senza_calorie|basilico|origano)$/.test(v.cibo) || ric.some(([id]) => id === v.cibo)) continue;
          if (v.cibo === 'patatine_sacchetto' && !detto(v)) v.cibo = 'patatine_fritte';   // sulla pizza sono fritte
          if (!detto(v)) rimisura(v, (SU_PIZZA[v.cibo] || SU_PIZZA[c.cat] || Math.min(c.d, 40)) * a.quota);
          v.suPizza = a.voce;   // alla fine diventa una voce sola con la sua pizza (05/12/2026)
          voci.push(v); farciti.add(v);
          continue;
        }
        if (pane(v) && !a.descritto && ric.length) {
          // nomina il pane: il panino lo sta descrivendo lui. Il panino col ricettario esce, tornano le cose già dette.
          const i = voci.indexOf(a.voce);
          if (i >= 0) voci.splice(i, 1);
          a.descritto = true;
          for (const w of a.ass) { if (!detto(w)) rimisura(w, grammiRic(w) || Math.min(PER_ID[w.cibo].d, FARCITURA[PER_ID[w.cibo].cat] || 1e9)); voci.push(w); farciti.add(w); }
          a.ass = [];
        }
        if (!a.descritto && ric.length && (ric.some(([id]) => id === v.cibo) || (/^(latticini|carne|salumi)$/.test(c.cat) && ric.some(([id]) => (PER_ID[id] || {}).cat === c.cat)))) {
          a.ass.push(v);   // c'è già nel panino (o lo sostituisce: un formaggio al posto della sottiletta)
          continue;
        }
        if (!detto(v)) {
          const g = (a.descritto && grammiRic(v)) || (FARCITURA[v.cibo] || (FARCITURA[c.cat] ? Math.min(c.d, FARCITURA[c.cat]) : 0)) * a.quota;
          if (g) rimisura(v, g);
        }
        voci.push(v); farciti.add(v);
      }
      return true;
    }
    // ---------------------------------------------------------------- insalate e centrifughe (03/12/2026 sera)
    // Sue parole: «voglio poter mettere che mangio carote, cetrioli, insalata, oppure che sto mangiando un'insalata
    // mista di queste cose», e «il condimento non riesce a calcolarlo». Un'insalata con la sua lista prende le verdure
    // coi grammi di un'insalata (non di un contorno: 50 g di cetrioli, non 150); l'insalata mista con la lista è quello
    // che dice lui (la foglia di base, se non la nomina). Il condimento (poco olio, aceto, sale) si aggiunge alla fine.
    // La centrifuga prende le cose dette e alla fine il bicchiere si divide fra loro.
    function mescola(pz, k, trovate, art) {
      const a = aperto;
      if (art && !pz.dopoCon) { aperto = null; return false; }
      const va = v => {
        const c = PER_ID[v.cibo];
        if (v.sconosciuto || !c) return false;
        if (a.tipo === 'centrifuga') return /^(frutta|verdura)$/.test(c.cat) || /^succo/.test(v.cibo);
        // aperta con «con» («insalatona con tonno, mais, uova e pomodori»), la lista prende tutto quello che va in un'insalata
        if (pz.dopoCon || a.conCon) { if (pz.dopoCon) a.conCon = true; return /^(verdura|legumi|pesce|latticini|uova|secca|condimenti|carne|salumi|frutta)$/.test(c.cat) || !!c.insalata; }
        return /^(verdura|condimenti)$/.test(c.cat) || !!c.insalata;
      };
      if (!trovate.length || !trovate.every(va)) { aperto = null; return false; }
      a.k = k;
      const q = a.quota;
      if (a.tipo === 'centrifuga') {
        if (!a.registrata) { a.registrata = true; centrifughe.push(a); }
        for (const v of trovate) {
          if (a.messe.has(v.cibo)) continue;
          a.messe.add(v.cibo); a.membri.push(v); voci.push(v); farciti.add(v);
        }
        return true;
      }
      if (!a.registrata) {
        a.registrata = true; insalate.push(a);
        const testa = a.voce;
        a.mista = !!a.cp.ric;
        if (!a.mista && testa.come === 'porzione') rimisuraV(testa, (IN_INSALATA[testa.cibo] || 60) * q);
        a.membri.push(testa);
      }
      for (const v of trovate) {
        const c = PER_ID[v.cibo];
        const detto = v.come !== 'porzione';
        if (!detto && a.messe.has(v.cibo)) continue;   // «un'insalata con insalata, carote…»
        a.messe.add(v.cibo);
        if (a.voce.cibo === 'insalata' && c.insalata && !c.ric && v.cibo !== 'insalata' && a.membri.includes(a.voce) && !a.fogliaDetta) {
          // «un'insalata con lattuga, pomodori e mozzarella»: l'insalata è la lattuga (erano 80 g di insalata più 60 di lattuga)
          a.fogliaDetta = true;
          const i = voci.indexOf(a.voce);
          if (i >= 0) voci.splice(i, 1);
          a.membri.splice(a.membri.indexOf(a.voce), 1);
        }
        if (a.mista && c.cat === 'verdura' && v.cibo !== 'olio') {
          // «insalata mista con carote e cetrioli»: dentro c'è quello che dice (la foglia di base resta, se non ne nomina
          // una). Con tonno o mozzarella soltanto, invece, è l'insalata mista più quelli.
          a.mista = false;
          const testa = a.voce;
          const i = voci.indexOf(testa);
          if (i >= 0) voci.splice(i, 1);
          a.membri.splice(a.membri.indexOf(testa), 1);
          if (!c.insalata) {
            const base = rimisuraV(Object.assign({}, testa, { cibo: 'insalata' }), IN_INSALATA.insalata * q);
            voci.push(base); daPezzo.set(base, daPezzo.get(testa)); farciti.add(base);
            a.base = base; a.membri.push(base);
          } else a.senzaBase = true;
        }
        if (v.cibo === 'olio' || v.cibo === 'condimento_insalata') {
          // «con olio e aceto»: il suo condimento (poco olio); con i grammi detti, quelli
          a.condito = true;
          if (!detto) Object.assign(v, misura(PER_ID.condimento_insalata, null, null, q, v.testo), { pasto: v.pasto });
        } else if (c.insalata && c.cat === 'verdura' && a.base && !a.senzaBase) {
          const i = voci.indexOf(a.base);
          if (i >= 0) voci.splice(i, 1);
          a.membri.splice(a.membri.indexOf(a.base), 1);
          a.senzaBase = true;
          if (!detto) rimisuraV(v, (IN_INSALATA[v.cibo] || 60) * q);
        } else if (!detto) rimisuraV(v, (IN_INSALATA[v.cibo] || (IN_INSALATA[c.cat] ? Math.min(c.d, IN_INSALATA[c.cat]) : c.d)) * q);
        a.membri.push(v); voci.push(v); farciti.add(v);
      }
      return true;
    }
    // centrifughe: il bicchiere si divide fra le cose dette, ognuna col suo succo (limone: un tocco)
    for (const a of centrifughe) {
      const parti = a.membri.filter(v => voci.includes(v));
      const veri = parti.filter(v => v.cibo !== 'limone');
      if (!veri.length) continue;
      const testa = a.voce;
      const i = voci.indexOf(testa);
      if (i >= 0) voci.splice(i, 1);
      for (const v of parti) if (v.cibo === 'limone' && v.come !== 'peso' && v.come !== 'grammi') rimisuraV(v, 10 * a.quota);
      const fissi = veri.filter(v => v.come === 'peso' || v.come === 'grammi');
      const liberi = veri.filter(v => !fissi.includes(v));
      const resta = Math.max(0, testa.g - fissi.reduce((s, v) => s + v.g, 0) - parti.filter(v => v.cibo === 'limone').reduce((s, v) => s + v.g, 0));
      for (const v of liberi) {
        const id = SUCCO_DI[v.cibo] && PER_ID[SUCCO_DI[v.cibo]] ? SUCCO_DI[v.cibo] : v.cibo;
        Object.assign(v, misura(PER_ID[id], Math.max(1, Math.round(resta / liberi.length)), 'g', 1, v.testo), { pasto: testa.pasto, come: 'ricetta' });
      }
    }
    // insalate: il condimento (poco olio, aceto e sale) a parte, se non l'ha già detto e non l'ha mangiata scondita
    if (!opz.dentroRicetta && !scondita) {
      const condisci = (dopo, q) => {
        const j = voci.indexOf(dopo);
        if (j < 0) return;
        const c = Object.assign(misura(PER_ID.condimento_insalata, null, null, q, dopo.testo), { pasto: dopo.pasto, condimento: true });
        voci.splice(j + 1, 0, c);
      };
      const fatte = new Set();
      // 24/12/2026 notte: «insalata con salsa yogurt», «insalata con maionese»: la salsa è il condimento, niente olio in più
      const SALSE_INSALATA = new Set(['maionese', 'maionese_light', 'maionese_vegana', 'salsa_rosa', 'salsa_yogurt', 'salsa_caesar', 'salsa_ranch',
        'salsa_mille_isole', 'vinaigrette', 'salsa_insalata', 'senape_miele', 'salsa_tonnata', 'salsa_tartara', 'tzatziki', 'salsa_aioli',
        'salsa_curry', 'salsa_kebab', 'salsa_burger', 'salsa_samurai', 'salsa_andalusa', 'salsa_algerina']);
      // (solo la salsa entrata nell'insalata: «würstel con maionese e insalata» l'olio lo vuole)
      const conSalsa = lista => lista.some(w => SALSE_INSALATA.has(w.cibo) || (w.dentro || []).some(x => SALSE_INSALATA.has(x.cibo)) || (() => {
        // la salsa detta subito dopo l'insalata, con «con» o nello stesso pezzo
        const dopo = voci[voci.indexOf(w) + 1], kw = daPezzo.get(w), kd = dopo && daPezzo.get(dopo);
        return !!dopo && SALSE_INSALATA.has(dopo.cibo) && dopo.pasto === w.pasto && kw !== undefined && kd !== undefined && (kd === kw || (kd === kw + 1 && (pezzi[kd] || {}).dopoCon));
      })());
      for (const a of insalate) {
        a.membri.forEach(v => fatte.add(v));
        const qui = a.membri.filter(v => voci.includes(v));
        const detto = voci.some(w => (w.cibo === 'olio' || w.cibo === 'condimento_insalata') && qui.length && w.pasto === qui[0].pasto) || conSalsa(qui);
        if (!a.condito && !detto && qui.length) condisci(qui[qui.length - 1], a.quota);
      }
      for (const v of voci.slice()) {
        const c = PER_ID[v.cibo];
        if (!c || !c.insalata || v.sconosciuto || fatte.has(v) || farciti.has(v)) continue;
        if (voci.some(w => (w.cibo === 'olio' || w.cibo === 'condimento_insalata') && w.pasto === v.pasto) || conSalsa([v])) continue;
        condisci(v, c.ric ? v.g / c.d : (v.n && v.n > 1 && v.come === 'pezzi' ? v.n : 1));
      }
    }
    // 09/12/2026, sua regola: «intendo sempre crudo». I grammi detti della carne sono la carne cruda anche se dice come
    // l'ha cotta («200 grammi di pollo alla griglia» = 200 g di pollo crudo, non 200 g di pollo già cotto, che ha un terzo
    // di calorie e proteine in più). Il peso da cotto solo se lo dice lui, come per la pasta: «cotto», «pronto», «avanzi».
    // Il roast beef si compra già cotto: resta com'è.
    for (const v of voci) {
      const c = PER_ID[v.cibo];
      if (!c || c.cat !== 'carne' || !c.crudo || !PER_ID[c.crudo] || !(v.come === 'peso' || v.come === 'grammi')) continue;
      const t = (v.testo || '').toLowerCase();
      if (/\bcott[aoie]\b|\bpront[aoie]\b|avanz|roast|rosbif/.test(t)) continue;
      const pasto = v.pasto;
      Object.assign(v, misura(PER_ID[c.crudo], v.g, 'g', 1, v.testo), { pasto });
    }
    // 09/12/2026, sua regola: sulla carne «un filino d'olio e un poco poco di sale», a volte pepe, peperoncino, paprika o
    // noce moscata. Ogni pezzo di carne fresca porta il suo condimento (5 g d'olio; sale e spezie non contano), come
    // l'insalata: non se l'ha già detto (olio nello stesso pasto), se è «scondita/senza olio», dentro un panino o una
    // ricetta. Le carni grasse o cotte nel loro grasso (hamburger, salsiccia, macinato, costine…) no.
    if (!opz.dentroRicetta && !scondita && PER_ID.condimento_carne) {
      const CONDITE = /^(pollo|pollo_cotto|pollo_coscia|pollo_coscia_cotta|tacchino|tacchino_cotto|manzo|manzo_cotto|vitello|vitello_cotto|maiale|maiale_cotto|filetto_maiale|filetto_maiale_cotto|braciola_maiale|filetto_manzo|filetto_manzo_cotto|tagliata|tagliata_cotta|costata|agnello|agnello_cotto|costolette_agnello|capretto|coniglio|coniglio_cotto|cavallo|cinghiale|cervo|capriolo|faraona|anatra|quaglia|arista|arista_cotta|arrosto)$/;
      for (const v of voci.slice()) {
        const c = PER_ID[v.cibo];
        if (!c || v.sconosciuto || v.dentro || farciti.has(v) || !(CONDITE.test(v.cibo) || c.filo) || /roast|rosbif/.test((v.testo || '').toLowerCase())) continue;
        const stesso = voci.filter(w => w.pasto === v.pasto && w !== v);
        if (stesso.some(w => w.cibo === 'olio' || w.cibo === 'condimento_carne' && w.per === v)) continue;
        if (stesso.some(w => /^(pane|panino|piadina|tramezzino|toast)/.test(w.cibo) || (PER_ID[w.cibo] || {}).panino)) continue;
        // un filo ogni pezzo: uno fino a circa 300 g di carne cruda, poi mezzo in più ogni 125 g
        const crudo = c.crudo && PER_ID[c.crudo] ? v.k / Math.max(1, PER_ID[c.crudo].k) * 100 : v.g;
        const q = Math.max(1, Math.round(crudo / 250 * 2) / 2);
        const cond = Object.assign(misura(PER_ID.condimento_carne, null, null, q, v.testo), { pasto: v.pasto, condimento: true, per: v });
        voci.splice(voci.indexOf(v) + 1, 0, cond);
      }
      for (const v of voci) delete v.per;
    }
    // «hamburger con patatine», «kebab e patatine»: lì le patatine sono quelle fritte, non quelle del sacchetto
    if (voci.some(v => /^(hamburger|kebab|cotoletta|bastoncini|pizza)/.test(v.cibo) || (PER_ID[v.cibo] || {}).panino || (PER_ID[v.cibo] || {}).pizza || /^(big_mac|mc_|mcchicken|filet_o_fish|whopper|double_whopper)/.test(v.cibo))) {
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
      if (v.sconosciuto || v.ricetta || !vaga(v)) continue;
      if (voci.some((w, j) => j !== i && !w.via && !w.ricetta && w.cibo === v.cibo && w.pasto === v.pasto && precisa(w))) v.via = true;
    }
    for (let i = voci.length - 1; i >= 0; i--) if (voci[i].via) voci.splice(i, 1);
    // «mi sono fatto un frullato con latte, banana e avena»: il frullato è il bicchiere, contano gli ingredienti
    for (let i = voci.length - 1; i >= 0; i--) {
      if (voci[i].sconosciuto && /^(frullat[oi]|shake|frappe|smoothie|beverone|bibitone|pappone|bowl|ciotola)$/.test(voci[i].parole) && voci.some(v => !v.sconosciuto)) voci.splice(i, 1);
    }
    // «sushi: 6 nigiri, 8 uramaki»: se ci sono i pezzi uno per uno, il sushi generico era il titolo (02/12/2026)
    const PEZZI_SUSHI = /^(nigiri|nigiri_tonno|nigiri_gambero|uramaki|uramaki_fritto|hosomaki|temaki|gunkan|sashimi|onigiri)$/;
    if (voci.some(v => PEZZI_SUSHI.test(v.cibo))) {
      for (let i = voci.length - 1; i >= 0; i--) if (voci[i].cibo === 'sushi' && voci[i].come === 'porzione') voci.splice(i, 1);
    }
    // ---------------------------------------------------------------- la pizza con i suoi condimenti (05/12/2026)
    // Sua segnalazione: «Pizza con pomodorini, salsiccia e grana» erano quattro voci (margherita, pomodorini, salsiccia,
    // grana), «non credo sia corretto». Una pizza detta coi condimenti è una cosa sola: una voce col suo nome, i grammi
    // e i valori di tutto, e le parti in `dentro` (si vedono toccandola). I grammi dei condimenti restano quelli di
    // prima (SU_PIZZA, in proporzione alla fetta).
    for (const pz of voci.slice()) {
      const sopra = voci.filter(v => v.suPizza === pz);
      if (!sopra.length || pz.sconosciuto) continue;
      const parti = [pz].concat(sopra).map(v => ({ cibo: v.cibo, nome: v.nome, g: v.g, k: v.k, p: v.p, c: v.c, gr: v.gr, fib: v.fib }));
      const r1 = x => Math.round(x * 10) / 10;
      const somma = k => parti.reduce((s, x) => s + (x[k] || 0), 0);
      const nomi = sopra.map(v => v.nome.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase());
      const lista = nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi[0];
      Object.assign(pz, { nome: (pz.cibo === 'pizza' ? 'Pizza' : pz.nome) + ' con ' + lista, g: r1(somma('g')), k: Math.round(somma('k')),
        p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')), stima: true, dentro: parti });
      for (const v of sopra) voci.splice(voci.indexOf(v), 1);
    }
    for (const v of voci) delete v.suPizza;
    // ---------------------------------------------------------------- l'insalata è una voce sola (06/12/2026)
    // Sua segnalazione: «insalata mista pomodorini e insalata» contava insalata mista 210 g + pomodorini 150 + insalata
    // 80, «continua a essere molto ambiguo come calcola l'insalata mista». Ora l'insalata è una voce sola, col nome
    // che dice cosa c'è dentro («Insalata mista: insalata e pomodorini») e le parti in `dentro`, come la pizza; anche
    // l'insalata mista detta da sola mostra le sue quattro verdure. Il condimento resta una voce a parte.
    {
      const r1 = x => Math.round(x * 10) / 10;
      const parte = v => ({ cibo: v.cibo, nome: v.nome, g: v.g, k: v.k, p: v.p, c: v.c, gr: v.gr, fib: v.fib });
      const daRicetta = (id, g) => { const c = PER_ID[id]; const f = g / 100;
        return { cibo: id, nome: c.n, g: r1(g), k: Math.round(c.k * f), p: r1(c.p * f), c: r1(c.c * f), gr: r1(c.g * f), fib: r1((c.fib || 0) * f) }; };
      const elenco = nomi => nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi[0];
      const corto = n => n.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase();
      const mista = PER_ID.insalata_mista;
      const sueVerdure = v => mista.ric.map(([id, g]) => daRicetta(id, g * v.g / mista.d)).filter(x => PER_ID[x.cibo]);
      for (const a of insalate) {
        const qui = a.membri.filter(v => voci.includes(v) && !v.sconosciuto && v.cibo !== 'olio' && v.cibo !== 'condimento_insalata');
        if (qui.length < 2) continue;
        const parti = [];
        for (const v of qui) if (v.cibo === 'insalata_mista' && !v.dentro) parti.push(...sueVerdure(v)); else parti.push(v.dentro ? v.dentro : parte(v));
        const piatte = [].concat(...parti);
        const somma = k => piatte.reduce((s, x) => s + (x[k] || 0), 0);
        const testa = /insalatona/.test(a.voce.testo || '') ? 'Insalatona' : (/mist[ae]/.test(a.voce.testo || '') || a.voce.cibo === 'insalata_mista') ? 'Insalata mista' : 'Insalata';
        const prima = qui[0];
        const testi = [...new Set([a.voce].concat(qui).map(v => v.testo).filter(Boolean))];
        Object.assign(prima, { cibo: testa === 'Insalata' ? 'insalata' : 'insalata_mista', nome: testa + ': ' + elenco(piatte.map(x => corto(x.nome))),
          g: r1(somma('g')), k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')),
          stima: true, dentro: piatte, testo: testi.join(', '), dubbio: qui.some(v => v.dubbio) || undefined });
        if (!prima.dubbio) delete prima.dubbio;
        for (const v of qui.slice(1)) voci.splice(voci.indexOf(v), 1);
      }
      // «un'insalata mista» da sola: quello che conta dentro (insalata, pomodori, carote e cetrioli) si vede nel nome
      for (const v of voci) if (v.cibo === 'insalata_mista' && !v.dentro && !v.sconosciuto) {
        const piatte = sueVerdure(v);
        Object.assign(v, { nome: 'Insalata mista: ' + elenco(piatte.map(x => corto(x.nome))), dentro: piatte });
      }
    }
    // ---------------------------------------------------------------- pasta o riso COTTI col loro condimento (21/12/2026)
    // I piatti che hanno una ricetta (al ragù, al pesto, al pomodoro…) li prende già la riga «pasta cotta al ragù» in alto.
    // Per tutti gli altri condimenti («riso cotto con il pesto»): se i grammi sono della pasta o del riso COTTI e ha nominato un
    // condimento senza dire quanto, il peso comprende anche quello. Una voce sola: il condimento pesa quanto una porzione
    // ogni 100 g di base cruda (la pasta cotta di 100 g crudi pesa circa 220 g), il resto dei grammi è pasta o riso cotti.
    for (let i = 0; i + 1 < voci.length; i++) {
      const b = voci[i], s = voci[i + 1], cb = PER_ID[b.cibo], cs = PER_ID[s.cibo];
      if (!cb || !cs || b.sconosciuto || s.sconosciuto || b.dentro || s.dentro || b.pasto !== s.pasto) continue;
      if (!/^(pasta_cotta|riso_cotto)$/.test(b.cibo) || b.come !== 'peso' || s.come !== 'porzione') continue;
      if (!(cs.cat === 'condimenti' || /^ragu/.test(cs.id) || cs.id === 'besciamella') || /^(olio|burro|olio_semi|aceto_balsamico|senza_calorie|salsa_soia)$/.test(cs.id)) continue;
      const kb = daPezzo.get(b), ks = daPezzo.get(s);
      if (kb === undefined || ks === undefined || !(ks === kb || (ks === kb + 1 && pezzi[ks].dopoCon))) continue;
      const r1 = x => Math.round(x * 10) / 10;
      const quota = s.g / (cb.d + s.g);
      const base = Object.assign({}, b, misura(cb, r1(b.g * (1 - quota)), 'g', 1, b.testo));
      const cond = Object.assign({}, s, misura(cs, r1(b.g * quota), 'g', 1, s.testo));
      const parte = v => ({ cibo: v.cibo, nome: v.nome, g: v.g, k: v.k, p: v.p, c: v.c, gr: v.gr, fib: v.fib });
      const parti = [parte(base), parte(cond)];
      const somma = k => parti.reduce((t, x) => t + (x[k] || 0), 0);
      const nomeS = cs.n.replace(/\s*\(.*?\)\s*/g, ' ').trim();
      Object.assign(b, { nome: cb.n + ' con ' + nomeS.charAt(0).toLowerCase() + nomeS.slice(1) + ' (' + Math.round(b.g) + ' g in tutto)',
        k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')),
        stima: true, dentro: parti, testo: [b.testo, s.testo].filter(Boolean).join(' con ') });
      voci.splice(i + 1, 1);
    }
    // ---------------------------------------------------------------- i grammi di un piatto di pasta sono la pasta (07/12/2026)
    // Sua segnalazione: «120 g di pasta al pomodoro» faceva 188 kcal, cioè 120 g di piatto già condito. Lui pesa la pasta
    // cruda: sono 120 g di pasta col suo sugo (396 g di piatto, 622 kcal). Vale per i piatti di pasta e riso.
    // 08/12/2026, sua regola definitiva («non voglio mai più vedere questi errori»): «350 g di pasta al ragù» faceva 574 kcal
    // perché sopra i 200 g si leggevano i grammi del piatto. I grammi detti sono SEMPRE la pasta (o il riso) cruda, quanti
    // che siano; i grammi del piatto solo se lo dice lui: «cotta», «pronta», «avanzi», «il piatto pesava».
    // «pasta al pomodoro, circa 100 grammi di pasta» (08/12/2026 sera): i grammi detti dopo sono la pasta di quel piatto,
    // non altri 100 g di pasta in bianco (contava il piatto intero più la pasta)
    for (let i = 1; i < voci.length; i++) {
      const w = voci[i];
      if (!condimentoFuoriScala(w)) continue;
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
        const v = voci[j], c = PER_ID[v.cibo];
        if (v.pasto !== w.pasto || v.sconosciuto) break;
        if (!baseCereale(c) || ['peso', 'grammi', 'ricetta'].includes(v.come)) continue;
        const pv = v.pasto, pw = w.pasto, cw = PER_ID[w.cibo];
        Object.assign(v, misura(c, w.g, 'g', 1, v.testo + ', ' + (w.testo || '').match(/\d+(?:\.\d+)? ?(?:g|gr|grammi|etti?)$/)[0]), { pasto: pv });
        Object.assign(w, misura(cw, null, null, 1, w.testo), { pasto: pw });
        break;
      }
    }
    for (let i = 1; i < voci.length; i++) {
      const w = voci[i], v = voci[i - 1], c = PER_ID[v.cibo];
      if (!/^(pasta|pasta_integrale|riso)$/.test(w.cibo) || w.come !== 'peso' || !c || !c.ric || v.come === 'peso' || v.dentro || v.pasto !== w.pasto) continue;
      const base = (c.ric[0] || [])[0];
      if (!(w.cibo === 'riso' ? base === 'riso' : /^(pasta|pasta_integrale)$/.test(base)) || (c.ric[0] || [])[1] < 70) continue;
      if (!/^(?:(?:circa|sono|erano|era|di|da|tipo|quasi|piu o meno|cioe|e) )*\d+(?:\.\d+)? ?(?:g|gr|grammi|etti?)(?: (?:di|d))? [a-z ]{3,40}$/.test((w.testo || '').trim())) continue;
      Object.assign(v, { g: w.g, come: 'peso', testo: v.testo + ', ' + w.testo });
      voci.splice(i, 1); i--;
    }
    for (const v of voci) {
      const c = PER_ID[v.cibo];
      if (!c || !c.ric || v.come !== 'peso' || v.dentro || v.ricetta || c.zuppa || /^(insalata_riso)$/.test(v.cibo)) continue;
      const [base, gBase] = c.ric[0];
      if (!/^(pasta|pasta_integrale|riso)$/.test(base) || gBase < 70) continue;
      const t = (v.testo || '').toLowerCase();
      const crudo = /\bcrud[aoie]|\bsecc[aoih]/.test(t);
      if (!crudo && /\bcott[aoie]|\bpront[aoie]|avanz|piatto (?:pesava|pesa|era di|da \d)/.test(t)) continue;
      // 18/12/2026, sua regola: la pasta al forno si pesa già fatta (pasta + ragù + besciamella + mozzarella insieme),
      // quindi i grammi detti sono il piatto intero, non la pasta cruda: «450 g di pasta al forno» = 450 g di piatto
      if (v.cibo === 'pasta_forno' && !crudo) continue;
      const f = v.g / gBase, r1 = x => Math.round(x * 10) / 10;
      // «pasta integrale al pomodoro»: la pasta della ricetta è quella integrale (08/12/2026 sera)
      const integrale = base === 'pasta' && /\bintegral[ei]\b/.test(t) && PER_ID.pasta_integrale;
      const dentro = c.ric.map(([id0, g], i) => { const id = i === 0 && integrale ? 'pasta_integrale' : id0; const ci = PER_ID[id]; const gg = g * f, q = gg / 100;
        return { cibo: id, nome: ci.n, g: r1(gg), k: Math.round(ci.k * q), p: r1(ci.p * q), c: r1(ci.c * q), gr: r1(ci.g * q), fib: r1((ci.fib || 0) * q) }; });
      const somma = k => dentro.reduce((s, x) => s + (x[k] || 0), 0);
      const detti = v.g;
      Object.assign(v, { nome: c.n + ' (' + Math.round(detti) + ' g di ' + (base === 'riso' ? 'riso crudo' : integrale ? 'pasta integrale cruda' : 'pasta cruda') + ')',
        g: r1(c.d * f), n: r1(c.d * f), k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')),
        fib: r1(somma('fib')), stima: true, dentro });
    }
    // ---------------------------------------------------------------- il riso o la pasta col suo pesto è un piatto solo (10/12/2026)
    // Sua segnalazione: «150 grammi di riso con pesto di basilico Despar» erano due voci, riso e pesto, «non mette insieme il
    // riso con il pesto». Come la pizza e l'insalata, un riso o una pasta a grammi (crudi) con il suo pesto, o con un prodotto
    // suo come il pesto Despar, è una voce sola: il nome dice tutto, le parti stanno in `dentro`. I grammi del pesto sono
    // quelli che dice; se non li dice, 30 g ogni 100 g di riso o pasta, come «pasta al pesto». Solo dopo «con/col/coi» o nello
    // stesso pezzo («riso al pesto»): «riso, pesto» e «riso e pesto» restano due voci.
    for (let i = 0; i + 1 < voci.length; i++) {
      const b = voci[i], s = voci[i + 1], cs = PER_ID[s.cibo];
      if (!cs || !PER_ID[b.cibo] || b.sconosciuto || s.sconosciuto || b.dentro || s.dentro || b.pasto !== s.pasto) continue;
      if (!/^(pasta|pasta_integrale|riso)$/.test(b.cibo) || !['peso', 'porzione'].includes(b.come) || !(s.cibo === 'pesto' || cs.mio)) continue;
      const kb = daPezzo.get(b), ks = daPezzo.get(s);
      if (kb === undefined || ks === undefined || !(ks === kb || (ks === kb + 1 && pezzi[ks].dopoCon))) continue;
      const r1 = x => Math.round(x * 10) / 10;
      const parte = v => ({ cibo: v.cibo, nome: v.nome, g: v.g, k: v.k, p: v.p, c: v.c, gr: v.gr, fib: v.fib });
      const condimento = s.come === 'porzione' ? Object.assign({}, s, misura(cs, r1(s.g * b.g / 100), 'g', 1, s.testo)) : s;
      const parti = [parte(b), parte(condimento)];
      const somma = k => parti.reduce((t, x) => t + (x[k] || 0), 0);
      const nomeS = condimento.nome.replace(/\s*\(.*?\)\s*/g, ' ').trim();
      const base = b.cibo === 'riso' ? 'Riso' : b.cibo === 'pasta_integrale' ? 'Pasta integrale' : 'Pasta';
      Object.assign(b, { nome: base + ' con ' + nomeS.charAt(0).toLowerCase() + nomeS.slice(1) + ' (' + Math.round(b.g) + ' g di ' + (b.cibo === 'riso' ? 'riso crudo' : b.cibo === 'pasta_integrale' ? 'pasta integrale cruda' : 'pasta cruda') + ')',
        g: r1(somma('g')), k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')),
        stima: true, dentro: parti, testo: [b.testo, s.testo].filter(Boolean).join(' con ') });
      voci.splice(i + 1, 1);
    }
    // ---------------------------------------------------------------- la crespella col suo ripieno è un piatto solo (18/12/2026)
    // Sua segnalazione: «100 grammi di crespella al salmone» erano una crêpe + 150 g di salmone fresco a parte (530 kcal).
    // I ripieni più comuni hanno il loro piatto (fai_cibi.py, crespella_*); per tutti gli altri («crespella con pollo e
    // funghi», «crepes al tonno e carciofi») la crêpe prende i ripieni detti dopo «con/al/e» e diventa una voce sola:
    // ogni ripieno pesa quanto in una crespella (non la porzione da piatto), o i grammi che dice lui. Solo dopo «con/al»
    // o dentro lo stesso pezzo; un «un/una» apre un'altra cosa («una crespella e un'insalata»).
    const RIPIENO_CAT = /^(salumi|latticini|pesce|carne|verdura|uova|frutta|legumi)$/;
    const RIPIENO_ID = { nutella: 35, marmellata: 30, zucchero: 12, miele: 20, frutti_mare: 50, ragu: 50, besciamella: 30, passata: 40, rucola: 10,
      cioccolato: 25, cioccolato_fondente: 20, mascarpone: 35, philadelphia: 30, ricotta: 40, mozzarella: 40, parmigiano: 8 };
    const RIPIENO_CAT_G = { salumi: 25, pesce: 30, latticini: 30, carne: 40, verdura: 40, uova: 40, frutta: 50, legumi: 40 };
    for (let i = 0; i < voci.length; i++) {
      const b = voci[i], cb = PER_ID[b.cibo];
      if (!cb || b.sconosciuto || b.dentro || !(b.cibo === 'crepe' || /^crespella_/.test(b.cibo))) continue;
      const kb = daPezzo.get(b);
      if (kb === undefined) continue;
      const connettore = /\b(con|col|coi|al|allo|alla|ai|agli|alle|all|ripien[aeoi]|farcit[aeoi])\b/.test(b.testo || '');
      const prese = [];
      let ultimo = kb, conCon = connettore;
      for (let j = i + 1; j < voci.length; j++) {
        const w = voci[j], cw = PER_ID[w.cibo], kw = daPezzo.get(w);
        if (/^condimento_(carne|insalata)$/.test(w.cibo) && w.pasto === b.pasto) continue;   // l'olio messo dopo la carne o l'insalata
        if (!cw || w.sconosciuto || w.dentro || kw === undefined || w.pasto !== b.pasto) break;
        const pz = pezzi[kw] || {};
        const art = /^(un|una|uno)$/.test(((pz.parole || [])[0] || {}).p || '');
        const stessoPezzo = kw === ultimo;
        if (kw > ultimo && pezzi.slice(ultimo + 1, kw + 1).some(x => x.dopoCon)) conCon = true;
        // un pezzo in mezzo senza voci (era già letto come parte della crêpe) non interrompe la lista
        const buco = kw > ultimo + 1 && !voci.some(v => { const m = daPezzo.get(v); return m > ultimo && m < kw; });
        if (!stessoPezzo && !((kw === ultimo + 1 || buco) && !art && (pz.dopoCon || ((pz.dopoE || pz.dopoVirgola) && conCon)))) break;
        if (!(RIPIENO_CAT.test(cw.cat) || RIPIENO_ID[w.cibo] !== undefined)) break;
        prese.push(w); ultimo = kw;
      }
      if (!prese.length) continue;
      const r1 = x => Math.round(x * 10) / 10;
      const ripieno1 = (cb.ric || []).slice(4);   // i primi quattro sono la crêpe: farina, uovo, latte, burro
      const baseRic = (cb.ric || []).slice(0, 4);
      const gAgg = w => RIPIENO_ID[w.cibo] !== undefined ? RIPIENO_ID[w.cibo] : Math.min((PER_ID[w.cibo] || {}).d || 40, RIPIENO_CAT_G[(PER_ID[w.cibo] || {}).cat] || 40);
      const dettaW = w => w.come === 'peso' || w.come === 'grammi';
      const tipici = prese.filter(w => !dettaW(w));
      const somma1 = ripieno1.reduce((t, [, g]) => t + g, 0) + tipici.reduce((t, w) => t + gAgg(w), 0);
      const riduci = ripieno1.length ? 1 : Math.min(1, 90 / Math.max(1, tipici.reduce((t, w) => t + gAgg(w), 0)));
      // quante crespelle: i grammi detti sono quelli del piatto finito
      const per1 = 70 + somma1 * riduci;
      const n = dettaW(b) ? (b.g || per1) / (b.cibo === 'crepe' ? per1 : cb.d) : Math.max(1, b.cibo === 'crepe' ? (b.g || 70) / 70 : (b.g || cb.d) / cb.d);
      const parti = [];
      const metti = (id, g) => { const ci = PER_ID[id]; if (!ci || !(g > 0)) return; const q = g / 100;
        parti.push({ cibo: id, nome: ci.n, g: r1(g), k: Math.round(ci.k * q), p: r1(ci.p * q), c: r1(ci.c * q), gr: r1(ci.g * q), fib: r1((ci.fib || 0) * q) }); };
      for (const [id, g] of baseRic) metti(id, g * n);
      for (const [id, g] of ripieno1) metti(id, g * n * riduci);
      for (const w of prese) metti(w.cibo, dettaW(w) ? w.g : gAgg(w) * n * riduci);
      const somma = k => parti.reduce((t, x) => t + (x[k] || 0), 0);
      const nomi = prese.map(w => (PER_ID[w.cibo].n || w.cibo).split(' (')[0].toLowerCase());
      const nomeCrespella = b.cibo === 'crepe' ? 'Crespella' : cb.n.replace(/ con .*$/, '');
      const grammi = r1(n * 70 + parti.slice(4).reduce((t, x) => t + x.g, 0));
      Object.assign(b, { nome: nomeCrespella + ' con ' + (b.cibo === 'crepe' ? '' : cb.n.replace(/^.* con /, '') + ' e ') + nomi.join(' e '),
        g: grammi, k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')),
        stima: true, dentro: parti, testo: [b.testo].concat(prese.map(w => w.testo)).filter(Boolean).join(' con ') });
      for (const w of prese) voci.splice(voci.indexOf(w), 1);
      // l'insalata che era solo il ripieno (rucola…) non porta il suo condimento
      if (prese.some(w => (PER_ID[w.cibo] || {}).insalata || w.cibo === 'rucola') && !voci.some(v => /^insalata/.test(v.cibo) || ((PER_ID[v.cibo] || {}).insalata && v.cibo !== 'condimento_insalata'))) {
        for (let q = voci.length - 1; q >= 0; q--) if (voci[q].cibo === 'condimento_insalata' && voci[q].pasto === b.pasto) voci.splice(q, 1);
      }
    }
    // ---------------------------------------------------------------- le lasagne col loro ripieno (24/12/2026 notte)
    // Quelle più comuni hanno la loro ricetta (fai_cibi.py, lasagne_*: radicchio, funghi, zucca, speck…). Per le altre
    // («lasagne con pollo e funghi», «lasagne al radicchio con salsiccia», «pasticcio al cavolo nero») la lasagna prende i
    // ripieni detti dopo «con/al/e» e diventa una voce sola, come la crespella: ogni ripieno pesa quanto in una porzione di
    // lasagna (non la porzione da piatto), o i grammi che dice lui. Se il ripieno non è il ragù e il ragù non l'ha detto,
    // la base è quella in bianco (sfoglia, besciamella, grana). Un ingrediente che la ricetta ha già la descrive e basta.
    const LAS_CAT_G = { verdura: 80, carne: 50, salumi: 30, latticini: 30, pesce: 50, legumi: 50, uova: 25, frutta: 40, secca: 15 };
    const LAS_ID = { ragu: 100, ragu_napoletano: 100, pesto: 40, pesto_rosso: 40, passata: 80, salsa_tartufata: 20, besciamella: 40, polpette: 50,
      besciamella_pronta: 40, sugo_pronto: 80, ragu_pollo: 100, ragu_bianco: 100 };
    for (let i = 0; i < voci.length; i++) {
      const b = voci[i], cb = PER_ID[b.cibo];
      if (!cb || !cb.lasagne || b.sconosciuto || b.dentro) continue;
      const kb = daPezzo.get(b);
      if (kb === undefined) continue;
      // «lasagne zucca e gorgonzola»: dopo una lasagna che ha già il nome del ripieno, «e» ne aggiunge un altro
      // («lasagne e pollo» restano due piatti)
      const connettore = /\b(con|col|coi|al|allo|alla|ai|agli|alle|all)\b/.test(b.testo || '') || (b.cibo !== 'lasagne' && b.cibo !== 'lasagne_bianche');
      const prese = [];
      let ultimo = kb, conCon = connettore;
      for (let j = i + 1; j < voci.length; j++) {
        const w = voci[j], cw = PER_ID[w.cibo], kw = daPezzo.get(w);
        if (/^condimento_(carne|insalata)$/.test(w.cibo) && w.pasto === b.pasto) continue;
        if (!cw || w.sconosciuto || w.dentro || kw === undefined || w.pasto !== b.pasto) break;
        const pz = pezzi[kw] || {};
        const art = /^(un|una|uno)$/.test(((pz.parole || [])[0] || {}).p || '');
        const stessoPezzo = kw === ultimo;
        if (kw > ultimo && pezzi.slice(ultimo + 1, kw + 1).some(x => x.dopoCon)) conCon = true;
        const buco = kw > ultimo + 1 && !voci.some(v => { const m = daPezzo.get(v); return m > ultimo && m < kw; });
        if (!stessoPezzo && !((kw === ultimo + 1 || buco) && !art && (pz.dopoCon || ((pz.dopoE || pz.dopoVirgola) && conCon && !(w.come === 'peso' || w.come === 'grammi'))))) break;
        if (!(LAS_CAT_G[cw.cat] !== undefined || LAS_ID[w.cibo] !== undefined) || cw.insalata && w.cibo !== 'radicchio' && !/^(rucola|cavolo|verza|scarola|indivia)/.test(w.cibo)) break;
        prese.push(w); ultimo = kw;
      }
      if (!prese.length) continue;
      const r1 = x => Math.round(x * 10) / 10;
      const raguDetto = /\b(ragu|bolognese|carne)\b/.test(b.testo || '') || prese.some(w => /^ragu/.test(w.cibo) || w.cibo === 'macinato');
      const base = b.cibo === 'lasagne' && !raguDetto && PER_ID.lasagne_bianche ? PER_ID.lasagne_bianche : cb;
      const ricBase = base.ric || [];
      const nuove = prese.filter(w => !ricBase.some(([id]) => id === w.cibo || (/^polpett/.test(w.cibo) && id === 'macinato')));
      const gAgg = w => LAS_ID[w.cibo] !== undefined ? LAS_ID[w.cibo] : Math.min((PER_ID[w.cibo] || {}).d || 50, LAS_CAT_G[(PER_ID[w.cibo] || {}).cat] || 50);
      const dettaW = w => w.come === 'peso' || w.come === 'grammi';
      const per1 = base.d + nuove.filter(w => !dettaW(w)).reduce((t, w) => t + gAgg(w), 0);
      // quante porzioni: i grammi detti sono quelli del piatto finito; se no le fette o porzioni dette
      const n = dettaW(b) ? (b.g || per1) / per1 : Math.max(0.1, (b.g || cb.d) / cb.d);
      const parti = [];
      const metti = (id, g) => { const ci = PER_ID[id]; if (!ci || !(g > 0)) return; const q = g / 100;
        parti.push({ cibo: id, nome: ci.n, g: r1(g), k: Math.round(ci.k * q), p: r1(ci.p * q), c: r1(ci.c * q), gr: r1(ci.g * q), fib: r1((ci.fib || 0) * q) }); };
      for (const [id, g] of ricBase) metti(id, g * n);
      for (const w of nuove) metti(w.cibo, dettaW(w) ? w.g : gAgg(w) * n);
      const somma = k => parti.reduce((t, x) => t + (x[k] || 0), 0);
      const nomi = nuove.map(w => (PER_ID[w.cibo].n || w.cibo).split(' (')[0].toLowerCase());
      const nome = !nomi.length ? cb.n : base.id === 'lasagne_bianche' ? 'Lasagne con ' + nomi.join(' e ') : cb.n + ' con ' + nomi.join(' e ');
      Object.assign(b, { cibo: base.id, nome, g: r1(somma('g')), k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')),
        stima: true, dentro: parti, testo: [b.testo].concat(prese.map(w => w.testo)).filter(Boolean).join(' con ') });
      for (const w of prese) voci.splice(voci.indexOf(w), 1);
      // l'olio dell'insalata o della carne che erano solo il ripieno
      const resta = re => voci.some(v => v.pasto === b.pasto && !v.dentro && re(PER_ID[v.cibo] || {}, v));
      if (prese.some(w => (PER_ID[w.cibo] || {}).insalata) && !resta((c, v) => !!c.insalata && !/^condimento/.test(v.cibo)))
        for (let q = voci.length - 1; q >= 0; q--) if (voci[q].cibo === 'condimento_insalata' && voci[q].pasto === b.pasto) voci.splice(q, 1);
      if (prese.some(w => (PER_ID[w.cibo] || {}).cat === 'carne') && !resta(c => c.cat === 'carne'))
        for (let q = voci.length - 1; q >= 0; q--) if (voci[q].cibo === 'condimento_carne' && voci[q].pasto === b.pasto) voci.splice(q, 1);
    }
    // ---------------------------------------------------------------- la pastina in brodo (16/12/2026)
    // I grammi sono la pasta cruda, come per ogni piatto di pasta, anche detti in fondo («pastina in brodo di pollo con
    // cipolla e carota, 150 grammi di pasta»). Sopra i 200 g detti sul piatto è il peso della scodella.
    for (let i = 0; i < voci.length; i++) {
      const v = voci[i], c = PER_ID[v.cibo];
      if (!c || !c.ric || !/^pastina_brodo/.test(v.cibo)) continue;
      const t = (v.testo || '').toLowerCase();
      let crudi = v.come === 'peso' && v.g <= 200 && !/\bcott[aoie]|\bpront[aoie]|avanz/.test(t) ? v.g : null;
      if (crudi === null && v.come !== 'peso') {
        const j = voci.findIndex(w => w !== v && w.cibo === 'pasta' && w.pasto === v.pasto && (w.come === 'peso' || w.come === 'grammi') && w.g <= 250);
        if (j >= 0) { crudi = voci[j].g; v.testo = v.testo + ', ' + voci[j].testo; voci.splice(j, 1); if (j < i) i--; }
      }
      if (crudi === null) continue;
      const r1 = x => Math.round(x * 10) / 10;
      const dentro = c.ric.map(([id, g], n) => { const ci = PER_ID[id], gg = n === 0 ? crudi : g, q = gg / 100;
        return { cibo: id, nome: ci.n, g: r1(gg), k: Math.round(ci.k * q), p: r1(ci.p * q), c: r1(ci.c * q), gr: r1(ci.g * q), fib: r1((ci.fib || 0) * q) }; });
      const somma = k => dentro.reduce((s, x) => s + (x[k] || 0), 0);
      Object.assign(v, { nome: c.n + ' (' + Math.round(crudi) + ' g di pasta cruda)', g: r1(somma('g')), n: r1(somma('g')), come: 'peso', k: Math.round(somma('k')),
        p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')), stima: true, dentro });
    }
    applicaDetti(voci, detti);
    // «cena al McDonald: big mac e crispy»: il McDonald's è il posto, non un panino in più (resta solo se non dice altro)
    for (const v of voci.slice()) {
      const t = (v.testo || '').trim();
      if (v.cibo !== 'hamburger_panino' || !/(?:^|\s)ma?c\s*donald'?s?$/i.test(t) || /panin|burger|menu|men[uù]/i.test(t)) continue;
      if (voci.some(w => w !== v && w.pasto === v.pasto && !w.sconosciuto)) voci.splice(voci.indexOf(v), 1);
    }
    const conCalorie = voci.filter(v => v.sconosciuto || v.cibo !== 'senza_calorie');
    // «stanotte» detto la mattina dopo è la notte di ieri: lo decide l'app, che sa che ore sono
    const notte = giorno === 0 && / (stanotte|questa notte) /.test(t);
    return { voci: conCalorie.length ? conCalorie : voci, pasto: pastoUnico, giorno, giornoDetto, notte, avvisi, testo, saltati,
      ricette: ricette.map(r => ({ nome: r.nome, q: r.q, fette: r.fette, tot: r.tot, assunto: r.assunto, intera: r.intera, composta: !!r.composta, g: r.g, tutta: r.tutta, n: r.voci.length })) };
  }

  // un orario detto: «alle 13», «verso le 11 e mezza», «alle due»
  const ORA_DETTA = '(?:[01]?\\d|2[0-3]|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|tredici|quattordici|' +
    'quindici|sedici|diciassette|diciotto|diciannove|venti|ventuno|ventidue|ventitre)(?: (?:e mezza|e mezzo|e un quarto|' +
    'e trenta|e quindici|e quarantacinque|e dieci|e venti|[0-5]\\d))? ';
  const GUSTO = new Set(['al', 'alla', 'allo', 'all', 'ai', 'alle', 'agli', 'gusto', 'aroma', 'sapore']);
  const DI_PAROLE = new Set(['di', 'd', 'del', 'della', 'dello', 'dei', 'delle', 'degli']);
  // i prodotti dopo i quali «di …» dice di cosa sono fatti, non un alimento in più (08/12/2026 sera)
  const DI_GUSTO = /^(marmellata|crackers|gallette|grissini|fette_biscottate|pane|piadina|focaccia|farina|olio|pancake|biscotti|torta|crostata|budino|yogurt|skyr|kefir|gelato|barretta|wafer|cornflakes|muesli|granola|succo)$/;
  // aggettivi che accompagnano un cibo senza cambiarlo: rimasti fuori da un nome, non sono parole «non capite» (02/12/2026)
  const INNOCUE = new Set(('salato salata salati salate dolce dolci lungo lunga corto ristretto caldo calda caldi calde freddo ' +
    'fredda freddi fredde tiepido tiepida fresco fresca freschi fresche buono buona buoni buone classico classica normale ' +
    'semplice semplici solito solita solita classici artigianale artigianali casereccio casereccia sacco qualche misto mista ' +
    'misti miste pugliese pugliesi siciliano siciliana siciliani siciliane leccese leccesi napoletano napoletana ' +
    'napoletani napoletane veneziano veneziani veneziane toscano toscana toscani toscane piemontese piemontesi ' +
    'tradizionale tradizionali pronta pronto pronte pronti knorr star findus buitoni barilla orogel valfrutta rana ' +
    'bauli motta balocco mulino bianco ferrero esselunga coop conad lidl eurospin carrefour ' +
    'umido salmi intero intera interi intere tipico tipica tipici tipiche confezionato confezionata confezionati confezionate').split(' '));

  // ------------------------------------------------------------------ «<taglio> di <animale>» (17/12/2026)
  // Sua segnalazione: «hamburger di coniglio» era un hamburger di manzo PIÙ un coniglio. Valeva per quasi ogni taglio e ogni
  // animale, perché ogni coppia andava scritta a mano fra i nomi. Ora la regola è una sola:
  // - se la base conosce «taglio + animale» (hamburger di coniglio, petto d'anatra…), è quella voce, anche detta «hamburger di
  //   carne di coniglio», «hamburger alla griglia di coniglio», «hamburger suino»;
  // - se è un taglio di carne fresca (bistecca, filetto, tagliata, arrosto, spezzatino…), è quell'animale e basta;
  // - se è un prodotto che la base non ha fatto con quell'animale (cuore di cervo), resta il prodotto e si dice che
  //   l'animale non è stato capito: mai due carni.
  const FRESCHI = new Set(('bistecca bistecche bistecchina bistecchine fettina fettine filetto filetti filettino filettini tagliata tagliate arrosto arrosti ' +
    'arrostino arrosticino brasato stufato bollito lesso spezzatino spezzatini straccetti bocconcini bocconcino tocchetti cubetti dadini dadolata listarelle ' +
    'striscioline strisce carpaccio tartare battuta costoletta costolette costata costate costina costine braciola braciole scaloppina scaloppine ' +
    'roastbeef roast_beef rosbif lonza petto petti coscia cosce cosciotto cosciotti sovracoscia sovracosce sella spalla lombo lombata lombatina lombatine carre ' +
    'noce fesa girello medaglione medaglioni trancio tranci steak spiedino spiedini nodino nodini controfiletto entrecote guancia guance stinco stinchi ' +
    'fiorentina carne ali ala alette reale sottofesa magatello stracotto grigliata').split(' '));
  const PRODOTTI = new Set(('hamburger hamburgers hamburgerino hamburgerini burger svizzera svizzere cheeseburger macinato macinata trita tritato polpetta polpette ' +
    'polpettina polpettine polpettone polpettoni salsiccia salsicce salsiccetta salsiccette salsicciotto wurstel wuerstel ragu cotoletta cotolette milanese ' +
    'involtino involtini kebab bresaola prosciutto salame salamino mortadella speck fegato fegatini cuore cuori nuggets nugget').split(' '));
  // senza «di» («petto pollo», «hamburger coniglio») solo dove non può essere un elenco («salsiccia pollo e patate»)
  const SENZA_DI = new Set(('bistecca bistecche fettina fettine filetto filetti tagliata straccetti bocconcini petto petti coscia cosce sovracoscia sovracosce ' +
    'fesa ali alette spiedini spiedino hamburger hamburgers burger macinato macinata polpette svizzera carne').split(' '));
  const CON_DENTRO = new Set(('taco tacos burrito burritos fajita fajitas gyros gyoza jiaozi ramen tonkotsu nigiri nighiri sashimi uramaki hosomaki maki temaki ' +
    'gunkan onigiri chirashi sushi poke tempura tataki moussaka mussaka cheeseburger cheesburger smashburger tonkatsu schnitzel saltimbocca ossobuco ' +
    'ossobuchi paella calzone tramezzino tramezzini toast gulasch goulash padthai quesadilla').split(' '));
  const COTTI_TAGLI = /^(arrost[oi]|arrostino|brasato|stufato|bollito|lesso|roast_?beef|rosbif|stracotto)$/;
  const STATO_TAGLIO = /^(alla|ai|al|in|a|ben|poco|molto|brace|griglia|ferri|piastra|padella|forno|sangue|vapore|grand[ei]|piccol[oaie]|magr[oaie]|fresc[oa]|freschi|fresche|surgelat[oaie]|artigianal[ei]|biologic[oa]|bio|doppi[oa]|normal[ei])$/;
  const AGGETTIVI_CARNE = { suin: 'maiale', bovin: 'manzo', equin: 'cavallo', ovin: 'agnello', caprin: 'capretto' };
  let ANIMALI = new Map();   // radice del nome («conigl», «pesc_ spad») → { nome, pesce }
  function caricaAnimali() {
    ANIMALI = new Map();
    const metti = (nome, c, pesce) => { const k = norm(nome).split(' ').map(rad).join(' '); if (!ANIMALI.has(k)) ANIMALI.set(k, { nome: norm(nome), c, pesce }); };
    for (const c of CIBI) for (const n of c.an || []) metti(n, c, false);
    for (const c of CIBI) if (c.cat === 'pesce' && !c.mio) for (const n of (c.s || []).concat(c.sd || [])) {
      const w = norm(n).split(' ');
      if (w.length === 1 || (w.length === 2 && w[0] === 'pesce')) metti(n, c, true);
    }
  }
  const conosce = nome => { const k = chiave(nome); return k.length ? INDICE.get(k.join(' ')) || null : null; };
  function tagliDi(t, avvisi) {
    // «san pietro» è un pesce detto in due parole: unito, «filetto di san pietro» è un taglio di quel pesce (24/12/2026)
    const toks = t.trim().replace(/(^| )roast beef(?= |$)/g, '$1roast_beef').replace(/(^| )(pesce )?san pietro(?= |$)/g, '$1sanpietro').split(' ');
    const di = w => DI_PAROLE.has(w) || w === 'dell';
    const animaleA = j => {
      const due = toks[j + 1] && ANIMALI.get(rad(toks[j] || '') + ' ' + rad(toks[j + 1]));
      if (due) return Object.assign({ fine: j + 2 }, due);
      const agg = AGGETTIVI_CARNE[rad(toks[j] || '')];
      const uno = agg ? ANIMALI.get(rad(agg)) : ANIMALI.get(rad(toks[j] || ''));
      return uno ? Object.assign({ fine: j + 1 }, uno) : null;
    };
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i];
      // «200 g di suino», «del bovino ai ferri»: la carne detta con l'aggettivo
      const agg = AGGETTIVI_CARNE[rad(w)];
      if (agg && /^(suino|bovino|ovino|equino)$/.test(w) && (i === 0 || di(toks[i - 1]) || SEPARATORI.has(toks[i - 1]) || /^(un|uno|il|grammi|g)$/.test(toks[i - 1]))) { toks[i] = agg; continue; }
      const fresco = FRESCHI.has(w), prodotto = PRODOTTI.has(w);
      if (!fresco && !prodotto) continue;
      if (i > 0 && w === 'noce' && !/^(di|la|una|un)$/.test(toks[i - 1])) continue;
      let j = i + 1;
      const stato = [];
      while (j < toks.length && stato.length < 5 && (STATO_TAGLIO.test(toks[j]) || COTTO.test(toks[j]))) stato.push(toks[j++]);
      // «carne macinata di coniglio», «carne trita di pollo»: il prodotto è la parola dopo
      if (w === 'carne' && /^(macinata|trita)$/.test(toks[j] || '')) { toks.splice(i, 1); i--; continue; }
      let conDi = false;
      if (di(toks[j])) { conDi = true; j++; }
      if (conDi && toks[j] === 'carne') {
        if (di(toks[j + 1])) j += 2;
        else if (AGGETTIVI_CARNE[rad(toks[j + 1] || '')]) j++;
      }
      let a = animaleA(j);
      if (!a || (!conDi && !AGGETTIVI_CARNE[rad(toks[j] || '')] && (stato.length || !SENZA_DI.has(w)))) continue;
      if (w === 'noce' && a.pesce) continue;
      // «filetti di merluzzo d'alaska», «trancio di salmone selvaggio»: se dopo l'animale il nome continua ed è un altro
      // pesce, il taglio è di quello e lo legge l'unità (24/12/2026: diventava merluzzo, «d alaska» perso)
      if (a.pesce) {
        let altro = null;
        for (let k = 3; k >= 1 && !altro; k--) {
          if (a.fine + k > toks.length) continue;
          const x = conosce(toks.slice(j, a.fine + k).join(' '));
          if (x && !x.debole && x.c.cat === 'pesce' && x.c.id !== a.c.id) altro = x;
        }
        if (altro) continue;
      }
      let hit = conosce(w + ' di ' + a.nome);
      // i tagli per nome della base valgono solo se parlano di quell'animale o di un suo prodotto
      if (hit && hit.debole) hit = null;
      if (!hit && a.pesce && prodotto && conosce(w + ' di pesce')) { a = Object.assign({}, a, { nome: 'pesce' }); hit = conosce(w + ' di pesce'); }
      // «polpette di manzo e maiale», «ragù di vitello e maiale»: la carne è mista, non una seconda carne nel piatto
      const coda = () => {
        if (!/^(polpett|ragu|macinat|tritat|trita|svizzer|hamburger|burger|cheeseburger)/.test(w) || !/^(e|ed)$/.test(toks[a.fine] || '')) return;
        let k = a.fine + 1; if (di(toks[k])) k++;
        const b = animaleA(k);
        if (!b || COTTO.test(toks[b.fine] || '') || /^(alla|ai|al|in|con|arrosto|\d+)$/.test(toks[b.fine] || '')) return;
        const insieme = conosce(w + ' di ' + a.nome + ' ' + b.nome);
        if (insieme && !insieme.debole) { a.nome += ' e ' + b.nome; hit = insieme; }
        a.fine = b.fine;
      };
      if (!a.pesce) coda();
      // «roast beef di bovino»: la parola dice già che è manzo, e che è arrosto
      if (/^(roast_?beef|rosbif)$/.test(w) && a.c.id === 'manzo') { toks.splice(i, a.fine - i, w, ...stato); continue; }
      if (hit) {
        const nuovo = [w, 'di', ...a.nome.split(' '), ...stato];
        toks.splice(i, a.fine - i, ...nuovo); i += 1 + a.nome.split(' ').length;
        continue;
      }
      if (fresco) {
        const u = unitaDi(w);
        // «spiedini di carne» senza dire quanti è un piatto, non uno spiedino solo
        const quanti = numero(toks[i - 1] || '') !== null || /^(un|uno|una|lo|uno|mezzo|g|grammi|di)$/.test(toks[i - 1] || '');
        const tieni = (u === 'spiedino' && (quanti || w === 'spiedino')) || u === 'fettina' || (u && u !== 'spiedino' && a.c.u && a.c.u[u]);
        const nuovo = [...(tieni ? [w, 'di'] : []), ...a.nome.split(' '), ...stato, ...(/^(arrost|roast|rosbif)/.test(w) && !a.pesce ? ['arrosto'] : [])];
        toks.splice(i, a.fine - i, ...nuovo); i += nuovo.length - 1;
        continue;
      }
      if (!conosce(w)) continue;
      if (!/^(manzo|maiale|vitello)$/.test(a.c.id)) avvisi.push({ ignote: [a.nome] });
      toks.splice(i, a.fine - i, w, ...stato); i += stato.length;
    }
    // «burrito di maiale», «ramen con pollo», «uramaki al salmone»: la carne o il pesce del piatto c'è già nella sua ricetta.
    // Se la ricetta ne ha un altro, il piatto resta quello e si dice che quel nome non è stato capito.
    // «panino di pollo», «panino al tonno»: il pane e quello che c'è dentro (era il panino col prosciutto più il pollo)
    for (let i = 0; i < toks.length - 2; i++) {
      if (!/^panin[oi]$/.test(toks[i]) || !/^(di|d|al|alla|all|ai|alle)$/.test(toks[i + 1])) continue;
      const a = animaleA(i + 2); if (!a) continue;
      const tutto = conosce(toks.slice(i, a.fine).join(' '));
      if (!tutto || tutto.debole) toks[i + 1] = 'con';
    }
    for (let i = 0; i < toks.length - 1; i++) {
      if (!CON_DENTRO.has(toks[i])) continue;
      const a = animaleA(i + (/^(di|d|con|al|alla|all|col)$/.test(toks[i + 1]) ? 2 : 1)), piatto = conosce(toks[i]);
      if (!a && piatto && /^(di|alle)$/.test(toks[i + 1]) && /^(carne|verdur[ae])$/.test(toks[i + 2] || '') && !conosce(toks.slice(i, i + 3).join(' '))) {
        if (toks[i + 2] !== 'carne') avvisi.push({ ignote: [toks[i + 2]] });
        toks.splice(i + 1, 2);
        continue;
      }
      if (!a || !piatto) continue;
      const tutto = conosce(toks.slice(i, a.fine).join(' '));
      if (tutto && !tutto.debole) continue;
      if (!(piatto.c.ric || []).some(([id]) => id === a.c.id || id.replace(/_.*/, '') === a.c.id.replace(/_.*/, ''))) avvisi.push({ ignote: [a.nome] });
      toks.splice(i + 1, a.fine - i - 1);
    }
    // «pollo bollito», «cinghiale arrosto», «maiale stufato», «quaglie ripiene»: è come è cotto, non un arrosto o uno spezzatino
    // in più (contavano due carni: 17/12/2026). Resta dove il nome intero è una voce sua («pollo arrosto», «tacchino arrosto»).
    for (let i = 1; i < toks.length; i++) {
      if (!/^(arrost[oi]|bollit[oaie]|stufat[oaie]|brasat[oaie]|less[oaie]|stracott[oaie]|ripien[oaie])$/.test(toks[i])) continue;
      const prima = toks[i - 1], due = (toks[i - 2] || '') + ' ' + prima;
      const carne = ANIMALI.has(rad(prima)) || ANIMALI.has(due.split(' ').map(rad).join(' ')) || (FRESCHI.has(prima) && !COTTI_TAGLI.test(prima));
      if (!carne) continue;
      // «petto di pollo arrosto»: il nome si prende «petto di pollo», e «pollo arrosto» non c'entra
      const taglio = di(toks[i - 2]) && FRESCHI.has(toks[i - 3] || '');
      const tutto = (taglio ? [toks[i - 3] + ' ' + due + ' ' + toks[i]] : [prima + ' ' + toks[i], due + ' ' + toks[i]]).some(n => { const h = conosce(n); return h && !h.debole; });
      if (!tutto) toks.splice(i--, 1);
    }
    return ' ' + toks.join(' ').replace(/roast_beef/g, 'roast beef') + ' ';
  }

  // ------------------------------------------------------------------ pasti saltati e rimandi (02/12/2026)
  const P_PASTO = '(colazione|pranzo|cena|merenda|spuntino|dopocena)';
  const ART = '(?:(?:la|il|l|lo|a|per|di|ne|una|un) )?';
  const SALTI = [
    // «ho saltato la colazione», «salto il pranzo», «ho skippato la cena», «colazione saltata»
    new RegExp(' (?:(?:ho|abbiamo|avevo|ho dovuto|devo|dovro) )?(?:(?:gia|praticamente|proprio|completamente|totalmente) )?(?:saltat[oaie]|salto|saltero|saltare|saltando|skippat[oaie]|skippo|skippare) ' + ART + P_PASTO + ' ', 'g'),
    // «colazione saltata», «a pranzo niente» (ma «a pranzo niente pasta, solo pollo» no: dopo deve finire il discorso)
    new RegExp(' ' + ART + P_PASTO + ' (?:l ho |la ho |lo ho |ho )?(?:saltat[oaie]|skippat[oaie]|salta|saltero) ', 'g'),
    new RegExp(' ' + ART + P_PASTO + ' (?:niente|nulla|digiuno) (?=(?:[,.;+] |e |ed |poi |ma |invece |mentre |$))', 'g'),
    // «non ho fatto colazione», «non ho cenato», «non ho mangiato niente a pranzo»
    new RegExp(' non (?:(?:ho|abbiamo|ancora|ho ancora|faccio|faro|mangio|mangero) )*(?:fatto |fare |preso |mangiato |toccato )?' + ART + P_PASTO + ' ', 'g'),
    new RegExp(' non (?:ho |abbiamo )?(?:ancora )?(?:mangiato|toccato|preso|bevuto) (?:niente|nulla|cibo) ' + ART + P_PASTO + ' ', 'g'),
    new RegExp(' (?:niente|nessuna|nessun|senza) ' + ART + P_PASTO + ' (?=(?:[,.;+] |e |ed |poi |ma |invece |oggi |stamattina |$))', 'g'),
    new RegExp(' (?:ho |abbiamo )?(?:digiunato|fatto digiuno) (?:a |per |fino a |fino al )?' + ART + P_PASTO + ' ', 'g'),
    / non (?:ho |abbiamo )?(?:ancora )?(cenato|pranzato) /g
  ];
  const PASTO_DI = { cenato: 'cena', pranzato: 'pranzo', dopocena: 'spuntino', merenda: 'spuntino' };
  function togliSaltati(t, saltati) {
    for (const re of SALTI) {
      t = t.replace(re, (m, p) => {
        const pasto = PASTO_DI[p] || p;
        if (!saltati.includes(pasto)) saltati.push(pasto);
        return ' , ';
      });
    }
    return t;
  }
  const FATTA_DA = '(?:mia madre|mia mamma|mamma|mia nonna|nonna|mio padre|papa|mia zia|zia|in casa|casa)';
  const P_GIORNO = '(?:l )?(?:altro ?ieri|avantieri|ieri)(?: (?:sera|a cena|a pranzo|mattina|pomeriggio|notte|a colazione))?';
  const RIMANDI = [
    // «che ho mangiato anche ieri sera», «che avevo fatto ieri», «come ho fatto ieri», «uguale a ieri»
    new RegExp(' (?:che|come|quell[aoie] che|quello che|cio che) (?:(?:la|lo|li|le|l|mi|ci|ne|io|mia madre|mamma) )*(?:(?:ho|avevo|abbiamo|avevamo|ha|aveva|e|era|sono|ero) )?(?:(?:gia|anche|pure|sempre) )*(?:\\w+ )?(?:(?:anche|pure|gia) )*' + P_GIORNO + ' ', 'g'),
    new RegExp(' (?:come|uguale a|uguale di|uguali a|stess[aoie] di|stess[aoie] cosa di|identic[aoie] a|tale e quale a) ' + P_GIORNO + ' ', 'g'),
    // «avanzata da ieri», «rimasta di ieri», «quella di ieri sera», «la torta di ieri»
    new RegExp(' (?:(?:avanzat[aoie]|rimast[aoie]|avanzi|quell[aoie]|quello|stess[aoie]) )?(?:da|di|dal|della|dalla|del) ' + P_GIORNO + ' ', 'g'),
    // «la pizza avanzata ieri sera» (03/12/2026 sera)
    new RegExp(' (?:avanzat[aoie]|rimast[aoie]|avanzi) ' + P_GIORNO + ' ', 'g')
  ];
  function togliRimandi(t) {
    // senza un altro alimento o un giorno detto prima, «ieri sera la pizza» resta ieri: si tolgono solo i rimandi che
    // seguono qualcosa (il primo token non può essere un rimando)
    RIMANDI.forEach((re, i) => { t = t.replace(re, (m, ...r) => (i >= 2 && r[r.length - 2] === 0 ? m : ' ')); });
    return t;
  }

  // «2 scoop di whey da 30 grammi», «3 fette da 40 g di pane», «2 bicchieri da 200 ml di latte»: l'unità detta col suo
  // peso diventa il peso totale («60 grammi di whey»). Prima valeva solo il «da 30 grammi»: uno scoop invece di due.
  const PESO_DETTO = /^(g|gr|grammi|grammo|ml|millilitri|cl)$/;
  function unitaConPeso(t) {
    const toks = t.trim().split(' ');
    for (let i = 0; i < toks.length; i++) {
      const n = numero(toks[i]);
      if (n === null || !(n > 0 && n <= 30)) continue;
      const u = unitaDi(toks[i + 1] || '');
      if (!u) {
        // «mezzo panettone da un chilo», «2 uova da 60 grammi», «una mozzarella da 125 g»: il «da» dice quanto pesa UN
        // intero, e la parte mangiata è il numero detto prima (03/12/2026: erano 1000 g per mezzo panettone)
        const w = toks[i + 1] || '';
        if (!w || w in PESO || SEPARATORI.has(w) || numero(w) !== null) continue;
        for (let j = i + 2; j <= i + 5 && j < toks.length; j++) {
          if (toks[j] === 'da' && numero(toks[j + 1] || '') !== null && (toks[j + 2] || '') in PESO) {
            const g = Math.round(n * numero(toks[j + 1]) * PESO[toks[j + 2]] * 10) / 10;
            toks.splice(i, j + 3 - i, String(g), 'grammi', 'di', ...toks.slice(i + 1, j));
            break;
          }
          if (SEPARATORI.has(toks[j]) || numero(toks[j]) !== null) break;
        }
        continue;
      }
      if (u in PESO) continue;
      for (let j = i + 2; j <= i + 7 && j < toks.length; j++) {
        if (toks[j] === 'da' && numero(toks[j + 1] || '') !== null && PESO_DETTO.test(toks[j + 2] || '')) {
          const g = Math.round(n * numero(toks[j + 1]) * 10) / 10;
          toks.splice(i, j + 3 - i, String(g), toks[j + 2], ...toks.slice(i + 2, j));
          break;
        }
        if (SEPARATORI.has(toks[j]) || numero(toks[j]) !== null) break;
      }
    }
    return ' ' + toks.join(' ') + ' ';
  }
  // «un avocado e mezzo», «2 banane e mezza»: uno e mezzo di quell'alimento (non «e mezza pizza», che è un'altra cosa)
  function eMezzo(t) {
    const toks = t.trim().split(' ');
    for (let i = 0; i + 3 < toks.length; i++) {
      const n = numero(toks[i]);
      if (n === null || n % 1 || !(n >= 1 && n <= 20)) continue;
      const w = toks[i + 1];
      if (!w || w.length < 3 || SEPARATORI.has(w) || numero(w) !== null || vuota(w)) continue;
      if (toks[i + 2] !== 'e' || !/^mezz[oa]$/.test(toks[i + 3])) continue;
      const dopo = toks[i + 4];
      if (dopo !== undefined && !SEPARATORI.has(dopo) && !/^(a|per|di|ieri|oggi|stamattina|stasera)$/.test(dopo)) continue;
      toks.splice(i, 4, String(n + 0.5), w);
    }
    return ' ' + toks.join(' ') + ' ';
  }

  // ------------------------------------------------------------------ ricette dette
  // «Ho mangiato 3 fette, cioè mezza torta salata fatta con una scamorza, un pezzo di grana, 3 uova, 230 grammi di pasta
  // sfoglia e 600 grammi di bieta»: il piatto, il verbo della ricetta («fatta con», «preparata con», «con dentro»), gli
  // ingredienti fino a dove la frase cambia discorso, e la parte mangiata detta prima o dopo («mezza», «3 fette su 8»,
  // «un quarto»). Gli ingredienti si leggono da soli e si moltiplicano per quella parte; il pezzo di frase diventa «¤n».
  const PIATTI_RICETTA = [['torta', 'salata'], ['torte', 'salate'], ['torta', 'rustica'], ['torta', 'di', 'verdure'], ['pasta', 'al', 'forno'],
    ['torta'], ['torte'], ['quiche'], ['crostata'], ['frittata'], ['sformato'], ['polpettone'], ['rotolo'], ['strudel'], ['focaccia'],
    ['pizza'], ['lasagne'], ['lasagna'], ['pasticcio'], ['timballo'], ['parmigiana'], ['plumcake'], ['ciambella'], ['tortino'],
    ['frullato'], ['frappe'], ['smoothie'], ['pancake'], ['pancakes'], ['crepes'], ['muffin'], ['biscotti'], ['minestrone'],
    ['zuppa'], ['vellutata'], ['passato'], ['impasto'], ['teglia'], ['insalata'], ['polpette'], ['sugo'], ['erbazzone'], ['pasqualina']]
    .sort((a, b) => b.length - a.length);
  function piattoA(toks, i) {
    for (const p of PIATTI_RICETTA) if (p.every((w, j) => toks[i + j] === w)) return p.length;
    return 0;
  }
  const VERBO_RICETTA = /^(fatt|preparat|compost|realizzat|cucinat)[aoie]$/;
  const PREP_RICETTA = new Set(['con', 'col', 'coi', 'da', 'di', 'usando', 'mettendo']);
  // dove finiscono gli ingredienti
  const FINE_RICETTA = new Set(['.', ';', 'poi', 'dopo', 'infine', 'inoltre', 'invece', 'mentre', 'cioe', 'nonche', 'ovvero',
    'praticamente', 'colazione', 'pranzo', 'cena', 'spuntino', 'merenda', 'cenato', 'pranzato', 'tagliata', 'tagliato', 'divisa',
    'diviso', 'dessert', 'dolce']);
  // dove finisce la parte di frase in cui cercare «quanta ne ho mangiata»
  const FINE_PARTE = new Set(['.', ';', 'poi', 'dopo', 'infine', 'inoltre', 'colazione', 'pranzo', 'cena', 'spuntino', 'merenda']);
  const FRAZ = { terzo: 1 / 3, quarto: 0.25, quinto: 0.2, sesto: 1 / 6, ottavo: 0.125, terzi: 1 / 3, quarti: 0.25, quinti: 0.2, sesti: 1 / 6, ottavi: 0.125 };
  const FETTE = /^(fett[ae]|pezz[oi]|spicchi?|tranci|trancio|porzion[ei]|quadrat[oi]|quadrott[oi])$/;
  const PAROLE_PIATTO = new Set(['torta', 'teglia', 'quella', 'essa', 'tutta', 'intera', 'tutto', 'tutti']);
  function frazioneA(toks, i) {
    const a = toks[i], b = toks[i + 1] || '';
    let r = null;
    if ((a === 'mezza' || a === 'mezzo' || a === 'meta') && !/^(pomeriggio|mattina|mattinata|giornata|serata|notte|litro|chilo|kg|etto|bicchiere|tazza|porzione|piatto|panino)$/.test(b)) r = { q: 0.5, fine: i + 1 };
    else if ((a === 'un' || a === 'una') && FRAZ[b] && !/i$/.test(b)) r = { q: FRAZ[b], fine: i + 2 };
    else if (numero(a) !== null && numero(a) >= 2 && numero(a) <= 9 && FRAZ[b] && /i$/.test(b)) r = { q: numero(a) * FRAZ[b], fine: i + 2 };
    else if (a === 'tutta' || a === 'intera') r = { q: 1, fine: i + 1 };
    else if (FETTE.test(b) && toks[i - 1] !== 'in' && (numero(a) !== null && numero(a) >= 1 && numero(a) <= 40)) {
      // «2 fette di pane» non è la torta
      const dopo = toks[i + 2];
      const art = ['una', 'un', 'la', 'quella'].includes(toks[i + 3]) ? 1 : 0;
      if ((dopo === 'di' || dopo === 'del' || dopo === 'della') && !(piattoA(toks, i + 3 + art) || PAROLE_PIATTO.has(toks[i + 3 + art]))) return null;
      r = { fette: numero(a), fine: i + 2 };
      if (toks[i + 2] === 'su' && numero(toks[i + 3] || '') !== null) { r.tot = numero(toks[i + 3]); r.fine = i + 4; if (FETTE.test(toks[r.fine] || '')) r.fine++; }
    }
    if (!r) return null;
    // «mezza torta», «metà della torta», «un quarto di teglia»: il nome del piatto fa parte della frazione
    let j = r.fine;
    if (['di', 'della', 'del', 'dello', 'la', 'il'].includes(toks[j])) j++;
    if (['la', 'una', 'un'].includes(toks[j])) j++;
    const lp = piattoA(toks, j);
    if (lp) { r.fine = j + lp; r.piatto = true; }
    else if (PAROLE_PIATTO.has(toks[j])) {
      r.fine = j + 1; r.piatto = true;
      if (['questo', 'quello', 'cio', 'quanto'].includes(toks[r.fine])) r.fine++;   // «metà di tutto questo»
    }
    return r;
  }
  // ------------------------------------------------------------------ torte salate (15/12/2026)
  // Sua segnalazione: «ho detto di che cosa era composta e mezza porzione, però mi ha contato mezza torta salata e poi le
  // altre cose a parte». Quello che si dice dopo una torta salata («con…», «di…», «ai…», «composta da…», «ripiena di…», fra
  // parentesi o dopo i due punti) è DENTRO la torta: una voce sola, con le parti in `dentro` come la pizza coi condimenti.
  // - Senza i grammi degli ingredienti: una torta tipica (un rotolo di sfoglia da 230 g, gli ingredienti coi pesi di una
  //   torta intera, cotta circa 800 g: la sua mezza torta ne pesava circa 400), poi la parte mangiata; un peso detto
  //   («pesava 400 grammi», «da 400 g») è quello della parte mangiata e comanda.
  // - Coi grammi degli ingredienti resta una ricetta di casa (`estraiRicette`): qui si scrive solo «fatta con».
  // - «mezza frittata con zucchine» uguale, con le uova al posto della sfoglia.
  const TORTA_INTERA = 800, FETTA_TORTA = 125;
  const P_TORTA = '(?:tort[ae] salat[ae]|tort[ae] rustic[ahe]+|tort[ae] di verdur[ae]|tort[ae] pasqualin[ae]|pasqualina|quiche(?: lorraine)?|erbazzone|frittat[ae])';
  // grammi (a crudo) di ogni ingrediente in una torta intera; le verdure si dividono lo spazio
  const IN_TORTA = { verdura: 400, latticini: 120, uova: 150, salumi: 100, carne: 250, pesce: 150, legumi: 200, condimenti: 15, secca: 30,
    ricotta: 250, mozzarella: 150, mozzarella_light: 150, mozzarella_bufala: 150, scamorza: 150, provola: 150, stracchino: 150, fiocchi_latte: 200,
    spalmabile: 150, spalmabile_light: 150, philadelphia: 150, parmigiano: 40, grana_padano: 40, pecorino: 40, pecorino_sardo: 40, pecorino_toscano: 40,
    panna: 150, latte: 100, latte_intero: 100, latte_scremato: 100, burro: 20, olio: 10, pesto: 40, besciamella: 200, cipolla: 100, olive: 50,
    pomodori_secchi: 50, rucola: 50, passata: 100, sugo_pronto: 100, acciughe: 20, senza_calorie: 0 };
  function inTorta(v) {
    const c = PER_ID[v.cibo];
    if (!c || v.sconosciuto || c.mio || /^insalata/.test(c.id) || (c.insalata && c.cat !== 'verdura') || c.panino || c.pizza || c.zuppa) return false;
    if (c.id === 'besciamella') return true;
    if (/^(insalata|yogurt|skyr|kefir|activia|latte_|patatine|ketchup|maionese|zucchero|miele|marmellata)/.test(c.id) && !(c.id in IN_TORTA)) return false;
    return /^(verdura|latticini|uova|salumi|carne|pesce|legumi|condimenti|secca)$/.test(c.cat);
  }
  const R_PESO = '(\\d+(?:[.,]\\d+)?) ?(g|gr|grammi|grammo|kg|chil[oi]|etto|etti)';
  const inGrammi = (n, u) => parseFloat(String(n).replace(',', '.')) * (/^(kg|chil)/.test(u) ? 1000 : /^ett/.test(u) ? 100 : 1);
  const R_MEZZA = '(mezz[ao]|meta|(?:un|una|1) (?:terzo|quarto|quinto|sesto|ottavo)|(?:due|tre|2|3) (?:terzi|quarti)|tutta|intera)';
  const R_FETTE = '([a-z]+|\\d+) (fett[ae]|pezz[oi]|spicchi?o?|tranci[o]?|porzion[ei]|quadrat[oi])(?: su ([a-z]+|\\d+)(?: fette)?)?';
  function quantaParte(w) {
    const x = w.split(' ');
    if (/^(mezz|meta)/.test(x[0])) return 0.5;
    if (/^(tutta|intera)$/.test(x[0])) return 1;
    return (/^una?$|^1$/.test(x[0]) ? 1 : numero(x[0])) * FRAZ[x[1]];
  }
  // quanta ne ha mangiata: un pezzo di testo che comincia o finisce con una quantità della torta
  function leggiParte(s, inFondo, q) {
    const RIEMP = inFondo ? '(?: (?:di|d|della|del|una|un|la|quella|cioe|ovvero|nonche|circa|composta da|,))*'
      : '(?: (?:,|\\.|e|ma|pero|ne|ho|mangiat[aoie]|era|erano|che|in tutto|in totale|totale|circa|sara|saranno|pesava|pesa|peso|quindi|cioe|solo|io|da|di|intorno|a|ai|al|sui|sul|tipo|forse|probabilmente|avro|la|mi|sono))*';
    const FINE = '(?= (?:,|\\.|;|e|ed|circa|poi|dopo|con|col|coi|fatta|composta|preparata|ripiena|farcita|che|da|di questo|in tutto|totali)(?: |$)|$)';
    const prova = (r, f) => {
      const m = s.match(new RegExp(inFondo ? '(?:^| )' + r + RIEMP + '$' : '^' + RIEMP + ' ' + r + (f || FINE)));
      if (!m) return null;
      if (!inFondo) {
        const testa = m[0].slice(0, m[0].length);
        // dopo un punto solo se parla ancora della torta («. Pesava…», «. Ne ho mangiata metà»)
        if (/^(?: ,)* \./.test(testa) && !/ \. (?:(?:e|ma|pero|quindi|cioe) )?(?:pes|ne |era|saranno|sara|cioe|in tutto)/.test(testa) && !/^ \. (quindi|cioe)/.test(testa)) return null;
        if (/ da$/.test(testa)) return null;
      }
      return m;
    };
    let m;
    if (q.g === undefined && (m = prova(R_PESO))) { q.g = inGrammi(m[1], m[2]); return m[0].length; }
    if (q.q === undefined && (m = prova(R_MEZZA + (inFondo ? '(?: porzione)?' : '(?: (?:porzione|torta(?: salata)?|teglia))?')))) { q.q = quantaParte(m[1]); return m[0].length; }
    if (q.q === undefined && q.fette === undefined && (m = prova('(mezz[ao]) (?:fetta|pezzo)()()'))) { q.fette = 0.5; return m[0].length; }
    if (q.fette === undefined && (m = prova(R_FETTE))) {
      const n = /^(un|una|uno|1)$/.test(m[1]) ? 1 : m[1] === 'doppia' ? 2 : numero(m[1]);
      if (n !== null && n > 0 && n <= 40) { q.fette = n; if (m[3] && numero(m[3])) q.tot = numero(m[3]); return m[0].length; }
    }
    return 0;
  }
  function componiTorte(t, ricette, quote) {
    // «frittata di 3 uova» senza «una» erano 3 frittate (683 kcal invece di 342)
    t = t.replace(/ (frittat[ae]|frittatin[ae]|omelette) (?:di|da) ([a-z]+|\d+) uov[ao](?= )/g, (m, f, n) => (numero(n) !== null ? ' ' + f + ' con ' + n + ' uova' : m));
    const reT = new RegExp(' ' + P_TORTA + '(?= |$)', 'g');
    const r1 = x => Math.round(x * 10) / 10;
    let da = 0;
    for (let giro = 0; giro < 6; giro++) {
      reT.lastIndex = da;
      t = t.replace(/\s+$/, '');
      const m = reT.exec(t);
      if (!m) break;
      da = m.index + m[0].length;
      const nome = m[0].trim(), frittata = /^frittat/.test(nome);
      const q = {};
      let pre = t.slice(0, m.index), post = t.slice(da), n;
      // com'è o di chi è: non dice cosa c'è dentro
      const COM_E = /^ (?:vegetarian[ae]|vegan[ae]|casalinghe?|cald[ae]|fredd[ae]|avanzat[ae]|rimast[ae]|pront[ae]|surgelat[ae]|buonissim[ae]|fatt[ae] in casa|(?:di|della|fatt[ae] da) (?:mia |mamma |la )?(?:madre|mamma|nonna|zia|sorella)|(?:di|da) ieri(?: sera)?)(?= |$)/;
      while ((n = post.match(COM_E))) post = post.slice(n[0].length);
      while ((n = leggiParte(pre, true, q))) pre = pre.slice(0, -n);
      // «due torte salate di verdure»: due fette, come prima
      if (!frittata && q.q === undefined && q.fette === undefined && q.g === undefined && (n = pre.match(/ (due|tre|quattro|[2-9])$/))) { q.fette = numero(n[1]); pre = pre.slice(0, -n[0].length); }
      while ((n = leggiParte(post, false, q))) post = post.slice(n);
      // come si lega quello che c'è dentro
      const F = '(?:fatt|preparat|compost|realizzat|cucinat|ripien|farcit|condit|format|imbottit)[aeo]';
      const forte = post.match(new RegExp('^(?: ,| \\.)?(?: (?:che|era|e|ed|erano|contiene|sono))*(?: ' + F + '(?: [a-z]+){0,3}? (?:con|di|d|da|col|coi)(?: dentro)?|(?: con| e)? (?:dentro|all interno)(?: (?:c era|c erano|ce|c e|ci sono|aveva|ha|con))?|(?: con)? (?:gli )?ingredient[ei]|' +
        ' (?:contenente|contiene|conteneva|aveva dentro|con dentro|c era dentro|c erano dentro))(?= )'));
      const debole = !forte && post.match(/^(?: ,)? (?:con|col|coi)(?= )|^ (?:di|d|del|ai|al|alla|alle|agli|allo|a)(?= )/);
      const virgola = !forte && !debole && / (?:pasta )?(?:sfoglia|brise[a-z]*) ?/.test(post.split(/ (?:\.|poi|dopo) /)[0]) && post.match(/^ ,/);
      let resto = post.slice((forte || debole || virgola || [''])[0].length);
      // «mezza torta salata», «la torta salata di ieri»: niente ingredienti
      const el = [];
      let usati = 0, ultimoPeso = 0, pesati = 0, base = null, senza = false, ignoti = 0;
      const re = /^((?: (?:,|e|ed|con|col|coi|piu|anche|pure))*)((?: (?!(?:,|e|ed|con|col|coi|piu|\.|;)(?: |$))[^ ]+)+)/;
      let s = resto, letti = '', k;
      while ((k = s.match(re))) {
        let parole = k[2].trim();
        // senza «con», «di», «composta da» solo quello attaccato al nome («torta salata radicchio e gorgonzola»): dopo una
        // virgola o una «e» è un'altra cosa («mezza torta salata, pollo e patate», «… e una carota»)
        if (!forte && !debole && !virgola && !usati && k[1]) break;
        if (/^(?:un |una |di |come )*(?:contorno|accompagnat|insieme|fianco)/.test(parole) || / (?:sod[oaei]|strapazzat[oaei]|tegamino)$/.test(' ' + parole)) break;
        // «broccoli salsiccia provola mezza porzione»
        const coda = parole.match(/^(.+?) (mezz[ao]|meta)(?: (?:porzione|torta))?$/);
        if (coda && q.q === undefined) parole = coda[1];
        const prime = parole.split(' ')[0];
        const tagli = parole.split(' ').findIndex((w, i) => FINE_RICETTA.has(w) || w === 'ne' || (w === 'ho' && i >= 0) || w[0] === '¤' || w === 'pesava' || w === 'pesa');
        let ultimo = !!coda && q.q === undefined;
        if (tagli === 0) break;
        if (tagli > 0) { parole = parole.split(' ').slice(0, tagli).join(' '); ultimo = true; }
        const lungo = k[1].length + 1 + parole.length;
        if (leggiParte(' ' + parole, false, {}) && el.length) break;   // «…, mezza porzione», «…, 400 grammi»
        if (/^(senza) /.test(parole + ' ')) { if (/sfoglia|pasta|brise/.test(parole)) senza = true; letti += s.slice(0, lungo); s = s.slice(lungo); usati += lungo; if (ultimo) break; continue; }
        // la base: sfoglia, brisée (dentro c'è già)
        let corpo = ' ' + parole + ' ';
        const b = corpo.match(new RegExp(' (?:(?:un|uno|una|1) )?(?:(?:rotol[oi]|disc[oi]|sfogli[ae]|fogli[oi]) di )?(?:pasta )?(?:sfoglia|brise[a-z]*|phillo|fillo)(?: (?:pronta|integrale|rotonda|rettangolare))? '));
        const bPeso = b && / \d+(?:[.,]\d+)? ?(?:g|gr|grammi)(?: di)?$/.test(corpo.slice(0, b.index));
        if (b && !bPeso) { base = 'sfoglia'; corpo = corpo.slice(0, b.index) + ' ' + corpo.slice(b.index + b[0].length); }
        corpo = corpo.trim();
        let trovate = corpo ? analizza(corpo, { dentroRicetta: true }).voci.filter(v => !/^condimento_/.test(v.cibo || '')) : [];
        if (bPeso) pesati++;
        else if (trovate.some(v => v.sconosciuto)) { if (!el.length && !base && !forte) break; if (!forte) break; ignoti++; }
        else if (!trovate.every(inTorta)) break;
        const conPeso = trovate.some(v => v.come === 'peso' || v.come === 'grammi');
        // una bevanda o un «un/una» dopo «con/di» apre un'altra cosa («… e una birra»); un uovo, una cipolla no
        if (conPeso && !bPeso) pesati++;
        el.push({ voci: trovate, conPeso: conPeso || !!bPeso, parole, lungo, prima: usati });
        letti += s.slice(0, lungo); usati += lungo; s = s.slice(lungo);
        if (ultimo) break;
      }
      if (!el.length && !base) {
        // «mezza porzione di torta salata» è mezza torta; «mezza torta salata da 400 grammi» sono 400 g, non la metà
        if (!frittata && (q.g !== undefined && (q.q !== undefined || q.fette !== undefined))) {
          const g = q.q < 1 && q.g >= 700 ? q.g * q.q : q.g;   // «mezza torta da 800 g»
          t = pre + ' ' + r1(g) + ' g di ' + nome + post; da = t.length - post.length;
        } else if (!frittata && q.q !== undefined && q.q < 1 && (/ (porzione|quarti|terzi|terzo|quinto|sesto) /.test(t.slice(pre.length, t.length - post.length) + ' ') || !/ (?:di )?(?:una )?$/.test(t.slice(pre.length, m.index + 1)) || t.slice(da, t.length - post.length).trim())) {
          t = pre + (q.q === 0.5 ? ' mezza ' : ' ' + Math.round(q.q * TORTA_INTERA) + ' g di ') + nome + post; da = t.length - post.length;
        }
        continue;
      }
      // l'ultima quantità a peso: «con spinaci e ricotta 400 grammi» è il peso della torta; «… e 200 g di pollo» è altro
      const ult = el[el.length - 1];
      if (pesati === 1 && ult && ult.conPeso && el.length > 1 && !forte) {
        const mp = ult.parole.match(new RegExp('^(.+?)(?: (?:circa|da|di|sui|tipo|,))* ' + R_PESO + '(?: circa| in tutto| totali)?$'));
        if (mp && q.g === undefined) {
          q.g = inGrammi(mp[2], mp[3]);
          ult.voci = analizza(mp[1], { dentroRicetta: true }).voci.filter(inTorta); ult.conPeso = false; pesati = 0;
        } else { el.pop(); usati = ult.prima; pesati = 0; }
      }
      const inizioResto = t.length - post.length + (forte || debole || virgola || [''])[0].length;
      let dopo = t.slice(t.length - resto.length + usati);
      while ((n = leggiParte(dopo, false, q))) dopo = dopo.slice(n);
      if (frittata && (pesati || (q.q === undefined && q.fette === undefined && q.g === undefined) || q.q === 1)) continue;
      const ingredienti = resto.slice(0, usati);
      if (pesati) {
        // i grammi degli ingredienti: ricetta di casa, la legge `estraiRicette`
        let parte = '';
        if (q.q !== undefined) parte = q.q === 1 ? '' : ' ' + ({ 0.5: 'mezza', 0.25: 'un quarto di', 0.125: 'un ottavo di' }[q.q] || (Math.abs(q.q - 1 / 3) < 0.01 ? 'un terzo di' : Math.abs(q.q - 2 / 3) < 0.01 ? 'due terzi di' : Math.abs(q.q - 0.2) < 0.01 ? 'un quinto di' : Math.abs(q.q - 1 / 6) < 0.01 ? 'un sesto di' : 'tre quarti di'));
        if (q.q !== undefined && q.fette >= 1) parte = ' ' + q.fette + ' fette' + (q.tot ? ' su ' + q.tot : '') + ' cioe' + (parte || ' tutta');   // «3 fette, cioè mezza torta»: 3 su 6
        else if (q.q === undefined && q.fette !== undefined) parte = ' ' + q.fette + ' fette' + (q.tot ? ' su ' + q.tot : '') + ' di';
        else if (q.g !== undefined && quote[nome] === undefined) {
          const somma = analizza(ingredienti, { dentroRicetta: true }).voci.reduce((x, v) => x + (v.sconosciuto ? 0 : v.g), 0) * 0.85;
          if (somma > 0) quote[nome] = Math.min(1, q.g / somma);
        }
        t = pre + parte + ' ' + nome + ' fatta con' + ingredienti + dopo;
        da = t.length - dopo.length;
        continue;
      }
      // ---- la torta tipica con le sue cose dentro
      const parti = new Map(), sconosciute = [];
      for (const e of el) for (const v of e.voci) {
        if (v.sconosciuto) { sconosciute.push(Object.assign(v, { ricetta: nome })); continue; }
        const c = PER_ID[v.cibo];
        const quanti = v.come !== 'porzione' && v.n ? v.g : null;
        if (!parti.has(c.id)) parti.set(c.id, { c, g: quanti && (c.cat === 'uova' ? v.n >= 2 : v.g >= 60) ? quanti : (IN_TORTA[c.id] !== undefined ? IN_TORTA[c.id] : IN_TORTA[c.cat] || 50) });
      }
      // «ai carciofi», «di zucchine»: il tipo di torta, non tutto quello che c'è dentro. Il resto è quello di sempre
      if (!frittata && debole && !base && parti.size && [...parti.values()].every(x => x.c.cat === 'verdura')) {
        parti.set('ricotta', { c: PER_ID.ricotta, g: 200, sottinteso: true });
        parti.set('uovo', { c: PER_ID.uovo, g: 100, sottinteso: true });
      }
      if (/ verdur/.test(nome) && !parti.has('verdure')) parti.set('verdure', { c: PER_ID.verdure, g: 400 });
      const verdure = [...parti.values()].filter(x => x.c.cat === 'verdura' && IN_TORTA[x.c.id] === undefined);
      if (verdure.length > 1) verdure.forEach(x => { x.g = x.g / verdure.length; });
      const resa = c => (c.cat === 'verdura' && !/^patat/.test(c.id) ? 0.75 : 0.95);
      const cotto = xs => xs.reduce((x, y) => x + y.g * y.resa, 0);
      const ripieno = [...parti.values()].filter(x => x.g > 0).map(x => ({ c: x.c, g: x.g, resa: resa(x.c), sottinteso: x.sottinteso }));
      let tutte;
      if (frittata) tutte = [].concat(parti.has('uovo') ? [] : [{ c: PER_ID.uovo, g: 150, resa: 0.95 }], [{ c: PER_ID.olio, g: 8, resa: 1 }], ripieno);
      else {
        const sfoglia = senza ? [] : [{ c: PER_ID.pasta_sfoglia, g: 230, resa: 0.9 }];
        if (ripieno.length) {
          const f = Math.min(1.5, Math.max(0.6, (TORTA_INTERA - cotto(sfoglia)) / cotto(ripieno)));
          ripieno.forEach(x => { x.g *= f; });
        }
        tutte = sfoglia.concat(ripieno);
      }
      if (!ripieno.length) continue;   // «torta salata di pasta sfoglia»: quella tipica
      let intera = Math.round(cotto(tutte));
      let frazione = quote[nome];
      const detta = q.q !== undefined ? q.q : q.fette !== undefined ? (q.tot ? q.fette / q.tot : q.fette * FETTA_TORTA / TORTA_INTERA) : null;
      if (q.g !== undefined) {
        // il peso detto è quello mangiato; «mezza torta da 800 grammi» è la torta intera
        const mangiati = detta !== null && detta < 1 && q.g >= 700 ? q.g * detta : q.g;
        intera = detta !== null ? Math.round(mangiati / detta) : Math.max(intera, mangiati);
        if (frazione === undefined) frazione = mangiati / intera;
      } else if (frazione === undefined) frazione = detta !== null && (q.q !== undefined || q.tot) ? detta : (q.fette || 1) * FETTA_TORTA / intera;   // una fetta pesa una fetta
      frazione = Math.min(1, Math.max(0.01, frazione));
      const scala = intera * frazione / cotto(tutte);
      const dentro = tutte.map(x => { const g = x.g * scala, z = g / 100; return { cibo: x.c.id, nome: x.c.n, g: r1(g), k: Math.round(x.c.k * z), p: r1(x.c.p * z), c: r1(x.c.c * z), gr: r1(x.c.g * z), fib: r1((x.c.fib || 0) * z) }; });
      const somma = w => dentro.reduce((x, y) => x + y[w], 0);
      const nomi = ripieno.filter(x => !x.sottinteso && !(frittata && x.c.id === 'uovo' && ripieno.length > 1)).map(x => x.c.n.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase());
      const cibo = PER_ID[frittata ? 'frittata' : 'torta_salata'];
      const tonda = quote[nome] !== undefined || (q.q !== undefined) || (q.fette !== undefined && q.tot);
      const g = r1(intera * frazione);
      const testo = t.slice(pre.length, t.length - dopo.length).replace(/ ([,.])/g, '$1').trim();
      const voce = { cibo: cibo.id, nome: (/^quiche/.test(nome) ? 'Quiche' : cibo.n) + (frittata && nomi.length === 1 && parti.size === 1 && parti.has('uovo') ? '' : ' con ' + (nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi[0])),
        g, k: Math.round(somma('k')), p: r1(somma('p')), c: r1(somma('c')), gr: r1(somma('gr')), fib: r1(somma('fib')),
        n: g, unita: null, come: 'ricetta', misura: 1, stima: true, fonte: cibo.f, testo, dubbio: null, dentro, ricetta: nome, scalato: true, paroleNome: nome };
      if (tonda) Object.assign(voce, { quota: frazione, intero: { g: intera, k: Math.round(somma('k') / frazione), come: 'ricetta', n: intera, unita: null, misura: 1 } });
      ricette.push({ nome, q: frazione, fette: q.fette && q.tot ? q.fette : null, tot: q.tot || null, assunto: false, intera: false, composta: true, g, tutta: intera, voci: [voce].concat(sconosciute) });
      t = pre + ' ¤' + (ricette.length - 1) + dopo;
      da = t.length - dopo.length;
    }
    return t.replace(/\s+$/, '') + ' ';
  }

  function estraiRicette(t, ricette, quote) {
    let toks = t.trim().split(' ');
    const r1 = x => Math.round(x * 10) / 10;
    for (let i = 0; i < toks.length; i++) {
      const lp = piattoA(toks, i);
      if (!lp) continue;
      let inizio = -1;
      for (let j = i + lp; j < Math.min(toks.length - 1, i + lp + 8); j++) {
        const w = toks[j];
        if (FINE_PARTE.has(w) || (j > i + lp && piattoA(toks, j))) break;
        // «fatta con», e anche «fatto mia madre con», «preparata da lei con»
        if (VERBO_RICETTA.test(w)) {
          let k = j + 1;
          while (k < j + 4 && toks[k] && !PREP_RICETTA.has(toks[k]) && !FINE_PARTE.has(toks[k]) && toks[k] !== ',') k++;
          if (PREP_RICETTA.has(toks[k])) {
            const fr = frazioneA(toks, k + 1);
            if ((fr && (fr.fette !== undefined || fr.piatto)) || piattoA(toks, k + 1) || piattoA(toks, k + 2)) break;
            inizio = k + 1; break;
          }
        }
        if (w === 'con' && toks[j + 1] === 'dentro') { inizio = j + 2; break; }
        if (/^ingredient[ei]$/.test(w)) { inizio = j + 1; break; }
      }
      if (inizio < 0) continue;
      let fine = inizio;
      while (fine < toks.length) {
        const w = toks[fine];
        if (FINE_RICETTA.has(w) || w === 'ne' || ((w === 'ho' || w === 'abbiamo') && fine > inizio)) break;
        if (w === 'e' && ['poi', 'dopo', 'ho', 'ne', 'mi', 'io', 'infine'].includes(toks[fine + 1])) break;
        const fr = frazioneA(toks, fine);
        if (fr && (fr.fette !== undefined || fr.piatto)) break;
        fine++;
      }
      while (fine > inizio && [',', 'e', 'ed'].includes(toks[fine - 1])) fine--;
      if (fine <= inizio) continue;
      // la parte mangiata: prima del piatto (nella stessa parte di frase) e dopo gli ingredienti
      let da = i, a = fine;
      const trovate = [];
      for (let k = i - 1; k >= Math.max(0, i - 10); k--) {
        if (FINE_PARTE.has(toks[k])) break;
        const fr = frazioneA(toks, k);
        if (fr && fr.fine <= i + lp) { trovate.unshift(fr); da = k; }
      }
      for (let k = fine; k < Math.min(toks.length, fine + 16); k++) {
        if (toks[k] === '.' && ['quindi', 'cioe', 'ovvero', 'insomma', 'pero', 'ma', 'e', 'di', 'ne', 'praticamente', 'fai', 'conta', 'calcola', 'considera'].includes(toks[k + 1])) continue;
        if (FINE_PARTE.has(toks[k])) break;
        const fr = frazioneA(toks, k);
        if (fr) { trovate.push(fr); a = fr.fine; k = fr.fine - 1; continue; }
        // «ne ho mangiate 2»: le fette senza la parola
        if (/^mangiat[aoie]$/.test(toks[k]) && numero(toks[k + 1] || '') !== null && numero(toks[k + 1]) >= 1 && numero(toks[k + 1]) <= 40 && !toks[k + 2]?.match(/^[a-z]{4,}$/)) {
          trovate.push({ fette: numero(toks[k + 1]), fine: k + 2 }); a = k + 2; k++; continue;
        }
        if (piattoA(toks, k)) break;
      }
      let q = null, fette = null, tot = null;
      for (const fr of trovate) {
        if (fr.q !== undefined && q === null) q = fr.q;
        if (fr.fette !== undefined && fette === null) { fette = fr.fette; if (fr.tot) tot = fr.tot; }
      }
      // «tagliata in 8 fette», «divisa in 6»
      for (let k = Math.max(0, da - 1); k < Math.min(toks.length - 2, a + 6); k++) {
        if (toks[k] === 'in' && numero(toks[k + 1]) !== null && (FETTE.test(toks[k + 2] || '') || /^(tagliat|divis)/.test(toks[k - 1] || ''))) {
          tot = numero(toks[k + 1]);
          if (k + 2 >= a && /^(tagliat|divis)/.test(toks[k - 1] || '')) a = Math.max(a, k + (FETTE.test(toks[k + 2] || '') ? 3 : 2));
        }
      }
      const nome = toks.slice(i, i + lp).join(' ');
      let assunto = false, intera = false;
      if (quote[nome] !== undefined) q = quote[nome];
      else if (q === null && fette !== null && tot) q = fette / tot;
      else if (q === null && fette !== null) { tot = 8; q = fette / 8; assunto = true; }
      else if (q === null) { q = 1; intera = true; }
      if (fette !== null && !tot && q > 0) tot = Math.round(fette / q);
      q = Math.min(1, Math.max(0.01, q));
      const letta = analizza(toks.slice(inizio, fine).join(' '), { dentroRicetta: true });
      const voci = letta.voci.map(v => {
        if (v.sconosciuto) return Object.assign(v, { ricetta: nome });
        const intero = { g: v.g, k: v.k, come: v.come, n: v.n, unita: v.unita, misura: v.misura };
        return Object.assign(v, { g: r1(v.g * q), k: Math.round(v.k * q), p: r1(v.p * q), c: r1(v.c * q), gr: r1(v.gr * q), fib: r1(v.fib * q),
          quota: q, ricetta: nome, intero });
      });
      ricette.push({ nome, q, fette, tot, assunto, intera, voci });
      toks = toks.slice(0, da).concat(['¤' + (ricette.length - 1)], toks.slice(a));
      i = da;
    }
    return ' ' + toks.join(' ') + ' ';
  }

  // «una frittata di 3 uova», «pasta al ragù con 120 g di pasta»: un ingrediente del piatto detto con la sua quantità
  // non si somma al piatto, lo misura. Il piatto si scala sulla ricetta, l'ingrediente sparisce.
  function scalaPiatti(voci) {
    for (const d of voci) {
      const cd = PER_ID[d.cibo];
      // (non la pastina in brodo: i grammi di pasta non moltiplicano il brodo, li mette a posto la sua regola più sotto)
      if (!cd || !cd.ric || d.scalato || /^pastina_brodo/.test(d.cibo)) continue;
      for (const v of voci) {
        if (v === d || v.sconosciuto || v.via) continue;
        const ing = cd.ric.find(([id]) => id === v.cibo || (PER_ID[v.cibo] && (PER_ID[v.cibo].crudo === id)));
        if (!ing) continue;
        // un ingrediente piccolo (meno di un decimo della ricetta: l'olio, il parmigiano) non misura il piatto: «zuppa di
        // lenticchie con un filo d'olio» era mezza zuppa (03/12/2026 sera)
        if (ing[1] < 0.1 * cd.ric.reduce((t, x) => t + x[1], 0)) { v.via = true; continue; }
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
    parole.forEach((w, i) => { if (w.incollata) { cibiTrovati.push({ c: w.incollata, da: i, a: i + 1, nomeParole: w.p, incerto: !!w.sentito }); usate[i] = true; } });
    // 2. nomi esatti, dal più lungo: si confrontano solo le parole che contano, saltando quelle vuote
    const utili = [];   // indici delle parole che contano
    parole.forEach((w, i) => { if (!w.incollata && !vuota(w.p) && !(w.p in MISURE && !SINGOLE.has(w.r))) utili.push(i); });
    for (let lung = Math.min(MAX_LUNG, utili.length); lung >= 1; lung--) {
      // a parità di lunghezza prima i prodotti suoi (stato.cibiMiei) poi gli altri (10/12/2026): in «pasta con pesto despar»
      // «pasta pesto» (il piatto) e «pesto despar» (il suo prodotto) sono lunghi uguali e il piatto, essendo prima, si
      // prendeva il pesto e lasciava «despar» non capita
      for (const suoi of [true, false]) {
        for (let s = 0; s + lung <= utili.length; s++) {
          const idx = utili.slice(s, s + lung);
          if (idx.some(i => usate[i])) continue;
          // le parole di un nome devono stare vicine (al massimo due parole vuote in mezzo: «petto di pollo»)
          if (idx[idx.length - 1] - idx[0] > lung - 1 + 2 * (lung - 1)) continue;
          const k = idx.map(i => parole[i].r).join(' ');
          const hit = INDICE.get(k);
          if (!hit || !!hit.c.mio !== suoi) continue;
          cibiTrovati.push({ c: hit.c, da: idx[0], a: idx[idx.length - 1] + 1, debole: hit.debole, lung, chiave: k, nomeParole: idx.map(i => parole[i].p).join(' ') });
          idx.forEach(i => { usate[i] = true; });
        }
      }
    }
    // 2b. un nome di più parole con una parola scritta male accanto (08/12/2026: «latte vegetlae» era latte vaccino):
    //     la parola sbagliata è ignota e a una lettera (due se è lunga) da quella del nome; se due nomi vanno bene uguale, niente
    const ignotaQui = j => j >= 0 && j < n && !usate[j] && !parole[j].incollata && !vuota(parole[j].p) && numero(parole[j].p) === null &&
      !unitaDi(parole[j].p) && !(parole[j].p in MISURE) && !/^\d/.test(parole[j].p);
    const migliore = (cand, r) => {
      const buoni = (cand || []).filter(x => scrittaMale(r, x.w)).map(x => ({ x, d: distanza(r, x.w) }));
      if (!buoni.length) return null;
      const dmin = Math.min(...buoni.map(b => b.d));
      const ok = buoni.filter(b => b.d === dmin);
      return new Set(ok.map(b => b.x.hit.c.id)).size === 1 ? ok[0].x.hit : null;
    };
    for (const x of cibiTrovati) {
      if (!x.chiave || x.debole) continue;
      let j = x.a; while (j < n && j < x.a + 2 && vuota(parole[j].p) && !usate[j]) j++;
      let hit = ignotaQui(j) ? migliore(SEGUE.get(x.chiave), parole[j].r) : null;
      if (hit) { x.nomeParole = parole.slice(x.da, j + 1).map(w => w.p).join(' '); x.a = j + 1; }
      else {
        j = x.da - 1; while (j >= 0 && j > x.da - 3 && vuota(parole[j].p) && !usate[j]) j--;
        hit = ignotaQui(j) ? migliore(PRECEDE.get(x.chiave), parole[j].r) : null;
        if (hit) { x.nomeParole = parole.slice(j, x.a).map(w => w.p).join(' '); x.da = j; }
      }
      if (!hit) continue;
      usate[j] = true;
      Object.assign(x, { c: hit.c, incerto: true, chiave: null });
      for (let i = x.da; i < x.a; i++) usate[i] = true;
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
      if (sembraVerbo(w.p) && !quasiUguale(w.r)) continue;   // «saltato», «dimenticavo»: non sono cibi
      if (INNOCUE.has(w.p)) continue;   // «un croissant salato», «un caffè lungo»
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
    // 5b. il gusto (02/12/2026): «succo di frutta all'arancia», «yogurt alla fragola», «gelato al cioccolato», «whey al
    //     cioccolato»: dopo una bevanda, un dolce, un integratore o uno yogurt, «al/alla …» è il gusto, non un alimento
    //     in più. «pasta al pomodoro»: è il sugo (passata), non pomodori freschi.
    for (let j = 1; j < scelti.length; j++) {
      const a = scelti[j - 1], b = scelti[j];
      if (a.diventaUnita || b.diventaUnita) continue;
      const tra = parole.slice(a.a, b.da).map(w => w.p);
      // un gusto dopo un gusto è ancora un gusto («gelato al pistacchio al cioccolato»)
      if (a.gusto) { if (tra.length && tra.every(p => GUSTO.has(p)) && !['carne', 'pesce', 'salumi', 'uova'].includes(b.c.cat)) b.gusto = true; continue; }
      // 08/12/2026 sera: anche «di» dopo un prodotto che dice di cosa è fatto o che gusto ha («marmellata di fragole» era
      // marmellata + 150 g di fragole, «crackers di riso» crackers + 80 g di riso crudo, «pane all'avena» pane + 50 g di
      // fiocchi, «pancake di avena», «succo di pera» un succo e una pera)
      const conDi = DI_GUSTO.test(a.c.id) || ['bevande', 'integratori', 'dolci'].includes(a.c.cat);
      if (!tra.length || !tra.every(p => GUSTO.has(p) || (conDi && DI_PAROLE.has(p)))) continue;
      const base = ['bevande', 'integratori', 'dolci'].includes(a.c.cat) || DI_GUSTO.test(a.c.id) ||
        /^(yogurt|skyr|kefir|budino|gelato|latte|porridge|cornetto|merendina)/.test(a.c.id);
      if (base && !['carne', 'pesce', 'salumi', 'uova'].includes(b.c.cat)) b.gusto = true;
      else if (/^(pasta|gnocchi|riso|tortellini|couscous|farro|orzo)/.test(a.c.id) && /^pomodor/.test(b.c.id) && PER_ID.passata) { b.c = PER_ID.passata; b.sugo = true; }
      else if (/^(pasta|gnocchi|riso|tortellini|couscous|farro|orzo)/.test(a.c.id) && /^(ragu|pesto|passata|besciamella)$/.test(b.c.id)) b.sugo = true;
    }
    const veri = scelti.filter(x => !x.diventaUnita && !x.gusto);
    if (veri.length) {
      const nonCapite = ignote.filter(i => !usate[i] && parole[i].p.length >= 4).map(i => parole[i].p);
      if (nonCapite.length) avvisi.push({ ignote: nonCapite });
    }
    if (!veri.length) {
      const parlate = parole.filter(w => !vuota(w.p) && numero(w.p) === null && !unitaDi(w.p) && !(w.p in MISURE) &&
        !COTTO.test(w.p) && !CRUDO.test(w.p) && !/^\d/.test(w.p)).map(w => w.p);
      if (!parlate.length) return [];
      // un pezzo fatto solo di verbi e parole corte («ho saltato», «mi sono dimenticato») non è un alimento sconosciuto
      if (parlate.every(p => p.length < 3 || (sembraVerbo(p) && !quasiUguale(rad(p))))) return [];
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
      // «gnocchi al ragù, 250 grammi»: i grammi sono del primo, non del sugo
      for (const x of veri) if (x.a <= g.da && !x.gruppo && !(x.sugo && veri.some(y => y.a <= x.da && !y.gruppo))) primaDi = x;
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

    // il pezzo di frase di ogni alimento (02/12/2026): in «250 g di purè di patate 2 mandarini» il purè ha le sue parole
    // e i mandarini le loro; prima tutte e due le voci mostravano la frase intera. Ognuno va dalla sua quantità (o dal
    // suo nome) fino a dove comincia il successivo; il primo si tiene anche le parole davanti («ho mangiato…»).
    const ordinati = veri.slice().sort((a, b) => a.da - b.da);
    const inizio = x => (x.gruppo && x.gruppo.da < x.da ? x.gruppo.da : x.da);
    ordinati.forEach((x, k) => {
      const da = k === 0 ? 0 : inizio(x);
      const a = k + 1 < ordinati.length ? Math.max(inizio(ordinati[k + 1]), x.a) : n;
      x.proprio = parole.slice(da, a).map(w => w.p).join(' ');
    });
    const fuori = [];
    for (const x of veri) {
      let c = x.c;
      if (x.stato === true && c.cotto && !COTTO.test((x.nomeParole || '').split(' ').pop())) c = PER_ID[c.cotto] || c;
      if (x.stato === false && c.crudo) c = PER_ID[c.crudo] || c;
      const g = x.gruppo || { num: null, unita: null, misura: 1 };
      let mis = g.misura || 1, unita = g.unita;
      let num0 = g.num === 0 ? null : g.num;
      // «un'ombra», «un cono», «un calice»: il nome stesso è un'unità di quell'alimento
      const nomeUnico = (x.nomeParole || '').split(' ');
      if (!unita && num0 !== null && nomeUnico.length === 1 && c.u) {
        // anche al plurale: «10 pomodorini» sono dieci pomodorini, non dieci pomodori
        const w0 = nomeUnico[0];
        const u1 = [UNITA_PLURALI[w0], w0, w0.replace(/i$/, 'o'), w0.replace(/e$/, 'a')].find(u => u && u in c.u);
        if (u1) unita = u1;
      }
      // «mezza torta salata», «un quarto di torta»: una parte della torta intera, non di una fetta
      if (!unita && num0 !== null && num0 < 1 && c.u && c.u.torta && /^(tort|quiche|erbazz|pasqual)/.test(x.nomeParole || '')) unita = 'torta';
      if (!unita && num0 !== null && num0 < 1 && c.u && c.u.intero) unita = 'intero';
      const parolaMisura = g.misuraParola || x.misuraParola;
      if (parolaMisura) {
        // «birra media», «patatine grandi»: se l'alimento ha quella misura come unità, è un'unità
        const sing = UNITA_PLURALI[parolaMisura] || parolaMisura.replace(/i$/, 'e');
        if (c.u && (parolaMisura in c.u || sing in c.u) && !unita) unita = parolaMisura in c.u ? parolaMisura : sing;
        else mis *= MISURE[parolaMisura];
      }
      // «un panettone intero» (03/12/2026): l'intero, se l'alimento ce l'ha e «intero» non è nel nome («latte intero»)
      if (!unita && c.u && c.u.intero && /(^| )inter[oaie]( |$)/.test(x.proprio || '') && !/inter[oaie]/.test(x.nomeParole || '')) {
        unita = 'intero';
        if (num0 === null) num0 = 1;
      }
      const voce = misura(c, num0, unita, mis, x.proprio || parole.map(w => w.p).join(' '), x.nomeParole);
      voce.incerto = !!x.incerto;
      voce.paroleNome = x.nomeParole || '';
      if (x.sugo) voce.sugo = true;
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
  function misura(c, num, unita, mis, testo, detto) {
    mis = mis || 1;
    let g, come, dubbio = null;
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
      // Un numero senza unità dice QUANTI («10 banane», «12 uova», «2 mele»): regola sua del 01/12/2026, i grammi li
      // dice lui («200 grammi di pollo»). Se a pezzi non sta in piedi (200 petti di pollo = 30 kg, 100 pane = 5 kg) o il
      // cibo non ha un pezzo, sono grammi; ma è un'ipotesi, e l'app chiede conferma prima di salvare (`dubbio`). Anche
      // tanti pezzi che pesano più di un chilo e mezzo si confermano.
      const pzv = mia('pezzo') || pz;
      const aPezzi = pz ? (num <= 60 && num * pzv <= 3000) : num < 10;
      if (aPezzi) {
        g = num * (pzv || mia() || c.d); come = 'pezzi';
        if (num >= 2 && g > 1500) dubbio = { grammi: num };
      } else {
        g = num; come = 'grammi';
        dubbio = { pezzi: pz && num * pzv <= 3000 ? Math.round(num * pzv) : null };
      }
    } else {
      g = mia() || c.d;
      come = 'porzione';
    }
    g = Math.max(0, g * mis);
    const f = g / 100;
    const r1 = x => Math.round(x * 10) / 10;
    return {
      cibo: c.id, nome: c.n, g: Math.round(g * 10) / 10, k: Math.round(c.k * f), p: r1(c.p * f), c: r1(c.c * f), gr: r1(c.g * f),
      fib: r1((c.fib || 0) * f), n: num, unita: unita || null, come, misura: mis, stima: c.f !== undefined && !/^(USDA|CREA|Ciqual|Open Food Facts|etichetta|tuo$)/.test(c.f),
      fonte: c.f || 'tuo', testo, dubbio
    };
  }

  // Ricalcola una voce con grammi nuovi (la pagina, quando si corregge)
  function ricalcola(voce, grammi) {
    // una pizza coi condimenti (`dentro`, 05/12/2026): si scala tutta, parti comprese. Anche una voce coi valori detti da
    // lui (16/12/2026): se cambia i grammi si scalano i suoi numeri, non si torna a quelli dell'app
    if ((voce.dentro && voce.dentro.length || voce.detto) && voce.g > 0) {
      const f = grammi / voce.g, r1 = x => Math.round((x || 0) * f * 10) / 10;
      const scala = x => Object.assign({}, x, { g: r1(x.g), k: Math.round((x.k || 0) * f), p: r1(x.p), c: r1(x.c), gr: r1(x.gr), fib: r1(x.fib) });
      return Object.assign(scala(voce), { g: Math.round(grammi * 10) / 10, dentro: voce.dentro ? voce.dentro.map(scala) : undefined, come: 'peso' });
    }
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
    const punti = new Map(), detto = norm(q);
    for (const [id, hit] of INDICE) {
      const parti = id.split(' ');
      let p = 0;
      for (const w of k) {
        if (parti.includes(w)) p += 3;
        else if (parti.some(x => x.startsWith(w) || (x.length > 2 && w.startsWith(x)))) p += 2;
        else if (w.length >= 4 && parti.some(x => distanza(x, w) <= 1)) p += 1;
        else { p = 0; break; }
      }
      if (!p) continue;
      p -= parti.length * 0.1;
      if (id === k.join(' ')) p += 0.5;   // «pollo» è prima di tutto il petto di pollo
      if (p > 1 && norm(hit.c.n).startsWith(detto)) p += 0.35;   // «macinato»: prima il Macinato di vitello, poi la faraona macinata
      const c = hit.c;
      if (!punti.has(c.id) || punti.get(c.id).p < p) punti.set(c.id, { c, p });
    }
    // le somiglianze («soia» → gloria) solo se non c'è niente di meglio
    const buoni = [...punti.values()], forti = buoni.filter(x => x.p >= 1.5);
    return (forti.length ? forti : buoni).sort((a, b) => b.p - a.p).slice(0, max).map(x => x.c);
  }

  const A = { VERSIONE: 19, carica, analizza, misura, ricalcola, cerca, norm, rad, chiave, numero, cibo: id => PER_ID[id], tutti: () => CIBI,
    PASTI, porzioni: () => PORZ_MIE };
  if (typeof module !== 'undefined' && module.exports) module.exports = A;
  radice.Analizza = A;
})(typeof self !== 'undefined' ? self : this);
