import type { TradePack } from "./types";

/** Hydraulik: instalacja wod-kan w domku jednorodzinnym. Sama treść; zmiana psuje celowo `hydraulik.test.tsx`. */
export const hydraulik: TradePack = {
  id: "hydraulik",
  label: "Hydraulik",
  about: "Woda, kanalizacja i ogrzewanie: podejścia, próby szczelności, rury, Nauka.",

  // Typowa kolejność na domku: najpierw pod posadzką, na końcu biały montaż i odbiór.
  stages: [
    { id: "kan-pod", name: "Kanalizacja podposadzkowa" },
    { id: "woda", name: "Rozprowadzenie wody" },
    { id: "kan-pion", name: "Piony i podejścia kanalizacji" },
    { id: "proba", name: "Próba szczelności" },
    { id: "zakrycie", name: "Zakrycie instalacji" },
    { id: "bialy", name: "Biały montaż" },
    { id: "odbior", name: "Odbiór" },
  ],

  stageTemplates: {
    "kan-pod": { checklist: ["Spadek przewodów min. 2%", "Rewizje w dostępnych miejscach", "Obsypka piaskiem"], photos: ["Przebieg rur przed zasypaniem", "Spadek na poziomicy"] },
    woda: { checklist: ["Mocowania co 0,5–1 m", "Izolacja na przejściach przez ściany", "Zawory odcinające"], photos: ["Rozprowadzenie przed zakryciem", "Rozdzielacz"] },
    "kan-pion": { checklist: ["Rewizja na pionie", "Odpowietrzenie pionu", "Mocowania pionu"], photos: ["Pion z rewizją", "Podejścia z wymiarami"] },
    proba: { checklist: ["Ciśnienie próby (bar)", "Czas trwania", "Spadek ciśnienia i wynik"], photos: ["Manometr na początku", "Manometr po próbie"] },
    zakrycie: { checklist: ["Próba szczelności zaliczona", "Zdjęcia każdego pomieszczenia"], photos: ["Instalacja przed zakryciem — każde pomieszczenie"] },
    bialy: { checklist: ["Szczelność połączeń", "Silikon przy urządzeniach", "Działanie odpływów"], photos: ["Zamontowana armatura i urządzenia"] },
    // P3.3: lista przed odbiorem — odhaczone pozycje trafiają do protokołu odbioru (`acceptanceChecklist`).
    odbior: {
      checklist: [
        "Zawory odcinające opisane", "Syfony zalane wodą", "Baterie bez przecieków", "Izolacje rur kompletne",
        "Zdjęcia wszystkich punktów", "Instrukcje i karty gwarancyjne przekazane",
      ],
      photos: ["Stan końcowy instalacji", "Opisane zawory"],
    },
  },

  stageWords: [
    ["prob", "proba"], ["szczeln", "proba"], ["zakry", "zakrycie"], ["bial", "bialy"], ["odbior", "odbior"],
    ["pion", "kan-pion"], ["podejsc", "kan-pion"], ["podposadz", "kan-pod"], ["wod", "woda"],
  ],

  // Typowy poranek instalatora: najpierw ochrona, potem sprzęt i materiał, na końcu miejsce pracy.
  entryCheck: [
    { id: "ochrona", text: "Kask, buty z noskiem, kamizelka" },
    { id: "rece", text: "Rękawice i okulary" },
    { id: "narzedzia", text: "Narzędzia i naładowane akumulatory" },
    { id: "material", text: "Materiał na dziś w aucie" },
    { id: "kierownik", text: "Zgłoszenie u kierownika budowy" },
    { id: "zawor", text: "Wiem, gdzie jest główny zawór wody" },
    { id: "miejsce", text: "Przejścia, otwory i rusztowania bezpieczne" },
    { id: "apteczka", text: "Apteczka i gaśnica na miejscu" },
  ],

  points: {
    // Wysokości tylko tam, gdzie podaje je tabela G-HEAT — reszta do wpisania na budowie.
    types: [
      { id: "umywalka", label: "Umywalka", sides: ["z", "c", "k"], height: 58 },
      { id: "wc-stelaz", label: "WC (stelaż)", sides: ["z", "k"], height: 130 },
      { id: "wc-kompakt", label: "WC kompakt", sides: ["z", "k"], height: null },
      { id: "prysznic", label: "Prysznic", sides: ["z", "c", "k"], height: 110 },
      { id: "wanna", label: "Wanna", sides: ["z", "c", "k"], height: 75 },
      { id: "odplyw-liniowy", label: "Odpływ liniowy", sides: ["k"], height: null },
      { id: "pralka", label: "Pralka", sides: ["z", "k"], height: 58 },
      { id: "zlew", label: "Zlew", sides: ["z", "c", "k"], height: 48 },
      { id: "zmywarka", label: "Zmywarka", sides: ["z", "k"], height: null },
      { id: "zawor-ogrodowy", label: "Zawór ogrodowy", sides: ["z"], height: null },
      { id: "kociol", label: "Kocioł", sides: ["z", "c"], height: null },
      { id: "inny", label: "Inny", sides: [], height: null },
    ],
    // Decyzja właściciela 2026-10-29.
    rooms: [
      { id: "lazienka", name: "Łazienka", types: ["umywalka", "wc-stelaz", "prysznic", "pralka"] },
      { id: "kuchnia", name: "Kuchnia", types: ["zlew", "zmywarka"] },
    ],
    stepLabel: { podejscie: "podejście", proba: "próba", montaz: "biały montaż" },
    stepTodo: { podejscie: "do podejścia", proba: "do próby", montaz: "do montażu" },
    coverStep: "montaz",
    sideShort: { z: "Z", c: "C", k: "K" },
    sideName: { z: "zimna woda", c: "ciepła woda", k: "kanalizacja" },
    about: "Pomieszczenia z punktami wody i kanalizacji.",
    heightsNote: "Wysokości startowe ze standardu firmy.",
    kitsFor: "Podejście dla punktów",
    withoutFirst: "bez podejścia",
    estimateNote: "Szacunek na podejścia — piony i rozprowadzenie policz osobno.",
    photoHint: "zrób zdjęcia podejść, póki je widać",
  },

  material: {
    pieces: { title: "Kształtki", one: "Kształtka", acc: "kształtkę", accMany: "kształtki", gen: "kształtek", other: "Inna", unit: "kształtka", example: "Kolano 16", spoken: "kolano 16 cztery sztuki, trójnik 16 dwa" },
    lengths: { title: "Rury", one: "Rura", acc: "rurę", accMany: "rury", gen: "rur", other: "Inna", unit: "rura (m)", example: "Rura PEX 16×2", spoken: "pex 16 dwadzieścia cztery metry, rura 20 dwanaście i pół" },
    counted: "Kształtki liczone",
    kitContent: "wszystkie kształtki i rury",
    kitEmpty: "Dodaj co najmniej jedną kształtkę albo rurę z długością.",
    packageHint: "Zeskanuj kod z opakowania kształtki albo rury. Znany kod od razu pyta o ilość.",
    vanAbout: "Dodaj to, co wozisz w aucie — kształtki w sztukach, rury w metrach. Nazwy jak we wpisach, żeby zużycie się odliczało.",
  },

  // Do zmiany pod własną robotę; nazwy z katalogu PEX/kanalizacja (`catalog.ts`), żeby sumy i ceny pasowały.
  kits: [
    {
      id: "kit-umywalka", name: "Podejście umywalki", forPoints: ["umywalka"],
      fittings: [{ name: "Kolano naścienne 16", qty: 2 }, { name: "Trójnik 16", qty: 2 }, { name: "Kolano 50/45°", qty: 1 }],
      pipes: [{ name: "Rura PEX 16×2", cm: 300 }, { name: "Rura PVC 50", cm: 100 }],
    },
    {
      id: "kit-wc", name: "Podejście WC (stelaż)", forPoints: ["wc-stelaz"],
      fittings: [{ name: "Kolano naścienne 16", qty: 1 }, { name: "Trójnik 16", qty: 1 }, { name: "Kolano 110/87°", qty: 1 }],
      pipes: [{ name: "Rura PEX 16×2", cm: 150 }, { name: "Rura PVC 110", cm: 100 }],
    },
    {
      id: "kit-zlew", name: "Podejście zlewu i zmywarki", forPoints: ["zlew"],
      fittings: [{ name: "Kolano naścienne 16", qty: 2 }, { name: "Trójnik 16", qty: 2 }, { name: "Trójnik 50/87°", qty: 1 }],
      pipes: [{ name: "Rura PEX 16×2", cm: 400 }, { name: "Rura PVC 50", cm: 150 }],
    },
  ],

  calculatorsAbout: "Liczby ze standardu firmy, norm i kart producentów — źródło pod każdym kalkulatorem. W razie wątpliwości — projekt albo kierownik budowy.",
  calculators: ["slope", "water-test", "volume", "expansion", "pressure", "threads"],
  protocol: "pressure",

  documents: {
    handoverTitle: {
      paper: { whole: "Protokół odbioru instalacji wodno-kanalizacyjnej", partial: "Protokół odbioru częściowego instalacji wodno-kanalizacyjnej" },
      text: { whole: "Protokół odbioru instalacji wod-kan", partial: "Protokół odbioru częściowego instalacji wod-kan" },
    },
    handoverAbout: "etapy, próby szczelności, uwagi, zdjęcia i podpisy",
  },

  // GUS nie podaje hydraulików osobno — to cała grupa 712.
  wages: { hourly: 36.3, group: "robotnicy robót wykończeniowych i pokrewni, razem z hydraulikami" },

  photoCaptions: ["Przed zakryciem", "Łazienka", "Kuchnia", "Kotłownia"],

  examples: {
    entryParts: "zdjęcie, nagranie, próbę, kształtki, etap, pomiar spadku albo kod",
    journalSearch: "rura, Lipowa, szczelność…",
    checklistSearch: "rura, szczelność, pompa…",
    checklistItem: "sprawdzić zawór przed płukaniem",
    topic: "Pompy ciepła",
    stage: "Kocioł i grzejniki",
    stageCheck: "Ciśnienie próby (bar)",
    stagePhoto: "Manometr na początku",
    photoCaption: "Łazienka, pion 58 cm od posadzki",
    planItem: "złączka w piwnicy",
    problemSolution: "wymieniona złączka",
    decision: "przesunąć stelaż WC o 20 cm w lewo",
    extraWork: "dodatkowy zawór pod zlewem",
    serviceCall: "cieknie syfon w łazience",
    serviceDone: "wymieniona uszczelka",
    shortage: "Rura PEX 16",
    vanPiece: "Kolano 16",
    vanLength: "Rura PEX 16×2",
    kit: "Podejście umywalki",
    pattern: "Łazienka, Kotłownia",
    pointType: "WC na stelażu",
    jobName: "Kowalski — kran",
    jobScope: "Wymiana baterii w kuchni",
    jobScopeMore: "przeciek pod zlewem",
    laborItem: "Wymiana baterii",
    laborPrice: "WC podwieszane: 350 zł",
    materialItem: "Bateria zlewozmywakowa",
    quoteTemplate: "Łazienka — biały montaż",
    spokenStage: "etap próba szczelności zrobiony",
  },
};
