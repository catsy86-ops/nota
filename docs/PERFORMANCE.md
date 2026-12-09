# Wydajność Pracy — pomiar (plan B0.4)

Mierzymy na telefonie, nie w przeglądarce komputera. Wynik trafia do tej tabeli, a od niego zależy Faza 5 planu `plan-praca-budowa-2026-11-10.md`.

## Jak mierzyć

1. `node scripts/seed-praca.mjs seed-praca.json 3000 40` — kopia pełna z 3 000 wpisami i 40 budowami (bez zdjęć, dane zmyślone).
2. Ustawienia → Kopia i dane → Przywróć → wybierz `seed-praca.json`.
3. Przejdź ścieżką: Praca → Dziennik → otwórz 5 budów → przełącz 5 zakładek → zapisz 3 wpisy.
4. Ustawienia → Kopia i dane → „Raport diagnostyczny” → Pobierz. Sekcja „wydajność Pracy” ma p75 reakcji na stuknięcie, najgorszą długą klatkę i czasy `otwarcie-karty-budowy` oraz `zakladka-*`.
5. Do tabeli wpisz urządzenie, wersję (`build` z raportu) i liczby. Na komputerze włącz w DevTools throttling CPU ×4 i powtórz.

Obserwatory (`src/lib/study/perf.ts`) włączają się przy wejściu w Pracę i liczą tylko czasy, bez treści. Liczby są z jednego przebiegu aplikacji (pamięć, bez zapisu).

## Cele

| Miara | Cel |
|---|---|
| Otwarcie karty budowy (do 2 klatek) | mediana < 300 ms |
| Reakcja na stuknięcie | p75 < 200 ms |
| Długa klatka | najgorsza < 200 ms |

## Jak mierzyć bez telefonu (emulacja)

`node scripts/seed-praca.mjs seed.json 3000 40`, potem `npm run build && npx vite preview --port 4174` i
`node scripts/measure-praca.mjs seed.json http://127.0.0.1:4174 5 4` (Pixel 7 w Chromium, dławienie CPU ×4, pięć kolejnych sesji;
czasy liczone w stronie od `pointerdown` do dwóch klatek, bez locatorów Playwrighta, bo `getByRole` liczy nazwy dostępności po całym
DOM pod dławieniem i zawyża wyniki kilkukrotnie). Profil CPU jednej akcji: `node scripts/profile-praca.mjs seed.json karta|dziennik|szukaj`.
To przybliżenie telefonu średniej klasy, nie pomiar na urządzeniu — liczby służą do porównań przed/po.

## Wyniki

| Data | Urządzenie | Build | Karta (mediana) | Stuknięcie p75 | Długa klatka (max) |
|---|---|---|---|---|---|
| — | — | — | — | — | — |
| 2026-11-11 | emulacja Pixel 7, CPU ×4, 3000 wpisów, 40 budów, **przed B5.3** | master 372d6fdd | 503 ms | 592 ms | 1410 ms (otwarcie) |
| 2026-11-11 | to samo, **po B5.3 (`<Activity>`)** | + StudyView | 514 ms | 216 ms | 1446 ms (otwarcie) |
| 2026-12-07 | to samo, po planie „Praca w pracy” | wip 0ff29839 | 620 ms | 248 ms | 1361 ms (otwarcie) |
| 2026-12-07 | to samo, okno dziennika budowy montowane leniwie | + SiteCardDialog | 655 ms | 248 ms | 1321 ms (otwarcie) |
| 2026-12-07 | to samo, `html.modal-open body` (bez dziedziczonych zmian na body) | + features.css | ~510 ms (ślad: 700 → 510) | — | — |

Szczegóły (mediana z 5 sesji, ms): przełączenie na Dziennik 570 → 203, z Nauki na Dziennik 619 → 192, na Budowę 172 → 125, na Naukę 159 → 114;
pierwsze zapytanie w palecie 451 → 445; pamięć po sesji 39 → 32 MB; otwarcie Dziennika do pierwszego wpisu ok. 3,0 s (rozruch aplikacji z 3000
wpisami, bez zmiany); oś ma w DOM 120 wpisów (ostatnie 30 dni), cały DOM ok. 4,7 tys. węzłów; najdłuższe zadanie przy przewijaniu 127 ms.

### Powtórka 2026-12-07

Mediana z 5 sesji (ms), 11.11 → 07.12: na Dziennik 203 → 227, z Nauki na Dziennik 192 → 202, na Budowę 125 → 180, na Naukę 114 → 128,
pierwsze zapytanie w palecie 229 → 335, pamięć po sesji 32 → 46 MB (po drugiej poprawce 38 MB); otwarcie Dziennika do pierwszego wpisu
2,85 s (bez zmiany), w DOM nadal 120 wpisów i ok. 4,9 tys. węzłów. Wszystko przesunęło się o 10–50 ms po przybyciu funkcji z planów
P0–P4 i „Praca w pracy” (karta raportu, linia stanu, braki, podpowiedzi) — żaden cel z tabeli nie został przekroczony bardziej niż 11.11
poza kartą budowy.

Karta budowy (620 ms, cel 300): profil (`scripts/profile-praca.mjs … karta` na buildzie bez minifikacji) daje ~2,5 s z ~3 s próbek
w kodzie przeglądarki — przeliczenie stylów i układu przy `focus` i przy otwarciu modalnego okna nad Dziennikiem z ~4,9 tys. węzłów; JS
aplikacji to ~0,4 s. Zbędna praca w JS usunięta: okno „Dziennik budowy (PDF)” składało cały dziennik (`buildSiteDiary`) przy każdym
otwarciu karty — teraz montuje się przy pierwszym otwarciu, a `siteDiary.ts` ma jeden `Intl.DateTimeFormat` na moduł. Zysk w czasie karty
jest w szumie pomiaru (620 → 655 ms). Ślad ze stosami (2026-12-07, później) pokazał, że w obsłudze kliknięcia Radix wymusza przeliczenie stylu dwa razy: `Presence.getAnimationName`
(~90 ms) i `FocusScope.focusFirst → focus()` (~170 ms stylu ~2,4 tys. elementów + ~45 ms układu). Tyle elementów, bo przy otwarciu zmieniają się
dwie dziedziczone wartości na `body`: `pointer-events: none` (DismissableLayer) i zmienna `--removed-body-scroll-bar-size` (blokada przewijania)
— każda to ~55–100 ms przeliczenia całej strony. Reguła `html.modal-open body { pointer-events: auto !important; --removed-body-scroll-bar-size: 0px !important }`
z klasą ustawianą przez nakładkę (`useModalOpenMark`) trzyma obie wartości bez zmian: karta 700 → ~510 ms (5 sesji). Próba z `body:has(> nakładka)`
była wolniejsza (900–1480 ms) — `:has` na `body` przeliczało całą stronę. Ukrycie osi Dziennika nic nie daje. Do celu 300 ms brakuje ~200 ms:
JS renderu karty (~200 ms) i styl jej ~520 elementów.

**2026-12-08:** ślad (`Tracing`, `UpdateLayoutTree` ze stosami) pokazał, że „JS renderu” to głównie wymuszone przeliczenie stylu w Radix
`Presence.getAnimationName` (1918 elementów, ~130 ms). Przyczyna: reguła `html.modal-open body` zmieniała `--removed-body-scroll-bar-size`
z „niezdefiniowana” na `0px` — to też zmiana dziedziczonej wartości (sama klasa `modal-open` kosztowała ~100 ms przy CPU ×4, klasa bez reguł ~2 ms).
Zmienna jest teraz na `body` na stałe. A/B (3 rundy na zmianę, 2 sesje × 3 otwarcia, CPU ×4, ten sam seed): pierwsze otwarcie 614–692 → 463–537 ms,
kolejne 375–481 → 227–279 ms. **Kolejne otwarcia mieszczą się w celu 300 ms**; pierwsze (~500 ms) zostaje — montowanie 5 segmentów karty
(`forceMount` + `<Activity>`) i leniwe kawałki.

### Wnioski dla Fazy 5 (2026-11-11)

- **B5.3 zrobione:** warunek (pamięć bez regresji) spełniony — pamięć spadła. Reakcja na stuknięcie p75 592 → 216 ms (cel 200).
- **B5.1 (wirtualizacja osi) nie jest potrzebna:** oś ma 120 wpisów w DOM, grupy dni mają `content-visibility: auto`, a po B5.3 powrót na oś kosztuje ~200 ms.
- **Karta budowy 503 ms** (cel 300) — osobny temat (renderowanie karty), nie dotyczy Fazy 5.
- **B5.5 (OPFS) zostaje odłożone** (decyzja architekta B-7): pamięć ~35 MB, zdjęć w pomiarze nie ma, brak sygnału.
- **B5.6 zrobione:** indeks wyszukiwania w Workerze, pierwsze zapytanie 445 → 229 ms; precache +19 KB (próg 4,25 MiB).
- **B5.4 (React Compiler) odrzucone (2026-11-11):** próba na świeżej gałęzi z bieżącego kodu, kompilator tylko dla `src/components/study` i `src/lib/study` (`@vitejs/plugin-react` 6 + `@rolldown/plugin-babel` + `babel-plugin-react-compiler`). Wejściowy JS +0,1 KB gzip (próg ≤ 2 KB — ok), ale build 10 → 14 s (+40%, próg +20%), precache +86 KB (4 405 709 → 4 491 807 B, ponad próg 4,25 MiB), a Dziennik z danymi z 3000 wpisów kończy się `TypeError: Cannot read properties of undefined (reading 'length')` w ErrorBoundary — porównania INP nie dało się wykonać. Wcześniejszy eksperyment z 27.10 (całość, bez filtra) dawał INP −54% w wyszukiwaniu notatek, lecz paczka +39 KB. Wniosek: nie wdrażać; wrócić, gdy kompilator dojrzeje lub gdy da się go włączyć per plik (dyrektywa `"use memo"`) tam, gdzie jest realny zysk.
- **B5.5 (2026-11-11):** `node scripts/measure-photos.mjs` — 1200 × 400 KB: zapis 4,5 s, siatka 60 miniatur 147 ms, quota bez błędów; 300 × 3 MB: siatka 979 ms. OPFS nie wnosi nic ponad IndexedDB dla odczytu (pełne pliki), więc wdrożona została miniatura obok oryginału (siatka czyta ~kilkanaście KB zamiast MB). OPFS zostaje niepotrzebne, dopóki nie pojawią się błędy quoty.


# Wyszukiwanie notatek — pomiar (Cykl 3, 2026-11-12)

`npm run build && npx vite preview --port 4174`, potem `node scripts/measure-notatki.mjs 3000 http://127.0.0.1:4174 2 4`. Skrypt generuje
3000 notatek (co setna ma rzadkie słowo `zxqvbn`), przywraca je z kopii, dławi CPU ×4 i wkleja zapytanie naraz. Ten sam build mierzy dwa tryby:
z Workerem i z usuniętym `window.Worker` (indeks w głównym wątku). „Najgorsza interakcja” wychodzi 0, bo `fill` nie jest zdarzeniem użytkownika.

| Data | Tryb | Pierwsze zapytanie | Kolejne zapytanie | Najdłuższe zadanie | Suma długich zadań |
|---|---|---|---|---|---|
| 2026-11-12 | Worker | 26 177 ms | 121 ms | 8 930 ms | 30 807 ms |
| 2026-11-12 | główny wątek | 19 670 ms | 76 ms | 5 544 ms | 22 317 ms |

| 2026-11-12, po renderze przy przewijaniu | Worker | — | 107 ms | 269–707 ms | 3 168–3 355 ms |
| 2026-11-12, po renderze przy przewijaniu | główny wątek | — | 73 ms | 2 128–2 155 ms | 4 695–4 956 ms |
| 2026-12-07, przed poprawkami | Worker | 88 ms | 185 ms | 1 147 ms | 3 419 ms |
| 2026-12-07, przed poprawkami | główny wątek | 118 ms | 94 ms | 2 081 ms | 5 282 ms |
| 2026-12-07, po poprawkach (`hayOf`, `foldChar`, bez `layout` przy szukaniu) | Worker | 104 ms | 64 ms | 862 ms | 2 545 ms |
| 2026-12-08, własny gest zamiast `drag="x"` (maszyna obciążona) | Worker | 83 ms | 150 ms | 308 ms | 1 453 ms |
| 2026-12-08, własny gest zamiast `drag="x"` (maszyna obciążona) | główny wątek | 126 ms | 219 ms | 1 789 ms | 3 189 ms |

Poprawki z 2026-12-07 opisuje `docs/opis/notatki.md` („Wyszukiwanie przy 3000 notatkach”). Koszt `drag="x"` kart usunięty 2026-12-08 (własny gest w `useCardGestures`) — wiersz niżej; wyniki bez Workera mają duży rozrzut między przebiegami (2,0–2,6 s najdłuższego zadania).

Po zmianie siatki (karty montowane przy przewijaniu) „pierwsze zapytanie” w ms przestało być miarodajne: lista ma od początku tyle samo
zamontowanych kart (24), więc nie ma czego czekać — o koszcie mówią długie zadania. Bez Workera budowa indeksu blokuje wątek na ok. 2 s,
z Workerem najdłuższe zadanie to 0,3–0,7 s.

Wniosek sprzed zmiany siatki: pierwsze zapytanie to głównie zdjęcie 3000 kart z siatki (ekran startowy pokazuje wszystkie notatki) — w obu trybach. Worker nie
skraca interakcji; realny zysk dałaby wirtualizacja lub stronicowanie siatki (ADR-7). Liczby z dwóch sesji, rozrzut duży — do porównań przed/po.

## B0.2 w laboratorium (2026-12-07)

`PERF=1 npx playwright test e2e/phone-lab.spec.ts --project=pixel-7` — emulacja Pixel 7, CPU ×4, czas liczony w stronie (od stuknięcia do dwóch klatek, bez lokatorów). Zmienne: `PHOTOS` (domyślnie 300), `CPU_RATE`, `GLOVE` (próg celu dotyku, 44), `PROFILE=plik.cpuprofile` (profil pierwszego wejścia do Dziennika; czytelny na buildzie `npx vite build --minify false`).

| Pomiar | Wynik |
|---|---|
| Cele dotyku < 44 px (Budowa, Dziennik, karta budowy) | 0 — wszystkie mają równo 44 px (`coarse:min-h-11`), bez zapasu; „Usuń etap” obok wiersza etapu ma „Cofnij” |
| Tryb samolotowy: brak, zdjęcie, początek dnia → zamknięcie → ponowne otwarcie | zapisane (test przechodzi) |
| 1 zdjęcie: karta / Dziennik (pierwsze, kolejne) | 295 ms / 237 ms, ~23 ms |
| 300 zdjęć **przed**: karta / Dziennik (pierwsze, kolejne) | 454–523 ms / 1 763–6 693 ms, ~190 ms |
| 300 zdjęć **po** miniaturach w tle: karta / Dziennik (pierwsze, kolejne) | 592–610 ms / 26–177 ms, ~175 ms |

Przyczyna 1,8–6,7 s: miniatury (B5.5) powstawały leniwie przy pierwszym pokazaniu — profil: `makeThumbBlob` ~1,1 s JS + oczekiwanie na IndexedDB i dekodowanie. Od 2026-12-07 kolejka zdjęć robi miniaturę zaraz po zapisie, osobnym łańcuchem (`imageStore.warmThumb`, `photoQueue.ts`), więc nie opóźnia zapisu kolejnego zdjęcia. Koszt: karta budowy ~+100 ms w tym scenariuszu (A/B trzykrotnie; prawdopodobnie dekodowanie gotowych miniatur w ukrytym Dzienniku) — cel karty 300 ms i tak nie był spełniony (503 ms od 11.11). Rękawic, słońca, dyktowania i czujników ten test nie zastępuje — zostają na telefonie.


### Karta budowy: segmenty montowane przy pierwszym wejściu (P1.1) — 2026-12-09, odrzucone

A/B na `measure-praca` (3000 wpisów, 40 budów, Pixel 7, CPU ×4, po 5 sesji): bez zmiany karta 411 ms (p75 417), reakcja na stuknięcie p75 248 ms; z montowaniem tylko bieżącego segmentu 402–412 ms (p75 428–461), reakcja 248–272 ms. Różnica w szumie. Ukryte segmenty są w `<Activity mode="hidden">`, który React 19 renderuje z niskim priorytetem po pokazaniu widocznej części — ich koszt nie leży na ścieżce otwarcia. Zmiana cofnięta; czas otwarcia karty to nadal głównie styl i układ (patrz wyżej).

### Cele dotyku w trybie budowa (P1.6) — 2026-12-09

`PERF=1 SITE=1 npx playwright test e2e/phone-lab.spec.ts --project=pixel-7 -g "cele dotyku"` (tryb budowa, cel 52 px, liczy też obszar `.tap-target::after`). Przed: Budowa 14, karta budowy 21, Dziennik 35 celów poniżej 52 px — prawie wszystkie 50 px (`coarse:h-11`/`coarse:min-h-11` = 2,75 rem przy 18 px tekstu). Po regułach w `src/styles/site.css` (52 px dla `coarse:*-11`, ikonowe przyciski nagłówka Dziennika, zakładki): 0 / 1 / 0 — zostaje zakładka „Dziś” w karcie ~51–52 px szerokości (wysokość 52 px). Rękawic to nie zastępuje — próba na telefonie zostaje (B0.2).
