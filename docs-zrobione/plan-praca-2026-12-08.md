# Plan Pracy — co poprawić i dopracować (2026-12-08)

Plan powstał z analizy działu Praca (agent Explore, tylko odczyt) po zamknięciu planu „Praca w pracy” (2026-12-06). Pomija punkty już zrobione (`docs-zrobione/plan-praca-w-pracy-2026-12-06.md`, `docs/opis/praca.md`). Część tez sprawdzono ręcznie; poprawki zaznaczono „Sprawdzone”.

**Decyzje właściciela (2026-12-08):** P0.2 — podnieść limit kopii; P1.2 — Nauka może się pobierać przy pierwszym użyciu (poza precache); P2.4 — tak (ostrzeżenie / opcja bez podpisów).

**Stan:** P0.1 ✅, P0.3 ✅, P0.2 ✅ (100/200 MB, zdjęcia od najnowszych; bez licznika w „Końcu dnia”), P1.2 ✅ w części Nauki (pozostałe: `CalculatorsSheet`, `VanDialog`, panele Pieniądze/Papiery) — 2026-12-08. P2.4 ✅ (opcja „Podpisy klientów w kopii” z ostrzeżeniem). P1.3 ✅ (`prefersReducedMotion` w `lib/motion.ts`). P1.4 ✅ bez migracji `data.ts` (`actions.p14.test.ts`). P1.5 ✅ (`e2e/a11y-praca.spec.ts`, poprawione `aria-controls` pigułek wpisu). P2.3 ✅ (`useJournalDialogs`, `useSiteCardWindows`, 2026-12-09). P3.1 ✅ (`useStudySlice` + `structuralShare`, Nauka zostaje na `useStudy()`, 2026-12-09). P2.1 ✅ (`lib/dateFormat.ts`, 2026-12-09). P2.2 ✅ (`failToast`, 2026-12-09). P1.1 ✗ sprawdzone i odrzucone 2026-12-09: montowanie segmentu przy pierwszym wejściu nic nie daje (karta 411 → 402–412 ms, `measure-praca`, 3000 wpisów, CPU ×4) — React renderuje ukryte `<Activity>` z niskim priorytetem już po pokazaniu karty; zmiana cofnięta. P1.2 ✅ w całości (kalkulatory, Auto, panele karty; `StudyView` 497 → 411 KB, 2026-12-09). P1.6 ✅ (pomiar `phone-lab` z `SITE=1` + reguły 52 px w `site.css`, 2026-12-09; rękawice nadal [W]). Otwarte: P3.2 [W].

Oznaczenia: S/M/L — rozmiar; [D] — decyzja właściciela; [W] — sprawdzenie na telefonie.

## P0 — błędy i ryzyko utraty danych

| Nr | Co i dlaczego | Gdzie | Rozmiar |
|---|---|---|---|
| P0.1 | PDF-y bez sieci przy pierwszym użyciu: moduły PDF (jspdf, handoverPdf, reportPdf, pdfWriter, jobPdf) i czcionki `protokol-*.ttf` są wyłączone z precache, a nic ich nie pobiera z wyprzedzeniem. W piwnicy protokół odbioru kończy się ogólnym „Nie udało się przygotować PDF protokołu”. Poprawka: pobierać je w tle po pierwszym wejściu do Pracy (jak YearCharts w `viewPreload.ts`), a bez sieci pokazać „Bez sieci” z wyjściem awaryjnym. | `vite.config.ts:88, :98, :150`, `src/lib/viewPreload.ts`, `useSiteCardActions.ts:139` | S, [W] tryb samolotowy |
| P0.2 | Kopia gubi najnowsze zdjęcia: limit 40 MB na pliki, zdjęcia dziennika w kolejności mapy Yjs (od najstarszych). Poprawka: od najnowszych i najpierw z budów nie w archiwum; w „Końcu dnia” pokazać „N zdjęć poza kopią” z przejściem do ZIP budowy. | `src/lib/attachments.ts:36`, `src/lib/backup/build.ts:106-115`, `EndDaySheet`, `siteZip.ts` | M, [D] czy zostaje limit 40 MB |
| P0.3 | Kolejka zdjęć: `photoSaveFailed` zawsze mówi „Brakuje miejsca”, choć błąd może mieć inną przyczynę. Zdjęcie `too-big` odpada z kolejki bez możliwości ponowienia. Pliki czekające w `kaczy-photo-queue` nie trafiają do kopii. Puste `.catch(() => {})` w `photoQueue.ts` i `SiteStorageLine.tsx`. Poprawka: komunikat według przyczyny, „Ponów” w dymku, błędy w linii stanu (W3.1). **Sprawdzone:** przy wyniku `error` plik zostaje w kolejce (`photoQueue.ts:90`) i ma `logDiag` — agent podał to błędnie. | `src/lib/study/photoQueue.ts`, `src/components/study/useJournalPhotoEdits.ts:11` | S–M |

## P1 — duży zysk, mały koszt

| Nr | Co i dlaczego | Gdzie | Rozmiar |
|---|---|---|---|
| P1.1 | Pierwsze otwarcie karty budowy ~500 ms (kolejne ~250 ms od 2026-12-08, `a89b6f97`). Wszystkie 5 segmentów montuje się od razu (`forceMount` + `<Activity>`). Poprawka: segment montowany przy pierwszym wejściu i trzymany dalej. Tekst wpisany przed zmianą segmentu musi przetrwać zmianę (`e2e/site-sections.spec.ts`). | `SiteCardDialog.tsx:362-395` | M |
| P1.2 | Paczka `StudyView` ma ~540 KB (przed gzip). Poprawka: ładowanie na żądanie Nauki (`QuizPanel`, `StudyBoard`, `StudyStats`), `CalculatorsSheet`, `VanDialog`, paneli Pieniądze i Papiery. | `src/components/study/**` | M, [D] Nauka poza precache |
| P1.3 | Zestaw „Budowa” (`data-motion="reduced"`) nie wyłącza wszystkich animacji, bo te miejsca pytają tylko o `prefers-reduced-motion`. Poprawka: jedna wspólna funkcja w `lib/motion.ts`. **Sprawdzone.** | `SiteCardDialog.tsx:120, :202`, `SiteTallyBar.tsx:9`, `SiteCalendar.tsx:15` | S |
| P1.4 | Brak testów Vitest: `applySpokenEntry`, `setSiteSignature`, `addCustomTopic` i `removeCustomTopic`, migracja `data.ts` (pokrycie 59%). | `src/lib/study/**` | S |
| P1.5 | axe nie sprawdza: arkusza wpisu, `EndDaySheet`, Quizu, `SiteArrivalPrompt`, karty raportu. | `e2e/a11y.spec.ts:18` i spec-i działów | S |
| P1.6 | Cele dotyku w trybie budowa (52 px) nie są mierzone w Pracy. Poprawka: przebieg `phone-lab` z `data-site` i `GLOVE=52`. | `e2e/phone-lab.spec.ts`, `e2e/site-mode.spec.ts` | S, [W] rękawice |

## P2 — dopracowanie

| Nr | Co i dlaczego | Gdzie | Rozmiar |
|---|---|---|---|
| P2.1 | Ten sam format daty dd.mm.rrrr jest napisany 9 razy (w Pracy 38 osobnych formatowań dat). Poprawka: wspólny `lib/dateFormat.ts`. | `billing.ts`, `handover.ts`, `handoverPdf.ts`, `jobPdf.ts`, `HandoverPaper.tsx`, … | S |
| P2.2 | Z 93 komunikatów `toast.error` tylko 11 ma opis albo akcję. Ogólne „Nie udało się zrobić PDF” powinny podawać przyczynę i co zrobić. | `SiteBillingDues.tsx:78`, `InvoiceDialog.tsx:61`, `SiteJobPanel.tsx:183, :197` | S–M |
| P2.3 | Dużo stanu w dwóch komponentach: `StudyJournal.tsx` (610 linii, 22 `useState`) i `SiteCardDialog.tsx` (608 linii, 15). Poprawka: wydzielić stan okien do hooków, jak w `useSiteCardActions`. | jw. | M |
| P2.4 | Kopia JSON jest niezaszyfrowana, a ma podpisy klientów i plany. Do wyboru: ostrzeżenie albo opcja „bez podpisów”. | `opis/praca.md:1085` | S, [D] |

## P3 — większe zmiany

| Nr | Co i dlaczego | Rozmiar |
|---|---|---|
| P3.1 | 23 komponenty subskrybują cały stan Pracy (`useStudy()`, `studyProjection.ts:119`), więc każdy zapis przerysowuje kartę i Dziennik. Poprawka: selektory albo subskrypcja per budowa. | L |
| P3.2 | Raport do szefa bez zasięgu: sprawdzić, czy WhatsApp i SMS kolejkują wiadomość, ewentualnie dodać „Wyślij, gdy będzie sieć”. | S–M, [W] |
| P3.3 | Po stronie właściciela: W0.3 (tydzień liczników) [W], Etap 6 (dwa telefony naraz) [W], P4.6 (więcej pytań do Nauki, potrzebne źródła) [D]. | — |

## Od czego zacząć

1. P0.1 i P0.3 — kilka godzin, usuwają realne porażki w terenie.
2. P0.2 — po decyzji o limicie kopii.
3. P1.3, P1.5, P1.4 — tanie, przed refaktorami z P2.3 i P3.1.
4. P1.1 i P1.2 — pierwsze otwarcie karty i rozmiar paczki; mierzyć `scripts/measure-praca.mjs` przed i po.
