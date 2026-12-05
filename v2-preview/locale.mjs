// Keep trip/station values and source timetables unchanged. This module localizes
// only displayed text; the planner continues to render its English source copy.
const preference = 'jugorail.language';
const languages = new Set(['en', 'sr-Latn']);
const attributes = ['aria-label', 'aria-description', 'placeholder', 'title', 'label', 'alt'];
let activeLanguage = 'en';
try {
  const saved = globalThis.localStorage?.getItem(preference);
  if (languages.has(saved)) activeLanguage = saved;
} catch { /* Disabled storage leaves the choice live for this visit. */ }

const literal = new Map(Object.entries({
  'Language': 'Jezik',
  "Coverage & plans": "Pokrivenost i planovi",
  "Coverage & plans | JugoRail": "Pokrivenost i planovi | JugoRail",
  "Available now": "Dostupno sada",
  "Next steps": "Sledeći koraci",
  "A rail planner centred on Serbia, with selected routes in the Balkans and short links across neighbouring borders. Search by date to see what is available.": "Planer putovanja vozom sa fokusom na Srbiju, odabranim linijama na Balkanu i kratkim vezama preko susednih granica. Izaberite datum da biste videli dostupne polaske.",
  "Back to planner": "Nazad na planer",
  "Rail notices and sources": "Železnička obaveštenja i izvori",
  "Skip to coverage and plans": "Pređi na pokrivenost i planove",
  "Kosovo region": "Region Kosova",
  "Prishtinë ↔ Pejë has local passenger trains. Trainkos marks the Skopje route out of service. This is a separate corridor, not a connection from the Serbian network, and is not yet in our search.": "Na liniji Priština ↔ Peć saobraćaju lokalni putnički vozovi. Trainkos navodi da linija do Skoplja nije u saobraćaju. Ova odvojena linija nije povezana sa mrežom u Srbiji i još nije dostupna u našoj pretrazi.",
  "Serbia": "Srbija",
  "Route search, a rail map and same-day trips. Coverage varies by date. After 12 December, selected corridors still use provisional times.": "Pretraga putovanja, mapa i povratak istog dana. Pokrivenost zavisi od datuma. Posle 12. decembra pojedine linije još imaju nepotvrđene polaske.",
  "Cross-border search": "Pretraga međunarodnih linija",
  "Subotica ↔ Szeged and Belgrade ↔ Bar on dates with loaded timetables. A separate Zagreb ↔ Ljubljana test corridor is not linked to the Serbian network.": "Subotica ↔ Segedin i Beograd ↔ Bar za datume sa učitanim redom vožnje. Odvojena probna linija Zagreb ↔ Ljubljana nije povezana sa mrežom u Srbiji.",
  "Serbia: confirmed schedules first": "Srbija: prvo potvrđeni redovi vožnje",
  "Replace provisional times with verified passenger timetables as they are published.": "Zameniti nepotvrđene polaske proverenim putničkim redom vožnje čim bude objavljen.",
  "Montenegro: local network": "Crna Gora: lokalna mreža",
  "Add Bar–Podgorica–Bijelo Polje and Podgorica–Nikšić once we have current data we can publish.": "Dodati Bar–Podgorica–Bijelo Polje i Podgorica–Nikšić kada budemo imali ažurne podatke koje možemo da objavimo.",
  "Bosnia and Herzegovina: Zvornik Novi": "Bosna i Hercegovina: Zvornik Novi",
  "Add the announced Belgrade link after checking both directions. Sarajevo–Mostar–Ploče is a separate corridor, not an onward rail connection from Zvornik.": "Dodati najavljenu vezu sa Beogradom nakon provere oba smera. Sarajevo–Mostar–Ploče je zasebna linija, bez železničke veze iz Zvornika.",
  "Trainkos timetable": "Red vožnje Trainkos",
  "More about JugoRail": "Više o sajtu JugoRail",
  "Rail updates": "Železničke vesti",
  "Rail updates | JugoRail": "Železničke vesti | JugoRail",
  "Last reviewed:": "Poslednja provera:",
  "Service changes and new rail links, checked against operator or public authority notices. Updated by hand, not a live disruption feed.": "Izmene u saobraćaju i nove železničke veze prema obaveštenjima prevoznika ili nadležnih organa. Stranica se ažurira ručno, bez podataka uživo.",
  "Timetables and service changes": "Redovi vožnje i izmene u saobraćaju",
  "New and proposed links": "Nove i najavljene veze",
  "Source": "Izvor",
  "Skip to rail updates": "Pređi na železničke vesti",
  "Coverage notice": "Napomena o pokrivenosti",
  "Serbia: timetable change on 13 December": "Srbija: promena reda vožnje 13. decembra",
  "The published 2025/26 passenger timetable runs through 12 December. On JugoRail, selected routes have provisional times from 13 December to 28 February; this is not full network coverage.": "Objavljeni putnički red vožnje za 2025/26. važi do 12. decembra. Na sajtu JugoRail pojedine linije imaju nepotvrđene polaske od 13. decembra do 28. februara. Podaci ne pokrivaju celu mrežu.",
  "Station change": "Izmena na stanici",
  "Novi Beograd: no passenger boarding or alighting through 31 December": "Novi Beograd: bez ulaska i izlaska putnika do 31. decembra",
  "Srbija Voz lists Tošin bunar as the alternative stop. Check where your specific train calls before you travel.": "Srbija Voz navodi Tošin bunar kao zamensko stajalište. Pre putovanja proverite na kojim stanicama staje vaš voz.",
  "Montenegro: Belgrade–Bar and domestic trains": "Crna Gora: Beograd–Bar i domaći vozovi",
  "The night train is in JugoRail on dates with loaded data. For local trains on Bar–Podgorica–Bijelo Polje and Podgorica–Nikšić, use ŽPCG. The local network is not yet in our search.": "Noćni voz je dostupan u pretrazi za datume za koje su učitani podaci. Za lokalne vozove na linijama Bar–Podgorica–Bijelo Polje i Podgorica–Nikšić proverite ŽPCG. Domaća mreža još nije u našoj pretrazi.",
  "Scheduled": "U redu vožnje",
  "Subotica–Szeged stays in the timetable": "Subotica–Segedin ostaje u redu vožnje",
  "MÁV lists the cross-border service in its timetable from 13 December. Coverage in JugoRail ends in Szeged; book onward travel separately.": "MÁV navodi ovu međunarodnu liniju u redu vožnje od 13. decembra. JugoRail pokriva putovanje do Segedina; nastavak putovanja planirajte odvojeno.",
  "Announced": "Najavljeno",
  "Belgrade–Zvornik Novi: announced for 13 December": "Beograd–Zvornik Novi: početak najavljen za 13. decembar",
  "The terminal in Bosnia and Herzegovina is Zvornik Novi in Karakaj, not the Serbian station named Zvornik. The new service is not yet in JugoRail search.": "Krajnja stanica u Bosni i Hercegovini je Zvornik Novi u Karakaju, a ne stanica Zvornik u Srbiji. Nova linija još nije u pretrazi na sajtu JugoRail.",
  "Dates not confirmed": "Datumi nisu potvrđeni",
  "Sarajevo–Mostar–Ploče is a separate cross-border route": "Sarajevo–Mostar–Ploče je zasebna međunarodna linija",
  "HŽPP lists autumn weekend trains through Mostar. Dates after the December timetable change are not confirmed here. There is no through rail connection from Zvornik Novi to this service.": "HŽPP navodi jesenje polaske vikendom preko Mostara. Datumi nakon decembarske promene reda vožnje nisu potvrđeni. Iz Zvornika Novog nema železničke veze do ove linije.",
  "Planned": "U planu",
  "Bosnia and Herzegovina–Croatia: proposed link via Volinja": "Bosna i Hercegovina–Hrvatska: najavljena veza preko Volinje",
  "The railway operator expects a border link towards Volinja from February 2027. This is a separate project; no dated passenger timetable or through trip from Belgrade is confirmed here.": "Prevoznik očekuje pograničnu vezu prema Volinji od februara 2027. To je zaseban projekat. Nisu potvrđeni red vožnje sa datumima niti putovanje od Beograda u okviru te veze.",
  "Two decks · Switzerland": "Dva nivoa · Švajcarska",
  "Single-deck CRRC Tiger in Serbian Soko livery": "Jednospratni CRRC Tiger u bojama voza Soko",
  "One deck · China": "Jedan nivo · Kina",
  "A Russian-built two-car diesel train for regional services. It can run on lines without overhead wires.": "Dvočlani dizel-motorni voz ruske proizvodnje za regionalne linije. Može da saobraća na prugama bez kontaktne mreže.",
  "Serbian regional lines": "Regionalne linije u Srbiji",
  "Šabac ↔ Ruma is a documented example, not a current assignment.": "Šabac ↔ Ruma je zabeležen primer, ne i potvrda trenutnog rasporeda garnitura.",
  "Vehicle register": "Registar vozila",
  "Serbian Railways class 711 diesel train on the Šabac–Ruma line": "Dizel-motorni voz serije 711 Železnica Srbije na liniji Šabac–Ruma",
  "Archive photo from the Šabac–Ruma line, 2013.": "Arhivska fotografija sa linije Šabac–Ruma iz 2013. godine.",
  "A Spanish-built electric train for local services in Montenegro. The operator also uses other trains on these routes.": "Elektromotorni voz španske proizvodnje za lokalne linije u Crnoj Gori. Na tim linijama prevoznik koristi i druge garniture.",
  "Examples from the 2024/25 fleet plan": "Primeri iz plana korišćenja vozila za 2024/25.",
  "Podgorica ↔ Nikšić and Bar ↔ Bijelo Polje.": "Podgorica ↔ Nikšić i Bar ↔ Bijelo Polje.",
  "ŽPCG fleet plan": "Plan korišćenja vozila ŽPCG",
  "ŽPCG CAF Civity electric train at Aerodrom station near Podgorica": "Elektromotorni voz CAF Civity prevoznika ŽPCG na stajalištu Aerodrom kod Podgorice",
  "Pictured at Aerodrom near Podgorica, 2024.": "Fotografisano na stajalištu Aerodrom kod Podgorice 2024. godine.",
  "Train guide": "Vrste vozova",
  "Train guide | JugoRail": "Vrste vozova | JugoRail",
  "What you can expect on selected services. Trainsets and coaches can change; a photo is not a guarantee for a particular departure.": "Šta možete očekivati na pojedinim linijama. Garniture i vagoni mogu da se promene; fotografija nije garancija za određeni polazak.",
  "Operator information": "Informacije prevoznika",
  "Where you may find it": "Gde saobraća",
  "Photo": "Fotografija",
  "Resized for this guide.": "Fotografija je umanjena za ovaj vodič.",
  "Skip to train guide": "Pređi na vodič kroz vrste vozova",
  "Double-deck Soko Stadler KISS at a platform": "Dvospratni Soko Stadler KISS na peronu",
  "Pictured: the double-deck Stadler KISS.": "Na fotografiji: dvospratni Stadler KISS.",
  "Soko is the name of the fast service, not a single train model. It uses double-deck Stadler KISS and single-deck CRRC Tiger sets. Check the specific departure for stops and reservations.": "Soko je naziv brze linije, a ne samo jednog modela voza. Saobraćaju dvospratni Stadler KISS i jednospratni CRRC Tiger. Proverite stanice i rezervaciju za konkretan polazak.",
  "Beograd Centar ↔ Subotica (Soko departures).": "Beograd Centar ↔ Subotica (polasci voza Soko).",
  "Valjevo service notes": "Napomene za liniju do Valjeva",
  "Srbija Voz Stadler FLIRT at Tošin bunar": "Srbija Voz Stadler FLIRT na stajalištu Tošin bunar",
  "Pictured: a Stadler FLIRT (413/417).": "Na fotografiji: Stadler FLIRT (413/417).",
  "Regional services use different trains. The pictured electric FLIRT is one example, not what you will find on every Regio departure.": "Na regionalnim linijama saobraćaju različite garniture. Električni FLIRT sa fotografije je samo jedan primer; ne saobraća na svakom Regio polasku.",
  "Selected Zemun ↔ Valjevo (Regio Express) and Niš ↔ Leskovac departures.": "Pojedini polasci Zemun ↔ Valjevo (Regio Express) i Niš ↔ Leskovac.",
  "Carriages of the Bar to Belgrade night train at Topčider in 2019": "Vagoni noćnog voza Bar–Beograd na stanici Topčider 2019. godine",
  "Archive photo, 2019. The train no longer departs from Topčider.": "Arhivska fotografija iz 2019. Voz više ne polazi sa stanice Topčider.",
  "The overnight train runs via Podgorica. Seats, couchettes and sleeping-car berths are different booking options. Check availability for your date.": "Noćni voz saobraća preko Podgorice. Sedište, ležaj u kušetu i postelja u spavaćim kolima različite su opcije pri kupovini. Proverite šta je dostupno za vaš datum.",
  'Subotica ↔ Szeged.': 'Subotica ↔ Segedin.',
  'Belgrade ↔ Bar on dates with published data.': 'Beograd ↔ Bar za datume sa objavljenim redom vožnje.',
  'Belgrade ↔ Zvornik Novi (Karakaj) announced for 13 Dec 2026. Not yet searchable.': 'Linija Beograd ↔ Zvornik Novi (Karakaj) najavljena je za 13. 12. 2026. Još nije dostupna u pretrazi.',
  'Official announcement': 'Zvanična najava',
  'ŽPCG timetable': 'Red vožnje ŽPCG',

  'Copy route link': 'Kopiraj link za putovanje',
  'Route link': 'Link za putovanje',
  'Link copied.': 'Link je kopiran.',
  'Select and copy the link.': 'Označite i kopirajte link.',

  'Intermediate stops': 'Usputne stanice',
  'Past date. This timetable is for reference, not current travel.': 'Izabrani datum je prošao. Red vožnje je arhivski.',
  'seasonal Sarajevo ↔ Ploče (Croatia), when a dated timetable is available.': 'sezonski voz Sarajevo ↔ Ploče (Hrvatska), kada je dostupan red vožnje za izabrani datum.',

  'Part of the timetable could not be loaded. Available data is still shown.': 'Deo reda vožnje nije učitan. Prikazani su dostupni podaci.',
  'The timetable could not be loaded. Reload the page or check Srbija Voz.': 'Red vožnje nije učitan. Učitajte stranicu ponovo ili proverite polaske kod prevoznika Srbija Voz.',
  'Reload timetable': 'Učitaj ponovo',
  'Stations and dates require JavaScript.': 'Za izbor stanice i datuma potreban je JavaScript.',
  'Show on map': 'Prikaži na mapi',
  'Stops and sources': 'Stajališta i izvori',
  'Timetable source': 'Izvor reda vožnje',
  'Source link not recorded.': 'Veza do izvora nije navedena.',
  'Open source': 'Otvori izvor',
  'Listed dates': 'Datumi važenja',
  'Validity dates not recorded.': 'Datumi važenja nisu navedeni.',
  'Checked on': 'Datum provere',
  'Check date not recorded.': 'Datum provere nije naveden.',
  'Search timed out.': 'Isteklo je vreme za pretragu.',
  'Search stopped before finishing.': 'Pretraga je prekinuta.',
  'Timetable unavailable for this date.': 'Red vožnje za ovaj datum nije dostupan.',
  'No route found in the loaded timetable.': 'U dostupnom redu vožnje nema rezultata za ovu relaciju.',
  'Other trains may be missing from the data.': 'Moguće je da podaci ne obuhvataju sve vozove.',
  'The timetable could not be searched. Try again.': 'Pretraga reda vožnje nije uspela. Pokušajte ponovo.',
  'Search incomplete. Other routes may be available.': 'Pretraga nije završena. Moguće su i druge veze.',
  'Trip type': 'Vrsta putovanja',
  'One way': 'U jednom smeru',
  'Same-day return': 'Povratak istog dana',
  'Travel time each way': 'Trajanje po smeru',
  'Transfers each way': 'Presedanja po smeru',
  'Outbound and return details': 'Detalji polaska i povratka',
  'Outbound': 'Odlazak',
  'Return': 'Povratak',
  'Time between trains at the destination': 'Vreme između vozova na odredištu',
  'Latest return in loaded timetable': 'Najkasniji povratak u učitanom redu vožnje',
  'No same-day return found': 'Nema pronađenog povratka istog dana',
  'Return to your starting station before midnight. Limits apply each way and include transfer waits. Allow at least 30 minutes at the destination station; walking time is not included.': 'Povratak na polaznu stanicu pre ponoći. Ograničenja su po smeru i uključuju čekanje na presedanje. Najmanje 30 minuta na odredišnoj stanici; pešačenje nije uračunato.',
  'One-way trips. Transfer waits included.': 'Putovanja u jednom smeru, sa uračunatim čekanjem na presedanje.',
  'Try again or change the filters.': 'Pokušajte ponovo ili promenite uslove pretrage.',
  'Train planner': 'Planer putovanja vozom',
  'Explore by train': 'Odredišta',
  'Rail map': 'Mapa železnice',
  'Loading timetable…': 'Učitavanje reda vožnje…',
  'Selected cross-border trains': 'Odabrani međunarodni vozovi',
  'Skip to planner': 'Pređi na planer',
  'Timetable coverage': 'Dostupni redovi vožnje',
  'No live delay or cancellation data.': 'Nema podataka uživo o kašnjenjima i otkazivanjima.',
  'Serbia · passenger rail': 'Srbija · putnički vozovi',
  'Plan train journeys in Serbia.': 'Planer putovanja vozom po Srbiji.',
  'JugoRail tools': 'Navigacija',
  'Plan a trip': 'Planiraj putovanje',
  'Reachable from…': 'Odredišta',
  'Network': 'Mreža',
  'Rail at a glance': 'Pregled železničke mreže',
  'Map zoom controls': 'Uvećanje mape',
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
  'From here': 'Od ove stanice',
  'To here': 'Do ove stanice',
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
  'Operator timetable checked': 'Prema redu vožnje prevoznika',
  'Partly checked': 'Delimično provereno',
  'Planned · not operator-confirmed': 'Planirano · bez potvrde prevoznika',
  'Saved data · not checked': 'Uvezeni red vožnje · nije proveren',
  'Not verified': 'Nije provereno',
  'How to read these labels': 'Kako čitati ove oznake',
  'Compared with a published operator schedule for the relevant date.': 'Upoređeno sa objavljenim redom vožnje prevoznika za taj datum.',
  'At least one train comes from the': 'Najmanje je jedan polazak iz izvora:',
  'railway infrastructure timetable': 'red vožnje upravljača železničke infrastrukture',
  '. Check the times and operating days with Srbija Voz before travelling.': '. Pre putovanja proverite polaske kod prevoznika Srbija Voz.',
  'Some legs were checked; use the label next to each train.': 'Neke deonice su proverene. Pogledajte oznaku za svaki voz.',
  'From the imported timetable, not rechecked against the operator.': 'Podaci iz učitanog reda vožnje nisu ponovo provereni kod prevoznika.',
  'The source or operating dates have not been verified for this trip.': 'Izvor ili dani saobraćanja za ovo putovanje nisu provereni.',
  'Timetable files are not automatically published. No live delay or cancellation data. Check with the operator before you travel.': 'Datoteke reda vožnje ne objavljuju se automatski. Nema podataka o kašnjenjima i otkazivanjima uživo. Pre polaska proverite informacije kod prevoznika.',
  'No matching timetable data for this route and date. That does not mean trains are cancelled.': 'Nema podataka o polascima za ovu relaciju i datum. To ne znači da su vozovi otkazani.',
  'Selected Serbian routes only. The new times come from the railway infrastructure timetable and are not yet confirmed by': 'Samo odabrani pravci u Srbiji. Nova vremena iz reda vožnje upravljača infrastrukture još nije potvrdio',
  'The main timetable could not be loaded. Check with the operator.': 'Osnovni red vožnje nije učitan. Proverite polaske kod prevoznika.',
  'The main timetable only runs through': 'Osnovni red vožnje važi samo do',
  '. Some operator schedules are separate. Missing results do not mean trains are cancelled.': ' Neki prevoznici imaju poseban red vožnje. Ako nema rezultata, to ne znači da su vozovi otkazani.',
  'Novi Beograd is closed to passengers from 9 September through 31 December 2026. Select an available station such as Beograd centar or check Tošin bunar with the operator.': 'Stanica Novi Beograd je zatvorena za putnike od 9. septembra do 31. decembra 2026. Izaberite dostupnu stanicu, na primer Beograd centar, ili proverite polaske sa stajališta Tošin bunar kod prevoznika.',
  'Srbija Voz notice': 'Obaveštenje prevoznika Srbija Voz',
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
const formatIsoDates = (text) => text.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (_, date) => displayDate(date));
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
    const suffix = extra ? 'Za pojedine pravce u Srbiji postoje nepotvrđeni polasci do ' + displayDate(extra[1])
      : m[3] === 'Some routes use separate dates.' ? 'Neki pravci imaju drugačije datume važenja.' : m[3];
    return 'Osnovni red vožnje važi do ' + formatIsoDates(m[2].replace(/^\w+, /, '')).replace(/\.?$/, '. ') + suffix;
  }
  if ((m = /^(.+?) · (cross-border trains included|domestic trains only)$/.exec(text))) {
    return countryList(m[1]) + ' · ' + (m[2].startsWith('cross-') ? 'uključeni međunarodni vozovi' : 'samo domaći vozovi');
  }
  if ((m = /^Change at (.+?) · (.+)$/.exec(text))) {
    const wait = m[2] === 'Wait unknown' ? translatedPhrase(m[2]) : 'čekanje: ' + duration(m[2].replace(/ wait$/, ''));
    return 'Presedanje: ' + m[1] + ' · ' + wait;
  }
  if ((m = /^Train (.+)$/.exec(text))) return 'Voz ' + (literal.get(m[1]) || m[1]);
  if ((m = /^(?:(\d{2}:\d{2}|time unknown) )?arrival →(?: (\d{2}:\d{2}|time unknown))?$/.exec(text))) {
    return [m[1] && translatedPhrase(m[1]), 'dolazak →', m[2] && translatedPhrase(m[2])].filter(Boolean).join(' ');
  }
  if ((m = /^(?:(\d{2}:\d{2}|time unknown) )?departure · Train (.+)$/.exec(text))) {
    return (m[1] ? translatedPhrase(m[1]) + ' ' : '') + 'polazak · voz ' + (literal.get(m[2]) || m[2]);
  }
  if ((m = /^(.+?) · (\d+h\s*\d+m) · (Direct|\d+ transfers?)$/.exec(text))) {
    return m[1] + ' · ' + duration(m[2]) + ' · ' + translatedPhrase(m[3]);
  }
  if ((m = /^(arrival →|departure · Train)\s*(.*)$/.exec(text))) return (m[1].startsWith('arrival') ? 'dolazak →' : 'polazak · Voz') + (m[2] ? ' ' + (literal.get(m[2]) || m[2]) : '');
  if ((m = /^\+(\d+) days?$/.exec(text))) return '+' + days(m[1]);
  if ((m = /^(\d+) transfers?$/.exec(text))) return transfers(m[1]);
  if ((m = /^(\d+h\s*\d+m) · (Direct|\d+ transfers?)$/.exec(text))) return duration(m[1]) + ' · ' + translatedPhrase(m[2]);
  if ((m = /^(.+?) · (\d+) places? found within (.+)$/.exec(text))) return weekdayDate(m[1]) + ' · ' + countForm(m[2], 'odredište', 'odredišta', 'odredišta') + ' u okviru ' + duration(m[3]);
  if ((m = /^(.+?) · (Scheduled times only; no live updates\.)$/.exec(text))) return weekdayDate(m[1]) + ' · ' + translatedPhrase(m[2]);
  if ((m = /^(.+?) · (\d+) same-day trips?$/.exec(text))) return weekdayDate(m[1]) + ' · ' + countForm(m[2], 'povratno putovanje istog dana', 'povratna putovanja istog dana', 'povratnih putovanja istog dana');
  if ((m = /^(.+?) · (No available timetable results|No places in this shortlist matched|No same-day return found)$/.exec(text))) return weekdayDate(m[1]) + ' · ' + translatedPhrase(m[2]);
  if ((m = /^(Stops checked|Routes found|Possible next trains): (\d+)$/.exec(text))) return literal.get(m[1]+':') + ' ' + m[2];
  if (/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), \d{4}-\d{2}-\d{2}$/.test(text)) return weekdayDate(text);
  // Dates are presentation only. This path is never used for form values.
  if (/^\d{4}-\d{2}-\d{2}(?:(?:, | [–—-] |[–—])\d{4}-\d{2}-\d{2})*$/.test(text)) return formatIsoDates(text);
  // Timeline snippets are split by an inline day-offset badge when overnight.
  if ((m = /^(\d{2}:\d{2}|time unknown) arrival → (\d{2}:\d{2}|time unknown) departure · Train (.+)$/.exec(text))) {
    return translatedPhrase(m[1]) + ' dolazak → ' + translatedPhrase(m[2]) + ' polazak · voz ' + (literal.get(m[3]) || m[3]);
  }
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
    if (document.querySelector('#news-heading')) document.title = t('Coverage & plans | JugoRail', language);
    if (document.querySelector('#guide-heading')) document.title = t('Train guide | JugoRail', language);
    for (const button of languageButtons || []) button.setAttribute('aria-pressed', String(button.lang === language));
    if (document.body) translateTree(document.body);
  }
  return true;
}

function installLocale() {
  const hero = document.querySelector('[data-language-mount], .hero-copy');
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
