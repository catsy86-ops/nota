import type { TradePack } from "./types";

/**
 * Elektryk: instalacja w mieszkaniu albo domu, nowa i wymieniana (B4 planu `docs/plan-praca-branze-2026-12-24.md`).
 * Sama treść. Listy mówią, co sprawdzić i zapisać; progów pomiarów tu nie ma, dopóki nie potwierdzi ich elektryk
 * z uprawnieniami (decyzja 3A). Id etapów i punktów mają przedrostek `el-`, żeby nie zderzyły się z inną branżą;
 * `zakrycie` i `odbior` są wspólne — po nich aplikacja poznaje zdjęcia przed zakryciem i protokół odbioru.
 */
export const elektryk: TradePack = {
  id: "elektryk",
  label: "Elektryk",
  about: "Mieszkania i domy: trasy, puszki, osprzęt, przewody, pomiary obwodów.",

  stages: [
    { id: "el-trasowanie", name: "Trasowanie" },
    { id: "el-puszki", name: "Bruzdy i puszki" },
    { id: "el-kable", name: "Kable" },
    { id: "zakrycie", name: "Zdjęcia przed zakryciem" },
    { id: "el-rozdzielnica", name: "Rozdzielnica" },
    { id: "el-osprzet", name: "Osprzęt" },
    { id: "el-pomiary", name: "Pomiary" },
    { id: "odbior", name: "Odbiór" },
  ],

  stageTemplates: {
    "el-trasowanie": { checklist: ["Trasy poziomo i pionowo, bez skosów", "Miejsca gniazd i włączników uzgodnione z inwestorem", "Miejsce rozdzielnicy uzgodnione"], photos: ["Ściany z zaznaczonymi trasami", "Uzgodniony rysunek"] },
    "el-puszki": { checklist: ["Puszki wypoziomowane", "Głębokość bruzd pod tynk", "Przepusty przez ściany i strop"], photos: ["Bruzdy i puszki w każdym pomieszczeniu"] },
    "el-kable": { checklist: ["Przekroje zgodne z projektem", "Zapas przewodu w puszkach i przy rozdzielnicy", "Końce opisane numerem obwodu"], photos: ["Trasy przewodów na każdej ścianie", "Opisane końce przy rozdzielnicy"] },
    zakrycie: { checklist: ["Zdjęcie każdej ściany z miarką", "Zdjęcia sufitów i podłóg z przewodami", "Przewody bez uszkodzeń"], photos: ["Każda ściana przed tynkiem, z miarką od podłogi i narożnika"] },
    "el-rozdzielnica": { checklist: ["Obwody opisane", "Zaciski dokręcone", "Schemat w drzwiczkach"], photos: ["Rozdzielnica bez osłony", "Opis obwodów"] },
    "el-osprzet": { checklist: ["Gniazda i włączniki wypoziomowane", "Przewód ochronny podłączony w każdym gnieździe", "Ramki całe i czyste"], photos: ["Zamontowany osprzęt w każdym pomieszczeniu"] },
    "el-pomiary": { checklist: ["Ciągłość przewodów ochronnych", "Rezystancja izolacji", "Pętla zwarcia", "Wyłączniki różnicowoprądowe", "Biegunowość gniazd"], photos: ["Ekran miernika z wynikiem", "Miernik z numerem"] },
    // Lista przed odbiorem — odhaczone pozycje trafiają do protokołu (`acceptanceChecklist`).
    odbior: {
      checklist: [
        "Obwody opisane w rozdzielnicy", "Gniazda i oświetlenie sprawdzone", "Pomiary zapisane i podpisane",
        "Zdjęcia sprzed zakrycia przekazane", "Instrukcje i karty gwarancyjne przekazane",
      ],
      photos: ["Stan końcowy instalacji", "Opisana rozdzielnica"],
    },
  },

  stageWords: [
    ["zakry", "zakrycie"], ["tras", "el-trasowanie"], ["bruzd", "el-puszki"], ["puszk", "el-puszki"], ["kabl", "el-kable"], ["przewod", "el-kable"],
    ["rozdziel", "el-rozdzielnica"], ["osprzet", "el-osprzet"], ["pomiar", "el-pomiary"], ["odbior", "odbior"],
  ],

  // Najpierw napięcie, potem ochrona i sprzęt. Id wspólne z hydraulikiem tam, gdzie punkt jest ten sam.
  entryCheck: [
    { id: "el-napiecie", text: "Wiem, gdzie wyłączyć zasilanie" },
    { id: "el-blokada", text: "Mam blokadę i tabliczkę „Nie załączać”" },
    { id: "el-wskaznik", text: "Wskaźnik napięcia sprawdzony" },
    { id: "ochrona", text: "Kask, buty z noskiem, kamizelka" },
    { id: "rece", text: "Rękawice i okulary" },
    { id: "narzedzia", text: "Narzędzia izolowane i naładowane akumulatory" },
    { id: "material", text: "Materiał na dziś w aucie" },
    { id: "kierownik", text: "Zgłoszenie u kierownika budowy" },
    { id: "apteczka", text: "Apteczka i gaśnica na miejscu" },
  ],

  points: {
    // Wysokość tylko dla gniazd: ok. 30 cm nad podłogą, zpe.gov.pl/a/DxddThkId. Reszta wg projektu — do wpisania na budowie.
    types: [
      { id: "el-gniazdo", label: "Gniazdo", sides: [], height: 30, circuit: { per: "room", name: "Gniazda" } },
      { id: "el-gniazdo-2", label: "Gniazdo podwójne", sides: [], height: 30, circuit: { per: "room", name: "Gniazda" } },
      { id: "el-gniazdo-ip44", label: "Gniazdo IP44", sides: [], height: null, circuit: { per: "room", name: "Gniazda" } },
      { id: "el-wlacznik", label: "Włącznik", sides: [], height: null, circuit: { per: "site", name: "Oświetlenie" } },
      { id: "el-schodowy", label: "Włącznik schodowy", sides: [], height: null, circuit: { per: "site", name: "Oświetlenie" } },
      { id: "el-swiatlo", label: "Oświetlenie", sides: [], height: null, circuit: { per: "site", name: "Oświetlenie" } },
      { id: "el-sila", label: "Siła 400 V", sides: [], height: null, circuit: { per: "point", name: "Siła 400 V" } },
      { id: "el-plyta", label: "Płyta", sides: [], height: null, circuit: { per: "point", name: "Płyta" } },
      { id: "el-ladowarka", label: "Ładowarka auta", sides: [], height: null, circuit: { per: "point", name: "Ładowarka auta" } },
      { id: "el-internet", label: "Internet", sides: [], height: null },
      { id: "el-domofon", label: "Domofon", sides: [], height: null },
      { id: "el-czujnik", label: "Czujnik ruchu", sides: [], height: null, circuit: { per: "site", name: "Oświetlenie" } },
      { id: "el-rolety", label: "Rolety", sides: [], height: null, circuit: { per: "site", name: "Rolety" } },
      { id: "inny", label: "Inny", sides: [], height: null },
    ],
    rooms: [
      { id: "el-pokoj", name: "Pokój", types: ["el-gniazdo-2", "el-gniazdo-2", "el-gniazdo-2", "el-wlacznik", "el-swiatlo"] },
      { id: "el-kuchnia", name: "Kuchnia", types: ["el-plyta", "el-gniazdo", "el-gniazdo", "el-gniazdo-2", "el-wlacznik", "el-swiatlo"] },
      { id: "el-lazienka", name: "Łazienka", types: ["el-gniazdo", "el-wlacznik", "el-swiatlo"] },
    ],
    // Decyzja właściciela 2026-12-25: osprzęt przed pomiarem, jak w etapach. Klucze są z hydrauliki i zostają.
    stepLabel: { podejscie: "kabel", proba: "osprzęt", montaz: "pomiar" },
    stepTodo: { podejscie: "do okablowania", proba: "do montażu", montaz: "do pomiaru" },
    coverStep: "proba",
    sideShort: {},
    sideName: {},
    about: "Pomieszczenia z gniazdami, włącznikami i oświetleniem.",
    heightsNote: "Gniazda startują z wysokością 30 cm. Resztę wpisz według projektu.",
    kitsFor: "Materiał dla punktów",
    withoutFirst: "bez kabla",
    estimateNote: "Szacunek na punkty; przewód z opisu obwodu, a bez niego z zestawu. Zasilanie rozdzielnicy i dłuższe trasy policz osobno.",
    photoHint: "zrób zdjęcia kabli, póki je widać",
  },

  material: {
    pieces: { title: "Osprzęt", one: "Osprzęt", acc: "osprzęt", accMany: "osprzęt", gen: "osprzętu", other: "Inny", unit: "osprzęt", example: "Puszka 60 głęboka", spoken: "puszka głęboka cztery sztuki" },
    lengths: { title: "Przewody", one: "Przewód", acc: "przewód", accMany: "przewody", gen: "przewodów", other: "Inny", unit: "przewód (m)", example: "Przewód YDYp 3×2,5", spoken: null },
    counted: "Osprzęt liczony",
    kitContent: "cały osprzęt i wszystkie przewody",
    kitEmpty: "Dodaj co najmniej jedną sztukę osprzętu albo przewód z długością.",
    packageHint: "Zeskanuj kod z opakowania osprzętu albo przewodu. Znany kod od razu pyta o ilość.",
    vanAbout: "Dodaj to, co wozisz w aucie — osprzęt w sztukach, przewody w metrach. Nazwy jak we wpisach, żeby zużycie się odliczało.",
    pieceGroups: [
      { id: "puszki", label: "Puszki", items: ["Puszka 60 głęboka", "Puszka 60 płytka", "Puszka podwójna", "Puszka rozgałęźna", "Puszka sufitowa", "Puszka natynkowa"] },
      { id: "gniazda", label: "Gniazda i włączniki", items: ["Gniazdo pojedyncze", "Gniazdo podwójne", "Gniazdo IP44", "Gniazdo 400 V", "Gniazdo RJ45", "Włącznik pojedynczy", "Włącznik podwójny", "Włącznik schodowy", "Ramka pojedyncza", "Czujnik ruchu"] },
      { id: "rozdzielnica", label: "Rozdzielnica", items: ["Wyłącznik B10", "Wyłącznik B16", "Wyłącznik B16 3P", "Wyłącznik różnicowoprądowy 25 A", "Wyłącznik różnicowoprądowy 40 A", "Ogranicznik przepięć", "Rozłącznik główny", "Szyna łączeniowa"] },
      { id: "zlaczki", label: "Złączki", items: ["Złączka 2-przewodowa", "Złączka 3-przewodowa", "Złączka 5-przewodowa", "Uchwyt przewodu"] },
    ],
    lengthGroups: [
      { id: "ydyp", label: "YDYp", items: ["Przewód YDYp 3×1,5", "Przewód YDYp 3×2,5", "Przewód YDYp 4×1,5", "Przewód YDYp 5×1,5", "Przewód YDYp 5×2,5"] },
      { id: "ydy", label: "YDY", items: ["Przewód YDY 3×1,5", "Przewód YDY 3×2,5", "Przewód YDY 5×2,5", "Przewód YDY 5×4", "Przewód YDY 5×6"] },
      { id: "yky", label: "YKY", items: ["Kabel YKY 3×2,5", "Kabel YKY 5×4", "Kabel YKY 5×6", "Kabel YKY 5×10"] },
      { id: "inne", label: "Inne", items: ["Skrętka U/UTP kat. 6", "Przewód LgY 6", "Przewód LgY 16", "Peszel 20", "Peszel 25"] },
    ],
  },

  // Przykłady do zmiany pod własną robotę; nazwy z katalogu wyżej, żeby sumy i ceny pasowały.
  // Ładowarka auta celowo bez zestawu: przewód zależy od jej mocy i trasy.
  kits: [
    {
      id: "el-kit-gniazdo", trade: "elektryk", name: "Gniazdo", forPoints: ["el-gniazdo"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }, { name: "Gniazdo pojedyncze", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 3×2,5", cm: 800 }],
    },
    {
      id: "el-kit-gniazdo-2", trade: "elektryk", name: "Gniazdo podwójne", forPoints: ["el-gniazdo-2"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }, { name: "Gniazdo podwójne", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 3×2,5", cm: 800 }],
    },
    {
      id: "el-kit-swiatlo", trade: "elektryk", name: "Oświetlenie", forPoints: ["el-swiatlo"],
      fittings: [{ name: "Puszka sufitowa", qty: 1 }, { name: "Złączka 3-przewodowa", qty: 3 }],
      pipes: [{ name: "Przewód YDYp 3×1,5", cm: 800 }],
    },
    {
      id: "el-kit-wlacznik", trade: "elektryk", name: "Włącznik", forPoints: ["el-wlacznik"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }, { name: "Włącznik pojedynczy", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 3×1,5", cm: 500 }],
    },
    {
      id: "el-kit-ip44", trade: "elektryk", name: "Gniazdo IP44", forPoints: ["el-gniazdo-ip44"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }, { name: "Gniazdo IP44", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 3×2,5", cm: 800 }],
    },
    {
      id: "el-kit-schodowy", trade: "elektryk", name: "Włącznik schodowy", forPoints: ["el-schodowy"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }, { name: "Włącznik schodowy", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 4×1,5", cm: 800 }],
    },
    {
      id: "el-kit-sila", trade: "elektryk", name: "Siła 400 V", forPoints: ["el-sila"],
      fittings: [{ name: "Gniazdo 400 V", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 5×2,5", cm: 1200 }],
    },
    {
      id: "el-kit-plyta", trade: "elektryk", name: "Płyta", forPoints: ["el-plyta"],
      fittings: [{ name: "Puszka natynkowa", qty: 1 }, { name: "Złączka 5-przewodowa", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 5×2,5", cm: 1200 }],
    },
    {
      id: "el-kit-internet", trade: "elektryk", name: "Internet", forPoints: ["el-internet"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }, { name: "Gniazdo RJ45", qty: 1 }],
      pipes: [{ name: "Skrętka U/UTP kat. 6", cm: 1500 }],
    },
    {
      id: "el-kit-domofon", trade: "elektryk", name: "Domofon", forPoints: ["el-domofon"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }],
      pipes: [{ name: "Skrętka U/UTP kat. 6", cm: 1500 }],
    },
    {
      id: "el-kit-rolety", trade: "elektryk", name: "Rolety", forPoints: ["el-rolety"],
      fittings: [{ name: "Puszka 60 głęboka", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 4×1,5", cm: 1000 }],
    },
    {
      id: "el-kit-czujnik", trade: "elektryk", name: "Czujnik ruchu", forPoints: ["el-czujnik"],
      fittings: [{ name: "Czujnik ruchu", qty: 1 }],
      pipes: [{ name: "Przewód YDYp 3×1,5", cm: 800 }],
    },
  ],

  calculatorsAbout: "Liczby z norm i tablic producentów — źródło pod każdym kalkulatorem. W razie wątpliwości — projekt albo elektryk z uprawnieniami.",
  calculators: ["voltage-drop", "cable-size", "max-loop", "cable-length", "home-power", "board-modules"],
  protocol: "measurements",

  documents: {
    handoverTitle: {
      paper: { whole: "Protokół odbioru instalacji elektrycznej", partial: "Protokół odbioru częściowego instalacji elektrycznej" },
      text: { whole: "Protokół odbioru instalacji elektrycznej", partial: "Protokół odbioru częściowego instalacji elektrycznej" },
    },
    handoverAbout: "etapy, uwagi, zdjęcia i podpisy",
  },

  wages: { hourly: 45.05, group: "elektrycy budowlani, elektromechanicy i elektromonterzy" },

  photoCaptions: ["Przed zakryciem", "Rozdzielnica", "Pokój", "Kuchnia", "Łazienka"],

  examples: {
    entryParts: "zdjęcie, nagranie, osprzęt, przewody, etap albo kod",
    journalSearch: "gniazdo, Lipowa, rozdzielnica…",
    checklistSearch: "gniazdo, obwód, pomiar…",
    checklistItem: "sprawdzić opis obwodów",
    topic: "Rozdzielnice",
    stage: "Oświetlenie ogrodu",
    stageCheck: "Końce opisane numerem obwodu",
    stagePhoto: "Ściana z miarką przed tynkiem",
    photoCaption: "Salon, kabel 40 cm od narożnika",
    planItem: "gniazda w kuchni",
    problemSolution: "wymieniony wyłącznik",
    decision: "przesunąć gniazdo o 30 cm w prawo",
    extraWork: "dodatkowe gniazdo w garażu",
    serviceCall: "nie działa gniazdo w kuchni",
    serviceDone: "poprawione połączenie w puszce",
    shortage: "Przewód YDYp 3×2,5",
    vanPiece: "Puszka 60 głęboka",
    vanLength: "Przewód YDYp 3×2,5",
    kit: "Gniazdo w salonie",
    pattern: "Mieszkanie 3 pokoje",
    pointType: "Gniazdo podwójne",
    jobName: "Kowalski — gniazda",
    jobScope: "Wymiana gniazd w kuchni",
    jobScopeMore: "nowy obwód do płyty",
    laborItem: "Montaż gniazda",
    laborPrice: "Punkt elektryczny: 120 zł",
    materialItem: "Gniazdo podwójne",
    quoteTemplate: "Mieszkanie — nowa instalacja",
    spokenStage: "etap kable zrobiony",
  },
};
