# Plan: Budowa i Dziennik, które naprawdę pomagają (2026-12-01)

Dział Praca ma już prawie wszystko, czego potrzebuje hydraulik: karty budów w segmentach, wpisy z dyktowania i zdjęć, punkty w pomieszczeniach, braki i hurtownię, próbę szczelności z minutnikiem, protokół odbioru z podpisem, rozliczenia, wyceny, faktury KSeF, „Zacznij dzień” i „Zakończ dzień”. Plany z 29.10, 10.11 i 15.11 są zrobione poza punktami czekającymi na telefon i decyzje (R1.1–R1.3, R2.3, R2.4, R4.2, R4.5).

Problem nie leży już w liczbie funkcji. Chodzi o trzy rzeczy:

1. **Nowa osoba nie wie, od czego zacząć.** Pusta Praca nic nie pokazuje, a funkcje są rozsiane po segmentach i menu „⋯”.
2. **Dziennik jest notatnikiem, a nie dowodem.** Brakuje tego, o co kłóci się z inwestorem: robót dodatkowych z akceptacją, decyzji inwestora, historii zmian wpisu.
3. **Odbiory i próby są tylko w połowie formularzami.** Próba szczelności ma minutnik, ale protokół z wynikiem w formie, którą da się wręczyć, jest tylko dla odbioru.

Ten plan dodaje mało nowych ekranów. Większość pracy to porządek, przykładowe dane i kilka brakujących typów wpisu.

## Zasady

- **Jeden oczywisty następny krok.** Ekran Budowa zawsze pokazuje jedną główną akcję zależną od pory dnia i stanu budowy.
- **Rękawice i słońce.** Główne akcje w dolnej połowie ekranu, cele co najmniej 48 px (56 px w trybie jednej ręki), bez gestów, których nie widać.
- **Dziennik jako dowód.** Wpis ma datę, autora i historię zmian, a eksport da się wręczyć klientowi albo szefowi.
- **Bez serwera.** Wszystko działa offline; wymiana przez PDF, paczkę `.budowa` i udostępnianie systemowe.
- **Chowanie zamiast usuwania** (decyzja PR-1): rzadko używane narzędzia idą pod „Więcej narzędzi”.

## Miary

Liczby „dziś” z pomiaru R1.4 (`e2e/workday.spec.ts`, chromium).

| Czynność | Stuknięcia dziś | Cel |
|---|---|---|
| Wejście na budowę | 2 | 1 (z ekranu Budowa) |
| Zdjęcie do wpisu | 2 | 2 |
| Wpis z kształtkami | 3 | 3 |
| Brak materiału | 3 | 2 |
| Odhaczenie etapu | 3 | 2 |
| Roboty dodatkowe z akceptacją klienta | 5 (2026-12-03) | 4 (z podpisem) |
| Protokół próby szczelności do wysłania | 3 (2026-12-03) | 3 po zakończeniu próby |
| Nowa osoba: pierwsze zdjęcie we wpisie od instalacji | nie mierzone | ≤ 60 s w teście z 2 znajomymi |

## Faza P0 — pierwsze uruchomienie i porządek

| Nr | Zadanie | Gdzie | Rozmiar |
|---|---|---|---|
| P0.1 ✅ 2026-12-02 | **Przykładowa budowa.** Przy pustej Pracy przycisk „Pokaż przykładową budowę”: „Łazienka — ul. Lipowa 5” z etapami, 6 punktami, 4 wpisami (w tym problem z naprawą), brakiem materiału i rozliczeniem. Oznaczona plakietką „Przykład”, usuwana jednym przyciskiem razem z danymi. Służy też do pokazywania aplikacji znajomym. Dane w osobnym znaczniku `demo: true`, nie trafiają do kopii ani do synchronizacji. | `src/lib/study/demoSite.ts`, zakładka Budowa | M |
| P0.2 ✅ 2026-12-02 | **Puste stany z akcją** na zakładce Budowa, w Dzienniku, w segmentach karty: jedno zdanie, co tu będzie, i jeden przycisk („Dodaj pierwszą budowę”, „Zrób zdjęcie”). | komponenty `study/` | S |
| P0.3 ✅ 2026-12-02 | **Mapa funkcji Pracy** (`docs/praca-mapa-funkcji.md`): każda funkcja, gdzie jest, ile stuknięć, licznik użycia z B0.1. Na tej podstawie R2.3 (schowanie nieużywanych) można zrobić bez tygodnia obserwacji, a potem poprawić po R1.3. | dokumentacja | S |
| P0.4 ✅ 2026-12-02 | **„Więcej narzędzi”** (R2.3): w karcie budowy i na zakładce Budowa jeden wiersz z narzędziami rzadkimi (poziomica, NFC, kalkulatory, kilometrówka, eksporty). Główne zostają na wierzchu: Zdjęcie, Wpis, Brak, Godziny, Etap. | `SiteCardDialog.tsx`, zakładka Budowa | M |
| P0.5 ✅ 2026-12-02 | **Spójne nazwy akcji.** Ten sam czasownik od przycisku do komunikatu („Dodaj brak” → „Dodano brak”). Przegląd wszystkich tekstów Pracy pod kątem nazw technicznych. | teksty `study/` | S |
| P0.6 ✅ 2026-12-02 (przytrzymanie wpisu zamiast zdjęcia — to wpis ma menu) | **Podpowiedzi przy pierwszym użyciu** (3 sztuki, nie samouczek): przytrzymanie zdjęcia, segmenty karty, „Zakończ dzień”. Raz pokazane, nie wracają. Istniejący mechanizm `guides.ts`. | `guides.ts` | S |

## Faza P1 — ekran Budowa jako „Teraz”

| Nr | Zadanie | Rozmiar |
|---|---|---|
| P1.1 ✅ 2026-12-02 | **Główna akcja zależna od stanu.** Rano bez rozpoczętego dnia: „Zacznij dzień na Lipowej”. W trakcie: „Zrób zdjęcie”. Po 15:00 albo po wyjściu z budowy: „Zakończ dzień”. Etap z zakryciem i punktami bez zdjęć: „3 punkty bez zdjęcia przed zakryciem”. Reguły w czystej funkcji `nextAction.ts` z testami. | M |
| P1.2 ✅ 2026-12-02 | **Pasek dnia** pod główną akcją: od kiedy jesteś na budowie, ile zdjęć i wpisów dziś, najbliższy termin (próba w toku, dostawa). | S |
| P1.3 ✅ 2026-12-02 | **Serie zdjęć.** Zdjęcia zrobione w ciągu 10 minut w tej samej budowie łączą się w jeden wpis z możliwością rozdzielenia. Dziś każde zdjęcie z szybkiego przycisku to osobny wpis albo ręczne dołączanie. | M |
| P1.4 ✅ 2026-12-02 | **Brak materiału w 2 stuknięciach:** „Brak” → lista ostatnich i częstych pozycji z katalogu z „+1”; dyktowanie zostaje jako druga droga. | S |
| P1.5 ✅ 2026-12-02 | **Etap w 2 stuknięciach:** bieżący etap jako pigułka na ekranie Budowa, stuknięcie odhacza z potwierdzeniem i „Cofnij”. | S |

## Faza P2 — Dziennik jako dowód

| Nr | Zadanie | Rozmiar |
|---|---|---|
| P2.1 ✅ 2026-12-02 | **Roboty dodatkowe.** Nowy typ wpisu: opis, zdjęcie, kwota albo „wg stawki”, akceptacja klienta (podpis na ekranie, istniejący `SignaturePad`, albo „zgoda SMS” z zapisaną datą i treścią wiadomości). Zaakceptowane roboty trafiają do rozliczenia budowy i do wyceny/faktury jako pozycje. Lista „Roboty dodatkowe” w segmencie Pieniądze. | L |
| P2.2 ✅ 2026-12-02 (bez podpisu) | **Decyzja inwestora.** Typ wpisu „Decyzja”: co ustalono (np. „przesunąć stelaż WC o 20 cm w lewo”), kto zdecydował, zdjęcie, opcjonalny podpis. Wyróżnione na osi i w PDF. | M |
| P2.3 ✅ 2026-12-02 | **Historia zmian wpisu.** Edycja wpisu starszego niż 24 h zapisuje poprzednią wersję (treść, data, autor). Na wpisie znacznik „edytowano 3.12” z podglądem wersji. Limit 5 wersji na wpis. Wymaga zmiany kształtu danych — przed kodem `docs/dane-wersje.md`. | M |
| P2.4 ✅ 2026-12-02 | **Dziennik budowy w PDF.** Eksport całej budowy albo zakresu dat w układzie zbliżonym do dziennika budowy: data, opis wykonanych robót, osoby, zdjęcia w miniaturach, decyzje i roboty dodatkowe wyróżnione, odcisk SHA-256 w stopce (B4.4). Wspólny kod z raportem dnia (`reportPdf`). Uwaga w dokumencie: to dziennik wykonawcy, nie urzędowy dziennik budowy z Prawa budowlanego. | M |
| P2.5 ✅ 2026-12-02 | **Pary „przed i po”.** Dziś problem ma zdjęcia przed i po naprawie. To samo dla dowolnego punktu: zdjęcie punktu z etapu „przed zakryciem” i „po montażu” obok siebie w karcie punktu i w PDF. | S |
| P2.6 ✅ 2026-12-02 | **Pogoda we wpisie** (decyzja PB-2): temperatura i opad z godziny wpisu, pobierane raz dziennie po współrzędnych budowy. Przydaje się przy pracach zewnętrznych i sporach o terminy. | S |

## Faza P3 — próby i odbiory jako dokumenty

| Nr | Zadanie | Rozmiar |
|---|---|---|
| P3.1 ✅ 2026-12-02 | **Protokół próby szczelności instalacji wodnej** z minutnika B3.1: ciśnienie początkowe i końcowe, czas, spadek, wynik, zdjęcie manometru (brakujące z B3.1), podpis. PDF w stylu protokołu odbioru. | M |
| P3.2 ✅ 2026-12-02 | **Protokoły innych prób** (decyzja PB-5): c.o. (ciśnienie próbne), kanalizacja (szczelność wodą), gaz tylko jako formularz bez obliczeń. Wspólny model `pressureTest.ts` z typem próby. | M |
| P3.3 ✅ 2026-12-02 | **Lista kontrolna przed odbiorem** dla etapu „Odbiór”: szablony hydrauliczne (zawory odcinające opisane, syfony z wodą, baterie bez przecieków, izolacje, zdjęcia punktów). Odhaczone pozycje trafiają do protokołu. | S |
| P3.4 ✅ 2026-12-02 (po pomieszczeniach) | **Odbiór częściowy.** Protokół dla wybranych pomieszczeń albo etapów (np. „łazienka na piętrze”), z listą punktów tylko z tego zakresu. | S |

## Faza P4 — przeglądanie dziennika

| Nr | Zadanie | Rozmiar |
|---|---|---|
| P4.1 ✅ 2026-12-02 | **Filtry osi:** typ wpisu (praca, problem, decyzja, roboty dodatkowe), etap, pomieszczenie, „tylko ze zdjęciami”. Filtry jako pigułki nad osią, pamiętane w sesji. | M |
| P4.2 ✅ 2026-12-02 (bez braków — nie mają punktu) | **Historia pomieszczenia i punktu:** z karty punktu „Wszystko o tym punkcie” — wpisy, zdjęcia, problemy, braki, w kolejności czasu. | S |
| P4.3 ✅ 2026-12-02 | **Kalendarz budowy:** miesiąc z kropkami dni z wpisami i ikoną decyzji/robót dodatkowych; stuknięcie przewija oś do dnia. Istniejące `dayDots.ts`. | S |

## Faza P5 — jakość i test z ludźmi

| Nr | Zadanie |
|---|---|
| P5.1 ✅ 2026-12-03 | `workday.spec.ts`: nowe kroki (roboty dodatkowe, protokół próby, przykładowa budowa) i miary z tabeli. |
| P5.2 ✅ 2026-12-03 | Axe na nowych ekranach i PDF-ach (teksty alternatywne miniatur). |
| P5.3 | **Test z 2 znajomymi** (po P0 i P1): 5 zadań bez podpowiedzi — dodaj budowę, zrób zdjęcie do wpisu, zgłoś brak, odhacz etap, wyślij raport dnia. Notujesz, gdzie się zatrzymali. Wyniki zmieniają kolejność P2–P4. |
| P5.4 ✅ 2026-12-04 (właściciel) | Ręczne QA telefonu z `docs/qa-praca-telefon.md` (R1.1), rozszerzone o P1–P3. |
| P5.5 ✅ 2026-12-03 | Opis każdej fazy w `docs/opis/praca.md`. |

## Kolejność

P0 → P1 → P5.3 (test z ludźmi) → P2 → P3 → P4 → reszta P5. P0.1 (przykładowa budowa) idzie pierwsze, bo jest potrzebne do pokazywania aplikacji i do testu z ludźmi.

## Decyzje dla właściciela

**Podjęte 2026-12-01:** PB-1…PB-5 według rekomendacji (przykładowa budowa jako przycisk w pustym stanie; pogoda wyłączona domyślnie; podpis i szkic SMS; historia po 24 h; c.o. i kanalizacja, gaz tylko formularz).

| Nr | Pytanie | Rekomendacja |
|---|---|---|
| PB-1 | Przykładowa budowa proponowana automatycznie przy pustej Pracy? | Tak, jako przycisk w pustym stanie, nie tworzona sama. |
| PB-2 | Pogoda we wpisie wymaga sieci i wysyła współrzędne budowy do usługi pogodowej (np. Open-Meteo, bez klucza). Włączać? | Wyłączona domyślnie, przełącznik w Ustawieniach Pracy. |
| PB-3 | Akceptacja robót dodatkowych: tylko podpis na ekranie, czy też „zgoda SMS”? | Oba; SMS jako szkic wiadomości z kwotą, bo klienta często nie ma na budowie. |
| PB-4 | Historia zmian wpisu: od razu czy po 24 h? | Po 24 h — poprawki literówek tego samego dnia nie zaśmiecają historii. |
| PB-5 | Które próby w P3.2 poza wodą? | C.o. i kanalizacja; gaz tylko formularz, bez obliczeń i bez sugerowania wyniku. |

## Poza zakresem

- Urzędowy elektroniczny dziennik budowy (EDB, GUNB) — wymaga konta i podpisu kwalifikowanego, aplikacja go nie zastępuje.
- Wspólna budowa na żywo z kilkoma osobami przez serwer — synchronizacja Yjs i paczka `.budowa` zostają jedyną drogą.
- KSeF Etap 2 (R3.6) — odłożony do decyzji o hostingu.
