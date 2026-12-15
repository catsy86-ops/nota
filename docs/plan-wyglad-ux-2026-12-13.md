# Plan wyglądu i UX 2026-12-13 — „Zeszyt, który się czyta”

**Status:** decyzje DW-1…DW-6 podjęte 2026-12-14 (wszystkie wg rekomendacji, §3). Fazy 0 (`8930d0bb`), 1 (`aacd3cd1`) i 2 (`908478a6`) zrobione i wypchnięte 2026-12-14; Fazy 3–6 zrobione w kodzie 2026-12-14/15 (Faza 3: progi „pierwszego ekranu” włączone; Faza 6 z U15: samouczek w trzech kartach i podpowiedź Dziś, opis w `docs/opis/powloka.md`); Faza 7 zrobiona 2026-12-15 (Dziś na dwie kolumny od 1280 px, nie 1024 — powód w `docs/opis/wyglad.md`); przed pushem pełne e2e i wzorce @visual, dalej Faza 8. U2 okazało się paskiem przewijanym bez sygnału i uciętym tytułem miesiąca, nie elementem poza krawędzią (opis w `docs/opis/wyglad.md`).

## 1. Skąd plan i dokąd prowadzi

Prośba właściciela (2026-12-13): ekran ma być czytelniejszy i większy, bez zbędnych elementów, z nowym układem i ładnymi animacjami. Wcześniejsze plany wyglądu (2026-10 … 2026-11) są zamknięte, więc ten zaczyna od przeglądu aktualnego stanu: 331 wzorców @visual z `e2e/visual.spec.ts-snapshots` (telefon 390 × 844, komputer 1440), master `045f1bdc`, oraz kodu quizu (`src/components/study/QuizPanel.tsx`), którego test wizualny nie obejmuje.

**Rekomendowany kierunek (DW-1): dopracować Zeszyt, nie robić wyglądu od zera.** Kratka, bursztyn i niebieski długopis są rozpoznawalne i spójne z czterema wspieranymi stylami (W-2: Zeszyt, Hydraulika, Plan, Neon). Przegląd pokazuje, że problemem nie jest styl, tylko **gęstość i hierarchia**. Na telefonie główna treść kilku działów zaczyna się dopiero w drugim ekranie, a na jednym widoku konkurują trzy albo cztery wypełnione przyciski.

**Myśl przewodnia: długopis.** Jedynym śmiałym elementem jest odręczna kreska niebieskiego długopisu. Jest już w dacie na Dziś („14 paź”), a teraz zaczyna oznaczać każdą zmianę stanu: odhaczenie, wynik quizu, dzisiejszy dzień w siatce, aktywny dział. Wszystko inne robi się ciszej: mniej ramek, mniej wypełnionych przycisków, mniej podpowiedzi naraz.

### Granice

- **Budżety bez zmian** (`e2e/bundle.spec.ts`). Wejściowy JS ma 509,5 z 520 KB, a precache 5051 z 5069 KiB, czyli prawie zero zapasu. Animacje robimy w CSS i SVG, bez nowych bibliotek i bez nowych krojów w precache. Quiz jest poza precache (`QuizPanel` w `globIgnores`), więc jego zmiany nie ruszają tego budżetu.
- **Styl zmienia tokeny, nie komponenty** (`docs/wyglad.md`, zasada 6). Nowe efekty dostają tylko style wspierane (W-2). Zamrożone mają się nie zepsuć, ale nic nowego nie dostają.
- **Ruch:** `prefers-reduced-motion` i ustawienie „Ruch” w Wyglądzie wyłączają każdą nową animację, a stan końcowy pojawia się od razu.
- **Bez zmiany danych.** Plan nie dodaje pól, map Yjs ani kluczy. Gdyby faza tego wymagała, najpierw `docs/dane-wersje.md`.
- **Funkcje zostają.** „Usuń zbędne” znaczy tu: przenieś do menu, zwiń albo pokaż raz. Usunięcie funkcji jest osobną decyzją (DW-2).

## 2. Co pokazał przegląd

Waga: **K** (krytyczne: psuje układ albo chowa główną treść), **W** (ważne: hierarchia, czytelność), **D** (drobne).

| # | Ekran | Co widać | Waga |
|---|---|---|---|
| U1 | Grafik, telefon | Siatka miesiąca zaczyna się ok. 870 px od góry, czyli w drugim ekranie. Nad nią: wybór grafiku z przełącznikiem Miesiąc/Tydzień, nawigacja miesiąca z cofnij/ponów, pasek Cykl/Szablon/+/rodzaj zmiany, dwie podpowiedzi, ilustracja pustego stanu i dwa przyciski. | K |
| U2 | Grafik, telefon | Przełącznik „Tydzień” i znacznik rodzaju zmiany „U ✎” wychodzą za prawą krawędź. | K |
| U3 | Edytor notatki, telefon | Podpowiedź „W treści jest termin…” jest ściśnięta w wąską kolumnę, tekst łamie się co słowo obok przycisku „Ustaw przypomnienie”. Pasek narzędzi łamie się na dwa rzędy (w drugim sam „link”). Pod arkuszem widać dolny pasek i przycisk „+” (do sprawdzenia: zrzut całej strony czy realne nakrycie). | K |
| U4 | Kalendarz, telefon | Kolejność od góry: Drukuj i .ics, nawigacja, filtry, szukaj, komunikat, przełącznik widoku i dopiero siatka. Przełącznik widoku powinien być na górze, a „Drukuj” na telefonie nic nie daje. Filtry Terminy/Grafik/Praca/Święta mają tekst tak blady, że wyglądają na wyłączone. | W |
| U5 | Praca, telefon | Nad zakładkami są licznik Nauki „0/18 tematów” i cztery skróty narzędzi (Statystyki, Wysokości, Kalkulatory, Przewodnik), czyli narzędzia stoją przed nawigacją. Zakładka „Nauka” jest ucięta bez sygnału, że pasek się przewija. | W |
| U6 | Praca → Dziennik, telefon | Na jednym ekranie są 4 wypełnione bursztynowe przyciski, przycisk aparatu pływa nad polem „Plan na dziś”, a pod nimi dwa rzędy filtrów, oba ucięte. | W |
| U7 | Dziś | Trzy wypełnione przyciski (Notatka dnia, Otwórz trening, a przy zmianie kolejne) konkurują ze sobą. Pusty dzień to „Wolne. Nic nie czeka.” obok szarego kwadratu z kreską. | W |
| U8 | Quiz (Praca → Nauka) | Start to trzy zdania regulaminu, potem 4–5 przycisków w jednym rzędzie i pole „Moje tematy”. Postęp Nauki („0 z 18” z paskami na całą szerokość) stoi nad zakładkami Pracy, jakby dotyczył całej Pracy. W rundzie pytanie ma rozmiar `text-lg`, a odpowiedzi `text-sm`. | W |
| U9 | Cała aplikacja | Przycisk „+” ma koralowy gradient, a akcent to bursztyn, więc są dwa kolory główne. Logo „N” jest w wielobarwnym gradiencie obok bursztynowego napisu „notki”. Baner „Zainstaluj notki” wkleja logo-napis w zdanie innym krojem. | W |
| U10 | Komputer | Karty notatek mają ok. 210 px przy ekranie 1440 px, więc ok. 60% szerokości stoi puste. Pole „Zapisz notatkę” jest węższe niż treść. Karta dnia na Dziś zajmuje całą szerokość dla jednego zdania. | W |
| U11 | Cała aplikacja | Pieczątki w rogu („NOTKI · ARKUSZ 1/1 · SKALA 1:1”, „DZIŚ · PRZEGLĄD DNIA”, `.paper-stamp` w `src/styles/app/components.css`) niczego nie mówią użytkownikowi. | D |
| U12 | Pasek boczny | Trzy style nagłówków grup: „Codziennie/Praca/Osobiste”, „Widoki/Etykiety/Foldery” z ikonami i „Narzędzia” na dole. | D |
| U13 | Czytelność | Interfejs stoi na tekście 12–14 px. Metryka z 2026-11-19 (`docs/ui-metryki.json`): `text-xs` 730 użyć, `text-sm` 753, a `text-base` tylko 100. Licznik słów pod edytorem, podpisy kafli i metadane kart mają po 11–12 px. | W |
| U14 | Więcej | Kafel „Dodaj…” ma ucięty podpis. | D |
| U15 | Pierwsze uruchomienie | 9 kroków (9 kropek) przed pierwszą notatką. | D |

## 3. Decyzje właściciela

Wszystkie decyzje podjęte 2026-12-14 zgodnie z rekomendacją.

| # | Pytanie | Decyzja |
|---|---|---|
| DW-1 | Dopracować Zeszyt czy zrobić nowy wygląd od zera? | **Dopracować.** Tożsamość działa, a błędy dotyczą układu. Nowy wygląd wymagałby przeróbki 4 wspieranych stylów i ok. 330 wzorców @visual bez zysku dla czytelności. |
| DW-2 | Pieczątki w rogu (U11): usunąć czy dać im treść? | **Dać treść albo usunąć.** Treść, która coś mówi: „ZAPISANO 14:02 · 3 NOTATKI” (stan zapisu i liczba). Jeśli to za dużo — usunąć. |
| DW-3 | Kolor przycisku „+” (U9). | **Bursztyn jak akcent**, bez gradientu. Wtedy w aplikacji jest jeden kolor główny. |
| DW-4 | Logo „N” w gradiencie. | **Logo zostaje** (marka). W tekście i banerach używamy samego słowa „NOTKI” krojem interfejsu, bez wklejania logo-napisu w zdanie. |
| DW-5 | Quiz: wibracja i dźwięk przy odpowiedzi? | **Wibracja tak, dźwięk nie.** Wibracje już są (`src/lib/haptics.ts`: `success` przy dobrej, `warn` przy złej odpowiedzi) i wyłącza je ustawienie „Wibracje”. Dźwięk wymagałby plików i nowego ustawienia. |
| DW-6 | Domyślny rozmiar tekstu na telefonie (ustawienie już jest: 90–140%). | **112,5% („Większy”) domyślnie na ekranach dotykowych.** Komputer zostaje na 100%. Kto zmienił rozmiar ręcznie, zachowuje swój wybór. |

## 4. Fazy

Każda faza kończy się: typecheckiem, Vitestem, e2e działu, axe dla zmienionych widoków (`e2e/a11y/`), odświeżonymi wzorcami @visual dla 4 wspieranych stylów w obu schematach (przez `playwright.visual.config.ts`; stary PNG usunąć i obejrzeć nowy), `/simplify` i `/code-review`, opisem w `docs/opis/` oraz zielonym `e2e/bundle.spec.ts`.

### Faza 0 — miary przed zmianą (S)

1. **Nowe wzorce @visual dla quizu:** start, runda (pytanie przed i po odpowiedzi) i wynik, telefon i komputer.
2. **Test „pierwszy ekran”** (`e2e/layout-fold.spec.ts`): przy 390 × 844 zapisuje pozycję y początku głównej treści (siatka Grafiku i Kalendarza, lista Dziennika, karta dnia na Dziś) i liczbę wypełnionych przycisków w widocznym obszarze. Dziś tylko zapisuje wynik. Od Fazy 3 pilnuje progów.
3. **Test „nic poza krawędzią”** przy 360 px: żaden element w widoku nie ma prawej krawędzi większej niż szerokość okna (pomija kontenery z `overflow-x: auto`).

### Faza 1 — błędy układu, bez decyzji (S)

- **U2 Grafik:** przełącznik Miesiąc/Tydzień i znacznik rodzaju zmiany mieszczą się przy 360 px. Przełącznik przechodzi do wiersza tytułu, a znacznik do paska narzędzi z przewijaniem.
- **U3 Edytor:** podpowiedź terminu w dwóch rzędach (zdanie na pełną szerokość, pod nim „Ustaw przypomnienie” i „×”). Pasek narzędzi w jednym rzędzie z przewijaniem w poziomie. Sprawdzić nakrycie dolnego paska. Jeśli arkusz go nie zakrywa, dolny pasek i „+” chowają się, gdy edytor jest otwarty.
- **U5 i U6:** cieniowanie krawędzi (maska CSS) na każdym przewijanym pasku zakładek i filtrów, żeby było widać, że jest coś dalej.
- **U14:** podpis kafla „Dodaj notatkę” w dwóch liniach zamiast „Dodaj…”.
- **U4:** kontrast nieaktywnych filtrów Kalendarza co najmniej 4,5 : 1. Nieaktywny filtr ma wyglądać na wyłączony, ale być czytelny.

**Gotowe, gdy:** test „nic poza krawędzią” jest zielony dla wszystkich widoków z `e2e/visual.spec.ts`.

### Faza 2 — czytelność i rozmiar (M, po DW-6)

- Domyślny rozmiar tekstu 112,5% na `pointer: coarse` (DW-6), przez istniejący `src/lib/textSize.ts`. Przy ustawieniu zapisanym ręcznie nic się nie zmienia.
- **Najmniejszy tekst:** role `ui-meta` i `ui-hint` mają co najmniej 13 px przy domyślnym rozmiarze. Etykiety pod ikonami w dolnym pasku i w „Więcej” mają 12 px tylko wtedy, gdy obok jest ikona.
- **Zamiana klas na role.** `text-xs` i `text-sm` w widokach zamieniamy na role z `docs/typografia.md` partiami, po jednym dziale. Metryka w `docs/ui-metryki.json` liczona przed i po.
- **Tytuł strony** (np. „Dziś”, „Praca”) zostaje duży. Nagłówki kart i sekcji idą o stopień w górę, a ich podtytuły o stopień w dół. Mają się różnić rozmiarem, nie samą grubością.
- **Licznik słów pod edytorem** („4 słowa · 29 znaków · ~1 min czytania”) na telefonie tylko po stuknięciu w „i”.

**Gotowe, gdy:** na zrzutach 390 px nie ma tekstu poniżej 12 px, a wzorce @visual 4 stylów są przejrzane.

### Faza 3 — hierarchia ekranów na telefonie (L)

Zasada dla każdego działu: **na górze nawigacja widoku, potem główna treść, a narzędzia w menu albo pod treścią.** Jeden wypełniony przycisk na ekran. Podpowiedź pokazuje się raz i znika po „Rozumiem”, nie stoi na stałe.

**Grafik (U1)** — siatka w pierwszym ekranie:

```
Przed                                   Po
Grafik: Główny ▾  [Miesiąc|Tydz…        Grafik: Główny ▾     Miesiąc|Tydzień
‹ Październik 2026 ›     ↶ ↷            ‹  Październik 2026  ›       ↶ ↷
[Cykl] [Szablon] [+] (U ✎…              [U Urlop ▾]  [Cykl] [Szablon]  ⋯
Stuknij dzień, żeby nanieść…            Pn Wt Śr Cz Pt So Nd
Przytrzymaj zmianę i przeciągnij…       ▢  ▢  ▢  ▢  ▢  ▢  ▢
        [ilustracja]                    …siatka 6 × 7…
W tym miesiącu nie ma zmian.            (pusty miesiąc: odręcznie w siatce
[Nałóż cykl] [Szablon tygodnia]          „Pusto. Nałóż cykl →”)
── siatka dopiero tutaj (~870 px) ──    Miesiąc w liczbach: 0 h z 176 h ▾
```

- Podpowiedzi „Stuknij dzień…” i „Przytrzymaj zmianę…” jako jednorazowy dymek przy pierwszym wejściu.
- „Miesiąc w liczbach” zwinięty do jednego wiersza z liczbą godzin, rozwijany.

**Kalendarz (U4):** kolejność to nawigacja z przełącznikiem widoku, potem jeden przycisk „Filtry (4)” i ikona szukania, potem siatka. „Drukuj” i „.ics” idą do menu „⋯” na telefonie (na komputerze zostają). Komunikat „W tym miesiącu nie ma terminów” trafia do pustej siatki.

**Praca (U5, U6, U8):**

```
Praca                                   ⋯ Narzędzia (Statystyki, Wysokości,
[Budowa | Dziennik | Klienci | Plany | Nauka ›]   Kalkulatory, Przewodnik)
treść zakładki
```

- Postęp Nauki („0 z 18”) przechodzi do zakładki Nauka.
- W Dzienniku jeden wypełniony przycisk („+ Wpis”). „Sprawdź listę” i „Wpis tutaj” stają się konturowe.
- Przycisk aparatu idzie do wiersza „Plan na dziś”, bez pływania nad polem.
- Dwa rzędy filtrów łączą się w jeden przycisk „Filtry” z licznikiem i wyszukiwarką obok.

**Dziś (U7):** jeden wypełniony przycisk zależny od dnia: w dzień zmiany przycisk zmiany z `TodayShiftCard` (np. „Koniec zmiany teraz”), w wolny dzień „Notatka dnia”. Trening mózgu staje się wierszem z linkiem, bez własnego wypełnionego przycisku. Pusty dzień zapisany długopisem („Wolny dzień.”) zamiast szarego kwadratu z kreską.

**Gotowe, gdy:** test „pierwszy ekran” pilnuje progów: siatka Grafiku i Kalendarza, lista Dziennika i karta dnia zaczynają się nie niżej niż 420 px przy 390 × 844, a w widocznym obszarze jest najwyżej jeden wypełniony przycisk.

### Faza 4 — quiz jak gra (M)

Dotyczy `QuizPanel.tsx` (431 linii). Przy tej zmianie rozbić go na trzy ekrany: `QuizStart`, `QuizRound`, `QuizResult`. Logika (`src/lib/study/quiz.ts`, powtórki SM-2, egzamin z czasem) się nie zmienia.

```
Start                                   Runda
┌──────────────────────────────────┐    ✕                  3 / 10   Woda użytkowa
│ Na dziś do powtórki:  ⑦          │    ■ ■ ■ □ □ □ □ □ □ □   (kratki zeszytu)
│ ┌──────────────────────────────┐ │
│ │   Zagraj rundę · 10 pytań    │ │    Jaka jest minimalna temperatura
│ └──────────────────────────────┘ │    ciepłej wody w punkcie poboru?   (≈24 px)
│ Seria: 4 dni · najlepszy: 90%    │    ┌ A │ 45 °C ─────────────────┐  64 px
│ Egzamin próbny · Powtórz błędy (3)│    ┌ B │ 55 °C ─────────────────┐
│ · Moje pytania                    │    ┌ C │ 60 °C ─────────────────┐
│ ▸ Jak działają powtórki?          │    ┌ D │ 70 °C ─────────────────┐
└──────────────────────────────────┘    objaśnienie wjeżdża od dołu
                                        [ Dalej → ]  przyklejony nad paskiem
Wynik
        ⑧/10   ← liczba zakreślona długopisem
  Dobrze. 2 pytania wrócą jutro.
  Do poprawy: Kanalizacja · Wspólne
  [ Jeszcze raz ]   [ Powtórz błędy ]
```

- **Start:** jeden wielki przycisk. Regulamin zwinięty pod „Jak działają powtórki?”, a egzamin, błędy i własne pytania jako linki. Pole „Moje tematy” przechodzi do okna „Moje pytania”.
- **Runda:** pytanie ok. 24 px, odpowiedzi jako kafle 64 px z dużą literą. „Przerwij rundę” zamienia się w „✕” w rogu z potwierdzeniem w drugim stuknięciu. Klawiatura: 1–4 albo A–D wybiera, Enter przechodzi dalej. Postęp jako kratki zeszytu wypełniane kreską.
- **Wynik:** osobny ekran zamiast powrotu do startu, z tematami do poprawy i „Jeszcze raz”.
- **Wibracja:** wg DW-5, przez `haptic("success")` / `haptic("warn")` z `src/lib/haptics.ts`.

**Gotowe, gdy:** e2e quizu (runda, egzamin, powtórki) jest zielone bez zmiany asercji o logice, axe ma 0 naruszeń, a wzorce @visual z Fazy 0 są odświeżone i przejrzane.

### Faza 5 — ruch „długopis” (M)

Jeden motyw, siedem chwil. Każda chwila ma krótki czas, rusza tylko `transform`, `opacity` albo `stroke-dashoffset` i korzysta z istniejących tokenów `duration-*`.

| # | Chwila | Ruch | Czas | Technika |
|---|---|---|---|---|
| R1 | Odhaczenie: punkt listy, etap, „Gotowe” | Ptaszek rysowany kreską, tekst przekreślany od lewej | 200 ms | SVG `stroke-dashoffset`, CSS |
| R2 | Odpowiedź w quizie | Dobra: ptaszek i lekkie uniesienie kafla (skala 1 → 1,02 → 1). Zła: skośna kreska i drgnięcie 2 × 4 px | 240 ms | CSS `@keyframes` |
| R3 | Wynik rundy | Liczba odlicza w górę, potem długopis zakreśla ją kółkiem | 700 ms | SVG ścieżka, `requestAnimationFrame` |
| R4 | Wejście do działu | Podkreślenie tytułu rysowane od lewej (podkreślenie już jest, teraz rysuje się raz) | 280 ms | CSS `scaleX` |
| R5 | Nowa notatka | Karta kładzie się na kratce (z 8 px wyżej, skala 0,98 → 1), sąsiednie przesuwają się | 220 ms | CSS + FLIP (bez nowej biblioteki) |
| R6 | Zmiana licznika (Skrzynka, plakietki) | Cyfra przewija się w pionie | 160 ms | CSS |
| R7 | Data na Dziś | „14 paź” pisze się odręcznie raz dziennie, przy pierwszym otwarciu (podpis dnia z `src/styles/skins/day-signature.css`) | 700 ms | CSS `clip-path` |

**Zasady:**

- Naraz gra jedna chwila.
- Informacja zwrotna po działaniu trwa najwyżej 300 ms.
- Nic nie miga w pętli.
- Przy `prefers-reduced-motion` albo wyłączonym „Ruchu” stan końcowy pojawia się od razu.
- Kreska korzysta z istniejącej klasy `.sketch-line` (`src/styles/app/effects.css`: `currentColor`, grubość `--sketch-w` ze stylu). Kolor długopisu dostaje jeden token `--pen` (w Zeszycie granat akcentu 2), więc kreska działa w Zeszycie, Hydraulice, Planie i Neonie.
- Style zamrożone dostają stan końcowy bez animacji.

**Gotowe, gdy:** pomiar klatek na telefonie (W-3) daje co najmniej 55 kl./s w czasie R1–R7, e2e z `reducedMotion: "reduce"` widzą stan końcowy od razu, a budżety są bez zmian.

### Faza 6 — marka i spójność (S, po DW-2…DW-4)

- „+” w kolorze akcentu stylu (DW-3), cień z `--shadow-tint`.
- Baner instalacji i teksty: słowo „NOTKI” krojem interfejsu (DW-4).
- Pieczątki wg DW-2: treść ze stanu zapisu („ZAPISANO 14:02 · 3 NOTATKI”) albo usunięcie `.paper-stamp`.
- Pasek boczny: jeden styl nagłówków grup (U12).
- Pierwsze uruchomienie (U15): 9 kroków skrócone do 3 (zainteresowania, styl, gotowe). Reszta jako podpowiedzi w działach przy pierwszym wejściu.

### Faza 7 — szerokie ekrany (M)

- **Notatki:** siatka kart od szerokości (`auto-fill`, kolumna co najmniej 240 px), a pole „Zapisz notatkę” na szerokość siatki (U10).
- **Dziś od 1024 px:** dwie kolumny. Po lewej dzień i oś godzin, po prawej przypięte i Skrzynka.
- **Praca, Kalendarz, Grafik:** układ z Fazy 3. Narzędzia na komputerze zostają widoczne w pasku, bo jest miejsce.

### Faza 8 — przegląd i telefon (S)

- Skille `refactoring-ui` i `ux-heuristics` na zrzutach po Fazach 1–7. Poprawki tylko z listy przeglądu.
- `design:accessibility-review` i pełne `e2e/a11y/`.
- Nowa grupa w liście Fali 1 (artefakt `5BHyLtH3HDBwCTt9UAa9Q5`): czytelność w słońcu po Fazie 2, Grafik i Dziennik w rękawicach, quiz w ręku, płynność R1–R7.
- Z Fazy 2: na iPhonie przy 112,5 % przytrzymać „Tryb ciemny” w „Więcej” i wybrać zestaw „Noc”. WebKit z Playwrighta na Windows zawiesza się wtedy w odsłonięciu motywu; sprawdzić, czy Safari też.

## 5. Kolejność i rozmiar

DW-1…DW-6 → **0** (S) → **1** (S) → **2** (M) → **3** (L) → **4** (M) → **5** (M) → **6** (S) → **7** (M) → **8** (S).

Fazy 1 i 4 nie zależą od decyzji poza DW-1 i DW-5, więc mogą ruszyć pierwsze. Faza 2 zmienia rozmiary w całej aplikacji, dlatego idzie przed Fazą 3: inaczej każdą zmianę układu trzeba by poprawiać drugi raz. Push po każdej fazie z zielonymi testami.

## 6. Miary sukcesu

| Miara | Dziś | Cel |
|---|---|---|
| Początek głównej treści przy 390 × 844 (Grafik, Kalendarz, Dziennik, Dziś) | Faza 0: 927 / 571 / 1149 / 225 px | ≤ 420 px |
| Wypełnione przyciski w widocznym obszarze | Faza 0: 2 / 1 / 5 / 2 | 1 |
| Elementy poza krawędzią przy 360 px | Faza 0: 0 („U ✎” i „Tydzień” leżą w pasku przewijanym bez sygnału — U5/U6) | 0 |
| Najmniejszy tekst na telefonie przy domyślnym rozmiarze | 11 px | 12 px przy ikonie, 13 px poza tym |
| axe WCAG 2.2 AA | 0 | 0 |
| Wejściowy JS / precache | 509,5 KB / 5051 KiB | bez wzrostu |
| Klatki w czasie animacji (telefon) | nie mierzone | ≥ 55 kl./s |

## 7. Pułapki znane z wcześniejszych planów

- `--update-snapshots` nie nadpisuje wzorca w progu 1%. Stary PNG trzeba usunąć i obejrzeć nowy.
- `kaczy-theme` w `prepare` steruje tylko Zeszytem. Inne style mają wzorce w swoim schemacie (`docs/karty-stylow.md`).
- Etykiety przycisków nie mogą zawierać słowa „Cofnij”: ok. 50 testów szuka toastu po tym podciągu.
- Część plików ma końce linii CRLF (np. `documentFingerprint.ts`). Edycje skryptem muszą zachować styl końców linii.
- Zmiana kolejności elementów w widoku przesuwa fokus i kolejność czytnika ekranu, dlatego axe i e2e klawiatury idą po każdej fazie.
