# Mapa funkcji Pracy (P0.3, 2026-12-02)

Spis funkcji działu Praca: gdzie są, ile stuknięć od wejścia do Pracy i który licznik użycia (`src/lib/study/usage.ts`, plan B0.1) je mierzy. Służy do decyzji R2.3/P0.4 („co schować pod Więcej narzędzi”) bez tygodnia obserwacji; po pomiarze na telefonie (R1.3, raport liczników w Ustawieniach Pracy) poprawić kolumnę „Częstość”.

Stuknięcia liczone od otwartej Pracy na zakładce Budowa, z założoną budową. Liczby z ✱ zmierzone w `e2e/workday.spec.ts` (R1.4), reszta policzona z kodu.

**Częstość** to ocena przed pomiarem: **codziennie** (każdy dzień na budowie), **tygodniowo**, **rzadko** (raz na budowę albo rzadziej).

## Zakładki Pracy

| Zakładka | Co jest | Licznik |
|---|---|---|
| Budowa (`SiteHome.tsx`) | bieżąca budowa, Zdjęcie / Wpis głosem / Brak, plan na dziś, braki, narzędzia | `zakladka-site` |
| Dziennik (`StudyJournal.tsx`) | oś wpisów, filtry, szukanie, raport, budowy, Auto, Kilometrówka | `zakladka-journal` |
| Klienci | lista klientów, powiązania z budowami | `zakladka-clients` |
| Plany | analizator rzutów (wykrywanie punktów) | `zakladka-plans` |
| Nauka | Quiz, Tablica, Lista kontrolna | `zakladka-learn` |

## Na budowie (codziennie)

| Funkcja | Gdzie | Stuknięcia | Licznik | Częstość |
|---|---|---|---|---|
| Zdjęcie do wpisu | Budowa → Zdjęcie | 2 ✱ | `zdjecie-budowa` | codziennie |
| Wpis głosem | Budowa → Wpis głosem | 1 + mowa | `wpis-glosem-budowa` | codziennie |
| Wpis z kształtkami i rurami | „+ Wpis” → kształtki | 3 ✱ | `wpis` | codziennie |
| Materiał „Jak ostatnio” | „+ Wpis” → pigułka „Jak ostatnio” | 2 | `jak-ostatnio` | codziennie przy powtarzalnej robocie |
| Brak materiału | Budowa → Brak | 3 ✱ | `brak-budowa` | codziennie |
| Odhaczenie etapu | karta → Dziś → etap | 3 ✱ | `karta-budowy` | tygodniowo |
| Godziny na budowie | karta → „Wpisz godziny” / pasek kciuka „Godziny”; Budowa → kafel „Godziny” (gdy główna akcja to zdjęcie) | 2 | `karta-budowy`, `godziny-budowa` | codziennie |
| Zacznij / Zakończ dzień | Dziś (powiadomienie, karta dnia) | 1–2 | `zacznij-dzien`, `zakoncz-dzien` | codziennie |
| Punkty (podejście, próba, montaż) | karta → Punkty | 3 | `karta-budowy` | codziennie przy rozprowadzeniu |
| Zdjęcia z dnia | karta → zdjęcia z dnia | 2 | `zdjecia-z-dnia` | tygodniowo |
| Problem / usterka z naprawą | „+ Wpis” → Problem | 3 | `wpis` | tygodniowo |
| Próba szczelności z minutnikiem | „+ Wpis” → Próba | 3 | `wpis` | raz na etap |

## Raporty i dokumenty (tygodniowo)

| Funkcja | Gdzie | Stuknięcia | Licznik | Częstość |
|---|---|---|---|---|
| Raport dnia / okresu dla szefa | karta → Raport; Dziennik → Raport | 2 | `raport` | codziennie–tygodniowo |
| Zamówienie do hurtowni | karta → Materiał → Do zamówienia; okno hurtowni | 3 | `zamowienie-hurtownia` | tygodniowo |
| Protokół odbioru z podpisem | karta → Papiery → Protokół odbioru | 3 | `podpis-klienta` | raz na budowę |
| Plany i dokumenty budowy | karta → Papiery → Plany i dokumenty | 3 | `karta-budowy` | rzadko |
| Paczka `.budowa` (wyślij / wczytaj) | karta → Papiery → Paczka; „Nowa budowa” → z pliku | 3 | `paczka-budowy` | rzadko |
| Serwis i gwarancja | karta → Papiery | 3 | `karta-budowy` | rzadko |

## Pieniądze

| Funkcja | Gdzie | Stuknięcia | Licznik | Częstość |
|---|---|---|---|---|
| Rozliczenie budowy (godziny, punkty, ryczałt, wpłaty) | karta → Pieniądze | 2 | `karta-budowy` | tygodniowo |
| Zlecenia własne i wyceny | Dziennik → Zlecenie własne; karta zlecenia | 2–3 | `zlecenia` | tygodniowo |
| Faktury KSeF i korekty | karta zlecenia → Faktura | 3–4 | `faktura` | rzadko |
| Eksport dla księgowej | Dziennik → menu → Dla księgowej | 3 | `eksport-ksiegowa` | raz w miesiącu |

## Narzędzia (rzadko) — kandydaci do „Więcej narzędzi” (P0.4)

| Funkcja | Gdzie | Stuknięcia | Licznik | Częstość |
|---|---|---|---|---|
| Kalkulatory (spadek, objętość, rury) | Budowa → narzędzia → Kalkulatory | 2 | `kalkulatory` | rzadko |
| Wysokości podejść | Budowa → narzędzia → Wysokości | 2 | `wysokosci` | rzadko |
| Przewodnik po Pracy | Budowa → narzędzia → Przewodnik | 2 | `przewodnik` | raz |
| Statystyki | Budowa → narzędzia → Statystyki | 2 | `statystyki` | rzadko |
| Poziomica, miarka na zdjęciu, kod kreskowy | arkusz wpisu → narzędzia zdjęcia | 3–4 | `wpis` | rzadko |
| Auto (stan magazynu w aucie) | Dziennik → Auto | 2 | `auto` | tygodniowo |
| Kilometrówka | Dziennik → Kilometrówka | 2 | `kilometrowka` | raz w miesiącu |
| Zestawy materiału | arkusz wpisu → Zestawy | 3 | `zestawy` | rzadko |
| Wzorce budów („Jak poprzednia budowa”) | Nowa budowa → wzorzec | 2 | — | raz na budowę |

## Pierwsze uruchomienie

| Funkcja | Gdzie | Stuknięcia | Licznik |
|---|---|---|---|
| Dodaj pierwszą budowę | pusta Budowa | 1 | `budowa-pierwsza` |
| Przykładowa budowa | pusta Budowa | 1 | `przyklad-budowa` |
| Tryb jednej ręki | propozycja na Budowie, Ustawienia Pracy | 1 | — |

## Wnioski do P0.4

- Na wierzchu zostają: Zdjęcie, Wpis (głosem i zwykły), Brak, Godziny, Etap — to „codziennie” z tabel wyżej.
- Pod „Więcej narzędzi” na zakładce Budowa: Kalkulatory, Wysokości, Statystyki, Przewodnik (dziś cztery osobne przyciski pod planem i brakami).
- Liczniki dla Zacznij/Zakończ dzień, Statystyk, Przewodnika, Kilometrówki, faktur i eksportu dla księgowej dopisane 2026-12-05. Bez licznika zostają tylko wzorce budów i tryb jednej ręki (ten ma własny zapis włączenia).
