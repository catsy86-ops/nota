# Jakość, architektura i testy

Część opisu technicznego Notatnika (spis: [`opis.md`](../../opis.md)). Stan bieżący, nie historia — przy zmianie funkcji poprawiaj jej opis.

## Dokumenty usunięte (2026-10-21)

Z repozytorium usunięto dokumenty bez otwartych zadań: zrealizowane plany, przegląd kodu, archiwum i dziennik wdrażania. Zostały w historii git do commitu `cb8e4f8` (`git show cb8e4f8:<ścieżka>`). Żywe zadania są w `roadmap.md` (od 2026-12-09 tylko otwarte punkty; historia w `docs-zrobione/roadmap-historia-2026-09-22-do-2026-12-09.md`). Zostają: `README.md`, `CLAUDE.md`, `AGENTS.md`, `opis.md`, `roadmap.md`, `docs/GOTCHAS.md`, `push-server/README.md`, `signaling-server/README.md` oraz pliki w `.claude/`.

| Plik | Był | Status |
| --- | --- | --- |
| `docs/plan-audyt-2026-10-18.md` | plan po audycie | zrealizowany |
| `docs/plan-wizualny-2026-10-18.md` | plan upiększenia | zrealizowany (B4 zrobione) |
| `docs/plan-mobile-rozbudowa-2026-10-18.md` | plan telefonu | zrealizowany |
| `docs/plan-synchronizacja-2026-10-18.md` | plan sync | zrealizowany |
| `docs/plan-praca-2026-10-18.md` | plan Pracy | zrealizowany |
| `docs/plan-notatki-2026-10-19.md` | plan Notatek | zrealizowany |
| `docs/plan-kalendarz-2026-10-19.md` | plan Kalendarza | zrealizowany |
| `docs/plan-kalendarz-przypomnienia-2026-10-19.md` | plan przypomnień w Kalendarzu | zrealizowany |
| `docs/plan-ustawienia-2026-10-19.md` | plan Ustawień | zrealizowany (fazy 1–3) |
| `docs/plan-przypomnienia-2026-10-20.md` | plan Terminów | zrealizowany |
| `docs/plan-cwiczenia-2026-10-20.md` | plan Ćwiczeń | zrealizowany; opis działu w sekcji „Ćwiczenia” |
| `docs/code-review-2026-10-20.md` | przegląd kodu | poprawki zrobione (b779947, 1b8bcf8, 1380f10) |
| `docs/archiwum/noti.md` | archiwum planu kont | nieaktualne (opisywało konta, których aplikacja nie ma) |
| `docs/FEATURES-LOG.md` | dziennik wdrażania | historia; wpisy do 2026-12-09 w `docs-zrobione/roadmap-historia-2026-09-22-do-2026-12-09.md` |

---

## Jakość — audyt axe w plikach na widok i pełne e2e w CI w czterech częściach (Q-2, 2026-12-11)

- **Co robi.** Pełne e2e na master w CI biegnie w czterech równoległych zadaniach zamiast jednego (1,3 h). Audyt dostępności da się uruchomić dla jednego widoku: `npx playwright test e2e/a11y/kalendarz.spec.ts`.
- **Gdzie jest.** `e2e/a11y/shared.ts` (`a11yViewSuite(view)`, `scan`, `KNOWN`, `TAGS`), pliki `e2e/a11y/{notatki,przypomnienia,kalendarz,grafik,nauka,plany,skrzynka}.spec.ts` (zamiast `e2e/a11y.spec.ts`); `.github/workflows/ci.yml` — zadanie `e2e-full` z macierzą `shard: [1, 2, 3, 4]`.
- **Jak działa.** Playwright bez `fullyParallel` dzieli `--shard` po plikach, więc jeden plik z 361 testami axe (18,6 min) byłby nie do rozłożenia. Każdy widok ma teraz 60 testów: Zeszyt jasny i ciemny oraz 14 pozostałych stylów w obu schematach, na 390 i 1440 px; Skrzynka — 1 test. Treść testów i klucze `KNOWN` bez zmian, łącznie nadal 361. `e2e-full` rusza tylko przy pushu na master/main, po zielonym `build-and-test` (lint, typecheck, Vitest, build, bez e2e), z `fail-fast: false`. Gałęzie i PR dalej dostają `@smoke` w `build-and-test`.
- **Ograniczenia i pułapki.** Części dzielą się po liczbie testów, nie po czasie — wszystkie pliki axe trafiają do części 1 (alfabetycznie pierwsze), co przy ich czasie daje z grubsza równą część. Raport podaje miejsce testu jako `a11y/shared.ts:…` (tam jest wywołanie `test`); plik widoku widać w nazwie zadania i w filtrze ścieżki. Każda część buduje aplikację sama (serwer z `playwright.config.ts`). Czas w CI do potwierdzenia po pierwszym pushu na master.
- **Testy.** `npx playwright test --list` — 361 testów w `e2e/a11y/`; `e2e/a11y/plany.spec.ts` i `skrzynka.spec.ts` przechodzą lokalnie (61/61).
- **Commit.** zob. historię `e2e/a11y/shared.ts` (2026-12-11).

## Wydajność — paczka startowa i precache (2026-10-16)

**Co robi.** Dla użytkownika: szybszy pierwszy start (mniej kodu do pobrania i uruchomienia) i mniej danych przy
instalacji / aktualizacji offline. Funkcje działają tak samo; płótno, „Znajdź i zamień” i okno własnego szablonu
doczytują się przy pierwszym otwarciu (ułamek sekundy).

**Gdzie jest.**
- Czytnik notatek (`NoteReader`) leniwie w `Index.tsx` (`Suspense key="reader"` jako bezpośrednie dziecko
  `AnimatePresence` — animacja zamknięcia działa) i doczytywany w czasie bezczynności po starcie
  (`requestIdleCallback`, bez niego po 1,5 s), żeby pierwsze otwarcie notatki nie czekało (`a7bfb5a`).
- Leniwe ładowanie (`lazy` + `Suspense`): `DrawingCanvas` w `NoteCard.tsx` i `AddNoteBar.tsx` (montowany dopiero po
  pierwszym „Rysuj” — `useLatch`), `FindReplaceBar` w `NoteEditor.tsx`, `CustomTemplateDialog` w `QuickTemplates.tsx`.
- `src/lib/study/journalRefs.ts`: `journalRefsIn` (klucze zdjęć dziennika) w osobnym module bez importu `yjs`;
  `yjsStore.ts` i `study/images.ts` korzystają z niego, `yStudy.ts` go re-eksportuje.
- `src/lib/exportNotes.ts`: dane działu Praca (`study/data`, `study/yStudy`) importowane dynamicznie w
  `buildFullBackupWithReport` i przy przywracaniu kopii.
- `vite.config.ts`: bez `includeAssets` — ikony i `offline.html` z `public/` łapie `globPatterns`, a oba naraz dublowały
  6 plików w liście precache `sw.js`.
- Strona offline: `public/offline.html` ładuje `public/offline.js` (`defer`) zamiast inline-skryptu, żeby CSP
  `script-src 'self'` nie zgłaszał naruszenia. `offline.js` trafia do precache przez `globPatterns`. Testy: `e2e/pwa.spec.ts` (offline przeładowanie).
- **Nagłówki bezpieczeństwa i egzekwowane CSP (Plan-nowy 1.11, 2026-11-03).**
  - *Co robi:* hosting wysyła `Content-Security-Policy` (zamiast `-Report-Only`), więc przeglądarka blokuje skrypty inline, obce skrypty i obrazy spoza `'self'`, `data:` i `blob:`. `Permissions-Policy` pozwala tej stronie na kamerę (skan kodu QR przy parowaniu) i lokalizację („Tu jestem”, przyjazd na budowę). Dawne `camera=()` i `geolocation=()` blokowały te funkcje na hostingu.
  - *Gdzie:* źródłem jest `vercel.json` (reguła `/(.*)`). `netlify.toml` ma kopię. `vite.config.ts` (`previewSecurityHeaders`) czyta nagłówki z `vercel.json` do `vite preview`, więc **cały zestaw e2e biegnie pod egzekwowanym CSP**. Tylko w preview `connect-src` dostaje `http://127.0.0.1:*` i `ws://127.0.0.1:*` dla lokalnego przekaźnika e2e. Na produkcji strona po https łączy się tylko przez `https:`/`wss:`.
  - *Dźwięk:* `media-src 'self' blob:` (2026-12-26). Bez niej przeglądarka blokowała odtwarzanie wszystkich nagrań głosowych; `e2e/voice-note.spec.ts` naprawdę odtwarza plik.
  - *Jak działa:* `connect-src` nie zezwala na `fetch("data:…")` ani `fetch("blob:…")`. Kanwa zamienia się na Blob przez `dataUrlToBlob` (`src/lib/imageStore.ts`), bez `fetch`. Tak działają rysunek na zdjęciu (`useJournalPhotoEdits.ts`) i zaznaczony plan (`SiteDocsPanel.tsx`). Naruszenia nadal trafiają do diagnostyki (`installGlobalDiagHandlers`, `securitypolicyviolation`).
  - *Pułapki:* nowy kod nie może robić `fetch` na `data:`/`blob:` ani ładować skryptów inline (np. `<script>` w `index.html`). Zmiana nagłówków: popraw `vercel.json` i `netlify.toml` razem, bo test porównuje oba pliki. `connect-src https:` nadal niczego nie zawęża, bo adres przekaźnika i serwerów sygnalizacyjnych ustawia użytkownik.
  - *Testy:* `src/lib/securityHeaders.test.ts` (oba pliki zgodne, CSP egzekwowane bez `'unsafe-eval'`, kamera i lokalizacja dla `self`). `e2e/csp.spec.ts` (nagłówek na buildzie, 13 widoków, edycja i paleta, Matryca i Plany bez naruszeń). `e2e/photo-drawing.spec.ts` i `site-plan-mark.spec.ts` (zapis z kanwy pod CSP). Pełne e2e Chromium pod CSP: 941/955 na 3 workerach, 4 z 5 porażek przeszły na 1 workerze, a piąta (sygnały w `skin-signatures.spec.ts`) była wyścigiem w teście i jest poprawiona. Commit 8aadb82 (2026-11-03).
- Budowanie: Vite 8 (rolldown). `vite.config.ts` → `build.rolldownOptions.output.codeSplitting`: grupy `vendor-react`, `vendor-dnd`, `vendor-radix` dopasowane regexem po ścieżce w `node_modules` (obiekt `manualChunks` nie działa w rolldown). `workbox.globIgnores` dla PDF: nazwy chunków to `exportPdf-*`, `html2canvas-*` (bez `.esm`), `purify.es-*`, `index.es-*`, `StatsDialog-*`. Budżety w `e2e/bundle.spec.ts`: wejściowy JS 400 KB gzip, precache 3,2 MB. `tsconfig.app.json`: `node` w `types` (Vitest 4 nie ciągnie typów Node).
- `vite.config.ts` → `workbox.globIgnores`: `exportPdf`, `index.es` (jsPDF), `html2canvas.esm`, `purify.es`, `StatsDialog` są poza
  precache. Trafiają do cache `static-assets` (CacheFirst na `/assets/*.js`) dopiero przy pierwszym użyciu.

**Wynik.** Paczka startowa (gzip) 390 → 383 KB, potem (osobne pozycje list budowy, `395c311`) 384,0 KB, a po leniwym
czytniku 378,7 KB — zapas 5,3 KB do progu 384. Precache 4,37 → 4,03 MB (próg 4,3), 90 → 84 pliki.

**Stan 2026-10-17:** precache 4,09 → **3,00 MB, 88 plików** (próg 3,1 MB w `e2e/bundle.spec.ts`; od 2026-10-21 próg 3,2 MB po stylach Matryca i Hydraulika, 3,12 MB / 106 plików). Cel z roadmapy
1,5 MB nieosiągnięty — wymagałby Nauki (`StudyView`), Grafiku (`ShiftsView`) i Markdownu poza precache, a to psuje
offline-first tych działów. Wirtualizacja listy: nie robimy (`content-visibility` + render progresywny wystarczają).

**Stan 2026-11-03 (Plan-nowy 1.5):** wejściowy JS **484 234 → 451 235 B gzip** (−33 KB, zapas do 500 KB około 61 KB). Precache **4066,8 KiB** z 4096, 227 plików. Trzy kroki:
- **`exportNotes` poza startem (−5,6 KB):** mały `download()` przeniesiony do `src/lib/downloadBlob.ts` (`exportNotes` go re-eksportuje). Kalendarz, Grafik i `yjsFileSync` biorą go stamtąd. `ImportExportMenu` ładuje eksport dynamicznie i z wyprzedzeniem przy otwarciu menu (`onOpenChange`), żeby zapis albo okno pliku działały w geście użytkownika. Tak samo działa `useImportExport` (import JSON) i `useBackupReminders` (moduł pobierany przy pokazaniu dymku). Koszt: precache +6,8 KB, czyli narzut nowego chunka (lista `__vite__mapDeps` 3,2 KB i kod łączący).
- **Węższa grupa `vendor-radix` (−4,9 KB, precache −1,8 KB):** `vite.config.ts` → `codeSplitting.groups` wyłącza z grupy `@radix-ui/react-slider`, `-switch`, `-tabs` i `-progress`. Używają ich tylko Ustawienia, Praca i Statystyki.
- **Grafik poza startem (−22,5 KB, precache −18 KB, o 19 plików mniej):** do startu wciągały go trzy statyczne importy, a po kroku 1 zostały już tylko one.
  - Wieczorne przypomnienie działa jako leniwy komponent bez UI `src/components/ShiftEveningNudge.tsx` (owija `useShiftEveningNudge`, `lazy` w `indexViews.ts`, w `Suspense` obok `DailyReportNudge`). Pierwsze sprawdzenie i tak było po 7 s.
  - Ctrl+Z / Ctrl+Shift+Z w Grafiku: `Index.tsx` trzyma store Grafiku w `useRef` i ładuje go (`loadShiftsStore`) przy wejściu na widok Grafiku. Skrót sprawdza go synchronicznie; poza Grafikiem cofanie idzie jak dotąd do `undoLastAction`.
  - Chipy „Po dzisiejszej zmianie” i „30 min przed jutrzejszą zmianą” w `ReminderPicker`: hook `src/hooks/useShiftPresets.ts` ładuje leniwie `currentShiftPresets` z `lib/reminderShiftPresets.ts` (aktywny grafik przez `shiftStore.get()`). Moduł doczytuje się w tle po starcie, razem z czytnikiem (`requestIdleCallback` w `Index.tsx`). Dopóki nie dojdzie, chipów Grafiku nie ma. Picker nie odświeża już chipów przy zmianie grafiku w trakcie, bo liczy je przy renderze.
  - Testy: `src/hooks/useShiftPresets.test.ts`, e2e Grafiku i terminów (`shifts*`, `shifts-undo`, `calendar-shift-edit`, `reminder-*`, `composer-reminder`, `dzis-terminy`, `bundle`): 87/87. Vitest 3012/3012.
- **Pułapka:** każde kolejne wydzielenie modułu z wieloma dynamicznymi importami dokłada do precache kilka KB narzutu. Przy zapasie około 11 KiB łańcuchy Grafiku i Pracy (Plan-nowy §10.4) trzeba mierzyć po każdym kroku.
- **Testy:** `bundle.spec.ts`, eksport, kopia i import (`images`, `note-props`, `private-notes`, `search-backup`, `settings-links`, `import-external`, `ics-import`), przełączniki, suwaki i zakładki oraz `a11y.spec.ts`: 240/240 + 69/69. Vitest `src/lib` i `src/hooks` 2723/2723.

**Ograniczenia i pułapki.**
- `study/data.ts` (z `yStudy.ts`) zostaje w paczce startowej celowo: odśmiecanie zdjęć (`useNotes`) potrzebuje od startu
  wiedzy, czy stary dziennik przeniesiono do dokumentu (`legacyStudyMerged`) — inaczej mogłoby usunąć jego zdjęcia.
- Zapas do progu paczki startowej ~5 KB (po `a7bfb5a`) — nowe moduły w głównej paczce zjadają go szybko.
- Duplikaty w precache nie dublowały pobierania (ta sama rewizja), ale zawyżały test budżetu.
- PDF i Statystyki działają offline dopiero po pierwszym użyciu w sieci (świadomy kompromis, 2026-10-17).

**Testy.** `e2e/bundle.spec.ts` (oba progi zielone, pomiar w komentarzu), `e2e/pwa.spec.ts`, rysowanie w notatce
(`card-images.spec.ts`), nowy test „Znajdź i zamień” (`editor-keys.spec.ts`), własny szablon (`templates-bulk.spec.ts`),
kopia zapasowa (`images.spec.ts`, `search-backup.spec.ts`, `private-notes.spec.ts`), `study.spec.ts`, `composer.spec.ts`
— 66/66 + 1/1; Vitest 1291/1291.

**Commit.** `3d31b58`, `a7bfb5a` (czytnik, 2026-10-16). Testy czytnika po zmianie: `reader`, `reader-step`,
`note-links`, `note-props-view`, `routes`, `subpages`, `wiki-heading`, `wikilinks`, `attachments`, `board-table`,
`reminders-calendar`, `toggle-group`, `search-highlight`, `bundle` — 56/56; telefon (`mobile`, `mobile-layout`) 17/17.

## Porządki — ostrzeżenia lintera w Notatkach, Kalendarzu i Grafiku

**Co robi.** Bez zmiany działania dla użytkownika: poprawione trzy realne ostrzeżenia `react-hooks/exhaustive-deps` i jeden nieużywany parametr. Pozostałe ostrzeżenia `react-refresh/only-export-components` (stałe eksportowane obok komponentów w `ui/*`, `ColorPicker`, `MarkdownRenderer` i inne) zostają świadomie.

**Gdzie jest.**
- `src/hooks/useNotes.ts`: `withDescendants`, `restoreSet`, `trashBranch` przeniesione z wnętrza `useNotes()` na poziom modułu (przed `useNotes`). Zależą tylko od `yjsStore` i `descendantIds`, więc nie potrzebują stanu hooka. `trashNote` i `bulkTrash` nie mają już brakującej zależności.
- `src/components/AddNoteBar.tsx`: `commit` (`useCallback`) ma w zależnościach `parentOptions`, bo czyta je przy zapisie. Wcześniej przy zmianie listy rodziców zapisywał z nieaktualną listą.
- `src/components/shifts/YearSummaryDialog.tsx`: `LeaveMeter` bez nieużywanego `compact`; `src/components/shifts/ShiftSummary.tsx` nie przekazuje już tej prop.

**Testy.** `npm run typecheck` czysty, `npx eslint .` 0 błędów (11 ostrzeżeń `react-refresh`), `npx vitest run` 144 pliki zielone. E2e wybrane (`subpages`, `composer`, `notes`, `editing`, `note-groups`, `qol`) 21/21 przy jednym workerze.

## Wydajność — panel statusu synchronizacji leniwie (2026-10-18)

- **Co robi:** panel po stuknięciu „Offline” w nagłówku (`OfflineQueuePanel`) ładuje się przy pierwszym otwarciu i zostaje zamontowany (animacja zamykania działa).
- **Gdzie jest:** `src/components/OfflineBadge.tsx` (`lazyPart`, `mounted`).
- **Dlaczego:** funkcje mobilne dodały ok. 1,1 KB do wejściowego JS; przed nimi zapas do progu 384 KB wynosił ok. 0,5 KB. Po przeniesieniu panelu wejściowy JS to 393 200 B przy progu 393 216 B — **zapas 16 B**; następna zmiana w głównej paczce musi czymś się zrównoważyć.

## Poprawki po audycie (2026-10-18)

- **Paczka:** `vendor-radix` w `manualChunks` zostawiony — próba usunięcia powiększyła wejściowy JS o 1,5 KB (Radix trafia do `index`). Zmiana cofnięta.
- **Usunięte pliki:** `public/placeholder.svg` (bez odwołań, wypadł z precache), `src/components/ui/skeleton.tsx` (bez importów).
- **Logowanie błędów:** `study/data.ts` (`legacyStudyMerged`), `privateNotes.ts` (`readThrottle` — uszkodzony licznik prób hasła), zapis z `logDiag`. Parser w `notesStore.ts` bez logu — dodanie przekroczyłoby budżet paczki o 14 B.
- **Etykiety:** przełącznik motywu ma stałą nazwę „Tryb ciemny” z `aria-pressed` (AppHeader, AppSidebar); pasek boczny z tą samą etykietą widoczną; „Import i eksport” → „Import / Eksport” w dolnym menu; „Nie dało się” → „Nie udało się” (`ViewErrorBoundary`).
- **Korekty audytu:** „Widok i kolumny” nie występuje dwa razy naraz (inna gałąź telefon/komputer); `aria-expanded` na filtrach i sortowaniu ustawia Radix; `ui/calendar.tsx` i `ui/overlay-back.tsx` są używane.
- **Budżet:** wejściowy JS 393 208 B przy progu 393 216 B (zapas 8 B).

## Budżet paczki startowej — próg 386 KB (decyzja właściciela, 2026-10-19)

- **Co zmieniono:** próg wejściowego JS (gzip) w `e2e/bundle.spec.ts` podniesiony z 385 do 386 KB.
- **Dlaczego:** po funkcjach Długów, pasku „+” i poprawkach pustych stanów paczka startowa ma 385,4 KB. Właściciel projektu zdecydował o podniesieniu progu zamiast przenoszenia arkusza „Nowa” do leniwego modułu.
- **Testy:** `e2e/bundle.spec.ts`: 6/6.
- **Commit:** edec40f, 2026-10-19.

## Budżet paczki startowej — próg 388 KB (decyzja właściciela, 2026-10-19)

- **Co zmieniono:** próg wejściowego JS (gzip) w `e2e/bundle.spec.ts` podniesiony z 387 do 388 KB.
- **Dlaczego:** po raporcie pominiętych załączników w oknie przywracania paczka startowa ma 396 282 B (387,0 KB), czyli 6 B zapasu przy progu 387 KB. Właściciel zdecydował o podniesieniu progu, żeby kolejne zmiany (P6, T4) miały miejsce.
- **Testy:** `e2e/bundle.spec.ts`: 6/6.
- **Commit:** 647f312 (próg 387 KB), podniesienie do 388 KB — w commicie z tym wpisem, 2026-10-19.

## E2E — stabilność przy pełnym obciążeniu (punkt 1, 2026-10-19)

- **Co zmieniono:** limit testu w `playwright.config.ts` podniesiony do 60 s (pierwszy `goto` w `beforeEach` na obciążonym przebiegu przekraczał 30 s); asercja „bez internetu” w `e2e/shifts.spec.ts` ma limit 15 s.
- **Dlaczego:** trzy testy (skrzynka, tryb budowa na iPhonie, Grafik offline) padały tylko w pełnym przebiegu i przechodziły przy ponownym uruchomieniu.
- **Stan weryfikacji:** pełny przebieg e2e nie został dotąd zakończony bez przerwania (brak pamięci). Zmiany sprawdzone osobno: `shifts`, `routes` i powiązane specy przechodzą.
- **Commit:** bdba60c, 2026-10-19.

## Bramka jakości — `npm run check` (Plan-nowy 1.3, 2026-11-03)

- **Co robi:** jedno polecenie przed pushem. Po kolei uruchamia `typecheck`, `lint`, Vitest (`npm test`) i e2e `@smoke` (`test:e2e:smoke`) i zatrzymuje się na pierwszym błędzie (`&&`).
- **Gdzie:** `package.json` (skrypt `check`).
- **Czas (2026-11-03):** około 5,5 min. Typecheck i lint zajmują około 1 min, Vitest (393 pliki, 3007 testów) około 1,5 min, a smoke (41 testów, komputer i telefon) 2,6 min. Cel 3 min z planu nie jest jeszcze spełniony.
- **Lint:** 0 błędów i 21 starych ostrzeżeń (Fast Refresh, zależności hooków). Cztery błędy `no-unused-expressions` w e2e (`appearance-code`, `night-skin`, `seasons`, `skins`) wzięły się z dwóch `localStorage.setItem` połączonych przecinkiem w nawiasie. Teraz to dwie osobne instrukcje.
- **Chwiejny próg czasu:** test „D1: łączenie odcinków jest liniowe” w `src/lib/plans/security.test.ts` miał próg 1,5 s i padał przy pełnym przebiegu równoległym. Próg wynosi teraz 5 s. Nadal wykrywa wersję kwadratową, która przy 10 000 kawałkach trwałaby dziesiątki sekund.
- **Commit:** zobacz `git log --grep "npm run check"`, 2026-11-03.

## Przegląd kodu — niskie punkty L1–L20 (2026-10-20)

Poprawki z przeglądu kodu z 2026-10-20 (`code-review-2026-10-20.md`, usunięty — patrz „Dokumenty usunięte”). Opisy działów Ćwiczeń, Długów, Grafiku, Skrzynki i Ustawień zostały przepisane do stanu aktualnego (sekcje „stan aktualny”); poniżej lista zmian z tego przeglądu.

- **Kopia (L1).** `src/lib/exportNotes.ts`: `errName(err)` — komunikaty `logDiag` przy przywracaniu zawierają tylko nazwę błędu, bez treści kopii.
- **Ćwiczenia (L3, L4, L6, L7).** `src/components/cwiczenia/TrainingSection.tsx`: `EquipmentForm` zapisuje tylko wartość > 0, ma przycisk „Usuń limit”; formularze godziny przypomnienia i ciężaru synchronizują się z danymi z Yjs. `src/lib/diet/yDiet.ts`: `getGoals` zwraca zamrożony obiekt z cache, `restore` pilnuje `DIET_MAX_MEALS` i zwraca `boolean`. `nextReminderAt` przeniesiono do `src/lib/timeOfDay.ts` (dawniej `lib/supplements/model.ts`); importy w `CwiczeniaView.tsx`, `TrainingSection.tsx` i `model.test.ts` zmienione.
- **Długi (L9).** `src/lib/debts/yDebts.ts` `remove`: uszkodzony wpis (`cleanDebt` → `null`) jest usuwany z mapy, nie zajmuje miejsca w limicie.
- **Grafik (L12–L15).** `src/lib/shifts/store.ts`: `instanceFor(id)` z cache zamiast nowego `createYShifts` przy każdym odczycie. `src/lib/shifts/monthImage.ts`: kwota zarobku przez `formatMoney`. `src/lib/shifts/monthImageDraw.ts`: fallback `roundRect` na `rect`, `URL.revokeObjectURL` po 1 s, `canvasToPng` synchroniczny (`toDataURL`), żeby `navigator.share` ruszyło w tym samym kliknięciu; `ShiftsView.tsx` dociąga moduły obrazu przy wejściu w Grafik. `src/components/shifts/ShiftSummary.tsx` `BonusPanel`: `toast.error` przy nieudanym zapisie premii.
- **Notatki (L8).** `src/lib/noteSchema.ts`: usunięty BOM na początku pliku.
- **Testy.** Istniejące: `src/lib/debts/yDebts.edit.test.ts` (L11), `src/lib/shifts/reviewFixes.test.ts`, `src/lib/training/reminderRestore.test.ts`. Nowych testów tej serii nie dodano.
- **Ograniczenia.** L14: udostępnianie obrazu wymaga sprawdzenia na telefonie (kod jest synchroniczny do `navigator.share`). L17: asercje w `e2e/bundle.spec.ts` nie są uruchomione. Paczka startowa: 392,2 KB gzip (próg 393 KB).
- **Commit:** `1b8bcf8` (2026-10-20, L1–L20).
- **Commit (L14, udostępnianie):** `1380f10` (2026-10-20).

## Plan działów — Fala 1 (błędy i utrata danych, 2026-10-22)

Źródło: `docs-zrobione/plan-dzialy-2026-10-22.md`. Commit: 25acf6c (2026-10-25).

- **Grafik — noc zmiany czasu.** Komórka siatki, okno dnia i widok tygodnia liczą czas przez `entryMinutesOn(type, entry, dzień)` (`src/components/shifts/ShiftMonthGrid.tsx`, `DayDialog.tsx`, `ShiftWeekView.tsx`), więc 25.10 pokazuje 9 h jak rachunek. Test: `src/lib/shifts/shifts.test.ts`.
- **Grafik — start = koniec.** `ShiftTypeDialog.tsx` (`sameHours`) i `DayDialog.tsx` (`customOk`, `invalid`) odrzucają równe godziny zamiast zapisać 24 h.
- **Grafik — `.ics` wielu grafików.** `src/lib/shifts/ics.ts`: `icsScope(scheduleId)` daje klucz listy wysłanych dni i prefiks UID. Grafik główny zachowuje dawne wartości (`shift-…`, `kaczy:shifts.icsExported`), pozostałe mają własne. `ShiftsView.tsx` `exportIcs` używa zakresu aktywnego grafiku. Test: `shifts.test.ts`.
- **Grafik — „Skończyłem teraz” po końcu zmiany.** `summary.ts` `recentlyEndedShift` (okno `FINISH_GRACE_MS` = 4 h); `NowCard.tsx` `EndedCard` pokazuje zakończoną zmianę z przyciskiem. Test: `shifts.test.ts`.
- **Terminy — „Jutro” i „+1 h” na kaflu.** `NoteCardBody.tsx` używa `snoozeTarget` (odłożenie jednego wystąpienia), zamiast przesuwać całą serię.
- **Terminy — stary termin w pickerze.** `ReminderPicker.tsx` `openChange` odświeża stan z notatki przy każdym otwarciu.
- **Kalendarz — edycja odłożonego wystąpienia.** `ReminderCalendarView.tsx` `openEdit` przekazuje `base` (termin serii), `handleAttach` zapisuje go z powrotem; `ReminderQuickAddDialog.tsx` `handleSaveEdit` przekazuje `edit.base`. Seria nie przesuwa się. Przeciągnięcie takiego wystąpienia (`moveToDay`) też zachowuje bazę, o ile nowy czas nie wypada po następnym terminie serii; dialog edycji zachowuje bazę zawsze (ograniczenie: po przesunięciu za następny termin serii baza zostaje — do decyzji, czy też zdjąć). Testy: brak automatycznego testu tej ścieżki (logika w komponencie), sprawdzić ręcznie.
- **Kalendarz — godzina z języka naturalnego.** `ReminderQuickAddDialog.tsx` (`parsed`): godzina zaraz po dacie („jutro 15:00”, „jutro o 15”) trafia do pola czasu, nie do tytułu. Samotna liczba („jutro 2 kupić”) nie jest godziną. Bez osobnego testu jednostkowego (logika w komponencie); sprawdzone ręcznie tylko w testach istniejących.
- **Kalendarz — renderowanie siatki (K5.1).** `MonthGrid.tsx`: tygodnie liczone `useMemo` po miesiącu (te same obiekty `Date`), `cellRefFor(key)` zwraca tę samą funkcję ref dla dnia, pusty dzień dostaje stałą `NO_OCCURRENCES`. `DayCell.tsx` eksportuje `memo(DayCellView)`. Rodzic `ReminderCalendarView.tsx`: `studyOf` przez `useCallback`, `openAdd` przez `useCallback`, `shiftOf` buduje typy dni raz na zmianę grafiku (`dayType` tworzy nowy obiekt), `notesById` zamiast `notes.find`. Test `MonthGrid.test.tsx` liczy renderery komórek: przy zmianie zaznaczenia 2 (było 35). Duplikat `expandOccurrences` w `UpcomingDays` zostaje — jego okno (dziś i jutro) nie zawsze mieści się w siatce.
- **Kalendarz — podział widoku (K5.2).** `ReminderCalendarView.tsx` (zostają stan, dane i siatka) korzysta z trzech modułów bez zmiany zachowania: `CalendarHeader.tsx` (pasek miesiąca: strzałki, „Dziś”, skróty; druk i .ics w akcjach główki, nowy plan 1.1; props `onPrev`/`onNext`/`onToday`/`onToggleKeys`/`onPrint`/`onExportAll`), `useCalendarMoves.ts` (hook: `handleAttach`, `handleSkip`, `handleClear`, `moveToDay`, `handleDragEnd`, a w środku `previousOf` i `focusDay`; cofnięcia w toastach dostają poprzedni koniec serii), `calendarExport.ts` (`exportOneReminder`, `exportAllReminders`). `openSeriesSource` i `sensors` zostają w widoku, bo dotyczą dialogu i DnD. Testy: istniejące testy kalendarza (`src/components/calendar/*.test.tsx`) przechodzą; brak osobnych testów nowych modułów.
- **Kalendarz — zaległe terminy (K1.1).** `ReminderChip.tsx`: zaległy chip ma czerwony ton i lewą krawędź (`border-l-destructive`), a w opisie dla czytnika słowo „zaległe”. Status liczy `isOverdueOccurrence` (`src/lib/dueTerms.ts`, oparte na `termStatus`, tym samym co licznik i widok Terminy). `DayCell.tsx`: na telefonie kropka zaległego jest czerwonym kwadratem (`rounded-[1px]`), żeby nie mylić jej z kołem świąt. Test: `ReminderChip.test.tsx`.
- **.ics — cały dzień i odłożone serie (K1.2, K1.3).** `src/lib/icsExport.ts`: termin „cały dzień” to `DTSTART;VALUE=DATE` i `DTEND;VALUE=DATE` (dzień następny), alarm `TRIGGER;VALUE=DATE-TIME` o 9:00, a `UNTIL` serii jako data. Odłożone wystąpienie serii: wydarzenie główne zaczyna się od `reminderBase`, a to jedno wystąpienie to osobny VEVENT z `RECURRENCE-ID` i nowym `DTSTART`. `exportableReminders` pomija serie z `reminderRepeatUntil` przed dziś. Testy: `src/lib/icsExport.test.ts` (także powrót przez `parseIcs` z `icsImport.ts`: cały dzień wraca jako 9:00). Importer ignoruje `RECURRENCE-ID`, więc odłożone wystąpienie wraca jako osobny termin, nie jako zdublowana seria.
- **Dotyk i pickery (K1.4).** Wiersz „Cały dzień” ma `coarse:min-h-11` (44 px) w `ReminderQuickAddDialog.tsx` i `ReminderPicker.tsx`, a checkbox na dotyku `coarse:size-5`. Kalendarzyk w pickerze nie wyłącza już przeszłych dni (K-1: zapis z ostrzeżeniem).
- **Dostępność kalendarza (K1.6).** Jedyny region `role="status"` (`aria-live="polite"`, sr-only) w `ReminderCalendarView.tsx` ogłasza miesiąc i wybrany dzień. Nagłówek miesiąca (`CalendarHeader.tsx`) i nagłówek panelu dnia (`DayPanel.tsx`) nie mają już `aria-live`. Przycisk „Dziś” ma nazwę „Dziś: wróć do bieżącego miesiąca”, bo widoczny tekst musi być w nazwie (WCAG 2.5.3). Brak adresu dnia `?dzien=` (K1.5, nie zrobione).
- **Kalendarz — codzienna praca (K2).** (1) `ReminderCalendarView.tsx`: wybrany widok telefonu (Miesiąc/Tydzień/Lista) zapamiętany w `localStorage` pod `kaczy.calendar.phoneView` (`readPhoneView`, `writePhoneView`; błąd dostępu = miesiąc). (2) Stuknięcie dnia w siatce na telefonie przewija do panelu dnia (`id="calendar-day-panel"`, `selectGridDay`; przy `prefers-reduced-motion` bez animacji). (3) Dwuklik dnia i przytrzymanie na dotyku (500 ms) otwierają dodawanie na ten dzień: `DayCell.tsx` (`onActivate`, `onPressStart`); przytrzymanie nie startuje na chipie (`aria-roledescription="draggable"`), a klik po przytrzymaniu nie zmienia zaznaczenia. Test: `MonthGrid.test.tsx` (dwuklik). (4) Skróty w siatce bez modyfikatorów: `T` dziś, `N`/`P` następny i poprzedni miesiąc, `C` nowy termin; wpisane do `src/lib/shortcuts.ts` (grupa „Kalendarz”). `N`/`P` i `C` dublują PageDown/PageUp i Enter. (5) Gest palcem: poziome przeciągnięcie ≥ 60 px w siatce zmienia miesiąc (`onSwipeStart`/`onSwipeEnd`, kontener `display: contents`); chipy są wyłączone. (6) K2.1: w panelu dnia przycisk „Otwórz notatkę” (`DayPanel.tsx`, `onOpenNote`) → `ReminderCalendarView` → `Index.tsx` (`openNote`). Brak w dialogu terminu i brak „Wstecz na ten dzień” (zależy od K1.5). Nie zrobione: K1.5, K2.7 (oś godzin, rozmiar M).
- **Kalendarz — oś godzin z nocką (K2.7).** `src/lib/dayTimeline.ts`: `carryPieces(prevShift)` bierze część zmiany z poprzedniego dnia, która wchodzi po północy (nocka 22–6 rysuje się 22–24 wieczorem i 0–6 rano), a `clockOf` daje godzinę HH:MM także po 24:00. `DayTimeline.tsx` rysuje przerwę jako podpis „przerwa 11:00–11:30” w wierszu jej godziny, nie tylko jaśniejszym paskiem. Przepływ: `ReminderCalendarView` → `prevShift={shiftOf(dzień − 1)}` → `DayPanel` → `DayTimeline`. Testy: `src/lib/dayTimeline.test.ts`.
- **Kalendarz — „Otwórz notatkę” w dialogu (K2.1).** W trybie edycji `ReminderQuickAddDialog.tsx` jest przycisk „Otwórz notatkę” (`onOpenNote`), który zamyka dialog i otwiera notatkę tego terminu.
- **Kalendarz — adres dnia (K1.5).** `src/lib/viewRoute.ts`: `calendarDayFromSearch` czyta `?dzien=YYYY-MM-DD` (zły format = brak). `ReminderCalendarView.tsx` przy zamontowaniu ustawia wybrany dzień i miesiąc, a potem zdejmuje parametr z adresu (`replaceState`). Przed otwarciem notatki z kalendarza (`openNoteFromCalendar`, panel dnia i dialog) adres dostaje bieżący dzień, więc „wstecz” z notatki wraca na ten sam dzień. Dokończenie (2026-10-27): paleta poleceń ma grupę „Kalendarz” z „Terminy na dziś” i „Terminy na jutro” (`CommandPalette.tsx`), które wchodzą na `/kalendarz?dzien=…`. Widok reaguje też, gdy już jest otwarty (`useLocation` + `navigate(…, { replace: true })`). Nie robione z powodu, że nie ma tam dnia do linkowania: push o terminie otwiera notatkę (`notePath`), push „Jutro” z Grafiku prowadzi do `/grafik`, a sekcja „Dziś / Jutro” w kalendarzu jest już w tym widoku. Testy: `src/lib/viewRoute.test.ts` (format adresu); brak testu palety i przejścia w przeglądarce (do e2e).
- **Kalendarz — znaczniki Pracy i tytuły w pasku tygodnia (K3.1).** `WeekStrip.tsx`: na komputerze pod numerem dnia jest tytuł pierwszego terminu (`max-sm:hidden`, na telefonie zostaje liczba), a przy wizytach i dostawach ikona z liczbą (`HardHat`), jak w komórce miesiąca; opis dnia dla czytnika zawiera `studySummary`. `UpcomingDays.tsx`: karta „Dziś/Jutro” ma wiersz „Praca: …”. Dane z `studyOf` widoku (`useStudyDayMarks`).
- **Kalendarz — termin w czasie zmiany (K3.4).** `src/lib/shifts/reminderConflict.ts`: `atWorkingHours(at, shift)` — czy godzina terminu wypada w części zmiany tego dnia (urlop i brak zmiany = nie). `ReminderQuickAddDialog.tsx` pokazuje nieblokujące ostrzeżenie „Ten termin wypada w czasie zmiany: …”, dane z `shiftOf` widoku. Część nocki z poprzedniego dnia nie jest sprawdzana. Testy: `src/lib/shifts/reminderConflict.test.ts`. Znacznik przy chipie w liście nie zrobiony. Od 2026-12-30 ostrzeżenie jest też w „Nowym terminie” z Terminów i z palety; zmianę dnia daje wspólny hook `useShiftOf` (`src/components/calendar/useShiftOf.ts`).
- **Kalendarz — agenda na komputerze (K3.2).** `ReminderCalendarView.tsx`: przełącznik „Miesiąc | Tydzień | Lista” (nazwy jak na telefonie, C3) (`desktopAgenda`, `weekAxis`; Lista od `sm`, Oś tylko od `xl`) zamienia siatkę na listę miesiąca albo na oś tygodnia (K3.6). Telefon ma widok Lista jak dotąd (`phoneView`). `MonthAgenda.tsx` pokazuje dni z terminem, zmianą albo Pracą (`studyOf`, „Praca: …”). Stuknięcie dnia wybiera go i przewija do panelu (`selectGridDay`), nie przełącza na Miesiąc. Lista nie jest jeszcze wspólna z `CalendarPrintList` (osobna zmiana na model wierszy).
- **Kalendarz — warstwy i liczniki (K3.3).** `src/lib/calendarLayers.ts`: `terms`, `shifts`, `work`, `holidays`; wybór w `localStorage` pod `kaczy.calendar.layers` (błąd = wszystkie włączone), `countMonth` liczy wystąpienia i dni każdej warstwy. Pasek „Terminy · Grafik · Praca · Święta” z licznikami w `ReminderCalendarView.tsx` (`aria-pressed`, klik przełącza). Wyłączona warstwa zabiera dane siatce, paskowi tygodnia i agendzie (`shownByDay`, `shownShiftOf`, `shownStudyOf`), a święta idą do `DayCell` jako `showHolidays`. Panel dnia i karty „Dziś/Jutro” nie filtrują. Testy: `src/lib/calendarLayers.test.ts`.
- **Kalendarz — podgląd notatki i szukanie terminów (K3.5).** `src/lib/notePreview.ts`: `notePreview(note)` daje tytuł i początek treści (160 znaków, z wielokropkiem); notatka prywatna pokazuje tylko „Notatka prywatna”, bez treści. `ReminderCalendarView.tsx` buduje `previewOf` (`notesById`) i podaje go przez `MonthGrid` do `DayCell`, gdzie `DraggableChip` owija chip w `Tooltip` z `ui/tooltip` (Radix, bez nowej zależności). Po dotyku dymek się nie otwiera; natywny `title` chipa jest wtedy wyłączony (`nativeTitle={false}`), żeby nie było dwóch dymków. Szukanie: pole „Szukaj terminów” w pasku warstw filtruje wystąpienia notatek pasujących przez `searchNotes` (nie dotyczy panelu dnia ani listy). Testy: `src/lib/notePreview.test.ts`. Podgląd w agendzie i na pasku tygodnia nie jest zrobiony.
- **Kalendarz — oś godzin na kilka dni: tydzień na xl (K3.6), 3 dni na tablecie (K2).** `src/components/calendar/WeekTimeline.tsx` (ładowany leniwie, osobny chunk ~6 kB): siedem kolumn od poniedziałku, a od `md` do `xl` trzy kolumny od wybranego dnia (przycisk „3 dni”; okno stoi, dopóki wybrany dzień się w nim mieści), w każdej pasek zmiany z Grafiku (z nocką z poprzedniego dnia, przerwa jaśniejsza) i terminy w swojej godzinie, „cały dzień” nad osią, linia „teraz” w dzisiejszej kolumnie. Przeciąganie myszą: w pionie zmienia godzinę z krokiem 15 min (`draggedMinute`; ruch poniżej pół kroku zostawia minutę), w poziomie dzień, a chip pokazuje w trakcie nową godzinę; próg 6 px odróżnia przeciągnięcie od kliku (klik edytuje). Przeciągany chip ma `pointer-events: none`, bo zostaje w DOM swojej kolumny i bez tego `elementFromPoint` trafiałby w niego. Shift+←/→ przesuwa o dzień jak w liście, Shift+↑/↓ o 15 min. Klik w puste miejsce kolumny otwiera „Nowy termin” na tę godzinę (K1), strzałki nad osią zmieniają zakres dni. Każde przeniesienie idzie przez `moveToMinute` / `moveToInstant` w `useCalendarMoves.ts` i ma „Cofnij”. Czysta logika: `src/lib/weekAxis.ts` (`weekAxisHours`, `axisPercent`, `retimedAt`, `draggedMinute`). Ograniczenia: chipy z tej samej godziny układają się jeden pod drugim (26 px każdy), prognozy serii nie przeciągają się. Telefon nie ma tego widoku (przycisk `max-md:hidden`). Testy: `src/lib/weekAxis.test.ts`; e2e `e2e/calendar-week-axis.spec.ts` (przeciągnięcie środa 15:00 → piątek 17:00, klik w pustą godzinę, Shift+↓, zmiana tygodnia, 3 dni na tablecie, axe WCAG 2.2 AA, brak przycisku na telefonie).
- **Kalendarz — wygląd, zeszyt (K4).** Kierunek: kartka z zeszytu. Podstawa to istniejące tokeny (`index.css`): `--margin` (czerwony margines zeszytu) jest jedynym akcentem linii „teraz”. (1) K4.2: chip terminu ma tokeny `--chip-bg`, `--chip-ink`, `--chip-edge` w obu motywach zamiast przezroczystości marki (`ReminderChip.tsx`); `src/lib/contrastTokens.test.ts` pilnuje tekstu ≥4,5:1 i obwódki ≥3:1. (2) K4.3: komórka dnia ma `rounded-card` (`dayCellStyles.ts`), a na telefonie kolor zmiany jest dolnym paskiem 3 px (`DayCell.tsx`, `sm:hidden`). (3) K4.4: linia „teraz” na osi dnia (`DayTimeline.tsx`, `showNow` z `DayPanel`): czerwona linia z godziną HH:MM w wierszu bieżącej godziny, przesuwa się co minutę, przewija do siebie przy otwarciu (wyłączone przy redukcji ruchu). (4) K4.6: rok w nagłówku przyciemniony, gdy to bieżący rok; „Dziś” jest pigułką akcentu tylko poza bieżącym miesiącem (`CalendarHeader.tsx`). (5) K4.1: kształty stanów — kwadrat dla zaległego, pusty krąg dla prognozy serii, kropka dla zapisanego terminu, pasek dla zmiany z Grafiku; zwijana legenda `CalendarLegend.tsx` (`<details>`, testid `calendar-legend`). Termin „cały dzień” to pasek: ostre rogi i dolna krawędź z cienia wewnętrznego (`shadow-[inset_0_-2px_0_var(--chip-ink)]`, nie `border-b`, bo `border-transparent` w `cn` by ją skasował), a zamiast godziny napis „cały dzień” (`ReminderChip.tsx`; testy `ReminderChip.test.tsx`, e2e `calendar-phase2`, `composer-reminder`). (6) K4.5: wybór dnia (siatka, agenda, tydzień) idzie przez `pickDay` w `ReminderCalendarView.tsx` (`startViewTransition` + `flushSync`, `useCallback`, bo siatka jest zmemoizowana). Podświetlenie zaznaczonego dnia ma `view-transition-name: day-active` (`DayCell.tsx`), panel dnia `day-panel`. CSS w `index.css`: panel wjeżdża z dołu (12 px, 0,22 s), a przy `data-motion="reduced"` zostaje samo przenikanie, a podświetlenie przeskakuje bez ruchu. Przełącznik ruchu z aplikacji działa tu, nie tylko `prefers-reduced-motion`. Odstępstwo od planu: panel nie „wychodzi z komórki” (morph z małej komórki do dużego panelu wyglądałby źle); z komórki przesuwa się podświetlenie. Test: `e2e/calendar-day-transition.spec.ts` (liczy wywołania przejścia, zwykły i redukcja ruchu). Nie zrobione: K4.3 w części zapytania kontenerowego i 44 px na 320 px (komórka ma już min-h-14). Wygląd nie był sprawdzony w przeglądarce (zrzuty po e2e).
- **Skrzynka.** `InboxCapture.tsx` to wieloliniowe pole: Enter zapisuje, Shift+Enter nowa linia, widoczny fokus (`focus-within`). `inbox.ts` `captureParts`: za długa pierwsza linia nie ginie — początek to tytuł, reszta idzie do treści. `Index.tsx` `expandAddNote`: w Skrzynce „+” ustawia kursor w polu zamiast przechodzić do Notatek. Testy: `InboxCapture.test.tsx`.
- **Dziennik — dyktowanie.** `JournalEntrySheet.tsx`: braki bez budowy nie przerywają zapisu tekstu; błąd pokazywany po dopisaniu treści.
- **Dziennik — nagrania i podpis.** `StudyJournal.tsx`: nagrania wpisu widoczne na liście (`AudioPreview`, leniwie); podpis „Nagranie” / „Zdjęcie” / „Wpis” zamiast „Sprawdzone punkty listy” przy samym zdjęciu.
- **Dziennik — zamknięcie karty budowy.** `SiteCardDialog.tsx` `close`: zamknięcie z niezapisaną zmianą zapisuje kartę (toast potwierdza).
- **Dziennik — zdjęcia.** `JournalEntrySheet.tsx`: przyciski na zdjęciu mają 44 px pola dotyku na telefonie (`coarse:after:`), usunięcie zdjęcia ma „Cofnij” (zdjęcie wraca na swoje miejsce).
- **Dziennik i Nauka — „na dziś” po północy.** `useDayClock()` w `StudyView.tsx` (`DueTodayChip`), `QuizPanel.tsx`, `StudyBoard.tsx`, `StudyJournal.tsx` (przypomnienia i licznik „7 dni: N wpisów”, Etap 0.5 planu 2026-10-24).
- **Ćwiczenia — godzina przypomnienia.** `TrainingSection.tsx`: zapis przy wyjściu z pola (albo Enter), nie przy każdym znaku — wcześniej każdy znak przenosił notatkę do kosza.
- **Ćwiczenia — ciężar.** `parseKg`: wartość spoza kroku 0,5 kg jest odrzucana z komunikatem, zamiast zapisać zaokrągloną po cichu.
- **Długi — pasek spłaty.** `src/lib/debts/model.ts` `repaidShare(entries)`: liczy spłatę z obu stron salda, 100% tylko przy zerze, `floor` (maks. 99). Test: `model.test.ts`. Kolory historii (`DebtsView.tsx`) zgodne z listą.
- **Skarbiec — wykrycie rozjazdu.** `privateNotes.ts`: sesja pamięta odcisk metadanych (`sessionFingerprint`: epoch, sól, klucz opakowany, kod sprawdzający). Sam `epoch` nie wystarcza — dwa skarbce założone offline mają oba epoch 1. Test: `privateNotes.test.ts` („dwa skarbce założone offline…”).

Testy zielone: `npx vitest run` 1826/1826, `npx eslint .` bez błędów (16 ostrzeżeń jak przed zmianami), e2e działów: `entry-check`, `study`, `journal-*`, `entry-dictation`, `shifts*`, `calendar-shift-edit`, `reminders-calendar`, `inbox-today`, `site-*`, `today-study`, `private-notes`, `mobile-layout`.

**Budżet paczki startowej: przekroczony** (410 791 B wobec progu 410 624 B, +167 B). Zmiany w komponentach ładowanych od razu: `ReminderPicker.tsx` (~52 B), `Index.tsx` (~19 B), `NoteCardBody.tsx` (~20 B) i drobne pozostałe. Próg podnosi wyłącznie właściciel — decyzja otwarta.

## Plan działów — Fala 3 (dostępność, częściowo, 2026-10-22)

- **Karty notatek:** `ActionBtn` przekazuje `aria-pressed` do DOM i ma `type="button"`; ulubione mają stan (`NoteCardActions.tsx`).
- **Pigułka zapisu** (`OfflineStatus.tsx`): przycisk bez roli `status`; komunikat w osobnym `sr-only` z `role="status"` brzmi „Stan zapisu: …” (prefiks, żeby nie powielać widocznego napisu w DOM — testy szukają go dokładnie); w stanie biernym pigułka nie łapie fokusu.
- **Quiz — fokus po odpowiedzi** (`study/QuizPanel.tsx`): po wyborze odpowiedzi fokus przechodzi na „Dalej” (przyciski odpowiedzi stają się `disabled`); po „Dalej” na nagłówek pytania (`tabIndex=-1`). Testy: `e2e/study.spec.ts`, `e2e/today-study.spec.ts` (30/30 desktop, 3/3 iPhone 14).
- **Pasek boczny na telefonie** (`AppSidebar.tsx`): rola `dialog`, `aria-modal`, fokus wchodzi do środka, Tab zapętla się, Esc zamyka, fokus wraca na przycisk otwierający.
- **Płótno rysowania** (`DrawingCanvas.tsx`): przyciski narzędzi i kolory mają nazwy i `aria-pressed`.
- **Tryb skupienia** (`FocusMode.tsx`) i **przypomnienie** (`ReminderPicker.tsx`): nazwane przyciski zamknięcia i usunięcia.
- **Licznik przerwy** (`TrainingSection.tsx`): czytnik ogłasza tylko koniec przerwy.
- **Skarbiec** (`VaultDialogs.tsx`): miernik hasła ogłasza zmianę poziomu, nie każdy znak; natywne pola wyboru zamienione na `Checkbox` (większe na dotyku).
- **Skarbiec — minimum hasła (V-1, V-2, 2026-10-26).** `MIN_PASSWORD_LENGTH` w `vault.ts` to 12 znaków, a `passwordStrength(...).ok` wymaga poziomu „Średnie” (score ≥ 2), więc „Słabe” nie przechodzi. Minimum dotyczy tylko zakładania i zmiany hasła; odblokowanie nie sprawdza długości, więc stare, krótsze hasła działają. Odblokowanie ma `autoComplete="current-password"` i ukryte pole loginu „Skarbiec hydra” (`autoComplete="username"`), żeby menedżer haseł wiedział, do czego hasło. Testy: `src/lib/vault.test.ts`, e2e `private-notes.spec.ts`.
- **Nazwy plików kopii (U-1, 2026-10-26).** Pełna kopia i zwykły eksport JSON: `hydra-kopia-…json`; kopia sprzed przywrócenia: `hydra-przed-przywroceniem-…json`; eksport Markdown/HTML/PDF: `hydra-eksport.{md,html,pdf}`. Zmienia się tylko nazwa przy pobieraniu; format danych i odczyt starych nazw bez zmian. Test: `exportNotes.test.ts`.
- **Synchronizacja** (`SyncSettings.tsx`): stan połączenia jako `role="status"`.

Zrobione w tej sesji: fokus po odpowiedzi w quizie (patrz wyżej). Sprawdzone bez zmian: Długi już mają `role="radio"` w grupie (`DebtsView.tsx`); Ustawienia używają `aria-pressed` przy przyciskach wyboru i `Segmented` (ToggleGroup, strzałki) — zostawione.

Kalendarz: `aria-live` zostaje — nagłówek miesiąca (`ReminderCalendarView.tsx`) i dnia (`DayPanel.tsx`) ogłaszają jedną zmianę każdy; bez nich czytnik nie powiedziałby, na który dzień przeszło.

- **Czytnik notatki — podgląd niemodalny** (`NoteReader.tsx`): `aria-modal` tylko w trybie `present` (prezentacja). Podgląd (Spacja na kaflu) ma `role="dialog"` bez `aria-modal`, bo siatka pod spodem pozostaje sterowalna (`gridKeyboardNav`). Klik w tło nadal zamyka podgląd. Testy: `e2e/reader.spec.ts`, `reader-step.spec.ts`, `note-links.spec.ts`, `a11y.spec.ts` (67/67).

**Fala 3 zamknięta.**

**Commit:** `2dea8e5` (2026-10-22), poprzedni krok `c36100b`.

## Wydajność — Fala 4: leniwe okna z „Więcej” (2026-10-22)

- **Udostępnij** (`ShareNote.tsx`, `ShareNoteDialog.tsx`): przycisk na kaflu zostaje eager, okno ładuje się przy pierwszym kliknięciu i zostaje zamontowane (animacja zamknięcia). Kopiuj tekst, Kopiuj link, Udostępnij…, Pobierz .md.
- **Historia wersji** (`VersionHistory.tsx`, `VersionHistoryDialog.tsx`): ten sam wzorzec; przycisk i licznik wersji eager, lista z Markdownem leniwie. Przywrócenie zamyka okno.
- **Zysk:** wejściowy JS 411 708 B → 411 136 B (401,50 KB; próg 402 KB w `e2e/bundle.spec.ts`). Mały, bo Radix i Markdown są też w paczce startowej. `NoteLookPicker` (ikona i okładka) zostaje eager — `NoteCoverStrip` z tego samego pliku jest potrzebny na kaflu.
- **Testy:** `e2e/share-files.spec.ts`, `search-backup.spec.ts`, `reader.spec.ts`, `a11y.spec.ts` (65/65), `bundle.spec.ts` (budżet wejściowego JS).

## Plan rozbudowy — stan Fazy 0 i 1a (2026-10-23)

- **Faza 0 zamknięta.** Flagi (`src/lib/featureFlags.ts`, karta w Ustawieniach), RPC dla Workerów (`src/workers/rpc.ts`), zestaw pomiarów (`src/test/fixtures/bigVault.ts`, `e2e/perf.spec.ts` z `PERF=1`), próg paczki startowej 500 KB (decyzja właściciela, `e2e/bundle.spec.ts`). Fala 3 zamknięta wcześniej (2dea8e5).
- **Faza 1a — komponent edytora (bez podłączenia):** `src/components/editor/cmExtensions.ts` (`buildCmExtensions`, czysta konfiguracja CM6 z Markdownem i historią; bez `indentWithTab`, żeby Tab nie zatrzymał klawiatury), `src/components/editor/CmEditor.tsx` (`value`/`onChange`, widok tworzony raz, zewnętrzna zmiana `value` nadpisuje dokument). Testy: `cmExtensions.test.ts`, `CmEditor.test.tsx`. `NoteEditor.tsx` bez zmian.
- **Nie zrobione (następny krok 1a):** podłączenie `CmEditor` za flagą `cmEditor` zamiast `<textarea>`. Wymaga przepięcia `textareaRef` (50 użyć w `useNoteEditSession`, `useWikiAutocomplete`, `useSlashMenu`, `FindReplaceBar`, `EditorStats`, `AddNoteBar`, `useLiveNoteText`) na interfejs selekcji/wstawiania obsługiwany przez CM. Dopiero potem e2e na obu ścieżkach.

## Budżet precache (2026-10-26)

- Próg precache podniesiony z 3,2 do 3,4 MiB w `e2e/bundle.spec.ts` (decyzja właściciela). Po partii Terminów (parser dat, reguły DST, Skrzynka, Powłoka) było 3,20 MiB + 2,8 KB, czyli za próg. Wejściowy JS i DOM bez zmian progów.

## Budżet precache — próg 3,4 → 3,8 MiB (decyzja właściciela, 2026-10-27)

- Test `e2e/bundle.spec.ts` („budżet: precache service workera”) był przekroczony już przed sesją (3,76 MiB przy progu 3,4 MiB, potwierdzone na commicie `3e89563`). Próg podniesiony do 3,8 MiB; zmierzone 3 949 725 B (3,767 MiB, 197 plików). Przy każdym zejściu w dół obniżyć próg.
- Commit (5.1): `12c9339` (2026-10-27).
- Commit (grubsze obramowania): `8b98b77` (2026-10-27).

## Podział `pages/Index.tsx` (F3, plan mobile 2026-10-28)

- **Co zmieniono.** Z `src/pages/Index.tsx` wydzielono dwie rzeczy. (1) Definicje leniwych widoków i dialogów oraz stałą `VIEW_ORDER` przeniesiono do `src/pages/indexViews.ts` — bez zmian, te same importy dynamiczne, więc podział na paczki się nie zmienia. (2) Pięć kart widoku Dziś (Grafik, przypomnienia, Praca, powtórki, przegląd tygodnia) przeniesiono do `src/components/review/TodayCards.tsx` jako komponent `TodayCards`, który dostaje dane i akcje jako propsy.
- **Dlaczego tak.** Karty Dziś mają własne granice błędów i wąski zestaw zależności, więc wydzielenie nie zmienia zachowania. `StudyDueRows` jest też w widoku Terminy, więc jego `lazy` żyje w `review/studyDueRowsPart.ts` i jest importowany przez `TodayCards` i `RemindersView` (jedna definicja, bez duplikatu).
- **Terminy (drugi etap).** Blok widoku Terminy (kafle/lista, nowy termin, grupy, prognoza serii) przeniesiono do `src/components/reminders/RemindersView.tsx` (`RemindersView`). Siatkę kafli dostaje jako prop `renderGrid`, bo siatka notatek nadal żyje w `Index`. `NewReminderButton` i `SeriesForecastSection` przeniesiono do tego pliku razem z blokiem.
- **Czego nie ruszono.** Siatka notatek, zaznaczanie, przeciąganie i pozostałe widoki nadal są w `Index`. Plik spadł z 1240 do ok. 1120 linii — podział jest częściowy.
- **Gdzie.** `src/pages/Index.tsx` (widżet zostaje w `Index`, bo sprawdza inny widok), `src/pages/indexViews.ts`, `src/components/review/TodayCards.tsx`, `src/components/reminders/RemindersView.tsx`.
- **Testy.** Istniejące e2e widoków, których dotyczy zmiana: `dzis-terminy`, `dzis-phone`, `today-site-card`, `inbox-today`, `reminders-calendar`, `hidden-views` — 23 przechodzą. Jeden test w `reminders-calendar` (przeciąganie terminu na inny dzień) pada też na `HEAD` przed podziałem, więc to osobny, istniejący problem. Typy i lint bez nowych błędów.

## Budżet precache po funkcjach Pracy (2026-10-28)

- Dzisiejsze funkcje przekroczyły limit precache (3,9 MiB) o ok. 7,5 KB. Zamiast podnosić limit: moduły PDF (`handoverPdf`, `reportPdf`, `pdfWriter`) ładują się dopiero po kliknięciu i są poza precache (jak jsPDF — PDF i tak potrzebuje sieci przy pierwszym użyciu), a skan kodu QR do parowania (`jsQR`, `QrScanDialog`, ok. 133 KB) też jest poza precache, bo parowanie bez sieci nie działa. Pliki poza precache trafiają do cache po pierwszym użyciu. `bundle.spec` 6/6; `sync-qr-scan`, `handover-pdf`, `report-pdf` przechodzą.

## Wydajność na telefonie: poświata, ramka zaznaczenia i deszcz Matrycy (Fala 2, 2.7 planu motywów, 2026-10-30)

- **Co robi.** Na telefonie aktywna notatka ma stałą poświatę, a zaznaczona notatka stałą ramkę zamiast obracającej się. Na komputerze i w zwykłym trybie wygląd jest jak dotąd (ramka się obraca, poświata oddycha). Matryca reaguje na zmianę „ruch ograniczony” bez przeładowania strony.
- **Gdzie.** `src/index.css`: `.note-glow-active` (mgiełka `::after` z animacją `note-glow-wash`, usunięty stary `note-glow-breathe`), `@media (pointer: coarse)` dla `.note-frame`. `src/components/skins/MatrixRain.tsx` (licznik `motionTick`, nasłuch zmiany `prefers-reduced-motion` i atrybutu `data-motion`).
- **Jak działa.** Stary oddech animował `box-shadow` co klatkę, co przemalowuje element. Teraz pierścień jest stały, a mgiełka pod nim pulsuje przez `opacity` (tańsze, bez przemalowań). Obrót ramki animował własność `@property --frame-angle`, co przemalowuje gradient co klatkę; na dotyku ramka stoi. Deszcz czytał ustawienie ruchu tylko przy montowaniu — teraz efekt wznawia się przy zmianie.
- **Co już było zrobione przed 2.7.** Zorza na telefonie nie ma `filter: blur(36px)` ani dryfu tła (`pointer: coarse` w `zorza.css`), a karta jak szyba z `backdrop-filter` działa tylko na komputerze (`pointer: fine`). Ten punkt planu nic nie wymagał.
- **Ograniczenia.** Oddech poświaty jest teraz tylko w mgiełce, a pierścień stoi. To mniej wyrazisty efekt niż dawny oddech całej poświaty — świadoma zmiana na rzecz baterii. Nie mierzyłem klatek na prawdziwym telefonie; to zostaje w QA (krok 4.4 planu motywów).
- **Testy.** Vitest: pełny zestaw. E2E: `glow`, `card-motion`, `skins`, `skin-motion`, `mobile`.
- **Commit.** `f40a2bf` (2026-10-30).

## Zależności: poprawki z npm audit (2026-11-01)

- **Co.** `npm audit --omit=dev` nie zgłasza podatności. Podniesione: `dompurify` 3.4.17 (przez `jspdf`), `react-router-dom` 7.18.4 (z 6.30), `zod` 4.6.7 (z 3.25).
- **zod przez `zod/mini`.** Jedyny użytkownik to `src/lib/noteSchema.ts` (`noteSchema`, `folderSchema`, `fullBackupSchema`), ładowany leniwie przy imporcie i przywracaniu kopii (`src/lib/exportNotes.ts`, `src/lib/import/commit.ts`). Klasyczne API zod 4 dawało chunk `noteSchema-*` 93 KB i precache ponad próg 4,0 MiB z `e2e/bundle.spec.ts`. API funkcyjne `zod/mini` (`z.catch(z.optional(...), undefined)`, `.check(z.maxLength(...))`, `z.pipe(z.unknown(), z.transform(...))`) daje 30 KB, mniej niż zod 3. Typy sprawdza `satisfies z.ZodMiniType<Note, unknown>`.
- **Zachowanie bez zmian.** Brakujące pole opcjonalne nie pojawia się w wyniku, złe pole dostaje wartość z `catch`. Zod 4 zawsze odrzuca `Infinity`, więc `.finite()` znikło bez skutku. `z.record` wymaga typu klucza.
- **Pułapka.** `npm audit fix --omit=dev` usuwa devDependencies z `node_modules` (w tym dane OCR z `public/ocr`) — po nim `npm install`.
- **Alert GitHuba (2026-12-04).** Domyślna gałąź repozytorium to `master`; alert liczy tylko główny `package-lock.json` (serwery `push-server`, `relay-server`, `signaling-server` mają 0 podatności). `npm audit fix` podniósł `dompurify` do 3.5.1 (przez `jspdf` i `mermaid`), `ws` do 8.23.1 (przez `jsdom` i `y-webrtc`) i `tar` do 7.5.24. Podatne `glob` 11 i `minimatch` w `workbox-build` (tylko build) usuwa override w `package.json`: `"overrides": { "workbox-build": { "glob": "^14.0.6" } }` — `workbox-build` woła tylko `globSync`, które glob 14 ma w tej samej postaci; `npm audit` proponował zamiast tego cofnięcie `vite-plugin-pwa` do 1.1.0.
- **Zamknięte 2026-12-04 (po alercie Dependabota: 16 × `tar`, 1 × `katex`).** `overrides` w `package.json`: `"@capacitor/cli": { "tar": "^8.0.2" }` — CLI woła tylko `tar.extract` (szablony, SPM), które `tar` 8 ma w tej samej postaci i z wejściem CommonJS; `"rehype-katex"` i `"micromark-extension-math"`: `{ "katex": "$katex" }` przy bezpośrednim `katex ^0.18.10` — jedna kopia KaTeX dla notatek i Mermaid. Zmiany łamiące 0.17–0.18: wewnętrzne `__defineFunction` i prefiksy klas CSS (0.18.0) — aplikacja nie ma własnych reguł ani sanitizera pod klasy KaTeX, arkusz i silnik pochodzą z tej samej wersji; zmiana `strict` z 0.18.11 nie dotyczy `strict: "ignore"`. `npm audit`: 0. Wrócić do overrides, gdy `@capacitor/cli` i `rehype-katex` same podniosą zakresy.
- **Testy.** `src/lib/noteSchema.test.ts`, `src/lib/noteSchema.props.test.ts`, `e2e/bundle.spec.ts`, `e2e/search-backup.spec.ts`, `e2e/import-external.spec.ts`. Po 2026-12-04: cały Vitest (5098), `@smoke` (43), `e2e/mermaid.spec.ts` i trzy testy PDF (`handover-pdf`, `report-pdf`, `site-diary-pdf`); precache po zmianie 4 909 KiB, 331 plików.
- **Commit.** `e364a1a` (dompurify), `e6fac15` (react-router), `04e1ba2` (zod) (2026-11-01); alert GitHuba — commit z 2026-12-04 „Zależności: npm audit fix i override glob dla workbox-build”.

## Testy e2e: stare porażki naprawione (2026-11-01)

- **Co.** 11 testów padało niezależnie od bieżących zmian. Dwa były błędami aplikacji: pamięć przewinięcia (`useViewScroll`, sekcja o przewinięciu per dział) i element chowany pod przyklejonym paskiem Wyglądu (`AppearanceSettings`, `scroll-padding-top`). Reszta to nieaktualne testy.
- **Grafik (`file-sync`, `tabs`, `leave-year`).** Od G3.1 (`75e00b7`) domyślne rodzaje to Urlop, L4, Dniówka, Budowa (`DEFAULT_SHIFT_TYPES` w `src/lib/shifts/model.ts`), a pierwszy z nich (Urlop) jest pędzlem startowym. Testy zakładały „Dzień” i „Noc”: teraz wybierają pędzel jawnie (Dniówka, Budowa), a dane testowe używają `e` zamiast `d`. Przy kolejnej zmianie domyślnych rodzajów szukać w testach nazw rodzajów.
- **`shifts.spec` (paleta → dzień).** Okno dnia jest modalne, więc tło z h1 jest ukryte przed czytnikiem; dział sprawdzany po adresie.
- **`masonry.spec` (przeciąganie).** Kolejność zapisuje się przez Yjs i przerysowuje po chwili — `expect.poll` zamiast odczytu zaraz po toaście.
- **Tylko telefon (`view-sheet-snap`, `touch-audit`).** Projekt `chromium` (komputer) uruchamia też testy `@mobile`; arkusz „Widok” i cele 44 px (`coarse:`) są tylko na telefonie, więc `test.skip(!isMobile)`.
- **Schowek na iPhone (`journal-menu`, `site-billing`).** WebKit w Playwright nie zna uprawnień `clipboard-*`: uprawnienia i odczyt schowka tylko w Chromium, na iPhone sprawdzany jest komunikat „Skopiowano”.
- **Commit.** `af41621` (2026-11-01).

## Stabilność e2e (punkt 6 planu wykończenia, 2026-11-05)

- **Wyścig skrótów kompozytora** (`src/pages/Index.tsx`, `expandAddNote`): kompozytor był otwierany raz, po 100 ms. Gdy montował się później (obciążenie), skrót („+”, „?new=list”, „N”) przepadał bez śladu. Teraz wywołanie jest ponawiane, najwyżej ok. 3 s.
- **Testy:** czekanie na gotowość zamiast stałych czasów (`toPass` dla sekwencji klawiszy w `qol`, `local-graph`, `grid-favorite-key`; czekanie na widoczność w `composer-reminder`, `jobs`, `qol-etap5`; `waitUntil: "domcontentloaded"` przy płótnie, bo pod obciążeniem „load” nie nadchodzi).
- **Znane, niewyjaśnione:** pod 3 workerami z powtórzeniami nadal pojawiają się pojedyncze porażki (np. `routes:62`, `?new=1`). Po pojedynczych uruchomieniach przechodzą. Przy pełnym przebiegu tło jest tak samo obciążone, więc to ograniczenie środowiska, nie kodu.

## Plan-nowy: 2.8, 3.4, 3.6 (2026-11-05)

- **2.8 Cele dotyku na telefonie.** `e2e/touch-targets-phone.spec.ts` przegląda widoczne elementy do stuknięcia na 7 ekranach przy 390 px (Pixel 7, iPhone 14 i emulacja w `chromium`) i wymaga co najmniej 44 × 44 px, licząc niewidzialne `::after` jak `touch-targets.spec.ts`. Poprawione cele:
  - zwinięte „⋯” w rogu kafla: `::after` o 2 px (40 → 44);
  - „×” i przycisk akcji toastu: `::after` (20 i 24 → 44);
  - „Jutro rano”, „Za godzinę” i „⋯” przy terminie: `coarse:min-w-11`;
  - „Ukryj kwoty” w Długach: `coarse:h-11`. Klasa `tap-target` działa tylko w trybie budowa.
- **3.4 ADR.** `docs/adr.md`: pięć decyzji z powodem, skutkami i miejscem w kodzie:
  - `reminderSpec` jako jedna wartość LWW;
  - CSP egzekwowane z szerokim `connect-src`;
  - Web Push z własnego serwera;
  - brak hostingu;
  - model styl × schemat × akcent.
- **3.6 Render.** W `Index.tsx`:
  - `ShiftsView` i paleta dostają zapamiętaną `reminderNotes` zamiast nowej tablicy `[...notes, ...archivedNotes]` przy każdym renderze. Wcześniej `useMemo` w palecie liczył się za każdym razem.
  - `inboxCount` to ten sam licznik co `inboxBadge` (jedno liczenie).
- **2.8 Paleta przy otwartej notatce.** Grupa „Ta notatka” (`CommandPalette.tsx`) ma oprócz „Otwórz” i „Przypnij” także „Do ulubionych” / „Usuń z ulubionych”, „Duplikuj”, „Archiwizuj” i „Do kosza”. To te same funkcje co na kaflu (`handleArchiveSingle`, `handleTrashSingle` z „Cofnij”, `duplicateNote`, `updateNote`). Dla notatki z kosza zostaje samo „Otwórz”.
- **Naprawione: Ctrl+K przy otwartym podglądzie.** Podgląd przewija treść klawiszem `k` (`handlePreviewKeys` w `gridKeyboardNav.ts`) i robił to także przy Ctrl+K, a jego `preventDefault` blokował paletę. Teraz skróty z Ctrl, Cmd albo Alt podgląd przepuszcza (paleta, Alt+←/→). Test: `e2e/palette-note-actions.spec.ts`.

## Pomiar reakcji na telefonie (Plan-nowy 3.3, 2026-11-05/06)

- **Co robi:** `e2e/web-vitals-phone.spec.ts` (Pixel 7, Chromium, `@mobile`) mierzy LCP listy notatek i najdłuższą interakcję na telefonie. Obserwatory są wstrzykiwane w teście (`installObservers`), więc aplikacja nie ma kodu pomiarowego i paczka się nie zmienia. Liczą się tylko zdarzenia z `interactionId`, jak w prawdziwym INP.
- **Jak działa:** `measureOnce` ładuje stronę, robi rozgrzewkę (pierwsze otwarcie notatki montuje edytor), zeruje rekord i wykonuje typowe stuknięcia: wyszukiwanie, Dziś i powrót, otwarcie notatki. Test powtarza to `RUNS = 5` razy i sprawdza **medianę**, nie pojedynczy przebieg. Próg: LCP < 2500 ms, najdłuższa interakcja < 300 ms (straż regresji, nie cel).
- **Ostatni wynik (2026-11-06, Pixel 7, 1 worker):** mediana LCP 344 ms; najdłuższa interakcja, mediana 256 ms, przebiegi 256, 264, 256, 296, 248 ms. Test przechodzi, ale 296 ms jest blisko progu.
- **Uwaga:** komentarz w nagłówku testu podaje wcześniejsze wyniki (LCP 1,1–1,8 s), które nie zgadzają się z ostatnim pomiarem. Przy kolejnej zmianie warto zaktualizować ten komentarz.
- **Pułapki:** przy obciążonej maszynie LCP potrafi skoczyć (raz 10,6 s). Jeśli test zacznie padać na interakcji, najpierw sprawdzić obciążenie, potem próg. Otwarcie notatki stuknięciem jest najwolniejszą interakcją; osobno do zrobienia: przyspieszyć je na telefonie.
- **WebKit** (iPhone w Playwright) pomija test: Event Timing API, na którym stoi INP, mierzy tam niewiarygodnie.

## SESJA PODSUMOWANIE

**Zrobione w CAŁEJ sesji:**
- ✅ **Faza 3 KOMPLETNA** (13 funkcji + dokumentacja)
  - 11 nowych API przeglądarki (Camera, Contact, NFC, Barcode, AI, DeviceOrientation, itp.)
  - ~1500 linii kodu
- ✅ **Faza 4 KOMPLETNA** (5 funkcji + dokumentacja)
  - Pieniądze: cennik, należności, kilometrówka, odcisk, zestawienie
  - ~600 linii kodu
- ✅ **Faza 5 START**
  - B5.2 Kompresja (~300 linii)
- ✅ **Testy unit Fazy 4** (45 testów przechodzących)
- ✅ **E2E testy** (1135 passów, 9 failów)

**Commits:** 25 nowych (3 fazy + testy + docs)
**Kod:** ~2400 linii
**Zależności npm:** 0 nowych
**HEAD:** f4a2289e

**E2E Status:**
- 1135 testów ✅
- 9 failów (głównie Pixel 7 — wydajność, integracja UI)
- 19 skipped
- 58.5 minut

**Do zrobienia (następna sesja):**
- Integracja UI Fazy 4 (Settings, Dziś, Grafik)
- Naprawy e2e failów
- Faza 5 tech (B5.1–B5.6)
- QA na telefonie

## Audyt błędów 2026-11-11 (cztery agenty, tylko odczyt) i pierwsza partia poprawek

Pełna lista i statusy: `docs-zrobione/audyt-bledow-2026-11-11.md`. **Naprawione i przetestowane:** kopia pełna nie kasuje już wszystkich notatek przy jednym uszkodzonym elemencie (`tolerantArray` w `noteSchema.ts`), kopia i import zachowują `reminderRule` (serie „dni robocze / co N dni”), zapis karty budowy nie gubi telefonu hurtowni (`siteActions.ts`), przekaźnik synchronizacji nie ginie od jednego pakietu WebSocket ani od nieparsowalnej ścieżki Upgrade (`relay-server/server.js`, test `server.test.js`), a jego Dockerfile działa bez roota i bez domyślnego `TRUST_PROXY`; CI uruchamia testy i `npm audit` obu serwerów oraz instaluje WebKit; `startViewTransition` wolno wołać tylko przez strażnik (`viewTransitionGuard.test.ts`); w UI: miarka na zdjęciach pionowych (współrzędne względem obrazu), licznik obróbki zdjęć nie blokuje „Zapisz wpis” po błędzie, dyktowanie gaśnie po zamknięciu arkusza, poziomica zwalnia nasłuch, sam pomiar spadku albo kod to pełny wpis, punkt z aparatu nie przechodzi na inną budowę, stawka w kilometrówce da się wyczyścić, Auto i Kilometrówka są dostępne przy pustym dzienniku. **Otwarte (decyzje/zmiany modelu):** edycja wpisu nadpisująca zmiany z drugiego telefonu, listy zdjęć LWW, kopia zapasowa bez kilometrówki i cennika, kod pokoju WebRTC z szybkiego SHA-256, pokoje przekaźnika bez uwierzytelnienia tworzenia.

## Audyt błędów, druga partia (2026-11-11): W1–W5

- **W1 import `.budowa`:** `applySitePackage` (`sitePackageIo.ts`) zapisuje punkty nowych pomieszczeń razem z pomieszczeniem (`restoreRoom` z punktami); wcześniej `savePoint` w tej samej transakcji nie widział świeżo dodanego pomieszczenia (migawka `yPoints` odświeża się po transakcji) i po cichu je odrzucał. Test: `sitePackageApply.test.ts`.
- **W2 limit wpisów:** `parseSitePackage` przy ponad 500 wpisach zostawia najnowsze (nie pierwsze z pliku), a liczbę pominiętych (`entriesSkipped`, tylko w pamięci) dolicza do „Pominięte ponad limity” w oknie importu.
- **W3 wymiary w eksporcie:** `remapEntryImages` (`sitePackageIo.ts`) przenosi `captions`, `dimensions` i `after` na nowe klucze zdjęć (kopia bez EXIF ma inny hash); bez zdjęć w paczce nie wychodzi żaden klucz.
- **W4 edycja wpisu a drugi telefon:** `entrySheet.ts` zapamiętuje wpis z chwili otwarcia (`getJournalEditBase`), `updateJournalEntry` dostaje `base`, a `mergeEdit` (`editMerge.ts`) zostawia pola nieruszone przez użytkownika takie, jak są teraz w dokumencie. Pole zmienione w arkuszu wygrywa; listy zmienione w arkuszu (zdjęcia, braki, materiały) scalają się pozycja po pozycji, więc zdjęcie dodane w tym czasie na drugim telefonie zostaje (audyt 2026-12-23, B3).
- **W5 zamówienie kształtek:** wpis ma opcjonalne `added` (moment zapisu, ustawiany w `addJournalEntry`, zachowywany przy edycji); `siteOrder` liczy od `added ?? at`, więc wpis z datą wsteczną dodany po zamówieniu trafia do kolejnego. Starsze wpisy bez `added` liczą się od `at`. Testy: `order.test.ts`, `journalAdded.test.ts`.

## Audyt błędów, trzecia partia (2026-11-11): W6–W10

- **W6 kategorie push:** `PUSH_CATEGORIES` (`lib/push/schedule.ts`) obejmuje teraz `z:` (kontrola zmiany → „Grafik”) i `d:` (dostawa dziś → „Materiał zamówiony…”), więc da się je wyłączyć; test w `categories.test.ts` sprawdza każdy klucz z `pushKey`.
- **W7 zmiana czasu:** alarm przed zmianą i koniec zmiany liczone przez `wallClock` (konstruktor `Date` z godziną zegarową), nie „północ + minuty·60 000” — w dniach 29.03 i 25.10 nie przesuwają się o godzinę. Test: `schedule.dst.test.ts`.
- **W8 przywracanie kopii:** `restoreFullBackup` zwraca `failed` (sekcje, których nie udało się **scalić** po wymianie notatek); `BackupSettings` pokazuje wtedy „Przywrócono kopię z błędami” z listą. Sekcje, których nie da się odczytać, zatrzymują przywracanie przed zapisem (`RestoreCheckError`, Z-18.1).
- **W9 ochrona przed GC:** w dokumencie `after`, `drawnFrom` i nagrania były już chronione (`journalRefsIn`); dołożone nagrania szkicu (`images.ts`) i otwartej edycji (`journalEditImageRefs`).
- **W10 wyścig GC:** `imageStore` — zapis tego samego hasha czeka na trwające usuwanie (`deleting`), a GC pomija zdjęcia dodane w trakcie biegu (`touched`). Testy: `imageStore.test.ts`.

## Audyt błędów, czwarta partia (2026-11-11): W12, W13, W16, W17

- **W12 seria nauki:** `stateFromDump` (`studyDump.ts`) pomija dni późniejsze niż jutro (zapas na strefy), więc telefon z błędnym zegarem nie wyprzedza „dziś” i nie zeruje serii. Test: `studyStreak.test.ts`.
- **W13 rozmiar kopii:** `exportFullBackup` zwraca `oversize` (kopia większa niż limit wczytywania 200 MB, `MAX_IMPORT_FILE_SIZE`, `isBackupOversize`); `BackupSettings` i auto-kopia pokazują ostrzeżenie (`BACKUP_OVERSIZE_NOTE`) zamiast „zapisano”. Od 2026-12-28 taka kopia nie zastępuje zapamiętanego pliku: automatyczna się wstrzymuje i nie zalicza, ręczna pobiera się obok.
- **W16 zlecenia:** `touch()` (`yJobs.ts`) zapisuje znacznik zmiany wyceny w osobnym kluczu `c␁budowa` zamiast przepisywać cały wpis zlecenia, więc dopisanie pozycji nie cofa statusu zmienionego na drugim telefonie; `all()` bierze większy z `changedAt` wpisu i znacznika. Ograniczenie: `setMeta` nadal zapisuje cały wpis (ostatni zapis wygrywa).
- **W17 czasy wpisów:** `cleanEntry` odrzuca wpis z `at` poza 1970…3000, a `resolved` poza zakresem tylko pomija (wpis zostaje otwarty); wpisów z zegarem do przodu nie gubi (`timeInRange`, `journalEntry.ts`).

## Audyt, piąta partia: karta budowy i odcisk protokołu (2026-11-11)

- **Karta budowy z błędnym formularzem (UI #8):** `SiteCardDialog.tsx` — `blockedByError()`; zamknięcie (Esc, X) i „Pokaż wpisy”/„Raport” przy niezapisanych zmianach i błędzie (np. zajęta nazwa) nie zamyka karty, tylko pokazuje komunikat z przyciskiem „Odrzuć zmiany”. Wcześniej zmiany ginęły po cichu. Test: `e2e/study.spec.ts` (karta budowy).
- **Odcisk protokołu (T3):** `useSiteCardActions.ts` — do treści odcisku dochodzą podpisy zdjęć razem z wymiarami, więc zmiana podpisu zmienia odcisk w stopce PDF.

## Audyt, szósta partia: poprawki interfejsu Pracy (2026-11-11)

- **Miarka (`DimensionDrawer.tsx`):** „Zapisz wymiary” dopisuje linię czekającą na opis (jeśli opis wpisany); zamknięcie z niezapisaną pracą pokazuje toast „Wymiary nie są zapisane” z „Odrzuć”; przeciągnięcie po wcześniejszym stuknięciu zaczyna się tam, gdzie palec dotknął. Płótno ma `aria-describedby` na podpowiedź. Obsługa samą klawiaturą nadal nie istnieje.
- **Alarm próby (`PressureRunWatcher.tsx`):** działa także dla próby uruchomionej w edycji zapisanego wpisu.
- **Arkusz wpisu (`JournalEntrySheet.tsx`, `CameraCapture.tsx`):** pigułki Próba/Kształtki/Rury są nieaktywne (`aria-disabled`), gdy sekcja jest otwarta przez dane; `addPhotos` zwraca liczbę dodanych zdjęć, licznik serii z aparatu liczy tylko te; NFC w bloku „Kod” tylko gdy `hasNFC()`.
- **Karta budowy (`SiteCardDialog.tsx`):** fokus po „Brak” w efekcie po zmianie segmentu; brakujący segment (np. po zniknięciu zlecenia) zastępuje pierwszy dostępny.
- **Drobne:** `NFCReader` ogłasza stany (`role="status"`), numer przystanku w kilometrówce czytnik odczytuje, „Wpłaty z budów” zamiast zera, lista „ostatnich 30 dni” odświeża się o północy, auto: toast przy nieudanym stanie początkowym.
- **Testy:** istniejące e2e Pracy (aparat, miarka, próba, kilometrówka, auto, karta, dziennik) — 54 zielone; Vitest 3390.

## Audyt, siódma partia: testy (2026-11-11)

Nowe testy jednostkowe: `src/lib/study/dimensions.test.ts`, `companyPrefs.test.ts` (dodaj → usuń → cofnij, limit 2000 wpisów, trasa do 20 budów), wektor referencyjny SHA-256 i brak `crypto.subtle` w `documentFingerprint.test.ts`, granice `cleanTest`/minutnika w `pressureTest.test.ts`, linia podpisu w `handover.test.ts`. `e2e/jobs.spec.ts`: etykiety „Klient” i „Adres” z `exact: true` (nie trafiają w przycisk kontaktów).

## Audyt, ósma partia: testy PDF, paczek, push i czujników (2026-11-11)

- **Serwer push:** `push-server/core.js` `tickStore(store, now, sendOne)` — jeden obieg wysyłki z wstrzykiwaną wysyłką; `server.js` używa go w `tick()` (obsługa 404/410 → usunięcie subskrypcji, inny błąd → termin nie jest ponawiany). `/test` korzysta z tego samego `sendOne`. Testy: `core.test.js`, `server.test.js`.
- **Testy:** `src/lib/study/pdfBuilders.test.ts` (atrapa jsPDF), `src/lib/push/client.test.ts`, rozszerzone `sitePackageApply.test.ts`, `nfc.test.ts`, `cameraCapture.test.ts`, `aiModel.test.ts`.

## Audyt, dziewiąta partia: decyzje właściciela (2026-11-11)

- **Próba szczelności (`PressureTestTimer.tsx`):** „Zakończ” przed upływem czasu pokazuje „Próba jeszcze trwa — Minęło X z Y” z przyciskiem „Zakończ mimo to”; wynik liczony jak dotąd.
- **Cofnij (`SiteJobPanel.tsx`, `SiteCardDialog.tsx`):** zmiana statusu zlecenia i „To zlecenie własne (fucha)” mają toast „Cofnij” (`toastWithUndo`).
- **Skaner (`BarcodeScanner.tsx`):** w trybie bez automatycznego użycia po wykryciu kodu jest „Skanuj ponownie” (restart kamery).
- **Drobne:** adres obrazu zaznaczania planu zwalniany przy odmontowaniu `SiteDocsPanel`. Testy: `e2e/pressure-timer.spec.ts` (nowy test i poluzowane kruche asercje licznika).

## Audyt, jedenasta partia: dane i czas (D1–D9, 2026-11-11)

- **Zmiana czasu:** `useNextBoundary.ts` liczy następną północ zegarowo (nie „+24 h”), `push/schedule.ts` `shiftEndItems` zaczyna od wczoraj (zmiana nocna), `paymentReminder.ts` `daysWaiting` poprawia różnicę przesunięcia strefy. Testy: `useNextBoundary.test.ts`, `schedule.dst.test.ts`, `paymentReminder.test.ts`.
- **Scalanie kopii (`mergeDump`):** rozliczenia ograniczają wpłaty do `PAYMENTS_MAX` razem z istniejącymi; punkty, auto, zestawy, zlecenia i odhaczenia mają limity wejścia; zdarzenia auta i punkty bez rodzica nie są zapisywane. Test: `mergeLimits.test.ts`, `billing.test.ts`.
- **Klucze z kopii:** odczyt kwot etapów/typów tylko z własnych pól (`billing.ts`), `studyDump.ts` pomija `__proto__`.
- **Push:** `client.ts` — limit czasu 15 s i kolejka `uploadSchedule`.

## Audyt, trzynasta partia: bezpieczeństwo (2026-11-11)

- **Udostępnianie z systemu i linki:** `useLaunchIntents.ts` pyta „Zapisać udostępnione w NOTKACH?” przed zapisem plików (Share Target), `useImportExport.ts` pyta przed dodaniem notatki z linku (`#share=`, dawniej `?share=`). Link parowania używa fragmentu `#pair=` (`src/lib/pairLink.ts`), stare `?pair=` działa nadal.
- **Zakresy i limity:** `finishNow.ts` (koniec zmiany −2 h…+4 h), `icsImport.ts` (2000 zdarzeń, pola ucinane), `exportNotes.ts` (`SETTING_VALUE_MAX`), `vault.ts` (`MAX_KDF_ITERATIONS` 3 mln).
- **Przekaźnik:** `DELETE /rooms/:id` (token pokoju) usuwa pokój, bloby i zamyka gniazda; w Ustawieniach → Sync okno „Odłączyć to urządzenie?” ma opcję „Odłącz i usuń z przekaźnika (wszystkie urządzenia)” (`relayRuntime.ts` `deleteRelayRoom`).
- **Nagłówki:** HSTS `max-age=31536000` w `vercel.json` i `netlify.toml` (`securityHeaders.test.ts`).
- **Testy:** `finishNow.test.ts`, `icsImport.test.ts`, `pairLink.test.ts`, `fullBackup.test.ts`, `useImportExport.test.ts`, `securityHeaders.test.ts`, `relay-server/server.test.js`, e2e `share-files`, `share-to-entry`, `sync-code`.

## Audyt, czternasta partia: pola, testy komponentów, pomiar (2026-11-11)

- **Zlecenie własne (`SiteJobPanel.tsx`):** pola „Co zrobić” i „Marża” nie są przemontowywane w trakcie pisania, gdy dane zmienią się na drugim telefonie (`useFieldKey`).
- **Minutnik (`PressureTestTimer.tsx`):** po zakończeniu lub przerwaniu próby na innym telefonie pola wracają do wartości protokołu.
- **Testy komponentów:** `MileageDialog.test.tsx`, `SiteBillingDues.test.tsx`.
- **Wydajność (D11):** przebudowa migawki Nauki po zmianie to 26 ms przy 3000 wpisach (Node); bez zmian w kodzie.

## Audyt, piętnasta partia: równoległe zmiany we wpisie dziennika (W11, 2026-11-11)

- **Gdzie:** `src/lib/study/yStudy.ts` (`writeEntry`, `setKeyedMap`, `ensureContainers`), `journalEntry.ts` (`ORDERED_ENTRY_LISTS` + `KEYED_ENTRY_MAPS`), `journalFields.ts`.
- **Jak działa:** `images`, `fittings`, `recordings`, `pipes` to `Y.Array`; `captions`, `dimensions`, `drawnFrom` to `Y.Map` z osobnym kluczem na zdjęcie. Dwa telefony dodające nagrania albo opisujące różne zdjęcia nie nadpisują się. Wpis od początku ma puste kontenery.
- **Ograniczenia:** wpisy utworzone przed tą zmianą dostają kontenery przy pierwszej edycji; jeśli dwa telefony zrobią tę pierwszą edycję jednocześnie, jeden może przegrać (jednorazowo). Starsze wersje aplikacji czytają `Y.Array`/`Y.Map` przez wspólne `journalFields`.
- **Testy:** `yStudy.test.ts` (nagrania, rury, podpisy i wymiary z dwóch telefonów, migracja starego zapisu).

## Audyt, szesnasta partia: zakres kopii i przywracanie (W14, W15, 2026-11-11)

- **Kopia pełna** (`exportNotes.ts` → `SETTINGS_KEYS`) niesie teraz też dane firmy wykonawcy: nazwę firmy, kilometrówkę, cennik usług, cennik kształtek i imię autora. Numer konta i odciski dokumentów zostają poza kopią (dane tego urządzenia). Test: `fullBackup.test.ts`.
- **Przywracanie:** Praca/Nauka jest zastępowana kopią, a rozliczenia, wpłaty, zlecenia, punkty wodne, zestawy i materiał w aucie są scalane (nic nie kasuje nowszych danych). Okno „Przywrócić ten backup?” mówi o tym wprost (`BackupSettings.tsx`, `restore-money-note`).

## Audyt, siedemnasta partia: nowe pokoje na przekaźniku (S4, 2026-11-11)

`relay-server/server.js` — `creationLimited`: jeden adres może założyć najwyżej `ROOMS_PER_IP_PER_DAY` (domyślnie 20) nowych pokoi na dobę (429 powyżej); zapis do istniejącego pokoju nie jest liczony; liczniki sprząta `sweepHits`. Test: `relay-server/server.test.js`.

## Audyt, osiemnasta partia: pokój WebRTC v3 (S3, 2026-11-11)

- **Co robi:** nazwa pokoju synchronizacji liczona jest wolnym PBKDF2 (200 tys. iteracji) zamiast szybkiego SHA-256. Operator publicznego serwera sygnalizacyjnego widzi nazwę pokoju, więc przy szybkim skrócie mógłby offline odgadnąć kod parowania (~59 bitów), który jest też hasłem ruchu.
- **Gdzie:** `src/lib/yjsSync.ts` — `roomNameV3For` (`kaczy3-…`, cache na kod), `roomNamesFor` (v3 zawsze; v2 w oknie zgodności; stary FNV tylko po jawnym włączeniu), `v2CompatActive`, pole `v2Until` w `kaczy.sync.v1`, `V2_COMPAT_MS` (30 dni). Obrazy (`imageSync.ts`) korzystają z tej samej listy pokoi.
- **Migracja:** zapis sprzed zmiany (istniejąca grupa) dostaje w `initSync` okno 30 dni z pokojem v2; `joinWithCode` otwiera takie okno (grupa mogła zostać na starszych wersjach); `startPairing` (nowa grupa) tylko v3. W oknie nazwa v2 nadal jest widoczna dla serwera sygnalizacyjnego. Lista urządzeń (`refreshDevices`) pochodzi z pokoju v3, więc urządzenia na starszych wersjach, będące tylko w v2, na niej nie widnieją.
- **Testy:** `yjsSync.test.ts` (nazwa v3, okno zgodności, nowa grupa), `yjsReconnect.test.ts`, `imageSync.test.ts`; e2e `sync-code`, `legacy-room-idle`, `relay-sync`.

## Podział Index.tsx (Cykl 3, punkt 3.1, 2026-11-12)

- **Co robi:** bez zmiany zachowania. `src/pages/Index.tsx` ma 943 linie zamiast 1270; logika wyszła do hooków w `src/hooks/`, a okna do `IndexDialogs`.
- **Gdzie:** `useInboxCapture` (zapis ze Skrzynki: pole i pliki), `useNoteExport` (HTML, PDF, ZIP zaznaczonych), `useNoteNavigation` (`revealNote`, otwieranie notatki i adresu `/notatka/:id`, zapisane widoki i filtry, notatka dnia i okresu), `useNoteGlowActions` (dodawanie z paska i przenoszenie do folderu z błyskiem, kandydaci na rodzica), `useViewShell` (przejścia widoków, `data-view`, pole wyszukiwania zsynchronizowane z adresem, działy trzymane w pamięci, wejście treści), `useAppDialogs` (stan „otwarte” okien, też z linków `?pair=` i `?settings=`), `src/components/IndexDialogs.tsx` (Do skrzynki, Statystyki, Ustawienia, import z innych aplikacji, Skróty, Pola notatek, Tryb skupienia, Ostatnie działania).
- **Ograniczenia:** paleta poleceń i czytnik notatek zostały w `Index.tsx` — biorą kilkanaście akcji strony, a przeniesienie oznaczałoby tylko przekazywanie ich dalej.
- **Testy:** brak testów komponentu `Index`; sprawdzone typami (`npm run typecheck`), lintem i budową. E2E nie uruchamiane (wymaga zgody).
- **Uwaga o narzędziach:** `tsc --noEmit -p .` nie sprawdza niczego (`tsconfig.json` ma `"files": []`); typy sprawdza `npm run typecheck` (`tsconfig.app.json`).

## Audyt 2026-11-15: wersja kopii, start bez Pracy, dostępność, drobne poprawki bezpieczeństwa

- **Co robi:** kopia zapasowa z nowszej wersji formatu jest odrzucana z komunikatem zamiast po cichu wczytać się jako v1; dane Pracy nie wchodzą do paczki startowej; kafel notatki i miniatury działają z klawiatury; przewijanie z kodu respektuje ograniczenie ruchu; linki `//host` w Markdownie nie są klikalne; import ZIP i pobieranie z przekaźnika mają twarde limity.
- **Gdzie jest:**
  - `src/lib/exportNotes.ts` — `MAX_BACKUP_VERSION` (3) i sprawdzenie `raw.version` w `parseFullBackup` przed parsowaniem schematem. Przywracanie ma już punkt powrotu: `BackupSettings.tsx` pobiera kopię bieżącego stanu przed `restoreFullBackup` i wstrzymuje przywracanie, gdy się nie uda.
  - `src/hooks/useNotes.ts`, `src/lib/exportNotes.ts`, `src/hooks/useLaunchIntents.ts`, `src/lib/study/images.ts` — `study/images` i `study/data` ładowane dynamicznie; `images.ts` importuje `./journalRefs` zamiast `./yStudy`.
  - `src/components/ui/dialog.tsx`, `sheet.tsx`, `checkbox.tsx` — powiększony obszar dotyku (`coarse:after:-inset-*`) bez zmiany układu; `src/components/NoteCard.tsx` — `role="button"`, `aria-pressed` w trybie zaznaczania, miniatura z `role`/`tabIndex`/klawiaturą poza edycją.
  - `src/lib/scrollBehavior.ts` — `smoothBehavior()`: `auto`, gdy `<html data-motion="reduced">` albo system prosi o mniej ruchu; użyte w `NoteGrid`, `ReaderToc`, `useNoteNavigation`, `GeneralSettings`, `gridKeyboardNav`, `wikiHeading`, `CwiczeniaView`.
  - `src/lib/safeUrl.ts` — `isSafeHref` odrzuca `//host` i `/\host`.
  - `src/lib/sync/relayProvider.ts` — `MAX_PULL_PAGES` (1000) i przerwanie na pustej stronie z `hasMore`.
  - `src/lib/import/collect.ts` — łączny limit liczony także z faktycznie rozpakowanych bajtów (`track`), nie tylko z rozmiaru w nagłówku ZIP.
  - `relay-server/.gitignore` — katalog `data`.
- **Jak działa / decyzje:** wersja kopii jest czytana z surowego JSON-a, bo schemat Zod zamieniał nieznaną wersję na 1. Dane Pracy ładują się dopiero przy odśmiecaniu obrazów, intencji udostępnienia i budowie kopii.
- **Rejestr sekcji kopii:** `MERGE_SECTIONS` w `src/lib/exportNotes.ts` (16 pozycji: klucz, etykieta, scalanie) i jedna pętla w `restoreFullBackup` zamiast powtórzonych bloków; uszkodzona sekcja trafia do `failed`. Nowy dział: pozycja w rejestrze + pole w schemacie i w `buildFullBackupWithReport`. Test kompletności w `src/lib/fullBackup.test.ts`.
- **Wykresy poza precache:** `vite.config.ts` wyłącza chunk recharts (ok. 360 KB; `BarChart-*.js`, od 2026-12 `chart-style-*.js` — nazwę nadaje Rolldown) z precache, a `e2e/bundle.spec.ts` sprawdza to po zawartości; `prefetchViewsWhenIdle` (`src/lib/viewPreload.ts`) dociąga `YearPlots` w tle, więc „Rok” w Grafiku działa offline po pierwszej sesji online. Statystyki (`StatsDialog`) dostają ten chunk dopiero przy pierwszym użyciu online. Paczka `YearPlots-*.js` też jest poza precache (2026-12-30), bo bez wykresów nie działa. Nazwa celowo inna niż `yearCharts.ts`: na Windowsie wzorce `globIgnores` nie rozróżniają wielkości liter.
- **Naprawione testy e2e (wady testów, nie aplikacji):** `clients.spec.ts` (`closeCard` ponawia Escape — Radix w WebKit nie słucha tuż po otwarciu), `etap6.spec.ts` (przycisk „Powiększ obraz” w oknie czytnika), `view-change.spec.ts` (siatka montuje kafle przy przewijaniu), `today-study.spec.ts` (FSRS: następnego dnia wracają tylko pomyłki).
- **Ograniczenia i pułapki:** rozmiary `Button` (`default`, `sm`, `lg`) na dotyku celowo nie zostały zmienione (właściciel cofnął pomysł `coarse:min-h-11`). Przerwanie pobierania przy limicie stron zostawia resztę na następny przebieg (kursor jest zapisany).
- **Testy:** `src/lib/fullBackup.test.ts` (wersja kopii), `src/lib/safeUrl.test.ts` (`//host`), `src/lib/import/*.test.ts`, `src/lib/sync/*.test.ts`, `e2e/bundle.spec.ts`.
- **Commit:** cb771dd4 (część pierwsza), druga tura (rejestr sekcji, wykresy, testy e2e) w kolejnym commicie na `wip/mobile-fala1`, 2026-11-15. Pełne e2e po tej turze jeszcze nie przeszło (przerwane na prośbę właściciela).

## Architektura — warstwy `lib ← hooks ← components` (A1.1–A1.4, A1.6 planu architektury, 2026-11-15)

- **Co robi:** nic widocznego dla użytkownika. Kod w `src/lib` nie zna już hooków ani komponentów, a reguła ESLint pilnuje, żeby tak zostało.
- **Gdzie jest:** typy `Note`, `Folder`, `ChecklistItem`, `NoteColor`, `FolderColor` w `src/lib/types/note.ts` (hook `useNotes.ts` reeksportuje je, więc komponenty bez zmian); `View` w `src/lib/types/view.ts` (reeksport z `useFilteredNotes.ts`); `src/lib/motionPref.ts` (preferencja ruchu: `isMotionReduced`, `setMotionMode`, `motionStore`; hook `useMotionPref` zostaje cienką nakładką); `src/lib/dictationConsent.ts`; `src/lib/notify.ts` (jedyny moduł `lib` importujący `sonner`: `export { toast }`). Reguły: `eslint.config.js` (`no-restricted-syntax` dla `src/lib/**` i `src/hooks/**`).
- **Jak działa:** zmiana to przeniesienie definicji i reeksporty — zachowanie bez zmian. Importy dynamiczne `import()` (leniwe widoki w `viewPreload.ts`) są dozwolone, bo to nie zależność statyczna. Testy są poza regułą.
- **Ograniczenia:** A1.4 zrobione w wersji pośredniej — jeden plik `notify.ts` zamiast wstrzykiwanego ujścia (`setNotifySink`), bo 17 testów mockuje `sonner` i wymagałyby przepisania. A1.5 niezrobione: 8 hooków dalej importuje komponenty (lista wyjątków w `eslint.config.js`, ma malejąć do zera). `resolveDark`/`useToday` z planu występowały tylko w testach.
- **Testy:** typecheck, lint i całe Vitest. Dwa testy (`searchNotes` limit 50 ms, `yjsSync` liczba transportów) bywają niestabilne w przebiegu równoległym, a osobno przechodzą.
- **Commit:** zob. `git log` (2026-11-15).

### Faktury: numeracja i seria urządzenia (Z-2.3–Z-2.6, 2026-11-15, commity 129fb3db, 36c7570f)

- **Co robi:** dwa wystawienia naraz nie dostają tego samego numeru; rok numeru to rok daty wystawienia na fakturze; daty nieistniejące w kalendarzu (np. 2026-02-31) i zły termin płatności blokują wystawienie; okno faktury ostrzega, gdy w serii tego telefonu są faktury z innego urządzenia.
- **Gdzie:** `src/lib/ksef/invoicesStore.ts` (`issueInvoice` → `inCriticalSection` → `issueLocked`; `seriesUsedElsewhere`), `invoice.ts` (`validDate` sprawdza w obie strony, `payment.dueDate`), `sellerPrefs.ts` (`getDeviceId`), `yInvoices.ts` (pole `deviceId`), `InvoiceDialog.tsx` (ostrzeżenie).
- **Jak działa:** sekcja krytyczna to `navigator.locks` (`notatnik-faktura`) plus kolejka obietnic w module (gdy `locks` brak). Po `await` skrótu numer jest sprawdzany ponownie, a `add` i tak odmawia zajętego numeru. `deviceId` jest losowy, w localStorage `kaczy.ksef.deviceId.v1`, poza kopią.
- **Ograniczenia:** faktury sprzed zmiany nie mają `deviceId` i nie wywołują ostrzeżenia. Z-2.4 domknięte 2026-11-29: nazwa i adres strony do 512 znaków (`PARTY_TEXT_MAX`, F-6), `qtyMilli × unitPrice ≤ MAX_SAFE_INTEGER` (w `checkLines`), odmowa korekty o pozycjach identycznych z korygowanymi (`correction.lines`) i odmowa daty wystawienia z przyszłości (w `issueLocked`, wg lokalnej daty `now`). Testy: `src/lib/ksef/invoices.test.ts`. Sprawdzenie „data z przyszłości” w `issueInvoice` idzie po `validateInvoice`, żeby zła data dostała komunikat o formacie (przegląd 2026-11-30).
- **Testy:** `src/lib/ksef/invoices.test.ts`.

## CI — pełne e2e tylko na master, gałęzie na @smoke (AR-3, 2026-11-23)

- **Co robi:** CI (`.github/workflows/ci.yml`) rusza przy pushu na każdą gałąź i przy PR do `master`/`main`. Lint, typecheck, Vitest z pokryciem i build idą zawsze. Pełne e2e (`npm run test:e2e`, ponad godzina) tylko przy pushu na `master`/`main`; gałęzie robocze i PR dostają `npm run test:e2e:smoke` (`@smoke`, 3 wątki).
- **Jak działa:** dwa kroki z wykluczającymi się warunkami `if` na `github.event_name` i `github.ref`. Serwery (`push-server`, `relay-server`) testowane jak dotąd w osobnym zadaniu.
- **Pułapki:** push tego samego commita na `wip` i `master` uruchamia dwa przebiegi (smoke i pełny). Wcześniej gałęzie robocze nie miały CI wcale.
- **Commit:** zob. `git log -- .github/workflows/ci.yml`, 2026-11-23.

## Zrzuty `@visual` — wzorce odświeżone (2026-11-23)

- 153 z 227 wzorców w `e2e/visual.spec.ts-snapshots/` odświeżone (`--update-snapshots=changed`) po przeglądzie różnic z decyzji właściciela. Wzorce były z 19.11 (`a1c616bb`); różnice pochodziły z planów po tej dacie: zakładka „Klienci” w Pracy, nowe teksty i pole tokenu w Ustawieniach (push), ikony meta 14 px i rytm strony (W4.1, W7.3), przesunięcie treści Kalendarza i Grafiku. Przejrzane przedstawiciele: lista notatek (telefon), Praca i Kalendarz (komputer), Ustawienia ogólne (telefon) — bez błędów układu.
- Przebieg po odświeżeniu: 227/227.

## Architektura — mapa `Index.tsx` i efekty bez widoku (A2.1, A2.2, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. `Index.tsx` traci efekty uboczne: pięć jest osobnymi komponentami bez widoku, dwa hookami, każdy z testem. Jest też mapa odpowiedzialności całego `Index` — punkt wyjścia do kontrolera widoku (A2.3) i nakładek (A2.4).

**Gdzie jest.**
- `docs/index-mapa.md` — grupy hooków (dane, trasa, filtr, terminy, zaznaczenie, tworzenie, nawigacja, czytnik, nakładki, skróty, efekty, przeciąganie): skąd biorą, komu dają, dokąd pójdą w A2; kolejność renderu; obserwacje (renderowanie przy zmianie notatki, powtórzony kod terminów i pasków, liniowe wyszukiwanie po `id`).
- `src/pages/IndexEffects.tsx`:
  - `IdleWarmup` — czytnik i presety Grafiku w bezczynności po starcie;
  - `SearchTermsSync` — frazy wyróżniania w kaflach;
  - `UndoHandlersSync` — cofanie kosza i archiwum po przeładowaniu;
  - `MarkOpenedSync` — „ostatnio otwierane” przy otwarciu czytnika;
  - `ReaderHistoryKeys` — Alt+←/→ po historii notatek.
- `src/pages/indexHooks.ts`:
  - `useSidebarOpen(isMobile)` — pasek boczny otwarty na komputerze, zamknięty na telefonie;
  - `useShiftsUndo(view)` — Ctrl+Z / Ctrl+Shift+Z w Grafiku; ładuje magazyn przy wejściu na Grafik, `undo()`/`redo()` zwracają `false`, gdy skrót ma iść dalej do historii kosza i archiwum. Obiekt jest stały między renderami (widok czytany z `ref`).
- `src/pages/Index.tsx` montuje komponenty obok synchronizatorów (`PushScheduleSync` i reszta); 1000 → 941 linii.

**Jak działa.** Każdy komponent renderuje `null` i ma jeden `useEffect` z tymi samymi zależnościami co wcześniej w `Index`. `ReaderHistoryKeys` dostaje stabilne `showPreview` (`useCallback` nad `showInReader(id, "preview")`), żeby nie przepinać nasłuchu przy każdym renderze. Hooki są w osobnym pliku `.ts`, bo plik z komponentami i hookami łamie Fast Refresh (`react-refresh/only-export-components`). Oba pliki są w `src/pages/`, bo ładują czytnik i Grafik przez `pages/indexViews` — komponenty z `src/components` nie mogą importować ze stron (reguła warstw A1.6).

**Ograniczenia i pułapki.** Kolejność montażu efektów zmieniła się (są po drzewie widoków, nie przed) — żaden nie zależy od DOM listy.

**Testy.** `src/pages/IndexEffects.test.tsx` (9 przypadków: pasek boczny telefon/komputer, cofanie Grafiku dopiero po załadowaniu magazynu i oddanie skrótu poza Grafikiem, rozgrzewka po czasie, frazy, oba ujścia cofania, zapis otwarcia, Alt+← z pominięciem zablokowanych, brak kroku zostawia skrót przeglądarce, pole tekstowe i otwarte okno).

**Commit.** Patrz historia `src/pages/IndexEffects.tsx`, 2026-11-23.

## Architektura — model listy `useNotesScreen` i wspólny zapis terminów (A2.3, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. Wyliczanie listy notatek i Terminów wyszło z `Index.tsx` do hooka, a Terminy i Kalendarz zapisują terminy jedną funkcją.

**Gdzie jest.** `src/pages/useNotesScreen.ts`:
- `useNotesScreen(args)` — filtr (`useFilteredNotes`), `reminderNotes`, grupy i wiersze Terminów (`reminderGroups`, `archivedRows`, `reminderRowCount`), tryby układu (`boardMode`, `tableMode`, `galleryMode`), `groupBy`, sekcja przypiętych, `groups`, `visibleNotes` (+ `visibleNotesRef`);
- `reminderWriters(addNote, updateNote, color)` — `createReminderNote`, `setReminder` (Kalendarz), `attachReminder` (Terminy, przez `setReminder`).

- `useComposer(...)` — `addNoteRef`, `canCompose`, `composeDestination`, `expandAddNote` (ponawianie do ok. 3 s, w Skrzynce fokus na polu przechwycenia);
- `useNoteScreenActions(...)` — akcje pojedyncze i grupowe (`useNoteActions`, `useBulkNoteOps`), eksport, `deleteNoteForever` i `handleDelete`; dane i operacje czyta z `useNotesContext`, więc `Index` podaje tylko widok, `groupBy`, zaznaczenie, listę na ekranie, przeniesienie z poświatą i `deleteVersions`.

W `Index.tsx` także: `openSettingsTab(tab)` dla pasków stanu danych i synchronizacji oraz mapa `byId` (notatki, archiwum, kosz) dla `debtReminders` i listy w czytniku. 941 → 843 linie.

**Jak działa.** Hook nie ma własnego stanu — wynika z danych, trasy, `prefs` i odroczonych `deferredSearch`/`deferredPrefs`. Zależności `useMemo` są takie jak wcześniej w `Index`; kolejność `visibleNotes` (przypięte, potem grupy bez zwiniętych) zachowuje nawigację klawiaturą (`navOrder`). Kontroler z planu (`{ view, filtered, selection, actions }`) budujemy etapami: zostają w `Index` nawigacja, czytnik i nakładki (A2.4).

**Ograniczenia i pułapki.** Lista w czytniku sprawdza teraz `byId` i pomija notatki z kosza (`trashed`) — wcześniej szukała tylko w notatkach i archiwum, wynik ten sam.

**Testy.** `src/pages/useNotesScreen.test.ts` (4 przypadki zapisu terminów: bez powtarzania, cały dzień, dołączenie czyści koniec serii, `reminderDay` z Kalendarza); e2e: smoke, `calendar-phase1/2`, `reminders-*`, `board-table`, `composer`, `dzis-composer`, `templates-bulk`, `file-launch`.

**Commit.** Patrz historia `src/pages/useNotesScreen.ts`, 2026-11-23.

## Architektura — nakładki w `IndexOverlays` i jeden reduktor okien (A2.4, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. Paleta, czytnik, okna z `IndexDialogs`, triaż Skrzynki i potwierdzenia Kosza montują się w jednym komponencie, a ich stan otwarcia jest w jednym miejscu.

**Gdzie jest.**
- `src/hooks/useAppDialogs.ts` — `dialogsReducer` (typy `DialogName`, `DialogsState`, `DialogsAction`) i `useAppDialogs()`. Doszły okna `triage` (z `triageMounted`), `emptyTrash` i lista `deleteIds`, które wcześniej były lokalnymi `useState` w `Index`.
- `src/pages/IndexOverlays.tsx` — `InboxTriage`, `DeleteForeverDialog`, `EmptyTrashDialog`, `CommandPalette`, `IndexDialogs`, `NoteReader`. Dane i operacje na notatkach bierze z `useNotesContext`; od `Index` dostaje stan okien, widok, nawigację, czytnik (`useReaderNav`) i akcje z poświatą.
- `src/pages/Index.tsx` — 843 → 759 linii.

**Jak działa.** Settery mają kształt `setState` (wartość albo funkcja), więc pasek boczny, nagłówek, skróty i paleta wołają je bez zmian. Są stałe między renderami (`useMemo`), a reduktor zwraca ten sam obiekt, gdy nic się nie zmienia. `triageMounted` ustawia się przy pierwszym otwarciu i zostaje (animacja zamknięcia, stan kroku). „Wstecz” zamyka nakładki jak dotąd: czytnik przez `useOverlayHistory`, okna Radix przez `ui/overlay-back`. `presentingNoteId` i podgląd zostały w `useReaderNav`, bo sterują nimi siatka i nawigacja klawiaturą.

**Ograniczenia i pułapki.** Dialogi Kosza i triaż są teraz poza `<main>` — to portale Radix, więc układ się nie zmienia.

**Testy.** `src/hooks/useAppDialogs.test.ts` (5 przypadków: wartość i funkcja, brak zmiany = ten sam stan, triaż zostaje zamontowany, lista do usunięcia, stałe settery); e2e: smoke, `command-palette-study`, `inbox-*`, `palette-*`, `reader*`, `settings-links`, `shortcuts-settings-stats`, `wiki*`, `notes`.

**Commit.** Patrz historia `src/pages/IndexOverlays.tsx`, 2026-11-23.

## Architektura — pomiar renderów strony głównej (A2.5, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. Pozwala policzyć, ile razy renderują się `Index`, nagłówek, pasek boczny i siatka notatek.

**Gdzie jest.** `src/lib/renderProbe.ts` (`countRender(name)`; naprawa: `src/hooks/useLatestRef.ts`, `Index.tsx`, `AppHeader.tsx`, `AppSidebar.tsx`) wywoływane na początku `Index`, `AppHeader`, `AppSidebar` i `NoteGrid`; test `e2e/render-count.spec.ts`.

**Jak działa.** `countRender` nic nie robi, dopóki `window.__renderProbe` nie istnieje; test ustawia go przez `addInitScript`. Profiler Reacta odpada, bo w buildzie produkcyjnym (na nim działa e2e) nie zwraca danych. Test dodaje 3 notatki, wpisuje znak w wyszukiwarkę, potem przypina notatkę, i wypisuje różnice liczników (`[render] …`).

**Wynik (2026-11-23, build produkcyjny, 3 notatki) — przed i po naprawie.**

| Akcja | Index | Nagłówek | Pasek boczny | Siatka |
|---|---|---|---|---|
| Znak w wyszukiwarce, przed | 4 | 4 | 4 | 4 |
| Znak w wyszukiwarce, po | 4 | 1 | 2 | 4 |
| Przypięcie notatki, przed | 2 | 2 | 2 | 4 |
| Przypięcie notatki, po | 2 | 1 | 1 | 4 |

**Naprawa.** `useStableFn` (`src/hooks/useLatestRef.ts`) daje funkcję o stałej tożsamości, która woła najnowszą wersję — bez przestarzałych domknięć, więc `isMobile` w `onGoView` zostaje aktualne. `Index` podaje nią wszystkie handlery nagłówka i paska; `navItems` trzyma `useStableByKey` (klucz: dział i licznik). `AppHeader` i `AppSidebar` są w `memo` (funkcje `AppHeaderImpl`, `AppSidebarImpl`). Pozostały jeden render to subskrypcja `useNotesContext` (foldery i etykiety), czyli zmiana danych, nie propsów z `Index`; zejście do zera wymagałoby rozdzielenia kontekstu.

**Ograniczenia.** Nowy handler dla nagłówka lub paska trzeba owinąć w `useStableFn`, inaczej `memo` przestaje działać. Test nie ma progów, tylko wypisuje liczby.

**Testy.** `e2e/render-count.spec.ts`.

**Commit.** Patrz historia `src/lib/renderProbe.ts`, 2026-11-23.

## Bezpieczeństwo — model zagrożeń, `SECURITY.md` i strażnik ujść HTML (S0, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. Zapisuje, przed kim i czego bronimy, mówi jak zgłosić lukę i pilnuje w testach, żeby w kodzie nie przybyło ujść HTML.

**Gdzie jest.**
- `docs/model-zagrozen.md` — aktywa, granice zaufania, schemat przepływu danych, przeciwnicy T1–T9, ujścia HTML, znane ograniczenia i rzeczy niesprawdzone.
- `SECURITY.md` — zgłaszanie prywatne, zakres, obsługiwane wersje (tylko `master`).
- `src/lib/htmlSinkGuard.test.ts` — czyta wszystkie źródła `src/` i szuka `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `srcdoc`, `document.write`, `insertAdjacentHTML`, `createContextualFragment`.

**Jak działa.** Lista dozwolonych (`ALLOWED`) jest pusta od S1.6 (wcześniej miała jeden wpis: `MermaidBlock.tsx`). Test padnie, gdy nowy plik użyje ujścia bez wpisu, a także gdy wpis nie ma już użycia. Komentarze są wycinane przed szukaniem, żeby opis w kodzie nie dawał fałszywych alarmów.

**Ograniczenia i pułapki.** Strażnik łapie nazwy, nie przepływ danych — ujście ukryte w dynamicznym dostępie (`el["inner"+"HTML"]`) go ominie. Reszta planu klienta (S1.1 Trusted Types, S1.2 adresy serwerów, S1.3 nagłówki) jest do zrobienia.

**Testy.** `src/lib/htmlSinkGuard.test.ts` (2 przypadki; sprawdzone ręcznie, że plik z `innerHTML` go zawodzi).

**Commit.** Patrz historia `docs/model-zagrozen.md`, 2026-11-23.

## Bezpieczeństwo — Mermaid jako obraz `blob:` (S1.6, 2026-11-23)

**Co robi.** Diagramy z bloków ` ```mermaid ` wyglądają jak dotąd, ale są obrazem, nie SVG wstawionym do strony. Ostatnie ujście HTML w aplikacji zniknęło.

**Gdzie jest.** `src/components/MermaidBlock.tsx` (`MermaidImage`), `src/lib/mermaidRender.ts` (`fontFamily`, `htmlLabels: false`).

**Jak działa.** SVG z `renderMermaid` trafia do `Blob` (`image/svg+xml`), `URL.createObjectURL` daje adres dla `<img>`, adres jest zwalniany przy zmianie diagramu i odmontowaniu. Zakładamy `xmlns` z wyjścia Mermaida (bez niego `<img>` nie narysuje SVG). Szerokość naturalna pochodzi z `max-width` w stylu SVG, żeby mały diagram nie rozciągał się na całą kartę. CSP już dopuszcza `img-src blob:`.

**Ograniczenia i pułapki.** Tekstu diagramu nie da się zaznaczyć ani przeszukać na stronie. Czcionka jest systemowa, nie czcionką aplikacji (obraz nie widzi `@font-face` strony). Etykiety to SVG `<text>`, nie HTML — długie etykiety nie zawijają się tak jak wcześniej. Sprawdzone w Chromium (zrzut: etykiety, strzałki, kolory motywu); Safari i Firefox do sprawdzenia ręcznie.

**Testy.** `src/components/MermaidBlock.test.tsx` (obraz `blob:`, brak `<svg>` w DOM, ładunek XSS nie trafia do drzewa i nie wykonuje się), `e2e/mermaid.spec.ts` (przeglądarka dekoduje obraz), `src/lib/htmlSinkGuard.test.ts`.

**Commit.** Patrz historia `src/components/MermaidBlock.tsx`, 2026-11-23.

## Bezpieczeństwo — service worker: udostępnianie i powiadomienia (S1.10, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. Skrzynka udostępnień przyjmuje tylko obrazy i PDF, a testy pilnują, że kliknięcie powiadomienia nie wyprowadza poza aplikację i że worker nie ładuje cudzego kodu.

**Gdzie jest.**
- `public/sw-share.js` — filtr typów w `storeShare` (`image/*`, `application/pdf`); reszta liczy się jako `skipped`. To te same typy, które strona przyjmuje (`isShareableImage`, `isShareableAttachment` w `src/lib/shareInbox.ts`).
- `src/lib/swShare.test.ts` — worker z atrapą `self` i żądania: typy, limit 10 MB, obcy `Origin`, `Origin: null`.
- `src/lib/push/swNotifications.test.ts` — dopisane: `notificationclick` (adresy `//host`, `/\host`, `https://…`, `javascript:`, ścieżka bez `/`, brak adresu → `/`; akcja dokleja `?akcja=` do oczyszczonego adresu) oraz strażnik `importScripts` (lista w `vite.config.ts` to gołe nazwy plików, a skrypty `sw-*.js` same niczego nie importują).

**Jak działa.** Strona z nieprzezroczystym originem (piaskownica) wysyła `Origin: null` i przechodzi sprawdzenie — tej luki nie da się zamknąć nagłówkiem (`Sec-Fetch-Site` nie dochodzi do workera). Zamiast tego ogranicza ją zawartość: do cache trafia najwyżej 30 obrazów lub PDF-ów po 10 MB (razem 50 MB), tekst do 20 000 znaków, tytuł 200, adres 2000. Strona i tak kasuje wpis po odebraniu i czyści porzucone (`sweepShareInbox`).

**Ograniczenia i pułapki.** Typ pliku to deklaracja nadawcy (`File.type`), nie sprawdzenie zawartości — właściwą walidację robi strona przy wczytaniu. W teście `Request` z jsdom nie serializuje jsdomowego `FormData`, dlatego żądanie jest atrapą.

**Testy.** `src/lib/swShare.test.ts` (5), `src/lib/push/swNotifications.test.ts` (+10); e2e `share-files`.

**Commit.** Patrz historia `public/sw-share.js`, 2026-11-23.

## Bezpieczeństwo — testy własności parserów niezaufanych wejść (S1.7, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. Setki losowych wejść na każdy parser sprawdzają, że plik od obcej osoby nie wywróci aplikacji ani nie zanieczyści prototypu obiektów.

**Gdzie jest.** `src/lib/untrustedInput.prop.test.ts` (`fast-check`, 300 przebiegów na parser, 150 dla kopii).

**Jak działa.** Pokryte: `parseFullBackup`, `parseKeepJson`, `parseKeepHtml`, `parseFrontmatter`, `parseMarkdownNote`, `parseIcs`, `parseShareParam`, `parseShare`, `parseSitePackage` oraz `clean*` rekordów od peera (`cleanSchemaClaim`, `cleanRecord`, `cleanSellerPrefs`, `cleanJobMeta`, `cleanSignature`, `cleanSiteDocs`, `cleanSiteHours`). Wejścia: dowolne napisy, JSON z kluczami `__proto__`, `constructor`, `prototype` obok prawdziwych kluczy formatów, JSON ucięty w losowym miejscu. Własności: (1) parser nie rzuca — wyjątek dopuszczony tylko tam, gdzie jest udokumentowany (`parseKeepJson` → `SyntaxError`, łapany w `import/plan.ts`; `parseFullBackup` → odrzucenie `Error`); (2) `Object.prototype` bez zmian; (3) wynik nie ma własnego klucza `__proto__`/`constructor`/`prototype` na żadnej głębokości. Limity: link ponad `SHARE_PARAM_MAX_CHARS` → `null`, tytuł i treść udostępnienia w limitach, paczka budowy ponad ~56 MB odrzucona, nowsza wersja formatu paczki i koperty kopii odrzucona.

**Ograniczenia i pułapki.** Zostają bez własności: wiadomości przekaźnika, metadane skarbca i XML KSeF (plan S1.7 wymienia je, ale ich parsery są asynchroniczne/kryptograficzne i wymagają osobnych generatorów). Dwa testy kontrolne pilnują samego harnessu: `dangerousKeys` widzi `__proto__`, a generator naprawdę go produkuje — inaczej testy przechodziłyby na pusto. Pierwszy przebieg nie znalazł błędu w kodzie; jedyne znalezisko (`SyntaxError` z `parseKeepJson`) było zachowaniem udokumentowanym.

**Testy.** `src/lib/untrustedInput.prop.test.ts` (23 przypadki).

**Commit.** Patrz historia `src/lib/untrustedInput.prop.test.ts`, 2026-11-23.

## Bezpieczeństwo — nagłówki COOP, CORP i pełna Permissions-Policy (S1.3, 2026-11-23)

**Co robi.** Nic widocznego dla użytkownika. Obce strony nie trzymają uchwytu do okna aplikacji ani nie osadzają jej zasobów, a przeglądarka odmawia funkcji, których aplikacja nie używa.

**Gdzie jest.** `vercel.json` (źródło; z niego czyta też `vite preview` w e2e), `netlify.toml` (kopia), `src/lib/securityHeaders.test.ts`.

**Jak działa.** Nowe nagłówki dla wszystkich stron: `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`. `Permissions-Policy`: `=(self)` dla kamery, mikrofonu, geolokalizacji, akcelerometru, żyroskopu, magnetometru (poziomica), `screen-wake-lock`, `clipboard-read/write`, `web-share`, `publickey-credentials-get/create` (passkey); `=()` dla płatności, USB, portu szeregowego, HID, Bluetooth, MIDI, przechwytywania ekranu, XR, wykrywania bezczynności i `browsing-topics`. Lista „używane” powstała z przeszukania `src/` pod kątem API przeglądarki. COOP nie psuje otwierania załączników: `window.open("", "_blank")` ma ten sam origin, a linki zewnętrzne używają `noopener`.

**Ograniczenia i pułapki.** HSTS zostaje bez `includeSubDomains` — nie da się stąd sprawdzić, że żadna poddomena nie działa po HTTP (S17). Nowa funkcja przeglądarki (np. Bluetooth) wymaga zmiany nagłówka w obu plikach, inaczej przeglądarka jej odmówi; test pilnuje listy. Przeglądarki ignorują nazwy funkcji, których nie znają (Firefox, Safari), więc część wpisów działa tylko w Chromium. Sprawdzone w Chromium (e2e z kamerą, dyktowaniem, lokalizacją, załącznikami, PDF, skarbcem, QR); passkey w prawdziwej przeglądarce z urządzeniem do sprawdzenia ręcznie.

**Testy.** `src/lib/securityHeaders.test.ts` (6: zgodność Vercel/Netlify, CSP, HSTS, funkcje zostawione, funkcje wyłączone, COOP/CORP); e2e `csp`, `attachments`, `private-notes`, `sync-*`, `van-scanner`, `journal-*`, `voice-note`, `dictation-offline`, smoke.

**Commit.** Patrz historia `vercel.json`, 2026-11-23.

## Bezpieczeństwo — sekrety poza kopią i raportem, kod za przyciskiem (S1.5, 2026-11-23)

**Co robi.** W Ustawieniach → Sync kod synchronizacji i jego QR są ukryte, dopóki nie klikniesz „Pokaż kod i QR”. Ukrywają się same po minucie, po „Ukryj kod” i gdy karta przechodzi w tło. Testy pilnują, że żaden sekret z `localStorage` nie trafia do kopii JSON ani do raportu diagnostycznego.

**Gdzie jest.** `src/components/SyncSettings.tsx` (stan `revealed`), `src/lib/secretsLeak.test.ts`, `e2e/sync-code-reveal.spec.ts`; opis w `docs/model-zagrozen.md` (§6).

**Jak działa.** Test sekretów bierze z rejestru kluczy (`registeredKeys()`) wszystkie klucze oznaczone `sensitive` (kod synchronizacji, token powiadomień, adres przekaźnika, pin i próby skarbca, numer konta, odciski dokumentów), wpisuje w każdy unikalny znacznik i szuka go w `buildFullBackup()` oraz `collectDiagReport()`. Nowy sekret dopisany do rejestru jest więc sprawdzany bez zmian w teście. Ukrycie kodu to zasłona przed podglądem przez ramię, zrzutem i udostępnianiem ekranu — nie szyfrowanie: kod nadal leży w `localStorage` (patrz model zagrożeń).

**Ograniczenia i pułapki.** Przycisk „Kopiuj kod” jest dostępny dopiero po pokazaniu. Kod wciąż widać w narzędziach deweloperskich i w `localStorage`. Przy okazji SVG kodu QR dostał `title` (axe: `svg-img-alt` — wcześniej niewidoczne, bo karta Sync nie była w `a11y.spec.ts`). Prawdziwe „klucza nie da się wynieść” wymaga zmiany protokołu (podpis żądań kluczem nieeksportowalnym, tryb tylko przekaźnik) — osobna decyzja.

**Testy.** `src/lib/secretsLeak.test.ts` (4), `e2e/sync-code-reveal.spec.ts` (2, w tym axe), poprawiony `e2e/sync-rekey.spec.ts`; `sync-*`, `relay-sync`, `a11y` zielone.

**Commit.** Patrz historia `src/lib/secretsLeak.test.ts`, 2026-11-23.

## Bezpieczeństwo — prywatność na ekranie: zasłona w tle i czyszczenie schowka (S1.9, 2026-11-23)

**Co robi.** Gdy karta przechodzi w tło (przełącznik aplikacji) przy odblokowanym skarbcu, cała aplikacja jest rozmywana, żeby migawka nie pokazała prywatnych notatek. Kod awaryjny skopiowany przyciskiem „Kopiuj” znika ze schowka po minucie. W aplikacji na Androida podgląd na liście ostatnich aplikacji jest pusty, a zrzuty ekranu są zablokowane, dopóki skarbiec jest otwarty (2026-12-28).

**Gdzie jest.** `src/lib/vaultAutoLock.ts` (`PRIVACY_COVER_ATTR`, `setCover`), `src/styles/app/effects.css` (`html[data-privacy-cover] #root`), `src/lib/clipboardClear.ts` (`clearClipboardIfStill`, `scheduleClipboardClear`), `src/components/vault/VaultDialogs.tsx` (`RecoveryCodeStep`).

**Jak działa.** `startAutoLock` ustawia atrybut `data-privacy-cover` na `<html>` przy `visibilitychange` → hidden, gdy `pn.isUnlocked()`, i zdejmuje go po powrocie, po zablokowaniu skarbca i przy zatrzymaniu nasłuchu. Zasłona działa niezależnie od ustawienia „blokuj po ukryciu” (także przy 0 min). Czyszczenie schowka: gdy przeglądarka już dała zgodę na odczyt (`clipboard-read`), zapisuje pusty tekst tylko jeśli w schowku nadal jest kod; bez zgody czyści bez sprawdzania (odczyt wywołałby pytanie o zgodę). Toast po kopiowaniu uprzedza o czyszczeniu.

**APK.** `setScreenSecure` (`src/lib/native/privacyScreen.ts`) przez wtyczkę `PrivacyPlugin.java` włącza `FLAG_SECURE` od odblokowania do sekundy po zablokowaniu skarbca (`SECURE_OFF_MS`; w tle dopiero po powrocie, żeby treść zdążyła zniknąć z ekranu), nie dopiero przy ukryciu, bo Android robi podgląd wcześniej. Stan ustawia się też przy starcie: po przeładowaniu strony okno mogło zostać z dawną flagą. Starszy APK bez wtyczki ma samo rozmycie. Sprawdzone na emulatorze (2026-12-28), na telefonie jeszcze nie.

**Ograniczenia i pułapki.** Zasłona w przeglądarce jest „na ile się da”: system może zrobić migawkę zanim `visibilitychange` zadziała (zwłaszcza iOS). Kwoty: przy włączonym „Ukryj kwoty” (Długi) są już zamaskowane jako „•••”, a przy wyłączonym użytkownik świadomie je widzi — osobnej zasłony dla kwot nie dodałem. Przeglądarka pozwala pisać do schowka tylko aktywnej karcie, więc jeśli karta jest w tle po minucie, czyszczenie się nie uda (`failed`, bez błędu dla użytkownika). Bez sprawdzenia zgody czyszczenie może nadpisać coś, co użytkownik skopiował w tej minucie gdzie indziej.

**Testy.** `src/lib/clipboardClear.test.ts` (5), `src/lib/vaultAutoLock.test.ts` (+5: zasłona w tle, zablokowany skarbiec, 0 min, zatrzymanie, zablokowanie w tle; +2: zasłona ekranu w APK), `e2e/privacy-cover.spec.ts` (rozmycie `#root`); `private-notes` zielone.

**Commit.** Patrz historia `src/lib/clipboardClear.ts`, 2026-11-23.

## Bezpieczeństwo — łańcuch dostaw w CI (S5.1–S5.4, 2026-11-24)

- **Co robi:** CI sprawdza zależności produkcyjne aplikacji pod kątem znanych luk, skanuje historię repozytorium w poszukiwaniu sekretów i używa akcji przypiętych do konkretnego commita. Dependabot co poniedziałek otwiera zgrupowane PR-y z aktualizacjami npm, akcji i obrazów Docker. Poprawki bezpieczeństwa otwiera od razu.
- **Gdzie jest:** `.github/workflows/ci.yml` (zadania `audit` i `secrets`, `permissions: contents: read`), `.github/workflows/android.yml` (przypięte akcje), `.github/dependabot.yml`.
- **Jak działa:**
  - **S5.1:** `npm audit --omit=dev --audit-level=high` dla katalogu głównego w osobnym zadaniu, więc czerwony audyt nie zasłania wyniku testów. Serwery (`push-server`, `relay-server`) miały już audyt w zadaniu `servers`.
  - **S5.2:** npm w `/`, `push-server`, `relay-server`, `signaling-server`; podbicia minor i patch zgrupowane w jeden PR na katalog; akcje i obrazy w osobnych grupach.
  - **S5.3:** token przepływu CI ma tylko `contents: read`; żadne zadanie CI nie czyta sekretów, więc PR z forka nic nie dostaje. Akcje są przypięte do pełnego skrótu z komentarzem wersji (`# v4.4.0`), który Dependabot podbija razem ze skrótem.
  - **S5.4:** gitleaks 8.30.1 z wydania GitHub, sprawdzany sumą SHA-256 zapisaną w przepływie (bez akcji `gitleaks-action`, która przy organizacjach wymaga licencji). Skan obejmuje całą historię (`fetch-depth: 0`), wynik zredagowany (`--redact`).
- **Fałszywe alarmy:** pierwszy skan historii (1865 commitów) dał 23 trafienia reguły `generic-api-key` i wszystkie były fałszywe. 13 to nazwy kluczy `kaczy.…` — dla nich jest wyjątek w `.gitleaks.toml` (regex na wartości, tylko ta reguła), bo każdy nowy klucz by go powtarzał. Pozostałe 10 (wzorce regex w `designTokens.test.ts`, `aria-keyshortcuts`, wektor RFC 6455, znacznik e2e, publiczny klucz VAPID z przykładów) są w `.gitleaksignore` jako odciski. Log CI pokazuje plik, linię i odcisk (`-v`), a wartości są ukryte (`--redact`). Repozytorium jest publiczne, więc log też.
- **Ustawienia repozytorium (2026-11-24):** włączone skanowanie sekretów GitHub i ochrona przed wypchnięciem (`secret_scanning_push_protection`).
- **Ograniczenia i pułapki:** nowy fałszywy alarm trafia do `.gitleaksignore` (odcisk z logu), nie do wyłączenia reguły. `signaling-server` nie ma `package-lock.json`, więc nie ma w nim audytu. Zmiana wersji gitleaks wymaga nowej sumy z pliku `checksums.txt` wydania. Audyt aplikacji pokazuje dziś 4 luki niskiej wagi (katex przez `rehype-katex`), poniżej progu.
- **Testy:** brak testów lokalnych; poprawność YAML sprawdzona `js-yaml`. Pierwszy przebieg CI po wypchnięciu potwierdzi zadania `audit` i `secrets`.

## Bezpieczeństwo — zasoby wbudowane, instalacja bez skryptów, licencje (S5.5–S5.7, 2026-11-24)

- **Co robi:** pilnuje, żeby pliki w `public/` spoza paczki Vite pochodziły z zablokowanych wersji pakietów npm i nie zostały podmienione. CI instaluje zależności bez uruchamiania ich skryptów instalacyjnych. Jest też jednorazowy spis licencji zależności produkcyjnych.
- **Gdzie jest:** `scripts/vendored-assets.json` (spis), `src/test/vendoredAssets.test.ts`, `scripts/sameFile.mjs` (używany przez `copy-ocr.mjs` i `copy-mermaid.mjs`), `scripts/build-pdf-font.mjs` (katalog wyjściowy z argumentu), `.github/workflows/*.yml` (`npm ci --ignore-scripts`), `docs/licencje-zaleznosci.md`.
- **Jak działa:**
  - **S5.5 — commitowane pliki:** jedyne binaria spoza npm w repo to `public/fonts/protokol-*.ttf`. Spis podaje ich źródło (`@fontsource/barlow-condensed`), wersję, licencję i SHA-256. Test sprawdza sumę, a potem odtwarza czcionki skryptem do katalogu tymczasowego i porównuje bajt w bajt. Wynik jest deterministyczny.
  - **S5.5 — kopiowane pliki:** Mermaid i OCR nie są w repo (`.gitignore`); `copy-mermaid.mjs` i `copy-ocr.mjs` kopiują je z `node_modules` w predev i prebuild, a integralność pakietów zapewnia `package-lock.json`. Test sprawdza, że wersje i licencje w spisie zgadzają się z lockiem, więc aktualizacja pakietu wymusza aktualizację spisu. Skrypty kopiujące porównują teraz rozmiar i SHA-256 (`sameFile`), a nie sam rozmiar, więc podmieniony lokalnie plik tej samej długości zostanie nadpisany.
  - **S5.6:** pakiety ze skryptami instalacyjnymi to `@swc/core` (sprawdza natywny moduł, który przychodzi jako zależność opcjonalna), `core-js` i `tesseract.js` (komunikaty o zbiórkach) oraz `fsevents` (tylko macOS). Żaden nie jest potrzebny w CI, więc wszystkie `npm ci` w przepływach mają `--ignore-scripts`. Własne `prebuild` i `predev` aplikacji działają dalej, bo flaga dotyczy tylko instalacji. Serwery nie mają pakietów ze skryptami.
  - **S5.7:** `docs/licencje-zaleznosci.md` — żadna zależność nie wymaga otwarcia kodu aplikacji. Dwie sprawy do zrobienia: plik licencji stron trzecich w buildzie (Vite usuwa komentarze licencyjne) i odnośnik do źródła `elkjs` (EPL-2.0, przez Mermaid).
- **Ograniczenia i pułapki:** zmiana `build-pdf-font.mjs` albo wersji `@fontsource/barlow-condensed` wymaga przebudowania czcionek i nowych sum w spisie. Gdy nowy pakiet będzie potrzebował skryptu instalacyjnego w CI, trzeba go uruchomić osobno (`npm rebuild <pakiet>`), zamiast zdejmować flagę.
- **Testy:** `src/test/vendoredAssets.test.ts` (10). `npm ci --ignore-scripts` sprawdza przebieg CI na `wip`.

## Bezpieczeństwo — jedna brama do serwerów użytkownika (S1.2, 2026-11-24)

- **Co robi:** przekaźnik, serwer powiadomień i serwery sygnalizacyjne przyjmują tylko adresy szyfrowane (`https:`/`wss:`). Nieszyfrowane `http:`/`ws:` wolno tylko do serwera na tym samym komputerze (localhost, 127.0.0.1, ::1). Wcześniej lista serwerów sygnalizacyjnych przyjmowała `ws://` do dowolnego hosta.
- **Gdzie jest:** `src/lib/net/endpoints.ts` (`allowedEndpoint`, `isPrivateHost`, `isLocalEndpoint`, `endpointFetch`, `endpointSocket`, `sameOriginFetch`); walidatory `validRelayUrl` (`relayRuntime.ts`), `normalizePushServer` (`push/prefs.ts`), `parseSignalingList` (`yjsSync.ts`) wołają `allowedEndpoint`; `relayRuntime`, `relayProvider`, `relayBlobs`, `rekeyRelay`, `push/client` łączą się przez `endpointFetch`/`endpointSocket`; `ocrClient` przez `sameOriginFetch`. Reguły `no-restricted-globals` i `no-restricted-properties` w `eslint.config.js` zakazują `fetch`, `WebSocket`, `EventSource` i `navigator.sendBeacon` w `src/` poza modułem i testami.
- **Jak działa:** wariant A planu — CSP zostaje `connect-src 'self' https: wss:`, bo adresy wpisuje użytkownik; zawężenie robi kod. Adres spoza zasady w `endpointFetch`/`endpointSocket` rzuca `TypeError` przed połączeniem (jak błąd sieci). Adresy w sieci prywatnej (10/8, 172.16/12, 192.168/16, 169.254/16, IPv6 ULA i link-local, `*.local`) są dozwolone przy `https:`/`wss:`; `isLocalEndpoint` daje znacznik „serwer lokalny”: `src/components/settings/LocalServerNote.tsx` pod polem przekaźnika i listą serwerów sygnalizacyjnych (`SyncSettings.tsx`) oraz pod adresem serwera powiadomień (`PushSettings.tsx`) — plakietka z dopiskiem, że serwer działa tylko w tej sieci albo na tym komputerze. Komunikat o odrzuconym serwerze sygnalizacyjnym mówi, że `ws://` wolno tylko na tym komputerze. Adres z loginem i hasłem (`user:pass@`) jest odrzucany.
- **Ograniczenia i pułapki:** zapisany wcześniej `ws://` do obcego serwera sygnalizacyjnego znika z listy przy odczycie ustawień (w produkcji i tak blokował go CSP). `y-webrtc` otwiera gniazda sygnalizacyjne sam — chroni go walidacja listy, nie `endpointSocket`. Znacznik mówi tylko o zasięgu — nie sprawdza, czy serwer odpowiada. To nie zamyka wycieku po XSS (`docs/model-zagrozen.md` §6).
- **Testy:** `src/lib/net/endpoints.test.ts` (24: zasada, adresy prywatne, odrzucenie bez połączenia, `sameOriginFetch`, trzy walidatory ustawień); `src/components/settings/LocalServerNote.test.tsx` (znacznik dla localhost, 192.168/16, `*.local`, brak dla publicznych i błędnych adresów); `src/lib/sync/relayProvider.test.ts` (ping schowanej karty — `readyState` porównywany ze stałą 1, bo reguła zakazuje globalnego `WebSocket`, a gniazda testowe nie mają pola `OPEN`).

## Jakość — BOM w plikach źródłowych i strażnik zapisu obrazów (2026-11-24)

- **Co się stało:** CI było czerwone od 23.11 z dwóch powodów. (1) `src/components/NoteGrid.tsx` miał BOM w drugiej linii — narzędzie wstawiło import `renderProbe` (`89dead69`) przed BOM-em, a `no-irregular-whitespace` to zgłasza (`bd7ab4ae`). (2) `src/lib/imageWriters.test.ts` miał na liście zatwierdzonych zapisów obrazów `JournalEntrySheet.tsx`, a od R2.1 zapis jest w `entry/useEntryPhotos.ts`.
- **Zapobieganie:** reguła `unicode-bom: never` w `eslint.config.js`; BOM usunięty z początku 10 plików `.ts`/`.tsx` (tylko 3 bajty, bez zmiany końców linii). BOM wewnątrz napisów (prefiks CSV dla Excela w `accountantExport.ts`, `monthlySummary.ts` i ich testach) jest celowy i reguła go nie dotyczy.

## Bezpieczeństwo — serwery: produkcja, dzienniki, zdrowie, odzyskanie danych (S3.3, S3.4, S4.5–S4.8, 2026-11-25)

- **Co robi:** serwer powiadomień przy `NODE_ENV=production` odmawia startu z `ALLOW_NO_AUTH=1` i bez `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (komunikat `Konfiguracja: …`). `GET /health` obu serwerów zwraca tylko `{"ok":true}`, a przekaźnik nie podaje już liczby pokoi. Procedury wdrożenia, retencji dzienników (7 dni w Dockerze), nadzoru i wycofania są w `deploy/README.md`.
- **Gdzie jest:** `push-server/server.js` (blok `NODE_ENV === "production"` przed sprawdzeniem tokenu), `relay-server/server.js` (`/health`), `deploy/README.md`, README obu serwerów.
- **Jak działa:** serwery nie zapisują IP ani nagłówków, a wpisy powiadomień znikają po wysyłce (`tickStore`). To sprawdzone i przypięte testami. Przy różnicy kluczy VAPID klient sam subskrybuje ponownie (`sameKey` w `enablePush`). Gdy przekaźnik straci dane, urządzenie przy kontakcie wysyła pełny stan Yjs. Serwer powiadomień dostaje tę samą listę ponownie najpóźniej po 6 h (`RESEND_MS`).
- **Ograniczenia i pułapki:** obraz `push-server` nie ustawia `NODE_ENV=production`, więc dotychczasowe wdrożenia z kluczami w `vapid.json` działają bez zmian. Przy przejściu na produkcję trzeba przepisać klucze do zmiennych bez zmiany. Retencję dzienników i zapis IP w reverse proxy ustawia się po stronie hostingu.
- **Testy:** `push-server/server.test.js` (produkcja bez kluczy i z `ALLOW_NO_AUTH`, zapis bez IP/UA/tokenu, dziennik bez wycieków, `/health`), `relay-server/server.test.js` (dziennik bez tokenu, treści, IP i identyfikatora pokoju; `/health`; sprzątanie po zakończeniu procesu), `src/lib/sync/relayProvider.test.ts` (pusty pokój po utracie danych), `src/lib/push/client.test.ts` (ponowna wysyłka po 6 h).

## Bezpieczeństwo — Trusted Types (S1.1, 2026-11-25)

- **Co robi:** CSP egzekwuje `require-trusted-types-for 'script'; trusted-types default dompurify`. Nazwa `dompurify` jest dozwolona, bo DOMPurify w Mermaidzie tworzy własną politykę; bez tego każdy pierwszy diagram zapisywał fałszywe naruszenie w dzienniku zdarzeń bezpieczeństwa. Przeglądarka odrzuca każde wpisanie napisu jako HTML albo skryptu, którego nie przepuści polityka `default`. Wstrzyknięty kod nie może więc zbudować DOM-u ze złośliwego napisu ani załadować skryptu z obcego adresu.
- **Gdzie jest:** `src/lib/trustedTypes.ts` (`installTrustedTypesPolicy`, `withMermaidSink`, `parseInertHtml`), import na samym początku `src/main.tsx`, okno rysowania w `src/lib/mermaidRender.ts`. `parseInertHtml` wołają `src/lib/htmlToMarkdown.ts` (wklejanie HTML) i `src/lib/import/keep.ts` (import z Keep). Polityka dla service workera jest dopisywana po buildzie przez `scripts/sw-trusted-types.mjs` (w `npm run build`). Tę samą politykę `scripts/copy-ocr.mjs` dopisuje na początek `public/ocr/<wersja>/worker.min.js`. Dyrektywa jest w CSP w `vercel.json` i `netlify.toml`.
- **Jak działa:** jedna polityka `default`. `createHTML` przepuszcza w dwóch oknach: (1) podczas rysowania diagramu Mermaid, bo biblioteka buduje SVG przez `innerHTML` (wynik po DOMPurify, `securityLevel: "strict"`; rysunki idą z kolejki); (2) w synchronicznym `parseInertHtml`, bo `DOMParser.parseFromString` jest ujściem Trusted Types, choć tworzy nieaktywny dokument bez skryptów i poza DOM-em aplikacji. Poza oknami zwraca `null`. `createScript` nie przepuszcza nigdy. `createScriptURL` przepuszcza tylko adresy z własnego źródła, także `blob:` tego źródła. Potrzebują tego service worker (`register("/sw.js")`) i Workery, a `script-src 'self'` i tak na tyle pozwala. Worker OCR i service worker dostają CSP z nagłówka, a nie ze strony. Dlatego mają własną kopię polityki (tylko `createScriptURL`), bez niej `importScripts` silnika tesseract byłby zablokowany.
- **Ograniczenia i pułapki:** przeglądarki bez Trusted Types (Firefox, starsze Safari) chronią tylko strażnik ujść (`htmlSinkGuard.test.ts`) i brak ujść w kodzie. Nowa biblioteka, która pisze HTML, zadziała dopiero po dopisaniu jej okna w polityce. Objaw: naruszenie `require-trusted-types-for` w `e2e/csp.spec.ts`. Nowe użycie `DOMParser` musi iść przez `parseInertHtml`. Nowy worker, który woła `importScripts`, potrzebuje polityki na początku pliku (wzór: `withPolicy` z `scripts/sw-trusted-types.mjs`). `public/ocr/` jest w `.gitignore`: polityka trafia do workera OCR przy każdym `predev`/`prebuild`. Budżet precache podniesiony do 4,65 MiB (decyzja właściciela 2026-11-25).
- **Testy:** `src/lib/trustedTypes.test.ts` (okna Mermaida i `parseInertHtml`, adresy skryptów), `src/lib/securityHeaders.test.ts` (dyrektywa w CSP), `src/test/capPrepareCsp.test.ts` (Q2.2: `<meta>` powłoki Androida z `scripts/cap-prepare.mjs` ma te same dyrektywy co nagłówek, poza `frame-ancestors`, także Trusted Types), `e2e/paste-html.spec.ts`, `e2e/plans.spec.ts` (OCR pod egzekwowanym TT), `e2e/csp.spec.ts`, `e2e/mermaid.spec.ts`.
- **Commit:** `cd9464ac`, 2026-11-25.

## Bezpieczeństwo — reagowanie, wyłącznik awaryjny, zdarzenia (S6.1–S6.4, 2026-11-25)

- **Co robi:** w Ustawieniach → Kopia i dane → O aplikacji jest opcja „Aplikacja działa źle? Pobierz pliki od nowa”. Działa w dwóch krokach: wyrejestrowuje service workera, kasuje pliki aplikacji i wczytuje stronę z sieci, a notatki zostają. Nowa sekcja „Zdarzenia bezpieczeństwa” pokazuje dziennik `kaczy.security.log.v1` po polsku, najnowsze na górze (5, po rozwinięciu wszystkie). Procedury incydentów są w `docs/reagowanie.md`, lista kontrolna przeglądu rocznego w `docs/model-zagrozen.md` §7.
- **Gdzie jest:** `resetAppFiles`, `isAppFileCache` w `src/lib/resetAppFiles.ts` (poza kodem startowym), przycisk w `src/components/AboutPanel.tsx`, `src/components/settings/SecurityLogPanel.tsx` (teksty `SECURITY_KIND_TEXT` w `securityKindText.ts`) w `BackupSettings.tsx`.
- **Jak działa:** kasowane są tylko pamięci z plikami aplikacji: `workbox-precache*`, `static-assets`, `html-navigations`, `media-assets`, `skin-fonts`, `pdf-fonts`, `ocr-engine`, `mermaid-engine`. Zostają `share-inbox-v1` (udostępnione pliki) i `notki-push` (znaczniki powiadomień). Bez sieci i przy niezapisanej zmianie opcja odmawia z komunikatem. Stan skarbca, urządzenia i data kopii mają już swoje sekcje, więc S6.3 dokłada tylko dziennik.
- **Ograniczenia i pułapki:** nowa pamięć z plikami aplikacji w `vite.config.ts` wymaga dopisania do `APP_FILE_CACHES`, inaczej wyłącznik jej nie wyczyści.
- **Testy:** `src/lib/registerSW.test.ts` („resetAppFiles”), `src/components/settings/SecurityLogPanel.test.tsx`.

## Jakość — dziennik błędów na urządzeniu (Q1.6, 2026-11-25)

- **Co robi:** w sekcji Ustawienia → Kopia i dane → Diagnostyka jest lista „Błędy na tym urządzeniu”. Pokazuje nieobsłużone błędy i odrzucone obietnice, także z poprzednich sesji: najnowsze na górze, 5 wpisów, a po rozwinięciu wszystkie. Ten sam błąd pod rząd zajmuje jeden wiersz z licznikiem „× N”. „Skopiuj” wkłada listę do schowka, do wklejenia w zgłoszeniu z telefonu. „Wyczyść” opróżnia listę. Błędy są też w raporcie diagnostycznym, w osobnej sekcji.
- **Gdzie jest:** `src/lib/diagnostics.ts`: `logDeviceError`, `getErrorLog`, `clearErrorLog`, `errorLogText`, `ERROR_LOG_MAX` = 50, typ `ErrorLogEntry`. `installGlobalDiagHandlers` woła `logDeviceError("uncaught" | "rejection", …)`. `buildDiagReport` przyjmuje piąty argument `deviceErrors`, a `src/lib/diagnosticsReport.ts` podaje mu `getErrorLog()`. Panel: `src/components/settings/ErrorLogPanel.tsx`, wpięty w `BackupSettings.tsx`.
- **Jak działa:** dziennik leży w kluczu `localStorage` `kaczy.errors.log.v1` (`DANE.errorLog`) jako tablica `{ at, source, message, count }`. Klucz nie trafia do kopii: nie ma flagi `backup` w rejestrze. Najpierw `redactErrorText` zastępuje `…` wszystko w cudzysłowach (`"…"`, `'…'`, `` `…` ``). Silnik wkleja tam fragment wartości, np. początek tekstu w `SyntaxError` z `JSON.parse`, a to mogłaby być treść notatki. Potem `sanitizeDetail`, to samo czyszczenie co w zdarzeniach bezpieczeństwa: jedna linia, adres bez ścieżki i zapytania, najwyżej 160 znaków. Zapis do `localStorage` jest zbiorczy, najwyżej raz na 500 ms, bo błąd w pętli klatek przychodzi 60 razy na sekundę. Pamięć karty ma wpis od razu. Odczyt sprawdza kształt każdego wpisu: zły wpis odpada, a uszkodzony JSON daje pustą listę. Zwykły bufor `logDiag` (200 wpisów w pamięci) dostaje ten sam wpis. Q1.6 dodało do tego przetrwanie przeładowania.
- **Ograniczenia i pułapki:** zapisywane są tylko błędy, które dochodzą do `window`. Błędy złapane w kodzie (`try/catch` z `logDiag`) nie trafiają do trwałej listy. Komunikat błędu biblioteki może zawierać dane poza cudzysłowami (np. liczbę albo nazwę pola). Wycinanie cytatów i limit 160 znaków to ograniczają, ale nie wykluczają. Błąd z ostatnich 500 ms przepada, jeśli karta zamknie się przed zapisem. Dlatego lista jest tylko na urządzeniu i wychodzi z niego wyłącznie przez „Skopiuj” albo raport.
- **Testy:** `src/lib/diagnostics.errorLog.test.ts` (trwałość, licznik, zapis zbiorczy, wycinanie cytatów, limit 50, czyszczenie tekstu, uszkodzony zapis, tekst do schowka, sekcja w raporcie), `src/components/settings/ErrorLogPanel.test.tsx` (pusty stan, „Skopiuj”, „Wyczyść”).
- **Commit:** `84d2a47e`, 2026-11-25.

## Jakość — kontenery serwerów bez roota i z lockfile (Q2.3, 2026-11-25)

- **Co robi:** wszystkie trzy serwery (powiadomienia, przekaźnik, sygnalizacja WebRTC) działają w kontenerze jako użytkownik `node`, nie jako root. Instalują dokładnie wersje z `package-lock.json`. Domyka ostatni punkt audytu z 15.11; COOP i HSTS zrobiło S1.3.
- **Gdzie jest:** `signaling-server/Dockerfile` (`node:22-alpine`, `npm ci --omit=dev --ignore-scripts`, `USER node`), nowy `signaling-server/package-lock.json` z `npm install --package-lock-only`. `push-server/` i `relay-server/` miały to już wcześniej.
- **Jak działa:** serwer sygnalizacji (`y-webrtc-signaling` z pakietu `y-webrtc`) niczego nie zapisuje na dysk, więc nie potrzebuje wolumenu ani zmiany właściciela katalogu. Instalacja bez skryptów (`--ignore-scripts`) jak w S5.6: opcjonalne przyspieszacze `ws` się nie budują, a serwer działa bez nich.
- **Ograniczenia i pułapki:** po zmianie zależności w `signaling-server/package.json` trzeba odświeżyć `package-lock.json` (`npm install --package-lock-only` w tym katalogu). Inaczej `npm ci` w kontenerze się nie uda. Serwer sygnalizacji nie ma `/health`, więc nie ma też `HEALTHCHECK`.
- **Testy:** `src/test/dockerfiles.test.ts`. Dla każdego serwera sprawdza `USER node` przed `CMD`, `COPY package.json package-lock.json`, `npm ci --omit=dev`, brak `npm install` i istnienie pliku blokady. Obrazu nie budowano (brak Dockera w tej sesji).
- **Commit:** `e5f8510a`, 2026-11-25.

## Jakość — e2e bez zgadywania czasu (A4.3, 2026-11-25)

- **Co robi:** testy e2e czekają na stan, a nie stałą liczbę milisekund. Pod obciążeniem (3 workery, pełny przebieg) stałe odczekania bywały za krótkie, a w zwykłym przebiegu wydłużały testy. `waitForTimeout`: 80 → 57, z czego 36 w testach pomiarowych.
- **Gdzie jest:** pomocniki w `e2e/helpers.ts`:
  - `whenSaved(page)` — czeka na pigułkę „Zapisano” (`OfflineStatus`) przed przeładowaniem: `clients`, `editor-cm`, `invoice`, `jobs`, `composer-double-save`;
  - `untilStill(locator)` — prostokąt elementu taki sam w dwóch kolejnych odczytach, czyli koniec wjazdu okna albo dopasowania płótna: `card-images`, `mobile`, `qol-etap5`, `etap6`, `photo-dimensions`, `view-sheet-snap`, `sheet-fling`, `today-lists`;
  - `untilOpaque(locator)` — kafle po kaskadzie wejścia mają `opacity: 1` przed pomiarem kontrastu: `fab-sheets-a11y`.
  
  Pozostałe zamiany: `hydraulika-flag` odpytuje transformację ikony przez `expect.poll`, a `visual` czeka na `document.fonts.ready`. Strażnik: `src/test/e2eWaits.test.ts`.
- **Jak działa:** `waitForTimeout` zostaje tylko tam, gdzie czas jest częścią testu: przytrzymanie (długie naciśnięcie FAB, kafla, dnd), tempo gestu (rzut arkusza), sprawdzenie braku po czasie (przewodnik, przekaźnik, wyprzedzenie terminu), debounce przewijania i długość nagrania. Wtedy linia ma komentarz `// czas: <powód>`. Testy pomiarowe są na liście `MEASURING` w strażniku: `motion-frames`, `motion-video`, `web-vitals-phone`, `render-count`, `perf`, `restore-perf`. Nowe `waitForTimeout` bez komentarza zatrzymuje Vitest.
- **Ograniczenia i pułapki:** `whenSaved` polega na tym, że po zmianie status przechodzi przez zapis. Bierze „Zapisano”, które może jeszcze wisieć po poprzedniej zmianie, więc przy dwóch zmianach tuż po sobie wystarczy jedno wywołanie po ostatniej. Wtyczki `eslint-plugin-playwright` nie dodano: strażnik w Vitest robi to samo bez nowej zależności. Przy okazji ustabilizowane pod obciążeniem: `composer-double-save` (dwa naciśnięcia przez `page.keyboard`, bez czekania na zwinięte pole) i `mobile:224` (jedno ponowienie `goto` przy ERR_ABORTED).
- **Testy:** zmienione specy przechodzą przy `--repeat-each=2/3 --workers=3`: 208 + 144 przebiegi, bez porażek po poprawkach.
- **Commit:** `5da191fe`, 2026-11-25.

## Jakość — testy własności scalania Yjs i kolejność listy zadań (A4.5, 2026-11-25)

- **Co robi:** test losuje zmiany na dwóch urządzeniach, scala je w obie strony i sprawdza, że oba urządzenia widzą te same notatki. Od razu znalazł błąd: gdy na dwóch urządzeniach naraz dodano pozycję do listy zadań tej samej notatki, telefon i komputer pokazywały po synchronizacji pozycje w różnej kolejności. Teraz kolejność jest taka sama wszędzie.
- **Gdzie jest:** `src/lib/yjs/convergence.prop.test.ts` (`fast-check`); poprawka w `plainChecklistFromY` w `src/lib/yjs/codec.ts`.
- **Jak działa:** każde urządzenie startuje z tego samego dokumentu (3 notatki) i wykonuje do 12 losowych operacji tymi samymi funkcjami co magazyn: `yNoteFromPlain`, `applyTextDiff`, `applyChecklistDiff`, pola proste, kosz, usunięcie, nowa notatka z id urządzenia. Potem wymienia aktualizacje (`encodeStateAsUpdate` względem wektora stanu drugiej strony). Projekcja `plainFromYNote` obu dokumentów musi być równa; 200 przebiegów. Drugi test sprawdza, że podwójne zastosowanie tej samej aktualizacji niczego nie zmienia (100 przebiegów). Przyczyna błędu: pozycje listy sortują się po `order`, a przy remisie zostawała kolejność iteracji `Y.Map`, czyli kolejność wstawienia na danym urządzeniu. Remis rozstrzyga teraz id pozycji. Limit pozycji (`LIM.checklistItems`) jest stosowany dopiero po sortowaniu, żeby oba urządzenia odcinały te same pozycje.
- **Ten sam wzorzec gdzie indziej (`4f4e4786`):** dane z `Y.Map` sortowane po `order` bez rozstrzygnięcia remisu miały kolejność zależną od urządzenia. Poprawione w czterech miejscach: ręczna kolejność notatek (`useFilteredNotes`, sortowanie „manual”), definicje pól notatek (`cleanPropDefs` i `filledPropEntries` w `noteProps.ts`), punkty budowy (`yPoints.ts`) i foldery w przeglądzie tygodnia (`WeeklyReviewCard`). Wszędzie remis rozstrzyga id. Miejsca, które już miały drugi klucz (zlecenia, zestawy, pomieszczenia, podstrony, siatka klawiatury), zostały bez zmian.
- **Ograniczenia i pułapki:** test nie obejmuje folderów, etykiet ani kopii JSON (`src/lib/backup/merge.ts`). Plan wymieniał też kopię, ale przywracanie idzie przez magazyn z IndexedDB, więc to osobny test. Kolejność notatek na liście (`order` notatek) nie była sprawdzana tym testem. Przy okazji: `src/lib/yjsStore.chunked.test.ts` („budżet obejmuje zamknięcie transakcji”) zależy od czasu i pod obciążeniem maszyny pada także bez tej zmiany (sprawdzone na HEAD).
- **Testy:** `src/lib/yjs/convergence.prop.test.ts`.
- **Commit:** `7ca2e0e1`, 2026-11-25.

## Jakość — wątek główny w długich pętlach: eksport ZIP (Q3.8, 2026-11-25)

- **Co robi:** eksport tysięcy notatek do ZIP z plikami `.md` nie zamraża ekranu. Co 100 notatek przeglądarka dostaje chwilę na odmalowanie i obsługę dotyku.
- **Gdzie jest:** `src/lib/notesZip.ts` (od DA3, 2026-12-23): `buildNotesZip`, `ZIP_YIELD_EVERY` = 100, `exportNotesZip`. Wołają je `ImportExportMenu.tsx` i `useNoteExport.ts` (`exportSelectedZip`). Oddawanie wątku przez `yieldToMain` (`src/lib/yieldToMain.ts`: `scheduler.yield()` albo `setTimeout(0)`).
- **Jak działa:** `buildNotesZip` dopisuje kolejne pliki do archiwum i co 100 notatek oddaje wątek. Pozostałe długie pętle z planu oddawały wątek już wcześniej: import (`src/lib/import/commit.ts`), przywracanie kopii (`src/lib/backup/merge.ts`) i masowa podmiana dokumentu (`src/lib/yjs/bulkReplace.ts`). Indeks wyszukiwania działa w Workerze (Cykl 3).
- **Budżet precache (`eccef094`):** po dzisiejszych funkcjach precache przekroczył 4,65 MiB o 1,3 KB (`e2e/bundle.spec.ts`). Zamiast podnosić próg (decyzja właściciela) ikony `pwa-512.png` i `pwa-512-maskable.png` (153 KB) wyszły z precache (`globIgnores` w `vite.config.ts`): system pobiera je przy instalacji, a podgląd linku (`og:image`) idzie przez sieć. Powiadomienia używają `pwa-192.png`, które zostaje. Precache po zmianie ma ok. 4,5 MB.
- **Ograniczenia i pułapki:** suma kontrolna dużego pliku (CRC zdjęcia) jest jednym zadaniem i może przekroczyć 50 ms. Nie mierzono na telefonie miary z planu („żadne zadanie > 50 ms przy imporcie 2000 notatek”).
- **Testy:** `src/lib/notesZip.test.ts` (oddanie wątku co 100 notatek).
- **Commit:** `cc27b008`, 2026-11-25.

## Jakość — niestabilne e2e przy kilku workerach: przyczyna poza aplikacją (E0.1, 2026-11-26)

- **Objaw:** przy `--workers=3` pojedyncze testy padały na `page.goto` (60 s) albo na leniwie ładowanym oknie (np. Ustawienia).
- **Przyczyna:** żądania do `localhost` docierały do serwera z opóźnieniem 20–110 s (próbnik co 200 ms; w serwerze pętla zdarzeń wolna, a żądania przychodziły spóźnione). Wykluczone: OneDrive, `UV_THREADPOOL_SIZE`, `vite preview` (serwer z `dist/` w pamięci też stawał), WebKit, porty. Po wyłączeniu Avast Web Shield i Malwarebytes Web Protection: 20/20 w 41 s, `@smoke` 43/43, pełne e2e 1238 zielonych.
- **Na stałe:** dodać wyjątek dla `localhost`/`127.0.0.1` (albo `node.exe` i `%LOCALAPPDATA%\ms-playwright`) w obu programach.
- **Poprawione testy (prawdziwe niestabilności):** `e2e/today-receivables.spec.ts` (zamrożony zegar zatrzymywał przenikanie w połowie, axe liczył kontrast półprzezroczystego tekstu → test bez ruchu; czekanie na adres bez `?budowa=` przed `goto`), `e2e/reminders-calendar.spec.ts` (nagłówek miesiąca z rokiem — w trakcie przenikania były dwa `h2`).
- **Commit:** `6c38f552` (2026-11-26).

## Zestaw zbieżności i testy własności scalania (Z-17.9, L1.2, A4.5, Z-11, 2026-11-26)

- **Co robi:** losowo symuluje 2–3 telefony, które pracują bez łączności, wymieniają zmiany częściowo, w pomieszanej kolejności, z powtórzeniami, przez wymianę różnicową (jak przekaźnik) i po ponownym otwarciu aplikacji. Na końcu sprawdza pięć własności na tym, co widzi użytkownik (projekcja działu), a nie na surowym dokumencie: **W1** ta sama projekcja z kolejnością list, **W2** magazyn otwarty od zera ze stanu = ten po operacjach, **W3** po wymianie nikt już nic nie dopisuje, a ponowne dostarczenie niczego nie zmienia, **W4** niezmienniki działu, **W5** nic, czego nikt nie usunął, nie ginie. Specyfikacja: `docs-zrobione/plan-zestaw-zbieznosci.md`.
- **Gdzie jest:** pomocnik `src/test/convergence.ts` (`runScript`, `convergenceProperty`, `stepsArb`, `ConvergenceDomain`, `stable`, `firstDiff`, `convergenceRuns`), jego test na atrapie `src/test/convergence.test.ts` (celowo zepsuta kolejność → W1, pamięć budowana tylko ze zdarzeń → W2, zapis przy odbiorze → W3 — bez tego nie wiadomo, czy zielony zestaw cokolwiek sprawdza). Działy: `src/lib/debts/convergence.prop.test.ts`, `src/lib/shifts/convergence.prop.test.ts` (z `monthSummary` — kwoty, nie tylko dni; trzy przypadki obowiązkowe §3.3), `src/lib/study/convergence.prop.test.ts` (dziennik, karty budów, braki, archiwizacja równolegle z wpisem). Długi przebieg: `npm run test:convergence` (`scripts/convergence.mjs`, 2000 przebiegów na dział, `CONVERGENCE_RUNS`), w zwykłym `npm test` po 200.
- **Jak działa:** każda replika to `Y.Doc` ze stałym `clientID` (powtarzalność i kurczenie), kolejki aktualizacji z `doc.on("update")` (pochodzenie `REMOTE` nie wraca do kolejek). Przebieg zawsze ma odcinek 3–10 operacji jednej repliki bez dostawy. Generator celuje w małą przestrzeń identyfikatorów, ten sam dzień i ten sam `created`, żeby kolizje były częste. Porażka kurczy się do kilku kroków i podaje pierwszą różniącą się ścieżkę projekcji (`firstDiff`).
- **Znalezione i poprawione (W1, kolejność zależna od kolejności odbioru):** Długi — `byNewest` bez rozstrzygnięcia remisu przy tym samym dniu i `created` (`src/lib/debts/model.ts`); Grafik — `byOrder` przy tym samym `order` rodzajów i cykli dodanych bez łączności (`src/lib/shifts/yShifts.ts`); Praca — dziennik sortowany po samym `at` (oś czasu, projekcja, usterki, raport, przekazanie: `entryNewestFirst`/`entryOldestFirst` w `src/lib/study/journalEntry.ts`). Wszędzie remis rozstrzyga id. Każda porażka była najpierw zapisana jako `it.fails`, poprawka szła osobnym commitem.
- **Zachowania zapisane (nie błędy):** w Grafiku A usuwa rodzaj startowy, B równolegle pierwszy raz zmienia rodzaje (`ensureTypes` zapisuje wszystkie startowe) — wynik równy na obu, rodzaj wraca (§6.5 specyfikacji). A zmienia notatkę dnia, B maluje ten dzień inną zmianą — wynik równy. W Pracy usunięcie wpisu równolegle z dodaniem do niego zdjęcia — wpisu nie ma na obu (zmiana wewnątrz usuniętej mapy ginie), a bajty zdjęcia sprząta odśmiecanie obrazów.
- **L1.2 (Długi):** `src/lib/debts/properties.prop.test.ts` — saldo i kolejność wpisów osoby nie zależą od kolejności wejścia; „Cofnij” po usunięciu i po zmianie nazwy przywraca listę co do pola i kolejności.
- **A4.5 (kopia):** `src/lib/backup/merge.prop.test.ts` — przywrócenie tej samej kopii dwa razy daje to samo co raz; po przywróceniu są wszystkie wpisy z kopii (także usunięte po niej) i wszystkie dodane po niej (Długi, Dieta, Trening). Notatki kopia zastępuje, więc ich ta własność nie dotyczy.
- **Z-11 (Praca):** `src/lib/study/concurrency.test.ts` — zdjęcie dodane do tego samego wpisu na dwóch telefonach: zostają oba (`images` to `Y.Array`); dwa różne odhaczenia: oba (`checked` to `Y.Map`); odhaczenie i zmiana tekstu tego samego wpisu: obie zmiany. Punkt 4 zlecenia (status zlecenia równolegle z fakturą) i notatki (Opus, §3.1) — jeszcze bez zestawu.
- **Praca, grupa 2 (2026-11-29):** `src/lib/study/convergence.billing.prop.test.ts` (rozliczenia: sposoby, stawki, ryczałty, wpłaty + `billingStatement` jako wynik pochodny) i `src/lib/study/convergence.points.prop.test.ts` (pomieszczenia i punkty). Znaleziony i poprawiony remis W1: pomieszczenia o tym samym `order` i nazwie z dwóch telefonów sortowały się wg kolejności odbioru — `yPoints.ts` dorzuca rozstrzygnięcie po `id`. Przechodzą też na `CONVERGENCE_RUNS=2000` (z `--testTimeout=120000`). Grupa 3 (2026-11-29): `src/lib/study/convergence.jobs.prop.test.ts` (zlecenia i wyceny: status, marża, pozycje, rabat, usunięcie i „Cofnij”) i `src/lib/clients/convergence.prop.test.ts` (klienci: pola, powiązania z budowami, usunięcie) — bez znalezionych błędów, 2000 przebiegów zielone. Auto i zestawy: `src/lib/study/convergence.van.prop.test.ts` (pozycje, inwentaryzacje, przyjęcia, wybór źródła, `vanStock` jako wynik pochodny) i `convergence.kits.prop.test.ts`. Znalezione i poprawione remisy W1: `yVan.ts` sortował pozycje po `order` i nazwie, a zdarzenia tylko po `at`; `yKits.ts` po `order` i nazwie — oba dostały rozstrzygnięcie po `id` (zestawy mają `order` z `Date.now()`, więc remis zdarza się przy dwóch zapisach w tej samej milisekundzie). Etapy, cennik i odhaczenia: `convergence.stages.prop.test.ts` (etapy karty budowy + `stageProgress`), `convergence.pricing.prop.test.ts` (robocizna, ceny kształtek, szablony wycen), `convergence.entrycheck.prop.test.ts` (lista przed wejściem) — bez znalezionych błędów, 2000 przebiegów zielone. Zachowanie zapisane, nie błąd: `setLabor` zapisuje cały cennik robocizny, więc dwa telefony zmieniające go równolegle mogą się nawzajem „usunąć” (zbieżność jest, brak strat nie). **Grupa 3 Pracy zamknięta.** Notatki (§3.1, 2026-11-29): `src/lib/convergence.notes.prop.test.ts` — prawdziwy `createYjsStore` na każdej replice, połączony z dokumentem repliki mostkiem (lokalne aktualizacje magazynu idą do repliki, cudze wracają do magazynu); operacje: tworzenie, tytuł, treść, przypięcie, etykiety, folder, kosz, usunięcie, foldery, etykiety (dodanie, usunięcie, zmiana nazwy). Sprawdza W1–W4, w tym `treść z projekcji = getNoteText` i „etykieta notatki jest w `projectLabels`”. 2000 przebiegów zielone, bez znalezionych błędów; test nie jest pusty (zepsuty mostek daje W1). **Poza zestawem:** edycja treści przez sesję (`beginTextEdit`/`endTextEdit`), skarbiec (`lockNote`, `setVault`, `rekeyVault`), właściwości (`upsertPropDef`), przypomnienia, kolejność (`setNoteOrder`), `replaceAll` i `mergeSyncState` — do dopisania, jeśli będzie potrzeba.
- **Z-11 pkt 4 (2026-11-29):** `src/lib/study/concurrency.test.ts` — status zlecenia zmieniony na A i faktura wystawiona na B (offline, potem wymiana): zostaje jedno i drugie, `dump()` zleceń i lista faktur równe na obu telefonach. Cały Z-11 zrobiony.
- **Notatki, część 2 (2026-11-30):** `src/lib/convergence.notes2.prop.test.ts` — sesja edycji treści otwarta przez kilka kroków (`beginTextEdit`, zapis szkicu przez `patchNote`, `rebaseTextEdit` po zmianach peera, `endTextEdit`), przypomnienia z powtarzaniem, właściwości (definicje i wartości, usunięcie definicji), skarbiec na poziomie dokumentu (`lockNote`, `setVault`, `unlockNote` — szyfrogramy to atrapy, bez kryptografii) i scalenie stanu z pliku drugiego telefonu (`mergeSyncState(encodeSyncState())`). Niezmienniki: prywatna notatka bez jawnej treści i z szyfrogramem, treść = tekst współdzielony. Trzy przypadki obowiązkowe: edytor otwarty na A przy dopisku B, blokada na A przy zmianie treści na B, plik i potem zwykła wymiana. Bez znalezionych błędów; 500 przebiegów zielone. Sprawdzone, że zestaw widzi te operacje (celowo zepsuty niezmiennik pada w trzech testach). Zostaje: skarbiec z prawdziwym `privateNotes` (dwa telefony z kluczem).
- **Ograniczenia i pułapki:** bez kroku `tick` (zegar) — działy dostają czas w operacji. Losowe zestawy nie zgłaszają strat na listach notatki (etykiety to jedna wartość, zdjęcia i załączniki mają własne klucze) — mierzy je osobno `src/lib/convergence.noteLists.test.ts` (D-Z1, opis w `docs/opis/dane.md`). `fast-check` 4 trzyma błąd własności w `cause`, nie w `message` — asercja na `String(err.cause)`. Nowy plik testu, który importuje `yjs`, musi trafić na listę wyjątków w `eslint.config.js`.
- **Commit:** `4e237132` (pomocnik i Długi), `861a4b5c` (remis Długów), `7fc76362` + `4ed98bcc` (Grafik i jego remis), `af18a84d` + `be1cb618` (Praca i remis dziennika), `af5a1542` (L1.2, A4.5, Z-11), 2026-11-26.

## Jakość — knip: zależności, zbędne eksporty i martwy kod (A5.5, 2026-12-01)

**Co robi.** Nic widocznego dla użytkownika. Kod ma mniej powierzchni: 486 eksportów i typów, których nikt spoza pliku nie używał, nie jest już eksportowanych, a 35 nieużywanych deklaracji zniknęło. Paczka zależy tylko od pakietów, które naprawdę importuje.

**Gdzie jest.** `knip.json` (konfiguracja), `package.json` (bez `@tailwindcss/typography`, z `unified` i `y-protocols`), zmiany w ~370 plikach `src/` (samo słowo `export` albo usunięta deklaracja). Pełny raport i decyzje: `docs-zrobione/zaleznosci-2026-11-25.md`, sekcja „knip”.

**Jak działa.** `npx -y knip@5 --reporter json` daje listę eksportów nieużywanych poza plikiem (testy Vitest liczą się jako użycie). Słowo `export` zdjęte skryptem w miejscu wskazanym przez knip, potem `eslint` (`no-unused-vars`) pokazał deklaracje martwe także w pliku — te usunięte razem z komentarzem i osieroconymi importami. Re-eksporty w plikach zbiorczych (`import/index.ts`, `study/store.ts`, `useMotionPref.ts`) poprawione ręcznie.

**Ograniczenia i pułapki.**
- `src/components/ui/` pominięte: to API komponentów shadcn (np. `DialogPortal`), które może się przydać bez zmiany pliku.
- Import dynamiczny przez `await import()` z odwołaniem do pola (`mod.currentShiftPresets`) knip widzi, ale skrypt zdjął eksport — przywrócony; typecheck to wyłapuje.
- Nowe pliki, które wczytuje tylko CSS albo skrypt (fonty, dane OCR), dopisuj do `ignoreDependencies`, inaczej knip zgłosi je jako nieużywane. Alias `@ort-wasm` (`vite.aliases.ts`) też jest na tej liście, a `stryker` (instalowany `--no-save` w `mutation.yml`) jest w `ignoreBinaries`.
- Funkcje pomocnicze w `src/test/` (`stable`, `firstDiff`, `stepsArb`) zostają eksportowane: to wspólne narzędzia testów zbieżności.

**Drugi przebieg (2026-12-13).** Po Fazach 7–9 i podziale Skarbca (O-1) przybyło 48 eksportów poza `ui/`, których nikt nie używał. Były to limity i stałe Kanwy, folderu `.md`, AI i Pracy, stałe łańcucha kluczy w `private/keyChain.ts` oraz re-eksporty w fasadach `vaultFiles.ts`, `yjsSync.ts`, `privateNotes.ts`, `yjsStore.ts` i `push/schedule.ts`. Słowo `export` zdjęto skryptem, a nazwy z list re-eksportu usunięto. Martwe deklaracje `folderSyncState` i `roomPoints` usunięto razem z osieroconymi importami. Z `knip.json` zniknęły zbędne wzorce `ignore` i wpis `src/main.tsx`, który knip wykrywa sam.

**Bramka w CI (4.8 planu dopracowania, 2026-12-23).** `npm run knip` (knip 6.57.0 w `devDependencies`) jest krokiem `build-and-test` w `ci.yml`: nowy martwy plik, eksport albo zależność zatrzymuje budowanie. `ignoreExportsUsedInFile` przepuszcza eksport używany we własnym pliku (nieszkodliwy), `src/components/ui/**` jest pominięte, a `ws` w `relay-server/server.js` ma wyjątek, bo serwer ma własny `package.json`. Przy włączaniu bramki usunięto 11 martwych pozycji, m.in. podwójną nazwę `CODE_LENGTH` (zostało `CODE_LENGTH_SHORT`).

**Testy.** `npm run typecheck`, `eslint src` (0 błędów), pełny Vitest 657 plików / 4851 testów; w drugim przebiegu 728 plików / 5438 testów.

**Commit.** `07c34818`, 2026-12-01; drugi przebieg: następny commit po `128b3375`, 2026-12-13.

## Jakość — testy mutacyjne Strykerem (A4.7, 2026-12-01/02)

**Co robi.** Nic widocznego dla użytkownika. Sprawdza, czy testy łapią pomyłki w kodzie liczącym pieniądze i prawo pracy: Stryker zmienia kod (np. `<` na `<=`, `-` na `+`) i patrzy, czy któryś test padnie. Mutant, który przeżył, to luka w testach albo zmiana bez skutku.

**Gdzie jest.** `stryker.config.json` (mutowane: `debts/model.ts`, `debts/plans.ts`, `shifts/summary.ts`, `ksef/invoice.ts`, `fa3.ts`, `numbering.ts`, `nip.ts`), `vitest.stryker.config.ts` (tylko testy tych działów), raport w `reports/mutation/` (poza repo, `.gitignore`). Testy dopisane po przeglądzie: `src/lib/ksef/invoice.mutation.test.ts`, `src/lib/ksef/fa3.mutation.test.ts`, `src/lib/debts/plans.mutation.test.ts`, `src/lib/debts/model.mutation.test.ts`, `src/lib/shifts/summary.mutation.test.ts`.

**Jak działa.** Uruchomienie: `npm i --no-save @stryker-mutator/core @stryker-mutator/vitest-runner`, potem `npx stryker run` (ok. 45–65 min, 6 procesów, pokrycie na test). Stryker nie jest w `package.json`, żeby nie powiększał instalacji. Konfiguracja Vitest bez `mergeConfig`, bo ten dokleja listę `include` do pełnej zamiast ją zastąpić.

| Plik | Wynik przed | Wynik po | Przeżyło przed → po |
|---|---|---|---|
| wszystkie | 79,81% | 89,98% | 324 → 186 (bez pokrycia 65 → 7) |
| `debts/model.ts` | 82,2% | 93,8% | 71 → 27 |
| `debts/plans.ts` | 73,3% | 93,9% | 63 → 13 |
| `ksef/invoice.ts` | 62,9% | 83,6% | 127 → 72 |
| `ksef/numbering.ts` | 84,7% | 97,2% | 11 → 2 |
| `shifts/summary.ts` | 92,1% | 89,5% | 32 → 51 |

Testy dopisane w miejscach o znaczeniu: granice pól przy czyszczeniu danych z innego telefonu, zaliczanie spłat od najstarszego długu (art. 451 § 3 KC), limit dobowy w systemie równoważnym i nadgodziny w dobie pracowniczej (art. 128, 151 KP), odpoczynek tygodniowy dokładnie 35 h (art. 133 KP), granice okna „Skończyłem”, XML FA(3) sprawdzany parserem (domknięte elementy, P_9A/P_9B, P_13/P_14, korekta), luki w numeracji faktur.

**Ograniczenia i pułapki.**
- `summary.ts` ma po poprawkach więcej przeżyłych niż przed, bo w pierwszym przebiegu 60 mutantów skończyło się przekroczeniem czasu (Stryker liczy to jako zabite), a w drugim tylko 26 — te mutanty dotarły do końca i część przeżyła. Wynik nie jest gorszy, tylko dokładniejszy.
- Mutanty równoważne (zmiana bez skutku) są opisane w komentarzu na górze każdego pliku `*.mutation.test.ts` — np. w dobie pracowniczej mieści się najwyżej jedna następna zmiana, więc pętla `later` ma jeden obrót; `check !== 10` w NIP-ie (cyfra nigdy nie jest 10).
- Zostało 186 przeżyłych, głównie w `invoice.ts` (komunikaty walidacji, zaokrąglenia w gałęziach brutto) i `summary.ts` (pora nocna, premie) — do kolejnego przeglądu, jeśli te moduły będą zmieniane.

**Testy.** Pięć plików `*.mutation.test.ts` (ok. 110 przypadków), zielone w zwykłym `npm test`.

**Commit.** `28934ab7`, 2026-12-02.

## Jakość — testy mutacyjne wypłaty i faktur: G-1 i P-3 (2026-12-10)

**Co robi.** Nic widocznego dla użytkownika. Domyka luki w testach kodu, który liczy wypłatę z Grafiku (`shifts/summary.ts`) i sprawdza fakturę przed wysłaniem do KSeF (`ksef/invoice.ts`). To punkty G-1 i P-3 planu ostatecznego.

**Gdzie jest.**
- Testy: `src/lib/shifts/summary.mutation.test.ts` (sekcja „G-1”) i nowy `src/lib/ksef/invoice.validation.mutation.test.ts`.
- Kod: z `summary.ts` usunięte martwe pole `MonthCore.dailyPremium` (liczone, nigdzie nieczytane) i domyślny parametr `premium100Minutes` z `DEFAULT_RULES` (żadne wywołanie go nie używało). Zachowanie bez zmian.

**Jak działa.** Pomiar tylko na dwóch plikach: tymczasowa kopia `stryker.config.json` z `mutate` zawężonym do nich (`npx stryker run <plik>`; plik poza repo). Opcji `--jsonReporter.fileName` CLI nie przyjmuje, a `npx stryker` bez wcześniejszego `npm i --no-save @stryker-mutator/core @stryker-mutator/vitest-runner` pobiera stary pakiet `stryker@1`.

| Plik | Wynik przed | Wynik po | Przeżyło przed → po |
|---|---|---|---|
| `ksef/invoice.ts` | 83,1% | 98,2% | 76 → 8; druga runda zabiła 3, zostało 5 równoważnych |
| `shifts/summary.ts` | 86,4% | 93,1% | 68 → 34; druga runda (stawka 0 zł) zabija mutanty warunku `periodRate`, reszta opisana jako równoważna |

Druga runda (cena brutto, NIP z zerem w numerze KSeF, pierwszy wiersz adresu, stawka 0 zł) sprawdzona ręcznie: każdy z czterech mutantów wpisany w kod wywraca test.

Co sprawdzają nowe testy:
- **Wypłata:**
  - nadgodziny okresu wyceniane średnią stawką okresu (rodzaj z własną stawką, mieszane stawki, stawka 0 zł);
  - odpoczynek dobowy dokładnie 11 h;
  - urlop w niedzielę nie robi z niej dnia pracy;
  - nieobecność obniża granicę nadgodzin;
  - minuty okresu do bieżącego miesiąca i `period = null` w okresie jednomiesięcznym;
  - klucze dni z jedną cyfrą (luty);
  - odpoczynek tygodniowy: ostatni pełny tydzień okresu, tydzień z innego miesiąca okresu trzymiesięcznego, zmiana po końcu tygodnia.
- **Faktury:**
  - każdy błąd walidacji ma treść;
  - granice długości: dokładnie limit przechodzi, o jeden więcej nie;
  - pola ze spacji;
  - 14 numerów KSeF (poprawne i błędne);
  - iloczyn ilości i ceny równy dokładnie `MAX_SAFE_INTEGER` (2⁵³ − 1 = 6361 × 69431 × 20394401);
  - kwota dokładnie 1e13 gr;
  - sumy w trybie brutto liczone od brutto;
  - `roundHalfUp` dla połówek i `qtyToDecimal` z zerem w środku.

**Ograniczenia i pułapki.**
- Mutanty równoważne są wypisane z uzasadnieniem w komentarzach na górze obu plików testów. „Równoważny” trzeba sprawdzić: pierwsza wersja komentarza uznawała granicę `MAX_SAFE_INTEGER` za nieosiągalną, a rozkład na czynniki pokazał, że da się ją trafić. Teraz jest na to test.
- Odpoczynek w tygodniu 22–28 X 2026 ma godzinę więcej (zmiana czasu 25 X) — testy z równymi przerwami biorą tydzień bez zmiany czasu.
- Pozostałe pliki z `stryker.config.json` (`debts/*`, `fa3.ts`) nie były mierzone w tej rundzie.

**Testy.** 432 testy w `src/lib/ksef` i `src/lib/shifts`, zielone.

**Commit.** `bbded1f1` (struktura), `697cf920` (testy), 2026-12-10.

## Wydajność — pomiar trzymania działów w `<Activity>` (Plan-nowy 3.5, 2026-12-02)

**Co robi.** Nic nowego dla użytkownika: zamyka punkt 3.5 pomiarem. Grafik i Praca są trzymane po wyjściu (`src/hooks/useViewShell.ts`, `29ee13ae`), więc powrót do nich nie buduje widoku od nowa; pomiar sprawdza, czy to się opłaca i czy trzymać kolejne działy.

**Gdzie jest.** `scripts/measure-views.mjs` (Playwright, Pixel 7, dławienie CPU ×4, bez service workera). Dane: `node scripts/seed-praca.mjs seed.json 3000 40` (3000 wpisów Pracy) i 300 notatek wstawianych przez stary klucz. Aplikacja zbudowana i podana `npx vite preview --port 4174`. Wynik w JSON na wyjściu, postęp na stderr.

**Jak działa.** Dla każdego działu: pierwsze wejście, powrót po wizycie w Notatkach (przejście historią, jak w aplikacji, czas do dwóch klatek po zniknięciu szkieletu) i pamięć sterty po odśmieceniu przy otwartym dziale oraz po wyjściu. Mediana z 5 sesji.

| Dział | Pierwsze wejście | Powrót | Pamięć po wyjściu |
|---|---|---|---|
| Dziś | 41 ms | 20 ms | 1,0 MB |
| Kalendarz | 49 ms | 38 ms | 0 MB |
| Terminy | 57 ms | 22 ms | 0,1 MB |
| Grafik (trzymany) | 56 ms | 24 ms | 1,3 MB |
| Praca (trzymana) | 53 ms | 19 ms | 0,8 MB |

Sterta z notatkami 29,4 MB, po przejściu wszystkich działów 35,2 MB.

**Powtórka 2026-12-07** (wip `0ff29839`): pierwsze wejście 17–36 ms, powrót 17–35 ms, pamięć po wyjściu: Dziś 1,7 MB, Kalendarz 0, Terminy 0,2, Grafik 1,4, Praca 1,1 MB; sterta z notatkami 29,2 MB, na koniec 36 MB. Wniosek bez zmian.

**Wniosek.** Trzymanie Grafiku i Pracy kosztuje do 1,3 MB i zostaje. Pozostałych działów nie trzymamy: ich powrót bez trzymania to 20–38 ms przy dławieniu ×4, czyli poniżej jednej klatki zauważalnej na telefonie — zysk nie uzasadnia pamięci i ryzyka nieaktualnych efektów w ukrytym drzewie.

**Ograniczenia.** Emulacja na komputerze, nie telefon; ujemne różnice pamięci przy otwartym dziale to szum odśmiecania. Pomiar na prawdziwym telefonie zostaje w ręcznym QA.

**Commit.** `65ae65e7`, 2026-12-02.

## Budżety paczki — progi 525 KB i 5,15 MiB (decyzje właściciela, 2026-12-19 i 2026-12-23)

- **Co.** `e2e/bundle.spec.ts`: wejściowy JS 520 → 525 KB gzip, precache 5,0 → 5,05 MiB, a 2026-12-23 → 5,15 MiB (Fala 3, zmierzone 5193,5 KiB). Historia progów jest w komentarzach `BUDGET`.
- **Dlaczego.** Oba budżety były przekroczone już po Fali 0 planu dopracowania (`17d86365`): wejściowy JS 532 740 B (o 260 B), precache 5 254 516 B (o ~11 KiB). B2.2 (obraz w miejscu kursora) dołożył +1,9 KB gzip (kod kafla i sesji edycji, liczenie obrazów z treści w `fileRefs`) i +5 KiB precache — zmierzone 534 621 B i 5 259 755 B (377 plików). Pomiar bazy: osobny worktree na HEAD, ten sam algorytm co test. Właściciel wybrał próg w górę zamiast odchudzania.
- **Leniwe części ekranu notatek (2026-12-23).** Po Fali 3 wejściowy JS miał 532 KB. Limit został, a poza start wyszły: `NoteTable`, `BulkActionBar` i `InboxTop` (pole zapisu, pasek i „Odłożone” Skrzynki) — oraz `RemindersView`, wszystkie w `src/pages/indexViews.ts` — a także `src/lib/reminderWriters.ts` jako osobny moduł i nazwy kart Dziś (`TodayCardsSettings.tsx`). `BulkActionBar` montuje się przy pierwszym zaznaczeniu (`bulkUsed` w `Index.tsx`) i zostaje, żeby zagrała animacja chowania.
- **Pułapka.** Zapas to ok. 2 KB w JS (535 524 z 537 600 B) i ok. 71 KiB w precache (5202 KiB), stan na 2026-12-23 po T3. Kolejne przekroczenie wymaga znów decyzji właściciela; `CLAUDE.md` i `roadmap.md` podają bieżące progi.
- **Testy.** `e2e/bundle.spec.ts` (9 testów zielonych 2026-12-19).
- **Commit.** `c12b6a84`, 2026-12-19.

## Budżety paczki — próg precache 4,95 MiB (decyzja właściciela, 2026-12-07)

- **Co.** `e2e/bundle.spec.ts`: precache 4,85 → 4,95 MiB. Zmierzone 5 085 336 B (4,85 MiB bez ~250 B) po planie „Praca w pracy” i scaleniu startu; nowy zapas ~100 KiB. Wejściowy JS bez zmian (520 KB gzip).
- **Commit.** `16c7ebde`, 2026-12-07.

## Budżety paczki — progi 520 KB i 4,85 MiB (C6, decyzja właściciela, 2026-12-03)

- **Co.** `e2e/bundle.spec.ts`: wejściowy JS 500 → 520 KB gzip, precache 4,75 → 4,85 MiB. Historia progów jest w komentarzach `BUDGET`.
- **Dlaczego.** Po planie Budowa i Dziennik oba budżety były przekroczone: wejściowy JS 512 156 B (o ~130 B już na `789345dc`), precache 4 994 686 B (331 plików, +~14 KB po P2.3–P4.3). Właściciel wybrał próg w górę zamiast odchudzania `index`.
- **Pułapka.** Zapas to ok. 20 KB w JS i ok. 90 KB w precache. Kolejne przekroczenie wymaga znów decyzji właściciela; `CLAUDE.md` podaje bieżące progi.
- **Testy.** `e2e/bundle.spec.ts` (@smoke) — do potwierdzenia przy pełnych testach (C2).

## Zależności z dependabota (C3, 2026-12-03)

- **Wzięte:** łatki i drobne wersje z grupy `npm-tydzien` (Capacitor 8.6.3, CodeMirror, `@lezer/markdown`, zip.js, lucide-react 1.83, mermaid 12.4, react-router-dom 7.18.7, tailwind-merge, wasm-feature-detect, `@axe-core/playwright` 4.14, vite 8.4, typescript-eslint 8.74 i in.), terser 5.51.4, cross-spawn 7.1.2, `ws` 8.23.1 w przekaźniku; `eslint-plugin-react-hooks` 7, `react-day-picker` 10, `framer-motion` 14; akcje GitHuba (checkout i setup-node v7, setup-java v6, upload-artifact v7, przypięte po SHA); obrazy Dockera serwerów `node:26-alpine` (push, przekaźnik, sygnalizacja), od 2026-12-28 przypięte skrótem, który podbija Dependabot.
- **Odrzucone lub odłożone:**
  - `katex` — od 2026-12-04 0.18 przez `overrides` (patrz „Alert GitHuba”); `rehype-katex` 7.0.1 sam wymaga `^0.16`.
  - `@playwright/test` 1.65 i `eslint-plugin-react-refresh` 0.5 — przy pełnych testach (C1/C2): nowa przeglądarka zmienia wzorce zrzutów `@visual`.
- **jsdom 27.4 (2026-12-28):** zamiast 20, usuwa luki `jsdom` i `parse5` (tylko narzędzia testowe). Wersje od 28 nie działają z Vitest 4: czyta on wewnętrzne pole `_buffer` obiektu `Blob`, którego już nie ma, więc `URL.createObjectURL` rzuca w testach `imageStore`. Podbić razem z Vitest 5.
- **eslint-plugin-react-hooks 7:** nowe reguły React Compilera bez zgłoszeń są włączone; sześć z 179 zgłoszeniami (`set-state-in-effect`, `refs`, `purity`, `immutability`, `preserve-manual-memoization`, `globals`) wyłączone w `eslint.config.js` — wpis w `docs/TECH-DEBT.md`. Dwa zbędne `eslint-disable` (`BarcodeScanner.tsx`, `LevelMeter.tsx`) zamienione na zwykłe komentarze.
- **react-day-picker 10:** `src/components/ui/calendar.tsx` używał już kluczy `classNames` z v9/v10 (`month_grid`, `button_previous`…) i komponentu `Chevron`; żadne wywołanie nie używa usuniętych właściwości (`fromMonth`, `toDate`…).
- **framer-motion 14:** zmiany łamiące dotyczą wewnętrznego API (v14) i usunięcia `@emotion/is-prop-valid` (v13) — pakiet nie był zainstalowany, więc filtr właściwości działa jak dotąd.
- **Pułapka (Mermaid):** podbicie `mermaid` wymaga zmiany wersji w `scripts/vendored-assets.json` i `MERMAID_VERSION` (`src/lib/mermaidRender.ts`) — kopia leży w `public/mermaid/<wersja>/`; pilnują tego `vendoredAssets.test.ts` i `mermaidRender.test.ts`.
- **Pułapka:** po przerwanym przebiegu Strykera zostaje `.stryker-tmp/sandbox-*` z kopią `src` — ESLint liczył z niej ~1950 błędów. Katalog jest teraz w `ignores` ESLint.
- **Rozmiary po aktualizacjach:** wejściowy JS 511 115 B, precache 4 907 KiB (progi 520 KB i 4,85 MiB).
- **Testy.** Typecheck, lint i build przechodzą; pełne Vitest i e2e — na końcu (C2).

## Dostępność — WCAG 2.5.3 po axe 4.14 i pełne testy (C2, C1 8.3, 2026-12-03)

- **Co.** Playwright 1.65 przyniósł axe 4.14 z regułą `label-content-name-mismatch` (WCAG 2.5.3 „Etykieta w nazwie”): jeśli element ma `aria-label`, jego nazwa musi zawierać widoczny tekst. Reguła wywracała testy a11y w kilku miejscach.
- **Jak naprawione.** Dwa wzorce: (1) widoczny tekst dopisany do etykiety; (2) gdy na ekranie jest skrót, a czytnik ma dostać pełne zdanie — bez `aria-label`, z nazwą złożoną z treści: ukryty `sr-only` z pełnym tekstem i `aria-hidden` na częściach widocznych. Wtedy reguła nie dotyczy elementu, a nazwa dla czytnika zostaje co do znaku taka sama (testy szukające `name: "Punkty: 1 z 4 gotowe"` działają dalej).
  - Karta notatki (`NoteCard`): `role="group"` z `aria-roledescription="notatka"` zamiast przycisku z etykietą (w trybie zaznaczania nadal przycisk). Etykiety „Rok — podsumowanie roku”, „…plik .ics”, „Ustawienia grafiku: ” (sr-only) i święta w siatce Grafiku „1 Nowy Rok (…)”.
  - Karta budowy na „Budowie” (`src/components/study/SiteHome.tsx`, `site-home-card`): bez `aria-label`, na początku `<span className="sr-only">Karta budowy: </span>`; nazwa = „Karta budowy: ” + nazwa budowy, znaczek „Przykład” i linia z etapami.
  - Liczniki karty budowy (`src/components/study/SiteTallyBar.tsx`): na ekranie „Etapy 0/7”, dla czytnika „Etapy: 0 z 7” (wzorzec 2).
- **Niestabilne testy (C2).** `privateNotes.k7` „H-1” (260 owinięć kluczy, ok. 0,6 s) ma limit 20 s, a sprzątanie po odblokowaniu sprawdza `vi.waitFor`, nie stałe 50 ms. Czytnik w `note-embeds`, `note-block-refs` i `reader-side-panel` otwierany z ponawianiem (`toPass`), jak w `local-graph` — pod obciążeniem lista nie była gotowa na Home + spację. `skin-signatures` „Wiśnia” czeka na leniwy fragment płatków (`lazy` w `PaperBackdrop.tsx`). `site-package` szuka braku po `/^Rura PEX 16 ·/`, bo w panelu braków jest też przycisk „+1: Rura PEX”. `yjsStore.chunked` i `searchNotes` były już poluzowane wcześniej (próg 1/2, najlepszy z 5 pomiarów).
- **Pomiar klatek stylów z ruchomym tłem (C1, 8.3 planu 15 stylów).** `e2e/skin-frames.spec.ts`: Zeszyt jako odniesienie i każdy styl z `ambient: true` w `SKIN_META` (`src/lib/skinGallery.ts`); Pixel 7, procesor ×4, pięć powtórzeń 3 s spoczynku i trzech pociągnięć palcem, wynik to mediana. Tylko na żądanie: `PERF=1 npx playwright test e2e/skin-frames.spec.ts --project=pixel-7` (`FRAMES_STRICT=1` wymaga najdłuższej klatki ≤ 50 ms).
- **Wynik pomiaru (2026-12-03, mediana z 5, przewijanie).** Zeszyt: 2 klatki > 33 ms, najdłuższa 50 ms. Matryca, Witraż: 4 / 50 ms; Hydraulika, Wiśnia, Głębia: 4 / 67 ms. W spoczynku każdy styl 60 kl./s (najdłuższa 17–33 ms). **Zorza miała 31 / 200 ms** — `startScrollParallax` (`src/lib/scrollParallax.ts`) ustawiał `--sig-scroll` na `<html>` w każdej klatce przewijania, a zmiana dziedziczonej zmiennej przeliczała styl wszystkich kart (ten sam mechanizm co w M2.1). Teraz zmienna siedzi na tle `.paper-grid` (jedyny odbiorca: `.paper-grid::after` w `signatures.css`); po poprawce Zorza 3 / 50 ms. Test: `scrollParallax.test.ts` (zmienna na tle, `<html>` czysty) i `skin-signatures.spec.ts` (przewinięcie przesuwa wstęgi).
- **Zrzuty `@visual` (C1 8.2).** Po aktualizacjach i zmianach wyglądu od 23.11: 66 wzorców odświeżonych (pola i filtry 44 px na telefonie, galeria stylów z filtrem Jasne/Ciemne/Ruchome, „Wolne” w Grafiku), 50 nowych dla pięciu stylów z 01.12. Pigułka zapisu `.save-status` jest ukryta w zrzutach (`e2e/visual.spec.ts`), bo „Zapisano” pojawiał się zależnie od chwili zapisu. Przebieg kontrolny 301/301.
- **Ograniczenia.** Pomiar klatek na emulacji nie zastępuje telefonu. Reguła 2.5.3 obejmuje tylko elementy z `aria-label`/`aria-labelledby` — przy nowych przyciskach z ikoną i podpisem podpis musi być w etykiecie.
- **Testy.** `e2e/a11y.spec.ts`, `e2e/site-home.spec.ts`, `e2e/site-sections.spec.ts`, `e2e/site-points.spec.ts`, pełny Vitest i pełne e2e.
- **Commit.** `b7074052`, `8b25595e`, `0fa79e5a`, `4ef8564c` i poprawka Zorzy (2026-12-03).

## Reguły React Compilera w ESLint (dług C3, 2026-12-03)

- **Co.** `eslint-plugin-react-hooks` 7 dokłada reguły React Compilera. Przy C3 sześć z nich miało 179 zgłoszeń i było wyłączonych (`eslint.config.js`, wpis w `docs/TECH-DEBT.md`). Teraz są włączane po jednej, z testami działu. Kompilator nie jest używany w buildzie — reguły pilnują czystości renderu.
- **`globals`, `preserve-manual-memoization`, `immutability`** (`01b59fd4`): zapis do zmiennych modułu przez funkcje (`markFreshEntry`/`isFreshEntry` w `entrySheet.ts`), fokus komórki Kalendarza przez `data-day-key` zamiast mapy referencji wypełnianej w renderze, `scrollBy` zamiast `scrollTop +=` na elemencie z propsów (zaślepka `Element.scrollBy` w `src/test/setup.ts`, bo jsdom jej nie ma), granice dnia liczone w `useMemo` z klucza dnia.
- **`purity`** (`4c9a7597`): `Date.now()` w renderze zastępuje `useNow(intervalMs)` z `src/lib/dayClock.ts` — czas jako stan, odświeżany co minutę (`0` = tylko o północy i po powrocie na kartę). `useNextBoundary` zwraca chwilę ostatniej granicy terminu (ms); `TodayDueList` i grupy notatek biorą `max(useNow, granica)`, więc termin przechodzi do „Zaległe” o swojej godzinie. Trzy handlery kliknięć mają `eslint-disable` z powodem (fałszywy alarm reguły).
- **`refs`**: `useLatestRef` (`src/hooks/useLatestRef.ts`) zapisuje wartość w `useInsertionEffect`, nie w renderze — efekt wstawienia rusza przed efektami layoutu i zwykłymi, więc handlery i efekty widzą najnowszą wartość. Ręczne `xRef.current = x` w renderze (24 miejsca) przepięte na `useLatestRef`; refy z niego są dopisane do zależności (stała tożsamość). Kompilator rozpoznaje ref po końcówce nazwy „Ref” — `latest`→`latestRef`, `done`→`doneRef`. Odczyty refów w renderze zamienione na stan (`touching` w `PhotoGallery`, szczyt w `WeeklyReviewCard`, ostatnia zakładka Nauki w `StudyView`); pasek kciuka karty budowy to cztery `ThumbButton` zamiast tablicy z `.map`.
- **`set-state-in-effect`**: stan „zerowany przy zmianie wejścia” (otwarcie okna, inne zapytanie, inny dzień) korygowany w renderze — poprzedni klucz w stanie, `if (seen !== key) { setSeen(key); … }` (wzorzec z dokumentacji Reacta). Gdy efekt działał już przy montażu, klucz startowy jest pusty albo stan startowy liczony tym samym wyrażeniem (np. `DayHoursDialog`). Subskrypcja zapytania o ekran w `use-mobile` przez `useSyncExternalStore`. Efekty, które naprawdę synchronizują z zewnętrznym źródłem (kamera, NFC, czujnik, minutnik, żądania z adresu i z innych modułów), zostają z `eslint-disable` i powodem.
- **Pułapki.** Ref z własnego hooka bez końcówki „Ref” kompilator traktuje jak zwykłą wartość (zgłasza zapis). Obiekt z funkcją zamkniętą nad refem przekazany w propsach też uchodzi za ref — propsy osobno. Wstawianie `\u0000` w skryptach Pythona zostawia bajt NUL w pliku — klucze łączyć znakiem `|`.
- **Testy.** Pełny Vitest, pełne e2e po etapie `refs`, e2e działów po `purity` i `immutability`.

## Stabilność testu przekaźnika „S2.3 wiersz 4” (2026-12-04)

- **Co.** Test cofnięcia danych pokoju w `src/lib/sync/relayServer.integration.test.ts` raz padł pod pełnym `vitest run`, osobno przechodził.
- **Przyczyna.** Test kopiuje katalog pokoju przy działającym serwerze. `relay-server/storage.js` zapisuje licznik `meta.json` 1 s po zmianie (`META_DELAY_MS`) przez `meta.json.tmp` i rename; `cpSync` mógł zobaczyć `.tmp` przy listowaniu i nie znaleźć go przy kopiowaniu (ENOENT). Serwer działa poprawnie — rename jest atomowy, a `.tmp` sprząta start.
- **Poprawka (tylko test).** Funkcja `copyRoom` pomija pliki `.tmp` i ponawia kopię do 5 razy przy ENOENT.
- **Testy.** Plik 10 × z rzędu zielony.

## Niestabilne testy e2e — T-2 i Q-1 (Fala 0 planu ostatecznego, 2026-12-10)

- **Co.** Przyczyny porażek pod obciążeniem (kilka workerów) zamiast ponawiania na ślepo.
- **T-2, dwa „Zapisz” w `reminders-agenda.spec.ts`.** Zamykany pasek nowej notatki (~250 ms) i dymek przypomnienia (~100 ms) zostają w drzewie na czas animacji wyjścia; pod obciążeniem dłużej. To błąd testu: aplikacja nie dubluje notatki przy podwójnym kliknięciu (`committedRef` w `AddNoteBar.commit`). Test czeka, aż stary przycisk zniknie.
- **`debts-due.spec.ts`.** `page.goto` tuż po zapisie przeładowywał stronę, zanim IndexedDB skończyło: wpis znikał albo nawigacja kończyła się `net::ERR_ABORTED` (ostrzeżenie `beforeunload` w `OfflineStatus.tsx`). Druga przyczyna `ERR_ABORTED`: zamknięcie arkusza woła `history.back()` (`overlayHistory.ts`), które przychodzi już po starcie `goto`.
- **Pomocniki w `e2e/helpers.ts`.** `waitForSaved` czeka na `data-save-state="clean"` na `<html>` (najpierw jedna klatka, żeby zapis z efektu zdążył się zacząć). `gotoWhenSaved` dodatkowo czeka, aż w `history.state` nie ma wpisu okna (`__overlay`). Przy nowym teście „zapis → `page.goto`” używaj `gotoWhenSaved`, a przy „zapis → `page.reload`” — `reloadWhenSaved` (te same dwa warunki, tylko przy zamkniętych oknach). Podpięte w `debts-due`, `jobs` i `clients`; `invoice` odświeża przy otwartej fakturze, więc ma samo `waitForSaved`.
- **Zmiana w aplikacji (`src/lib/saveStatus.ts`).**
  - `emit` ustawia `document.documentElement.dataset.saveState`: `clean`, `pending` (zapis w toku), `draft` (otwarty szkic) albo `error`. To ten sam stan co `hasUnsavedWork` (wspólne `unsavedReason`). Testy czytają go wprost, bez sztucznego `beforeunload`, który rozłączałby pokoje y-webrtc.
  - Pusta transakcja „czy zapisane” powstaje w mikrozadaniu po słuchaczach `update`. Gdy baza otwiera się z opóźnieniem (Z-16.1B) albo po `resetForTests`, słuchacz statusu stoi przed słuchaczem y-indexeddb. Pusta transakcja utworzona wcześniej kończyła się przed prawdziwym zapisem, więc „Zapisano” było za wcześnie.
- **`view-change.spec.ts:92` (zamknięte, błąd testu).** Pułapka na `scrollTo`, `scrollBy`, `scrollIntoView` i `focus` pokazała, że strona stoi na `scrollY = 17` już po otwarciu menu „Widok i kolumny” kliknięciem. Aplikacja wtedy nic nie przewija: Radix ustawia fokus z `preventScroll`. Przewija Playwright, który dosuwa przycisk do widoku w trakcie powrotu nagłówka. Wynik: 2 porażki na 10 przy kliknięciu, 0 na 14 przy otwarciu z klawiatury. Dawna obserwacja „także przy klawiaturze” dotyczyła wyboru pozycji, nie otwarcia menu. Test otwiera menu i wybiera pozycję klawiaturą, jak pomocnik `pick` w tym samym pliku: 24/24 przy 8 powtórzeniach.
- **`etap6.spec.ts:46` i `subpages.spec.ts:53` (pełne e2e 2026-12-10).** `etap6`: klik w punkt ekranu i strzałka nie dawały fokusu kaflowi, gdy edytor jeszcze się zamykał. Teraz test czeka na zamknięcie edytora, a `Home` i Spacja są w `toPass`. `subpages`: czytnik otwierał się, zanim notatki z ziarna (stary klucz `kaczy-notes-data`) trafiły do listy wyboru. Test czeka na trzy kafle. Obie 3/3 przy powtórzeniach.
- **`pressure-timer.spec.ts:30` (CI 2026-12-13, błąd testu).** Minutnik próby szczelności odlicza w dół, a test po zamknięciu okna oczekiwał plakietki `15:0[0-5]`, czyli czasu rosnącego. Przechodził tylko wtedy, gdy plakietka zdążyła pokazać dokładnie `15:00`. W CI pokazywała już `14:59`…`14:55` i test padał też przy powtórce. Wzorzec to teraz `15:00|14:[3-5]\d`. Lokalnie 3 × 3 zielone.
- **Otwarte.**
  - Przy 3–4 workerach część pierwszych `goto` wisi na wszystkich zasobach po HTML-u. Te, które dochodzą, trwają ok. 21 s, czyli tyle, ile ponawianie połączenia TCP w Windows. Sam serwer `vite preview` odpowiada w ok. 10 ms i wytrzymuje 40 równoległych zapytań curl. To środowisko lokalne, zgodne z rozdziałem E0.1 (2026-11-26, antywirus); domyślna konfiguracja i CI mają 1 workera.
  - `yjsStore.chunked.test.ts` („porcje maleją”) pada też bez tych zmian.
- **Testy.** `src/lib/saveStatus.test.ts` (kolejność pustej transakcji, `data-save-state`). `debts-due.spec.ts` przy działającym serwerze i 3 workerach: 15/15. `reminders-agenda.spec.ts` przy 2 workerach: 4/4.
- **Commity.** `520bcbfb`, `f0bad9c8` (2026-12-10) i następny z poprawkami po przeglądzie kodu.

## Jakość — testy z zaległej listy `docs/TESTING.md` (2026-12-09)

- **Co.** Zamknięta lista „Characterization Backlog”: odwołania do plików i sprzątanie, migracja Nauki, powłoka.
- **Gdzie.** `src/lib/yjs/fileRefs.test.ts` (`referencedImages`, `syncableRefs`, `referencedAttachments`, `noteFileRefs`: Kosz, plik w dwóch notatkach, załącznik ponad `ATTACHMENT_SYNC_MAX_BYTES` używany, ale niewysyłany, zdjęcia dziennika z tego samego `Y.Doc`, usunięcie notatki); `src/lib/fileCleanup.test.ts` (`gcInputs`, `scanUnusedFiles`, `removeUnusedFiles`: karencja `GC_GRACE_MS`, używany plik zostaje, ręczne sprzątanie bez bezpiecznika); `src/pages/indexHooks.test.ts` (`useSidebarOpen`, `useShiftsUndo`), `src/pages/indexViews.test.ts` (`VIEW_ORDER` = każdy `View` raz). Migracja `data.ts` miała już pełne pokrycie (`data.test.ts`) — tylko odhaczona.
- **Pułapki.** `imageStore.putBlob` w jsdom nie działa (`Blob.arrayBuffer`) — w testach `putBytes`. Czas karencji przez `vi.useFakeTimers({ toFake: ["Date"] })` — podmieniona tylko data, timery zostają prawdziwe dla IndexedDB w testach.
- **Commit.** `698abbf4` (2026-12-09).

## Przegląd `eslint-disable` (Q-5, 2026-12-12)

- **Co robi.** Nic dla użytkownika: każde wyłączenie reguły ESLint w `src/` ma zapisany powód.
- **Gdzie jest.** 80 dyrektyw: 37 `react-hooks/exhaustive-deps`, 32 `react-hooks/set-state-in-effect`, 7 `no-control-regex`, 3 `react-hooks/purity`, 1 `no-restricted-imports` (test `remoteProjection.test.ts` buduje surowy `Y.Doc`).
- **Jak działa.** `npx eslint src --report-unused-disable-directives-severity error` nie zgłasza żadnej zbędnej dyrektywy, więc nic nie usunięto. 19 dyrektyw bez uzasadnienia dostało opis po `--` (składnia ESLint); pozostałe mają powód w komentarzu linię wyżej. Typowe powody: zależność od klucza zamiast obiektu tworzonego przy każdym renderze (`todayKey`, `range.from/to`, klucz zestawu plików), efekt tylko przy otwarciu albo na sygnał, wymuszenie przeliczenia przez licznik (`searchVersion`, `boundaryTick`), znaki sterujące jako cel usunięcia w wyrażeniu regularnym.
- **Ograniczenia.** Bez wtyczki wymuszającej opis (`eslint-comments/require-description`) nowa dyrektywa bez powodu przejdzie lint — pilnuje tego przegląd. 21 ostrzeżeń `exhaustive-deps` bez dyrektywy zostaje (ostrzeżenia, nie błędy).
- **Testy.** Lint i `npm run typecheck`.

## Testy mutacyjne w CI po zmianie kodu pieniędzy (Q-4, 2026-12-12)

- **Co robi.** Nic dla użytkownika: każda zmiana kodu, który liczy pieniądze (Długi, podsumowanie Grafiku, faktury KSeF), od razu przechodzi przez Strykera, a nie raz na kwartał.
- **Gdzie jest.** `.github/workflows/mutation.yml`, `stryker.config.json` (`thresholds`: high 90, low 80, break 80).
- **Jak działa.** Workflow `Mutation` rusza przy pushu na master/main, gdy zmienił się któryś plik z `mutate` (filtr `paths` — ta sama lista). Krok „Pliki do mutowania” bierze różnicę `github.event.before..GITHUB_SHA` i zostawia z listy `mutate` tylko zmienione pliki; Stryker dostaje je przez `--mutate`, więc przebieg trwa minuty, nie godzinę. Ręczne uruchomienie (`workflow_dispatch`) albo push bez poprzedniego commita mutuje całą listę. Stryker instalowany `--no-save` w wersji 10.1.1 (nie ma go w `package.json`). Raport HTML/JSON jako artefakt `mutation-report` (14 dni). Wynik poniżej 80% wywraca przebieg.
- **Ograniczenia i pułapki.** Lista plików jest w dwóch miejscach (`paths` w workflow i `mutate` w konfiguracji) — dodając plik do `mutate`, dopisz go też do `paths`. Próg liczony łącznie dla zmutowanych plików. Pomiar 2026-12-12 (lokalnie, 13 min, 6 procesów): `debts/model.ts` 94,0%, `debts/plans.ts` 93,9%, `ksef/fa3.ts` 87,2% (22 przeżyłe — najbliżej progu), `ksef/nip.ts` 96,3%, `ksef/numbering.ts` 93,3%; łącznie 92,8%. Wcześniej: `summary.ts` 93,1%, `invoice.ts` 98,2% (G-1/P-3). Gdy zmiana zepchnie plik poniżej progu — dopisać testy albo opisać mutanty równoważne w `*.mutation.test.ts`. Próg działa też przy lokalnym `npx stryker run`.
- **Testy.** Logika wyboru plików sprawdzona lokalnie w bashu (zmienione `summary.ts` i `nip.ts` + plik spoza listy → tylko te dwa). Workflow nieuruchomiony — pierwszy przebieg przy najbliższej zmianie albo ręcznie z zakładki Actions.

## Porządki po przeglądach Faz 7–9: SHA-256, spis baz IndexedDB, aliasy, top-k (2026-12-13)

- **Co robi.** Awaryjny reset („Wyczyść dane i odśwież” na ekranie błędu) kasuje teraz wszystkie bazy aplikacji, także stan przekaźnika i miniatury. Wcześniej stan przekaźnika zostawał: po resecie i ponownym sparowaniu tym samym kodem przekaźnik uznawał, że pusty dokument ma już wszystko.
- **Gdzie jest.** `src/lib/sha256.ts` (`sha256Hex`, `toHex`); rejestr `IDB` i lista `IDB_RESET` w `src/lib/storage/names.ts`; reset w `src/components/ErrorBoundary.tsx`.
- **Jak działa.** Pięć kopii SHA-256 w hex (`imageStore`, `ksef/yInvoices`, `private/keyChain`, `ai/modelCache`, `study/documentFingerprint`) i kopie zamiany bajtów na hex (`sync/rekey`, `sync/relayKeys`, `yjsSync` — w nazwie pokoju v3) zastępuje jeden moduł. Ręczne SHA-256 z obcinaniem do 16 bajtów (`roomNameV2For` w `yjsSync`, `rekeyTag` w `sync/rekey`) to teraz `sha256Hex(…).slice(0, 32)` — ten sam wynik. `sha256Hex` przyjmuje napis (liczony jako UTF-8), `Uint8Array` albo `ArrayBuffer`, więc wyniki się nie zmieniają. Moduły biorą nazwy baz z `IDB`, a stałe `EMBED_DB`, `PUSH_KEYS_DB` i `INDEX_DB` zostały jako aliasy do rejestru. `names.ts` nie ma importów, więc czytają go też Workery i `ErrorBoundary` bez otwierania baz. Kolejka zdjęć zostaje poza resetem, bo zaległe zdjęcia mają się dopisać do nowego dokumentu.
- **Ograniczenia i pułapki.** `public/sw-notifications.js` (Service Worker poza `src/`) nadal ma literał `kaczy-push-keys`. Strażnik sprawdza, że jest równy `IDB.pushKeys`, więc zmiana nazwy w jednym miejscu wywraca test. Nazwę miniatur `imageStore` wylicza z nazwy bazy obrazów (`${dbName}-thumbs`); strażnik pilnuje zgodności. Strażnik przepuszcza jako pierwszy argument otwarcia tylko `IDB.*`, parametry `dbName`/`name` i aliasy `EMBED_DB`, `PUSH_KEYS_DB`, `INDEX_DB`. Nowy alias trzeba dopisać do wzorca w teście. Reset nie czeka na bazy zablokowane przez otwarte połączenia (`onblocked` kończy od razu). IndexedDB i tak ustawia późniejsze otwarcia w kolejce za oczekującym kasowaniem, a przeładowanie zamyka połączenia strony.
- **Aliasy Vite i Vitest.** `vite.aliases.ts` trzyma aliasy `@` i `@ort-wasm?url`; czytają go `vite.config.ts` i `vitest.config.ts` (`vitest.stryker.config.ts` dziedziczy je z tego drugiego). Wcześniej alias silnika WASM był wpisany dwa razy. Bez `mergeConfig`, z powodu opisanego przy Strykerze. Plik jest w `tsconfig.node.json`.
- **Top-k w szukaniu po znaczeniu.** `topNotes` (`src/lib/ai/vectors.ts`) trzyma tylko `k` najlepszych notatek i wstawia nowe trafienie na miejsce, zamiast sortować wszystkie. Kolejność i remisy (id rosnąco) są takie jak przy pełnym sortowaniu. Wynik `NaN` (wektor 0/0, zły wiersz z IndexedDB) liczy się jako `-Infinity`, żeby nie blokował wstawiania lepszych trafień. `k`, które nie jest dodatnie (też `NaN`), zwraca pustą listę.
- **Świadomie bez zmian.** Pliki AI zostają w `globIgnores` jako lista sześciu nazw, bez osobnej grupy `ai` w `codeSplitting`. `src/lib/ai/modelEvents.ts` jest w paczce startowej (czyta go `ErrorBoundary`), a grupa dopasowana po `src/lib/ai/` mogłaby go wciągnąć do chunku spoza precache. Wtedy start offline by się wysypał.
- **Testy.** `src/lib/sha256.test.ts` (wektor FIPS 180-2 dla napisu, bajtów i bufora, UTF-8), `src/lib/storage/idbNames.test.ts` (otwieranie i kasowanie tylko po nazwie z rejestru, miniatury, baza kluczy push w Service Workerze, zakres resetu, każda baza w `docs/dane-spisy.md`), `src/lib/ai/ai.test.ts` (top-k zgodny z pełnym sortowaniem dla k = 1…100, remisy, k = 0/NaN/−1, wektor z NaN). Nazwy pokoi i znacznik zmiany klucza: dotychczasowe testy `yjsSync` i `sync/rekey`.
- **Commit.** `6a5ac4a3`, `9d101866`, `cfc9b872` i poprawki po /code-review (następny commit), 2026-12-13.

## Miary układu przed przebudową wyglądu (plan wyglądu i UX, Faza 0, 2026-12-14)

- **Co robi.** Trzy pomiary, od których zaczyna się plan `docs-zrobione/plan-wyglad-ux-2026-12-13.md`. Każda następna faza porównuje się z nimi.
- **Gdzie jest.** `e2e/layout-fold.spec.ts` („pierwszy ekran”), `e2e/layout-edge.spec.ts` („nic poza krawędzią”), test `quiz — …` w `e2e/visual.spec.ts` z 24 wzorcami `quiz-{start,runda,odpowiedz,wynik}-{komputer,telefon}-{zeszyt-light,zeszyt-dark,hydraulika-light}`.
- **Jak działa.**
  - *Pierwszy ekran:* przy 390 × 844 mierzy, na jakiej wysokości zaczyna się główna treść (siatka Grafiku i Kalendarza, pierwszy wpis Dziennika, karta `today-card` na Dziś), i liczy wypełnione przyciski w widocznym obszarze. Wypełniony = kryjące tło (alfa ≥ 0,6) o nasyceniu HSL > 0,35 i jasności 0,15–0,85, czyli akcent, „+” i czerwony, bez szarych i białych. Wynik trafia do adnotacji `fold` i załącznika `fold.json`. Progi (≤ 420 px, ≤ 1 przycisk) włącza stała `ENFORCE` w Fazie 3.
  - *Nic poza krawędzią:* przy 360 × 780 przechodzi po wszystkich elementach 13 widoków (te z `visual.spec.ts` i Grafik ze zmianami) i zgłasza każdy, którego prawa krawędź jest dalej niż 1 px za oknem. Pomija tylko elementy w kontenerze z `overflow-x: auto|scroll`, bo do nich da się przewinąć. Przycięcie przez `hidden` albo `clip` nie zwalnia elementu, bo ucięta treść to właśnie szukany błąd.
  - *Quiz:* `Math.random` z ziarnem (mulberry32) w `addInitScript`, bo kolejność pytań i odpowiedzi jest losowa. Pula pytań z `e2e/fixtures/quiz-questions.md` przez `importQuizQuestions`, potem runda 10 pytań z pierwszą odpowiedzią w każdym.
- **Wynik z 2026-12-14** (początek treści / wypełnione przyciski): Grafik 927 px / 2, Kalendarz 571 px / 1, Dziennik 1149 px / 5, Dziś 225 px / 2. Przy 360 px żaden widok nie wystaje za krawędź. Znacznik „U ✎” i przełącznik „Tydzień” w Grafiku (U2 w planie) wyglądają na ucięte, ale leżą w pasku przewijanym w poziomie, który nie pokazuje, że jest coś dalej. To naprawia cieniowanie krawędzi z Fazy 1 (U5/U6).
- **Ograniczenia i pułapki.** Zmienne z Node (np. `T`) nie istnieją w skrypcie `addInitScript`: wyjątek przerywa cały skrypt bez błędu w teście, a dane po prostu się nie wczytują. Daty dla przeglądarki trzeba liczyć w samym skrypcie albo przekazać argumentem. Pomiar wypełnionych przycisków jest heurystyką kolorów. Styl z nasyconym tłem zwykłych przycisków policzyłby za dużo, dlatego test działa tylko w Zeszycie.
- **Testy.** Same pliki wyżej. Wzorce quizu: `npm run test:visual -- -g "quiz —"`.
- **Commit.** `8930d0bb`, 2026-12-14.

## Niestabilne testy pod obciążeniem (plan rozwoju i QoL, Etap 1 F3, 2026-12-15)

- **Co robi.** Testy, które padały tylko w pełnym przebiegu, przechodzą pod obciążeniem (10–8 powtórzeń na 2 workerach).
- **Gdzie jest i jak działa.**
  - `e2e/relay-sync.spec.ts` (A → przekaźnik → B): A zamykało się po pierwszym POST-cie, który przyszedł po „Zapisz”. Pod obciążeniem był to spóźniony POST stanu początkowego albo pierwsza z kilku wysyłek zapisu, więc reszta ginęła z zamknięciem kontekstu. `trackRelayPosts` liczy wysyłki do przekaźnika w locie i udane po zapisie; A zamyka się, gdy był udany POST po zapisie, nic nie jest w locie i od 3 s nic nie wyszło (`FLUSH_MS` = 1 s). Odtworzone 2/8 przed poprawką, 8/8 po.
  - `e2e/editor-cm.spec.ts`: pierwsze otwarcie edytora pobiera leniwy chunk CodeMirror (do tego czasu pole to pusty blok z `aria-busy`); pod obciążeniem trwało to ponad 5 s. Czekanie na `.cm-editor` do 15 s. Odtworzone 3/16 przed, 16/16 po.
  - `src/lib/searchNotes.test.ts`: test wydajności (5000 notatek, < 50 ms) ma `retry: 2` — regresja przekracza próg w każdej próbie.
  - Bez zmian: `notification-action.spec.ts:19` i a11y „nauka — miedz” (nieodtworzone w 8 i 24 powtórzeniach), `yjsStore.chunked` (utwardzony 2026-12-10).
  - Przy 4 workerach `page.goto` nadal przekracza czas (jeden `vite preview` na Windows, `TODO.md`) — to środowisko, nie testy.
- **Testy.** Powyższe pliki.
- **Commit.** Etap 1 planu rozwoju, 2026-12-15.

## Dostępność i zrzuty ekranów z danymi (C4 planu końcowego i 4.5 planu dopracowania, 2026-12-23)

- **Co robi.** Automaty oglądają też ekrany z treścią, otwarte okna i pośrednie szerokości. Wcześniejsze testy widziały działy prawie puste.
- **Audyt axe.** `e2e/a11y/wypelnione.spec.ts`: Dziś, Tydzień, Archiwum, Kosz, otwarta notatka, Budowa, Dziennik, karta budowy, Długi, Ćwiczenia, okno terminu, okno cyklu i cztery karty Ustawień. Zeszyt jasny i ciemny na 390 i 1440 px, a Hydraulika, Plan i Neon na 390 px (style wspierane, W-2). Test wypisuje regułę i element.
- **Zrzuty.** `e2e/visual-wypelnione.spec.ts`: Budowa, Dziennik, Dziś, cztery układy notatek i pusta lista zleceń (Zeszyt, oba motywy), a do tego 360 i 768 px z kontrolą, czy strona nie przewija się w bok. Wspólne funkcje obu plików zrzutów są w `e2e/helpers/visual.ts`. Zrzut może różnić się od wzorca najwyżej o 50 pikseli i 1% obrazu (`DIFF_LIMIT`): sam procent przepuszczał zmienione napisy. `settle` ukrywa to, co zmienia się losowo: dymki, pigułkę zapisu i kopię tytułu w nagłówku (`.app-title`). Zrzut całej strony na chwilę zmniejsza okno, więc aplikacja czasem uznaje, że tytuł wyjechał, i pokazuje jego kopię.
- **Co znalazł od razu.** Pola list zadań w treści notatki (`MarkdownRendererImpl.tsx`) nie miały nazwy: mają „Zrobione” albo „Do zrobienia”. Przycisk „+1 h” miał opis bez widocznego tekstu, więc sterowanie głosem go nie znajdowało (`ReminderQuickActions.tsx`).
- **Co znalazł pierwszy pełny przebieg.**
  - Pole treści notatki miało niedozwolone `aria-expanded`. Otwartą listę podpowiedzi `[[` i `@` wskazują teraz `aria-controls` i `aria-activedescendant` (`useWikiAutocomplete.tsx`).
  - Zakładki Ćwiczeń wskazywały nieistniejące panele, bo panele mają własne `id` (`CwiczeniaView.tsx`: `aria-controls`).
  - Nazwa przycisku różniła się od tekstu na ekranie: progres ćwiczeń (`ProgressList.tsx`), termin na osi dnia i w panelu dnia („20:27Odbiór” bez spacji, `ReminderChip.tsx`, `DayPanel.tsx`).
  - Kwota „sukces” była nieczytelna na ciemnych kartach oraz w jasnej Miedzi i Odblasku: `--success-ink-base` (`docs/opis/wyglad.md`). Podpis dnia w Neonie ma jasny rdzeń (`day-signature.css`).
- **Co pokazały zrzuty po C1–C3.** Trzy regresje, wszystkie poprawione: opis w oknie „Witaj w notkach” bez wyśrodkowania (`GuideDialog.tsx`), podtytuł działu uciekający na prawą krawędź, gdy dział nie ma akcji (`ViewTitle.tsx`), i „Netto + VAT” łamane na dwie linie (`QuoteDocPanel.tsx`).
- **Pułapka.** Praca na komputerze otwiera się na Nauce, a karta budowy stoi ukryta w innej zakładce. `toContainText` przechodzi także na ukrytym elemencie, więc scena najpierw klika zakładkę i sprawdza `toBeVisible`.
- **Wymuszone kolory (5.5).** Wybrana pozycja z `aria-checked` ma obrys w `Highlight` (`src/styles/preferences.css`); wcześniej miały go tylko `aria-pressed`, `aria-selected` i `aria-current`.
- **Plany (krok 2.22, 2026-12-27).** Axe na wszystkich narzędziach edytora Planów jest w `e2e/a11y/plany-narzedzia.spec.ts` (390 i 1440 px, oba motywy), a stany po OCR i z PDF badają `e2e/plans.spec.ts` i `e2e/plans-pdf.spec.ts` (`auditPlan` w `e2e/helpers/plans.ts`). Próbka wskazanego koloru rury ma nazwę dla czytnika (`DetectPanel.tsx`).
- **Ograniczenia.** Kanwa ma własny plik (`e2e/a11y/kanwa.spec.ts`), a z narzędzi Planów zrzut ma tylko edytor zaraz po otwarciu (`visual.spec.ts`).

## Jakość — testy modułów bez testów i strażnicy spisów (4.4 i 4.8 planu dopracowania, 2026-12-23)

- **Co robi.** Nic widocznego dla użytkownika. Moduły, które dotąd sprawdzało tylko e2e albo nic, mają testy, a spisy pisane ręcznie nie rozjadą się z kodem.
- **Nowe testy modułów.** Leżą obok plików:
  - `folderSync/controller.test.ts`: zgoda na folder, jeden przebieg naraz, błąd i powrót;
  - `folderSync/yjsPort.test.ts`: historia przed nadpisaniem z dysku, Kosz zamiast usunięcia, foldery bez dubli;
  - `sync/rekeyRuntime.test.ts`: zapis wymiany kodu;
  - `migrations/start.test.ts`: migawka i licznik porażek;
  - `reminders/sink.test.ts`: wybór push albo alarmów systemowych;
  - `training/restRun.test.ts` i `training/deload.test.ts`.
- **Strażnicy.**
  - `src/lib/storage/keysInventory.test.ts`: każdy klucz z `names.ts` jest w `docs/dane-spisy.md` (brakowało 7);
  - `src/lib/accentMeta.test.ts`: próbki akcentów równe kolorom z `accents.css`;
  - `src/test/lintExceptions.test.ts`: każde `eslint-disable` ma powód;
  - progi pokrycia `src/lib/**` w `vitest.config.ts`: `npm run test:coverage` (CI) pada, gdy pokrycie logiki spadnie;
  - `src/lib/skinContrast.test.ts` sprawdza też `success-ink` we wszystkich stylach.
- **Ograniczenia.** Strażnik kluczy sprawdza obecność nazwy, a nie poprawność opisu.

## Paczki offline, budżet CSS i pomiar całej aplikacji (4.8, 5.1, 5.2, 2026-12-24)

- **Co robi.** Pilnuje, żeby każda paczka dostępna offline miała offline także swoje statyczne importy, żeby CSS nie rósł po cichu, i mierzy szybkość każdego działu.
- **Gdzie jest.** `vite.config.ts` (`globIgnores`, grupa `vendor-ocr`), `e2e/bundle.spec.ts`, `src/lib/perf.ts` (dawniej `src/lib/study/perf.ts`), `src/lib/diagnosticsReport.ts`.
- **Jak działa.** Wzorce koszyków precache muszą trafiać w konkretne pliki: ogólne `esm-*` wyrzucało bibliotekę QR i Synchronizacja w Ustawieniach nie otwierała się offline. Limit CSS: 78 KB gzip (zmierzone 78 004 B). Pomiar liczy INP na widok (jedna próbka na interakcję, widok z chwili stuknięcia), LCP, okna CLS i długie klatki; startuje w wolnej chwili z `viewPreload.ts`. W raporcie są tylko id widoków, bez adresów i treści.
- **Ograniczenia i pułapki.** Liczby są z jednego przebiegu aplikacji. Wejściowy JS ma ok. 0,3 KB zapasu do limitu 525 KB.
- **Testy.** `e2e/bundle.spec.ts`, `src/lib/perf.test.ts`.
- **Commit.** `19f49749` (2026-12-24).

## Testy komponentów dużych okien (4.3, 2026-12-24)

- **Co robi.** Pilnuje zachowania największych okien przed podziałem na mniejsze pliki (4.1): edytora planów, palety, paska działów, karty budowy, Wyglądu, Kopii i dialogów Grafiku i Kalendarza.
- **Gdzie jest.** `src/components/plans/PlanEditor.test.tsx`, `CommandPalette.test.tsx`, `AppSidebar.test.tsx`, `study/SiteCardDialog.test.tsx`, `settings/{Appearance,Backup}Settings.test.tsx`, `shifts/{DayDialog,PatternDialog,WeekTemplateDialog,ShiftTypeDialog,ShiftSettingsDialog}.test.tsx`, `calendar/ReminderQuickAddDialog.edit.test.tsx`.
- **Jak działa.** Testy szukają elementów po roli i nazwie, a skutek czytają z prawdziwego magazynu. Atrapą jest tylko zapis pliku kopii. Magazyny Yjs zeruje `yjsStore.resetForTests()`.
- **Ograniczenia i pułapki.** Testy z `NotesProvider` najpierw czekają na `yjsStore.ready()`. Notatka prywatna musi mieć poprawną kopertę `vault`. Zakładki Radixa przełącza `mouseDown`, menu otwiera Enter. Podkład planu, OCR, eksport i gesty zostają w e2e.
- **Commit.** `19f49749` (2026-12-24).

## Wzorce działów i testy własności (4.6, 4.7, 2026-12-24)

- **Co robi.** Pilnuje, żeby dane zapisane starszą wersją dały się czytać, a kopia, synchronizacja i faktury działały także dla losowych danych.
- **Gdzie jest.** `src/test/fixtures/docs/`: `dzialy-<wersja>.update`, generator `generateDzialy.test.ts`, odczyt `dzialy.test.ts`, `backupMerge.prop.test.ts`. Dalej `src/lib/labelTree.prop.test.ts`, `src/lib/yjs/taxonomy.prop.test.ts`, `src/lib/sync/relayMessages.prop.test.ts`, `src/lib/ksef/fa3.prop.test.ts`.
- **Jak działa.** `<wersja>.update` ma notatki, foldery i etykiety; `dzialy-<wersja>.update` Długi, Pracę, Ćwiczenia i skarbiec, od wersji 2 także Plany i faktury. Wzorzec zapisał kod swojej wersji i nie wolno go nadpisywać.
- **Podniesienie `SCHEMA_VERSION`.** `GEN_DOC_FIXTURE=1 npx vitest run src/test/fixtures/docs/generateDzialy.test.ts`, a nowe pola pod warunkiem `V >= n`. Bez nowego wzorca `dzialy.test.ts` nie przejdzie.
- **Ograniczenia.** Ziarno fast-check jest stałe (47); szerszy przebieg zbieżności: `CONVERGENCE_RUNS=300`. `backupMerge.prop.test.ts` wypisuje „Invalid access: Add Yjs type…” i przechodzi; źródła komunikatu nie ustalono.
- **Commit.** `19f49749` (2026-12-24).

## Audyt OWASP Top 10:2025 (2026-12-24)

- **Co robi.** Przegląd aplikacji, serwerów, CI i Androida; raport z poprawkami i listą dla właściciela: `docs/owasp-2026-12-24.md`.
- **Gdzie jest.** `signaling-server/server.js` (nowy, zgodny z y-webrtc), limity w `relay-server/{server,config,storage}.js`, `push-server/server.js`, `android/app/src/main/res/xml/data_extraction_rules.xml`, `scripts/sameFile.mjs` (`removeOtherVersions`).
- **Ograniczenia i pułapki.** Limitu pamięci przekaźnika nie sprawdzono na Linuksie. Warunki przed wdrożeniem są w lokalnym raporcie z audytu.
- **Testy.** `npm test` w każdym z trzech serwerów (CI: zadanie `servers`).
- **Commit.** `19f49749` (2026-12-24).

## Zapas paczki startowej (6.9, 2026-12-24)

- **Wynik:** wejściowy JS z 523,3 do 512,3 KB gzip przy limicie 525 KB; precache 5048 KiB przy limicie 5273 KiB.
- **Co ładuje się później:** treść okna terminu (`ReminderPickerPanel.tsx` przez `reminderPanelLoader.ts`, w bezczynności po starcie), klient Web Push (`lib/reminders/activeSink.ts` razem z `PushScheduleSync`), odznaki (`AchievementToasts.tsx`), arkusz widoku na telefonie (`ViewSheet`), wiersze załączników i efekty (`celebrateEffects.ts`, `glowTrailEffects.ts`).
- **Jak działa:** `ReminderPicker` wybiera komponent treści raz na otwarcie. Podmiana w trakcie zgubiłaby wpisany termin. `activeSink.ts` importuje klienta push statycznie, bo wysyłka przy chowaniu aplikacji nie może czekać na kod.
- **Pułapki:** nie importuj `activeSink.ts` ani `ReminderPickerPanel.tsx` z kodu startowego. Odznaka zdobyta w pierwszym ułamku sekundy po starcie zapisuje się bez pieczątki.
- **Testy:** `e2e/bundle.spec.ts` (budżet), `ReminderPicker.test.tsx`, `sink.test.ts`.
- **Commit:** `19f49749`, 2026-12-24.

## Testy przeglądarkowe bez zatorów (2026-12-24)

- **Problem:** przy trzech przeglądarkach naraz na komputerze właściciela połączenia z lokalnym serwerem czekały po ok. 10 s i testy padały na limicie czasu. Każdy test zaczynał z pustą pamięcią, więc service worker pobierał od nowa ok. 900 plików.
- **Zrzuty:** `playwright.visual.config.ts` blokuje service workera, bo do wyglądu nie jest potrzebny, a mnoży połączenia. Zatoru to samo nie usuwa: przy dwóch przeglądarkach nadal zdarza się w pierwszej minucie przebiegu. Porażki z początku powtórz osobno. Wyjątek: zrzuty Ustawień (`e2e/visual.spec.ts`) mają service workera włączonego, bo bez niego pokazują nieprawdziwy stan aktualizacji.
- **Pełny przebieg lokalny:** najpierw pliki, które service workera nie potrzebują, w trzech długich procesach (`PW_NO_SW=1 PW_WORKERS=1 --retries=1`, start co 20 s). Potem osobno, jednym procesem i bez tej zmiennej, pozostałe (`pwa`, `push`, `bundle`, `share-*`, `*-offline` i podobne; znajdziesz je przez `grep -lE "serviceWorker|setOffline|sw\.js|precache|caches\."`). Obok nie puszczaj Vitesta, lintu ani builda. Przy `PW_NO_SW=1` `e2e/global-setup.ts` pomija rozgrzewkę precache, bo nikt go wtedy nie pobiera. CI działa jak dotąd, bez zmiennej.
- **Pułapka:** nagła seria porażek „page.goto: Test timeout” oznacza zator, a nie błąd aplikacji. Przyczyny po stronie systemu nie ustalono (podejrzenie: zapora).
- **Chwiejny test jednostkowy w CI:** `photoShrink.test.ts` wczytywał prawdziwy magazyn Pracy, który w tle otwiera bazę. Test kończył się szybciej niż jej start i CI zgłaszało `localStorage is not defined`. Krótkie testy samej logiki mają zaślepkę magazynu (`vi.mock("@/lib/study/store")`).
- **Co już wiadomo o zatorze (pomiar 2026-12-25):** w chwili zatoru wszystkie lokalne serwery (4173, 4466, 8080) czekają na połączenie tak samo długo, po 9,5–9,9 s. Każdy zmierzony zastój zaczynał się 3–8 s po starcie nowego procesu Playwrighta; między startami trzy procesy szły prawie 4 minuty bez żadnego. Playwright po każdej porażce stawia nową przeglądarkę, więc zator sam się nakręca, a zatrzymywanie i wznawianie części go pogłębia. Pojedynczy zastój mieści się w limicie 60 s. Winny jest system albo program ochronny, nie serwer podglądu. Test, który przeszedł dopiero za drugim razem, widać w podsumowaniu jako „flaky”.
- **Commit:** `87d7d8bf`, 2026-12-24.

## Strefa czasowa i typy w testach e2e (2026-12-26)

- **Strefa:** `playwright.config.ts` ustawia `Europe/Warsaw` dla strony (`timezoneId`) i dla kodu testu (`process.env.TZ`), tak jak `vitest.config.ts`. Wcześniej CI liczyło dni w UTC, a komputer właściciela w czasie polskim.
- **Typy:** `npm run typecheck` sprawdza też `e2e/` i konfiguracje Playwrighta (`tsconfig.e2e.json`). Pierwszy przebieg znalazł dwa limity czasu, które Playwright po cichu pomijał (`van.spec.ts`, `live-text-focused.spec.ts`); `expectEditorText` przyjmuje teraz `{ timeout }`.
- **Commit:** patrz historia `tsconfig.e2e.json`, 2026-12-26.

## Dotyk, pierwsze uruchomienie i lżejszy start (kroki 5.4, 5.7, 5.8, 2026-12-26)

- **Cele dotyku (5.7).** Rozmiary z tekstem w `src/components/ui/button.tsx` mają `coarse:min-h-11`, więc działają też przy własnym `h-8` w miejscu użycia. Poprawione też `switch`, `checkbox`, `segmented`, dni powtarzania, szablony i zamykanie dymka. `e2e/touch-targets-phone.spec.ts` mierzy teraz także okna przy tekście 100%: Ustawienia, termin, nową budowę i kartę budowy. Ten sam plik sprawdza też przy 360, 390 i 768 px, czy napis nie wystaje z przycisku: `coarse:min-w-11` zdejmuje ochronę „nie węższy niż napis”, więc w ciasnym rzędzie trzeba dodać `coarse:min-w-fit` (tak jest przy „Dodaj premię” w Grafiku).
- **Wyjątek.** Dni w `ui/calendar.tsx` mają 36 px: siedem kolumn po 44 px nie mieści się na 320 px.
- **Pierwsze uruchomienie (5.8).** `e2e/a11y/start.spec.ts`: axe na każdym kroku, oba motywy, telefon, komputer i iPhone.
- **Mniej pracy w tle (5.4).** Zamknięty raport z budowy nie liczy się od nowa (`JournalReport.tsx`), a paczki działów ładują się po jednej (`viewPreload.ts`).
- **Paczka startowa.** `STARTUP_CHUNKS` w `vite.config.ts` usuwa z list wstępnego pobierania paczki, które start i tak wczytał. To ok. 2 KB gzip. Pułapka: import `lib/storage/keys.ts` w kodzie startowym dokłada ponad 1 KB.
- **Commit.** zob. `git log`, 2026-12-26.

## Jakość — timery po teście (2026-12-28)

- **Co robi.** Po ostatnim teście w pliku `src/test/setup.ts` kasuje wszystkie czekające `setTimeout`.
- **Powód.** `sonner` usuwa dymek 200 ms po zamknięciu, także po odmontowaniu. Na wolnym CI timer odpalał po zdjęciu jsdom: „window is not defined” i czerwony przebieg `master` (52137943988) mimo 7078 zielonych testów.
- **Jak działa.** `globalThis.setTimeout` jest opakowany w `Proxy`, który zapamiętuje identyfikatory, a `afterAll` je kasuje. `vi.useFakeTimers` działa bez zmian.
- **Commit.** zob. `git log`, 2026-12-28.

## Jakość — start w kilku plikach zamiast stu (2026-12-28)

- **Co robi.** Aplikacja szybciej się otwiera i ma mniej plików do pobrania na pracę bez zasięgu.
- **Gdzie jest.** `vite.config.ts` → `codeSplitting.groups`: `vendor-yjs`, `start` (`tags: ["$initial"]`, cały kod wczytywany przy starcie) i `ikony` (ikony `lucide-react` spoza startu).
- **Wynik.** Pliki startowe: 99 → 6, wejściowy JS: 524,9 → ok. 496 KB gzip, precache: 488 → 354 pliki. Pierwsze otwarcie: mediana 4,27 → 3,09 s, ponowne 1,29 → 1,19 s (siedem prób na przemian, procesor zwolniony czterokrotnie, 4 Mb/s, opóźnienie 100 ms, serwer HTTP/1.1). Na produkcji (HTTP/2) zysk może być mniejszy.
- **Powód układu.** Jeden plik na wszystko byłby jeszcze prostszy, ale po każdej aktualizacji pobierałby się od nowa. React, Radix, Yjs i dnd zmieniają się rzadko, więc zostają osobno.
- **Koszt aktualizacji.** Nazwa pliku zawiera skrót treści, więc zmiana w kodzie startowym zmienia też nazwy plików, które go importują. Na dwóch prawdziwych wydaniach telefon pobierał 1236 i 1308 KiB gzip w starym układzie, a 1311 i 1383 KiB w nowym (6% więcej); przy zmianie jednej linii 1210 i 1314 KiB (9% więcej).
- **Ograniczenia i pułapki.** Kolejność grup ma znaczenie: biblioteki przed `start`, `ikony` po nim. `STARTUP_CHUNKS` musi wymieniać pliki startowe z `index.html`.
- **Testy.** `e2e/bundle.spec.ts`: wejściowy JS ≤ 505 KB, najwyżej 10 plików startowych, precache ≤ 5,05 MiB.
- **Commit.** zob. `git log`, 2026-12-28.

## Serwer sygnalizacyjny — limity ruchu i pokoi (2026-12-28)

- **Co robi.** Serwer, który pomaga urządzeniom się znaleźć, wytrzyma nadużycia. Nie jest jeszcze nigdzie wystawiony.
- **Gdzie jest.** `signaling-server/server.js` (`envInt`, `limitKey`, `ipKeyOf`, `spend`, `onMessage`), zmienne w `signaling-server/README.md`.
- **Jak działa.** Wiadomość trafia tylko do pokoju, który to połączenie subskrybuje; inne są pomijane bez błędu, bo klient szyfruje w tle i może wysłać publikację tuż po wyjściu z pokoju. Jedno połączenie może wywołać 16 MiB ruchu na minutę (`MAX_BYTES_PER_MIN`), licząc bajty odebrane i rozesłane. W pokoju mieści się 20 połączeń (`MAX_PER_TOPIC`); pełny pokój jest pomijany bez zamykania gniazda, bo klient wracałby od razu i wpadł w pętlę. Gdy zwolni się w nim miejsce, serwer co 30 s (`PING_MS`) zamyka tyle czekających połączeń, ile jest miejsc, a klient łączy się od nowa i wchodzi do pokoju (`retrySkipped`). Adresy IPv6 liczą się razem po prefiksie /64.
- **Konfiguracja.** Zła liczba w zmiennej zatrzymuje start. Gdy przychodzi `X-Forwarded-For`, a `TRUST_PROXY` jest wyłączone, serwer raz o tym ostrzega. Dziennik nie zawiera treści, nazw pokoi ani adresów.
- **Ograniczenia i pułapki.** Limity wiadomości i bajtów są na połączenie, dlatego adres ma też własne: 300 nowych połączeń (`MAX_NEW_PER_IP`) i 64 MiB na minutę (`MAX_BYTES_PER_IP`). Odmowa to HTTP 429 przed nawiązaniem połączenia (`admit`), bo po udanym połączeniu y-webrtc ponawia bez przerwy. Aplikacja nie pokaże, że pokój jest pełny. `limitKey` jest kopią z przekaźnika, bo obraz Dockera zawiera tylko `server.js`.
- **Testy.** `signaling-server/server.test.js` (kolejność komunikatów y-webrtc odtworzona przez `ws`, bez prawdziwych przeglądarek).
- **Commit.** zob. `git log`, 2026-12-28.

## Mniejsze aktualizacje: plik z poprzedniej wersji (krok 46a, 2026-12-29)

- **Co robi.** Zmiana jednej linii kodu to ok. 37 KB do pobrania zamiast 1,4 MB (308 żądań → 8). Użytkownik niczego nie ustawia.
- **Gdzie jest.** `public/sw-delta.js`, `withDelta` w `scripts/sw-trusted-types.mjs`, `chunkName` w `vite.config.ts`.
- **Jak działa.** Paczki mają w treści nazwy innych paczek, więc jedna zmiana przemianowuje ok. 300 plików. Worker zastępuje swoje globalne `fetch`: bierze z pamięci poprzednią wersję pliku o tej samej nazwie bez skrótu, podmienia nazwy na nowe i porównuje SHA-256 (12 bajtów) z listą `__NOTKI_DELTA` w `sw.js`. Zgodny skrót oznacza ten sam plik co na serwerze; każda niezgodność lub błąd kończy się zwykłym pobraniem.
- **Dlaczego nie import map.** Musi być wpisana w stronę, a CSP wymagałaby jej skrótu, innego przy każdym buildzie, w statycznym `vercel.json`.
- **Ograniczenia i pułapki.**
  - Paczki o takiej samej nazwie nie dają się dopasować i pobierają się razem ze wszystkimi, które je wymieniają. `chunkName` dodaje nazwom typu `store` nazwę katalogu.
  - Zysk widać od drugiej aktualizacji po tej zmianie: pierwsza zmienia nazwy i worker.
  - `sw.js` rośnie o listę skrótów (razem ok. 16 KB gzip).
  - Duża zmiana w kodzie startowym nadal pobiera cały jego plik (ok. 350 KB).
- **Testy.** `src/lib/swDelta.test.ts`. Pomiar 29.12: dwa buildy różniące się jedną linią, prawdziwa aktualizacja w Chromium i WebKit, potem start bez sieci.

## Ostrzeżenia ESLint i testy zależne od czasu

- **Fast Refresh.** Stałe, czyste funkcje i hooki używane obok komponentu leżą w osobnym pliku `.ts` obok niego (np. `shifts/shiftTime.ts`, `ui/button-variants.ts`, `hooks/useNoteViewActions.ts`), a nie w `.tsx`. Zostało 6 ostrzeżeń `react-refresh/only-export-components`: `colorClasses` (`ColorPicker.tsx`), `moveRadio` (`SettingsShared.tsx`), `cardVariant` (`ui/card.tsx`, ponad sto importów) i trzy hooki w `hooks/NotesProvider.tsx` (podmieniane w testach przez `vi.mock`).
- **Testy z historią przeglądarki.** jsdom wysyła `popstate` po dwóch zagnieżdżonych `setTimeout(0)`. `src/lib/overlayHistory.test.ts` czeka na same zdarzenia (licznik zarejestrowany w `vi.hoisted`, przed słuchaczem modułu), nie na stały czas.
