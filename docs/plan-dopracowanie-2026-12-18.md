# Plan dopracowania NOTKI — przegląd wszystkich działów (2026-12-18)

## Kontekst

Właściciel poprosił o plan: co jeszcze można dopracować i ulepszyć w każdym dziale, z użyciem agentów, najlepszych praktyk i wzorców z podobnych aplikacji. Plan końcowy z 16.12 ma zrobione P1–P8 i prawie całe B. Otwarte są B2.2, F-1 krok 2, B3, B4, C1–C5 i D1–D5.

Trzy agenty Explore przejrzały 11 działów: opisy w `docs/opis/*`, kod, testy i porównanie ze wzorcami. Wzorce to Obsidian/Logseq, Things/Todoist, Google Calendar, Fieldwire/Procore, inFakt/Jobber, Anki, Strong/Hevy, Splitwise i Bitwarden. Jako praktyki przyjęto local-first, Yjs, Core Web Vitals, WCAG 2.2, OWASP ASVS i testing trophy.

Najważniejsze błędy sprawdziłem w kodzie sam:
- `undoToast.ts:40` połyka wyjątek i pokazuje „Cofnięto”;
- `InvoiceDialog.tsx:27` liczy grosze przez `Math.round(zl*100)`;
- migawka `reminderFields` (`reminderActions.ts:25`) nie obejmuje `reminderLead` ani reguły;
- `workers/rpc.ts` nie obsługuje `error` i nie ma limitu czasu.

Kodu bazowego jest dużo: 2078 plików, 749 testów jednostkowych, 337 specyfikacji e2e i 0 komentarzy TODO. Pozycji już ujętych w planie końcowym (C1 select, C2 `text-xs`, C4 a11y, B3, B4, D) **nie dubluję**. Ten plan je uzupełnia.

**Wynik:** około 70 pozycji w 6 falach. Najpierw błędy i utrata danych, potem wspólne fundamenty, usprawnienia działów, architektura i testy, wydajność i wygląd. Pozycje ze zmianą danych i decyzją idą do części „Po 1.0”.

## Zasady wykonania (bez zmian względem planu końcowego)

- Każda pozycja kończy się tak: Vitest działu, `npm run typecheck`, `npm run lint`, e2e działu, wpis w `docs/opis/<dział>.md`, commit. Push po fali z zielonymi testami.
- Zmiana danych: najpierw `docs/dane-wersje.md`. Zmiana wyglądu: najpierw skill `frontend-design`, na koniec przegląd `refactoring-ui` i `ux-heuristics`.
- Agenci według CLAUDE.md:
  - `security-reviewer` — kopia szyfrowana, Skarbiec, KSeF, sync;
  - `testing-engineer` — e2e, zrzuty, a11y na danych;
  - `performance-engineer` — CSS, Web Vitals, worker;
  - `architect` — tylko przed podziałem `yjsSync.ts`.
- Przed commitem fali uruchamiamy `/simplify` i `/code-review`.
- Rozmiar: S — do 1 h, M — pół dnia, L — dzień i więcej.

---

## Fala 0 — „plan a kod” (S, najpierw)

Etapy P4–P6 oznaczono jako zrobione, ale części obietnic nie dowieziono. Dopisać je do planu końcowego jako P-dług albo zamknąć świadomie:
- **0.1** ✅ Lupa z ostrych kafli, nie z podkładu (P4) — wspólne `useDetailTiles`/`drawTiles`/`detailTiles` z podkładem, e2e lupy w `plans-pdf.spec.ts`.
- **0.2** ✅ Eksport z wyborem DPI i ostrymi kaflami PDF (P5) — `exportResolution.ts`, kafle 2048 px w `planExport.ts`, PDF w wymiarze arkusza.
- **0.3** ✅ DXF: postęp i prawdziwe „Anuluj”, limit czasu 60 s zamiast 30 s, pamięć wektorów w IDB `notki-plan-vector-v1` z LRU (P6) — postęp przez RPC (`callWithProgress`), `signal` zamyka Worker, `vectorCache.ts`.
- **0.4** ✅ Testy nieruszonych modułów: `pinIndex.ts` (od 1.12), `pinJournal.ts`, `planExport.ts`, `routeEdit.ts` — `pinJournal.test.ts`, `planExport.test.ts`, `routeEdit.test.ts`.

---

## Fala 1 — błędy i utrata danych (głównie S, najwyższa wartość)

> **Stan 2026-12-18 (wieczór):** Fala 1 zamknięta. Zrobione 1.1–1.7 i 1.9–1.16 (commity `fda22590` … `c00b134c` oraz `1e515ec7` dla 1.14–1.16). 1.6 już było (numer liczy się z istniejących faktur). W 1.7 paczka `.budowa` nie niesie historii (świadomie). 1.15 okazało się nieaktualne: czytnik, paleta i kafel pomijają notatki prywatne, a ich projekcja jest pusta, więc do schowka nie trafia jawna treść — zamiast zmiany jest test regresji (`useReaderNav.test.ts`). **1.8 przeniesione do „Po 1.0” (decyzja właściciela 2026-12-18):** ekipę prowadzi dziś jeden telefon, a klucz „dzień × budowa × osoba” zmienia sens raportu i format `hours` w `studySiteItems`. Fala 0 jeszcze nie ruszona.

| # | Dział | Błąd → poprawka | Pliki |
|---|---|---|---|
| 1.1 | Wspólne | „Cofnięto” mimo wyjątku → `toast.error` + `logDiag`, test | `src/lib/undoToast.ts:40` |
| 1.2 | Terminy/Skrzynka | Migawka do Cofnij gubi `reminderLead`, regułę i inne pola → `reminderFields` ze wszystkich `REMINDER_FIELDS`; tej samej użyć w `InboxTriage.tsx:205` | `reminderActions.ts:25`, `reminderSpec.ts:19` |
| 1.3 | Wspólne | RPC Workerów wisi, gdy worker padnie → `error`/`messageerror` odrzuca oczekujące, opcjonalny limit czasu | `src/workers/rpc.ts` |
| 1.4 | KSeF | Grosze przez `Math.round` → wspólne `toGr` (`billing.ts:40`); `linesFromJob` do `lib/study/toInvoice.ts` z testem | `InvoiceDialog.tsx:27`, `CorrectionDialog.tsx:85` |
| 1.5 | KSeF | Konto w XML czyszczone tylko `safeLine` → `cleanAccount` z `paymentDetails.ts` | `companyPrefs.ts:29` |
| 1.6 ✅ już było | KSeF | Duplikat numeru wychodzi dopiero po wystawieniu → sprawdzenie przed wystawieniem i ostrzeżenie o serii „A” na drugim telefonie | `InvoiceDialog.tsx:85`, `sellerPrefs.ts:29` |
| 1.7 | Praca | Historia zmian wpisu poza kopią JSON i `.budowa` → dodać `studyEntryVersions` do dumpu i scalania | `studyDump.ts` |
| 1.8 ⏭ po 1.0 | Praca | Godziny na budowie bez autora — pomocnik nadpisuje → klucz dzień×budowa×osoba (`by`), zgodność wstecz | `siteHours.ts` (M, dane) |
| 1.9 | Nauka | Przerwana runda gubi odpowiedzi → zapis po każdej odpowiedzi | `QuizPanel.tsx:151,276` |
| 1.10 | Ćwiczenia | Trening w toku ginie przy ubiciu PWA → szkic w IDB po każdej serii (wzór Hevy/Strong) | `LogForm.tsx`, `session.ts` (M) |
| 1.11 | Notatki | Cofnij zdejmuje tekst z drugiego urządzenia → wstawki peera poza stosem (`trackedOrigins`) | edytor/`useLiveNoteText` (M) |
| 1.12 | Plany | Martwe `entryId` pinezki po usunięciu wpisu → oznaczenie i „Odłącz” | `lib/plans/pinIndex.ts` |
| 1.13 | Terminy | `.ics` „co rok” z 29.02 → `BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1` | `icsExport.ts:82` |
| 1.14 | Telefon | APK zapisuje plik jednym base64 (kopia 100 MB ≈ 133 MB w pamięci) → zapis porcjami `appendFile` | `native/fileShare.ts:44` |
| 1.15 ✅ nieaktualne | Skarbiec | Kopiowanie notatki prywatnej nie czyści schowka → `scheduleClipboardClear` (sprawdzone: prywatna nie dociera do kopiowania; test regresji) | `noteMarkdown.ts:40` |
| 1.16 | Grafik | Po szablonie tygodnia dymek mówi „Nałożono cykl” | `ShiftsView.tsx:317` |

Agent: `testing-engineer` pisze test regresji do każdej pozycji. `security-reviewer` sprawdza 1.4–1.6 i 1.15.

---

## Fala 2 — wspólne fundamenty (jedna zmiana naprawia wiele działów)

- **2.1 `lib/dayKey.ts`** — jeden klucz dnia `YYYY-MM-DD` zamiast co najmniej 7 kopii (`dailyNote.ts:17`, `dayDone.ts:18`, `reminderOccurrences.ts:96`, `shifts/pattern.ts:8`, `reminderTime.ts:59`, `study/report.ts:135`…). Test przejścia czasu letniego. S–M.
- **2.2 `lib/format/money.ts`** — jedna funkcja groszy i formatu kwot zamiast `money`, `formatMoney`, `formatAmount` i 10× `toFixed(2).replace`. Wariant do CSV. S.
- **2.3 Jeden moduł dat na `Intl`** zamiast `dateFormat.ts`, date-fns i 104 wywołań `toLocale*`. Strażnik na wzór `hexColors.test.ts` (wymaga tego `teksty.md:29`). M.
- **2.4 Jeden `fold`** (zdejmowanie ogonków) zamiast 9 kopii. S.
- **2.5 Szkic sesji w IDB** — jeden mechanizm dla treningu (1.10), quizu, pliku przekazanego do Planów i porównania wersji. M.
- **2.6 Szyfrowana kopia (opcja „Szyfruj hasłem”)** z gotowego PBKDF2 + AES-GCM z `ksef/invoiceExport.ts`. Działa też dla „Wyślij kopię”. Wzorzec OWASP ASVS V6. Przegląd `security-reviewer`. M.
- **2.7 Rejestr `localStorage`** — przejście 213 wywołań na `readKey`/`writeKey` i reguła ESLint. Robić stopniowo, dział po dziale. M.
- **2.8 Jeden parser terminów** — `parseNaturalDate` zwraca też `RepeatRule` („codziennie”, „w każdy pon.”) i zna „za 2 tygodnie”, „w weekend”, „koniec miesiąca”, „po zmianie”. Tabela przypadków z fast-check. Działa w Skrzynce, kompozytorze, Kalendarzu i „Odłóż do…”. Wzorzec Todoist. M.

---

## Fala 3 — usprawnienia działów (UX i funkcje)

### Notatki (wzorce: Obsidian, Logseq, Bear)
- N1 Scalanie dopisuje tytuł scalonej notatki jako alias, więc linki nie umierają (`mergeNotes.ts`). S.
- N2 Własny szablon notatki dnia i tygodnia ze zmiennymi (`dailyNote.ts:11`, istnieją już `customTemplates` i `templateVars`). S.
- N3 Wyszukiwanie obejmuje nazwy plików i wartości pól (`noteSearchCore.ts:24`). S.
- N4 Operatory `brak:linków` i `ma:pusty-link` (`searchQuery.ts`), czyli sieroty i nierozwiązane linki. S.
- N5 Zapamiętane zwinięcie podzadań dla każdej notatki. S.
- N6 Linki zwrotne do bloków `^id` w panelu „Linki”. M.
- N7 Panel „Pola” w edytorze i zmiana typu pola z walidacją. M.

### Dziś i Skrzynka (wzorce: Things 3, Todoist)
- DZ1 Notatka z terminem nie liczy się do Skrzynki (`inbox.ts:15`). **Decyzja właściciela 18.12: tak** (jak Things 3). S.
- DZ2 Sekcja „Odłożone (N)”, znacznik na kaflu, „Odłóż do…” z parserem (2.8). S–M.
- DZ3 Skróty porządkowania A/D/K/J/R/Ctrl+Z (`InboxTriage.tsx:215`). S.
- DZ4 „Przełóż wszystkie zaległe” z jednym Cofnij (`TodayDueList`). S.
- DZ5 Ukrywanie każdej karty Dziś i ustawianie ich kolejności (`todayCards.ts:8`). M.
- DZ6 Osobna preferencja sortowania Skrzynki. S.

### Terminy (wzorce: Todoist, TickTick, Things Logbook)
- ✅ (23.12, wspólne pola zamiast jednego okna) T1 Jeden formularz terminu: `ReminderQuickAddDialog` przechodzi na `ReminderPicker` z „Wcześniej”. M.
- T2 Reguły „pierwszy pon. / ostatni pt. miesiąca” i „co N dni od wykonania”. Nowy `RepeatKind` z `FALLBACK_REPEAT` dla starszych wersji (dane-wersje). M.
- T3 Akcje zbiorcze terminów w `BulkActionBar` i filtry w `RemindersView`. M.
- T4 Historia „Zrobione” z 30 dni. M (dane lokalne).
- T5 Paleta: „Nowy termin…”, „Przypomnij o tej notatce” (`commands/builtin.ts`). S.

### Kalendarz i Grafik (wzorce: Google Calendar, Supershift)
- ✅ (23.12) K1 Stuknięcie w pustą godzinę tworzy termin na tę godzinę (`DayTimeline.tsx`, `WeekTimeline.tsx`). S.
- ✅ (23.12) K2 Przeciąganie z krokiem 15 min i widok 3 dni na tablecie. M.
- ✅ (23.12) K3 Ostrzeżenia Kodeksu pracy w rachunku: wolna niedziela co 4 tygodnie (art. 151¹²) i 150 h nadgodzin rocznie (`shifts/summary.ts`). S–M.
- ✅ (23.12) K4 Druk i PDF Grafiku na wzór `CalendarPrintList`. S.

### Praca → Budowa i Dziennik (wzorce: Fieldwire, Procore)
- PR1 Kafel „Usterka” na `SiteHome`: aparat → usterka w 1–2 stuknięciach. S–M.
- PR2 Statusy usterki: „w naprawie” i „do sprawdzenia” z datą (`faults.ts:10`). S–M.
- PR3 Lista usterek jako PDF lub tekst ze zdjęciami przed/po (punch list). M.
- PR4 Aparat w oknie protokołu próby (zdjęcie manometru). S.
- PR5 Raport z przełącznikiem „bez lokalizacji” (`report.ts:317`). S.
- PR6 Brak przypisany do punktu lub pomieszczenia (opcjonalny `pointId`). S–M.

### Praca → Plany
- PL1 Pinezka pokazuje stan usterki kolorem (otwarta, po terminie, rozwiązana) i ma filtr. S–M.
- PL2 „Dodaj usterkę” jako arkusz nad planem, bez przechodzenia do Dziennika. M.
- PL3 „Importuj wszystkie arkusze” PDF jako seria (`NewAnalysisDialog.tsx:244`). M.

### Praca → Klienci, Wyceny, KSeF (wzorce: inFakt, Fakturownia, Jobber)
- KW1 „Wystaw fakturę” z rozliczenia budowy (`billingStatement`), nie tylko z fuchy. M.
- KW2 Stan zapłaty faktury: wpłaty i przypomnienie po terminie (`yInvoices.ts`, dane). M.
- KW3 Przypomnienie o terminie fuchy. S–M.
- KW4 Przegląd wycen z wyborem miesiąca. S.
- KW5 Adnotacje MPP i zwolnienia (`fa3.ts:79`). **Robić dopiero po potwierdzeniu z księgową.** S–M.

### Praca → Nauka (wzorzec: Anki)
- NA1 „N nowych dziennie” w „Na dziś”. S.
- NA2 Pijawki: po 4+ błędach oznaczenie pytania i odesłanie do notatki tematu. S.
- NA3 Fiszka „odsłoń odpowiedź” dla własnych pytań. M.
- NA4 Ustabilizować `today-study.spec.ts` (dopisać do D3). S.

### Ćwiczenia (wzorce: Strong, Hevy)
- ✅ (23.12) CW1 Wykres e1RM i ciężaru z osią dat. M.
- ✅ (23.12) CW2 Rekordy powtórzeń, objętości i e1RM. S.
- ✅ (23.12) CW3 „Użyj ostatnich” przenosi RIR, a liczbę serii bierze z planu. S.
- ✅ (23.12) CW4 Logika odżywek z `CwiczeniaView.tsx:52-136` do `lib/supplements/actions.ts` z testem. S–M.
- ✅ (23.12) CW5 „Powtórz wczoraj” bez dublowania; edycja ulubionych; CSV odżywek. S.

### Długi (wzorzec: Splitwise)
- ✅ (23.12) DL1 Trwająca pożyczka ratalna z datą w przeszłości (`AddForm.tsx:184` `min={today}`). S–M.
- ✅ (23.12) DL2 Plakietka „po terminie” na liście osób i sortowanie po zaległości. S.
- ✅ (23.12) DL3 „Przypomnij ponownie za 7 dni”. S.

### Skarbiec (wzorce: Bitwarden, Standard Notes)
- ✅ (23.12) SK1 Usuwanie passkeyów w interfejsie (wszystkie naraz); PRF sprawdzony na wirtualnym kluczu Chromium, prawdziwy telefon w sesji D4. S–M.
- ✅ (23.12) SK2 Kreator naprawy uszkodzonego skarbca (pin → poprzedni nagłówek → kopia). M.
- ⏸ SK3 Szyfrowanie plików w workerze — odłożone po pomiarze (23.12, Chromium): plik 20 MB blokuje ekran na 39 ms, a przy procesorze spowolnionym 4× i 6× na 169 i 308 ms, raz na plik. Wrócić, jeśli telefon w sesji D pokaże dłuższe przycięcie. M.
- ✅ (23.12) SK4 „Prywatne” w pasku bocznym. S.

### Dane i synchronizacja (local-first, praktyki Yjs)
- ✅ (23.12) DA1 Rozmiar dokumentu Yjs (`encodeStateAsUpdateV2`) w „Co zajmuje miejsce” i w diagnozie, z ostrzeżeniem przy połowie limitu. S.
- ✅ (23.12) DA2 Kropka synchronizacji pokazuje „brak wymiany od N dni” (`syncIndicator.ts`). S.
- ✅ (23.12) DA3 Eksport ZIP `.md` z obrazami w `_zalaczniki/`, z logiką z F-1 (`exportZip.ts`). M.

### Powłoka i telefon (PWA, Material)
- ✅ (23.12) PW1 `scroll-padding-block` pod sticky nagłówkiem i dolnym paskiem (WCAG 2.4.11) z testem Tab. S.
- ✅ (23.12) PW2 APK: „Przenieś dane z przeglądarki” przy pierwszym starcie (kod QR lub plik). S.
- ⏸ PW3 (przy wydaniu 1.0, D5: najpierw miejsce pobierania pliku) APK: `version.json` przy wydaniu i baner nowej wersji. M, razem z D5.

---

## Fala 4 — architektura i testy

- **4.1 Podział ciężkich plików** (stan do hooków na wzór `useRestoreBackup` i `useNoteEditSession`):
  - `AddNoteBar.tsx` (815 linii);
  - `NoteReader.tsx` (727);
  - `PlanEditor.tsx` (711; `useReducer` + `tools/`);
  - `SyncSettings.tsx` (739);
  - `ShiftsView.tsx` (607);
  - `ReminderCalendarView.tsx` (582);
  - `StudyJournal.tsx` (590);
  - `SiteCardDialog.tsx` (577);
  - `VaultDialogs.tsx` (499).
  
  Jeden plik na commit, z testami charakteryzującymi przed podziałem. M każdy.
- **4.2 `yjsSync.ts` (1114 linii)** — po D4, gdy każde urządzenie ma ≥ 2026.12.10, usunąć pokoje v2/FNV i rozdzielić resztę: pokoje, zmiana kodu, połączenia bezpośrednie. Najpierw agent `architect`. M.
- ✅ 2026-12-24 (162 testy, 12 okien) **4.3 Testy komponentów** (testing trophy): PlanEditor, CommandPalette, SiteCardDialog, AppearanceSettings, AppSidebar, BackupSettings, dialogi Kalendarza i Grafiku. M.
- **4.4 ✅ Moduły bez testów:** `folderSync/controller.ts`, `yjsPort.ts`, `sync/rekeyRuntime.ts`, `migrations/start.ts`, `training/restRun.ts`, `deload.ts`, `reminders/sink.ts`. S–M.
- **4.5 ✅ a11y na wypełnionych danych:** `e2e/a11y/shared.ts:55` wstawia dziś puste dane. Do sprawdzenia: otwarta notatka i edytor, `/tydzien`, `/archiwum`, `/kosz` oraz okna DayDialog, PatternDialog i ReminderQuickAdd. Uzupełnia C4. S–M.
- ✅ 2026-12-24 (wzorce działów 1–4) **4.6 Wzorce dokumentu 1–4 z prawdziwymi kształtami danych.** Dziś wszystkie 4 są identyczne; brakuje Długów, Pracy, Ćwiczeń, skarbca i `plans` x/a. M.
- ✅ 2026-12-24 (znalazły 5 błędów, naprawione) **4.7 Zbieżność i własności** dla folderów, etykiet, scalania kopii JSON, wiadomości przekaźnika i XML KSeF (fast-check). M.
- ✅ 2026-12-24 (z testem koszyków precache) **4.8 Bramki CI** (✅ knip, powody `eslint-disable`, spis kluczy, `accentMeta`; progi pokrycia; zostają koszyki precache):
  - progi pokrycia jako zapadka dla `src/lib` (`vitest.config.ts`);
  - knip w `ci.yml`;
  - `eslint-comments/require-description` (85 `eslint-disable`);
  - test spisów `dane-spisy.md`;
  - test koszyków precache (`vite.config.ts:85-135`);
  - test `accentMeta.ts` ↔ CSS.
  
  S każda.
- ✅ 2026-12-24 (bez zakładek w edytorze) **4.9 Prymitywy UI:**
  - wariant `ListRow interactive`;
  - 18 własnych radiogroup/tablist na `ToggleGroup`/`Tabs` (strzałki: MarksPanel, StatsDialog, CanvasView, SymbolPanel, CwiczeniaView, LogForm);
  - 104 surowe `<button>` w `components/study`.
  
  Uzupełnia C1. M.
- **4.10 ✅ Teksty:** strażnik słownika (`settingsVocabulary.test.ts`) również w `src/lib` („backup” w 7 tekstach, „Czekam na urządzenia”). S.
- **4.11 ✅ `SECURITY.md`:** zakres `android/`, `ksef-server/`, `signaling-server/` oraz `/health` w signaling. S.

---

## Fala 5 — wydajność, wygląd, ruch

- ✅ 2026-12-24 **5.1 Web Vitals w działającej aplikacji:** `study/perf.ts` obejmuje całą aplikację — p75 INP dla każdego widoku, LCP, CLS. Tylko lokalnie, w raporcie diagnostycznym. S.
- ✅ 2026-12-24 **5.2 Budżet CSS** (416 KB, 69 KB gzip, 15 stylów) w `bundle.spec.ts`. Ocena podziału na plik dla każdego stylu przez `prepaint.js` z agentem `performance-engineer`. Rewizja M-1 wymaga decyzji po pomiarze. M.
- **5.3 Fokus w arkuszach odroczony** (`onOpenAutoFocus`, wzór z karty budowy). Dziś pełny układ trwa 190–300 ms przy CPU ×4, a cel INP to < 200 ms. M.
- **5.4 ✅ Ruch zgodny z `ruch.md`:**
  - 14× `transition-[width|top]` i 7× `transition-all` (także `ui/progress.tsx`) zamienić na `transform`;
  - strażnik źródeł sprawdza animowane właściwości.
  
  S.
- **5.5 ✅ Wymuszone kolory:** selektor `[aria-checked=true]` w `preferences.css`. S.
- **5.6 ✅ Szerokość wiersza:** użyć `--page-read` (około 70 znaków) w edytorze i czytniku. S.
- ✅ 2026-12-24 (czas startu do ponownego pomiaru) **5.7 Karty Dziś:** szkielety o stałej wysokości zamiast `fallback={null}` i Dziś w `viewPreload.ts`, pomiar CLS. S.
- **5.8 Ciemny motyw:** `--surface-raised` dla głębi (Material). Tylko w 4 wspieranych stylach (decyzja W-2). M.

---

## Po 1.0 albo po decyzji (zmiana danych, L, zależności zewnętrzne)

- Czas trwania terminu, czyli blok na osi i DTEND w `.ics`.
- Godziny na budowie per osoba (Fala 1 pkt 1.8, decyzja 2026-12-18): klucz dzień × budowa × osoba (`by`) w liście `hours` mapy `studySiteItems`, zgodność wstecz, raport jako suma ekipy. Do czasu zmiany godziny dnia wpisane na drugim telefonie nadpisują pierwsze.
- Dwie zmiany w jednym dniu w Grafiku.
- Stałe id osoby w Długach.
- Argon2id w workerze dla Skarbca (PBKDF2 zostaje decyzją z 23.11, więc tylko do ponownego rozważenia).
- Log powtórek w Nauce pod FSRS.
- Blokada notatki z jawnymi załącznikami.
- Natywne „Gotowe” i „Odłóż” w powiadomieniu APK (`BroadcastReceiver`).
- Blokada całej aplikacji S1.8 — przenieść do backlogu bez zależności od hostingu.
- Zaliczka liczona z wpłat zamiast dwóch kopii.
- Szukanie w treści PDF i OCR załączników.
- Przypomnienie „gdy będę na budowie”.

## Kolejność względem planu końcowego

Decyzja właściciela 18.12: **cały plan przed wydaniem 1.0**. Kolejność:
1. Fala 0 i Fala 1.
2. B2.2 i F-1 krok 2 (z planu końcowego).
3. Fala 2.
4. Fala 3 dział po dziale, równolegle z C1–C3. Ten sam dział robimy raz: funkcje i szlif razem.
5. Fale 4–5 razem z C4–C5.
6. D (wydanie 1.0).

Po zatwierdzeniu zapisuję plan jako `docs/plan-dopracowanie-2026-12-18.md`, dodaję wiersz w `roadmap.md` i odsyłacz w planie końcowym.

## Weryfikacja

- **Po pozycji:**
  - `npx vitest run <pliki> --maxWorkers=4`, `npm run typecheck`, `npm run lint`;
  - e2e działu, np. `npx playwright test e2e/inbox*.spec.ts --workers=2`;
  - `e2e/a11y/` dla zmienionych ekranów.
- **Błędy z Fali 1:** każdy dostaje test, który przed poprawką pada.
- **Zmiana danych** (1.8, T2, KW2, 2.6):
  - wpis w `dane-wersje.md` i `dane-spisy.md`;
  - `docMapsInventory.test.ts`;
  - test zgodności starszej wersji;
  - wzorzec kopii.
- **Wygląd:** `npx playwright test -c playwright.visual.config.ts --grep <ekran>`. Zmienione wzorce usuwamy i generujemy od nowa.
- **Koniec fali:**
  - `npm run build` i `e2e/bundle.spec.ts` (start ≤ 520 KB, precache ≤ 5,0 MiB, nowy budżet CSS);
  - pełny Vitest, e2e chromium i Pixel 7 `@mobile`;
  - `/simplify` i `/code-review`;
  - CI (`gh run list --branch master -L 1`).
- **Ręcznie:** MCP Playwright na `npm run preview` (390 px i komputer) dla przepływów z Fali 3: usterka z kafla, przełożenie zaległych, stuknięcie w pustą godzinę i faktura z rozliczenia.
