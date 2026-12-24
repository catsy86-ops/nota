# Plan ostateczny — dopracowanie NOTKI dział po dziale (2026-12-09)

Plan zamyka serię planów z października–grudnia. Powstał z przeglądu wszystkich działów na stanie `master` = `f8c1a327`: miary kodu, miejsca najczęstszych zmian (git od 2026-11-01), pokrycie testami, otwarte punkty z `roadmap.md`, `TODO.md`, `docs/TECH-DEBT.md`, planów w toku i przeglądu wyglądu (`docs/wyglad-przeglad/README.md`). Każdą tezę o kodzie sprawdzono w repozytorium.

Plan nie dodaje nowych dużych funkcji. Jego cel: aplikacja, której można zaufać na co dzień — sprawdzona na telefonie, bez martwych przełączników, z testami tam, gdzie chodzi o pieniądze i dane, i z kodem łatwym do zmiany w miejscach, które zmieniają się najczęściej.

**Oznaczenia.** [K] — kod bez decyzji, można robić od razu. [D] — decyzja właściciela. [W] — sprawdzenie na telefonie albo materiał od właściciela. [P] — robić dopiero, gdy pomiar pokaże potrzebę. Rozmiar: S (do 2 h), M (pół dnia–dzień), L (kilka dni). Priorytet: P0 (najpierw) … P3 (przy okazji).

**Stan:** zapisany 2026-12-09, realizacja nie zaczęta.

## 1. Stan wyjściowy

| Miara | Wartość |
|---|---|
| Testy Vitest | 711 plików, 5267 testów, zielone |
| Testy e2e | 317 plików, 1577 testów (1,3 h; `a11y.spec.ts` sam 18,6 min), zielone 2026-12-09 po poprawce dwóch niestabilnych |
| Testy mutacyjne (Stryker) | 89,98% na kodzie pieniędzy i prawa pracy; 186 przeżyłych mutantów (głównie `ksef/invoice.ts` 72, `shifts/summary.ts` 51) |
| Paczka | wejściowy JS ≤ 520 KB gzip, precache ≤ 4,95 MiB (próg niemal wyczerpany: 4941 KiB) |
| Higiena kodu | 0 `any`, 0 `@ts-ignore`, 1 TODO w kodzie, 80 `eslint-disable` (z powodem), 33 `!important` (strażnik) |
| Wydajność Pracy (emulacja, CPU ×4, 3000 wpisów) | karta budowy ~510 ms (cel 300), stuknięcie p75 248 ms (cel 200) |
| Dokumentacja | 11 plików działów, 572 rozdziały w `docs/opis/` |

**Miejsca najczęstszych zmian (od 2026-11-01, bez testów):**

| Plik | Zmian | Linii |
|---|---|---|
| `src/pages/Index.tsx` | 56 | 797 |
| `src/components/study/SiteCardDialog.tsx` | 46 | 575 |
| `src/components/study/JournalEntrySheet.tsx` | 36 | 407 |
| `src/lib/privateNotes.ts` | 33 | 1730 |
| `src/lib/yjsStore.ts` | 32 | 367 |
| `src/components/settings/BackupSettings.tsx` | 32 | 674 |
| `src/components/study/StudyJournal.tsx` | 31 | 577 |

Duży plik, który zmienia się często, to miejsce, gdzie najłatwiej o błąd i gdzie porządek zwraca się najszybciej. Duży plik, którego nikt nie rusza, nie wymaga pracy.

## 2. Zasady pracy

Zasady obowiązują przy każdym punkcie planu. Większość już działa w repozytorium — tu są zebrane w jednym miejscu.

1. **Najpierw pomiar, potem optymalizacja.** Zmiany wydajności tylko z liczbą przed i po (`scripts/measure-praca.mjs`, `docs/PERFORMANCE.md`). Bez liczby punkt czeka jako [P].
2. **Porządkujemy tylko to, co się zmienia.** Refaktoryzacja wyłącznie w plikach z listy częstych zmian albo przy pracy nad funkcją w danym pliku. Przed podziałem pliku — test charakteryzujący, który zapisuje obecne zachowanie.
3. **Zmiana struktury i zmiana zachowania nigdy w jednym commicie** (konwencja z `docs/TECH-DEBT.md`). Commit struktury przechodzi te same testy bez ich zmiany.
4. **Głębokie moduły.** Nowy podział daje mały interfejs i ukrywa szczegóły; nie dzielimy pliku na wiele cienkich przelotek tylko po to, żeby był krótszy.
5. **Piramida testów.** Logika i dane w Vitest (`src/lib/**`), przepływy użytkownika w e2e, dostępność w axe (WCAG 2.2 AA), wygląd w `@visual`. Kod pieniędzy, prawa pracy i szyfrowania — dodatkowo testy własności albo mutacyjne.
6. **Testy e2e odporne na obciążenie.** Zamiast długiego czekania — krótkie próby w `expect(…).toPass()`; lokalnie `--workers=1`; niestabilny test naprawiamy albo opisujemy przyczynę, nie pomijamy po cichu.
7. **Zgodność danych.** Każda zmiana pola, mapy Yjs, klucza `localStorage`, bazy IndexedDB albo sekcji kopii — najpierw `docs/dane-wersje.md`, potem wpis w dzienniku formatów. Starsza wersja aplikacji nie może gubić danych bez ostrzeżenia.
8. **Bezpieczeństwo przy granicach zaufania.** Zmiany w Yjs, synchronizacji, przekaźniku, plikach, szyfrowaniu, CSP — przegląd agentem `security-reviewer` przed commitem. Nowe ujście HTML tylko przez strażnika (`htmlSinkGuard.test.ts`).
9. **Budżety paczki są twarde.** Nowa zależność albo wzrost paczki — agent `performance-engineer` i zapas w `e2e/bundle.spec.ts`.
10. **Flagi funkcji mają koniec.** Funkcja za flagą po pełnym e2e i QA telefonu staje się domyślna, a flaga i stara ścieżka znikają w następnym wydaniu. Przełącznik, który nic nie robi, nie trafia do Ustawień.
11. **Jedno źródło prawdy dla wzorców UI.** Nowy wzorzec (przełącznik, pole, karta) w `src/components/ui/` z wpisem w `docs/komponenty.md`; skill `frontend-design` przed zmianą wyglądu.
12. **Wydanie ma notatkę.** Każde wypchnięcie z widoczną zmianą podbija `APP_VERSION` i dopisuje „Co nowego” (`src/content/changelog.ts`) zdaniami dla użytkownika.

### Definicja „zrobione”

Punkt planu jest zrobiony, gdy:

- `npm run typecheck`, `npm run lint` i Vitest są zielone, a dotknięte e2e (z axe) przechodzą na `chromium`, `iphone-14` i `pixel-7`, jeśli zmiana dotyczy telefonu.
- Przy zmianie wyglądu: zrzuty `@visual` przejrzane, nie tylko odświeżone.
- Przy zmianie danych: wpis w `docs/dane-wersje.md` i test starego formatu.
- Opis w pliku działu w `docs/opis/` jest aktualny (z hashem commitu i datą).
- Przed commitem: `simplify` i `code-review` na diffie etapu.
- Punkt w tym planie ma ✅ z datą.

## 3. Ustalenia przekrojowe

### 3.1 Martwe przełączniki i edytor za flagą (najważniejsze ustalenie)

Ustawienia → „Funkcje w przygotowaniu” pokazują 11 przełączników, wszystkie domyślnie wyłączone (`src/lib/featureFlags.ts`). Kod czyta tylko trzy: `cmEditor` (`NoteEditor.tsx`, `useNoteEditSession.ts`), `labelOcr` (`DietSection.tsx`) i `workTrials` (`EntryToolsSection.tsx`). Pozostałe osiem — `relaySync`, `graphLocal`, `searchIndex`, `bases`, `richContent`, `folderSync`, `canvas`, `localAi` — nie jest czytane nigdzie: funkcje Faz 2–6 działają bez flagi, a Fazy 7–9 nie istnieją. Użytkownik przełącza coś, co nic nie zmienia (heurystyka Nielsena: zgodność systemu z rzeczywistością i informacja zwrotna).

Edytor CodeMirror z podglądem na żywo jest za flagą od 2026-10-23 i nadal się rozwija (osadzenie `![[…]]`, 2026-12-09). Utrzymujemy dwa edytory, dwa zestawy testów (projekt Playwright `chromium-cm`) i dwie ścieżki w `useNoteEditSession`, a większość użytkowników widzi starszy.

### 3.2 Pliki do uporządkowania

Wg zasady 2 kolejność wynika z tabeli częstych zmian i wagi pliku: `privateNotes.ts` (szyfrowanie, 1730 linii), `Index.tsx` (powłoka Notatek), `BackupSettings.tsx` (kopie), `SiteCardDialog.tsx` (Praca). `yjsSync.ts` (1116 linii, 17 zmian) i `relayProvider.ts` (784) — tylko przy następnej zmianie synchronizacji.

### 3.3 Testy

- Kod pieniędzy i prawa pracy ma 186 przeżyłych mutantów — to luki w testach w miejscach, gdzie błąd kosztuje.
- Komponenty bez testów jednostkowych: `components/plans` (2017 linii), `components/vault` (1162), `components/reminders` (197). Plany i terminy pokrywają e2e (4 i 14 plików); Skarbiec ma 2 pliki e2e na najbardziej wrażliwy dział.
- Znane niestabilne testy: `reminders-agenda.spec.ts` (dwa przyciski „Zapisz” przy 2–4 procesach), `debts-due:76`, `notification-action:19`, `view-change:92`, `mobile.spec:20` (iPhone), `searchNotes.test.ts` (50 ms), `yjsStore.chunked`.

### 3.4 Wydanie

`APP_VERSION` stoi na `2026.12.06`, a od tamtej pory weszły m.in. aliasy w eksporcie MD/ZIP, osadzenie `![[…]]` w edytorze, PDF bez sieci, kolejka zdjęć z przyczyną błędu, limity kopii 100/200 MB i opcja podpisów w kopii.

## 4. Dział po dziale

### 4.1 Notatki (`docs/opis/notatki.md`, 50 rozdziałów)

**Stan.** Najbogatszy dział: edytor, czytnik, sieć wiedzy (aliasy, osadzanie, bloki, graf), bazy, wzory, diagramy, wyszukiwanie w Workerze. Dopracowany na 390 px (2026-12-06). Ryzyko: `Index.tsx` to najczęściej zmieniany plik w repozytorium, a `AddNoteBar.tsx` (798 linii) i `NoteReader.tsx` (716) są duże.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| N-1 | Edytor z podglądem domyślnie: najpierw próba na telefonie (klawiatura Androida z podpowiedziami, polskie znaki, dyktowanie, zaznaczanie, wklejanie), potem `cmEditor` domyślnie włączony; po jednym wydaniu usunąć `textarea`, flagę i projekt `chromium-cm` | Zasada 10; dwa edytory to podwójne utrzymanie, a lepszy jest ukryty | `NoteEditor.tsx`, `useNoteEditSession.ts`, `featureFlags.ts`, `playwright.config.ts` | [D] + [W], potem [K] | M | P1 |
| N-2 | **Zrobione 2026-12-11** (`IndexHosts.tsx`, nasłuch powiadomienia w `useInboxCapture`, mapa §4). Wydzielić z `Index.tsx` części, które zmieniają się razem (sprawdzić `git log -p` od 2026-11-01); mapa w `docs/index-mapa.md` | Plik nr 1 na liście częstych zmian | `src/pages/Index.tsx` | [K] | M | P2 |
| N-3 | Sprawdzić na telefonie nowości z 2026-12-09: aliasy w eksporcie/imporcie ZIP, osadzenie `![[…]]` w edytorze | Nowe, sprawdzone tylko w emulacji | — | [W] | S | P1 |
| N-4 | Indeks wyszukiwania w Workerze i zrzut do IndexedDB | Tylko gdy pomiar przy 3000 notatkach na telefonie pokaże pierwsze zapytanie > 300 ms | `src/workers/`, `searchNotes` | [P] | M | P3 |
| N-5 | `AddNoteBar.tsx` — podział na części paska tylko przy następnej zmianie kompozytora (reduktor jest już w `lib/noteDraft.ts`) | Zasada 2 | `AddNoteBar.tsx` | [K] | M | P3 |

### 4.2 Dziś i Skrzynka (`docs/opis/dzis.md`, 16 rozdziałów)

**Stan.** Stabilny: karta zmiany, zaległe, terminy, powtórki, podgląd jutra. 10 plików e2e. Bez otwartych punktów w kodzie; Dziś 3.4 wypadło decyzją D-3.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| D-1 | QA telefonu: Skrzynka 2.5 (szybkie przechwycenie z udostępniania) i karta Dziś rano/wieczorem | Zaległe z Cyklu 4 | `docs/qa-praca-telefon.md` | [W] | S | P1 |
| D-2 | Po QA — tylko poprawki z listy QA, bez nowych kart | Dział jest kompletny; nowe karty zwiększają szum na ekranie startowym | — | [K] | S | P3 |

### 4.3 Terminy, przypomnienia i powiadomienia (`docs/opis/terminy.md`, 21 rozdziałów)

**Stan.** Pełny zestaw: serie, godziny ciszy, poranne podsumowanie, „Odłóż”, historia powiadomień, alarmy APK na 60 dni/400 alarmów. Brakuje próby na prawdziwym telefonie i serwera push (tor B).

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| T-1 | **Emulator 2026-12-12 (`notki-2360-466c0316`):** alarm przy zamkniętej aplikacji ✅, po restarcie ✅, przyciski przy zimnym starcie ✅ po poprawce dymku; zostaje oszczędzanie baterii producenta na prawdziwym telefonie. Próba A1 na telefonie z APK (plan APK §5a): alarm przy zamkniętej aplikacji, po restarcie telefonu, w trybie oszczędzania baterii | Bez niej przypomnienia w APK są niesprawdzone | `docs/plan-apk-2026-12-04.md` | [W] | S | P0 |
| T-2 | **Zrobione 2026-12-10: błąd testu** — pasek i dymek zostają w drzewie na czas animacji wyjścia (~250 i ~100 ms), aplikacja nie dubluje notatki (`committedRef`); test czeka na zniknięcie przycisku. Ustalić przyczynę dwóch przycisków „Zapisz” w `reminders-agenda.spec.ts` przy kilku procesach: błąd aplikacji (podwójny render paska) czy testu | Niestabilny test może ukrywać prawdziwy błąd | `e2e/reminders-agenda.spec.ts`, pasek nowej notatki | [K] | S | P1 |
| T-3 | Tor B (push z serwera) i zawężenie `connect-src` w CSP | Zależy od hostingu (SE-1) | `push-server/`, `docs/plan-powiadomienia-2026-12-04.md` | [D] | L | P3 |

### 4.4 Kalendarz i Grafik (`docs/opis/kalendarz-grafik.md`, 13 rozdziałów)

**Stan.** Grafik liczy godziny, nadgodziny, porę nocną, dodatki i okres rozliczeniowy wg Kodeksu pracy. Kalendarz ma święta, agendę i tydzień. `shifts/summary.ts` (521 linii) ma 51 przeżyłych mutantów — w kodzie, który liczy wypłatę.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| G-1 | **Zrobione 2026-12-10** (93,1%, reszta równoważna; `docs/opis/jakosc.md`, „G-1 i P-3”). Dopisać testy dla przeżyłych mutantów w `summary.ts` (pora nocna, premie), mutanty równoważne opisać w komentarzu | Błąd w liczeniu wypłaty to realna strata użytkownika | `src/lib/shifts/summary.mutation.test.ts` | [K] | M | P1 |
| G-2 | **Zrobione 2026-12-11** (liczniki warstw bez zer, „Dziś i jutro” jedną linijką przy pustych dniach; siatka ~185 px wyżej). Kalendarz na telefonie: cztery liczniki nad siatką i zdanie „nie ma terminów” przy pustym miesiącu, dwie karty mówiące to samo (przegląd wyglądu nr 4); najpierw sprawdzić aktualny zrzut | Dużo treści przed siatką miesiąca | `ReminderCalendarView.tsx` | [K] | S | P2 |
| G-3 | `aria-live` w Grafiku w czytniku ekranu (TalkBack) | Zaległe z `TODO.md` | — | [W] | S | P2 |
| G-4 | Webcal (K-2) | Decyzja odłożona — zostaje | — | [D] | — | — |

### 4.5 Praca (`docs/opis/praca.md`, 151 rozdziałów)

**Stan.** Największy dział (ok. 33 tys. linii w `components/study` i `lib/study`): budowy, dziennik, zdjęcia, braki, etapy, protokoły, raporty, wyceny, faktury KSeF (Etap 1), klienci, plany, Nauka. Plany z 2026-12-06 i 2026-12-08 zrobione w kodzie. Pięć plików Pracy jest na liście częstych zmian. Karta budowy ~510 ms wobec celu 300 ms.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| P-1 | Jedna sesja QA Pracy na telefonie: P3.2, rękawice (52 px), PDF w trybie samolotowym, gest przesuwania kart, kolejka zdjęć | Wszystko w kodzie, nic na urządzeniu | `docs/qa-praca-telefon.md` | [W] | M | P0 |
| P-2 | Pomiar karty budowy na telefonie; jeśli > 300 ms: `content-visibility` dla ukrytych segmentów i mniejsze drzewo pierwszego ekranu karty (P1.1 odrzucone — samo opóźnienie montażu nic nie dało) | Zasada 1; emulacja to tylko przybliżenie | `SiteCardDialog.tsx`, `docs/PERFORMANCE.md` | [P] | M | P2 |
| P-3 | **Zrobione 2026-12-10** (98,2%, zostało 5 równoważnych; `docs/opis/jakosc.md`, „G-1 i P-3”). Testy dla przeżyłych mutantów w `ksef/invoice.ts` (zaokrąglenia w gałęziach brutto, komunikaty walidacji) | 72 luki w kodzie faktur | `src/lib/ksef/invoice.mutation.test.ts` | [K] | M | P1 |
| P-4 | `SiteCardDialog.tsx` — wydzielić stan segmentów i nagłówka do hooka tylko przy następnej zmianie karty (okna już w `useSiteCardWindows`) | Plik nr 2 na liście częstych zmian | `SiteCardDialog.tsx` | [K] | M | P3 |
| P-5 | Tydzień liczników (W0.3), potem drugi przegląd kolejności ekranu Budowa | Kolejność oparta na danych, nie na zgadywaniu | `docs-zrobione/plan-praca-w-pracy-2026-12-06.md` | [W] | S | P2 |
| P-6 | Test ze znajomymi (P5.3) | Jedyny sposób, żeby sprawdzić, czy obca osoba zrozumie Pracę | — | [W] | M | P2 |
| P-7 | KSeF Etap 2: token testowy, D-K3 u księgowej, D-K4 | Blokuje wysyłkę faktur | `docs/plan-ksef-etap2.md`, notatka do decyzji: `docs/decyzje-se1-p7-2026-12-13.md` | [W] + [D] | L | P2 |
| P-8 | Więcej pytań do Nauki (P4.1, P4.4, P4.6) | ok. 29 pytań na 18 tematów | — | [W] | M | P3 |
| P-9 | **Pomiar 2026-12-12:** wejściowy JS 509,5 KB gzip (71 plików), precache 4979 KiB — poniżej progu 515 KB, bez zmian. Połączyć małe moduły Pracy z paczki startowej w jeden chunk | Dług z `TECH-DEBT.md`; zysk mały — tylko jeśli paczka startowa dojdzie do 515 KB | `vite.config.ts` | [P] | S | P3 |

### 4.6 Osobiste: Ćwiczenia, Długi, Skarbiec (`docs/opis/osobiste.md`, 62 rozdziały)

**Stan.** Ćwiczenia (trening, dieta, waga, suplementy, Health Connect w kodzie), Długi (plany spłat zgodne z KC), Skarbiec (szyfrowane notatki i pliki, łańcuch kluczy, passkey). `privateNotes.ts` to największy plik w repozytorium (1730 linii) i czwarty na liście zmian — a dotyczy szyfrowania.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| O-1 | **Zrobione 2026-12-11** (fasada 150 linii, moduły w `src/lib/private/`, plan `docs-zrobione/plan-o1-privatenotes.md`). Podział `privateNotes.ts` na głębokie moduły: nagłówek i łańcuch kluczy, blokada i sesja, zapis i odczyt treści, odzysk. Najpierw testy charakteryzujące granic modułów; commit struktury bez zmian zachowania; przegląd `security-reviewer` | Najbardziej wrażliwy kod w jednym pliku, który często się zmienia | `src/lib/privateNotes.ts`, `src/lib/private/` | [K] | L | P1 |
| O-2 | **Zrobione 2026-12-11** (`VaultDialogs.test.tsx`, 16 testów). Testy komponentów `VaultDialogs.tsx` (499 linii): złe hasło, przerwane odblokowanie, zmiana hasła, passkey niedostępny | 0 testów jednostkowych UI Skarbca | `src/components/vault/` | [K] | S | P2 |
| O-3 | Skarbiec na dwóch telefonach (prawdziwe `privateNotes`, K8) | Zbieżność sprawdzona tylko w testach | — | [W] | S | P1 |
| O-4 | Health Connect (C5.1) i etykieta ze zdjęcia (C4.5) na telefonie; Długi Etap 5 QA | W kodzie, niesprawdzone na urządzeniu | `docs-zrobione/plan-zdrowie-c51.md` | [W] | S | P2 |
| O-5 | **Zrobione 2026-12-12** (decyzje: Grafik „Koniec zmiany”, Długi „Pożyczka/Zwrot”; opis w `docs/opis/wspolne.md`). Formy męskie w Długach („Oddał”, „Pożyczyłem”) — zamienić na neutralne („Oddano”, „Pożyczka”) w całym dziale | Aplikacja zwraca się do każdego; uwaga z 2026-12-06 | `src/components/debts/` | [D] | S | P3 |
| O-6 | D-2, D-3 (Długi), C-3 (baza produktów) | Decyzje odłożone — zostają | — | [D] | — | — |

### 4.7 Dane, synchronizacja i kopie (`docs/opis/dane.md`, 38 rozdziałów)

**Stan.** Yjs, P2P (WebRTC), przekaźnik E2E, kopie JSON/ZIP z limitami 100/200 MB, codzienne migawki, migracje z dziennikiem formatów. `BackupSettings.tsx` i `yjsStore.ts` są na liście częstych zmian.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| DA-1 | **Zrobione 2026-12-10** (`releases.test.ts`, `release-2026.12.10.json`). Kopie z poprzednich wydań jako pliki wzorcowe: przy każdym wydaniu zapisać małą kopię do `src/test/fixtures/` i test, że bieżąca wersja ją wczytuje bez strat | Zgodność wstecz sprawdzona raz (Cykl 1), a format się zmienia co tydzień | `src/test/fixtures/`, `src/lib/backup/` | [K] | S | P1 |
| DA-2 | **Zrobione 2026-12-11** (`useRestoreBackup.ts` + 11 testów, widok `RestoreBackup.tsx`; raport i limity bez logiki — zostały). Wydzielić z `BackupSettings.tsx` stan przywracania, raportu i limitów do hooka z testami Vitest; komponent zostaje widokiem | Plik nr 6 na liście zmian, logika kopii testowana tylko przez e2e | `BackupSettings.tsx`, `src/lib/backup/` | [K] | M | P2 |
| DA-3 | QA na dwóch telefonach: zdjęcia i odhaczenia równocześnie (Etap 6 modelu Yjs) | Zaległe z `TODO.md` | — | [W] | S | P1 |
| DA-4 | Hosting przekaźnika i `push-server` (SE-1) | Od niego zależą T-3 i KSeF z serwera | `deploy/README.md`, notatka do decyzji: `docs/decyzje-se1-p7-2026-12-13.md` | [D] | L | P3 |
| DA-5 | `yjsSync.ts` — podział (sygnalizacja, pokój, WebRTC) dopiero przy następnej zmianie synchronizacji, ze strażnikiem `npm run test:convergence` | Zasada 2 | `src/lib/yjsSync.ts` | [K] | M | P3 |

### 4.8 Powłoka, Ustawienia i telefon (`docs/opis/powloka.md`, 44 rozdziały)

**Stan.** Pasek boczny, dolny pasek, paleta poleceń, Ustawienia z wyszukiwarką, PWA, APK z podpisanym kluczem. Pierwszy podpisany APK czeka na instalację.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| S-1 | **Zrobione 2026-12-10.** Usunąć osiem przełączników, których kod nie czyta (§3.1), i zdanie „część z nich jeszcze niczego nie zmienia”. Zostają `cmEditor` (do N-1), `labelOcr`, `workTrials`. Zgodność: `cleanFeatureFlags` odrzuca nieznane klucze, starsza wersja dostaje brakujące jako wyłączone — wpis w `docs/dane-wersje.md` | Zasada 10; przełącznik bez skutku myli | `featureFlags.ts`, `FeatureFlagsSettings.tsx`, `featureFlags.test.ts` | [K] | S | P0 |
| S-2 | **Zrobione 2026-12-10 (wersja 2026.12.10, treść czeka na akceptację).** Wydanie 2026.12.09: `APP_VERSION` i „Co nowego” (treść do akceptacji właściciela) | §3.4 | `src/content/changelog.ts` | [K] + [D] | S | P0 |
| S-3 | **Emulator 2026-12-12:** 5.1, 5.2, 5.3 (restart), 5.4, 5.5 (kopia), 5.9, 5a.1, 5a.3 ✅; cztery błędy poprawione (de1d0548, 466c0316). Nowy klucz podpisu (309b6e90). Zostaje: 5.6–5.8, 5.10, 5a.2, 5a.4–5a.12 na telefonie. APK: instalacja, §5 i §5a, ikona, zamknięcie §7 | Pierwsze wydanie natywne | `docs/plan-apk-2026-12-04.md` | [W] | M | P0 |
| S-4 | Pomiar pamięci pod `<Activity>` (3.5) na telefonie | Decyzja, czy trzymać więcej działów w pamięci | `docs/opis/jakosc.md` | [W] | S | P2 |
| S-5 | iOS: S3.1 z `docs/TESTING.md` (Safari, PWA na ekranie głównym) | WebKit sprawdzony tylko w emulacji | — | [W] | S | P2 |

### 4.9 Wygląd i ruch (`docs/opis/wyglad.md`, 67 rozdziałów)

**Stan.** 15 stylów × 2 schematy, pory roku, krój, efekty, zestawy. Każda zmiana UI to do 30 wariantów do sprawdzenia w zrzutach i axe.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| W-1 | **Zrobione 2026-12-11** (karteczka z obrysem akcentu w `tabs.tsx`, `toggle-group.tsx`, `Segmented`; 55 wzorców `@visual` odświeżonych). Jeden wzorzec przełączników: dziś „pigułka” (`Segmented` w Ustawieniach i `ViewSheet`) obok zakładek z obrysem (`TabsList` w Pracy, Ćwiczeniach, Ustawieniach). Najpierw aktualne zrzuty, potem jeden styl aktywnego elementu w `ui/` | Wniosek nr 1 przeglądu wyglądu; spójność (heurystyka 4) | `src/components/ui/`, `docs/komponenty.md` | [K] | M | P2 |
| W-2 | ✅ **Decyzja 2026-12-12:** wspierane Zeszyt, Hydraulika, Plan, Neon; reszta zamrożona (`docs/karty-stylow.md`); wzorce @visual jasnych Planu/Neonu/Hydrauliki dodane. Ustalić 3–4 style w pełni wspierane (zrzuty, axe, pomiar klatek), resztę zamrozić — bez nowych stylów i bez nowych efektów w zamrożonych | Koszt utrzymania rośnie z każdym stylem | `docs/karty-stylow.md` | [D] | S | P2 |
| W-3 | Pomiar klatek na telefonie (Zorza, Poświata, pory roku) | Zaległe z planu motywów | — | [W] | S | P2 |
| W-4 | `!important`: obniżać próg strażnika przy każdej zmianie pliku CSS | Zasada 2 | `src/styles/` | [K] | S | P3 |

### 4.10 Wspólne (`docs/opis/wspolne.md`, 29 rozdziałów)

**Stan.** Komponenty `ui/` (2234 linie, 7 plików testów), `Field`, tokeny, `docs/komponenty.md`.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| WS-1 | **Zrobione 2026-12-11** (`docs/teksty.md`; lista do O-5 w przewodniku, Grafik i Długi czekają na decyzję). Krótki przewodnik pisania tekstów w aplikacji: forma bezosobowa albo „ty”, bez form męskich, czasowniki w przyciskach, liczby i daty (`lib/dateFormat.ts`) | Spójność języka w 11 działach; podstawa dla O-5 | `docs/komponenty.md` albo nowy `docs/teksty.md` | [K] | S | P2 |
| WS-2 | ✅ 2026-12-12 (`Segmented.test.tsx`, 6 testów; `Field` z błędem już był w `field.test.tsx`). Testy stanów `ui/` używanych w wielu działach (`Field` z błędem, `Segmented` z klawiatury) | Jeden błąd we wspólnym komponencie psuje wszystkie działy | `src/components/ui/` | [K] | S | P3 |

### 4.11 Jakość, architektura i testy (`docs/opis/jakosc.md`, 81 rozdziałów)

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| Q-1 | ✅ (zamknięte 2026-12-10 noc, 643bed42/26a8d43a; zostaje tylko zimny `goto` przy 3–4 workerach = środowisko E0.1) **W toku 2026-12-10:** T-2 i `debts-due` naprawione (`gotoWhenSaved` w `e2e/helpers.ts` — `goto` przeładowywał przed zapisem do IndexedDB). `view-change:92` zamknięte (klik Playwrighta przewijał przy otwieraniu menu), `etap6:46` i `subpages:53` uszczelnione — pełne e2e 2026-12-10: 1293 + te 2. Otwarte: pierwsze `goto` po starcie serwera przy 3–4 workerach przekracza 60 s. Uszczelnić znane niestabilne testy (§3.3) wzorcem z 2026-12-09 (`toPass`, krótkie limity); cel: dwa pełne e2e z rzędu bez porażki | Niestabilne testy uczą ignorowania czerwonego | `e2e/`, `src/lib/searchNotes.test.ts`, `yjsStore` | [K] | M | P1 |
| Q-2 | **Zrobione 2026-12-11** (`e2e/a11y/` plik na widok, `e2e-full` z `--shard` 1–4/4; czas w CI do potwierdzenia). Podzielić `a11y.spec.ts` (18,6 min) na pliki per dział, w CI podział pełnego e2e na części (`--shard`) | Pełne e2e 1,3 h zniechęca do uruchamiania | `e2e/a11y.spec.ts`, `.github/workflows/ci.yml` | [K] | M | P2 |
| Q-3 | **Zrobione 2026-12-10** (wynik w `docs/model-zagrozen.md` §7; naprawione zadanie `secrets` w CI). Przegląd roczny bezpieczeństwa wcześniej, po zmianach Skarbca K6–K8: `npm audit` aplikacji i serwerów, gitleaks, strażnik ujść HTML, CSP, parametry kryptografii wg OWASP; lista w `docs/model-zagrozen.md` §7 | Ostatni przegląd 2026-11-25, od tamtej pory zmieniło się szyfrowanie plików | `docs/model-zagrozen.md` | [K] | M | P1 |
| Q-4 | ✅ 2026-12-12: `.github/workflows/mutation.yml` — push na master zmieniający plik z `mutate` uruchamia Strykera tylko na zmienionych plikach; próg `break` 80%. Stryker po każdej zmianie kodu pieniędzy (G-1, P-3) zamiast raz na kwartał | Wynik mutacyjny trzyma się tylko z regularnym biegiem | `stryker.config.json` | [K] | S | P2 |
| Q-5 | ✅ 2026-12-12: żadna dyrektywa nie jest zbędna (`--report-unused-disable-directives` czyste); 19 bez uzasadnienia dostało `-- powód`, reszta ma powód w komentarzu nad. Przegląd 80 `eslint-disable`: każdy z powodem, zbędne usunąć | Reguły React Compilera mają działać, nie być wyłączane | `src/` | [K] | S | P3 |

### 4.12 Prośby właściciela z 2026-12-10 (Notatki)

**Stan w kodzie (sprawdzone 2026-12-10).**
- „Cofnij” w dymku jest przy koszu, archiwum, kolorze i przypomnieniu (`useNoteActions.ts`, `toastWithUndo`) oraz przy usunięciu pozycji listy w pasku (`AddNoteBar.tsx`). Zmian w tekście otwartej notatki nie da się cofnąć przyciskiem — na komputerze działa tylko Ctrl+Z przeglądarki albo CodeMirrora, a historia wersji (`versionsStore`) jest schowana w menu.
- Gotowe szablony (`QuickTemplates.tsx`) to Pomysł, Lista zadań, Spotkanie, Podróż i Przepis. Nie ma Zakupów ani innych list codziennych. Własne szablony ze zmiennymi `{{data}}`, `{{godzina}}` już są (`customTemplates.ts`, `templateVars.ts`).
- W menu „/” jest „Dzisiejsza data” (`slashMenu.ts`, tylko `RRRR-MM-DD`). Nie ma godziny ani daty z godziną; nowa notatka nie pokazuje, kiedy powstała, dopóki nie otworzy się właściwości.

**Stan 2026-12-10:** NN-1 zrobione w zwykłym edytorze (tekst i lista w jednej historii); w edytorze CM przyciski cofają tylko tekst; „Poprzednia wersja” na pasku edytora zrobiona, NN-2 i NN-3 zrobione — opis w `docs/opis/notatki.md`. Na telefonie do sprawdzenia w Fali 1.

| ID | Co | Dlaczego | Gdzie | Typ | Rozm. | Prio |
|---|---|---|---|---|---|---|
| NN-1 | **Cofnij / Ponów w edytorze notatki:** przyciski ↶ ↷ w pasku narzędzi edytora (też na telefonie, gdzie nie ma Ctrl+Z), działające w `textarea` i w CodeMirrorze; zmiany listy (odhaczenie, usunięcie pozycji) w tej samej historii. Do tego „Przywróć poprzednią wersję” na wierzchu, a nie tylko w menu | Na telefonie pomyłki w tekście nie da się cofnąć | `NoteEditor.tsx`, `useNoteEditSession.ts`, `CmEditor.tsx`, `AddNoteBar.tsx` | [K] | M | P1 |
| NN-2 | **Szablony list codziennych:** Zakupy (lista z działami: warzywa, nabiał, chemia…), Lista do spakowania, Sprzątanie, Do zrobienia w domu, Prezenty, Lista leków. W menu szablonów i w „/”. Zakupy: odhaczone schodzą na dół, przycisk „Wyczyść kupione”, a lista zostaje do następnego razu | Najczęstsze listy nie mają gotowca | `QuickTemplates.tsx`, `slashMenu.ts` | [K] | S | P1 |
| NN-3 | **Data i godzina w nowej notatce:** w menu „/” pozycje „Godzina” i „Data i godzina” (format z `lib/dateFormat.ts`, np. „10 gru 2026, 14:35”); w pasku nowej notatki przycisk 🕒 „Wstaw datę i godzinę”; opcja w Ustawieniach → Notatki: „Wstawiaj datę i godzinę na początku nowej notatki” (domyślnie wyłączona). Pod kaflem data utworzenia już jest — sprawdzić, czy widać ją na telefonie | Notatki z budowy i rozmów potrzebują znacznika czasu | `slashMenu.ts`, `AddNoteBar.tsx`, `dateFormat.ts`, Ustawienia | [K] | S | P1 |

## 5. Kolejność

**Fala 0 — porządek i wydanie (kod, bez czekania, ok. 1 dzień):** S-1 (martwe przełączniki), S-2 (wydanie, treść do akceptacji), T-2 (dwa przyciski „Zapisz”), Q-1 (niestabilne testy), DA-1 (kopie wzorcowe). Pełne e2e i wypchnięcie po fali.

**Fala 1 — jedna sesja na telefonie (właściciel, ok. 2 h):** S-3 + T-1 (APK i alarmy), P-1 (Praca), N-1 próba edytora, N-3, D-1, O-3, DA-3, O-4, G-3, W-3, S-4. Jedna lista kontrolna, wyniki wpisane do planów; z nich powstaje lista poprawek.

**Fala 2 — kod o największym ryzyku (kod, 3–5 dni):** poprawki z Fali 1, prośby z 4.12 (NN-1, NN-2, NN-3 — małe i widoczne, sprawdzone w tej samej sesji co poprawki), potem G-1 i P-3 (testy pieniędzy), Q-3 (przegląd bezpieczeństwa), O-1 (podział `privateNotes.ts`), N-1 (edytor domyślny, jeśli próba wypadła dobrze). Każdy punkt jako osobny commit struktury i osobny commit zachowania.

**Fala 3 — porządek w miejscach częstych zmian i wygląd (kod, 3–4 dni):** N-2, DA-2, W-1, WS-1, O-2, Q-2, G-2.

**Fala 4 — po pomiarach i decyzjach:** P-2, N-4, P-9 (pomiary); W-2, O-5, SE-1 → DA-4/T-3, KSeF Etap 2 (P-7), monetyzacja (`docs/plan-monetyzacja-2026-12-04.md`), Fazy 7–9 z roadmapy.

## 6. Czego świadomie nie robimy

- **Nowych dużych funkcji przed Falą 1.** Wszystko, co dodamy przed sesją na telefonie, trzeba będzie sprawdzać na nim osobno.
- **Faz 7–9 (folder `.md`, kanwa, lokalne AI)** bez decyzji o kolejności — po S-1 nie będą nawet udawać obecności w Ustawieniach.
- **Przepisywania od zera.** Podziały plików tylko krok po kroku, z testami przed i po.
- **Optymalizacji bez liczby** (zasada 1) — dotyczy też P1.1, które pomiar już odrzucił.
- **Pełnego okienkowania siatki notatek, współedycji z kursorami, kont i chmury** — decyzje z `roadmap.md` obowiązują.
- **Kodu płatności** przed rozmowami o cenie.

## 7. Miary sukcesu

| Miara | Teraz | Cel |
|---|---|---|
| Pełne e2e bez porażki | ostatnie dwa przebiegi: 1 i 2 porażki pod obciążeniem | 2 przebiegi z rzędu bez porażki |
| Przełączniki bez skutku w Ustawieniach | 8 | 0 |
| Edytory notatek w utrzymaniu | 2 | 1 |
| Przeżyłe mutanty w kodzie pieniędzy | 186 | < 80 |
| Największy plik w `src/lib` | 1730 linii (`privateNotes.ts`) | < 600 linii na moduł Skarbca |
| Karta budowy na telefonie | nie zmierzona (emulacja ~510 ms) | mediana < 300 ms albo świadoma decyzja z liczbą |
| Punkty [W] z planów w toku | ok. 15 | 0 po Fali 1 |
| Czas pełnego e2e w CI | 1,3 h | < 40 min z podziałem |
