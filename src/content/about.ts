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
    text: "Telefon i komputer łączą się ze sobą bezpośrednio, gdy oba mają otwartą aplikację, albo wymieniają się plikiem. Zmiany z dwóch urządzeń scalają się same, bez konfliktów.",
  },
  {
    icon: "lock",
    title: "Skarbiec na notatki prywatne",
    text: "Notatki prywatne są szyfrowane Twoim hasłem, z odblokowaniem odciskiem palca lub twarzą i kodem awaryjnym do wydruku. Nawet w kopii zapasowej zostają zaszyfrowane.",
  },
  {
    icon: "tools",
    title: "Praca hydraulika i elektryka w jednym miejscu",
    text: "Dziennik budowy, braki dyktowane głosem także bez internetu, protokół odbioru z podpisem klienta, pomiary instalacji elektrycznej, wyceny, faktury KSeF z kodem QR i analizator planów z zestawieniem materiałów.",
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
 * Tylko nowe funkcje, jedno krótkie zdanie na każdą: bez poprawek błędów, drobiazgów wyglądu i opisu działania
 * (to jest w `docs/opis/`). Przy wydaniu: pięć najważniejszych punktów idzie do `CHANGELOG` (dymek po
 * aktualizacji), a `since` znika: lista zostaje jako „Co nowego w wersji …”. Pierwsza nowość po wydaniu zaczyna nową
 * listę z `since` = dzień tego wydania.
 */
export const NEWS: { since?: string; groups: FeatureGroup[] } = {
  groups: [
    {
      title: "Praca: branże",
      items: [
        "Trasy przewodów, gniazda i włączniki na planach, z długością przewodów i liczbą sztuk w zestawieniu",
        "Zdjęcia ścian przed zakryciem przewodów, z listą braków w każdym pomieszczeniu",
        "Zdjęcia tras w PDF dla klienta",
        "Materiał z punktów elektryka w wycenie, z cenami z cennika",
        "Zestawy materiału dla siły, płyty, rolet, internetu i domofonu; nowe punkty: włącznik schodowy i czujnik ruchu",
        "Po podpisaniu pomiarów: termin przeglądu za 5 lat i nowy protokół z tych samych obwodów",
        "Rozdzielnica: obwody z punktów budowy, przewód, RCD i własna kolejność",
        "Opis rozdzielnicy i etykiety pod aparaty do druku",
        "Protokół pomiarów z układem sieci, oględzinami i zdjęciem miernika",
        "Pomiary wpisywane po kolei, jeden rodzaj wyniku dla wszystkich obwodów",
        "Przełącznik Hydraulik / Elektryk obok tytułu Pracy",
        "Praca dla elektryka: własne etapy, punkty, materiał i dokumenty",
        "Woda i prąd na jednej budowie",
        "Protokół pomiarów instalacji elektrycznej z podpisem i PDF",
        "Nowe kalkulatory elektryka: największa pętla zwarcia, moc mieszkania i wielkość rozdzielnicy",
        "Spadek napięcia razem z linią zasilającą i przekrój dla kilku przewodów razem",
        "Kalkulatory dla elektryka: spadek napięcia, przekrój i długość kabla",
        "Bez firmy: wyłącz „Wystawiam faktury” w Ustawieniach, a faktury i KSeF znikną z ekranu",
        "„Moja stawka” policzy, ile brać za godzinę",
        "Cennik z jednostkami: za metr, metr kwadratowy, punkt i godzinę",
        "Samouczek „Jak przełączać branże”",
      ],
    },
    {
      title: "Praca: budowa i dziennik",
      items: [
        "Zysk przy własnym zleceniu: ile zostaje po materiale, dojazdach i innych kosztach oraz ile to wychodzi na godzinę",
        "Logo firmy na górze wycen, protokołów i rozliczeń",
        "Zakres prac z wyceny w protokole odbioru i ostrzeżenie o nieodhaczonej liście przed podpisem",
        "Okno podpisu w języku dokumentu, z kwotą i zakresem, które klient podpisuje",
        "Karta budowy na komputerze w dwóch kolumnach: stan i przyciski obok zakładek",
        "Wycena w euro: walutę wybierasz przy zleceniu, a sumy w euro i w złotych są liczone osobno",
        "Dokumenty po niemiecku albo angielsku: protokoły, raport, wycena i lista materiału do hurtowni; budowa pamięta język",
        "Karta budowy na telefonie: dojazd, telefony, wpisy i raport w jednym rzędzie, więcej miejsca na treść",
        "Kosz na usunięte wpisy z budowy: przez 30 dni przywrócisz je razem ze zdjęciami",
        "Dyktowanie bez zasięgu proponuje nagranie głosowe",
        "Inne wpisy w trakcie próby szczelności: próba biegnie na karcie u góry Pracy",
        "Godziny na budowie osobno dla każdej osoby; raport pisze, kto ile pracował",
        "„Zakończ dzień” pyta o wyjście z budowy i zapisuje godziny jednym przyciskiem",
        "Powiadomienie rano w dniu terminu usterki i dzień po nim, gdy jest otwarta",
        "Usterki ze stanem naprawy, zdjęciami przed i po oraz listą w PDF",
        "Pytanie o numer ostatniej faktury po przywróceniu kopii na nowym telefonie",
        "Dane firmy w jednym miejscu: na wycenach, protokołach i fakturach",
        "Ostrzeżenie przy próbie powietrzem powyżej 3 bar",
        "Protokół odbioru w jednym oknie",
        "Brak materiału przypisany do miejsca na budowie",
        "Własna lista kontrolna wpisu dla każdego etapu",
        "Dyktowanie rur z metrami",
        "Zdjęcia w PDF i ZIP bez lokalizacji",
        "Kończąca się gwarancja na Dziś i w Terminach",
      ],
    },
    {
      title: "Praca: faktury i zlecenia",
      items: [
        "Dopisek „mechanizm podzielonej płatności” przy fakturach dla firm powyżej 15 000 zł",
        "Faktura bez VAT (stawka „zw”) dla zwolnionych, z podstawą zwolnienia",
        "Lista braków przed wystawieniem faktury i pytanie o zwolnienie z VAT",
        "Faktura prosto z rozliczenia budowy i wspólna lista faktur",
        "Wpłaty do faktur i częściowa zapłata, także na PDF",
        "„Do wgrania do KSeF” na Dziś",
        "Powiadomienie wieczorem przed terminem zlecenia",
      ],
    },
    {
      title: "Praca: plany",
      items: [
        "Plany z PDF i DXF z warstwami i szukaniem tekstu na rysunku",
        "Pomiar z lupą i przyciąganiem do linii",
        "Pinezki usterek na planie",
        "Porównanie dwóch wersji planu",
        "Zestawienie z kosztami i zamówienie materiału prosto z niego",
      ],
    },
    {
      title: "Praca: nauka",
      items: [
        "Fiszki z własnych pytań i limit nowych pytań dziennie",
        "30 pytań z dokumentacji KAN-therm",
      ],
    },
    {
      title: "Notatki",
      items: [
        "Nagranie głosowe przerwane zamknięciem aplikacji czeka na odzyskanie",
        "Własny szablon notatki dnia, tygodnia i miesiąca",
        "Scalanie podobnych notatek z podglądem",
        "Szukanie pokazuje najpierw najlepiej pasującą notatkę",
        "Wyszukiwanie w nazwach plików i polach notatek",
        "Link do wybranego akapitu",
        "Cofnij, ponów i „Poprzednia wersja” w edytorze",
        "Gotowe listy: zakupy, pakowanie, sprzątanie",
        "Eksport i import ZIP razem ze zdjęciami",
      ],
    },
    {
      title: "Dziś i Skrzynka",
      items: [
        "„Ten tydzień”: zmiany, terminy, zlecenia, dostawy i budowy z godzinami, dzień po dniu",
        "Umówione zlecenie na dziś i jutro oraz jutrzejsza zmiana zaraz po pracy",
        "Notatka dnia z Grafiku, np. adres, pod dzisiejszą zmianą",
        "Karty Dziś, które można ukryć i przestawić",
        "„Wszystkie na jutro” dla zaległych terminów",
        "„Odłóż do…” i lista „Odłożone” w Skrzynce",
        "Porządkowanie Skrzynki z klawiatury",
      ],
    },
    {
      title: "Terminy i przypomnienia",
      items: [
        "Czas trwania terminu, na przykład 10:00–11:30",
        "Godzina w terminie także z kropką: „jutro 7.30”, „pt 14.05”",
        "Alarmy telefonu do włączenia od razu przy ustawianiu terminu (aplikacja na Androida)",
        "„Ustaw po zmianie”, gdy termin wypada w pracy",
        "Lista terminów ze szczegółami obok",
        "Powtarzanie „pierwszy poniedziałek miesiąca” i „co kilka dni od wykonania”",
        "Terminy wpisywane słowami, np. „weekend” albo „za 2 tygodnie”",
        "Zmiana wielu terminów naraz i historia „Zrobione”",
        "Godziny ciszy, osobne na weekend",
      ],
    },
    {
      title: "Kalendarz i Grafik",
      items: [
        "W Grafiku jeden dzień może mieć dwie zmiany, a godziny i zarobek liczą obie",
        "Termin z czasem trwania jako blok na osi godzin, a wiele terminów całodniowych zwiniętych do „+3”",
        "Podwyżka od wybranego miesiąca: wcześniejsze zostają ze starą stawką",
        "Notatka z Grafiku, na przykład adres budowy, w panelu dnia w Kalendarzu",
        "Karta „Teraz w pracy” z następną zmianą",
        "Pasek wypłaty: wpisz kwotę brutto i porównaj ją z szacunkiem",
        "Nowy termin po stuknięciu w pustą godzinę",
        "Widok 3 dni na tablecie",
        "Zmiany z Grafiku widoczne w Kalendarzu",
        "Ostrzeżenia o wolnych niedzielach i limicie nadgodzin",
        "Wydruk grafiku",
      ],
    },
    {
      title: "Ćwiczenia i Długi",
      items: [
        "Wpisane serie wracają, nawet gdy telefon zamknie aplikację przed zapisem",
        "Szukanie długu po osobie albo opisie, a długów i faktur także w palecie poleceń",
        "Rekordy i wykres postępu",
        "Prowadzony trening, który można przerwać i wznowić",
        "Posiłek i trening dopisywane do minionych dni",
        "Pożyczki spłacane w ratach",
      ],
    },
    {
      title: "Skarbiec, kopie i synchronizacja",
      items: [
        "Szukanie w treści notatek prywatnych, gdy skarbiec jest odblokowany; zapytanie nigdzie się nie zapisuje",
        "Kopia wszystkich zdjęć i plików w częściach, na nowy telefon",
        "W aplikacji na Androida: codzienna kopia do wybranego folderu, która zostaje po odinstalowaniu",
        "W aplikacji na Androida: „Pobierz pełną kopię” zapisuje plik w telefonie, w miejscu, które wskażesz",
        "Szyfrowanie wszystkich kopii jednym hasłem, także automatycznych, z kodem awaryjnym",
        "Kopia zapasowa szyfrowana hasłem",
        "Kopia i raport prosto z ekranu awarii",
        "„Serwer nie odpowiada” z przyciskiem „Przenieś plikiem”, gdy synchronizacja stoi",
        "Data ostatniej synchronizacji każdego urządzenia",
        "Android: „Tu jestem”, dyktowanie i nagrania głosowe także w aplikacji zainstalowanej z pliku",
        "Android: przeniesienie danych z przeglądarki przy pierwszym uruchomieniu",
      ],
    },
    {
      title: "Wygląd i wygoda",
      items: [
        "Android: przytrzymaj ikonę, by od razu zrobić zdjęcie na budowę, wpis głosowy, nową notatkę albo zakończyć dzień",
        "Android: zdjęcia i tekst z innej aplikacji zapiszesz przez „Udostępnij” jako notatkę albo wpis z budowy",
        "Android: drukowanie i zapis do PDF raportów, protokołów, Kalendarza i Grafiku",
        "Zdjęcie do Skrzynki jednym przyciskiem na telefonie",
        "Android: PDF i DXF z innej aplikacji otwierasz prosto w Planach („Otwórz w” albo „Udostępnij”)",
        "Android: aplikacja sama mówi, że jest nowa wersja, i ma przycisk „Pobierz”",
        "Aplikacja na komputer z Windows do pobrania z tej strony: „Pobierz na komputer” w pasku bocznym",
        "Aplikacja na Androida do pobrania z tej strony: „Pobierz APK” obok „Zainstaluj”",
        "Osobne zakładki „Praca” i „Powiadomienia” w Ustawieniach",
        "Szukanie w Ustawieniach: wpisz „dyktowanie” albo „kopia” i przejdź prosto do właściwego miejsca",
        "„Gotowe do pracy bez zasięgu”: na Budowie i w „O aplikacji” widać, czy PDF-y i Plany są już w telefonie",
        "„+” zawsze pośrodku dolnego paska, a szukanie pod lupą u góry",
        "Płynne przejścia między zakładkami",
        "„Prywatność”, „Zgłoś problem” i licencje bibliotek w „O aplikacji”",
        "Termin zapisany razem z kalendarzem telefonu, gdy powiadomienie mogłoby nie przyjść",
        "„Offline” w nagłówku zamiast pigułki na przyciskach",
        "Samouczek pyta, do czego użyjesz aplikacji, i zostawia tylko potrzebne działy",
        "Lista „Co nowego” w tym oknie",
      ],
    },
    {
      title: "Do wypróbowania",
      items: [
        "Włączysz w Ustawieniach → Ogólne → Funkcje w przygotowaniu",
        "Kanwa: notatki i teksty połączone strzałkami",
        "Folder z notatkami na dysku komputera",
        "Szukanie po znaczeniu i podobne notatki",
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
      "„Ten tydzień”: siedem dni ze zmianami, terminami, zleceniami, dostawami i godzinami na budowach, z sumą godzin",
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
      "Czas trwania terminu, od 15 minut albo do wybranej godziny",
      "Wcześniejsze przypomnienie, „Odłóż” i „Odłóż do…”, zakończenie serii, dymek zbiorczy",
      "„Przegapione” i prognoza serii na najbliższe 7 dni",
      "Termin wyłapany z treści notatki jako podpowiedź",
      "W aplikacji na Androida alarmy telefonu z przyciskami, także gdy aplikacja jest zamknięta",
      "Poranne podsumowanie dnia, także bez szczegółów na zablokowanym ekranie",
    ],
  },
  {
    title: "Kalendarz",
    items: [
      "Miesiąc, dzień i oś godzin z terminem ze stuknięcia w godzinę; agenda miesiąca na telefonie",
      "Przeciąganie terminów, zmiany z grafiku w siatce, polskie święta",
      "Terminy z czasem trwania jako bloki na osi godzin, całodniowe w pasku nad nią",
      "Wydruk i eksport do .ics",
    ],
  },
  {
    title: "Grafik",
    items: [
      "Wiele grafików, rodzaje zmian, cykle i szablony tygodnia, malowanie pędzlem",
      "Dwie zmiany w jednym dniu",
      "Stawka od wybranego miesiąca, bez przeliczania minionych",
      "Rozliczenie godzin: nadgodziny, dodatek nocny i za 100%, okres rozliczeniowy, niepełny etat",
      "Ostrzeżenia Kodeksu pracy o wolnych niedzielach i limicie nadgodzin",
      "Cofnij i ponów, wydruk, eksport i udostępnianie grafiku",
    ],
  },
  {
    title: "Praca",
    items: [
      "Godziny na budowach: podział dnia między budowy, osobno dla każdej osoby w ekipie",
      "Dziennik budowy: wpisy ze zdjęciami (też z galerii z godziną zrobienia), usterki ze stanem naprawy i listą w PDF, etapy, plan na dziś, kosz na usunięte wpisy (30 dni)",
      "Braki materiału dyktowane głosem — także bez internetu — i jedna lista do hurtowni",
      "Materiał: katalog rur, kształtek, osprzętu i przewodów, zestawy, zużycie, materiał w aucie, punkty w pomieszczeniach",
      "Protokół odbioru z zakresem prac z wyceny i potwierdzenie wykonania jako PDF z podpisem klienta, raport dnia i tygodnia; protokoły, raport, wycena i lista materiału także po niemiecku i angielsku",
      "Klienci, wyceny jako dokument, w złotych albo w euro, cenniki z jednostką (zł/m², zł/pkt, zł/h), zaliczki i przypomnienia po wycenie; zlecenia własne z zyskiem widocznym tylko dla Ciebie",
      "Faktury KSeF z kodem QR, z VAT albo bez („zw”), także z rozliczenia budowy, sprawdzenie braków przed wystawieniem, wpłaty, korekty i zaszyfrowany eksport faktur",
      "Analizator planów z PDF, DXF i zdjęć: skala, warstwy, pomiar, trasy rur i przewodów, symbole hydrauliczne i elektryczne, rozpoznawanie opisów (OCR)",
      "Pinezki usterek na planie, porównanie wersji, zestawienie materiałów z kosztami do CSV, eksport PNG i PDF",
      "Dwie branże, hydraulik i elektryk: własne etapy, punkty, materiał i dokumenty; przełączasz je obok tytułu Pracy, branżę budowy zmienisz na jej karcie, a przy remoncie połączysz obie",
      "Rozdzielnica: obwody z punktów budowy, przewód i RCD przy obwodzie, opis na drzwiczki i etykiety do druku",
      "Protokół pomiarów instalacji elektrycznej: obwody, wyniki z miernika wpisywane po kolei i podpis, jako PDF; aplikacja zapisuje wyniki, a ocenia je osoba z uprawnieniami; po podpisie termin następnego przeglądu i nowy protokół z tych samych obwodów",
      "Kalkulatory hydraulika (spadek, próba, pojemność rur, rozszerzalność, ciśnienie, gwinty) i elektryka (spadek napięcia, przekrój z zabezpieczeniem, pętla zwarcia, długość kabla, moc mieszkania, wielkość rozdzielnicy) oraz „Moja stawka” za godzinę",
      "Kilometrówka, czas na budowie i plik budowy dla pomocnika",
      "Nauka do egzaminu z hydrauliki: quiz, powtórki, egzamin próbny, własne pytania i fiszki",
    ],
  },
  {
    title: "Ćwiczenia",
    items: [
      "Dziennik treningu: serie, ciężar, serie na czas, własne ćwiczenia, plany dni i prowadzony trening z przerwą, wznawiany po zamknięciu aplikacji razem z niezapisanymi seriami",
      "Podpowiedź progresji, zapas po serii, rozgrzewka, tydzień lżej, rekordy i szacowany 1RM",
      "Dieta: kalorie i białko, ulubione posiłki, powtórz wczoraj, średnia z 7 dni, cel białka z masy ciała",
      "Odżywki z przypomnieniami, masa ciała z wykresem, eksport CSV i podsumowanie miesiąca",
    ],
  },
  {
    title: "Długi",
    items: [
      "Pożyczki w obie strony, spłaty, raty i terminy zwrotu z przypomnieniem",
      "Szukanie po osobie i opisie, także z palety poleceń",
      "Zdjęcie dowodu, ukrywanie kwot, historia z saldem po każdym wpisie",
      "Wiadomość z rozliczeniem albo grzeczne przypomnienie, z numerem konta i BLIK-iem; PDF i CSV",
    ],
  },
  {
    title: "Skarbiec",
    items: [
      "Notatki prywatne szyfrowane hasłem, blokada po czasie i po schowaniu karty",
      "Szukanie w treści prywatnych przy odblokowanym skarbcu, bez zapisywania zapytania",
      "Odblokowanie biometrią, kod awaryjny do wydruku, szyfrogram do pobrania, naprawa uszkodzonego skarbca",
    ],
  },
  {
    title: "Dane i synchronizacja",
    items: [
      "Parowanie urządzeń kodem lub skanem, synchronizacja bezpośrednia albo plikiem",
      "Pełna kopia JSON, codzienne kopie na urządzeniu, zapis kopii do wybranego pliku, „Wyślij kopię”",
      "Na Androidzie codzienna kopia do folderu telefonu, z 7 ostatnich dni, zostaje po odinstalowaniu aplikacji",
      "Szyfrowanie kopii hasłem: jednej albo wszystkich, także automatycznych, z kodem awaryjnym",
      "Kopia wszystkich zdjęć i plików w częściach, do przeniesienia na nowy telefon",
      "Przywracanie z podglądem i kopią „przed przywróceniem”, ostrzeżenia przed uszkodzonymi danymi",
    ],
  },
  {
    title: "Wygląd i wygoda",
    items: [
      "Piętnaście stylów (m.in. Zeszyt, Tablica, Witraż, Wiśnia, Hydraulika, Matryca), każdy w wersji jasnej i ciemnej",
      "Zestawy wyglądu jednym stuknięciem, własny motyw, kod wyglądu do udostępnienia",
      "Paleta poleceń, szukanie w Ustawieniach, skróty klawiszowe, tryb skupienia, statystyki, ukrywanie działów",
      "Samouczek na start, który pyta, do czego użyjesz aplikacji, i zostawia tylko potrzebne działy; przewodniki po Pracy i przełączaniu branż",
      "Prywatność opisana po ludzku i „Zgłoś problem” z raportem, który widzisz przed wysłaniem",
      "Praca bez zasięgu: aplikacja mówi, czy ma wszystkie pliki, i dociąga brakujące",
      "Aplikacja do zainstalowania (PWA) i aplikacja na Androida (plik APK do pobrania obok „Zainstaluj”, informacja o nowej wersji, otwieranie PDF i DXF z innych aplikacji, udostępnianie zdjęć i tekstu do NOTEK, skróty pod ikoną, drukowanie), osobna aplikacja na komputer z Windows, widżet i skrzynka na ikonie",
    ],
  },
];
