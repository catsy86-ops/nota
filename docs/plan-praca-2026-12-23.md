# Praca — co poprawić, dopracować i rozbudować (analiza 2026-12-23)

Analiza na `c1efa39d`: kod Budowy, karty budowy, usterek, braków, rozliczeń, wycen i faktur, mapa funkcji, wcześniejsze plany i zrzuty zakładki Budowa oraz karty budowy na 390 px z przykładową budową. Nauki, Planów i Klientów nie przeglądałem na ekranie. Punkty PR, PL, KW i NA pochodzą z `plan-dopracowanie-2026-12-18.md` i tu dostają tylko kolejność; nowe mają numery A i B.

Rozmiar: S/M/L. [D] — decyzja właściciela.

## 1. Błędy (odtworzone testem) — ✅ A1, A2, A3 zrobione 2026-12-23

Decyzja właściciela do A3: stary podpis zostaje, z ostrzeżeniem i „Podpisz ponownie”.

| Nr | Co się dzieje | Poprawka | Gdzie | Rozmiar |
|---|---|---|---|---|
| A1 | Zlecenie „Zapłacone” z niepełną wpłatą znika z „Należności” na Dziś, choć „Niezapłacone” w Zleceniach liczy brakującą resztę. Przykład: wycena 100 zł, wpłata 70 zł, Zlecenia pokazują 30 zł, Należności 0 zł. | Wiersz z `paidShortfall` zamiast pominięcia. | `receivables.ts` (`status === "paid"` → `continue`), `jobs.ts` | S |
| A2 | Podpis na protokole próby zostaje po zmianie ciśnienia, spadku albo wyniku. PDF pokazuje podpis klienta pod wartościami, których nie widział. | Zmiana wartości próby zdejmuje podpis i datę, z informacją przed zapisem. Wzór: `signatureValidFor` w zleceniach. | `journalEntry.ts` (`cleanTestMarks`), `journalActions.ts` | S |
| A3 | Podpis na protokole odbioru zostaje, gdy po nim dojdą uwagi, próby albo punkty. Data podpisu jest na wydruku, ale nic nie mówi, że treść zmieniła się później. | Ostrzeżenie „Zmieniono po podpisie” i „Podpisz ponownie”; [D] czy stary podpis ma schodzić sam. | `handover.ts`, `SiteSignatureDialog.tsx` | S–M |

## 2. KSeF od 1 stycznia 2027

Ministerstwo podaje, że faktury poza KSeF (sprzedaż do 10 000 zł miesięcznie) można wystawiać do 31.12.2026. Faktury dla konsumentów nie są objęte obowiązkiem. Według Fakturowni przelew między czynnymi podatnikami VAT ma od 2027 r. zawierać numer KSeF, a kary mają ruszyć od 2028 r.; tego nie potwierdziłem w przepisach.

Aplikacja robi XML do ręcznego wgrania, ale nie wie, co się z nim dalej stało.

| Nr | Zmiana | Rozmiar |
|---|---|---|
| A4 ✅ | Przy fakturze stan „do wgrania / wgrana” i pole na numer KSeF, w osobnej mapie (rekord faktury jest niezmienny). Numer trafia na PDF zamiast „OFFLINE” i sam wypełnia korektę. | M, dane |
| A5 ✅ | Na Dziś „Do wgrania do KSeF: N”. Tylko faktury z NIP nabywcy; zakres potwierdza księgowa. | S, po A4 |
| — | Wysyłka z aplikacji (Etap 2) dalej czeka na token testowy i decyzje D-K3, D-K4. | L |

## 3. Usterki: najsłabsza ścieżka działu

Panel „Usterki” w karcie pokazuje opis, osobę i termin, ale usterki nie da się w nim zamknąć (trzeba znaleźć wpis w Dzienniku), zdjęcia są tylko liczbą, a naprawione znikają bez śladu. Kolejność:

1. ✅ **B1** „Naprawione” w panelu, miniatury przed i po, zwinięte „Naprawione (N)”. S
2. ✅ **PR1** Kafel „Usterka” na Budowie: aparat i gotowe. S–M
3. ✅ **PR2** Stany „w naprawie” i „do sprawdzenia”. S–M
4. ✅ **PR3** Lista usterek jako PDF ze zdjęciami przed i po. M
5. ✅ **PL1, PL2** Kolor pinezki według stanu i dodanie usterki nad planem. M

Procore i Fieldwire też prowadzą usterkę przez stany, z osobnym „do sprawdzenia” przed zamknięciem.

## 4. Pieniądze

| Nr | Zmiana | Rozmiar |
|---|---|---|
| KW1 ✅ | Faktura z rozliczenia budowy, nie tylko z fuchy. Uwaga: ta sama kwota nie może wejść do Należności dwa razy (rozliczenie i faktura). | M |
| KW2 ✅ | Wpłaty do faktury i przypomnienie po terminie. Razem z A4, bo to ta sama nowa mapa. | M, dane |
| B2 ✅ | Archiwizacja budowy z nierozliczoną kwotą: dziś budowa znika z Należności bez słowa. Okno archiwizacji ma pokazać kwotę. | S |
| B3 ✅ | Jedna lista wszystkich faktur (numer, klient, kwota, stan). Dziś lista jest tylko w oknie faktury danego zlecenia. | M, po A4 |
| KW3 ✅, KW4 ✅ | Przypomnienie o terminie fuchy; przegląd wycen z wyborem miesiąca. | S–M |

## 5. Ekrany

| Nr | Zmiana | Rozmiar |
|---|---|---|
| B4 ✅ | „Papiery”: protokół ma cztery osobne przyciski (wydruk, tekst, PDF, podpis), a na 390 px „Protokół odbioru” i „Tekst protokołu” nie mieszczą się w ramce. Jeden „Protokół odbioru” z oknem: zakres, podpis, wyślij jako PDF, tekst albo wydruk. | M |
| B5 ✅ | „Papiery”: podział na „Dokumenty”, „Serwis i gwarancja” i „Budowa” (pomocnik, wzorzec, archiwum). | S |
| B6 ✅ | Przykładowa budowa: notka „Usuń przykład” spycha główny przycisk pod dolny pasek. Przenieść ją na dół ekranu. | S |
| B7 ✅ | Kafel „Braki” w karcie obcina „w drodze”. | S |

## 6. Reszta z planu dopracowania

✅ PR4 (aparat w protokole próby), ✅ PR5 (raport bez lokalizacji), ✅ PR6 (brak przypisany do punktu). ✅ PL3 (import wszystkich arkuszy PDF). Zostają: NA1–NA4 (Nauka).

## Czego nie robić teraz

- Nowych narzędzi na ekranie Budowa. Najpierw tydzień liczników użycia (W0.3).
- Godzin per osoba: zostają po 1.0 (decyzja 2026-12-18).
- Adnotacji MPP i zwolnień z VAT (KW5) przed odpowiedzią księgowej.

## Kolejność

1. A1, A2, B1, B2, B6, B7 — małe, bez zmiany danych.
2. A4 z KW2, potem A5 i B3.
3. PR1, PR2, PR3, potem PL1 i PL2.
4. KW1, B4, B5, A3.
5. PR4–PR6, KW3, KW4, PL3, NA1–NA4.

## Źródła

- [KSeF: sprzedaż poniżej 10 000 zł](https://ksef.podatki.gov.pl/ponizej-10-000-zl/) (MF, zmieniona 20.11.2025)
- [KSeF od 2027](https://fakturownia.pl/aktualnosci/ksef-od-2027-kto-ma-obowiazek-i-co-sie-zmienia-w-ostatnim-etapie-wdrozenia) (Fakturownia)
- [Procore: stany usterek](https://support.procore.com/faq/what-is-the-punch-list-work-flow), [Fieldwire: własne stany](https://www.fieldwire.com/blog/fieldwire-announces-custom-task-statuses/)
