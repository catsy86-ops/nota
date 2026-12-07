# TODO

> **Plan tego, co zostało (2026-12-02):** `docs/plan-co-zostalo-2026-12-02.md`; nowe plany: `docs/plan-apk-2026-12-04.md`, `docs/plan-powiadomienia-2026-12-04.md`. Zrobione plany są w `docs-zrobione/`.

Otwarte pytania i zadania odłożone na później. Źródło: plan Praca (`docs-zrobione/plan-praca-2026-10-24.md`) i sesje z 2026-10-25.

## Do decyzji właściciela

## Wymaga materiału od właściciela
- **4.6 Więcej pytań wbudowanych.** Dziś ok. 29 pytań na 18 tematów. Potrzebne źródła (poradnik, listy kontrolne).

## Do zrobienia później
- **4.3 Własne tematy.** Nieznany temat jest cicho odrzucany przy wczytaniu (`sanitizeStudy` w `src/lib/study/store.ts`). Obecny UI nie tworzy tematów, więc odrzucenie dotyczy tylko uszkodzonych danych. Pełne własne tematy to nowy model danych (tematy w `studyCustom`, UI tworzenia i kolumny), więc czeka na osobny projekt.
- **Etap 6 (model danych w Yjs).** Opcje A i B zrobione 2026-10-25 (karta i odhaczenia jako mapy, zdjęcia i kształtki jako `Y.Array`, dump wersja 2). Zob. `docs-zrobione/plan-dane-yjs-2026-10-25.md`. Do zrobienia: ręczne QA z dwoma telefonami (zdjęcia i odhaczenia równocześnie).
- **Import własnych materiałów do Nauki** (`roadmap.md`).

## Techniczne
- **Miejsce na dysku C.** Zostało ok. 1,6 GB z 465 GB. Mogą padać testy (awaria workera vitest). Sprawdzić cache npm i `node_modules`.
- **`aria-live` w Grafiku.** Scalony w jeden region. Do sprawdzenia w czytniku ekranu.
- **Test wydajności wyszukiwania** (`searchNotes.test.ts`, 50 ms) bywa niestabilny pod obciążeniem zestawu.
- **Test `reminders-agenda.spec.ts` (@smoke)** pada przy równoległym uruchamianiu (2–4 workery): po zapisie z paska nowej notatki zostają dwa przyciski „Zapisz” (strict mode) albo `page.goto` przekracza czas. Sprawdzone 2026-11-12 także na commicie sprzed zmian siatki (fa58e35b) — to nie regresja; w izolacji przechodzi.

## Plan rozwoju i dopracowania (2026-11-03) — szczegóły w `docs-zrobione/Plan-nowy.md`

- [x] Ustalenia agentów w `docs-zrobione/Plan-nowy.md` §10: wpisane inwentarz ×2, bezpieczeństwo, wydajność i kolejność (§10.5); raporty architektury, testów i UX/a11y nie zostały zapisane i nie da się ich odtworzyć — zamknięte jako nieaktualne (Cykle 1–3 zrobione, 2026-11-30).
- [x] Cykl 1 — porządek (zrobiony 2026-11-03, z CSP egzekwowanym): Status w planach Notatek/Ustawień/Powłoki, chwiejne testy ✅, `npm run check` ✅ (3 min), test zgodności danych ze starszą wersją ✅, zapas paczki ≥ 20 KB, porządek gałęzi, próg w CLAUDE.md
- [x] Cykl 2 — działy bez decyzji (zweryfikowane w kodzie 2026-11-12: Skrzynka, Dziś, Terminy, Kalendarz/Grafik/Praca i Ćwiczenia bez otwartych punktów, które da się zrobić bez decyzji lub telefonu). Zostają: Dziś 3.4 (czeka na D-3), Skarbiec 3.3 (szyfrowane pliki, L, po przeglądzie bezpieczeństwa), G4.1 (push, hosting), P4.6 i P4.1/P4.4 (źródła od właściciela), cele dotyku 44 px i paleta w kontekście notatki (niesprawdzone)
- [x] Cykl 3 — architektura i wydajność: 3.1–3.4 i 3.6 zrobione (2026-11-12, stan w `docs-zrobione/Plan-nowy.md` §5); 3.5 (`<Activity>`) czeka na pomiar pamięci na telefonie — przeniesione do Cyklu 4
- [ ] Cykl 4 — telefon: pomiar pamięci pod `<Activity>` (3.5), jedna sesja QA (H4.2, H6.1, H6.2, Długi Etap 5, Wygląd Faza 8, motywy, udostępnianie 5.3, DWG, Terminy 3.2, Skrzynka 2.5); wdrożenie push po decyzji o hostingu
- [ ] **KSeF Etap 2 (odłożone 2026-11-12 decyzją właściciela):** osobny `ksef-server/` (token KSeF tylko po stronie serwera, kolejka dosłania, status po hashu). Wymaga decyzji o hostingu i tokenu testowego KSeF; przed startem sprawdzić w Dz.U., czy kary KSeF odroczono do 2028. Szczegóły: `docs/ksef-integracja-2026-11-11.md`. Etap 1 (wystawianie, PDF z QR, korekty, zaszyfrowany eksport) zrobiony.
- [x] Decyzje właściciela (2026-11-30, wg rekomendacji): D-3 = nie (Dziś 3.4 wypada); „Gotowe” na serii przesuwa na następne wystąpienie (koniec serii tylko przez „Zakończ serię”); „Mój N” = dodać „Zapisz bieżący”; S-1 = nowa nazwa pokoju z PBKDF2 + okres przejściowy; D-F1…D-F3, D-W1, D-X1 potwierdzone; C-4 zaakceptowane bez zmian. Wcześniej rozstrzygnięte/zrobione: H-1 (domyślnie „Z auta”), K-4 (K3.6 zrobione), P0.2, C-1, KR-4, Skarbiec 1.2 cz. 2 (K0–K7), hosting (nie teraz, 23.11). Otwarte zostają tylko H-6 (odłożone) i D-Z1 (po pomiarze Z-17.9).
- [x] **„Zapisz bieżący”** (2026-11-30, `QuickPresets.tsx`; e2e w `quick-presets.spec.ts`) w okienku „Zestaw wyglądu”: zapis obecnego stylu, kroju i efektów jako „Mój N” (decyzja 2026-11-30).
- [x] **S-1:** nazwa pokoju WebRTC z PBKDF2 z okresem przejściowym — było już w kodzie (pokój v3, `roomNameV3For`, 200 tys. iteracji; okno zgodności v2 `v2CompatActive`, audyt S3 2026-11-11); decyzja 2026-11-30 to potwierdza.

## Na później — stan 2026-11-29 (master = wip = 6027c47c)

### KSeF Etap 2 (serwer wysyłkowy, `docs/plan-ksef-etap2.md`) — czeka na właściciela
- [ ] **Token testowy KSeF** (środowisko testowe, uprawnienie `InvoiceWrite`) + testowy NIP + faktura XML z aplikacji (NIP sprzedawcy = testowy), najlepiej druga z `P_1` = wczoraj. Uruchomić: `KSEF_NIP=… KSEF_TOKEN_FILE=… node ksef-server/scripts/smoke.mjs faktura.xml [wczoraj.xml]`; wynik wkleić do sesji (E2.0 — wpisać w miejsca [TEST] planu).
- [ ] Po wynikach E2.0: E2.1 (`core.js`) → E2.2 (`ksefClient.js`) → E2.3 (`server.js`) ∥ E2.4 (aplikacja) → E2.5 (przegląd `security-reviewer`) → E2.6 (README, ADR-8). Kolejność sztywna do E2.2.
- [ ] D-K3 u księgowej (wysyłka faktury z wczorajszą datą — KSeF oznacza ją jako offline); F-11 (korekta do korekty: do której faktury odnosi się `DaneFaKorygowanej`).
- [ ] D-K4: serwer lokalnie (wysyłka tylko przy włączonym komputerze); hosting i zmiana ADR-4 dopiero, gdy to za mało (to samo blokuje S4.x i G4.1).

### Czeka na datę albo odpowiedź
- [x] **Skarbiec K6.3** (szyfrowane pliki) — zrobione 2026-12-04 (`e8fd645c`), warunek 30 dni uchylony przez właściciela.
- [x] **DL-2:** rozstrzygnięte 2026-11-29 — nie, Etap 3 Długów (wspólne wydatki) wypada.
- [ ] Wyjaśnić, co znaczyło „my.3 ok” (zapytanie bez odpowiedzi).
- [x] **Faza 5 i B6 Pracy na budowie** — rozstrzygnięte 2026-12-07 na liczbach z emulacji (`docs/PERFORMANCE.md`: B0.2 w laboratorium, powtórka Pracy, 3.5 w `docs/opis/jakosc.md`): B5.2, B5.3, B5.5 (miniatury), B5.6 i B6 (`customPrefill.ts`) zrobione, B5.1 i B5.4 odrzucone. Otwarte: karta budowy 620 ms przy celu 300 ms — czas idzie w przeliczenie stylów ~2,4 tys. elementów przy otwarciu okna (karta ma 518; ukrycie Dziennika nie pomaga) i w JS kliknięcia (~420 ms w zdarzeniu); do zbadania później. B0.3 (tydzień obserwacji) zostaje dla właściciela.

### Do zrobienia przez właściciela
- [x] **A4.7 / A5.5:** Stryker (79,81% → 89,98%, `docs/opis/jakosc.md`) i `knip` zrobione (2026-12-01/02).
- [ ] Próba C4.5 na telefonie: włączyć „Etykieta ze zdjęcia w Diecie”, sfotografować tabelę wartości odżywczych (tryb OCR dobrany do planów — może nic nie znaleźć).
- [x] Ręczne QA telefonu po zmianach z 29.11 (menu dolne PWA, Skarbiec K7) — zrobione przez właściciela 2026-12-04.

### Kod do zrobienia
- [ ] **C5.1** Health Connect: w kodzie zrobione (wtyczka, manifest, polityka, blok w Trening; `docs-zrobione/plan-zdrowie-c51.md`). Zostaje budowa APK (`npm run build:android`) i próba na telefonie: zgoda, kroki, tętno, „Zapomnij dane”.
- [x] **Skarbiec 3.3** (szyfrowane obrazy i załączniki) — zrobione jako K6.3 (2026-12-04).
- [x] **W0.1:** arkusz przeglądu w `docs/wyglad-przeglad/README.md` (12 ekranów, Zeszyt jasny, telefon; 29.11). Wnioski do planu wyglądu: dwa wzorce przełączników, ucięty pasek zakładek Pracy i chipy Grafiku, ucięta podpowiedź terminu w edytorze.
- [x] Zestaw zbieżności notatek: część 2 (2026-11-30, `convergence.notes2.prop.test.ts`) — sesje edycji, przypomnienia, właściwości, skarbiec w dokumencie, `mergeSyncState`; bez błędów. Zostaje tylko skarbiec z prawdziwym `privateNotes` na dwóch telefonach (razem z K8).
- [x] Dziś 3.4 wypada (D-3 = nie, 2026-11-30).
- [ ] P4.1/P4.4/P4.6 (źródła od właściciela).

### Weryfikacja, której nie robiłem
- [x] (C2, 2026-12-03) Pełny `vitest run` i pełne e2e po zmianach z 29.11 (C4.5, Z-2.4, macierz `@visual`); w pełnym przebiegu bywa niestabilny `yjsStore.chunked` („porcje maleją”, test czasowy — poluzować).
- [x] Przegląd `code-review` K7, C4.5, Z-2.4 (2026-11-30, 7b75f5d4): naprawione kcal z „kJ 1046 kcal 250”, „data z przyszłości” po walidacji, sieroty skarbca jednym zapisem. Fałszywy alarm: blokada nie gubi edycji (`sessionStill(…, true)`). Bez zmian: „korekta nic nie zmienia” porównuje tylko pozycje — aplikacja nie robi korekt danych nabywcy (`Podmiot2K`).
- [x] **Skarbiec K8 — uwagi z przeglądu 2026-11-30:** (1) zrobione 2026-11-30 za zgodą właściciela: `VaultMeta.vid` + `isSuccessor` (opis w `docs/opis/osobiste.md`, K4). (2)–(5) zrobione 2026-11-30 i zatwierdzone przez `security-reviewer`: `writeNow` ponawia tylko przy nowym kluczu albo własnym nowym nagłówku; `readChain` odpakowuje każdy wpis raz i sam stosuje `limitRetired` (bez martwego `overflow`); `maintainRetired` przez `localChain(…, deadline)`. Propozycja przeglądu dla (1), wdrożona: `rememberPrevHeader` uznaje inny skarbiec z wyższą epoką za następcę, więc K4 nie proponuje odzysku. Propozycja przeglądu: opcjonalne losowe `vid` (16 B) w `VaultMeta` (tworzone w `createVault`, kopiowane przy zmianie hasła, w pinie jako osobne pole); reguła `successor = pin.vid && m.vid ? (pin.vid === m.vid && m.epoch > pin.epoch) : m.epoch > pin.epoch`; `vid` poza `fingerprint`/`metaFingerprint` i poza `extraOf`; przeżywa `kdfMeta`, `addPasskey`, kopię; wpis w `docs/dane-wersje.md`. Dodatkowo (L, nie nowe): blokada wymuszona obcym nagłówkiem gubiła niezapisane edycje po cichu — od 2026-12-07 wpis `vault-lost-edits` w dzienniku bezpieczeństwa i dymek (`lock()` w `privateNotes.ts`).
- [x] Zrzut `praca-wycena` kadruje sam dokument wyceny (`quote-doc`), bez przewijania strony — sprawdzone 2026-12-06.

### Dopisek 2026-11-29 wieczór (master = wip = c7224f5b)
- [x] **W4.6 — pola formularzy** (zamknięte 2026-12-07) (`plan-warstwa-wizualna`, M): komponent `Field` (`ui/field.tsx`, opis w `docs/komponenty.md`) zrobiony i wdrożony we wszystkich formularzach z listy (Długi, `NewScheduleWizard`, `ShiftTypeDialog`, `NewSiteDialog`, `VaultDialogs`, `DayDialog` — Notatka, `PatternDialog`, `RangeCopyDialog`, `CustomTemplateDialog`, `CustomQuestionsDialog`; 2026-11-30). Świadomie bez `Field`: `SnoozeUntilDialog`, sekcje `GeneralSettings`, „Przerwa (min)” w `DayDialog` (powody w `docs/opis/wspolne.md`). Zrzuty `@visual` formularzy z `Field` są (`formularz-dlugi`, `formularz-rodzaj-zmiany`), pełne e2e przeszło 2026-12-06 — zostaje tylko oznaczenie całości jako zrobionej przy przeglądzie planu warstwy wizualnej.
- [x] W3.2 i W4.5 sprawdzone w kodzie (2026-11-30): wszystkie działy zmigrowane 20.11; zostaje ogon jawnych wyjątków (paski, nakładki, `Segmented`, pędzle Grafiku, podpis; po 1 na plik), opisany w `src/test/designTokens.test.ts`. Progi zrównane ze stanem: karty 50 → 47, `study` 106 → 104, `.` 114 → 110.
- [x] W7.4 (zrobione 2026-12-03, B3): Długi do oceny z danymi (lista osób i wpisów) — dwie kolumny tylko jeśli widać puste miejsce; Ćwiczenia zrobione, Dziennik Pracy ma panel filtrów.
- [x] W3.3 (pomiar: zero naruszeń, strażnik `e2e/nested-cards.spec.ts`), W7.4 Ćwiczenia (dwie kolumny od ~1024 px treści), przegląd `security-reviewer` C5.1 (poprawki wypchnięte), statusy Powłoki/Ustawień/Migracji (plany w `docs-zrobione/`).
