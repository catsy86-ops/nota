/**
 * Materiał działu „Nauka” — zebrany z materiałów G-HEAT: poradnika „Woda użytkowa”
 * (KAN-therm UltraLine, PERTAL²) oraz list kontrolnych instalacji wodnej i kanalizacji. Pytania quizu (`QUESTIONS`)
 * są z dokumentacji producenta na kan-therm.com/pl.
 * Treść jest statyczna; w localStorage ląduje tylko postęp (patrz `store.ts`).
 */

export type ModuleId = "woda" | "kan" | "wspolne";

export const MODULES: { id: ModuleId; label: string; source: string }[] = [
  { id: "woda", label: "Woda użytkowa", source: "Poradnik „Woda użytkowa” + lista kontrolna instalacji wodnej" },
  { id: "kan", label: "Kanalizacja", source: "Lista kontrolna instalacji kanalizacyjnej" },
  { id: "wspolne", label: "Wspólne", source: "Dokumentacja i zakończenie prac" },
];

export interface StudyTopic {
  id: string;
  module: ModuleId;
  title: string;
  /** Jedno zdanie: o co chodzi w temacie. */
  summary: string;
}

export const TOPICS: StudyTopic[] = [
  { id: "system", module: "woda", title: "System UltraLine i rura PERTAL²", summary: "Wielowarstwowa PE-RT/Al/PE-RT, 14–32 mm; kształtki bezoringowe, tuleje PVDF." },
  { id: "narzedzia", module: "woda", title: "Narzędzia KAN-therm", summary: "Nożyce do tworzyw, kielichownica z głowicami, praska z widelcami — tylko oryginalne." },
  { id: "laczenie", module: "woda", title: "Łączenie nasuwaną tuleją", summary: "Przytnij, nasuń tuleję, kielichuj, wsuń kształtkę, zaciśnij do kołnierza." },
  { id: "kielichowanie", module: "woda", title: "Kielichowanie i jego kontrola", summary: "Dwie fazy z obrotem o ok. 30°; pęknięcie lub niepełny obwód = odciąć i powtórzyć." },
  { id: "chlod", module: "woda", title: "Montaż w niskich temperaturach", summary: "Standardowo powyżej 0 °C; końcówkę ogrzewamy, ścianka maks. 90 °C, bez ognia." },
  { id: "mocowanie", module: "woda", title: "Haki i prowadzenie rur w posadzce", summary: "Zimna: haki 6 cm do podłoża; ciepła i cyrkulacja: haki 10 cm na styropianie." },
  { id: "trojniki", module: "woda", title: "Trójniki przy krzyżowaniu rur", summary: "Rozsunięte min. 30 cm, leżą na podłożu, rura krzyżująca idzie nad nimi." },
  { id: "wydluzanie", module: "woda", title: "Wydłużanie przy nagrzewaniu", summary: "PERTAL² pracuje minimalnie, ale na długich odcinkach zostaw rurze luz." },
  { id: "otulina", module: "woda", title: "Otulina i cyrkulacja c.w.u.", summary: "Otulina szczelna: docisnąć na styku i okleić taśmą, żeby piana nie weszła do środka." },
  { id: "proba-wody", module: "woda", title: "Płukanie i próba szczelności", summary: "Po montażu płukanie, potem próba przed zakryciem: wodą, 6 bar." },
  { id: "punkty", module: "woda", title: "Punkty wodne i wysokości", summary: "Wysokości startowe, popraw je według projektu: umywalka 58, zlew 48, pralka 58, wanna 75, prysznic 110, WC 130 cm." },
  { id: "podtynk", module: "woda", title: "Elementy podtynkowe", summary: "Pytamy przed wyznaczaniem punktów; przy zestawie podtynkowym punktu nie robimy." },
  { id: "piony", module: "kan", title: "Piony, rewizje i mocowania", summary: "Piony 110, rewizje w dostępnych miejscach, obejmy w rozstawach z kompensacją." },
  { id: "spadki", module: "kan", title: "Spadki kanalizacji", summary: "Ok. 2–3% zależnie od średnicy — inaczej zaleganie albo odrywanie wody." },
  { id: "uszczelki", module: "kan", title: "Kielichy, uszczelki i fazowanie", summary: "Rura cięta prostopadle i sfazowana, uszczelka ze smarem — inaczej się podwija." },
  { id: "napowietrzanie", module: "kan", title: "Napowietrzenie pionu", summary: "Wywiewka dachowa albo napowietrzacz; bez niego wyssane syfony i smród." },
  { id: "proba-kan", module: "kan", title: "Próba kanalizacji na zalanie", summary: "Napełnij wodą i sprawdź wszystkie złącza przed zakryciem; spisz protokół." },
  { id: "dokumentacja", module: "wspolne", title: "Zdjęcia i dokumentacja przed zakryciem", summary: "Trasy i punkty z miarą lub opisem — chroni przed przewierceniem rury." },
];

/** Nazwa tematu po id; `null` = temat spoza materiału (albo brak tematu). */
export const topicTitle = (id: string | null): string | null => TOPICS.find((t) => t.id === id)?.title ?? null;

export interface ChecklistItem {
  id: string;
  topic: string;
  text: string;
  /** Punkt krytyczny (⚠ w materiałach): tu najłatwiej o kosztowny błąd. */
  critical?: boolean;
  /** Trzy błędne zdania do pytania egzaminacyjnego (P4.3); bez nich punkt nie dociąga egzaminu. */
  wrong?: [string, string, string];
  /** Skutek pominięcia, jeśli materiał go podaje. */
  risk?: string;
}

export const CHECKLIST: ChecklistItem[] = [
  { id: "system-1", topic: "system", text: "Nasza rura to PERTAL² (PE-RT / Al / PE-RT) z wkładką aluminiową, zakres 14–32 mm — grupa UltraLine AL." },
  { id: "system-2", topic: "system", text: "Kształtki są bezoringowe: uszczelnia zaciśnięcie rury na króćcu, a tuleje PVDF są symetryczne." },
  { id: "narzedzia-1", topic: "narzedzia", text: "Tylko oryginalne narzędzia KAN-therm: nożyce do tworzyw, kielichownica z głowicami, praska z widelcami." },
  { id: "narzedzia-2", topic: "narzedzia", text: "Widelce zaciskowe mają osobny komplet na każdą średnicę; głowice dobieramy do rodzaju rury (AL/PE) i średnicy." },
  { id: "laczenie-1", topic: "laczenie", critical: true, text: "Tuleja nasunięta DO OPORU na każdym złączu — sprawdź wzrokowo z obu stron.", risk: "Pominięta lub niedosunięta tuleja = przeciek pod ciśnieniem i zalanie.", wrong: ["Tuleja wystarczy nasunięta do połowy, dociśnięcie robi zacisk.","Sprawdzać wystarczy z jednej strony, bo tuleja jest symetryczna i zawsze dosunięta.","Tuleję nasuwa się dopiero po zaciśnięciu złącza."] },
  { id: "laczenie-2", topic: "laczenie", text: "Gdy tuleja z jednej strony nie dolega, powtórz zacisk z zaciskarką obróconą o 180°." },
  { id: "laczenie-3", topic: "laczenie", text: "Rur UltraLine się nie fazuje; tnij prostopadle nożycami do tworzyw." },
  { id: "laczenie-4", topic: "laczenie", text: "Rurę ze zwoju obetnij o ok. 5 cm od końcówki (nie dotyczy sztang)." },
  { id: "kielich-1", topic: "kielichowanie", critical: true, text: "Kielichuj w dwóch fazach: pełny zakres, obrót o ok. 30°, ponownie pełny zakres.", risk: "Wadliwe kielichowanie = nieszczelne połączenie.", wrong: ["Kielichuj jednym pełnym ruchem bez obrotu, druga faza nie jest potrzebna.","Kielichuj w trzech fazach po 90°, bez powtórki pełnego zakresu.","Zakres kielichowania wystarczy zaznaczyć markerem, bez obrotu."] },
  { id: "kielich-2", topic: "kielichowanie", critical: true, text: "Pęknięcia lub rura nierozkielichowana na pełnym obwodzie: odetnij fragment i kielichuj od nowa.", wrong: ["Pęknięty kielich można przykryć taśmą i zmontować bez wymiany.","Nierozkielichowany fragment wystarczy dokręcić kluczem, bez cięcia.","Pęknięcia nie mają znaczenia, dopóki tuleja jest nasunięta."] },
  { id: "kielich-3", topic: "kielichowanie", text: "Zaraz po kielichowaniu wsuń kształtkę do ostatniego zgrubienia na króćcu — nie do kołnierza. Bez smarów." },
  { id: "chlod-1", topic: "chlod", text: "Montaż standardowo powyżej 0 °C; końcówkę ogrzej ciepłą wodą lub powietrzem (ścianka maks. 90 °C, bez otwartego ognia)." },
  { id: "mocowanie-1", topic: "mocowanie", critical: true, text: "Woda zimna: haki 6 cm do podłoża, na folii PE na chudziaku lub płycie fundamentowej.", wrong: ["Woda zimna: haki 10 cm do podłoża, bez folii PE.","Woda zimna: haki 2 cm, bezpośrednio na tynku.","Woda zimna: haki 6 cm na styropianie, bez podparcia od podłoża."] },
  { id: "mocowanie-2", topic: "mocowanie", critical: true, text: "Woda ciepła i cyrkulacja: haki 10 cm na pierwszej warstwie styropianu.", risk: "Źle zamocowana rura = brak podparcia, kolizja z warstwami, ryzyko uszkodzenia.", wrong: ["Woda ciepła: haki 6 cm do podłoża, jak zimna.","Woda ciepła: haki 10 cm na folii PE, bez styropianu.","Woda ciepła i cyrkulacja: haki 3 cm na tynku."] },
  { id: "mocowanie-3", topic: "mocowanie", text: "Przejścia przez ściany i stropy prowadź w rurze lub tulei ochronnej." },
  { id: "trojniki-1", topic: "trojniki", critical: true, text: "Przy krzyżowaniu rozsuń trójniki min. 30 cm; trójnik leży na podłożu, rura krzyżująca idzie nad nim.", risk: "Trójnik bez podparcia = pęknięcie złącza pod wylewką = przeciek.", wrong: ["Przy krzyżowaniu rozsuń trójniki min. 5 cm; trójnik idzie nad rurą krzyżującą.","Trójnik zawsze leży na rurze krzyżującej, bez odstępu.","Rozsuń trójniki min. 30 cm, a rura krzyżująca leży pod trójnikiem."] },
  { id: "wydluz-1", topic: "wydluzanie", text: "Na długich prostych odcinkach nie mocuj rury na sztywno — kolana i zmiany kierunku przejmują pracę rury." },
  { id: "otulina-1", topic: "otulina", critical: true, text: "Otulina szczelna: dociśnięta na styku i oklejona taśmą.", risk: "Nieszczelna otulina = piana w środku, brak izolacji i swobody ruchu rury.", wrong: ["Otulina wystarczy luźno założona, bez taśmy na styku.","Styki otuliny skleja się sprayem piankowym, bez dociskania.","Otulina może mieć szczeliny na styku, bo nie ma to znaczenia."] },
  { id: "otulina-2", topic: "otulina", text: "Otulina na rurach ciepłej i cyrkulacji (straty, kondensacja); na zimnej według potrzeb." },
  { id: "otulina-3", topic: "otulina", text: "Nie pomyl ciepłej wody z cyrkulacją przy rozprowadzaniu." },
  { id: "proba-1", topic: "proba-wody", critical: true, text: "Po montażu przepłukaj, potem próba ciśnieniowa — przed zalaniem szlichtą i zakryciem.", risk: "Zakrycie bez próby = ukryty przeciek wykryty dopiero po zalaniu.", wrong: ["Próbę robi się dopiero po zakryciu i tynkowaniu.","Próba przed płukaniem, a płukanie po zalaniu szlichtą.","Próbę wykonuje się tylko na ciepłej wodzie, bez przepłukania."] },
  { id: "proba-2", topic: "proba-wody", text: "Robocza próba na budowie: woda, 6 bar; obejdź wszystkie złącza, manometr nie może spadać. Powietrzem najwyżej 3 bar." },
  { id: "proba-3", topic: "proba-wody", text: "Protokół odbiorowy: ciśnienie i czas z projektu albo z karty systemu rur." },
  { id: "proba-4", topic: "proba-wody", text: "Próba wodna: ciśnienie próbne = 1,5 × robocze; przed próbą odłącz armaturę i odpowietrz." },
  { id: "punkty-1", topic: "punkty", text: "Wysokości punktów ustaw według projektu; wartości ze ściągi „Wysokości” są tylko startowe." },
  { id: "punkty-2", topic: "punkty", text: "Średnice według projektu; bez oznaczeń dobierz do przepływów, a w razie wątpliwości zapytaj kierownika budowy." },
  { id: "podtynk-1", topic: "podtynk", critical: true, text: "Zapytaj o elementy podtynkowe PRZED wyznaczaniem punktów; jeśli będą — nie rób punktu, czekaj na zestaw od inwestora.", risk: "Punkt pod zestaw podtynkowy = kucie i przeróbki.", wrong: ["Punkty wyznacza się najpierw, elementy podtynkowe dochodzą później bez pytania.","Przy elementach podtynkowych punkt robi się bez czekania na zestaw.","Pytanie o elementy podtynkowe ma sens dopiero po odbiorze."] },
  { id: "piony-1", topic: "piony", text: "Piony 110 z rewizjami w dostępnych miejscach; pion stabilny, z kompensacją wydłużeń." },
  { id: "piony-2", topic: "piony", text: "Podejścia (WC, umywalka, wanna, brodzik, pralka, zmywarka, zlew) we właściwych średnicach i ze spadkami." },
  { id: "spadki-1", topic: "spadki", critical: true, text: "Zachowaj wymagany spadek dla średnicy (typowo ok. 2–3%) i skontroluj go przy trasowaniu.", risk: "Zły spadek = zaleganie i zapychanie albo odrywanie wody.", wrong: ["Spadek nie ma znaczenia, rura sama odprowadzi wodę.","Spadek ok. 20% dla każdej średnicy, sprawdzany po zalaniu.","Spadek wystarczy zachować tylko na pionie, nie na poziomie."] },
  { id: "uszczelki-1", topic: "uszczelki", critical: true, text: "Rura cięta prostopadle i sfazowana; uszczelka w kielichu ze smarem.", risk: "Podwinięta lub sucha uszczelka = przeciek ścieków w ścianie.", wrong: ["Rura cięta ukośnie, bez fazowania, a uszczelka zakładana na sucho.","Uszczelka zakładana na sucho, bez smaru.","Rura cięta piłą na ukos, bez zdejmowania zadziorów."] },
  { id: "napow-1", topic: "napowietrzanie", critical: true, text: "Zapewnij napowietrzenie pionu: wywiewka dachowa lub napowietrzacz (zawór).", risk: "Brak napowietrzenia = wyssanie syfonów i smród z kanalizacji w domu.", wrong: ["Pion nie wymaga napowietrzenia przy żadnej długości.","Napowietrzenie robi się przez zatkanie wywiewki na zimę.","Wystarczy szczelna pokrywa rewizji, bez napowietrzenia."] },
  { id: "proba-kan-1", topic: "proba-kan", critical: true, text: "Próba szczelności na zalanie wodą przed zakryciem; napełnij i sprawdź wszystkie połączenia; protokół.", risk: "Nieszczelne złącze w bruździe = zawilgocenie i zagrzybienie ściany.", wrong: ["Próbę na zalanie robi się po zakryciu posadzki.","Próba na zalanie wystarczy na sprawdzeniu jednego złącza.","Próbę na zalanie wykonuje się powietrzem, bez napełniania wodą."] },
  { id: "dok-1", topic: "dokumentacja", critical: true, text: "Zdjęcia tras i punktów PRZED zakryciem — z miarą lub opisem.", risk: "Brak zdjęć = ryzyko przewiercenia rury przy montażu mebli i AGD.", wrong: ["Zdjęcia robi się po zakryciu, bo i tak nic nie widać.","Zdjęcia nie trzeba, wystarczy zapamiętać przebieg trasy.","Dokumentację tras wystarczy zrobić po odbiorze mebli."] },
  { id: "dok-2", topic: "dokumentacja", text: "Opisz wyjścia i uprzątnij stanowisko; wywóz odpadów jest po stronie inwestora." },
];

/** Tabela wysokości podejść [cm] — standard G-HEAT. `null` = brak wartości w materiale. */
export const HEIGHTS: { point: string; water: number; spacing: number | null; sewer: string | null }[] = [
  { point: "Umywalka", water: 58, spacing: 8, sewer: "50" },
  { point: "Zlewozmywak / kuchnia", water: 48, spacing: 8, sewer: "40" },
  { point: "Pralka", water: 58, spacing: null, sewer: "50" },
  { point: "Wanna", water: 75, spacing: 15, sewer: null },
  { point: "Prysznic", water: 110, spacing: 15, sewer: null },
  { point: "WC (spłuczka)", water: 130, spacing: null, sewer: "wg stelaża" },
];

export interface Question {
  id: string;
  topic: string;
  question: string;
  /** Pierwsza opcja jest poprawna — kolejność miesza `quiz.ts`. Jedna opcja = fiszka (NA3), nie wchodzi do egzaminu. */
  options: [string, string, string, string] | [string];
  explanation: string;
}

const UL = "kan-therm.com/pl/system/ultraline";
const UP = "kan-therm.com/pl/system/ultrapress";
const PP = "kan-therm.com/pl/system/pp";

/**
 * Pytania wbudowane — z dokumentacji producenta na kan-therm.com/pl (systemy ultraLINE, ultraPRESS, PP; stan 2026-12-12).
 * Do 2026-12-11 było tu 30 pytań z materiałów PDF G-HEAT — usunięte na prośbę właściciela. Nowe mają prefiks `kt-`,
 * więc postęp starych (`q-…`, zostaje w dokumencie, projekcja go pomija) nie wraca. Źródło jest na końcu wyjaśnienia.
 */
export const QUESTIONS: Question[] = [
  { id: "kt-ul-zakres", topic: "system", question: "Jaki zakres średnic obejmuje system KAN-therm ultraLINE?", options: ["14–32 mm", "16–63 mm", "16–110 mm", "10–25 mm"], explanation: `ultraLINE: ∅ 14–32 mm — 3 typy rur, 2 materiały złączek, 1 konstrukcja tulei nasuwanych. Źródło: ${UL}` },
  { id: "kt-ul-tuleja", topic: "system", question: "Z jakiego materiału jest tuleja nasuwana w ultraLINE?", options: ["Z tworzywa PVDF", "Z mosiądzu CW617N", "Ze stali nierdzewnej 1.4301", "Z PP-R"], explanation: `Złączki ultraLINE łączy się tworzywową tuleją nasuwaną z PVDF. Stal 1.4301 to tuleja ultraPRESS. Źródło: ${UL}` },
  { id: "kt-ul-zlaczki", topic: "system", question: "Z czego wykonane są złączki ultraLINE?", options: ["Z mosiądzu albo z tworzywa PPSU", "Tylko ze stali nierdzewnej", "Z PP-R, zgrzewane", "Z miedzi"], explanation: `Dwa materiały złączek: mosiądz i PPSU, ta sama konstrukcja tulei. Źródło: ${UL}` },
  { id: "kt-ul-pex", topic: "system", question: "W jakich średnicach ultraLINE ma rury PEXC i PERT² (bez aluminium)?", options: ["14–20 mm", "14–32 mm", "25–32 mm", "16–63 mm"], explanation: `PEXC i PERT²: 14×2, 16×2,2, 20×2,8. PERTAL² z aluminium obejmuje cały zakres 14–32 mm. Źródło: ${UL}/pipes` },
  { id: "kt-ul-evoh", topic: "system", question: "Co w rurach PEXC/PERT² ultraLINE chroni przed dyfuzją tlenu?", options: ["Warstwa EVOH (alkohol etylowinylowy) wg DIN 4726", "Wkładka aluminiowa", "Warstwa włókna szklanego", "Otulina 6 mm"], explanation: `Rury PEXC/PERT² są pięciowarstwowe (5L), z barierą EVOH w ściance. Aluminium ma PERTAL². Źródło: ${UL}/pipes` },
  { id: "kt-ul-al", topic: "wydluzanie", question: "Za co, poza barierą dla tlenu, odpowiada warstwa aluminium w rurze PERTAL²?", options: ["Ogranicza wydłużenie termiczne rury", "Zastępuje uszczelkę w złączce", "Zwiększa średnicę wewnętrzną", "Pozwala zgrzewać rurę z PP"], explanation: `Aluminium spawane doczołowo laserem zatrzymuje tlen i ogranicza wydłużenie termiczne. Źródło: ${UL}/pipes` },
  { id: "kt-ul-natynk", topic: "wydluzanie", question: "Montaż natynkowy, np. w zabytkowym kościele. Którą rurę ultraLINE wybierasz?", options: ["PERTAL² z warstwą aluminium", "PEXC z EVOH", "PERT² z EVOH", "Dowolną — nie ma różnicy"], explanation: `Na natynk lepiej sprawdza się PERTAL²: aluminium ogranicza wydłużenie termiczne. Źródło: ${UL}/application` },
  { id: "kt-ul-kielich", topic: "kielichowanie", question: "Po co w ultraLINE kielichuje się koniec rury?", options: ["Miejscowo powiększa średnicę, więc złączka mniej zwęża przekrój", "Żeby zmieścił się o-ring", "Żeby rura weszła w mufę do zgrzewania", "Żeby sfazować krawędź"], explanation: `Kielichowanie (miejscowe powiększenie średnicy) ogranicza zwężenie przekroju i miejscowe straty ciśnienia. Źródło: ${UL}` },
  { id: "kt-ul-glowice", topic: "narzedzia", question: "Czy głowice kielichujące ultraLINE są wspólne dla wszystkich typów rur?", options: ["Nie — konstrukcja głowicy zależy od typu rury", "Tak — jedna głowica na każdą rurę tej średnicy", "Głowic nie ma, kielichuje praska", "Zależą tylko od marki kielichownicy"], explanation: `Kielichownice pracują z głowicami, a ich konstrukcja różni się dla typów rur. Źródło: ${UL}/tools` },
  { id: "kt-ul-widelce", topic: "narzedzia", question: "Ile widelców zaciskowych przypada na jedną średnicę w ultraLINE?", options: ["Dwa", "Jeden", "Trzy", "Cztery"], explanation: `Każda średnica ma dwa widelce. Narzędzia akumulatorowe robi Klauke; są też ręczne. Źródło: ${UL}/tools` },
  { id: "kt-ul-270", topic: "narzedzia", question: "Pod jakim kątem widelce mogą sięgać do kołnierza złączki ultraLINE w ciasnym miejscu?", options: ["Do 270°", "Do 90°", "Do 180°", "Tylko na wprost"], explanation: `„Montaż 270°” — widelce dojdą do kołnierza złączki pod kątem do 270°. Źródło: ${UL}/tools` },
  { id: "kt-ul-symetria", topic: "laczenie", question: "Którą stroną nasuwa się tuleję ultraLINE na rurę?", options: ["Dowolną — tuleja jest symetryczna", "Tylko fazą w stronę złączki", "Tylko napisem w stronę rury", "Zależy od koloru tulei"], explanation: `Symetryczna tuleja pozwala na obustronny montaż i nie wymaga pozycjonowania. Źródło: ${UL}` },
  { id: "kt-ul-oring", topic: "laczenie", question: "Co uszczelnia złącze ultraLINE?", options: ["Rozkielichowana rura na króćcu i tuleja — bez o-ringa", "O-ring z EPDM", "Taśma teflonowa", "Pakuły z pastą"], explanation: `Bezoringowość: rura po kielichowaniu idzie na króciec, potem nasuwa się tuleję. Źródło: ${UL}` },
  { id: "kt-ul-srubunek", topic: "laczenie", question: "Śrubunek ultraLINE z gwintem. Jak go uszczelniasz?", options: ["Gwint pakułami; od strony rury bez dodatkowego uszczelnienia", "Taśmą teflonową od strony rury", "Klejem na gwint i na rurę", "Niczym — gwint jest samouszczelniający"], explanation: `Śrubunki i złączki gwintowane ultraLINE (14–20 mm): strona rury bez uszczelnienia, gwint — pakuły. Źródło: ${UL}/fittings` },
  { id: "kt-ul-zakrycie", topic: "podtynk", question: "Które połączenia ultraLINE wolno zakryć w wylewce i pod tynkiem bez ograniczeń?", options: ["Złączki z tuleją nasuwaną; śrubunki muszą zostać dostępne", "Tylko śrubunki", "Żadne — wszystko musi być dostępne", "Wszystkie, też śrubunki"], explanation: `Złącza z tuleją można ukryć bez ograniczeń; śrubunki montuje się w miejscach dostępnych. Źródło: ${UL}, ${UL}/fittings` },
  { id: "kt-up-zakres", topic: "system", question: "Jaki zakres średnic ma system zaprasowywany KAN-therm ultraPRESS?", options: ["16–63 mm", "14–32 mm", "16–110 mm", "12–40 mm"], explanation: `ultraPRESS: rury wielowarstwowe z aluminium, złączki PPSU lub mosiężne, ∅ 16–63 mm. Źródło: ${UP}` },
  { id: "kt-up-param", topic: "system", question: "Przy jakich parametrach pracują rury PERTAL w ultraPRESS?", options: ["10 bar i 80 °C", "6 bar i 60 °C", "16 bar i 95 °C", "20 bar i 70 °C"], explanation: `Rury PERTAL: 10 bar i 80 °C w całym zakresie średnic. Źródło: ${UP}/pipes` },
  { id: "kt-up-lbp", topic: "laczenie", question: "Co oznacza LBP w złączkach ultraPRESS?", options: ["Leak Before Press — niezaprasowane połączenie cieknie", "Low Brass Pipe — złączka z mniejszą ilością mosiądzu", "Lock By Push — połączenie wciskane", "Long Bend Pipe — rura do gięcia"], explanation: `LBP = „cieknący przed zaprasowaniem” — kontrolowany przeciek wg wytycznych DVGW. Źródło: ${UP}` },
  { id: "kt-up-lbp-proba", topic: "proba-wody", question: "Dlaczego próba szczelności wykryje zapomniane zaprasowanie złączki ultraPRESS 16–32 mm?", options: ["Złączka LBP cieknie, dopóki nie zostanie zaprasowana", "Złączka zmienia kolor pod ciśnieniem", "Złączka sama się zaciska pod ciśnieniem", "Nie wykryje — trzeba ją rozebrać"], explanation: `Wszystkie złączki 16–32 mm mają LBP: niezaprasowane połączenie przecieka już przy próbie. Źródło: ${UP}/fittings` },
  { id: "kt-up-uszczelka", topic: "laczenie", question: "Jaka uszczelka jest w złączce ultraPRESS?", options: ["EPDM", "NBR", "PTFE (teflon)", "Brak uszczelki"], explanation: `Złączka: korpus z mosiądzu CW617N lub PPSU, pierścień z tworzywa, uszczelnienie EPDM, tuleja ze stali 1.4301. Źródło: ${UP}/fittings` },
  { id: "kt-up-tuleja", topic: "system", question: "Z czego jest tuleja zaprasowywana ultraPRESS i po co ma otwory?", options: ["Stal nierdzewna 1.4301; otwory kontrolne pokazują wsunięcie rury", "Stal ocynkowana; otwory odpowietrzają", "Mosiądz; otwory na klucz", "PVDF; otwory na smar"], explanation: `Tuleja ze stali nierdzewnej 1.4301 z otworami kontrolnymi. Źródło: ${UP}/fittings` },
  { id: "kt-up-pierscien", topic: "system", question: "Po co w złączce ultraPRESS jest pierścień z tworzywa?", options: ["Oddziela metale o różnym potencjale — chroni przed korozją kontaktową", "Uszczelnia połączenie zamiast o-ringa", "Kalibruje rurę przy wsuwaniu", "Tylko ozdabia złączkę"], explanation: `Pierścień osadczy chroni przed korozją kontaktową; w 16–40 mm jego kolor zależy od średnicy. Źródło: ${UP}/fittings` },
  { id: "kt-up-profil", topic: "narzedzia", question: "Jakimi profilami szczęk zaprasowuje się złączki ultraPRESS?", options: ["U i TH", "Tylko V", "M i SA", "B i H"], explanation: `Dwa najpopularniejsze profile: U i TH. Szczęka TH obejmuje pierścień z tworzywa, U siada między nim a kołnierzem. Źródło: ${UP}` },
  { id: "kt-up-50", topic: "narzedzia", question: "ultraPRESS 50 mm: jaki profil i co z końcem rury?", options: ["Profil TH; kalibrowanie i fazowanie krawędzi — tak", "Profil U; bez kalibrowania", "Profil TH; bez kalibrowania i fazowania", "Dowolny profil; tylko fazowanie"], explanation: `Od 40 mm rurę się kalibruje i fazuje; 50 mm zaprasowuje się profilem TH. W 16–32 mm stożek króćca sam kalibruje rurę uciętą prostopadle. Źródło: ${UP}/assembly` },
  { id: "kt-up-tasma", topic: "laczenie", question: "Czy połączenia ultraPRESS uszczelnia się dodatkowo taśmą albo pakułami?", options: ["Nie — nie wymagają dodatkowych uszczelnień", "Tak, taśmą teflonową na króćcu", "Tak, pakułami z pastą", "Tylko w instalacji ciepłej wody"], explanation: `„Połączenia nie wymagają dodatkowych uszczelnień typu taśma, pakuły.” Źródło: ${UP}/assembly` },
  { id: "kt-pp-zgrzew", topic: "laczenie", question: "Jak łączy się rury i kształtki KAN-therm PP?", options: ["Zgrzewaniem mufowym polifuzyjnym", "Zaprasowaniem z o-ringiem", "Klejeniem", "Tuleją nasuwaną"], explanation: `PP-R (typ 3), ∅ 16–110 mm, zgrzewany mufowo polifuzyjnie. PP nie zgrzewa się z PE ani PEX — tylko przejścia gwintowane lub mechaniczne. Źródło: ${PP}/assembly` },
  { id: "kt-pp-20", topic: "laczenie", question: "Rura PP 20 mm: głębokość zgrzewania i czas nagrzewania?", options: ["14 mm i 5 s", "20 mm i 20 s", "10 mm i 2 s", "14 mm i 12 s"], explanation: `Dla 20 mm: głębokość 14 mm, nagrzewanie 5 s, łączenie 4 s, studzenie 2 min. Źródło: ${PP}/assembly` },
  { id: "kt-pp-chlod", topic: "chlod", question: "Zgrzewasz PP, a na zewnątrz jest poniżej +5 °C. Co z czasem nagrzewania?", options: ["Wydłużam go o 50%", "Skracam o połowę", "Zostawiam bez zmian", "Podwajam i dogrzewam palnikiem"], explanation: `Poniżej +5 °C czas zgrzewania wydłuża się o 50%. Zgrzewa się w przewiewnym miejscu, bez przeciągów. Źródło: ${PP}/assembly` },
  { id: "kt-pp-obrot", topic: "laczenie", question: "Łączysz nagrzaną rurę PP z kształtką. Co jest dozwolone?", options: ["Tylko korekta osiowa o kilka stopni — bez obracania", "Obrót o 90°, żeby rozprowadzić materiał", "Wciśnięcie głębiej niż znacznik", "Obciążenie złącza od razu, żeby je sprawdzić"], explanation: `Nie obracać; za głębokie wciśnięcie zwęża przekrój. Przy studzeniu nie obciążać, próba ciśnieniowa dopiero po ostygnięciu wszystkich złączy. Źródło: ${PP}/assembly` },
  { id: "kt-pp-giecie", topic: "mocowanie", question: "Jaki jest minimalny promień gięcia jednorodnej rury PPR 16–32 mm?", options: ["8 × średnica zewnętrzna", "3 × średnica zewnętrzna", "5 × średnica zewnętrzna", "Rur PP nie wolno giąć"], explanation: `Rmin = 8 × Dz dla 16–32 mm; większych średnic nie zaleca się giąć. Źródło: ${PP}/assembly` },
];
