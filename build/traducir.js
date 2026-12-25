// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Nombres de apertura en español. Traduce familias y términos comunes y conserva los nombres propios.
// Un nombre se corta en la primera parte que no se sepa traducir: se muestra solo lo seguro.

// Familias: nombre en la fuente | en español | f si es femenina (y sus variantes concuerdan sin decir «variante»)
const FAMILIES = Object.fromEntries(`
Alekhine Defense|Alekhine|f
Amar Opening|Apertura Amar|f
Amazon Attack|Ataque Amazona
Amsterdam Attack|Ataque Ámsterdam
Anderssen's Opening|Apertura Anderssen|f
Australian Defense|Defensa australiana|f
Barnes Defense|Defensa Barnes|f
Barnes Opening|Apertura Barnes|f
Basque Opening|Apertura vasca|f
Benko Gambit|Gambito Benko
Benko Gambit Accepted|Gambito Benko aceptado
Benko Gambit Declined|Gambito Benko rehusado
Benoni Defense|Benoni|f
Bird Opening|Bird|f
Bishop's Opening|Apertura de alfil|f
Blackmar-Diemer Gambit|Gambito Blackmar-Diemer
Blackmar-Diemer Gambit Accepted|Gambito Blackmar-Diemer aceptado
Blackmar-Diemer Gambit Declined|Gambito Blackmar-Diemer rehusado
Blumenfeld Countergambit|Contragambito Blumenfeld
Blumenfeld Countergambit Accepted|Contragambito Blumenfeld aceptado
Bogo-Indian Defense|Bogoindia|f
Bongcloud Attack|Ataque Bongcloud
Borg Defense|Defensa Borg|f
Caro-Kann Defense|Caro-Kann|f
Carr Defense|Defensa Carr|f
Catalan Opening|Catalana|f
Center Game|Apertura del centro|f
Center Game Accepted|Apertura del centro aceptada|f
Clemenz Opening|Apertura Clemenz|f
Colle System|Sistema Colle
Czech Defense|Defensa checa|f
Danish Gambit|Gambito danés
Danish Gambit Accepted|Gambito danés aceptado
Danish Gambit Declined|Gambito danés rehusado
Döry Defense|Defensa Döry|f
Dresden Opening|Apertura Dresde|f
Duras Gambit|Gambito Duras
Dutch Defense|Holandesa|f
East Indian Defense|India del este|f
Elephant Gambit|Gambito Elefante
English Defense|Defensa inglesa|f
English Opening|Inglesa|f
English Orangutan|Inglesa, Orangután|f
Englund Gambit|Gambito Englund
Englund Gambit Declined|Gambito Englund rehusado
Four Knights Game|Cuatro caballos|f
French Defense|Francesa|f
Goldsmith Defense|Defensa Goldsmith|f
Grob Opening|Grob|f
Grünfeld Defense|Grünfeld|f
Gunderam Defense|Defensa Gunderam|f
Hippopotamus Defense|Hipopótamo|f
Horwitz Defense|Defensa Horwitz|f
Hungarian Opening|Apertura húngara|f
Indian Defense|India|f
Irish Gambit|Gambito irlandés
Italian Game|Italiana|f
Kádas Opening|Apertura Kádas|f
Kangaroo Defense|Defensa Canguro|f
King's Gambit|Gambito de rey
King's Gambit Accepted|Gambito de rey aceptado
King's Gambit Declined|Gambito de rey rehusado
King's Indian Attack|Ataque indio de rey
King's Indian Defense|India de rey|f
King's Knight Opening|Apertura de caballo de rey|f
King's Pawn Game|Peón de rey|f
King's Pawn Opening|Peón de rey|f
Latvian Gambit|Gambito letón
Latvian Gambit Accepted|Gambito letón aceptado
Lemming Defense|Defensa Lemming|f
Lion Defense|Defensa del León|f
London System|Londres
Marienbad System|Sistema Marienbad
Mexican Defense|Defensa mexicana|f
Mieses Opening|Apertura Mieses|f
Mikenas Defense|Defensa Mikenas|f
Modern Defense|Moderna|f
Montevideo Defense|Defensa Montevideo|f
Neo-Grünfeld Defense|Neogrünfeld|f
Nimzo-Indian Defense|Nimzoindia|f
Nimzo-Larsen Attack|Larsen|f
Nimzowitsch Defense|Defensa Nimzowitsch|f
Old Indian Defense|India antigua|f
Owen Defense|Defensa Owen|f
Petrov's Defense|Petrov|f
Philidor Defense|Philidor|f
Pirc Defense|Pirc|f
Polish Defense|Defensa polaca|f
Polish Opening|Sokolski|f
Ponziani Opening|Ponziani|f
Portuguese Opening|Apertura portuguesa|f
Pseudo Queen's Indian Defense|Pseudoindia de dama|f
Pterodactyl Defense|Defensa Pterodáctilo|f
Queen's Gambit|Gambito de dama
Queen's Gambit Accepted|Gambito de dama aceptado
Queen's Gambit Declined|Gambito de dama rehusado
Queen's Indian Accelerated|India de dama acelerada|f
Queen's Indian Defense|India de dama|f
Queen's Pawn|Peón de dama|f
Queen's Pawn Game|Peón de dama|f
Rapport-Jobava System|Sistema Rapport-Jobava
Rat Defense|Defensa de la Rata|f
Réti Opening|Réti|f
Richter-Veresov Attack|Ataque Richter-Veresov
Robatsch Defense|Moderna|f
Rubinstein Opening|Apertura Rubinstein|f
Ruy Lopez|Española|f
Saragossa Opening|Apertura Zaragoza|f
Scandinavian Defense|Escandinava|f
Scotch Game|Escocesa|f
Semi-Slav Defense|Semieslava|f
Semi-Slav Defense Accepted|Semieslava aceptada|f
Sicilian Defense|Siciliana|f
Slav Defense|Eslava|f
Slav Indian|India eslava|f
Sodium Attack|Ataque Sodio
St. George Defense|Defensa San Jorge|f
Tarrasch Defense|Tarrasch|f
Three Knights Opening|Tres caballos|f
Torre Attack|Ataque Torre
Trompowsky Attack|Trompowsky|f
Valencia Opening|Apertura Valencia|f
Van Geet Opening|Apertura Van Geet|f
Van't Kruijs Opening|Apertura Van't Kruijs|f
Vienna Gambit|Gambito vienés
Vienna Game|Vienesa|f
Vulture Defense|Defensa del Buitre|f
Wade Defense|Defensa Wade|f
Ware Defense|Defensa Ware|f
Ware Opening|Apertura Ware|f
Yusupov-Rubinstein System|Sistema Yusupov-Rubinstein
Zaire Defense|Defensa Zaire|f
Zukertort Defense|Defensa Zukertort|f
Zukertort Opening|Zukertort|f
`.trim().split('\n').map(l => { const [en, es, g] = l.split('|'); return [en, { es, f: g === 'f' }]; }));

// Partes que no siguen la regla general.
const PARTS = Object.fromEntries(`
4. Bg5|4. Ag5
Accelerated Dragon|Dragón acelerado
Amazon Attack|ataque Amazona
Anti-Berlin Variation|antiberlinesa
Anti-Fried Liver Defense|defensa anti-Fegatello
Batavo Gambit|gambito bátavo
Batavo-Polish Attack|
Benoni-Indian Defense|defensa india Benoni
Brooklyn Benko Gambit|
Brooklyn Retreat Defense|
Center Formation|formación central
Compromised Defense|defensa comprometida
Czech-Indian|india checa
Döry Indian|india Döry
Dubov Italian|italiana Dubov
Dzindzi-Indian Defense|defensa india Dzindzi
English Rat|Rata inglesa
Fingerslip Variation|
Grand Prix Pterodactyl|Pterodáctilo Grand Prix
Hyperaccelerated Pterodactyl|Pterodáctilo hiperacelerado
Icelandic-Palme Gambit|gambito islandés Palme
King's Indian System|sistema indio de rey
Long Variation|larga
Modern Bc4 Variation|moderna con Ac4
Modern Pterodactyl|Pterodáctilo moderno
Neo-Mongoloid Defense|
Nimzo-American Variation|nimzoamericana
Nimzo-Dutch Variation|nimzoholandesa
Nimzo-English|nimzoinglesa
Pterodactyl Variation Accepted|Pterodáctilo aceptado
Pterodactyl Variation Declined|Pterodáctilo rehusado
Queen Benoni Pterodactyl|Pterodáctilo Benoni de dama
Queen Pteranodon|Pteranodon de dama
Queen Pterodactyl|Pterodáctilo de dama
Reversed Dragon|Dragón invertido
Reversed Rat|Rata invertida
Smith-Morra Declined|gambito Smith-Morra rehusado
Spielmann-Indian|india Spielmann
Tartakower-Indian|india Tartakower
West Indian Defense|India del oeste
Accelerated Panov Attack|ataque Pánov acelerado
Anti-Queen's Indian System|sistema contra la India de dama
Berlin Wall|Muro de Berlín
Berlin Wall Defense|Muro de Berlín
Big Center Variation|gran centro
Center Attack|ataque central
Center Gambit|gambito del centro
Center Variation|variante central
Central|central
Chinese Dragon|Dragón chino
Double Duck Formation|
Double Fianchetto|doble fianchetto
Double Fianchetto Attack|ataque del doble fianchetto
Double Gambit|doble gambito
Double Gambit Accepted|doble gambito aceptado
Double Grob|doble Grob
Double Pawn Sacrifice|doble sacrificio de peón
Double Spanish|doble española
Eastern|oriental
Fegatello Attack|ataque Fegatello
Fried Liver Attack|ataque Fegatello
Fool's Mate|mate del loco
Four Knights|cuatro caballos
Four Knights Variation|cuatro caballos
From's Gambit|gambito From
Full Symmetry|simetría total
Full Symmetry Line|simetría total
Giuoco Pianissimo|Giuoco Pianissimo
Giuoco Piano|Giuoco Piano
Hungarian Dragon|Dragón húngaro
Hyperaccelerated Dragon|Dragón hiperacelerado
Italian Four Knights Variation|cuatro caballos italiana
King's English|siciliana invertida
King's English Variation|siciliana invertida
King's Gambit Reversed|gambito de rey invertido
King's Head Opening|
King's Indian Attack|ataque indio de rey
King's Knight's Gambit|gambito de caballo de rey
Lion's Cave|cueva del león
Lion's Claw|garra del león
Lion's Jaw|mandíbula del león
Lopez Variation|española
Maróczy Bind|Maróczy
Modern Variations|moderna
Mokele Mbembe|Mokele Mbembe
Noah's Ark Trap|celada del arca de Noé
Old Benoni|Benoni antigua
Old Sicilian|siciliana antigua
Pseudo-Catalan|pseudocatalana
Queen's Gambit Invitation|invitación al gambito de dama
Queen's Indian Variation|variante india de dama
Reversed Closed Sicilian|siciliana cerrada invertida
Schliemann Defense|defensa Schliemann
Sicilian Two Knights|siciliana, dos caballos
Spassky System3|sistema Spassky
Three Knights|tres caballos
Three Knights Variation|tres caballos
Two Knights|dos caballos
Two Knights Defense|dos caballos
Two Knights Variation|dos caballos
Worrall Attack|ataque Worrall
`.trim().split('\n').map(l => l.split('|')));

const NOUNS = {
  Variation: ['', 'f'], Defense: ['defensa', 'f'], Attack: ['ataque', 'm'], Gambit: ['gambito', 'm'], Countergambit: ['contragambito', 'm'],
  System: ['sistema', 'm'], Line: ['línea', 'f'], Counterattack: ['contraataque', 'm'], Opening: ['apertura', 'f'], Trap: ['celada', 'f'],
  Formation: ['formación', 'f'], Game: ['apertura', 'f'],
};
// Adjetivos: masculino y femenino.
const o = es => [es + 'o', es + 'a'], same = es => [es, es];
const ADJ = {
  Accelerated: o('acelerad'), Accepted: o('aceptad'), American: o('american'), Argentine: o('argentin'), Argentinian: o('argentin'), Armenian: o('armeni'), Australian: o('australian'),
  Austrian: o('austriac'), Baltic: o('báltic'), Basque: o('vasc'), Bavarian: o('bávar'), Berlin: ['berlinés', 'berlinesa'], Bulgarian: o('búlgar'), Calabrese: ['calabrés', 'calabresa'], Catalan: ['catalán', 'catalana'],
  Central: same('central'), Chinese: o('chin'), Classical: o('clásic'), Closed: o('cerrad'), Czech: o('chec'), Danish: ['danés', 'danesa'], Declined: o('rehusad'), Deferred: o('diferid'), Delayed: o('diferid'),
  Double: same('doble'), Dutch: ['holandés', 'holandesa'], Dynamic: o('dinámic'), English: ['inglés', 'inglesa'], Finnish: ['finlandés', 'finlandesa'], Flexible: same('flexible'), Florentine: o('florentin'),
  Forcing: o('forzad'), Forgotten: o('olvidad'), French: ['francés', 'francesa'], German: ['alemán', 'alemana'], Hungarian: o('húngar'), Hyperaccelerated: o('hiperacelerad'), Icelandic: ['islandés', 'islandesa'], Immediate: o('inmediat'),
  Improved: o('mejorad'), Indian: o('indi'), Inverted: o('invertid'), Irish: ['irlandés', 'irlandesa'], Italian: o('italian'), Kazakh: o('kazaj'), Lithuanian: o('lituan'), Main: same('principal'),
  Mediterranean: o('mediterráne'), Modern: o('modern'), Normal: same('normal'), Norwegian: o('norueg'), Old: o('antigu'), Open: o('abiert'), Original: same('original'), Orthodox: o('ortodox'), Polish: o('polac'),
  Portuguese: ['portugués', 'portuguesa'], Positional: same('posicional'), Quiet: o('tranquil'), Rare: same('poco frecuente'), Reversed: o('invertid'), Romanian: o('ruman'), Sharp: o('agud'), Mexican: o('mexican'), Arctic: o('ártic'), Russian: o('rus'), Scandinavian: o('escandinav'), Scotch: ['escocés', 'escocesa'],
  Siberian: o('siberian'), Sicilian: o('sicilian'), Slav: o('eslav'), Slow: o('lent'), Spanish: ['español', 'española'], Standard: same('estándar'), Swedish: o('suec'), Swiss: o('suiz'), Symmetric: o('simétric'), Symmetrical: o('simétric'),
  Traditional: same('tradicional'), 'Ultra-Delayed': o('muy diferid'), 'Ultra-Symmetrical': o('ultrasimétric'), Ukrainian: o('ucranian'), Valencian: o('valencian'), Vienna: ['vienés', 'vienesa'], Viennese: ['vienés', 'vienesa'], Western: same('occidental'),
  Westphalian: o('westfalian'), Yugoslav: o('yugoslav'),
  'Anglo-Dutch': ['angloholandés', 'angloholandesa'], 'Anglo-Indian': o('angloindi'), 'Anglo-Lithuanian': o('anglolituan'), 'Anglo-Scandinavian': o('angloescandinav'), 'Anglo-Slav': o('angloeslav'),
  'Benoni-Indian': o('Benoni-indi'), 'Franco-Sicilian': o('francosicilian'), 'Neo-Catalan': ['neocatalán', 'neocatalana'], 'Neo-Classical': o('neoclásic'), 'Neo-Modern': o('neomodern'), 'Neo-Orthodox': o('neoortodox'),
  'Pseudo-Scandinavian': o('pseudoescandinav'), 'Pseudo-Austrian': o('pseudoaustriac'), 'Pseudo-Slav': o('pseudoeslav'), 'Pseudo-Spanish': ['pseudoespañol', 'pseudoespañola'], 'Semi-Classical': o('semiclásic'), 'Semi-Slav': o('semieslav'),
};
// Complementos: con sustantivo («ataque de los cuatro peones») y, para una variante, solos («cambio»).
const TAILS = {
  Advance: ['del avance', 'avance'], Bayonet: ['Bayoneta', 'Bayoneta'], Bishop: ['de alfil'], "Bishop's": ['de alfil'], 'Bishop Check': ['del jaque de alfil'], 'Bishop Sacrifice': ['del sacrificio de alfil', 'sacrificio de alfil'], Blockade: ['del bloqueo', 'bloqueo'], Castling: ['del enroque', 'enroque'],
  Center: ['del centro'], Check: ['del jaque', 'jaque'], Edge: ['del borde'], Endgame: ['del final', 'final'], Exchange: ['del cambio', 'cambio'], Fianchetto: ['del fianchetto', 'fianchetto'], Flank: ['de flanco'],
  'Four Knights': ['de los cuatro caballos', 'cuatro caballos'], 'Four Pawns': ['de los cuatro peones', 'cuatro peones'], Hedgehog: ['del erizo', 'erizo'], "King's Bishop": ['de alfil de rey'], "King's Indian": ['india de rey'], "King's Knight": ['de caballo de rey'], "King's Pawn": ['de peón de rey'],
  Kingside: ['del flanco de rey'], 'Kingside Fianchetto': ['del fianchetto de rey', 'fianchetto de rey'], Knight: ['de caballo'], Knights: ['de los caballos'], 'Knight Sacrifice': ['del sacrificio de caballo', 'sacrificio de caballo'], Lion: ['del León', 'León'], Pawn: ['de peón'], 'Pawn Center': ['del centro de peones', 'centro de peones'],
  'Pawn Push': ['del avance de peón', 'avance de peón'], 'Pawn Sacrifice': ['del sacrificio de peón', 'sacrificio de peón'], 'Pawn Storm': ['de la avalancha de peones', 'avalancha de peones'], Pin: ['de la clavada', 'clavada'], 'Poisoned Pawn': ['del peón envenenado', 'peón envenenado'], Queen: ['de dama'], "Queen's Indian": ['india de dama'], "Queen's Knight": ['de caballo de dama'],
  Queenside: ['del flanco de dama'], 'Queenside Fianchetto': ['del fianchetto de dama', 'fianchetto de dama'], Retreat: ['de la retirada', 'retirada'], 'Six Pawns': ['de los seis peones', 'seis peones'], 'Three Knights': ['de los tres caballos', 'tres caballos'], 'Three Pawn': ['de los tres peones'], 'Three Pawns': ['de los tres peones', 'tres peones'],
  'Two Knights': ['de los dos caballos', 'dos caballos'], 'Two Pawns': ['de los dos peones', 'dos peones'], Wing: ['de flanco'],
};
// Nombres propios que se escriben distinto en español. Los demás quedan igual que en la fuente.
const NAMES = {
  Amsterdam: 'Ámsterdam', Belgrade: 'Belgrado', Dresden: 'Dresde', Frankfurt: 'Fráncfort', Haiti: 'Haití', Napoleon: 'Napoleón', 'New England': 'Nueva Inglaterra', Perseus: 'Perseo', Pyrenees: 'Pirineos', Rio: 'Río', 'del Rio': 'del Rio', 'Santa Maria': 'Santa María', Seville: 'Sevilla', Ulysses: 'Ulises', Yerevan: 'Ereván', 'Grand Prix': 'Grand Prix', 'Fort Knox': 'Fort Knox',
  Alapin: 'Alapín', Botvinnik: 'Botvínnik', Brussels: 'Bruselas', Chelyabinsk: 'Cheliábinsk', Cologne: 'Colonia', Copenhagen: 'Copenhague', Cracow: 'Cracovia', Dragon: 'Dragón', Edinburgh: 'Edimburgo', Goteborg: 'Gotemburgo',
  Leningrad: 'Leningrado', Lisbon: 'Lisboa', London: 'Londres', Moscow: 'Moscú', Netherlands: 'Países Bajos', Nürnberg: 'Núremberg', Panov: 'Pánov', Paris: 'París', Prague: 'Praga', Pterodactyl: 'Pterodáctilo', Stockholm: 'Estocolmo', Taimanov: 'Taimánov',
  Venice: 'Venecia', Warsaw: 'Varsovia', Zurich: 'Zúrich', 'New York': 'Nueva York', 'San Sebastian': 'San Sebastián', "St. Patrick's": 'San Patricio', 'St. George': 'San Jorge', 'St. Petersburg': 'San Petersburgo', and: 'y',
};
// Palabras inglesas sin traducción asentada: cortan el nombre.
const UNSAFE = new Set(`Aged Alien Ampel Anti-Classical Anti-English Apocalypse Banker Battery Beefeater Been Beginner's Big Bishop Black Bogolubovia Bouncing Brick Bum Cadet Castling Cavalry
  Center Chameleon Cheese Clam Clamp Claw Cobra Coca-Cola Colorado Connection Corkscrew Cormorant Correspondence Costa's Counterthrust Crab Crocodile Defenses Defensive
  Development Deviations Dodo Dog Doll Double Double-Dutch Dream Drill Drunken Duck Early Elbow Everglades Extended Extension Falcon First Fishing Fluid Folly Fort Frappe
  Full Fully Gibbon Giraffe Goblin Grab Great Hawk Hay Head Hillbilly Holding Hook Horny Horsefly Hybrid Inner Invitation Jaw Kiddie King King's Kingfisher Knight Knight's
  Lee Lesser Linksspringer Lizard Lobster Long Lusophobe Mad Mafia March Martian Mate Mazedonisch Meadow Medusa Millennium Mongoose Monkey's Monster Mosquito Move Mujannah
  Mustang Neo-Mongoloid Nescafe Nightingale Offer Order Outflank Paleface Pass Pawn Penguin Picklepuss Plan Plasma Pole Porcupine Potato Prickly Primitive Provincial Push
  Queen's Randspringer Raptor Refutation Return Rooks Rotary-Albany Sacrifice Scorpion-Grob Scorpion-Horus Sea-Cadet Second Shuffle Shy Sideline Simul Small Snagglepuss
  Snail Snake Special Speers Squirrel Stone Storm Storming Swap The Thunderbunny Toilet Tortoise Tour Transfer Transpositional Tumbleweed Unicorn Unpin Variations Walk Wall
  Walrus Wasp Wayward Whale Whip Wild Wimpy Wind Wing Woodchuck Woozle`.split(/\s+/));

const MOVE = /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)$/;
const PIECE = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
const move = m => m.replace(/[KQRBN]/g, p => PIECE[p]);
const PARTICLE = /^(?:de|del|der|di|la|von|van|den|l'Hermet)$/;

function proper(w) {
  if (NAMES[w]) return NAMES[w];
  if (PARTICLE.test(w)) return w;
  const s = w.replace(/['’]s$/, '').replace(/s['’]$/, 's');
  const anti = /^(Anti|Pseudo|Semi|Neo)-(.+)$/.exec(s);
  if (anti) {
    if (ADJ[anti[2]] || UNSAFE.has(anti[2]) || /-/.test(anti[2])) return null;
    const n = proper(anti[2]);
    return n && `${anti[1].toLowerCase()}-${n}`;
  }
  if (UNSAFE.has(w) || UNSAFE.has(s) || ADJ[s] || TAILS[s] || NOUNS[s] || !/^(?:l'|O')?\p{Lu}[\p{L}'.-]+$/u.test(s)) return null;
  return s.split('-').map(p => NAMES[p] || p).join('-');
}

/** Una parte del nombre, o null si algo de ella no se puede traducir con seguridad. */
function part(en, f) {
  if (en in PARTS) return PARTS[en] || null;
  let m;
  if ((m = /^with (.+)$/.exec(en))) {
    const ws = m[1].replace(/^\.\. /, '…').split(' ');
    if (ws.every(w => w === 'and' || MOVE.test(w.replace('…', '')))) return 'con ' + ws.map(w => (w === 'and' ? 'y' : move(w))).join(' ');
    const p = part(m[1], f);
    return p && 'con ' + p;
  }
  if (MOVE.test(en)) return move(en);
  const ws = en.split(' ');
  // Los modificadores van después del sustantivo: «Gambit Accepted», «Variation Declined».
  const after = [];
  while (ws.length > 1 && /^(Accepted|Declined|Deferred|Reversed)$/.test(ws.at(-1))) after.unshift(ws.pop());
  let noun = NOUNS[ws.at(-1)];
  if (noun) ws.pop();
  if (noun === NOUNS.Line && ws.at(-1) === 'Main') { noun = ['línea principal', 'f']; ws.pop(); }
  const names = [], adj = [], tails = [];
  for (let i = 0; i < ws.length;) {
    const at = n => ws.slice(i, i + n).join(' ');
    let n = [3, 2, 1].find(k => i + k <= ws.length && (TAILS[at(k)] || NAMES[at(k)]));
    if (n && TAILS[at(n)]) { tails.push(TAILS[at(n)]); i += n; continue; }
    if (n) { names.push(NAMES[at(n)]); i += n; continue; }
    const w = ws[i++];
    if (ADJ[w]) { adj.push(ADJ[w]); continue; }
    if (noun && MOVE.test(w)) { names.push(move(w)); continue; }
    if (noun && /^\d+$/.test(w)) { names.push(w); continue; }
    const p = proper(w);
    if (!p) return null;
    names.push(p);
  }
  if (tails.length > 1 || !(noun?.[0] === 'línea principal' || names.length + adj.length + tails.length)) return null;
  const gender = noun && noun[0] ? noun[1] : names.length && !noun ? (f ? 'f' : 'm') : 'f';
  const agree = a => a[gender === 'f' ? 1 : 0];
  const rest = after.map(a => agree(ADJ[a]));
  adj.reverse(); // «Closed Berlin Defense» → «defensa berlinesa cerrada»
  let head = noun?.[0] || '';
  if (!head) {
    if (tails.length && tails[0][1] && !names.length) {
      // «Exchange Variation» → «cambio»; su adjetivo concuerda con él: «cambio diferido».
      const fem = /^(retirada|clavada|avalancha)/.test(tails[0][1]);
      return [tails[0][1], ...adj.map(a => a[fem ? 1 : 0]), ...after.map(a => ADJ[a][fem ? 1 : 0])].join(' ');
    }
    if (tails.length || (noun && !names.length && !f)) head = 'variante';
  }
  return [head, tails[0]?.[0], ...names, ...adj.map(agree), ...rest].filter(Boolean).join(' ');
}

/** { name, cut }: nombre en español y la parte en inglés donde se cortó, si se cortó. Sin familia conocida, name es null. */
function translate(en) {
  const [first, ...parts] = en.split(/[:,]\s*/), fam = FAMILIES[first];
  if (!fam) return { name: null, cut: first };
  const out = [fam.es];
  for (const p of parts) {
    const es = part(p, fam.f);
    if (!es) return { name: out.join(', '), cut: p };
    if (es !== out.at(-1)) out.push(es);
  }
  return { name: out.join(', ') };
}
module.exports = { FAMILIES, translate };
