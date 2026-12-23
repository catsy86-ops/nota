# Audyt działu Praca (2026-12-23, agenci, tylko odczyt)

Stan: `1a78f6ba`. Gotowe są trzy z czterech raportów: pieniądze i dokumenty (P), dane, bezpieczeństwo i wydajność (D) oraz robota na budowie, Plany i Nauka (B). Raport „ekrany i dostępność” przerwano na limicie użycia — do wznowienia. **Poprawione 2026-12-23:** D1 (= B2), D2 (= B17), D3 (= B9), P1, P2, P4, P5, P6, P12, B1, B8, D4, D5 (= B3), D6, D7, B4, B5, B6, B10, B11, B12, P3, P7–P11, P13–P16, P18–P22. Reszta czeka.

„Kod” w kolumnie Pewność: sprawdzone drugi raz w kodzie po raporcie. Reszta to wynik agenta (test albo prześledzenie kodu), do potwierdzenia przed poprawką.

## Najpierw: utrata danych i złe kwoty

| Nr | Co się dzieje | Gdzie | Poprawka | Rozm. | Pewność |
|---|---|---|---|---|---|
| D1 | „Zapisz paczkę ZIP i zmniejsz zdjęcia” kasuje z wpisów wymiary, oryginały rysunków, pomiar spadku, kod kreskowy, streszczenie, `supply` i zdjęcie manometru | `photoShrink.ts:51`, `journalActions.ts:151` | Akcja podmieniająca tylko klucze zdjęć w świeżym wpisie; test „żadne inne pole się nie zmienia” | S | kod, test |
| D2 | Plik `.budowa` ma kwoty robót dodatkowych, stawki punktów i dane podpisujących, choć ekran obiecuje „Bez pieniędzy i telefonów”; obcy plik wnosi kwoty do rozliczenia odbiorcy | `sitePackage.ts:53`, `buildSitePackage`, `remapEntryImages` | Lista dozwolonych pól, punkty bez `rate` przy eksporcie i imporcie, przepięcie `testPhoto` | S | kod, test |
| P1 | Należności na Dziś liczą fuchę z zaakceptowaną robotą dodatkową albo stawką dwa razy (1500 zł → 2000 zł) | `receivablesStore.ts:49` | Pomijać budowy ze zleceniem, jak `SiteMonthEarnings.tsx:55`; roboty spoza wyceny pokazać osobno | S | kod, test |
| P2 | Druga korekta tej samej faktury startuje z pozycji oryginału i odejmuje różnicę drugi raz | `CorrectionDialog.tsx:35`, `invoicesStore.ts` `linesBefore` | Korygować ostatni dokument łańcucha | S–M | kod, test |
| P4 | Drugie stuknięcie „Wystaw fakturę” przy zleceniu wystawia drugą taką samą fakturę | `InvoiceDialog.tsx:95`, `:235` | Pytanie, gdy zlecenie ma już fakturę | S | kod, test |
| P3 | Podpis pod wyceną staje się podpisem potwierdzenia wykonania | `jobs.ts` `signatureValidFor`, `jobPdf.ts` | Podpis ważny dopiero po chwili wykonania (`doneAt`) | S–M | kod |
| P5 | Ryczałt budowy z domyślnymi etapami nie trafia do żadnego miesiąca | `billing.ts` `monthSiteEarnings`, `stages.ts:33` | Przy nieskończonych etapach: miesiąc archiwizacji, wcześniej `lumpPending` | S | kod, test |

## Średnie

| Nr | Co się dzieje | Gdzie | Rozm. |
|---|---|---|---|
| D3 | Miejsca w braku nie da się zmienić na „cała budowa” (`place` poza `SITE_ITEM_KEYS.short`; to samo `rate` w `yPoints.ts:79`) — potwierdzone w kodzie | `yStudy.ts:66` | S |
| D4 | Ponad 5 zdjęć po scaleniu dwóch urządzeń: nadmiar ginie przy następnym zapisie | `journalEntry.ts:142`, `yStudy.ts` `setOrderedList` | M |
| D5 | Zdjęcia „po naprawie” z dwóch urządzeń nadpisują się | `journalEntry.ts:273`, `SiteFaultsPanel.tsx:71` | S+M |
| D6 | Wyłączenie „Podpisy klientów w kopii” zostawia podpisy robót dodatkowych i prób | `backup/build.ts:113`, `journalRefs.ts` | S |
| D7 | Przy pełnym limicie kopii (100 MB) wypadają podpisy, dokumenty i nagrania, bo zdjęcia idą pierwsze | `backup/build.ts:119` | S |
| D8 | Lokalizacja GPS wychodzi w zdjęciach do 2 MB w ZIP i PDF | `imagePrepare.ts:44`, `siteZip.ts`, `pdfWriter.ts` | M |
| D9, P17 | Akceptacja klienta zostaje po zmianie treści roboty dodatkowej; podpis próby po scaleniu dwóch urządzeń | `journalActions.ts:140`, `journalEntry.ts:246` | M |
| D10 | Każda zmiana w Pracy przelicza całą historię (5000 wpisów: ok. 170 ms na komputerze) | `yStudy.ts`, `studyProjection.ts` | M |
| D11 | PDF usterek osadza zdjęcia w pełnym rozmiarze (do 80 × 2 MB) | `faultsPdf.ts` | S |
| P6 | „Cofnij” zmiany statusu zmienia datę zlecenia, więc kwota przeskakuje do innego miesiąca — potwierdzone w kodzie | `SiteJobPanel.tsx` `setStatus` | S |
| P7 | Domyślna data wykonania usługi to dzień ostatniej zmiany statusu | `InvoiceDialog.tsx:81` | S–M |
| P8 | Zlecenie „Zrobione” liczy dług z wyceny, nie z faktury po korekcie | `jobs.ts` `jobDue` | M |
| P9 | Zaliczka zostaje przy anulowanej fakturze i przypomnienie żąda za dużo | `invoiceState.ts:116` | S–M |
| P10, P11 | Po „Zapłacone” wpłaty do faktury przestają się liczyć; PDF potwierdzenia pokazuje inne kwoty niż ekran | `jobs.ts`, `jobPdf.ts:165` | S |
| P12 | „Nowa wycena” klienta przestaje działać po zmianie nazwy poprzedniej — potwierdzone w kodzie | `newClientQuote.ts:23` | S |
| P13 | Podpis pod odbiorem częściowym trafia na protokół całości | `SiteSignatureDialog.tsx:56` | S–M |
| P14 | Zaakceptowane roboty dodatkowe nie wchodzą do zestawienia miesiąca | `billing.ts` | S–M |

## Niskie

- P15 „Po terminie” na Dziś spóźnia się o pół dnia. P16 protokół próby pokazuje podpisującego bez podpisu. P18 przypomnienie: „1234.5 zł czeka 1 dni”. P19 wycena odrzucona, a potem przyjęta liczy się w obu grupach. P20 grosz różnicy w CSV godzin. P21 zapłata jednej z dwóch faktur proponuje „Zapłacone”. P22 (podejrzenie) przykładowa budowa pozwala wystawić prawdziwą fakturę.
- D12 ZIP budowy pomija zdjęcia „po naprawie”. D13 zła data podpisu z pliku wywraca okno podpisu. D14 faktury nieczytelne dla starszej wersji nie trafiają do kopii i nic o tym nie mówi. D15 „Cofnij” usunięcia budowy pomija najstarsze wpisy.

## Rozbudowa (propozycje)

`doneAt` i `paidAt` w zleceniu (usuwa przyczynę P3, P6 i P7; zmiana danych), rejestr dla księgowej z podziałem na stawki VAT, faktura częściowa, „wpłacono / zostało” na przypomnieniu, wpłaty z faktur w zestawieniu miesiąca.

## Robota na budowie, Plany, Nauka (raport B)

Utrata danych:

| Nr | Co się dzieje | Gdzie | Rozm. | Pewność |
|---|---|---|---|---|
| B1 | „Nowa budowa” pod dawną nazwą przemianowanej budowy nadpisuje tę istniejącą (adres, inwestor), bez „Cofnij” | `NewSiteDialog.tsx:73`; wziąć id jak `resolveSite` | S | test |
| B2 | To samo co D1 (zmniejszanie zdjęć kasuje pola) | `photoShrink.ts:51` | S | kod, test |
| B3 | Zdjęcia giną przy pracy dwóch osób na jednym wpisie (`after`, a przy edycji także zwykłe zdjęcia, kształtki i rury) | `journalEntry.ts`, `editMerge.ts` | M | test |
| B4 | Zdjęcie z kolejki jest kasowane, gdy telefon nie zdołał go odczytać (pamięć, HEIC) | `photoQueue.ts:91` | S–M | prześledzone |
| B5 | „Zdjęcie czeka w kolejce — nie przepadło” bywa nieprawdą przy braku miejsca | `photoQueue.ts`, `StudyView.tsx:228` | S–M | prześledzone |
| B6 | Podyktowany brak przepada bez wybranej budowy albo przy pełnej liście | `spokenEntryApply.ts:62` | S | prześledzone |
| B7 | Powyżej 50 analiz planów część jest ukryta i nie wchodzi do kopii | `yPlans.ts:151`, `:330` | M | test |

Złe stany i liczby (rozmiar S, chyba że podano inaczej):

- B8 ponownie otwarta usterka wraca jako „Do sprawdzenia” (`yStudy.ts:438`). B9 = D3.
- B10 raport gubi godziny z dnia oznaczonego w Grafiku jako wolny (`report.ts:205`).
- B11 nieszczelna albo trwająca próba wyłącza przypomnienie o próbie przed zakryciem (`reminders.ts:67`).
- B12 zła podpowiedź skali z rysunku, np. „1:50, detal 1:20” → 1:20 (`plans/scale.ts:14`).
- B13 kolejka zdjęć trzyma nazwę budowy, nie id: po zmianie nazwy powstaje nowa budowa (`photoQueue.ts`).
- B14 limit nowych pytań dziennie da się przekroczyć (`learnActions.ts:29`).
- B15 zdjęcia punktów nie liczą się jako „przed zakryciem” (`coverPhotos.ts`, `nextAction.ts`).
- B16 po północy nie da się zapisać wyjścia z budowy (`EntryCheck.tsx:81`), S–M.
- B17 = część D2. B18 odznaczenie etapu w karcie i usunięcie własnego tematu w Nauce bez „Cofnij”.

Drobne: „Zdjęcia z dnia” pokazuje sukces mimo błędu; 21. zdjęcie po naprawie cicho odrzucane; „Odpowiedzialny” może przywrócić starą wartość; problemy zarchiwizowanych budów liczą się w otwartych; usterka z planu usuniętej budowy trafia do bieżącej; przy ponad 60 odczytach próby wypada początkowy.

Rozbudowa: przeniesienie wpisu do innej budowy i scalanie budów, kosz wpisów na 30 dni, bramka przed zakryciem, odbiór napraw z podpisem, poranne pytanie o brakujące wyjście z budowy.
