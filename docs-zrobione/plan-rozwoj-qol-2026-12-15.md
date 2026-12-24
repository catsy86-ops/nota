# Plan: ulepszenia, QoL i rozbudowa — kolejny etap (2026-12-15)

## Kontekst

Plan wyglądu i UX (Fazy 0–8) jest prawie zamknięty, a pozostałe plany czekają na telefon, hosting albo decyzje (`roadmap.md`, `docs/plan-co-zostalo-2026-12-02.md`). Właściciel chce kolejnego etapu rozwoju, nie zamrożenia. Ma on objąć cztery działy używane na co dzień (Notatki i Skrzynka; Dziś, Terminy i Kalendarz; Grafik; Praca) oraz trzy odłożone kierunki: Kanwę, folder `.md` i scalanie duplikatów. Budżet paczki wolno podnieść, gdy funkcja tego wymaga.

Źródła pozycji: sekcje „Ograniczenia” i „Nie zrobione” w `docs/opis/*.md`, „Zostaje” w `roadmap.md`, `docs/TECH-DEBT.md` i przegląd zrzutów @visual z 2026-12-15. Każda pozycja to luka nazwana w dokumentacji albo widoczna na zrzucie, nie pomysł z powietrza.

Po zatwierdzeniu plan trafia do repo jako `docs-zrobione/plan-rozwoj-qol-2026-12-15.md`, z wierszem w `roadmap.md` („Plany w toku”).

**Rozmiar:** S — do 1 h, M — pół dnia, L — dzień i więcej.
**Każda pozycja kończy się tak:** Vitest, `npm run typecheck`, lint, e2e działu, wpis w `docs/opis/`, commit. Push po zamknięciu etapu z zielonymi testami.

---

## Etap 0 — domknięcie Fazy 8 (S) ✅ 2026-12-15

Stan teraz: poprawki z przeglądu są niezacommitowane, a 70 wzorców @visual już odświeżono (`--update-snapshots=changed`). Poprawki to `InstallBanner.tsx` (bez ucinania), `StudyView.tsx` (`MasteryStrip` z `max-w-xl`), `QuizStart.tsx` (`sm:max-w-md`) i opis w `docs/opis/wyglad.md`.

1. Obejrzeć odświeżone zrzuty: `praca-komputer-*`, `quiz-*`, `notatki-telefon-*`, `paleta-telefon-*`. Potem commit poprawek i osobny commit wzorców.
2. ✅ Przegląd `ux-heuristics` zrobiony (2026-12-15). Pozycje do Etapu 2: D6, D7, P4 (układ), G3, P6 (stopień 2).
3. Uzupełnić plan wyglądu: Faza 8 zamknięta poza ręcznym QA telefonu. Push.

## Etap 1 — fundament (M) ✅ 2026-12-15

- **F1. Zasada budżetu.** Nowa funkcja ładuje się leniwie. Gdy pomiar (`e2e/bundle.spec.ts`) przekroczy próg, podnosimy go w teście i w `CLAUDE.md` z zapisanym powodem i liczbą. Nie usuwamy niczego po cichu.
- **F2. Mniejszy start.** ✅ zamknięte jako nieopłacalne: Vite 8 już scala drobne chunki, a reszta to moduły wspólne ze ścieżkami leniwymi (pomiar 512,1 z 520 KB, 75 plików; `docs/TECH-DEBT.md`).
- **F3. Testy niestabilne.** ✅ relay-sync i editor-cm naprawione (odtworzone i sprawdzone w powtórkach), searchNotes z `retry: 2`, touch-audit już się pomijał; opis w `docs/opis/jakosc.md`.

## Etap 2 — szybkie usprawnienia w działach (S–M, bez zmiany danych, chyba że zaznaczono) ✅ 2026-12-15

### Notatki i Skrzynka
- **N1. Przeciąganie pozycji listy** ✅ już było (nowy plan 5.2, uchwyt dnd-kit); poprawione tylko nieaktualne zdanie w `docs/opis/notatki.md`. Pierwotnie (M): Lista na `@dnd-kit/sortable`, który już jest w zależnościach. Przyciski „Przesuń” i Alt+↑/↓ zostają (dostępność, telefon). Plik: `src/components/ChecklistEditor.tsx`.
- **N2. „Cofnij” po „Wyodrębnij do nowej notatki”** ✅ 2026-12-15 (S). Dziś toast tylko informuje; zamienić go na `toastWithUndo` (`src/lib/undoToast.ts`).
- **N3. Zwijanie gałęzi etykiet zagnieżdżonych w pasku bocznym** ✅ 2026-12-15 (S; bez nowego klucza — stan w `kaczy.sidebarGroups.v1`). Stan zwinięcia trzymany na urządzeniu w nowym kluczu `localStorage`, więc najpierw `docs/dane-wersje.md`.
- **N4. Notatka tygodnia i miesiąca na Dziś** ✅ 2026-12-15 (S; wiersz tylko dla istniejących notatek okresu). Dziś nie ma do nich wiersza; dojdzie wiersz w stylu „Notatka dnia”.
- **N5. Podpowiedź id bloku `^…`** ✅ 2026-12-15 (S; „/link” — „Link do tego akapitu” w menu „/”). Przy linkowaniu do bloku bez id zaproponować id z pierwszych słów zamiast wpisywania ręcznie.

### Dziś, Terminy, Kalendarz
- **D1. „Jutro” z Pracą** ✅ 2026-12-15 (S; leniwy dopisek `TomorrowWork`). Wiersz podglądu jutra (`TodayShiftCard`) pokaże też dostawy, odbiory i zamówienia z Pracy, których dziś brakuje.
- **D2. „Cały dzień” przy tworzeniu terminu z kompozytora** ✅ 2026-12-15 (S; opcja już była — brakowało jej w szkicu: `Draft.reminderAllDay`). Dziś opcja nie wchodzi do okna tworzenia.
- **D3. `.ics` z odłożonym wystąpieniem serii** — bez zmian: `RECURRENCE-ID` już jest (`src/lib/icsExport.ts`), a brak alarmu wyprzedzenia przy odłożonym wystąpieniu jest celowy, jak w aplikacji. Pierwotnie (S): Eksport ma dawać `RECURRENCE-ID`, którego dziś brakuje (`docs/opis/terminy.md`).
- **D6. Dziś na szerokim ekranie** ✅ 2026-12-15 (S; notatki pod obiema kolumnami). Na 1920 px lewa kolumna jest prawie pusta, a notatki tłoczą się w prawej (zrzut `dzis-szeroki`). Wyrównać kolumny w `src/components/review/TodayCards.tsx`.
- **D7. Kalendarz na komputerze** ✅ 2026-12-15 (S). „W tym miesiącu nie ma terminów” stoi między filtrami a przełącznikiem widoku. Przenieść pod siatkę, jak na telefonie (`ReminderCalendarView.tsx`).

### Grafik
- **G1. „Skończyłem teraz” w palecie poleceń** ✅ 2026-12-15 (S; w Grafiku już było — dodane z każdego widoku przy trwającej zmianie). Logikę wynieść z `NowCard` do `src/lib/shifts`, a paleta wywoła tę samą funkcję.
- **G2. Testy przełącznika grafików** — już były (`ScheduleSwitcher.test.tsx`, `schedules.test.ts`); poprawiony nieaktualny opis. Brakuje testu komponentu `ScheduleSwitcher` i przepinania przez store.
- **G3. Dymek podpowiedzi nie przykrywa siatki** ✅ 2026-12-15 — dymek 96 px nad dołem zamiast 150 px (S, przegląd `ux-heuristics`, stopień 2). Jednorazowy dymek „Stuknij dzień…” przy pierwszym wejściu zasłania środek siatki, którą objaśnia. Przenieść go pod siatkę albo zwęzić do jednego wiersza z „Rozumiem” (`ShiftsView.tsx`).

### Praca
- **P1. Zestawienie materiałów** ✅ 2026-12-15 (M): ceny jednostkowe, suma kosztów, zapas na docinki w %, przypięcie analizy do budowy (`siteId` już jest w modelu). Pliki: `src/lib/plans/*`, okno braków. Nowe pola, więc najpierw `docs/dane-wersje.md`.
- **P4. Narzędzia Pracy na komputerze** ✅ 2026-12-15 (S; skróty w rzędzie tytułu, nagłówek Nauki w zakładce). Skróty stoją nad zakładkami (zrzut `praca-komputer`). Ułożyć jak na telefonie: zakładki pod tytułem, nagłówek Nauki w zakładce Nauka (`learnHeader` w `StudyView.tsx` już to umie).
- **P6. Ocena powtórki w quizie** ✅ 2026-12-15 (S, przegląd `ux-heuristics`, stopień 2). Po odpowiedzi przyciski „Od nowa” i „Dobrze” nie mają pytania, a „Od nowa” wygląda jak restart rundy. Dodać pytanie „Jak poszło?” i nazwy „Powtórz jutro” i „Umiem” (`QuizRound.tsx`; testy szukające „Od nowa” do poprawy). Zmiana tylko w tekście, bez zmiany danych.
- **P5. Podział `JournalEntrySheet.tsx`** ✅ już zrobione wcześniej — plik ma ~400 linii. Pierwotnie (M, dług): plik miał ~900 linii; wydzielić dyktowanie, zdjęcia i szkice.

## Etap 3 — odłożone kierunki (M–L, za istniejącymi flagami)

### Kanwa (flaga `canvasBoard`; `src/components/canvas/CanvasBoard.tsx`, `src/lib/canvas/yCanvas.ts`)
- **K1. Zaznaczanie wielu kart** ✅ 2026-12-15 (M; na dotyku bez Shift — dalej jedna karta). Shift+klik i ramka na tle. Stan `selected` w `CanvasBoard` zmieni się z jednego id na zbiór. Przesunięcie i usunięcie grupy to jeden krok Cofnij (`patchNodes`/`removeNodes` w jednym `transact` z `canvas-local`).
- **K2. Minimapa** ✅ 2026-12-15 (M; od `sm`). Małe SVG z prostokątami kart (geometria z `canvasGeometry.ts`); klik przesuwa widok. Ładowana leniwie.
- **K3. Eksport PNG** ✅ 2026-12-15 (M). Rysunek na `<canvas>` jak w `src/lib/shifts/monthImageDraw.ts`, zapis przez `downloadBlob` (`src/lib/downloadBlob.ts`).
- **K4. Etykieta strzałki** ✅ 2026-12-15 (S). Pole `label` już jest w modelu (`model.ts`, limit 200) — dochodzi tylko edycja w aplikacji.

### Folder `.md` (flaga `diskFolder`; `src/lib/folderSync/*`)
- **F-1. Obrazy i załączniki do `_zalaczniki/`** (L). Nazwa pliku z SHA-256 (`src/lib/sha256.ts`), w `.md` link względny, bajty z magazynu obrazów. Kierunek dysk → aplikacja dopiero w drugim kroku. Zmiana manifestu `.notki/stan.json`, więc najpierw `docs/dane-wersje.md`. Testy: `reconcile.test.ts`, `run.test.ts` (na `memoryFs`), `e2e/folder-sync.spec.ts`.
- **F-2. Pola własne z dysku** (S). Według `docs/opis/dane.md` pola już wracają z frontmattera (`parsePropInput`). Do zrobienia tylko test typów pól (data, liczba, lista) i dopisek w `roadmap.md`, że pozycja jest zamknięta.

### Lokalne AI (flaga `meaningSearch`; `src/lib/ai/suggestions.ts`, `src/components/SimilarNotes.tsx`)
- **A-1. Scalanie duplikatów** (M). Przy znaczniku „podobna treść” przycisk „Scal…” z podglądem. Scalanie przez istniejące `planMerge` (`src/lib/mergeNotes.ts`, to samo co w `useBulkNoteOps.ts`), z Cofnij. W porządkowaniu Skrzynki osobna lista par „Możliwe duplikaty”. Prywatne notatki wykluczone, jak w całej Fazie 9.

> **2026-12-16:** F-1, F-2 i A-1 przeszły do `docs/plan-koncowy-2026-12-16.md` (Część B1). Ten plan jest zamknięty.

## Etap 4 — większe rozbudowy (L, po Etapach 2–3)
- **R1. Agenda (tryb „Lista”) w Kalendarzu na komputerze.** ✅ już było (K3.2, `b1aac34f`, 2026-10-27; „Siatka | Lista”).
- **R2. Oś godzin tygodnia w Kalendarzu.** ✅ już było (K3.6, `4e2ef529`, `WeekTimeline.tsx`).

## Decyzje do podjęcia przy realizacji (nie blokują reszty)
- **DQ-1.** Powiadomienie o zbliżającym się terminie usterki w Pracy. Dokumentacja mówi „osobna decyzja”. Rekomendacja: rano w dniu terminu, przez istniejące przypomnienia.
- **DQ-2.** Pinezki na planie (P-10: „dopiero po użyciu”). Rozstrzyga licznik użycia (`trackUse`); bez danych zostaje poza planem.

## Poza zakresem
Telefon (QA, APK, Health Connect), hosting (SE-1, push, KSeF Etap 2) i źródła pytań do Nauki. Zostają w swoich planach.

## Weryfikacja
- Po każdej pozycji: `npx vitest run <pliki działu> --maxWorkers=4`, `npm run typecheck`, `npm run lint`, e2e działu (`npx playwright test e2e/<dział>*.spec.ts`), `e2e/a11y/` dla zmienionych ekranów.
- Zmiana wyglądu: skill `frontend-design` przed kodem. Potem odświeżyć dotknięte wzorce (`npx playwright test -c playwright.visual.config.ts --update-snapshots=changed --grep <ekran>`) i je obejrzeć.
- Zmiana danych (N3, P1, F-1): wpis w `docs/dane-wersje.md` i test zgodności ze starszą kopią.
- Na koniec etapu: `npm run build` i `e2e/bundle.spec.ts` (ewentualne podniesienie progu z powodem), pełne e2e chromium, Pixel 7 `@mobile`, pełny Vitest. Przed commitem `/simplify` i `/code-review`. Przy Folderze i AI także `security-reviewer`.
