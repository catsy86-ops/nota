# Co zostało do zrobienia — plan od 2026-12-02

> **Zastępuje** `docs-zrobione/plan-reszta-2026-11-26.md`, `docs-zrobione/plan-co-zostalo-2026-11-25.md` i `docs-zrobione/stan-planow-2026-11-15-i-17.md`.
> **Źródła:** tabele planów, `git log` (numery punktów w commitach), `TODO.md`, przegląd kodu z 2026-12-02. Plany z zrobionym kodem są w `docs-zrobione/` (spis: `docs-zrobione/README.md`).
> **Rozmiar:** S — do 1 h, M — pół dnia, L — dzień i więcej. Każdy punkt kończy się tak: Vitest, typecheck i lint, e2e zmienionego działu, wpis w `docs/opis/` i commit.
> **Stan gałęzi:** patrz `git log`; 2026-12-04 QA telefonu (style 8.4, Praca P5.4, zmiany z 29.11) i przegląd wzorców `@visual` zrobione przez właściciela.

## Plany, które zostają w `docs/`

| Plan | Co w nim otwarte |
|---|---|
| `plan-ksef-etap2.md` | cały Etap 2 (czeka na token KSeF) |
| `plan-apk-2026-12-04.md` | przygotowanie (klucz podpisu, ikona, skrypt), instalacja i próba na telefonie — APK próbny już się buduje |
| `plan-powiadomienia-2026-12-04.md` | tor A (APK), tor C (godziny ciszy, poranne podsumowanie, odłóż, historia), tor B (po SE-1) |

Przeniesione 2026-12-24 do `docs-zrobione/`: osiem plików z grudnia, w tym `plan-praca-w-pracy-2026-12-06.md` (zostaje W0.3 [W]) — spis w `docs-zrobione/README.md`.

Przeniesione 2026-12-04 do `docs-zrobione/`: `plan-motywy-15-2026-12-01.md` (8.4 zrobione), `plan-praca-budowa-dziennik-2026-12-01.md` (P5.4 zrobione, zostaje P5.3), `plan-praca-2026-11-15.md` (R2.3, R4.2 czekają na liczby), `REMOVE-TECHNICAL-DEBT-PLAN.md`, `zaleznosci-2026-11-25.md`, oba plany Skarbca (K6.3 = Skarbiec 3.3 zrobione 2026-12-04).

Pliki referencyjne (nie plany): `adr.md`, `dane-*.md`, `GOTCHAS.md`, `komponenty.md`, `model-zagrozen.md`, `PERFORMANCE.md`, `praca-mapa-funkcji.md`, `qa-praca-telefon.md`, `TECH-DEBT.md`, `TESTING.md`, `typografia.md`, `wyglad.md` i pozostałe.

## 1. Kod bez blokad (kolejność wykonania)

### Fala A — Praca: dziennik budowy (`plan-praca-budowa-dziennik-2026-12-01.md`)

| Punkt | Co | Rozmiar | Uwagi |
|---|---|---|---|
| A1 ✅ 2026-12-02 | Poprawki z przeglądu P0–P2 (2026-12-02), których nie zrobiono od razu: (1) „Cofnij” po „Usuń przykład” odtwarza wzorzec zamiast stanu sprzed usunięcia — zapamiętać paczkę budowy przed usunięciem albo zastąpić „Cofnij” potwierdzeniem, gdy przykład był zmieniany; (2) `removeDemoSite` usuwa w kilku transakcjach i zostawia rozliczenie, zlecenie i rejestr wejść — jedna transakcja i komplet danych budowy; (3) `SiteHome` drugi raz przegląda dziennik dla podpowiedzi „Zakończ dzień” (użyć `todayEntries`), `frequentShortages` bez `useMemo`. | M | (1) i (2) dotykają danych — test przed kodem |
| A2 ✅ 2026-12-02 | P2.3 historia zmian wpisu (mapa `studyEntryVersions`, po 24 h, limit 5) | M | najpierw `docs/dane-wersje.md` |
| A3 ✅ 2026-12-02 | P2.4 dziennik budowy w PDF (wspólny z `reportPdf`, SHA-256 w stopce) | M | |
| A4 ✅ 2026-12-02 | P2.5 pary „przed i po” dla punktu | S | |
| A5 ✅ 2026-12-02 | P2.6 pogoda we wpisie (domyślnie wyłączona, PB-2) | S | wysyła współrzędne — `security-reviewer` (CSP `connect-src`) |
| A6 ✅ 2026-12-02 | P3.1 protokół próby wody, P3.2 c.o., kanalizacja i gaz jako formularz (`pressureTest.ts`) | M+M | |
| A7 ✅ 2026-12-02 | P3.3 lista kontrolna przed odbiorem, P3.4 odbiór częściowy | S+S | |
| A8 ✅ 2026-12-02 | P4.1 filtry osi, P4.2 historia punktu, P4.3 kalendarz budowy | M+S+S | |
| A9 ✅ 2026-12-03 | P5.1 `workday.spec.ts`, P5.2 axe nowych ekranów, P5.5 opis | M | plan zamknięty poza P5.3 i P5.4 (właściciel) |

### Fala B — drobne z innych planów

| Punkt | Co | Rozmiar |
|---|---|---|
| B1 ✅ 2026-12-03 | R2.4: „Funkcje próbne” w Ustawieniach — wspólny przełącznik dla NFC, podsumowania AI i poziomicy, domyślnie wyłączony | M |
| B2 ✅ (już w `57e8f5d8`, `94de7011`; 18/18 zielone 2026-12-03) | Zrzuty `@visual` formularzy z `Field` (`formularz-dlugi`, `formularz-rodzaj-zmiany`); kadr `praca-wycena` jako sam dokument | S |
| B3 ✅ 2026-12-03 | W7.4 Długi: ocena na danych (lista osób i wpisów) — dwie kolumny tylko wtedy, gdy widać puste miejsce | S |

### Fala C — styl i jakość

| Punkt | Co | Rozmiar |
|---|---|---|
| C1 ✅ 2026-12-03 (8.1 w pełnym e2e, 8.2: 66 wzorców odświeżonych + 50 nowych, 301/301; 8.3: Zorza naprawiona — `--sig-scroll` na tle) | Style Faza 8: pełne `a11y.spec.ts` 15 × 2 (8.1), zrzuty `@visual` nowych stylów do przeglądu (8.2 — usuwać PNG, nie polegać na `--update-snapshots`), klatki Pixel 7 dla ruchomych teł (8.3) | M |
| C2 ✅ 2026-12-03 (Vitest 5098/5098; e2e 1448 + 14 porażek → wszystkie naprawione: WCAG 2.5.3 w Pracy, testy) | Pełny `vitest run` i pełne e2e. Niestabilne testy do poprawy albo poluzowania: `yjsStore.chunked` („porcje maleją”), `privateNotes.k7` (5 s pod pełnym obciążeniem), `debts-due:59` (workers=3), `searchNotes` (50 ms), `reminders-agenda` (@smoke równolegle), a11y „kalendarz — hydraulika” (kontrast przy „dziś”) | M |
| C3 ✅ 2026-12-03 (bez katex — `rehype-katex` wymaga 0.16; Playwright 1.65 i react-refresh 0.5 przy C1/C2) | Gałęzie dependabota na `origin` (npm-tydzień ×4, framer-motion 14, katex, react-day-picker 10, eslint-plugin-react-hooks, akcje, obraz push-server) — przegląd, scalenie zgodnych, przy nowych zależnościach agent `performance-engineer` i budżety w `e2e/bundle.spec.ts` | M |
| C4 ✅ 2026-12-03 | Plan długu technicznego, Faza 3: clean-code w nowych modułach Pracy (`dayStrip`, `nextAction`, `photoSeries`, `extraWorks`, `demoSite*`) | M |
| C6 ✅ 2026-12-03 (progi w górę: 520 KB i 4,85 MiB, decyzja właściciela) | **Budżety przekroczone (2026-12-02 wieczór): wejściowy JS 512 156 B > 500 KiB (o ~130 B już na `789345dc`), precache 4 994 686 B > 4,75 MiB (o ~14 KB po P2.3–P4.3, 331 plików).** Wcześniej: budżet wejściowego JS przekroczony o ~130 B (512 128 B > 500 KiB; było już na `789345dc` — zmiany A1–A3 nic nie dodały do paczki startowej). Decyzja właściciela: próg w górę albo odchudzenie `index` | S |
| C5 ✅ 2026-12-04 (master = wip = 16c6d526) | Push `wip/mobile-fala1` i scalenie do `master` po zielonym C2 | S |
| C7 ✅ 2026-12-04 (`17fd0158`) | Alert GitHuba „20 podatności” na `master`: `npm audit fix` i override `glob` dla `workbox-build` → 5 zostaje świadomie (`tar` w `@capacitor/cli`, `katex` 0.16 przez `rehype-katex`), opis w `docs/opis/jakosc.md` | S |

## 2. Czeka na datę

| Kiedy | Co |
|---|---|
| — | nic (Skarbiec K6.3 zrobione 2026-12-04 po uchyleniu warunku 30 dni przez właściciela) |

## 3. Czeka na właściciela

| Co | Odblokowuje |
|---|---|
| Token testowy KSeF, testowy NIP, faktura XML; uruchomienie `ksef-server/scripts/smoke.mjs` | E2.0 → E2.1–E2.6 (`plan-ksef-etap2.md`) |
| D-K3 i F-11 u księgowej | E2.x |
| Klucz podpisu, instalacja APK i próba (`docs/plan-apk-2026-12-04.md` §2.1, §4–§5): alarmy, Health Connect (C5.1), etykieta ze zdjęcia (C4.5) | zamknięcie ADR-8 „niesprawdzone”, C5.1, C4.5, toru A planu powiadomień |
| Test z dwoma znajomymi (P5.3) | kolejność P2–P4 |
| Liczby z pomiarów B0.2/B0.3 i z licznika użycia (R1.3) — liczniki uzupełnione 2026-12-05; R4.2 zmierzone w emulacji (p75 3,5 s > 1,5 s, `e2e/photo-save-perf.spec.ts`) | R2.3 (schowanie nieużywanych — po tygodniu licznika), R4.2 ✅ 2026-12-05 (kolejka zdjęć zrobiona po przekroczeniu progu w emulacji) |
| Stały wyjątek dla `localhost` w Avast i Malwarebytes | e2e przy `--workers=3` |
| Odpowiedź: co znaczyło „my.3 ok” | — |
| Prawdziwy plik DWG | QA analizatora planów |
| Źródła pytań do Nauki (4.6) | więcej pytań wbudowanych |
| Źródła P4.1/P4.4/P4.6 z planu Pracy z 27.10 | te punkty |

## 4. Czeka na hosting (decyzja SE-1: serwerów na razie nie wdrażać)

S1.8, S2.4, S4.1, S4.2, S4.9–S4.11 (`docs-zrobione/plan-security-2026-11-15.md`), Q4.4 Background Sync, F2 i sesja F (`docs-zrobione/plan-fable-2026-11-15.md`), G4.1 alarm push w Grafiku, wdrożenie przekaźnika i serwera powiadomień, KSeF z hostingu (D-K4).

## 5. Otwarte decyzje

| Kod | Pytanie | Źródło |
|---|---|---|
| H-6 | odłożone H5.3 z planu hydraulika | `docs-zrobione/plan-praca-hydraulik-2026-10-29.md` |
| D-Z1 | rozstrzyga pomiar z zestawu zbieżności | `docs-zrobione/plan-zestaw-zbieznosci.md` |
| — | nazwy plików kopii `notki-…` zamiast `hydra-…` (Ustawienia 1.4) | `docs-zrobione/plan-ustawienia-2026-10-25.md` |
| — | Open-Meteo w Pracy (użytek zarobkowy): darmowe API jest niekomercyjne — plan płatny (klucz do ochrony jak inne sekrety) albo świadome przyjęcie ryzyka | P2.6, przegląd `security-reviewer` 2026-12-02 (W2) |

## Kolejność w skrócie

Fale A–C i Skarbiec K6.3 zamknięte. Dalej: APK (`plan-apk-2026-12-04.md`) → powiadomienia tor C i A (`plan-powiadomienia-2026-12-04.md`). Punkty z sekcji 3 dopisywać do fal, gdy właściciel dostarczy dane.
