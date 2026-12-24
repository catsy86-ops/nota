# Technical Debt

## Debt Ledger

| Item | Location | Type | Risk | Effort | Priority | Status |
|---|---|---|---|---|---|---|
| Zdjęcia usterki po naprawie poza listą kluczy (sprzątanie po 7 dniach, brak w kopii) | `src/lib/study/journalRefs.ts` | błąd, utrata danych | wysokie | S | P0 | naprawione `399da86` (przed startem ścieżki) |
| Poprawka problemu w arkuszu kasowała odpowiedzialnego, termin i zdjęcia po naprawie | `updateJournalEntry` | błąd, utrata danych | wysokie | S | P0 | naprawione `399da86` (przed startem ścieżki) |
| Próg paczki startowej 500 KB w teście, a 394 KB w `CLAUDE.md` | `e2e/bundle.spec.ts`, `CLAUDE.md` | dokumentacja / strażnik | średnie | S | P2 | naprawione 2026-12-03 (C6): `CLAUDE.md` i test mają te same progi, 520 KB i 4,85 MiB |
| Reguły React Compilera (179 zgłoszeń przy C3) | `eslint.config.js` | jakość / strażnik | średnie | L | P3 | naprawione 2026-12-03 — wszystkie sześć reguł włączone; wyjątki (zewnętrzne źródła: kamera, NFC, czujnik, minutniki, adres) z `eslint-disable` i powodem; opis w `docs/opis/jakosc.md` |
| Wpis z kształtkami: 5 stuknięć (cel ≤ 3) | `JournalEntrySheet.tsx`, `FittingsFields.tsx` | UX | średnie | S | P1 | naprawione (B1.1): 3 stuknięcia, pigułki „+ Kolano 16” w rzędzie przycisków arkusza |
| Pomocnicze zapisy Yjs jako domknięcia w `createYStudy` | `src/lib/study/yStudy.ts` | struktura | niskie | M | P3 | odłożone (krok 3 planu H0.2, mały zysk) |
| Importy typu `JournalEntry` przez fasadę `yStudy.ts`; cykl typów `sites.ts` ↔ `yStudy.ts` | `sites.ts`, `entrySheet.ts`, reszta | struktura | niskie | M | P3 | naprawione (B1.5): importy z `journalEntry`/`studyDump`, cykl `sites.ts` ↔ `yStudy.ts` zerwany, reguła ESLint dla części fasady |
| Paczka startowa rośnie od podziału na małe chunki (`pipes`, `fittings` wydzielone przy H1.2: +791 B, 77 → 79 plików) | `vite.config.ts` (manualChunks) | wydajność | niskie | S | P3 | zamknięte 2026-12-15 (nie warto): Vite 8 (`codeSplitting.minSize`) już scala drobne chunki; zostało 75 plików startowych, głównie moduły wspólne ze ścieżkami leniwymi — wciągnięcie ich do startu dołożyłoby kod używany tylko leniwie. Pomiar: 512,1 z 520 KB, precache 5056 z 5069 KiB (`docs-zrobione/plan-rozwoj-qol-2026-12-15.md`, F2) |
| `touch-audit.spec.ts` (`@mobile`) uruchamia się też w projekcie `chromium` (komputer) i tam nie przechodzi (203 elementy, wszystkie strony) | `playwright.config.ts` (projekt `chromium` bez `grepInvert: /@mobile/`) | test | niskie | S | P3 | zamknięte (sprawdzone 2026-12-15): test ma `test.skip(!isMobile)`, więc w `chromium` się pomija |
| Migracja `data.ts` słabo pokryta (59%) | `src/lib/study/data.ts` | brak testów | średnie | S | P2 | w Characterization Backlog |

## Smell Inventory

| Smell | Location | Refactoring | Status |
|---|---|---|---|
| Duży moduł (873 linie): typy, czyszczenie, kopia i fabryka razem | `yStudy.ts` | Extract Module → `journalEntry.ts`, `studyDump.ts` | done `5af8473`, `4bb5de5` |
| Duży moduł (644 linie): projekcja i trzy obszary akcji | `store.ts` | Extract Module + fasada → `studyProjection.ts`, `learnActions.ts`, `journalActions.ts`, `siteActions.ts` | done `5b6ef3f` |
| JSDoc oderwany od funkcji (`recordRound`, `cleanCaptions`) | `store.ts`, `yStudy.ts` | Move comment | done (przy przenoszeniu) |

## Sprout / Wrap Register

Brak.

## Debt Budget & Broken-Windows Policy

Do ustalenia w Fazie 6.

## Adopted Conventions

- Nowe mapy Pracy (punkty, auto, zestawy, zlecenia) w osobnej warstwie na wzór `yEntryCheck.ts` + `entryCheckStore.ts`, ładowanej leniwie — nie w `createYStudy`. Klucze zdjęć z nowych map dopisywać do `journalRefs.ts`.
- Akcje Pracy importują `studyProjection.ts`, nie fasadę `store.ts`.
- Zmiana struktury i zmiana zachowania nigdy w jednym commicie.
