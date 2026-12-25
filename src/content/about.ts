/**
 * Treść okna „O aplikacji”: co wyróżnia aplikację i spis funkcji działami. Tylko funkcje, które są w kodzie
 * (źródło: `opis.md` i `docs/opis/`) — przy nowej funkcji dopisz ją w dwóch miejscach: w `NEWS` i w jej dziale
 * w `FEATURE_GROUPS` (zasada z `CLAUDE.md`).
 */

export const AUTHOR_LINE = "Made by Grzegorz K.";

export interface Highlight {
  /** Nazwa ikony z `ICONS` w `AboutDialog.tsx`. */
  icon: "offline" | "lock" | "sync" | "tools" | "shifts" | "backup" | "links" | "style";
  title: string;
  text: string;
}

/** Co odróżnia aplikację od typowych notatników i organizerów ze sklepu albo z internetu. */
export const HIGHLIGHTS: Highlight[] = [
  {
    icon: "offline",
    title: "Działa bez internetu i bez konta",
    text: "Wszystko zapisuje się na Twoim urządzeniu. Nie trzeba się rejestrować ani logować, a brak zasięgu na budowie czy w piwnicy niczego nie blokuje.",
  },
  {
    icon: "sync",
    title: "Synchronizacja bez cudzej chmury",
    text: "Telefon i komputer łączą się ze sobą bezpośrednio albo przez przekaźnik szyfrowany od końca do końca — przekaźnik nie widzi treści. Zmiany z dwóch urządzeń scalają się same, bez konfliktów.",
  },
  {
    icon: "lock",
    title: "Skarbiec na notatki prywatne",
    text: "Notatki prywatne są szyfrowane Twoim hasłem, z odblokowaniem odciskiem palca lub twarzą i kodem awaryjnym do wydruku. Nawet w kopii zapasowej zostają zaszyfrowane.",
  },
  {
    icon: "tools",
    title: "Praca hydraulika i elektryka w jednym miejscu",
    text: "Dziennik budowy, braki dyktowane głosem także bez internetu, protokół odbioru z podpisem klienta, pomiary instalacji elektrycznej, wyceny, faktury KSeF z kodem QR i analizator planów hydraulicznych z zestawieniem materiałów.",
  },
  {
    icon: "shifts",
    title: "Grafik zmian, który liczy",
    text: "Grafik z cyklami i szablonami, polskie święta, nadgodziny, dodatek nocny, okres rozliczeniowy i niepełny etat — zamiast osobnej aplikacji i arkusza.",
  },
  {
    icon: "backup",
    title: "Dane, które nie giną",
    text: "Codzienne kopie zapasowe na urządzeniu, kopia przed każdym przywróceniem, podgląd zakresu przed wczytaniem i zgodność ze starszymi wersjami aplikacji.",
  },
  {
    icon: "links",
    title: "Sieć wiedzy jak w programach dla zaawansowanych",
    text: "Linki [[między notatkami]], aliasy, osadzanie notatek i bloków, lokalny graf, notatki tygodnia i miesiąca, wzory matematyczne i diagramy.",
  },
  {
    icon: "style",
    title: "Wygląd po Twojemu",
    text: "Piętnaście stylów, każdy w wersji jasnej i ciemnej, pięć z ruchomym tłem, czarne tło OLED, motyw pory roku, przejście na ciemny styl o zachodzie słońca i wiele krojów pisma. Po polsku od pierwszego dnia, z dbałością o dostępność.",
  },
];

interface FeatureGroup {
  title: string;
  items: string[];
}

/**
 * „Co nowego” w oknie: zmiany od ostatniego wydania z `changelog.ts`, na bieżąco, działami; w dziale najnowsze na górze.
 * Zdania dla użytkownika, nie commity. Przy wydaniu: pięć najważniejszych punktów idzie do `CHANGELOG` (dymek po
 * aktualizacji), a tu zaczyna się nowa lista z nową datą `since`.
 */
export const NEWS: { since: string; groups: FeatureGroup[] } = {
  since: "10 grudnia 2026",
  groups: [
    {
      title: "Notatki",
      items: [
        "Na telefonie krzyżyk w otwartej notatce jest znowu widoczny; wcześniej zasłaniał go nagłówek edytora",
        "Pola notatki uzupełnisz w edytorze, a typ pola możesz zmienić bez utraty pasujących wartości",
        "Własny szablon notatki dnia, tygodnia i miesiąca",
        "Wyszukiwanie zagląda do nazw plików i pól; nowe filtry brak:linków i ma:pusty-link",
        "Po scaleniu notatek stare linki działają dalej, a panel „Linki” pokazuje też linki do akapitów",
        "Zwinięte podzadania zostają zwinięte; pozycję listy przeciągniesz razem z podzadaniami",
        "Eksport ZIP zabiera zdjęcia, a import wczytuje je z powrotem",
        "Wklejony albo upuszczony obraz trafia w miejsce kursora; tekst ze stron zachowuje tabele i listy",
        "„Scal…” z podglądem przy podobnych notatkach i „Możliwe duplikaty” w Skrzynce",
        "Cofnij i ponów w edytorze, „Poprzednia wersja”, gotowe listy (zakupy, pakowanie, sprzątanie) oraz data i godzina jednym stuknięciem",
        "Podfolder nie znika z listy, gdy na innym telefonie usunięto jego folder nadrzędny",
        "„Link do tego akapitu” w menu „/” i zwijanie gałęzi etykiet w pasku bocznym",
        "„Odznacz wszystkie” na liście, którą wypełniasz co jakiś czas, oraz „Cofnij” po przeniesieniu zaznaczenia do nowej notatki",
        "„Cofnij” w edytorze nie usuwa już tekstu, który przyszedł z drugiego urządzenia",
      ],
    },
    {
      title: "Dziś i Skrzynka",
      items: [
        "Każdą kartę Dziś można ukryć i przestawić",
        "„Wszystkie na jutro” przekłada zaległe terminy naraz, z jednym „Cofnij”",
        "Notatka z terminem nie zalega już w Skrzynce; „Odłóż do…” i lista „Odłożone”",
        "Porządkowanie Skrzynki z klawiatury i jej osobne sortowanie",
        "Na szerokim ekranie Dziś ma dwie kolumny, a wiersz „Jutro” pokazuje dostawy i serwis",
        "Notatki tygodnia i miesiąca pod ręką na Dziś",
      ],
    },
    {
      title: "Terminy i przypomnienia",
      items: [
        "Terminy zaczynają od listy także na komputerze, a na szerokim ekranie szczegóły wybranego terminu widać obok",
        "Na telefonie przypomnienie zajmuje jeden wiersz i czeka, aż skończysz pisać albo zamkniesz okno",
        "Przypomnienie o liście mówi, ile zrobione i co następne",
        "Powtarzanie „pierwszy poniedziałek miesiąca” i „co N dni od wykonania”",
        "Powtarzanie i datę wpiszesz słowami, np. „weekend” albo „za 2 tygodnie”",
        "Akcje na wielu zaznaczonych terminach, filtr i historia „Zrobione”",
        "„Wcześniej” w oknie „Nowy termin”; „Nowy termin…” i „Przypomnij o tej notatce…” w palecie poleceń",
        "Ctrl+Enter w tytule nowego terminu nie tworzy już dwóch terminów",
        "Godziny ciszy z osobnym oknem na weekend",
        "„Gotowe” w dymku przypomnienia odhacza też to, czego dotyczy, np. odżywkę",
        "Usunięty albo przestawiony termin nie wraca już przez stary dymek przypomnienia",
        "Kilka otwartych kart aplikacji nie dubluje powiadomień",
        "Ustawione „Wcześniej” widać na znaczniku terminu w kaflu notatki",
      ],
    },
    {
      title: "Kalendarz i Grafik",
      items: [
        "Karta „Teraz w pracy” mieści się na każdym ekranie i pokazuje następną zmianę",
        "Stuknięcie w pustą godzinę zakłada termin; przeciąganie co 15 minut i widok 3 dni na tablecie",
        "Ostrzeżenia Kodeksu pracy: wolna niedziela raz na 4 tygodnie i roczny limit nadgodzin",
        "Oś dnia zwija długie puste godziny do jednego wiersza, np. „10:00–17:00 wolne”; stuknij go, żeby je rozwinąć",
        "W Kalendarzu każdy dzień miesiąca ma własne pole, także ten bez terminów",
        "Zmiany z Grafiku widać w Kalendarzu jako pasek koloru na dole dnia, a urlop i wolne jako pasek przerywany",
        "Po nałożeniu cyklu dni w Grafiku wypełniają się falą od pierwszego",
        "Wydruk grafiku",
        "„Koniec zmiany teraz” w palecie poleceń z każdego widoku",
        "Grafik na telefonie zaczyna się wyżej, a „Miesiąc w liczbach” jest zwinięty, dopóki go nie otworzysz",
        "Alarm „Koniec zmiany” w aplikacji na Androida działa także na starszych telefonach",
        "Seria „co rok” od 29 lutego w pliku .ics zostaje w lutym",
      ],
    },
    {
      title: "Praca: branże",
      items: [
        "Cennik robocizny z jednostką: zł/m², zł/m, zł/pkt, zł/h — przechodzi do wyceny, PDF-u i faktury",
        "„Moja stawka” policzy z zarobku, składek, kosztów i płatnych godzin, ile brać za godzinę; średnią GUS wstawisz jednym stuknięciem",
        "Rury i przewody z cennika wchodzą do wyceny w metrach, a nie w sztukach",
        "Poprawiony wynik izolacji w protokole pomiarów nie przejmuje znaku „>” po poprzedniej liczbie",
        "Praca dla elektryka: etapy, punkty, osprzęt i przewody, listy oraz dokumenty z jego słowami",
        "Branże włączysz i wyłączysz w Ustawieniach; budowie wybierzesz branżę przy zakładaniu i zmienisz ją na karcie, z „Cofnij”",
        "Samouczek „Jak przełączać branże” w Ustawieniach i na końcu przewodnika po Pracy",
        "Protokół pomiarów instalacji elektrycznej: obwody, wyniki z miernika, podpis i PDF",
        "Kalkulatory dla elektryka: spadek napięcia, przekrój z zabezpieczeniem i długość kabla z zapasem",
        "Woda i prąd na jednej budowie: etapy i punkty drugiej branży dołożysz do listy",
        "Zmiana branży zostawia zrobione i własne etapy, etapy z wpisaną kwotą, punkty, materiał i wpisy",
        "Pomiary wracają od pomocnika w pliku budowy; aplikacja ostrzega, gdy zrobiono je innego dnia albo innym miernikiem",
        "Braki, zestawy, kalkulatory i przypomnienia podpowiadają rzeczy z branży danej budowy",
      ],
    },
    {
      title: "Praca: budowa i dziennik",
      items: [
        "Przycisk „Z pliku” w oknie „Nowa budowa” mieści się na telefonie",
        "Kafel „Usterka” z aparatem, stany naprawy, zdjęcia przed i po oraz lista usterek w PDF",
        "Protokół odbioru w jednym oknie, z ostrzeżeniem „Zmieniono po podpisie”; zdjęcie w protokole próby",
        "Brak materiału przypisany do miejsca na budowie",
        "Zdjęcia w PDF i ZIP bez lokalizacji",
        "Kolejka zdjęć pokazuje stan każdego zdjęcia, z „Ponów zapis” i „Anuluj”",
        "Własna lista kontrolna wpisu dla każdego etapu i dyktowanie rur z metrami",
        "Usunięcie budowy, etapu i tematu cofniesz w całości",
        "Karta budowy ma „Papiery” w trzech grupach, a zlecenie własną zakładkę „Zlecenie”",
        "Na pierwszej budowie braki podpowiada katalog, zanim uzbiera się Twoja historia",
        "Budowa z pliku zachowuje kolejność etapów nadawcy i nie zawiera kwot",
        "Po zapisaniu raportu PDF widać, ilu zdjęć w nim nie ma i dlaczego",
      ],
    },
    {
      title: "Praca: faktury i zlecenia",
      items: [
        "Faktura prosto z rozliczenia budowy, wspólna lista faktur i „Do wgrania do KSeF” na Dziś",
        "Wpłaty do faktur i częściowa zapłata; Należności pokazują, ile zostało",
        "Kwoty zleceń i klientów po korekcie; zlecenie z anulowaną fakturą wraca do „Do wystawienia”",
        "Powiadomienie wieczorem przed terminem zlecenia i wybór miesiąca w przeglądzie wycen",
        "Pytanie przed wystawieniem drugiej faktury i sprawdzanie numeru konta",
        "Robota „wg stawki” wchodzi do wyceny z ceną godziny z tej budowy",
        "Równe linie w tabelach PDF wyceny",
      ],
    },
    {
      title: "Praca: plany",
      items: [
        "Plany z PDF i DXF: ostry obraz przy każdym powiększeniu, warstwy i szukanie tekstu na rysunku",
        "Pomiar z przyciąganiem do linii i lupą, skala z rysunku",
        "Znaczniki i pinezki usterek w kolorze stanu, bez wychodzenia z planu",
        "Porównanie dwóch wersji planu, eksport PNG i PDF w wybranej rozdzielczości",
        "Zestawienie z kosztami i zapasem na docinki; wszystkie strony PDF naraz",
        "Zamówienie materiału prosto z zestawienia, a analizy budowy pod ręką na jej karcie",
        "Wczytywanie dużego rysunku pokazuje postęp i można je przerwać",
      ],
    },
    {
      title: "Praca: nauka",
      items: [
        "Limit nowych pytań dziennie, fiszki z własnych pytań i podpowiedź przy często mylonych",
        "30 pytań z dokumentacji KAN-therm; przerwana runda zachowuje odpowiedzi",
        "„Jak poszło?” po odpowiedzi: „Powtórz jutro” albo „Umiem”",
      ],
    },
    {
      title: "Ćwiczenia i Długi",
      items: [
        "Rekordy i wykres postępu z osią dat; „Użyj ostatnich” bierze liczbę serii z planu",
        "Prowadzony trening wznawia się po zamknięciu aplikacji; przerwa po każdej serii i „Wstecz”",
        "Posiłek i trening dopiszesz do dowolnego dnia z ostatnich 60; odżywki w CSV",
        "Długi: trwająca pożyczka w ratach, zaległe osoby na górze i „Ponów za 7 dni”",
        "Zmianę odżywki cofniesz razem z jej przypomnieniem",
      ],
    },
    {
      title: "Skarbiec, kopie i synchronizacja",
      items: [
        "Ustawienia synchronizacji otwierają się także bez internetu",
        "Kopia zabiera własne ćwiczenia razem z treningami i pamięta zmienione zestawy materiału",
        "Kopia dzienna nie pokaże notatki prywatnej bez odblokowania skarbca",
        "Przeniesienie notatki do skarbca ukrywa też jej aliasy, pola własne, historię wersji i tytuł w historii powiadomień — na każdym urządzeniu",
        "Pełna kopia szyfrowana hasłem",
        "Naprawa uszkodzonego skarbca i usuwanie biometrii w Ustawieniach; „Prywatne” w pasku bocznym",
        "Ostatnia synchronizacja każdego urządzenia, „Brak wymiany od N dni” i ostrzeżenie o rozmiarze notatek",
        "Android: przeniesienie danych z przeglądarki przy pierwszym uruchomieniu",
        "Kopia zawiera historię zmian wpisów Dziennika, wszystkie analizy planów i pomiary instalacji",
        "Przywracanie mówi, ilu plików brakowało w kopii",
        "Błąd przy wczytywaniu strony nie podpowiada już kasowania danych",
      ],
    },
    {
      title: "Wygląd, dostępność i szybkość",
      items: [
        "Słaby zasięg przy otwieraniu nie wyłącza już całej aplikacji: brakuje najwyżej jednego dodatku albo okna",
        "Na małym telefonie główny przycisk w pustej Pracy, Ćwiczeniach i Grafiku widać bez przewijania, a zakładki Ustawień mają równe odstępy",
        "Strzałki na klawiaturze w kolejnych zakładkach i grupach wyboru",
        "Raport diagnostyczny mierzy szybkość reakcji w każdym dziale — tylko na urządzeniu",
        "Lista „Co nowego” w tym oknie",
        "Treść zakładki wjeżdża z tej strony, w którą przechodzisz, a „Cofnij” oddaje notatkę, termin i dług na swoje miejsce i krótko je podświetla",
        "Zaznaczenie zakładki płynnie przejeżdża do tej, którą wybierzesz",
        "Należności, suma wyceny oraz kalorie i białko przeliczają się na Twoich oczach po każdej zmianie",
        "Na telefonie „+” stoi zawsze pośrodku dolnego paska, a szukanie jest pod lupą u góry",
        "Pole szukania mówi, co przeszukuje, np. „Szukaj terminów…” albo „Szukaj w Skrzynce…”",
        "Na małym telefonie puste listy mieszczą się w całości nad dolnym paskiem",
        "Zachęta do instalacji zajmuje jeden wiersz i pojawia się dopiero po trzech dniach używania",
        "Większy tekst na telefonie i wygodniejsza szerokość wiersza w edytorze i czytniku",
        "Lepszy kontrast, czytelniejsze nazwy przycisków i obsługa wymuszonych kolorów systemu",
        "Samouczek w trzech kartach i szybszy start aplikacji",
        "„Wstecz” na telefonie zamyka kolejne okna bez pustego kroku",
        "Po zamknięciu okna klawiatura i czytnik ekranu wracają tam, skąd je otwarto",
      ],
    },
    {
      title: "Do wypróbowania",
      items: [
        "Włączysz w Ustawieniach → Ogólne → Funkcje w przygotowaniu",
        "Kanwa: notatki, teksty i linki połączone strzałkami z opisem, zaznaczanie wielu kart, minimapa i eksport PNG",
        "Folder z notatkami .md na dysku komputera, zgodny w obie strony, razem z obrazami",
        "Szukanie po znaczeniu i podobne notatki — model działa na urządzeniu",
      ],
    },
  ],
};

/** Wszystkie funkcje, działami — w kolejności z paska bocznego. */
export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    title: "Notatki",
    items: [
      "Edytor Markdown z podglądem na żywo, listy zadań z podzadaniami, kolorowanie kodu, wzory matematyczne i diagramy Mermaid",
      "Linki [[…]] z aliasami, osadzanie notatek i bloków ^id, lokalny graf i boczny panel powiązań, podgląd notatki „Obok”",
      "Notatki tygodnia i miesiąca, wyodrębnianie zaznaczenia do nowej notatki, szablony ze zmiennymi",
      "Scalanie duplikatów z podglądem, własny szablon notatki dnia, tygodnia i miesiąca",
      "Etykiety zagnieżdżone, foldery, przypięcia, archiwum i kosz z „Cofnij”",
      "Właściwości notatek (własne pola), widoki: kafle, lista, tablica, tabela i galeria; zapisane widoki i zapytania osadzone w notatce",
      "Szybkie wyszukiwanie z filtrami (np. pole>5, ścieżka:, brak:linków, ma:prywatne), także w nazwach plików i bez polskich znaków",
      "Oś czasu i porównanie wersji notatki, podpowiedź duplikatu, spis treści",
      "Zdjęcia z opisem, podgląd PDF, pliki przeciągnięte na edytor, notatka głosowa",
      "Import z innych aplikacji (także ZIP) ze sprawdzeniem przed zapisem i „Cofnij ostatni import”; eksport ZIP ze zdjęciami",
    ],
  },
  {
    title: "Dziś i Skrzynka",
    items: [
      "Ekran dnia: zmiana z grafiku, zaległe i dzisiejsze terminy, należności, powtórki, notatka dnia i podgląd jutra",
      "Karty do wyboru i ułożenia na każdym urządzeniu, „Wszystkie na jutro” dla zaległych",
      "Skrzynka do szybkiego zapisu myśli — także dyktowaniem — z trybem porządkowania, „Odłóż do…” i listą „Odłożone”",
    ],
  },
  {
    title: "Terminy i przypomnienia",
    items: [
      "Przypomnienia jednorazowe i serie (co dzień, tydzień, miesiąc, np. pierwszy poniedziałek, od wykonania, względem grafiku), z datą końca",
      "Lista ze szczegółami terminu obok albo kafle, do wyboru na każdym urządzeniu",
      "Akcje na wielu terminach naraz, filtr i historia „Zrobione”",
      "Wcześniejsze przypomnienie, „Odłóż” i „Odłóż do…”, zakończenie serii, dymek zbiorczy",
      "„Przegapione” i prognoza serii na najbliższe 7 dni",
      "Termin wyłapany z treści notatki jako podpowiedź",
      "Powiadomienia push z przyciskami akcji; w aplikacji na Androida — alarmy telefonu",
    ],
  },
  {
    title: "Kalendarz",
    items: [
      "Miesiąc, dzień i oś godzin z terminem ze stuknięcia w godzinę; agenda miesiąca na telefonie",
      "Przeciąganie terminów, zmiany z grafiku w siatce, polskie święta",
      "Wydruk i eksport do .ics",
    ],
  },
  {
    title: "Grafik",
    items: [
      "Wiele grafików, rodzaje zmian, cykle i szablony tygodnia, malowanie pędzlem",
      "Rozliczenie godzin: nadgodziny, dodatek nocny i za 100%, okres rozliczeniowy, niepełny etat",
      "Ostrzeżenia Kodeksu pracy o wolnych niedzielach i limicie nadgodzin",
      "Cofnij i ponów, wydruk, eksport i udostępnianie grafiku",
    ],
  },
  {
    title: "Praca",
    items: [
      "Dziennik budowy: wpisy ze zdjęciami (też z galerii z godziną zrobienia), usterki ze stanem naprawy i listą w PDF, etapy, plan na dziś",
      "Braki materiału dyktowane głosem — także bez internetu — i jedna lista do hurtowni",
      "Materiał: katalog rur, kształtek, osprzętu i przewodów, zestawy, zużycie, materiał w aucie, punkty w pomieszczeniach",
      "Protokół odbioru i potwierdzenie wykonania jako PDF z podpisem klienta, raport dnia i tygodnia",
      "Klienci, wyceny jako dokument, cenniki z jednostką (zł/m², zł/pkt, zł/h), zaliczki i przypomnienia po wycenie; zlecenia własne (fuchy)",
      "Faktury KSeF z kodem QR, także z rozliczenia budowy, wpłaty, korekty i zaszyfrowany eksport faktur",
      "Analizator planów hydraulicznych z PDF, DXF i zdjęć: skala, warstwy, pomiar, trasy, rozpoznawanie opisów (OCR), symbole",
      "Pinezki usterek na planie, porównanie wersji, zestawienie materiałów z kosztami do CSV, eksport PNG i PDF",
      "Dwie branże, hydraulik i elektryk: własne etapy, punkty, materiał i dokumenty; włączasz je w Ustawieniach, branżę budowy zmienisz na jej karcie, a przy remoncie połączysz obie",
      "Protokół pomiarów instalacji elektrycznej: obwody, wyniki z miernika i podpis, jako PDF; aplikacja zapisuje wyniki, a ocenia je osoba z uprawnieniami",
      "Kalkulatory hydraulika (spadek, próba, pojemność rur, rozszerzalność, ciśnienie, gwinty) i elektryka (spadek napięcia, przekrój z zabezpieczeniem, długość kabla) oraz „Moja stawka” za godzinę",
      "Kilometrówka, czas na budowie i plik budowy dla pomocnika",
      "Nauka do egzaminu z hydrauliki: quiz, powtórki, egzamin próbny, własne pytania i fiszki",
    ],
  },
  {
    title: "Ćwiczenia",
    items: [
      "Dziennik treningu: serie, ciężar, serie na czas, własne ćwiczenia, plany dni i prowadzony trening z przerwą, wznawiany po zamknięciu aplikacji",
      "Podpowiedź progresji, zapas po serii, rozgrzewka, tydzień lżej, rekordy i szacowany 1RM",
      "Dieta: kalorie i białko, ulubione posiłki, powtórz wczoraj, średnia z 7 dni, cel białka z masy ciała",
      "Odżywki z przypomnieniami, masa ciała z wykresem, eksport CSV i podsumowanie miesiąca",
    ],
  },
  {
    title: "Długi",
    items: [
      "Pożyczki w obie strony, spłaty, raty i terminy zwrotu z przypomnieniem",
      "Zdjęcie dowodu, ukrywanie kwot, historia z saldem po każdym wpisie",
      "Wiadomość z rozliczeniem albo grzeczne przypomnienie, z numerem konta i BLIK-iem; PDF i CSV",
    ],
  },
  {
    title: "Skarbiec",
    items: [
      "Notatki prywatne szyfrowane hasłem, blokada po czasie i po schowaniu karty",
      "Odblokowanie biometrią, kod awaryjny do wydruku, szyfrogram do pobrania, naprawa uszkodzonego skarbca",
    ],
  },
  {
    title: "Dane i synchronizacja",
    items: [
      "Parowanie urządzeń kodem lub skanem, synchronizacja bezpośrednia albo przez szyfrowany przekaźnik",
      "Pełna kopia JSON, także szyfrowana hasłem, codzienne kopie na urządzeniu, zapis kopii do wybranego pliku, „Wyślij kopię”",
      "Przywracanie z podglądem i kopią „przed przywróceniem”, ostrzeżenia przed uszkodzonymi danymi",
    ],
  },
  {
    title: "Wygląd i wygoda",
    items: [
      "Piętnaście stylów (m.in. Zeszyt, Tablica, Witraż, Wiśnia, Hydraulika, Matryca), każdy w wersji jasnej i ciemnej",
      "Zestawy wyglądu jednym stuknięciem, własny motyw, kod wyglądu do udostępnienia",
      "Paleta poleceń, skróty klawiszowe, tryb skupienia, statystyki, ukrywanie działów",
      "Samouczek na start i przewodniki po Pracy oraz przełączaniu branż",
      "Aplikacja do zainstalowania (PWA) i aplikacja na Androida, widżet i skrzynka na ikonie",
    ],
  },
];
