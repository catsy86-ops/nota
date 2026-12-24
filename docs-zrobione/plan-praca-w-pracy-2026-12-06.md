# Plan: Praca jako codzienne narzędzie na budowie (2026-12-06)

**Cel.** Hydraulik otwiera NOTKI kilkanaście razy dziennie na budowie: telefon w jednej ręce, rękawice, słońce albo piwnica, często bez zasięgu, z przerwami w połowie czynności. Każdy codzienny zapis (zdjęcie, wpis, brak, godziny) ma zająć kilka sekund, ekran ma pokazywać tylko to, co potrzebne teraz, a dane mają budzić zaufanie: nic nie ginie, raport dla szefa wychodzi bez przepisywania.

**Skąd ten plan.** Przejście Pracy na 390 px 2026-12-06 (poprawki w `f281208b`, `9a85c484`), mapa funkcji `docs/praca-mapa-funkcji.md` i lista QA `docs/qa-praca-telefon.md`. Funkcji jest dużo i prawie wszystkie działają. Brakuje porządku na ekranie, kilku skrótów w codziennych ścieżkach i jednego miejsca, w którym ustawia się aplikację pod pracę.

**Czego plan nie robi.** Nie dodaje nowych działów ani dużych funkcji. Nie powtarza zrobionych planów (`docs-zrobione/plan-praca-*.md`). Nie rusza decyzji już podjętych: D-1 w Długach, W5.4 w Klientach, „Nowa analiza” w `PageActions`.

## Co już jest (nie robić drugi raz)

| Potrzeba w pracy | Jest | Gdzie |
|---|---|---|
| Duże cele, słońce | zestaw wyglądu „Budowa” (Odblask, tryb budowa, tekst 125%, bez ruchu) i „Duże cele” | `src/lib/appearancePresets.ts` |
| Praca w dolnym pasku | prawa pozycja paska do wyboru (Terminy, Grafik, Praca, Kalendarz, Skrzynka) | `BottomNav.tsx`, Ustawienia |
| Wybór budowy po przyjeździe | „Jesteś przy budowie” (domyślnie wyłączone) | `siteArrival.ts`, `SiteArrivalPrompt.tsx` |
| Szybkie wejście z ekranu głównego | skróty PWA: Zdjęcie na budowę, Brak materiału, Zakończ dzień, Wpis, Wpis głosowy | `public/manifest.webmanifest` |
| Zdjęcie przy słabym telefonie | kolejka zdjęć R4.2 (zdjęcie przyjęte od razu, zapis w tle) | `src/lib/study/photoQueue.ts` |
| Pomiar, co jest używane | liczniki 6 okien i funkcji z mapy | `src/lib/study/usage.ts`, raport w Ustawieniach Pracy |
| Przerwany wpis | szkic wpisu, „Dokończ wpis” | `src/lib/study/draft.ts` |
| Koniec dnia | „Zakończ dzień” w 4 krokach (godziny, raport, hurtownia, kopia) | `EndDaySheet` |

## Zasady wykonania

- Przed każdą zmianą wyglądu skill `frontend-design`, po niej `refactoring-ui` / `ux-heuristics`; zrzut 390 px w jasnym i ciemnym oraz w zestawie „Budowa”.
- Zmiana kształtu danych (nowy klucz `localStorage`, pole) — najpierw `docs/dane-wersje.md`.
- Każdy punkt: e2e dotkniętej ścieżki, a11y (axe) nowych ekranów, opis w `docs/opis/praca.md`.
- Nazwy dostępne to kontrakt testów — zmieniać je razem z testami.
- Rozmiar: **S** do 2 h, **M** pół dnia, **L** dzień i więcej. **[W]** — robi właściciel.

## Faza 0 — Aplikacja ustawiona pod pracę

| ID | Problem (dowód) | Zmiana | Pliki | Rozmiar |
|---|---|---|---|---|
| W0.1 ✅ 2026-12-06 | Ustawienia przydatne w pracy są w czterech miejscach: zestaw „Budowa” (Wygląd), prawa pozycja paska (Wygląd → Układ), „Jesteś przy budowie” (Ogólne), godziny ciszy (Ogólne → Powiadomienia). Nowa osoba ich nie znajdzie. | Karta „Ustaw Pracę pod robotę” na Budowie po dodaniu pierwszej prawdziwej budowy (i w Ustawieniach Pracy): cztery przełączniki z opisem jednym zdaniem — Praca w dolnym pasku, zestaw „Budowa”, wybór budowy po przyjeździe, otwieranie aplikacji w Pracy (W0.2). „Nie teraz” chowa kartę na zawsze. | `SiteHome.tsx`, nowy `WorkSetupCard.tsx`, istniejące magazyny ustawień | M |
| W0.2 ✅ 2026-12-06 | Aplikacja zawsze startuje w Notatkach (`start_url: "/"`, brak ustawienia widoku startowego). Na budowie każde otwarcie to dodatkowe stuknięcie w Pracę. | Ustawienie „Otwieraj na: Notatki / Dziś / Praca / Ostatni widok” (D-1). Dotyczy otwarcia z ikony, nie linków i skrótów. | nowy klucz w `src/lib/viewMemory.ts` albo `persistedStore`, `Index.tsx`; wpis w `dane-wersje.md` | M |
| W0.3 [W] | Decyzje o chowaniu funkcji (W2.4) i kolejności (W2.1) są dziś oparte na ocenie, nie na liczbach (kolumna „Częstość” w mapie funkcji). | Tydzień zwykłej pracy z liczniki użycia + uwagi w Skrzynce z etykietą `#praca-uwagi` + lista `docs/qa-praca-telefon.md`. Po tygodniu raport liczników z Ustawień Pracy wkleić do `praca-mapa-funkcji.md`. **Przygotowane 2026-12-07:** raport pokazuje zera (`0x: …`, „Jeszcze nieużyte”), etykiety wszystkich liczonych funkcji, licznik „Jak ostatnio” i przycisk „Wyślij raport” (Ustawienia → Kopia i dane → „Użycie funkcji Pracy”). Start tygodnia: „Wyzeruj licznik”. Przegląd kolejności Budowy na zrzucie 390 px zrobiony tego dnia (linia stanu pod kaflami) — po liczbach drugi przegląd. | `usage.ts`, `StudyUsageStats.tsx` | tydzień |

## Faza 1 — Szybszy zapis w codziennych ścieżkach

| ID | Problem (dowód) | Zmiana | Pliki | Rozmiar |
|---|---|---|---|---|
| W1.1 ✅ 2026-12-06 | Ekran Budowa pokazuje bieżącą budowę (`SiteHome.tsx`: `picked ?? study.site ?? sites[0]`), a „+” w dolnym pasku otwiera wpis z budową tylko ze szkicu (`study.site`). Gdy szkic jest pusty, arkusz mówi „Dodaj budowę”, choć na ekranie widać budowę. Przy przejściu 2026-12-06 tak było na przykładowej budowie. | „+” otwarte na zakładce Budowa wstawia budowę z ekranu. Przy przykładowej budowie — wg D-5. | `BottomNav.tsx` (`openJournalSheet`), `entrySheet.ts`, `SiteHome.tsx`; e2e jak `journal-context-site.spec.ts` | S |
| W1.2 ✅ 2026-12-06 | Gdy główna akcja Budowy to „Zrób zdjęcie”, pod nią są szybkie akcje „Zdjęcie / Wpis głosem / Brak” — zdjęcie dwa razy na jednym ekranie. | Szybkie akcje nie powtarzają głównej: przy głównym „Zrób zdjęcie” trzeci kafel to „Godziny” (codziennie wg mapy funkcji). | `SiteHome.tsx` (główna akcja P1.1, `site-home-*`) | S |
| W1.3 ✅ 2026-12-06 | Przytrzymanie „+” w Pracy otwiera nową notatkę (`title` przycisku). Wpis głosem — druga codzienna czynność — wymaga wejścia na Budowę. | Przytrzymanie „+” w Pracy: wpis głosem (D-3). Nowa notatka zostaje pod „+” poza Pracą i w palecie. | `BottomNav.tsx` | S |
| W1.4 ✅ 2026-12-06 | Kształtki i rury dodaje się od zera w każdym wpisie; zestawy są, ale trzeba je wcześniej przygotować. | W arkuszu wpisu pigułka „Jak ostatnio” — kształtki i rury z ostatniego wpisu tej budowy, do poprawienia przed zapisem. Bez nowego pola w danych. | `JournalEntrySheet.tsx`, `src/lib/study/fittings.ts` | M |
| W1.5 ✅ 2026-12-06 | Karta budowy w podsumowaniu obcina koniec na 390 px: „ul. Lipowa 5, Kraków · Etapy 3/7 · Punkty 0/6 · Bra…” — brak, czyli najważniejsza informacja, znika pierwszy. | Kolejność: braki i etapy najpierw, adres na końcu; dwie linie zamiast obcinania. | `SiteHome.tsx` (linia pod nazwą budowy) | S |

## Faza 2 — Mniej na ekranie, łatwiej znaleźć

| ID | Problem (dowód) | Zmiana | Pliki | Rozmiar |
|---|---|---|---|---|
| W2.1 ✅ 2026-12-06 | Budowa na 390 px to ok. 4 ekrany przewijania: karta, etap, (przykład), główna akcja, podpowiedź, szybkie akcje, plan na dziś, pełny panel braków z formularzem, „Więcej narzędzi”. Panel braków dubluje kartę → Materiał. | Kolejność wg codzienności: karta → główna akcja → szybkie akcje → plan na dziś → braki jako jedna linia „1 brakuje · 1 w drodze ›” (otwiera kartę → Materiał; dodawanie przez szybkie „Brak”) → „Więcej narzędzi”. Cel: codzienne rzeczy na pierwszym ekranie. | `SiteHome.tsx`, `SiteShortagesPanel.tsx` (tryb skrótu) | M |
| W2.2 ✅ 2026-12-06 | Kilka podpowiedzi i banerów naraz. Budowa: „Na koniec dnia…” + baner przykładu + przypomnienie protokołu. Dziennik: „Wpis ma więcej opcji” + przypomnienie protokołu + karta „Przed wejściem”. | Kolejka jednorazowych podpowiedzi (`OnceHint`): najwyżej jedna na ekran, następna przy kolejnym wejściu. Przypomnienia z akcją zostają. | `OnceHint`, 3 użycia w `src/components/study` | S |
| W2.3 ✅ 2026-12-06 | Pod filtrem budów w Dzienniku jest poziomo przewijany pasek z 7–8 narzędziami (Zlecenia, Auto, Zdjęcia z dnia, Zacznij dzień, Zakończ dzień, Kilometrówka, Dla księgowej, Do hurtowni). Na 390 px widać 2–3, reszta jest niewidoczna. | Jeden przycisk „Narzędzia” obok „Raport” w nagłówku Dziennika, otwierający arkusz z kafelkami w grupach (Dzień, Materiał, Pieniądze). Liczniki przy kafelkach (np. „Do hurtowni 1”). | `StudyJournal.tsx` (grupa „Narzędzia dziennika” z 2026-12-06), nowy `JournalToolsSheet.tsx` | M |
| W2.4 ✅ 2026-12-06 | Pięć zakładek (Budowa, Dziennik, Klienci, Plany, Nauka) nie mieści się na 390 px — pierwsza albo ostatnia jest obcięta. Plany i Nauka to wg mapy funkcji użycie rzadkie. Plany da się już ukryć (Ustawienia → Wygląd → ukrywanie działów, `hiddenViews` z `"plans"`), Nauki — nie. | Wg D-2: Nauka dołącza do ukrywanych działów (`HIDEABLE_VIEWS` albo osobny przełącznik w Ustawieniach Pracy), domyślnie widoczna; po W0.3 decyzja o domyślnym ukryciu. Karta W0.1 podpowiada ukrycie obu. Przy 3–4 zakładkach pasek mieści się bez przewijania. | `src/lib/hiddenViews.ts`, `StudyView.tsx`; `dane-wersje.md` | M |
| W2.5 ✅ 2026-12-06 | Dymek „Raport tygodnia gotowy” u góry zasłonił nagłówek karty budowy (zrzut z 2026-12-06). | Wg D-4: na otwartej Pracy przypomnienie raportu jako karta na Budowie (z „Otwórz raport”), dymek tylko poza Pracą. | `DailyReportNudge.tsx`, `SiteHome.tsx` | M |

## Faza 3 — Zaufanie do danych w terenie

| ID | Problem (dowód) | Zmiana | Pliki | Rozmiar |
|---|---|---|---|---|
| W3.1 ✅ 2026-12-06 | Stan danych jest rozproszony: kopia dzienna w Ustawieniach → Kopia i dane, kolejka zdjęć tylko przy błędzie, synchronizacja jako kropka. Na budowie bez zasięgu nie widać, czy zdjęcia i wpisy są bezpieczne. | Jedna linia na Budowie pod paskiem dnia: „Na telefonie: zapisane · kopia: dziś · zdjęcia w kolejce: 0 · synchronizacja: czeka na sieć”. Stuknięcie otwiera Kopia i dane. Same istniejące dane, bez nowych kluczy. | `SiteHome.tsx`, `photoQueue.ts`, stan sync, `dailySnapshot` | M |
| W3.2 | Raport dla szefa bez zasięgu: „Wyślij” otwiera udostępnianie, które bez sieci kończy się w komunikatorze. | Bez zmian w kodzie — sprawdzić w W0.3, czy WhatsApp i SMS kolejkują wiadomość offline. Jeśli nie — „Wyślij, gdy będzie sieć” (przypomnienie z gotowym tekstem). | — / `DailyReportNudge` | S–M |

## Faza 4 — Drobne usprawnienia

| ID | Zmiana | Rozmiar |
|---|---|---|
| Q1 ✅ 2026-12-06 | Podpowiedzi w polach skrócone tak, żeby mieściły się na 390 px („Własny etap, np. Kocioł i…”, „np. wymiana złączki w piwnicy”). | S |
| Q2 ✅ 2026-12-06 | Kafel „Godziny” na pasku kciuka karty budowy pokazuje biegnący czas, gdy liczenie jest włączone („2:15”), zamiast samego napisu. | S |
| Q3 ✅ 2026-12-06 | Dymek „Zapisano wpis” (dziś bez akcji, `JournalEntrySheet.tsx`) dostaje „Dodaj zdjęcie” — dorzucenie zdjęcia do właśnie zapisanego wpisu bez szukania go na osi. | S |
| Q4 ✅ 2026-12-06 | Plan na dziś: po odhaczeniu ostatniego zadania jedno zdanie „Plan zrobiony” zamiast pustej listy. | S |

## Kolejność

1. **W1.1, W1.2, W1.5, W2.2** — małe, bez decyzji, odczuwalne od pierwszego dnia (razem ok. 1 dzień).
2. **W0.1** (bez W0.2 do decyzji D-1) i **W2.3**.
3. **W0.3 [W]** — tydzień w pracy z licznikami. W tym czasie **W1.3, W1.4, W3.1** (po decyzjach D-3).
4. Po liczbach: **W2.1, W2.4, W2.5, W0.2**, potem Faza 4.

## Decyzje właściciela

**2026-12-06:** właściciel przyjął rekomendacje D-1…D-5 („rób po kolei od D-1”).

| ID | Pytanie | Rekomendacja |
|---|---|---|
| D-1 | Dodać ustawienie „Otwieraj na” (W0.2)? | Tak, domyślnie Notatki jak dziś. Kto pracuje, wybiera Pracę raz. |
| D-2 | Nauka ukrywalna jak Plany? | Tak, domyślnie widoczna; decyzja o domyślnym ukryciu Planów i Nauki po W0.3. |
| D-3 | Przytrzymanie „+” w Pracy = wpis głosem? | Tak. Nowa notatka zostaje pod „+” poza Pracą i w palecie (Ctrl+N). |
| D-4 | Przypomnienie raportu na otwartej Pracy jako karta zamiast dymka? | Tak. Dymek zasłania kartę budowy, a karta czeka, aż skończysz. |
| D-5 | Wpis z „+” na przykładowej budowie dołącza do przykładu? | Tak — użytkownik ogląda przykład, a „Usuń przykład” zabiera też te wpisy (z „Cofnij”). |

## Jak sprawdzić, że działa

- `e2e/workday.spec.ts` (dzień hydraulika): stuknięcia na krok nie rosną, a W1.1–W1.3 je zmniejszają; cel z QA — koniec dnia ≤ 6 stuknięć.
- Zrzuty 390 px przed i po W2.1: codzienne akcje na pierwszym ekranie.
- Po tygodniu W0.3: w raporcie liczników żadna funkcja z kolumny „codziennie” nie ma zera, a uwagi `#praca-uwagi` są rozpisane na punkty tego planu albo odrzucone z powodem.
