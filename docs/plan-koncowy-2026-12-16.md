# Plan końcowy NOTKI 1.0 — Plany „jak FastView”, domknięcie, szlif, wydanie (2026-12-16)

## Kontekst

Właściciel chce skończyć aplikację. Plan ma trzy cele: zbudować w Pracy → Plany przeglądarkę rysunków na wzór DWG FastView, domknąć otwarte punkty i upiększyć całość. Źródła: trzy przeglądy (kod Planów, spis otwartych punktów z `docs/opis/*`, 44 zrzuty @visual) i projekt przeglądarki sprawdzony w kodzie.

Stan dziś: master = wip = `56b80119`, drzewo czyste. Plan rozwoju z 15.12 ma otwarte F-1, F-2 i A-1. Jego R1 i R2 (agenda i oś tygodnia w Kalendarzu) **już istnieją** (K3.2 `b1aac34f`, K3.6 `WeekTimeline.tsx`) — wykreślić. Analizator Planów działa tylko na obrazach: jeden `<image>` w SVG, kopia robocza ≤ 4096 px, bez PDF, DXF i warstw, przyciąganie tylko co 45°, bez pomiaru pola, znaczników i wersji. Pasek narzędzi na telefonie się nie mieści („Zaznac”).

**Decyzje właściciela z 2026-12-16:**
- Pliki: DWG od projektanta, PDF, zrzuty i zdjęcia.
- DWG nie jest czytane w aplikacji. Zamiast tego eksport do PDF w DWG FastView albo do DXF w ODA File Converter. NOTKI czytają PDF i DXF wektorowo; licencja MIT zostaje.
- Przeglądarka dostaje wszystkie cztery funkcje: warstwy i szukanie tekstu, pomiary z przyciąganiem, znaczniki i pinezki (połączone z Dziennikiem), porównanie wersji.
- Kolejność: najpierw Plany, potem domknięcie, szlif i wydanie.

**Zasady wykonania:**
- Każda pozycja kończy się tak: Vitest, `npm run typecheck`, lint, e2e działu, wpis w `docs/opis/` (CLAUDE.md), commit. Push po etapie z zielonymi testami.
- Przed zmianą danych czytamy `docs/dane-wersje.md`. Przed kodem UI ładujemy skill `frontend-design`.
- Przed commitem etapu `/simplify` i `/code-review`. Przy plikach z zewnątrz, synchronizacji i workerach — agent `security-reviewer`. Przy nowej zależności — `performance-engineer`. Testy e2e i zrzuty — `testing-engineer`. Dokumentacja — skill `technical-documentation`.
- Dokumentację API bibliotek (pdfjs-dist, flatbush) sprawdzamy w context7, zanim powstanie kod.
- Rozmiar: S — do 1 h, M — pół dnia, L — dzień i więcej.

Pierwszy krok po zatwierdzeniu: zapisać ten plan jako `docs/plan-koncowy-2026-12-16.md` z wierszem w `roadmap.md`. Plan z 15.12 zamyka się odsyłaczem: F-1, F-2 i A-1 przechodzą tutaj, R1 i R2 dostają ✅ „już było”.

---

## Część A — Plany: przeglądarka rysunków (kolejność P1 → P8)

### Architektura (sprawdzona w kodzie)

**Zgodność wstecz — podgląd rastrowy.** Starsze klienty muszą dalej widzieć analizę, a OCR, wykrywanie koloru i miniatury mają działać bez zmian. Dlatego dla PDF i DXF:
- `AnalysisProject.image`/`work` zostają rastrem PNG wyrenderowanym z wektora. `cleanPlanImage` odrzuca inne typy, a `cleanProject` zwraca wtedy `null`.
- Wszystkie encje zostają we współrzędnych pikseli tego podglądu.
- Źródło wektorowe trafia do **osobnego klucza `x␁pid`** zamiast zagnieżdżonego pola projektu. Starszy klient zgubiłby takie pole przez `pickExtra` przy `updateProject`, a `x␁` pomija przy odczycie, bo `TWO_PART` go nie zna.

**Nowe klucze mapy `plans`** (`src/lib/plans/yPlans.ts`, `model.ts`):

| Klucz | Zawartość |
|---|---|
| `x␁pid` | `{kind:"pdf"\|"dxf", ref, size, page?, pages?, tf, pageW?, pageH?, units?, scaleGuess?}` |
| `a␁pid␁id` | Znacznik `{type:"pin"\|"cloud"\|"arrow"\|"text"\|"measure", pts ≤ 200, text? ≤ 500, color: nazwa tokenu, entryId?, at}`; limit `PLAN_MARKS_MAX = 500` |
| `l␁pid` | Ukryte warstwy: ≤ 500 nazw po 80 znaków |
| `v␁pid` | Wyrównanie wersji `{base, tf}` |
| pola projektu `series`, `rev` | Proste napisy; przeżywają `mergeStored` |

Do zrobienia w `yPlans.ts`:
- Kind `"a"` dopisać do `EntityKind`, `CLEAN`, `LIMIT`, `LIST_OF`, `ENTITY_KEYS` i do `restore`; `x`, `v` i `l` do `TWO_PART`.
- `PlanData` dostaje `marks`.
- Cofanie działa samo (UndoManager origin `"plans"`). Po każdym skończonym znaczniku `stopPlansCapture()`.

**Czego nie zapisujemy w Yjs:**
- Tekstów z rysunku — jest ich tysiące, a limit to 1000. Idą do lokalnej pamięci podręcznej. Do `t␁` trafiają tylko zaakceptowane opisy średnic (`assign.ts`).
- Zdjęć pinezek. Pinezka trzyma tylko `entryId`, a zdjęcia zostają we wpisie Dziennika (`journalEntry.ts`: `images`/`after`). GC, synchronizację i kopię załatwia już `journalRefsIn`.
- Odsyłacza we wpisie Dziennika. „Pokaż na planie” liczymy przeglądem mapy `plans`, bo wpis ma już 7 z 8 dozwolonych nieznanych pól.

**Bajty plików** idą do `imageStore` (`kaczy-images-v1`, klucz SHA-256, `type` dowolny przez `safeMime`). PDF zapisujemy bez zmian. DXF pakujemy gzipem (`CompressionStream`, `application/x-notki-dxf+gzip`). PDF z karty budowy (`siteDocs.ts`) używa tego samego `ref` bez kopiowania.

`planRefsIn` (`planRefs.ts`, bez importu `yjs`) czyta `x␁pid`. Plik jest „syncable”, gdy `size ≤ PLAN_SYNC_MAX_BYTES`. Wtedy GC (`fileRefs.ts`), kopia (`backup/build.ts`) i limity (`mayLeaveDevice`) obejmują źródła bez dalszych zmian.

Ryzyko do opisania w dane-wersje: GC starszego klienta może po 7 dniach skasować u siebie plik źródłowy. Podgląd rastrowy dalej działa.

**Dane pochodne, tylko na urządzeniu, poza kopią** (wpis w `docs/dane-spisy.md`):
- IDB `notki-plan-tiles-v1` — kafle;
- IDB `notki-plan-vector-v1` — model wektorowy i tekst PDF, klucz `${ref}|${PARSER_V}`, LRU 200 MB.

**Render.** `PlanCanvas.tsx` dostaje właściwość `background?: (view, size) => ReactNode`, rysowaną pod `<svg>`. Gdy jest ustawiona, znikają `<rect>` i `<image>`. Gesty, `onPressStart` i nakładka SVG (`PlanOverlay.tsx`) zostają bez zmian.

Kafle 512 px na poziomach powiększenia co 2× (`lib/plans/render/tiles.ts`, czysta logika):
- LRU ok. 64 kafli lub 64 MB; zwalnianie przez `canvas.width = 0`.
- W trakcie gestu rysujemy najbliższy poziom z pamięci, ostre kafle dochodzą po ok. 120 ms.
- Cel: 60 fps przy przesuwaniu, czyli w klatce tylko `drawImage`.

**Biblioteki:**
- **pdfjs-dist** (Apache-2.0) w buildzie legacy (Chrome 125+, Safari 18+), dokładna wersja ≥ 4.2.67 (CVE-2024-4367).
  - Kopiowany do `public/pdf/<wer>/` skryptem `scripts/copy-pdf.mjs` na wzór `copy-mermaid.mjs`; katalog w `.gitignore`.
  - Ładowany przez `import(/* @vite-ignore */)`. Worker modułowy `GlobalWorkerOptions.workerPort` nie potrzebuje łatki Trusted Types.
  - Opcje: `isEvalSupported:false`, `useWorkerFetch:true`, `wasmUrl`, `standardFontDataUrl`.
  - Używamy tylko `getTextContent` i `getOperatorList`, nigdy TextLayer ani AnnotationLayer.
  - Reguła `pdf-engine` (CacheFirst), `globIgnores` `**/pdf/**`.
- **Własny parser DXF** w workerze: tokenizer kodów grup piszący wprost do tablic typowanych. `dxf-parser` tylko jako devDependency do porównań na wzorcach.
- **flatbush** (MIT, kilka KB): indeks budowany w workerze i przekazywany jako `ArrayBuffer`; trafianie i przyciąganie.
- Budżety: start +0 KB, precache +0 KiB. Wszystko leniwe, a `e2e/bundle.spec.ts` dostaje asercje dla `pdfClient`, `dxfWorker`, `planExport` i `pdf/`.

**Bezpieczeństwo plików z zewnątrz:**
- Typ rozpoznajemy po bajtach, nie po `file.type` (`vectorSniff.ts`):
  - `%PDF-` → PDF;
  - `AC10xx` → DWG, z instrukcją konwersji;
  - „AutoCAD Binary DXF” → odmowa;
  - tekst z `0\nSECTION` → DXF.
- Limity:
  - PDF ≤ 50 MB i ≤ 300 stron;
  - DXF ≤ 80 MB i ≤ 500 tys. encji, po rozwinięciu bloków ≤ 2 mln odcinków;
  - napisy ≤ 2 tys. znaków, liczby skończone i |v| ≤ 1e9, zagnieżdżenie bloków ≤ 8, blok wskazujący sam siebie odrzucony.
- Parsowanie w workerze z timeoutem 60 s, wynik sprawdzany jeszcze raz na wątku głównym.
- Tekst tylko przez `textContent`.
- Funkcje `cleanSource`, `cleanMark` i `cleanLayers` przechodzą fuzz w `security.test.ts`. Przegląd `security-reviewer` po P3 i P6.

### P1. Szkielet narzędzi i dług UI Planów (M, bez zmiany danych)

- `PlanEditor.tsx` (533 linie) dzielimy na `components/plans/tools/` z hookiem na narzędzie: `useRouteTool`, `useCalibrateTool`, `useSymbolTool`.
- Pasek narzędzi: `Segmented` (przenieść z `settings/` do `ui/`) na 4–5 narzędzi, reszta w menu „Więcej”. W danej chwili jeden wypełniony przycisk.
- Arkusz panelu przeciągany jak `ui/sheet-snap.ts` (`snapDecision`); uchwyt 44 px.
- Stan ładowania obrazu: `DelayedSpinner`, zamiast pustej kartki.
- Nagłówki paneli z ról typografii zamiast 12 px. `Field`, `Input`, `Slider`, `Progress`, `Badge` i `Card` zamiast surowych kontrolek, w pięciu panelach i w `NewAnalysisDialog`. Pole nazwy ma mieć 44 px.
- Pasek OCR przechodzi na `transform`, bo animowanie `width` jest zabronione w `ruch.md`.
- Klawisze V, R, S, K, M i Esc, wpis w oknie skrótów.
- Podpowiedź pod paskiem także na telefonie, raz na narzędzie.
- Ikona „Dopasuj” zmienia się z Maximize na ScanSearch. „Zestawienie” na telefonie dostaje etykietę.
- Lista: pusty stan z opisem i akcją, budowa przypięta w karcie (`siteId`), wyszukiwanie i sortowanie, `Card variant="interactive"`.
- `PlansView` czeka na `yjsStore.ready()`, zanim pokaże „Brak analiz”.
- Testy:
  - e2e 390 px: brak uciętych etykiet, `scrollWidth ≤ clientWidth`;
  - axe dla edytora;
  - zrzuty telefon i komputer;
  - strażnik surowych przycisków `plans ≤ 10`;
  - pierwsze testy komponentów `components/plans`.

### P2. Renderer kafelkowy, najpierw raster (M, bez zmiany danych)

- `PlanBackground` przez `background` w `PlanCanvas`.
- Powyżej 1:1 rysujemy z oryginału, a nie z kopii roboczej: `createImageBitmap` z prostokątem źródła. Koniec z rozmyciem przy powiększeniu.
- Przełącznik „Ciemny / jasny papier” jako lokalna preferencja widoku.
- Podwójne stuknięcie powiększa, przesuwanie ma bezwładność.
- Testy: fast-check dla siatki kafli (pełne pokrycie bez dziur przy każdej skali i przesunięciu) i powrotu `screenToImage`; e2e — `data-scale` bez zmian, piksele zgodne z dawnym `<image>`.

### P3. Import PDF i „Do Planów” (L; klucz `x␁pid`)

- `pdfClient.ts` obsługuje:
  - wybór strony („Strona 3 z 12”);
  - PDF z hasłem („zapisz bez hasła”);
  - render podglądu: `image` ≤ 8192 px i ≤ 40 MP, `work` ≤ 4096 px;
  - kafle z `page.render` z transformacją i `renderTask.cancel()`.
- Skala: odczyt „1:50” z tekstu i rozmiaru strony. Propozycja trafia do `PlanCalibration` w obecnym kształcie i użytkownik ją potwierdza.
- Strona będąca jednym obrazem (eksport FastView „jako obraz”) jest traktowana jak raster.
- „Szukaj na planie” korzysta z `getTextContent`. Gdy strona nie ma tekstu (pismo SHX narysowane liniami), pokazujemy „Rysunek nie ma warstwy tekstu — rozpoznaj tekst (OCR)” i uruchamiamy `ocrClient`.
- Wejścia:
  - `NewAnalysisDialog` przyjmuje `.pdf`;
  - skrzynka udostępniania (`shareInbox.ts`, `useLaunchIntents.ts`) proponuje „Do Planów” dla PDF i obrazów;
  - karta budowy (`SiteDocsPanel.tsx`) dostaje „Otwórz w Planach” z `siteId` — decyzja D1 z 01.11, nigdy niezrobiona.
- Wykrycie starego Android WebView: komunikat i dalej import PNG.
- Testy:
  - Vitest: `vectorSniff` (ucięty, pusty, DWG), parser skali (fast-check), `planRefsIn` i `restore` z `x`;
  - e2e `plans-pdf.spec.ts` na PDF z jsPDF generowanym w teście (linie, „Ø20”, „1:50”): import, szukanie, skala, analiza bez `x` dalej się otwiera, offline po pierwszym wczytaniu;
  - `bundle.spec` sprawdza `pdf/`.

### P4. Pomiar z przyciąganiem i lupą (M; `a␁` typ `measure`)

- `lib/plans/snap.ts`:
  - przyciąga do końców, środków, przecięć i najbliższego punktu oraz co 15° i 45°;
  - kandydaci pochodzą z tras, znaczników i indeksu flatbush, a dla PDF z odcinków `getOperatorList` (jeden adapter przypięty do wersji);
  - promień liczony w pikselach ekranu.
- `measure.ts` liczy długość, sumę po ścieżce, pole i obwód (wzór Gaussa) oraz kąt. Wynik przez `metersPerPixel`; bez skali pokazuje „px (bez skali)”.
- Lupa 3× z kafli, nad palcem i z przesunięciem.
- „Zapisz pomiar” tworzy znacznik.
- Edycja tras z raportu końcowego Analizatora: wstaw lub usuń punkt w środku trasy, przesuń symbol.
- Testy:
  - fast-check: pole niezmiennicze przy przesunięciu i obrocie, ścieżka = suma odcinków, przyciąganie w promieniu, symetria przecięcia;
  - e2e: przyciągnięcie do końca linii w PDF; pole prostokąta ±0,5%.

### P5. Znaczniki, pinezki → Dziennik, eksport (L; `a␁` typy pin, cloud, arrow, text)

- Narzędzie „Znacznik”: pinezka, chmurka, strzałka i tekst; kolory z tokenów (`tokenColor`, nie hex).
- Pinezka oferuje:
  - „Dodaj usterkę”: wpis `problem` ze zdjęciem przez istniejący przepływ i z `siteId`;
  - „Połącz z wpisem”;
  - „Pokaż na planie” z wpisu Dziennika (indeks odwrotny).
- Przełącznik „Pokaż znaczniki”.
- Leniwy `planExport.ts`: PNG widoku albo całego arkusza w wybranym DPI, PDF przez istniejący leniwy jsPDF, udostępnianie przez `downloadBlob` i Share.
- Testy:
  - fast-check `cleanMark`;
  - test zbieżności mapy `plans` ze znacznikami (wzór `convergence.*.prop.test.ts`);
  - e2e: pinezka ↔ usterka w obie strony; wyeksportowany PNG zawiera kolor znacznika;
  - axe.

### P6. Import DXF, warstwy, szukanie (L; `x` kind `dxf`, klucz `l␁pid`, IDB wektorów)

- `dxf.worker.ts` z klientem `rpc`, postępem i anulowaniem.
- Kodowanie: `$DWGCODEPAGE` ANSI_1250 → `TextDecoder("windows-1250")`; AC1021+ jako UTF-8; sekwencje `\U+XXXX`.
- Encje: LINE, LWPOLYLINE (łuki przez bulge), POLYLINE i VERTEX, ARC, CIRCLE, ELLIPSE, SPLINE (adaptacyjnie), TEXT, MTEXT (formatowanie zdejmowane liniowo, bez regexu), INSERT (z MINSERT), DIMENSION przez swój blok, HATCH (obrys), SOLID, POINT.
- Tabela LAYER: ACI i truecolor; włączona, wyłączona, zamrożona. Paleta ACI zapisana liczbami `0xRRGGBB`, bo `hexColors.test.ts` szuka `#hex`.
- Wynik: na warstwę `Float32Array` (z odjętym przesunięciem świata), teksty, liczniki bloków, zasięg i bufor flatbush.
- Podgląd rastrowy przez OffscreenCanvas; skala automatycznie z `$INSUNITS`.
- Panel „Warstwy”: szukanie, wszystkie/żadna, kolor i liczba elementów.
- Plik DWG dostaje instrukcję: „Zapisz jako PDF w DWG FastView albo przekonwertuj na DXF w ODA File Converter”.
- Testy:
  - fast-check: wygenerowany DXF → parsowanie → geometria w granicy ε; losowe kody grup nie wywracają parsera; limity, odwołanie bloku do siebie, strony kodowe;
  - bench: 50 tys. encji < 2 s (pomiar na telefonie w Części D);
  - e2e `plans-dxf.spec.ts`: warstwy, „Ø25”, blok, łuk, przyciąganie, skala.

### P7. Wersje i porównanie (M; `series`, `rev`, `v␁pid`)

- „Nowa wersja planu” zakłada analizę w tej samej serii. „Porównaj z…” ma trzy tryby: przesuwana kurtyna, nakładka i różnica.
- Wyrównanie: tożsamościowe przy tym samym arkuszu, inaczej ręcznie w 2 punktach.
- Różnice:
  - wektor: skrót zaokrąglonych odcinków na warstwę — dodane (zielone), usunięte (czerwone), bez zmian (szare);
  - raster: różnica w workerze na wyrównanych kopiach roboczych.
- Znaczniki i pinezki można skopiować do nowej wersji.
- Testy:
  - fast-check: diff(A, A) jest pusty; diff(A, B) to diff(B, A) z zamienionymi dodanymi i usuniętymi;
  - e2e: dwa PDF z jsPDF różniące się jedną linią.

### P8. Zestawienie z wektora (M; encje jak dziś)

- „Trasy z warstwy”:
  - łączy polilinie o stykających się końcach i tnie je według `PLAN_ROUTE_POINTS_MAX` i `PLAN_ROUTES_MAX`;
  - tworzy trasy `source:"auto"`, `verified:false`;
  - średnicę bierze z najbliższego opisu (`diameters.ts`, `assign.ts`).
- Liczniki bloków zamieniamy na symbole przez mapowanie nazw bloków zapisane w analizie.
- Działają bez zmian: `summary.ts`, `costs.ts`, `fittings.ts`, `MaterialsPanel.tsx` i „Do braków”.
- Domknięcie łańcucha: „Do zamówienia” (`order.ts`) obok „Do braków”, a w karcie budowy wiersz „Analizy planów”.

---

## Część B — domknięcie otwartych punktów (kod bez telefonu i decyzji)

**B1. Z planu z 15.12:**
- **F-1**: obrazy do `_zalaczniki/`, L. Najpierw `docs/dane-wersje.md` i manifest `.notki/stan.json`; potem `security-reviewer`.
- **F-2**: test typów pól z dysku, S.
- **A-1**: „Scal…” przy „podobna treść” przez `planMerge` (`src/lib/mergeNotes.ts`) z Cofnij, lista „Możliwe duplikaty” w Skrzynce, bez prywatnych notatek, M.
- **DQ-1**: powiadomienie rano w dniu terminu usterki, przez istniejące przypomnienia — według rekomendacji z planu z 15.12, do potwierdzenia przy realizacji.

**B2. Codzienne braki** (z „Ograniczeń” w `docs/opis/*`):
1. Wklejanie do otwartej notatki z zamianą HTML → MD, z tabelami, zagnieżdżonymi listami i obrazami (dziś robi to tylko kompozytor).
2. Obraz upuszczony lub wklejony trafia w miejsce kursora jako `![[…]]`, z paskiem postępu. ✅ 2026-12-19 (`docs/opis/notatki.md`, „obraz w miejscu kursora”).
3. Listy wielokrotne: „Odznacz wszystko”, zwijanie podzadań, przeciąganie rodzica z dziećmi.
4. Alert „Wcześniej” przeżywa szkic i jest widoczny na znaczniku terminu.
5. Przeliczenie o północy: licznik Pracy w Terminach i prognoza serii.
6. Ekran kolejki zdjęć (stan, „Ponów”, „Anuluj”) i ostrzeżenie, gdy PDF albo przywracanie pomija zdjęcia lub podpisy.
7. Dyktowanie dla rur, jak dla kształtek.
8. Podpowiedzi braków z katalogu kształtek na nowej budowie.
9. Edytowalne szablony wpisów na etap (P2.9).
10. Kwota częściowej zapłaty przy „Zapłacone”; prace „wg stawki” wchodzą do wyceny.
11. Ćwiczenia: posiłek i trening z dowolną datą, Cofnij po edycji, suplement odhaczany z „Gotowe”, przerwa po każdej serii, „Wstecz” w treningu prowadzonym.
12. Godziny ciszy z osobnym oknem na weekend.
13. „Ostatnia synchronizacja” dla każdego urządzenia i karta-lider dla powiadomień i automatycznej kopii (Z-7.2, Z-7.3).

**B4. Powiadomienia push w PWA/web (prośba właściciela 2026-12-17):** kod jest (Web Push z własnym serwerem `push-server/`, `src/lib/push/`, `public/sw-notifications.js`, ustawienia `PushSettings.tsx`), ale nie działa „z pudełka”:
- wdrożyć `push-server` (`deploy/README.md`) i wpisać jego adres jako domyślny, z kluczami VAPID;
- sprawdzić od początku do końca: Android (Chrome i APK), komputer, iPhone z PWA na ekranie głównym (iOS 16.4+) — powiadomienie przy zamkniętej aplikacji;
- w ustawieniach jasny stan („Powiadomienia działają” / co zrobić na iPhonie), przycisk „Wyślij próbne”.

**B3. Porządek dokumentacji:**
- usunąć nieaktualne „Ograniczenia” z `docs/opis/*` (ok. 30 pozycji oznaczonych w przeglądzie, m.in. R1, R2, aliasy ZIP, wykres masy, PDF raportu);
- poprawić `roadmap.md`: indeks wyszukiwania, Kanwa, „Etap 0 w toku”;
- progi w `TESTING.md` i `GOTCHAS.md`;
- budżet kopii 100 MB w `praca.md`.

---

## Część C — szlif i upiększenie całej aplikacji (po Plany i B)

Przed każdym działem: `frontend-design`. Po nim przegląd skillami `refactoring-ui` i `ux-heuristics`, na końcu `steve-jobs-design-review` na zrzutach.

- **C1 ✅ (23.12). Wzorce wspólne.**
  - Jeden pusty stan: `StatusPanel` z tytułem, opisem, akcją i rysunkiem (`Sketch`). Do ujednolicenia Plany, Ćwiczenia, Budowa (`SiteHome.tsx`) i ok. 30 linii „Brak …”. Akcja Terminów ma brzmieć „Nowy termin”.
  - Jeden wzór wyboru (W-1: `Segmented`/`ToggleGroup`), także w Grafiku, wycenie i Ustawieniach.
  - Natywne `select` zamienić na `ui/Select`.
  - `disabled:opacity` zamienić na `text-faint` w `tabs`, `toggle-group` i `checkbox`.
  - Podwójna obwódka zaznaczonej zakładki (akcent + pierścień fokusu, `ui/tabs.tsx`).
- **C2 ✅ (23.12). Typografia według ról** we wszystkich działach poza Dziś (`text-xs` 705 → role `ui-meta`/`ui-hint`; najmniejszy tekst na telefonie 13 px). Tytuły okien jednym stylem (`title-page`). `.app-title` w Zeszycie bezszeryfowy, jak tytuł strony.
- **C3 ✅ (23.12). Poprawki ekranów** (z przeglądu zrzutów, od najbardziej widocznych):
  - **Praca:** zakładki ucięte na 390 px; chip „0/18” przeskakuje nad paskiem zakładek.
  - **Grafik:**
    - chip „U” ucięty, bez znaku przewijania;
    - dymek zasłania tygodnie 3–4;
    - pusty miesiąc z 3 przyciskami;
    - prawy panel bez zanikania;
    - akapit o klawiszach nad siatką.
  - **Kalendarz:**
    - komórki bez tła;
    - siatka stylu Plan rozjechana z siatką kalendarza;
    - nieczytelne filtry;
    - pole szukania bez krawędzi;
    - różne nazwy przełącznika widoku na telefonie i komputerze.
  - **Wycena:** przejście na `Field`, jednostka w polu, jedna wysokość pól.
  - **Ustawienia:** jeden poziom nawigacji, „Ruch” bez zawijania, stan powiadomień jako status, nie błąd.
  - **Powłoka:**
    - jeden placeholder wyszukiwarki;
    - logo w każdym widoku;
    - pieczątka „Zapisano” wszędzie taka sama;
    - baner instalacji na telefonie.
  - **Quiz na telefonie:** pytanie nad paskiem nawigacji.
  - **Dziennik:** jedno „+” zamiast trzech.
  - **Długi:** „Ukryj kwoty” tylko przy kwotach; własne rozwijanie zamiast ▶.
  - **Notatka:** „Zapisz” jako przycisk.
  - **Hydraulika:** spokojniejsze tło za treścią.
- **C4 (w większości ✅ 23.12). Pokrycie:**
  - macierz `e2e/a11y/` dla Dziś, Ćwiczeń, Długów, Skarbca, Budowy/Dziennika i Ustawień;
  - zrzuty @visual dla wypełnionej Budowy, Planów (wszystkie narzędzia), Kanwy, widoków notatek i pustych stanów;
  - szerokość 360 i 768 px;
  - cele dotyku 44 px na `/praca?zakladka=plany`.
- **C5. Ruch.** Ostatnie podpisy wspieranych stylów z `opis/wyglad.md` (fala w Hydraulice, linia wymiarowa w Planie) — tylko jeśli zmieszczą się w zasadach `ruch.md`.

---

## Część D — wydanie 1.0 i jedna sesja na telefonie

- **D1. Wersja.**
  - `APP_VERSION` → 1.0 (format według `src/content/changelog.ts`).
  - „Co nowego” od wersji 2026.12.10: plan wyglądu, QoL, Kanwa, Fazy 7–9, Plany. Tekst do akceptacji właściciela.
  - `content/about.ts`.
  - Wzorzec kopii wydania (`GEN_RELEASE_FIXTURE=1`).
  - Plik licencji zależności generowany w buildzie, razem z pdfjs-dist i flatbush (`docs/licencje-zaleznosci.md`).
- **D2. Flagi.** Decyzja w sesji na telefonie: `cmEditor`, `canvasBoard`, `diskFolder`, `meaningSearch` — włączyć na stałe albo usunąć (zasada 10).
- **D3. Jakość.**
  - Dwa pełne przebiegi e2e chromium pod rząd na zielono, plus Pixel 7 `@mobile`.
  - Pełny Vitest i CI master na zielono.
  - Stryker bez spadku.
  - Poprawki chwiejnych testów: `notification-action`, a11y „nauka — miedz”.
- **D4. Jedna zbiorcza sesja QA na telefonie:**
  - `docs/qa-praca-telefon.md` i Cykl 4 z `TODO.md`;
  - Plany: prawdziwy PDF z DWG FastView i DXF z ODA (czas, pamięć, 60 fps, lupa w rękawicach);
  - APK §5a, A1, Health Connect;
  - WG.1–8, W-3, P-1, P-2.
  - Wyniki trafiają do `docs/PERFORMANCE.md`.
- **D5. APK 1.0:** `npm run build:android`, filtry intencji PDF i DXF (przeniesione z P9), wersja zbudowana z wydania.

## Poza zakresem 1.0 (backlog po wydaniu)

Hosting (SE-1, push tor B, przekaźnik, zawężenie `connect-src`), KSeF Etap 2 (token, D-K3, D-K4), monetyzacja, czytnik DWG na licencji komercyjnej, formuły i relacje w bazach (N-2), webcal (K-2), inna waluta w Długach, baza produktów (C-3), pytania do Nauki (materiał właściciela).

## Kolejność i rozmiar

> 2026-12-18: przed częścią C wchodzi `docs/plan-dopracowanie-2026-12-18.md` (Fale 0–2), a jego Fale 3–5 idą razem z C1–C5. Wydanie (D) — po nim.

P1 (M) → P2 (M) → P3 (L) → P4 (M) → P5 (L) → P6 (L) → P7 (M) → P8 (M) → B1 → B2 → B3 → C1 → C2 → C3 → C4 → C5 → D1–D5.

Punkt kontrolny po P5: przeglądarka PDF jest już kompletna dla głównej ścieżki „DWG → PDF z FastView”. Push i krótka sesja z właścicielem na prawdziwym pliku, zanim zacznie się DXF.

## Weryfikacja

- **Po każdej pozycji:**
  - `npx vitest run <pliki działu> --maxWorkers=4`, `npm run typecheck` (nie `tsc -p .`), `npm run lint`;
  - e2e działu: `npx playwright test e2e/plans*.spec.ts --workers=2`;
  - `e2e/a11y/` dla zmienionych ekranów.
- **Zmiana wyglądu:** `npx playwright test -c playwright.visual.config.ts --grep <ekran>`. Zmienione wzorce usuwamy i generujemy od nowa (pułapka progu 1%), potem oglądamy.
- **Zmiana danych:**
  - wpis w `docs/dane-wersje.md` i `docs/dane-spisy.md`;
  - test zgodności: analiza bez `x␁`/`a␁` otwiera się w nowej wersji, a nowa analiza ma czytelny podgląd w logice starszej wersji (raster i `cleanProject`);
  - `docMapsInventory.test.ts`.
- **Koniec etapu:**
  - `npm run build` i `e2e/bundle.spec.ts`: start ≤ 520 KB, precache ≤ 5,0 MiB, pdf i dxf poza precache;
  - pełne e2e chromium i Pixel 7 `@mobile`, pełny Vitest;
  - `/simplify` i `/code-review`;
  - CI (`gh run list --branch master -L 1`).
- **Plany ręcznie:** MCP Playwright/Puppeteer na `npm run preview`:
  - import PDF i DXF generowanych skryptem;
  - pomiar z przyciąganiem, pinezka → usterka, porównanie wersji, eksport PNG;
  - dla porównania jeden zrzut z FastView.
