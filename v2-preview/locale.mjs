// Keep trip/station values and source timetables unchanged. This module localizes
// only displayed text; the planner continues to render its English source copy.
const preference = 'jugorail.language';
const languages = new Set(['en', 'sr-Latn']);
const attributes = ['aria-label', 'aria-description', 'placeholder', 'title', 'label'];
let activeLanguage = 'en';
try {
  const saved = globalThis.localStorage?.getItem(preference);
  if (languages.has(saved)) activeLanguage = saved;
} catch { /* Disabled storage leaves the choice live for this visit. */ }

const literal = new Map(Object.entries({
  'Language': 'Jezik',
  'Serbia · passenger rail': 'Srbija · putnički vozovi',
  'Plan train journeys in Serbia.': 'Isplanirajte putovanje vozom kroz Srbiju.',
  'JugoRail tools': 'JugoRail alati',
  'Plan a trip': 'Planiraj putovanje',
  'Reachable from…': 'Kuda vozom iz…',
  'Network': 'Mreža',
  'Rail at a glance': 'Pregled železničke mreže',
  'Map zoom controls': 'Kontrole zumiranja mape',
  'Zoom out': 'Umanji',
  'Zoom in': 'Uvećaj',
  'Reset': 'Vrati prikaz',
  'JugoRail network diagram': 'Šema železničke mreže JugoRail',
  'North is up. Lines show corridors in the loaded data, not an exact track map or a guarantee of service on your chosen date. Use plus or minus to zoom and arrow keys to move around.': 'Sever je gore. Linije označavaju pravce iz učitanog reda vožnje, a ne tačan položaj pruga niti garantuju polaske za izabrani datum. Za zumiranje koristite plus i minus, a za pomeranje strelice.',
  'Loaded rail corridor': 'Železnički pravac u redu vožnje',
  'Selected journey': 'Izabrano putovanje',
  'North is up. Lines connect stations schematically; search by date to see what runs.': 'Sever je gore. Linije šematski povezuju stanice. Za polaske izaberite datum.',
  'Show network': 'Prikaži mrežu',
  'Close station details': 'Zatvori podatke o stanici',
  'From here': 'Odavde',
  'To here': 'Dovde',
  'Rail tools': 'Alati za putovanje vozom',
  'Railway atlas': 'Železnički atlas',
  'Atlas': 'Atlas',
  'Click a station to open its profile: country, routes, departures, connected destinations and operators.': 'Izaberite stanicu za prikaz države, pravaca, polazaka, odredišta i prevoznika.',
  'Search the atlas': 'Pretraži atlas',
  'Search station, route, corridor or train...': 'Unesite stanicu, pravac ili broj voza…',
  '× Clear search': '× Obriši pretragu',
  'Show train services': 'Prikaži polaske',
  'Station explorer': 'Pregled stanica',
  'Station cards': 'Kartice stanica',
  'Corridors and train services': 'Pravci i polasci',
  'Corridor and scheduled service cards': 'Kartice pravaca i planiranih polazaka',
  'Journey planner': 'Planer putovanja',
  'Where are you going?': 'Kuda putujete?',
  'Find direct trains and connections for your date.': 'Pronađite direktne vozove i veze sa presedanjem za izabrani datum.',
  'International (beta)': 'Međunarodni vozovi (beta)',
  'Off · Search within Serbia': 'Isključeno · Pretraga unutar Srbije',
  'On · Serbia and selected international corridors': 'Uključeno · Srbija i odabrani međunarodni pravci',
  "What's included": 'Šta je obuhvaćeno',
  'Hungary:': 'Mađarska:',
  'Montenegro:': 'Crna Gora:',
  'Bosnia and Herzegovina:': 'Bosna i Hercegovina:',
  'Croatia and Slovenia:': 'Hrvatska i Slovenija:',
  'Subotica ↔ Szeged, with selected connections to Budapest‑Nyugati.': 'Subotica ↔ Szeged, sa odabranim vezama do Budapest‑Nyugati.',
  'selected Belgrade ↔ Bar services.': 'odabrani polasci na pravcu Beograd ↔ Bar.',
  'selected domestic corridors, plus seasonal Sarajevo ↔ Ploče (Croatia).': 'odabrani domaći pravci i sezonska linija Sarajevo ↔ Ploče (Hrvatska).',
  'selected Zagreb GK ↔ Ljubljana trains (13 Dec 2026–14 Mar 2027).': 'odabrani polasci Zagreb GK ↔ Ljubljana (13. 12. 2026 – 14. 3. 2027).',
  'Coverage is partial and depends on the date. Check with the train operator before travel.': 'Nisu obuhvaćeni svi vozovi; podaci zavise od datuma. Proverite red vožnje kod prevoznika pre putovanja.',
  'From': 'Polazna stanica',
  'To': 'Odredišna stanica',
  'Swap origin and destination': 'Zameni polaznu i odredišnu stanicu',
  'Journey date': 'Datum putovanja',
  'Journey date shortcuts': 'Brzi izbor datuma putovanja',
  'Today': 'Danas',
  'Tomorrow': 'Sutra',
  'Next available': 'Sledeći datum',
  'Fastest': 'Najbrža veza',
  'All valid routes': 'Sve dostupne veze',
  'Exhaustive search': 'Detaljna pretraga',
  'Find trains': 'Pronađi vozove',
  'Choose two stations to find direct trains or transfer journeys.': 'Izaberite dve stanice za direktne vozove ili putovanja sa presedanjem.',
  'Choose two stations and select Find trains.': 'Izaberite dve stanice i pritisnite „Pronađi vozove”.',
  'Choose two different stations.': 'Izaberite dve različite stanice.',
  'Explore Serbia': 'Istraži Srbiju',
  'Where can I go by train?': 'Kuda mogu vozom?',
  'A short list of cities worth visiting, checked against the timetable for your date.': 'Predlozi gradova za posetu na osnovu reda vožnje za izabrani datum.',
  'City discovery filters': 'Filteri za izbor gradova',
  'Starting city': 'Polazni grad',
  'Travel date': 'Datum putovanja',
  'Transfer limit': 'Najviše presedanja',
  'Travel time': 'Trajanje putovanja',
  'Direct only': 'Samo direktno',
  'Max 1 transfer': 'Najviše 1 presedanje',
  'Max 2 transfers': 'Najviše 2 presedanja',
  '2 hours': '2 sata',
  '4 hours': '4 sata',
  '8 hours': '8 sati',
  '12 hours': '12 sati',
  'Find places to visit': 'Pronađi odredišta',
  'Choose a city and date to see a short list of places worth visiting.': 'Izaberite grad i datum za prikaz predloga za posetu.',
  'Choose a city and a valid date.': 'Izaberite grad i važeći datum.',
  'Checking timetables…': 'Provera reda vožnje…',
  'Checking connections to selected cities…': 'Provera veza do izabranih gradova…',
  'No available timetable results': 'Nema rezultata u dostupnom redu vožnje',
  'No places in this shortlist matched': 'Nijedno od predloženih odredišta ne odgovara uslovima',
  'One-way scheduled journeys. Transfer waits are included; time to and from stations is not.': 'Planirana putovanja u jednom smeru. Uračunato je čekanje na presedanje, ali ne i put do stanice i od nje.',
  'Try a different date, a longer journey, or more transfers.': 'Pokušajte sa drugim datumom, dužim putovanjem ili većim brojem presedanja.',
  'A missing result can also mean incomplete timetable coverage.': 'Ako nema rezultata, moguće je da podaci o redu vožnje nisu potpuni.',
  'Map markers show the railway stations for the selected city trips.': 'Oznake na mapi prikazuju stanice za odabrana putovanja.',
  'Timetable search could not finish. Try again.': 'Pretraga reda vožnje nije završena. Pokušajte ponovo.',
  'See trains': 'Prikaži vozove',
  'Kalemegdan fortress and the Sava–Danube confluence.': 'Kalemegdan i ušće Save u Dunav.',
  'Petrovaradin Fortress, the Danube and the old town.': 'Petrovaradinska tvrđava, Dunav i stari grad.',
  'Niš Fortress and the Mediana archaeological site.': 'Niška tvrđava i arheološko nalazište Medijana.',
  'Art Nouveau architecture and the historic City Hall.': 'Arhitektura secesije i istorijska Gradska kuća.',
  'A walkable historic centre, wineries and Danube views.': 'Istorijsko jezgro za šetnju, vinarije i pogled na Dunav.',
  'The old Tešnjar bazaar and the Gradac river valley.': 'Stara čaršija Tešnjar i dolina reke Gradac.',
  'The Old Town fortress above the Đetinja Gorge.': 'Tvrđava Stari grad iznad klisure Đetinje.',
  'Vršac Tower and views over Banat.': 'Vršačka kula i pogled na Banat.',
  'Journey found': 'Putovanje pronađeno',
  'Fastest route': 'Najbrža veza',
  'Direct': 'Direktno',
  'Transfers': 'Presedanja',
  'Train numbers': 'Brojevi vozova',
  'Wait unknown': 'Vreme čekanja nije poznato',
  'time unknown': 'vreme nije poznato',
  'number not listed': 'broj nije naveden',
  'Short connection. Check with the operator before travel.': 'Kratko vreme za presedanje. Proverite vezu kod prevoznika pre putovanja.',
  'arrivals': 'dolasci',
  'Operator timetable checked': 'Provereno kod prevoznika',
  'Partly checked': 'Delimično provereno',
  'Planned · not operator-confirmed': 'Planirano · prevoznik nije potvrdio',
  'Saved data · not checked': 'Učitani podaci · nisu provereni',
  'Not verified': 'Nije provereno',
  'How to read these labels': 'Kako čitati ove oznake',
  'Compared with a published operator schedule for the relevant date.': 'Upoređeno sa objavljenim redom vožnje prevoznika za taj datum.',
  'At least one train comes from the': 'Najmanje jedan voz je preuzet iz dokumenta',
  'railway infrastructure timetable': 'red vožnje upravljača železničke infrastrukture',
  '. Check the times and operating days with Srbija Voz before travelling.': '. Proverite vreme i dane saobraćanja kod Srbija Voza pre putovanja.',
  'Some legs were checked; use the label next to each train.': 'Neke deonice su proverene. Pogledajte oznaku za svaki voz.',
  'From the imported timetable, not rechecked against the operator.': 'Podaci iz učitanog reda vožnje nisu ponovo provereni kod prevoznika.',
  'The source or operating dates have not been verified for this trip.': 'Izvor ili dani saobraćanja za ovo putovanje nisu provereni.',
  'Timetable files are not automatically published. No live delay or cancellation data. Check with the operator before you travel.': 'Datoteke reda vožnje ne objavljuju se automatski. Nema podataka o kašnjenjima i otkazivanjima uživo. Pre polaska proverite informacije kod prevoznika.',
  'No matching timetable data for this route and date. That does not mean trains are cancelled.': 'Nema odgovarajućih podataka za ovu relaciju i datum. To ne znači da su vozovi otkazani.',
  'Selected Serbian routes only. The new times come from the railway infrastructure timetable and are not yet confirmed by': 'Samo odabrani pravci u Srbiji. Nova vremena iz reda vožnje upravljača infrastrukture još nije potvrdio',
  'The main timetable could not be loaded. Check with the operator.': 'Osnovni red vožnje nije učitan. Proverite polaske kod prevoznika.',
  'The main timetable only runs through': 'Osnovni red vožnje važi samo do',
  '. Some operator schedules are separate. Missing results do not mean trains are cancelled.': '. Neki prevoznici imaju poseban red vožnje. Ako nema rezultata, to ne znači da su vozovi otkazani.',
  'Novi Beograd is closed to passengers from 9 September through 31 December 2026. Select an available station such as Beograd centar or check Tošin bunar with the operator.': 'Stanica Novi Beograd je zatvorena za putnike od 9. septembra do 31. decembra 2026. Izaberite dostupnu stanicu, na primer Beograd centar, ili proverite polaske sa stajališta Tošin bunar kod prevoznika.',
  'Srbija Voz notice': 'Obaveštenje Srbija Voza',
  'Searching…': 'Pretraga…',
  'Searching routes...': 'Pretraga veza…',
  'Checking timetable...': 'Provera reda vožnje…',
  'Please wait...': 'Sačekajte…',
  'We could not find a route quickly enough.': 'Nismo uspeli da pronađemo vezu u predviđenom vremenu.',
  'Try another date, nearby stations, or a broader search.': 'Pokušajte sa drugim datumom, obližnjim stanicama ili širom pretragom.',
  'Try another date or nearby stations.': 'Pokušajte sa drugim datumom ili obližnjim stanicama.',
  'Showing the best journeys found so far.': 'Prikazane su najbolje veze pronađene do sada.',
  'Scheduled times only; no live updates.': 'Prikazano je planirano vreme, bez podataka uživo.',
  'Countries:': 'Države:',
  'Selected date:': 'Izabrani datum:',
  'Trains in loaded timetable:': 'Vozovi u učitanom redu vožnje:',
  'Nearest available service dates:': 'Najbliži datumi u učitanom redu vožnje:',
  'none found in the loaded calendar': 'nema ih u učitanom kalendaru',
  'Search details': 'Detalji pretrage',
  'Stops checked:': 'Proverena stajališta:',
  'Routes found:': 'Pronađene veze:',
  'Possible next trains:': 'Mogući sledeći vozovi:',
  'Stations in search:': 'Stanice u pretrazi:',
  'Search limited:': 'Ograničenje pretrage:',
  'Time limit reached:': 'Isteklo vreme za pretragu:',
  'no': 'ne',
  'yes': 'da',
  'timeout': 'vremensko ograničenje',
  'queue-size': 'ograničenje reda čekanja',
  'state-limit': 'ograničenje broja proverenih opcija',
  'No countries selected': 'Nijedna država nije izabrana',
  'Serbia': 'Srbija', 'Hungary': 'Mađarska', 'Croatia': 'Hrvatska',
  'Montenegro': 'Crna Gora', 'Bosnia and Herzegovina': 'Bosna i Hercegovina',
  'Slovenia': 'Slovenija', 'North Macedonia': 'Severna Makedonija',
  'SERBIA': 'SRBIJA', 'HUNGARY': 'MAĐARSKA', 'CROATIA': 'HRVATSKA', 'SLOVENIA': 'SLOVENIJA',
  'BOSNIA AND': 'BOSNA I', 'HERZEGOVINA': 'HERCEGOVINA', 'MONTENEGRO': 'CRNA GORA',
  'Adriatic Sea': 'Jadransko more', '↑ N': '↑ S',
  'Not in the current Journey Planner coverage.': 'Ova stanica trenutno nije obuhvaćena planerom putovanja.',
  'Type a station': 'Unesite naziv stanice',
  'Type a city': 'Unesite naziv grada',
  'No matching stations': 'Nema stanica koje odgovaraju pretrazi',
  'Use the arrow keys to browse, then select a suggestion.': 'Koristite strelice za pregled, pa izaberite predlog.',
  'Select a route or station to build your railway atlas profile.': 'Izaberite pravac ili stanicu za pregled železničkog atlasa.',
  'Journey highlighted. Select an option for alternate itineraries, or select an individual service card for its full stop list.': 'Putovanje je označeno. Izaberite drugu vezu ili karticu voza za spisak svih stajališta.',
  'Station profile': 'Podaci o stanici',
  'Station photo': 'Fotografija stanice',
  'Station photo placeholder': 'Mesto za fotografiju stanice',
  'Country': 'Država',
  'Role': 'Uloga',
  'Services': 'Polasci',
  'Direct destinations': 'Direktna odredišta',
  'Connected corridors': 'Povezani pravci',
  'Transfer importance': 'Značaj za presedanje',
  'Station exploration actions': 'Opcije pregleda stanice',
  'Show direct destinations': 'Prikaži direktna odredišta',
  'Show destinations with 1 transfer': 'Prikaži odredišta sa 1 presedanjem',
  'Show destinations with 2 transfers': 'Prikaži odredišta sa 2 presedanja',
  'Show reachability by time': 'Prikaži odredišta prema trajanju putovanja',
  'Next departures': 'Sledeći polasci',
  'Trains through this station': 'Vozovi kroz ovu stanicu',
  'Transfer routes': 'Veze sa presedanjem',
  'Transfers on route:': 'Presedanja na pravcu:',
  'No departures available right now.': 'Trenutno nema dostupnih polazaka.',
  'No trains available for this station.': 'Nema dostupnih vozova za ovu stanicu.',
  'No direct destinations available.': 'Nema direktnih odredišta.',
  'No transfer routes found.': 'Nisu pronađene veze sa presedanjem.',
  'No corridors mapped for this station.': 'Za ovu stanicu nema ucrtanih pravaca.',
  'None shown on schematic': 'Nije prikazano na šemi',
  'Use this stop list to understand where the train runs and where transfers may be possible.': 'Spisak stajališta prikazuje kuda voz saobraća i gde je moguće presedanje.',
}));
const weekdays = {
  Monday:'ponedeljak', Tuesday:'utorak', Wednesday:'sreda', Thursday:'četvrtak',
  Friday:'petak', Saturday:'subota', Sunday:'nedelja'
};
const countForm = (n, one, few, many) => {
  const whole = +n;
  const digit = whole % 10;
  const teens = whole % 100 >= 11 && whole % 100 <= 14;
  return [n, !teens && digit === 1 ? one : !teens && digit >= 2 && digit <= 4 ? few : many].join(' ');
};
const transfers = (n) => countForm(n, 'presedanje', 'presedanja', 'presedanja');
const days = (n) => countForm(n, 'dan', 'dana', 'dana');
const hours = (n) => countForm(n, 'sat', 'sata', 'sati');
const displayDate = (value) => {
  const [year, month, day] = value.split('-');
  return [Number(day), Number(month), year].join('. ') + '.';
};
const weekdayDate = (val) => val.replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{4}-\d{2}-\d{2})\b/g,
  (_, weekday, date) => weekdays[weekday] + ', ' + displayDate(date));
const duration = (text) => text.replace(/\b(\d+)h\s*(\d+)m\b/g, (_, h, m) => (h === '0' ? '' : hours(h) + ' ') + m + ' min');
const countryList = (val) => val.split(', ').map(s => literal.get(s) || s).join(', ');

function translatedPhrase(text) {
  if (literal.has(text)) return literal.get(text);
  let m;
  if ((m = /^Alternative route (\d+)$/.exec(text))) return 'Alternativna veza ' + m[1];
  if ((m = /^Open station (.+)$/.exec(text))) return 'Otvori stanicu ' + m[1];
  if ((m = /^From (.+)$/.exec(text))) return 'Polazak iz: ' + m[1];
  if ((m = /^Start: (.+)$/.exec(text))) return 'Polazak: ' + m[1];
  if ((m = /^(Base|Main) timetable through (.+?)\. (.+)$/.exec(text))) {
    const extra = /^Selected Serbian routes have provisional times through (\d{4}-\d{2}-\d{2})\.$/.exec(m[3]);
    const suffix = extra ? 'Odabrani pravci u Srbiji imaju privremeni red vožnje do ' + displayDate(extra[1])
      : m[3] === 'Some routes use separate dates.' ? 'Neki pravci imaju drugačije datume važenja.' : m[3];
    return 'Osnovni red vožnje važi do ' + weekdayDate(m[2]).replace(/\.?$/, '. ') + suffix;
  }
  if ((m = /^(.+?) · (cross-border trains included|domestic trains only)$/.exec(text))) {
    return countryList(m[1]) + ' · ' + (m[2].startsWith('cross-') ? 'uključeni međunarodni vozovi' : 'samo domaći vozovi');
  }
  if ((m = /^Change at (.+?) · (.+)$/.exec(text))) {
    const wait = m[2] === 'Wait unknown' ? translatedPhrase(m[2]) : 'čekanje: ' + duration(m[2].replace(/ wait$/, ''));
    return 'Presedanje: ' + m[1] + ' · ' + wait;
  }
  if ((m = /^Train (.+)$/.exec(text))) return 'Voz ' + (literal.get(m[1]) || m[1]);
  if ((m = /^(arrival →|departure · Train)\s*(.*)$/.exec(text))) return (m[1].startsWith('arrival') ? 'dolazak →' : 'polazak · Voz') + (m[2] ? ' ' + (literal.get(m[2]) || m[2]) : '');
  if ((m = /^\+(\d+) days?$/.exec(text))) return '+' + days(m[1]);
  if ((m = /^(\d+) transfers?$/.exec(text))) return transfers(m[1]);
  if ((m = /^(\d+h\s*\d+m) · (Direct|\d+ transfers?)$/.exec(text))) return duration(m[1]) + ' · ' + translatedPhrase(m[2]);
  if ((m = /^(.+?) · (\d+) places? found within (.+)$/.exec(text))) return weekdayDate(m[1]) + ' · ' + countForm(m[2], 'odredište', 'odredišta', 'odredišta') + ' u okviru ' + duration(m[3]);
  if ((m = /^(.+?) · (No available timetable results|No places in this shortlist matched)$/.exec(text))) return weekdayDate(m[1]) + ' · ' + translatedPhrase(m[2]);
  if ((m = /^(Stops checked|Routes found|Possible next trains): (\d+)$/.exec(text))) return literal.get(m[1]+':') + ' ' + m[2];
  if (/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), \d{4}-\d{2}-\d{2}$/.test(text)) return weekdayDate(text);
  if (/^\d+h\s*\d+m$/.test(text)) return duration(text);
  if (/^\d{2}:\d{2}(?: \+\d+d)? → \d{2}:\d{2}(?: \+\d+d)?$/.test(text)) return text.replace(/\+(\d+)d/g, (_, n) => '+' + days(n));
  return text;
}

export const getLanguage = () => activeLanguage;
export const t = (english, language = activeLanguage) => {
  if (language !== 'sr-Latn' || typeof english !== 'string') return english;
  return english.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, phrase, after) => before + translatedPhrase(phrase) + after);
};

const sourceTexts = new WeakMap();
const sourceAttributes = new WeakMap();
let observer, languageButtons;
const ignoredText = 'script, style, textarea, option:is(#from-station *, #to-station *, #explore-station *), #map-station-name, .timeline-stop strong, .network-station text, .network-station title, .itinerary-label text, .explore-card-heading h4, [data-station-value]';
const translateText = (node) => {
  if (!node.parentElement || node.parentElement.closest(ignoredText)) return;
  const current = node.data;
  const previous = sourceTexts.get(node);
  const original = previous?.applied === current ? previous.original : current;
  const applied = t(original);
  // Remember English even while translated, so live UI can toggle back without refetching.
  if (previous || applied !== original) sourceTexts.set(node, { original, applied });
  if (applied !== current) node.data = applied;
};
const translateAttribute = (element, name) => {
  const current = element.getAttribute(name);
  const states = sourceAttributes.get(element);
  if (current === null) { states?.delete(name); return; }
  if (name === 'label' && element.localName !== 'optgroup') return;
  const previous = states?.get(name);
  const original = previous?.applied === current ? previous.original : current;
  const applied = t(original);
  if (previous || applied !== original) {
    const map = states || new Map();
    map.set(name, { original, applied });
    if (!states) sourceAttributes.set(element, map);
  }
  if (applied !== current) element.setAttribute(name, applied);
};

const translateTree = (start) => {
  if (start.nodeType === 3) { translateText(start); return; }
  if (start.nodeType !== 1) return;
  const walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node = start;
  do {
    if (node.nodeType === 3) translateText(node);
    else for (const a of attributes) if (node.hasAttribute(a)) translateAttribute(node, a);
  } while ((node = walker.nextNode()));
};

export function setLanguage(language) {
  if (!languages.has(language)) return false;
  activeLanguage = language;
  try { globalThis.localStorage?.setItem(preference, language); } catch { /* Optional. */ }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
    for (const button of languageButtons || []) button.setAttribute('aria-pressed', String(button.lang === language));
    if (document.body) translateTree(document.body);
  }
  return true;
}

function installLocale() {
  const hero = document.querySelector('.hero-copy');
  if (!hero || document.querySelector('#language-toggle')) return;
  const group = document.createElement('div');
  group.id = 'language-toggle';
  group.className = 'language-toggle';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Language');
  languageButtons = [['en', 'EN', 'English'], ['sr-Latn', 'SR', 'Srpski']].map(([lang, short, name]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = lang;
    button.textContent = short;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => setLanguage(lang));
    group.append(button);
    return button;
  });
  const kicker = hero.querySelector('.kicker');
  const row = document.createElement('div');
  row.className = 'language-header-row';
  if (kicker) {
    kicker.before(row);
    row.append(kicker);
  } else hero.prepend(row);
  row.append(group);
  // Observed writes are idempotent; storing values/attributes never triggers
  // the planner's change/input handlers or touches anything a visitor typed.
  observer = new MutationObserver((updates) => {
    for (const update of updates) {
      if (update.type === 'characterData') translateText(update.target);
      if (update.type === 'attributes') translateAttribute(update.target, update.attributeName);
      if (update.type === 'childList') for (const node of update.addedNodes) if (node.isConnected) translateTree(node);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attributes });
  setLanguage(activeLanguage);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installLocale, { once: true });
  else installLocale();
}
