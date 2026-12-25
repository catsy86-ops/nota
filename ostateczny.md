# Ostateczny plan aplikacji NOTKI

> **Od 2026-12-25 wykonujemy `docs/plan-gotowa-dla-ludzi-2026-12-25.md`.** Ten plik zostaje spisem pomysłów na później.
>
> Stan na 2026-12-24, gałąź `wip/mobile-fala1`: zbiera wszystko, co zostało do zrobienia.
> Szczegóły starszych punktów są w `docs/plan-dopracowanie-2026-12-18.md` (Fale 4–5) i `docs/plan-koncowy-2026-12-16.md` (część D).

**Skąd punkty.** Świeże zrzuty 21 ekranów z danymi (390 i 1440 px, 24.12), kod, otwarte punkty planów i „Ograniczenia” z `docs/opis/`. Przy każdej usterce jest dowód. Pomysły, które aplikacja już ma, zostały odrzucone.

**Rozmiar:** S — mała zmiana w 1–3 plikach, M — jeden dział, L — kilka działów albo zmiana danych.
**Znaki:** 🔴 błąd, 🎨 wygląd, ✨ ruch, 👍 wygoda, 🧩 nowa funkcja, 🔧 kod i testy, 👤 potrzebny właściciel.

## W skrócie

1. **Najpierw naprawić** to, co przeszkadza codziennie: dymek zaległego terminu zasłania 1/5 ekranu, karta „Teraz w pracy” się rozpada, a siatka Grafiku na telefonie zaczyna się za nisko.
2. **Potem układ**: mniej pustego miejsca na komputerze, „+” zawsze w tym samym miejscu, widoczne dni w Kalendarzu.
3. **Potem ruch**: osiem przejść, które pokazują, skąd i dokąd coś idzie, plus mikrointerakcje przy „Gotowe”, zapisie i zmianach w Grafiku.
4. **Potem wygoda i rozbudowa** działów.
5. **Na końcu wydanie 1.0**: testy, telefon, APK.

---

## Etap 1 — naprawić 🔴

| # | Co jest źle (dowód) | Jak naprawić | Gdzie | Rozmiar |
|---|---|---|---|---|
| 1.1 | Dymek zaległego terminu zasłania górę ekranu w każdym dziale, także pole w oknie „Nowy termin”, tytuł otwartej notatki i zakładki Ustawień (wszystkie zrzuty telefonu) | ✅ 24.12. Na telefonie jeden niski wiersz: tytuł, „Gotowe”, rozwinięcie. Przy otwartym oknie albo klawiaturze czeka. Termin zaległy ponad dobę tylko raz dziennie; potem wystarcza licznik przy „Terminy” | `src/components/useReminderNotifications.ts` | M |
| 1.2 | W dymku i w powiadomieniu systemowym widać surowy zapis: „- [ ] zawór kulowy - [x] kolanka” | ✅ 24.12. Czysty tekst; dla listy „1 z 2 zrobione · zawór kulowy” | tam samo (linie 259 i 284), `plainText` z `lib/ai/passages.ts` przenieść do wspólnego `lib` | S |
| 1.3 | „Teraz w pracy” na komputerze: tekst ściśnięty do dwóch liter, „Potem: …” ucięte (zrzut 1440 px) | ✅ 24.12. Układ według szerokości karty (`@container`), nie okna (`sm:`) | `src/components/shifts/NowCard.tsx` | S |
| 1.4 | Grafik na telefonie: siatka zaczyna się na 561 px, limit 420 (`e2e/layout-fold.spec.ts` pada, także osobno) | ✅ 24.12. Podpowiedź w jednym wierszu pod siatką albo po pierwszym stuknięciu dnia | `src/components/shifts/ShiftsView.tsx` | S |
| 1.5 | Ustawienia → Synchronizacja nie otwierała się offline w PWA | ✅ 24.12, z testem pilnującym wszystkich paczek offline | `vite.config.ts`, `e2e/bundle.spec.ts` | — |
| 1.6 | Zrzuty wzorcowe przepuszczają zmiany tekstu: wzorzec Terminów na komputerze ma napis „Brak przypomnień”, którego nie ma już w kodzie, a test przechodzi | ✅ 24.12. Obok progu 1% limit 50 pikseli; wzorce odświeżone, są też zrzuty z danymi dla Terminów, Długów, Ćwiczeń i Grafiku | `e2e/helpers/visual.ts` | M |
| 1.7 | Praca: chip „0/18 tematów” pojawia się nad zakładkami i zsuwa je o ok. 50 px przy przejściu Budowa → Dziennik | ✅ 24.12. Chip tylko w zakładce Nauka | `src/components/study/StudyView.tsx` | S |
| 1.8 | Pigułka „Zapisano” leży na przyciskach „Gotowe” i na tekście pustych ekranów | ✅ 24.12. W nagłówku obok logo, w stałym miejscu | `src/components/OfflineStatus.tsx` | S |
| 1.9 | Kosz na telefonie: „Usunięcie za 29 dni” ucięte na krawędzi kafla | ✅ 24.12. Krótszy tekst „29 dni” z ikoną, pełny w opisie dla czytnika | `src/lib/trashCountdownLabels.ts` | S |
| 1.10 | Długi na telefonie: przycisk zamknięcia dymku „Cofnij” wisi poza dymkiem, a dymek zakrywa pola formularza | ✅ 24.12. Dymek nad dolnym paskiem, „×” w środku | `src/components/ui/sonner.tsx` | S |
| 1.11 | Okno „Cykl zmian” na komputerze: przyklejony przycisk przykrywa tekst pod sobą | ✅ 24.12. Pełne tło stopki i odstęp na końcu treści | `src/components/shifts/PatternDialog.tsx:233` | S |
| 1.12 | Ctrl+Enter w tytule nowego terminu tworzył dwa terminy | ✅ 24.12, z testem | `src/components/calendar/ReminderQuickAddDialog.tsx` | — |
| 1.13 | Paleta w Grafiku ma dwie osobne grupy „Grafik” | ✅ 24.12. Połączyć w jedną | `src/components/CommandPalette.tsx` | S |
| 1.14 | **Utrata danych:** kopia JSON pomija własne ćwiczenia, a po przywróceniu na pustym telefonie znikają też ich treningi | ✅ 24.12, z testem | `src/lib/training/yTraining.ts` | S |
| 1.15 | **Utrata danych:** przywrócenie kopii cofa zmiany w przykładowych zestawach materiału i przywraca usunięte | ✅ 24.12, z testem | `src/lib/study/yKits.ts` | S |
| 1.16 | Podfolder dodany na drugim telefonie do usuniętego folderu znika z listy | ✅ 24.12, z testem | `FolderPicker.tsx`, `AppSidebar.tsx` | S |
| 1.17 | Wadliwy serwer synchronizacji może wywołać pobieranie bez przerwy | ✅ 24.12, z testem | `src/lib/sync/relayProvider.ts` | S |
| 1.18 | Faktura przyjmuje nazwę pozycji z samych niewidocznych znaków | ✅ 24.12, z testem | `validateInvoice` | S |

**Gotowe, gdy:** każda poprawka ma test, który przed nią padał, a zrzuty 390 i 1440 px są obejrzane w obu motywach.

---

## Etap 2 — wygląd 🎨

### Telefon

- ✅ **2.1 „+” zawsze w tym samym miejscu.** W działach bez wyszukiwarki dochodzi „Szukaj”, pasek ma 6 kolumn i „+” przesuwa się o ok. 30 px, więc kciuk trafia obok. Propozycja: stałe 5 pozycji, a „Szukaj” w nagłówku, gdzie lupa już jest. `BottomNav.tsx:171`. S
- ✅ **2.2 Baner instalacji w jednym wierszu.** Dziś „Zainstaluj NOTKI” łamie się na cztery wiersze. Pokazać go dopiero po trzecim dniu używania. S
- ✅ **2.3 Wyszukiwarka mówi, co przeszukuje.** W Terminach „Szukaj terminów…”, w Skrzynce „Szukaj w Skrzynce…”; dziś wszędzie „Szukaj notatek…”. S
- ✅ **2.4 Jeden główny przycisk na ekran.** W pustych Terminach „Nowy termin” jest dwa razy, a drugi chowa się pod dolnym paskiem. S
- ✅ **2.5 Pusty ekran mieści się nad dolnym paskiem** w każdym dziale, razem z przyciskiem. Test: najniższy przycisk powyżej paska przy 390×664. S Stan 24.12: gotowe dla widoków z listą, Długów, Pracy i Ćwiczeń; w Grafiku główny przycisk to „Cykl” nad siatką, a podpowiedź przy pierwszym wejściu jest krótsza. W Dziś pusta lista na telefonie to sam napis, bo „+” i „Notatka dnia” są już na ekranie.

### Komputer

- ✅ **2.6 Terminy domyślnie jako lista.** Kafle ustawiają się po jednym w grupie i zostawiają ok. 70% szerokości pustej. Lista z prawym panelem szczegółów wybranego terminu. M
- ✅ **2.7 Oś dnia bez pustych godzin.** Jeden termin o 9:00 rysuje 11 pustych wierszy i spycha Terminy pod ekran. Puste odcinki zwinąć do „10:00–17:00 wolne”. S
- **2.8 Karta budowy w dwóch kolumnach** od 1024 px: po lewej stan i etapy, po prawej zakładki. Dziś to wąska kolumna z długim przewijaniem. M
- ✅ **2.9 Notatka otwarta na komputerze** nie edytuje się w wąskim kaflu, gdy obok jest pusto. Szerokość do ok. 70 znaków. M Stan 24.12: było już zrobione w Fazie 7 planu wyglądu (`data-multi` w `NoteGrid.tsx`, kafel w edycji na dwie kolumny).

### Wspólne

- ✅ **2.10 Kalendarz: widoczne dni.** Białe tło mają tylko dni z terminami, więc pusty miesiąc wygląda jak luźne cyfry. Wszystkie dni bieżącego miesiąca dostają tło i cienką krawędź, dni sąsiednie zostają płaskie. S
- ✅ **2.11 Kalendarz: zmiany z Grafiku jako pasek koloru** na dole dnia, gdy warstwa jest włączona. S
- **2.12 Głębia w ciemnych motywach** (5.8 planu dopracowania): jaśniejsza powierzchnia zamiast cienia, w 4 wspieranych stylach. M
- **2.13 Podpis każdego działu.** Dziś zmienia się głównie kolor kreski pod tytułem. Mały rysunek tuszem przy tytule (dzwonek, kask, portfel) w tej samej kresce co puste ekrany. Tylko Zeszyt, reszta stylów ma swoje podpisy. M

**Zasada:** bez nowych stylów i krojów. Aplikacja ma ich 15; każdy nowy to kolejne ekrany do pilnowania.

---

## Etap 3 — ruch i mikrointerakcje ✨

Zasady z `docs/ruch.md` zostają: ruch ma powód, tylko `transform` i `opacity`, najwyżej 320 ms, dotyk go przerywa, a „Ogranicz ruch” zamienia przesunięcie na przenikanie. Wszystko w CSS i View Transitions, bo paczka startowa ma ok. 0,3 KB zapasu (524,7 z 525 KB).

### Przejścia między ekranami

- **3.1 Kafel staje się notatką.** Tytuł i kolor kafla płyną na swoje miejsce w otwartej notatce i wracają przy zamknięciu. Dziś przechodzi cały kafel jako jeden obraz (`note-shared` w `Index.tsx`), bez osobnego tytułu i bez drogi powrotnej do sprawdzenia. M
- **3.2 Wiersz staje się kartą.** To samo dla osoby w Długach, klienta i budowy: nazwa przechodzi z listy do nagłówka. M
- ✅ **3.3 Suwająca się pigułka zakładek.** W `Segmented` zaznaczenie się przesuwa, w zakładkach (`ui/tabs.tsx`) przeskakuje. Jeden wzór w całej aplikacji. S
- ✅ **3.4 Treść zakładki wjeżdża z właściwej strony** (Budowa → Dziennik z prawej, powrót z lewej), o 12 px. S
- **3.5 „+” rozwija się w arkusz.** Arkusz „Nowa” rośnie z przycisku, a „+” obraca się w „×”. S
- **3.6 Szkielet przenika w treść** zamiast podmiany w jednej klatce. S

### Odpowiedź na działanie

- **3.7 „Gotowe” w Terminach i na Dziś.** Ptaszek rysuje się, linia przekreśla tytuł, wiersz się zwija, a licznik „Terminy” zmniejsza się w tej samej chwili. Dziś wiersz znika. M
- ✅ **3.8 „Cofnij” oddaje rzecz na miejsce.** Przywrócony wiersz albo kafel wjeżdża tam, skąd zniknął, z krótkim podświetleniem. Wzór już jest we wpisach Dziennika (`journal-fresh`); rozszerzyć na notatki, terminy i długi. S
- ✅ **3.9 Malowanie Grafiku.** Zmiana „przybija się” jak pieczątka. Przy nakładaniu cyklu dni wypełniają się falą od pierwszego, razem najwyżej 320 ms. S
- ✅ **3.10 Liczby się przeliczają** po Twojej akcji: Należności, suma w wycenie, kalorie i białko. `AnimatedNumber` już działa w Długach i Grafiku. S
- **3.11 Zdjęcie ląduje we wpisie.** Miniatura z aparatu leci do swojego miejsca w Dzienniku, a pasek kolejki dopełnia się po zapisaniu. M
- **3.12 Podpis i pieczęć.** Po podpisaniu protokołu podpis rysuje się raz na dokumencie i dostaje datę. S
- **3.13 Przeciąganie z wagą.** Podniesiona karta unosi się i lekko pochyla, a miejsce docelowe robi szczelinę. Kalendarz, tablica, listy. M
- **3.14 Koniec serii w quizie.** Pasek serii rośnie po dobrej odpowiedzi; cała runda bez błędu to jeden błysk pieczątki. S
- **3.15 Próbka przed wyborem stylu.** Kafel stylu w galerii gra swoje przejście po najechaniu albo przytrzymaniu. S

### Wspólne

- **3.16 Haptyka z ruchem.** „Gotowe”, pędzel Grafiku i przyciąganie w Planach mają jeden wspólny wzór; przegląd miejsc, które wibrują dwa razy albo wcale. S
- **3.17 Strażnik płynności.** Nowe przejścia dochodzą do `e2e/motion-frames.spec.ts`; żadna klatka nie może być dłuższa niż dziś. S

**Czego nie robić:** animacji w tle na każdym ekranie, dźwięków, efektów przy przewijaniu i konfetti poza osiągnięciami. Męczą przy codziennym użyciu i kosztują baterię na budowie.

---

## Etap 4 — wygoda na co dzień 👍

- **4.1 Gesty na wierszach.** Terminy: w prawo „Gotowe”, w lewo „Odłóż”. Skrzynka: w prawo „Archiwum”, w lewo „Odłóż do…”. Długi: w prawo „Zwrot”. Kolor i ikona wychodzą spod wiersza, a zawsze jest „Cofnij”. Gest mają dziś tylko kafle notatek (`useCardGestures.ts`). M
- **4.2 „+” zna dział.** W Długach otwiera nowy wpis, w Grafiku zmianę na dziś, w Ćwiczeniach serię; przytrzymanie daje pełną listę. W Pracy już tak działa. S
- **4.3 Szukanie w całej aplikacji.** Paleta znajduje notatki, klientów, budowy i wpisy. Dołożyć długi (osoba i kwota), numery faktur i ćwiczenia. M
- **4.4 Jedno pole, wiele wpisów.** „Marek 120 zł za materiał” proponuje dług, „jutro 9 odbiór Lipowa” termin z budową, „8×20 wyciskanie” serię. Zawsze jako podpowiedź do potwierdzenia. L
- **4.5 Powrót tam, gdzie skończyłeś.** Każdy dział pamięta zakładkę, filtr i miejsce przewinięcia do końca dnia. S
- **4.6 „Rano” i „Wieczorem” na Dziś.** Rano zmiana, budowa i terminy; wieczorem jutro, godziny do wpisania i zdjęcia bez opisu. Kolejność kart ustawiona ręcznie ma pierwszeństwo. M
- **4.7 Tydzień na jednym ekranie.** `/tydzien` pokazuje dziś tylko notatki. Dołożyć zmiany, terminy, budowy i sumę godzin. M
- **4.8 Dolny pasek do ułożenia.** Zamiana pozycji Notatki, Dziś i Terminy na własne; „+” zostaje w środku. S
- **4.9 Szybsze formularze.** Klawiatura liczbowa przy kwotach i ciężarze, Enter przechodzi do następnego pola, ostatnio używane osoby i ćwiczenia jako pigułki. S
- **4.10 Ustawienia prościej.** „Wygląd” ma dwa rzędy zakładek. Zostawić styl, jasność, rozmiar tekstu i ruch, resztę pod „Więcej”. M

---

## Etap 5 — rozbudowa działów 🧩

| Dział | Co dołożyć | Rozmiar |
|---|---|---|
| Notatki | Pasek formatowania nad klawiaturą telefonu | M |
| Terminy | Czas trwania terminu: blok na osi i koniec w `.ics` (zmiana danych, najpierw `docs/dane-wersje.md`) | L |
| Kalendarz | Terminy całodniowe jako pasek nad osią | M |
| Grafik | Dwie zmiany jednego dnia (zmiana danych) | L |
| Praca: budowa | Godziny osobno dla każdej osoby w ekipie; dziś wpis z drugiego telefonu nadpisuje pierwszy (zmiana danych) | L |
| Praca: pieniądze | Zysk na budowie: przychód minus materiał, godziny i dojazdy, na jednej karcie | M |
| Praca: plany | Pinezka „tu brakuje” dodaje brak do listy z miejscem na planie | M |
| Praca: branże | Elektryk, cieśla i wykończenia obok hydraulika — osobny Etap 8 | L |
| Praca: nauka | Powtórki według indywidualnego tempa (FSRS) z historią odpowiedzi | L |
| Ćwiczenia | Wykres tygodnia: objętość na partię mięśni | M |
| Długi | Stały identyfikator osoby, żeby zmiana imienia nie rozdzielała historii (zmiana danych) | M |
| Skarbiec | Szukanie w odblokowanych notatkach prywatnych, tylko w pamięci | M |
| Kopie | Szyfrowanie hasłem także kopii automatycznych; dziś szyfrowana jest tylko ręczna | M |

Zmiany danych robić **pojedynczo**, każdą z testem zgodności ze starszą wersją na drugim urządzeniu.

---

## Etap 6 — kod, testy i szybkość 🔧

| # | Co | Stan |
|---|---|---|
| 6.1 | Test paczek offline i budżet CSS (4.8, 5.2) | ✅ 24.12 |
| 6.2 | Pomiar reakcji, pierwszego ekranu i przesunięć w całej aplikacji (5.1) | ✅ 24.12 |
| 6.3 | Dziś bez skoków układu (5.7): suma przesunięć 0,10 → poniżej 0,02 | kod ✅; sprawdzić na spokojnej maszynie, czy pierwszy start na Dziś nie zwolnił |
| 6.4 | Strzałki w grupach wyboru i zakładkach (4.9) | kod gotowy, do sprawdzenia w e2e; zostaje „Edycja i podgląd” w edytorze |
| 6.5 | Testy komponentów (4.3), wzorce danych i testy zbieżności (4.6, 4.7) | ✅ 24.12 (162 testy okien; testy własności znalazły 5 błędów: 1.14–1.18) |
| 6.6 | Podział ciężkich plików (4.1), po jednym na commit: `AddNoteBar` 815 linii, `PlanEditor` 765, `NoteReader` 764, `SyncSettings` 739, `ShiftsView` 622, `StudyJournal` 611, `ReminderCalendarView` 594, `SiteCardDialog` 569, `VaultDialogs` 500 | po 6.5 |
| 6.7 | Otwieranie arkuszy poniżej 200 ms na słabym telefonie (5.3); dziś 190–300 ms, głównie przez ustawianie fokusu | do zrobienia, M |
| 6.8 | Karta budowy: otwarcie ok. 510 ms przy celu 300 ms | do zrobienia razem z 2.8, M |
| 6.9 | Zapas paczki startowej: odzyskać co najmniej 8 KB, zanim wejdą Etapy 3 i 4 | ✅ 24.12. 523,3 → 512,3 KB, zapas ok. 12,7 KB |
| 6.10 | Podział `yjsSync.ts` (1114 linii, 4.2) | po wydaniu, gdy każde urządzenie ma nową wersję |

---

## Etap 7 — wydanie 1.0

Kolejność, numer wersji, decyzje i lista na telefon: `docs/wydanie-1.0.md`.

1. **Przegląd całości:** `/simplify`, `/code-review`, pełny Vitest, dwa zielone przebiegi e2e pod rząd, telefon `@mobile`, CI.
2. **„O aplikacji”:** nowości są dopisywane na bieżąco; przy wydaniu pięć najważniejszych trafia do dymku po aktualizacji.
3. 👤 **Jedna sesja na telefonie:** `docs/qa-praca-telefon.md`, prawdziwy PDF i DXF z FastView, bateria, aparat, odcisk palca, praca w rękawicach.
4. 👤 **Funkcje w przygotowaniu:** Kanwa, folder na dysku, szukanie po znaczeniu, nowy edytor — włączyć na stałe albo usunąć.
5. **APK 1.0** z informacją o nowej wersji (PW3), gdy będzie miejsce pobierania pliku.

### Czeka na właściciela 👤

- Zgoda na mikrofon w APK (`RECORD_AUDIO`). Bez niej nagrania głosowe w aplikacji na Androida nie działają.
- Miejsce pobierania APK i hosting. Od hostingu zależą powiadomienia przy zamkniętej aplikacji i wysyłka do KSeF.
- Token testowy KSeF oraz odpowiedź księgowej o adnotacjach mechanizmu podzielonej płatności i zwolnień (KW5).
- Prawdziwy plik PDF lub DXF z FastView.
- Materiał do nowych pytań w Nauce.

### Świadomie poza planem

Konto i chmura, współedycja z kursorami, formuły i relacje w notatkach, inne waluty, baza produktów w Diecie, płatności w aplikacji. To obowiązujące decyzje z `roadmap.md`.

---

## Etap 8 — Praca dla innych branż 🧩

Pełny plan z danymi i źródłami: `docs/plan-praca-branze-2026-12-24.md`.

Dziś Praca jest napisana pod hydraulika: etapy, punkty, kształtki, próba szczelności i kalkulatory są wpisane w kod. Plan zamienia to na **paczki branżowe**. Budowa ma branżę, a etapy, listy, materiał, pomiary i dokumenty przychodzą z paczki. Obecne budowy zostają hydrauliczne bez żadnej zmiany.

| Faza | Co | Rozmiar |
|---|---|---|
| B0 | 👤 Rozmowa z jednym fachowcem z każdej branży | — |
| B1 ✅ | Hydraulik przeniesiony do paczki, bez zmian dla użytkownika | M |
| B2 ✅ | Włączanie, wyłączanie i przełączanie branż w Ustawieniach; wybór przy budowie; etapy i teksty z paczki | M |
| B3 | Materiał z jednostkami i „Moja stawka” z danymi GUS | M |
| B4 ✅ | Elektryk: punkty, kalkulatory, protokół pomiarów | L |
| B5 | Wykończenia: powierzchnie w m² z wymiarów pokoju | L |
| B6 | Cieśla: drewno w m³, połacie, odbiór więźby | M |
| B7 | Symbole i trasy elektryczne w Planach | L |
| B8 | Własna branża do ułożenia i wysłania | M |

**Decyzje właściciela (24.12):** pierwszy elektryk, jedna główna branża na budowę, bez cen z portali. Z jedną włączoną branżą Praca wygląda jak dziś.

**Stawki GUS** (średnio brutto za godzinę, październik 2024): elektryk 45,05 zł, malarz 38,33 zł, hydraulik i glazurnik 36,30 zł, cieśla 33,94 zł. To zarobki pracowników w całej grupie zawodów, nie ceny usług. Dlatego aplikacja ma z nich liczyć „Moją stawkę” po dodaniu składek i kosztów firmy.

---

## Kolejność

| Paczka | Zawartość | Dlaczego teraz |
|---|---|---|
| **A** | Etap 1 bez 1.6 | Codzienne przeszkody, małe poprawki |
| **B** | 1.6, 6.3–6.5, 6.9 | Czułe zrzuty, testy i zapas paczki, zanim zmieni się wygląd |
| **C** | Etap 2 | Układ przed ruchem, żeby nie animować tego, co się zmieni |
| **D** | 3.3, 3.5–3.10, 4.1, 4.2 | Najwięcej odczuwalnej różnicy w codziennym użyciu |
| **E** | 3.1, 3.2, 3.4, 3.11–3.17, 6.7, 6.8 | Przejścia razem z szybkością otwierania |
| **F** | Reszta Etapu 4, 6.6 | Wygoda i porządek w kodzie |
| **G** | Etap 7 | Wydanie 1.0 |
| **H** | Etap 8: B3 i B5–B8 (B1, B2 i B4 zrobione 24.12) | Pierwsza nowa branża po 1.0 |
| **I** | Etap 5, 6.10, reszta Etapu 8 | Po 1.0, bo wymaga zmian danych |

**Rekomendacja:** Etapy 5 i 8 dopiero po wydaniu. Część ich punktów zmienia dane, a najbezpieczniej robić to, gdy wszystkie urządzenia mają tę samą wersję 1.0. Wyjątkiem mogą być punkty bez zmiany danych, np. zysk na budowie.

**Po każdej paczce:** testy działu, dostępność, zrzuty w obu motywach, wpis w `docs/opis/` i w „Co nowego”.

## Bezpieczeństwo (OWASP Top 10:2025)

Audyt i 17 poprawek zrobione 24.12, raport zostaje poza repozytorium (`docs/owasp-2026-12-24.md`, tylko lokalnie), bo repozytorium jest publiczne. Zostają sprawy właściciela i lista „Zostaje w planie” z raportu.
