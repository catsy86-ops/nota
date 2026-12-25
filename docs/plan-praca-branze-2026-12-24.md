# Praca dla wielu branż: hydraulik, elektryk, cieśla, wykończenia

> Plan z 2026-12-24. Część planu nadrzędnego `ostateczny.md` (Etap 8). Zrobione: B1, B2 i B4 (2026-12-24) oraz B3 (2026-12-25).
> Liczby z internetu sprawdzone 2026-12-24; źródła na końcu.

## Cel

Dział Praca ma działać tak samo dobrze dla elektryka, cieśli i ekipy wykończeniowej jak dziś dla hydraulika. Użytkownik wybiera branżę, a aplikacja podstawia właściwe etapy, listy, materiały, kalkulatory, pomiary i dokumenty.

**Zasada:** jeden dział i jeden kod. Branża to **paczka danych**, nie osobna wersja ekranów. Dodanie piątej branży ma wymagać jednego pliku z treścią i testu, bez zmian w ekranach.

## Co jest wspólne, a co hydrauliczne

**Wspólne już dziś:** budowy, dziennik, zdjęcia, godziny, dojazdy, braki, klienci, wyceny, faktury, należności, protokoły z podpisem, plan dnia, paczka `.budowa`.

**Wpisane na stałe pod hydraulika:**

| Co | Gdzie | Co z tym zrobić |
|---|---|---|
| Etapy budowy | `src/lib/study/stages.ts` (`DEFAULT_STAGES`) | Z paczki |
| Listy i zdjęcia etapu | `stageTemplates.ts` | Z paczki |
| Punkty: umywalka, WC, zimna, ciepła, kanalizacja | `points.ts` (`POINT_TYPES`, `ROOM_TEMPLATES`) | Z paczki, własne „strony” |
| Kroki: podejście → próba → biały montaż | `points.ts` (`POINT_STEPS`) | Trzy kroki zostają, nazwy z paczki |
| Kształtki i rury PEX, PP, Cu, PVC | `catalog.ts`, `kits.ts`, `PipesFields.tsx` | „Materiał” z jednostką |
| Próba szczelności | `pressureTest.ts` i 20 innych plików | Zostaje; obok ogólny „Pomiar” |
| Kalkulatory (6) | `CalculatorsSheet.tsx`, `calc.ts`, `cheats.ts` | Lista z paczki |
| Dyktowanie materiału | `spokenEntry.ts`, `spokenPipes.ts` | Słownik z paczki |
| Nauka (18 tematów, G-HEAT) | `content.ts` | Tylko hydraulik; inni mają własne pytania |
| Rodzaje instalacji i symbole | `src/lib/plans/systems.ts` | Na końcu |
| Tytuły dokumentów | `HandoverPaper.tsx`, `handover.ts` | Z paczki |
| Teksty podpowiedzi („Szukaj: rura, Lipowa…”) | `src/components/study/` | Z paczki |

## Jak to zbudować

### Paczka branży

Katalog `src/lib/study/trades/`: `types.ts`, `registry.ts` i po jednym pliku na branżę. Po B1 `TradePack` ma tylko pola, których kod używa (opis w `docs/opis/praca.md`); niżej szkic całości.

```ts
export interface TradePack {
  id: "hydraulik" | "elektryk" | "ciesla" | "wykonczenia";
  label: string;                 // „Elektryk”
  stages: SiteStage[];
  stageTemplates: Record<string, StageTemplate>;
  entryCheck: CheckItem[];       // lista przed wejściem
  points?: { types: PointType[]; steps: [string, string, string]; rooms: RoomTemplate[] };
  surfaces?: SurfaceType[];      // ściana, podłoga, połać w m²
  materials: MaterialGroup[];    // nazwa + jednostka (szt., m, m², m³, kg, l)
  kits: Kit[];
  measurements: MeasurementDef[];
  calculators: CalculatorId[];
  priceItems: { name: string; unit: string }[];   // bez kwot
  documents: { handoverTitle: string; measurementTitle?: string };
  words: { genitive: Record<string, string>; searchHint: string };
  wages: { kzis: string; gusGroup: string };
}
```

Paczki ładują się leniwie, razem z działem Praca. Paczka startowa ma ok. 0,3 KB zapasu, więc nic z tego nie może do niej trafić.

### Branża należy do budowy

- Nowe pole `SiteCard.trade`. **Brak pola oznacza hydraulika**, więc obecne budowy się nie zmieniają.
- Remont z kilkoma branżami: budowa ma jedną główną, a „Dodaj etapy z innej branży” dokłada etapy i materiały.
- Własne etapy, zestawy, listy i cennik użytkownika zawsze wygrywają z paczką.

### Ustawienia → Praca → „Branże”

- **Włącznik przy każdej branży.** Wyłączona znika z wyboru przy nowej budowie, z „Dodaj etapy z innej branży”, kalkulatorów, szukania i Nauki.
- **Domyślna branża** dla nowych budów, wybierana z włączonych. Zmiana nie rusza istniejących budów.
- **Jedna włączona = brak przełączania.** Pytanie o branżę i jej oznaczenia znikają z całej Pracy. Tak startuje każdy obecny użytkownik: włączony jest tylko hydraulik.
- **Wyłączenie niczego nie usuwa.** Budowy tej branży dalej się otwierają, z całą treścią i dokumentami; włącznik mówi, ile ich jest („Elektryk · 3 budowy”).
- **Ostatniej włączonej branży nie da się wyłączyć.** Wyłączenie domyślnej przenosi domyślną na pierwszą włączoną i mówi o tym w dymku z „Cofnij”.
- **Zmiana branży budowy** jest w karcie budowy. Etapy już odhaczone zostają, a nowe dochodzą po potwierdzeniu.
- **Zapis** na urządzeniu, w nowym kluczu `localStorage` objętym kopią, jak reszta ustawień Pracy. Drugi telefon może mieć włączone inne branże, a budowy zobaczy wszystkie.
- Ten sam wybór jest w karcie startowej „Ustaw Pracę pod robotę” (`WorkSetupCard.tsx`).

### Zgodność danych (sprawdzone w kodzie)

| Pułapka | Rozwiązanie |
|---|---|
| Karta bez własnych etapów pokazuje `DEFAULT_STAGES`. Na starszym telefonie budowa elektryka miałaby etapy hydrauliczne | Przy zakładaniu budowy innej branży etapy zapisać od razu w karcie |
| `cleanPoint` w starszej wersji zamienia nieznany typ punktu na „Inny” i przy odhaczeniu nadpisuje go na stałe | Zapisywać `type: "inny"` i prawdziwy typ w nowym polu; `mergeStored` zachowa je w starszej wersji |
| `cleanTest` w starszej wersji odrzuca nieznany rodzaj próby, czyli pomiar by zniknął | Pomiary innych branż w nowym polu wpisu, nie jako nowy `TestMedium` |
| Cennik robocizny (`yPricing.ts`) nie ma jednostki | Nowe pole `unit`; brak = jak dziś |
| Wzorce budów odrzucają nieznane typy punktów (`sitePatterns.ts`) | Czytać typy ze wszystkich paczek |
| Pole `trade` w karcie | Starsza wersja je zachowa (`SITE_CARD_KEYS`) |

`SCHEMA_VERSION` powinno zostać bez zmian; potwierdzi to test starszego klienta. Powierzchnie w m² to nowa mapa Yjs, więc przechodzą całą listę z `docs/dane-wersje.md`.

---

## Stawki z GUS

GUS podaje **zarobki pracowników**, a nie ceny usług. Najnowsze badanie według zawodów dotyczy **października 2024** (firmy od 10 osób; kwoty brutto, z premiami). Robi się je co dwa lata.

| Branża | Grupa w badaniu GUS | Średnio za godzinę | Średnio za miesiąc | Mediana | 10% zarabia ponad |
|---|---|---|---|---|---|
| Elektryk (7411) | 741 Elektrycy budowlani, elektromechanicy i elektromonterzy | **45,05 zł** | 8 533,86 zł | 7 932,81 zł | 13 005,26 zł |
| Hydraulik (7126) | 712 Robotnicy robót wykończeniowych i pokrewni | **36,30 zł** | 6 769,06 zł | 6 420,00 zł | 9 641,18 zł |
| Wykończenia: glazurnik (7122), tynkarz (7123) | 712, ta sama grupa | **36,30 zł** | 6 769,06 zł | 6 420,00 zł | 9 641,18 zł |
| Wykończenia: malarz (7131) | 713 Malarze i pokrewni | **38,33 zł** | 7 203,79 zł | 6 524,07 zł | 10 762,40 zł |
| Cieśla (7115) | 711 Robotnicy robót stanu surowego i pokrewni | **33,94 zł** | 6 330,19 zł | 5 700,00 zł | 9 388,00 zł |

**Trzy zastrzeżenia, które aplikacja musi pokazać:**

- To stawka dla całej grupy zawodów. GUS nie podaje w tych tablicach osobno cieśli ani hydraulika; oba wiersze z grupą 712 są z tego powodu takie same.
- Liczby mają dwa lata. Płace w budownictwie dalej rosną: w listopadzie 2026 było to 5,6% rok do roku (za portalem managerplus.pl, niesprawdzone w komunikacie GUS). Nie przeliczać ich po cichu; pokazywać z datą.
- Najniższa stawka godzinowa na zleceniu: **31,40 zł** w 2026 i **32,30 zł** od 1 stycznia 2027.

### „Moja stawka” zamiast gotowej ceny

Kalkulator, który z zarobku robi stawkę dla klienta:

> (stawka za godzinę × 1,2048 + koszty firmy na godzinę) ÷ część czasu, za którą płaci klient

1,2048 to składki pracodawcy na etacie w 2026 (20,48% przy przeciętnej składce wypadkowej). Przy etacie i średniej z GUS sam koszt godziny to ok. **54,30 zł** (elektryk), **43,70 zł** (hydraulik, glazurnik), **46,20 zł** (malarz) i **40,90 zł** (cieśla), jeszcze bez narzędzi, auta i dojazdów. Koszty i część płatnego czasu wpisuje użytkownik; aplikacja ich nie zgaduje. Przy jednoosobowej działalności zamiast 20,48% wpisuje się własne składki.

Wynik można jednym stuknięciem ustawić jako stawkę budowy (`SiteCard.rate`).

### Ceny robocizny na rynku

Orientacyjne widełki z portali, bez materiału. Zakres prac i VAT różnią się między źródłami.

| Branża | Praca | Widełki |
|---|---|---|
| Elektryk | Punkt elektryczny | 90–190 zł netto (Oferteo) |
| Elektryk | Gniazdo lub włącznik, montaż | 35–60 zł/szt. (kb.pl) |
| Elektryk | Punkt oświetleniowy | 100–180 zł/szt. (kb.pl) |
| Elektryk | Rozdzielnica, montaż | 400–550 zł/szt. (kb.pl) |
| Cieśla | Więźba dwuspadowa | 60–110 zł/m² (kb.pl, Murator) |
| Cieśla | Strop drewniany | 60–120 zł/m² (kb.pl) |
| Cieśla | Podbitka drewniana | 45–70 zł/m² (kb.pl) |
| Wykończenia | Gładź ze szlifowaniem | 50–75 zł/m² (Murator) |
| Wykończenia | Malowanie dwukrotne | 18–25 zł/m² (kb.pl), 25–70 zł/m² (Murator) |
| Wykończenia | Płytki na ścianie | 110–160 zł/m² (kb.pl), 120–180 zł/m² (Murator) |
| Wykończenia | Panele | 70–85 zł/m² (kb.pl), 55–80 zł/m² (Murator) |

**Rekomendacja:** tych widełek nie wbudowywać w aplikację. Są cudze, różnią się o kilkadziesiąt procent i szybko się starzeją. Paczka daje nazwy pozycji i jednostki, a kwoty wpisuje użytkownik. Dane GUS można pokazać, z podaniem źródła i daty.

---

## Treść paczek

To szkic do poprawienia przez fachowca z danej branży. Punkty bez źródła w tabeli źródeł pochodzą z ogólnej wiedzy.

### Elektryk

- **Etapy:** trasowanie → bruzdy i puszki → kable → zdjęcia przed zakryciem → rozdzielnica → osprzęt → pomiary → odbiór.
- **Punkty:** gniazdo, gniazdo podwójne, włącznik, oświetlenie, siła 400 V, płyta, internet, domofon, rolety. Kroki: kabel → pomiar → osprzęt.
- **Materiał:** przewody w metrach (3×1,5, 3×2,5, 5×2,5), puszki, gniazda, wyłączniki nadprądowe i różnicowoprądowe.
- **Kalkulatory na start:** spadek napięcia, dobór przekroju i zabezpieczenia, długość kabla z zapasem. Później: prąd z mocy, wypełnienie rozdzielnicy.
- **Pomiary:** ciągłość przewodów ochronnych, rezystancja izolacji (obwód 230/400 V: próba 500 V, wynik co najmniej 1 MΩ), pętla zwarcia, różnicówka, biegunowość.
- **Dokument:** protokół pomiarów z obwodami w wierszach. Aplikacja zapisuje wyniki, ale nie orzeka o bezpieczeństwie; podpisuje osoba z uprawnieniami (imię i nazwisko, numer uprawnień, miernik).

### Cieśla

- **Etapy:** odbiór drewna → murłaty → krokwie skrajne i kalenica → pozostałe krokwie → jętki, kleszcze i wiatrownice → impregnacja cięć → membrana, kontrłaty i łaty → odbiór.
- **Powierzchnie:** połać, strop, ściana szkieletowa, podbitka, taras; w m².
- **Materiał:** drewno według przekroju i długości z sumą w m³, łączniki, wkręty, membrana, impregnat.
- **Kalkulatory:** długość krokwi i kąt połaci, kubatura drewna, liczba łat, rozstaw krokwi.
- **Pomiary:** wilgotność drewna. Poradniki podają 15–18%, a powyżej 20% odradzają montaż.
- **Lista odbioru:** zgodność z projektem, przekroje i rozstaw, pion i poziom, kotwienie murłat, komplet usztywnień, zaimpregnowane cięcia.

### Wykończenia i remonty

- **Etapy:** demontaż i zabezpieczenie → instalacje → tynki i wylewki → schnięcie → sucha zabudowa → gładzie → płytki → malowanie → podłogi i drzwi → poprawki i odbiór.
- **Powierzchnie:** ściany, sufit i podłoga liczone z wymiarów pokoju, z odjęciem okien i drzwi. To najważniejsza funkcja tej branży, bo z niej wynika materiał i wycena.
- **Materiał:** farba, grunt, gładź, klej, fuga, płytki, płyty g-k i profile.
- **Kalkulatory:** farba z wydajności i liczby warstw, płytki z zapasem na docinki, klej i fuga, płyty g-k.
- **Pomiary:** wilgotność podkładu metodą CM. Źródła podają 2% pod okładziny i 3% dla paneli i drewna; próg ustala producent, więc użytkownik wpisuje własny.
- **Schnięcie:** termin „można kłaść od…” liczony od daty wylewki i liczby dni podanej przez producenta.
- **Dodatkowo:** lista poprawek z odbioru ze zdjęciami, na obecnych „usterkach”.

### Hydraulik

Dzisiejsza treść bez zmian, przeniesiona do paczki. Zostają Nauka i próba szczelności.

---

## Kolejność prac

| Faza | Zawartość | Rozmiar | Gotowe, gdy |
|---|---|---|---|
| **B0** | Rozmowa z jednym elektrykiem, cieślą i wykończeniowcem: co zapisują, czego szukają, co wysyłają klientowi | 👤 | Poprawione szkice paczek |
| **B1** ✅ 2026-12-24 | Typ paczki, rejestr i przeniesienie hydraulika | M | Wszystkie obecne testy i zrzuty Pracy przechodzą bez zmian |
| **B2** ✅ 2026-12-24 | `trade` w karcie, Ustawienia „Branże” (włączanie, domyślna), wybór przy nowej budowie, zmiana w karcie, etapy, listy i teksty z paczki | M | Budowa elektryka nie pokazuje żadnego słowa hydraulicznego; z jedną branżą Praca wygląda jak dziś; stary klient niczego nie gubi |
| **B3** ✅ 2026-12-25 | Jednostka w cenniku i podpowiedziach materiału, „Moja stawka” z danymi GUS. Materiał we wpisach w m², m³ i kg przechodzi do B5, bo hydraulik i elektryk liczą tylko sztuki i metry | M | Wycena w zł/m² i zł/szt. aż do PDF-u |
| **B4** ✅ 2026-12-24 | **Elektryk:** punkty, kalkulatory, protokół pomiarów | L | Test „dzień elektryka” od wejścia do faktury |
| **B5** | Powierzchnie w m² i **Wykończenia** | L | Pokój 4×3 m daje ściany, farbę i pozycję w wycenie |
| **B6** | **Cieśla:** drewno w m³, połacie, odbiór więźby | M | Test „dzień cieśli” |
| **B7** | Plany: rodzaje instalacji i symbole elektryczne | L | Trasa kabla i gniazda na planie, lista materiału |
| **B8** | Własna branża: kopia paczki do edycji, zapis i wysłanie pliku | M | Dekarz robi swoją paczkę bez programisty |

**Dlaczego elektryk pierwszy:** ma punkty w pomieszczeniach, zakrywane trasy, pomiar i osprzęt, czyli prawie ten sam układ co hydraulik. Wykończenia wymagają nowego liczenia powierzchni, a cieśla z niego skorzysta.

**Kiedy:** B1–B4 zrobione przed wydaniem 1.0 (B2 i B4 na życzenie właściciela z 24.12). Nowe pola są dodatkowe, więc starsza wersja aplikacji niczego nie gubi. B5–B8 po wydaniu.

## Testy

- Test kompletności paczek: każda ma etapy, listy, materiały, dokumenty i poprawne jednostki.
- Ustawienia: jedna branża ukrywa wybór, wyłączenie zostawia budowy, ostatniej nie da się wyłączyć.
- Strażnik słów: ekrany budowy innej branży nie zawierają „rura”, „kształtka” ani „szczelność”.
- Zgodność: dokument z nową branżą otwarty i zapisany starszą wersją nie gubi pól.
- Kalkulatory: wyniki policzone ręcznie, z podanym wzorem.
- Po jednym teście „dzień pracy” na branżę, wzorem jest `e2e/workday.spec.ts`.
- Budżet: paczka startowa bez zmian.

## Ryzyka

- **Bez rozmów (B0) treść będzie książkowa.** Dlatego paczki da się edytować, a nie tylko wybrać.
- **Pomiary elektryczne mają skutki dla bezpieczeństwa.** Aplikacja pokazuje próg i jego źródło, ale nie pisze „instalacja bezpieczna”. Progi musi potwierdzić elektryk z aktualnym wydaniem normy; opracowanie SEP opiera się na wydaniu z 2008, a nowsze jest z 2016.
- **Nauka dla nowych branż** wymaga materiału ze źródłem. Do tego czasu zakładka pokazuje tylko własne pytania użytkownika.

## Decyzje właściciela (2026-12-24)

1. **Pierwszy jest elektryk**, potem wykończenia i cieśla.
2. **Budowa ma jedną główną branżę**; etapy i materiały z innych można dołożyć.
3. **Bez widełek cen z portali w aplikacji.** Zostają dane GUS i własny cennik.
4. **Branże włącza, wyłącza i przełącza się w Ustawieniach** (opis wyżej).

**Elektryk** (24.12, przyjęte wszystkie propozycje):

1. **Zakres na początek:** mieszkania i domy, nowa instalacja i wymiana starej. Bez hal, fotowoltaiki, alarmów i sieci komputerowych.
2. **Etapy:** trasowanie → bruzdy i puszki → kable → zdjęcia przed zakryciem → rozdzielnica → osprzęt → pomiary → odbiór.
3. **Protokół pomiarów:** wyniki, próg ze źródłem i PDF do podpisu. Progi z aktualnej normy potwierdza elektryk z uprawnieniami; bez tego aplikacja zapisuje same wyniki, bez progów. Nigdy nie pisze, że instalacja jest bezpieczna.
4. **Podpis pod pomiarami:** imię i nazwisko, numer uprawnień, miernik.
5. **Wycena:** za punkt, a przy drobnych pracach za godzinę.
6. **Kalkulatory na start:** spadek napięcia, dobór przekroju i zabezpieczenia, długość kabla z zapasem.
7. **Symbole elektryczne na planach:** później, osobny krok (B7).
8. **Kiedy:** pierwotnie po wydaniu 1.0; tego samego dnia właściciel zdecydował, żeby zrobić elektryka od razu.

## Źródła

**Stawki i przepisy**
- [GUS, Struktura wynagrodzeń według zawodów za październik 2024](https://stat.gov.pl/obszary-tematyczne/rynek-pracy/pracujacy-zatrudnieni-wynagrodzenia-koszty-pracy/struktura-wynagrodzen-wedlug-zawodow-za-pazdziernik-2024-r-,4,12.html), [tablice XLSX](https://stat.gov.pl/download/gfx/portalinformacyjny/pl/defaultaktualnosci/5474/4/12/1/tablice_struktura_wynagrodzen_wedlug_zawodow_za_pazdziernik_2024_v01.xlsx): tabl. 5 (miesiąc), 6 (godzina), 13 (mediana i decyle)
- [Klasyfikacja zawodów, Dz.U. 2018 poz. 227](https://eli.gov.pl/api/acts/DU/2018/227/text.html): kody 7115, 7122, 7123, 7126, 7131, 7411
- [Płaca minimalna 2027, Dz.U. 2026 poz. 1213](https://eli.gov.pl/eli/DU/2026/1213)
- [Składki pracodawcy 2026](https://poradnikprzedsiebiorcy.pl/-skladki-zus-za-pracownikow-stopy-procentowe-i-zrodla-ich-finansowania-2026)
- [Płace w listopadzie 2026 według sekcji](https://managerplus.pl/srednie-wynagrodzenie-listopad-2026)

**Ceny robocizny**
- kb.pl: [elektryk](https://kb.pl/cenniki/uslugi/cena-za-punkt-elektryczny-sprawdzamy-cenniki-elektrykow), [remonty](https://kb.pl/porady/cennik-uslug-remontowych-w-roznych-regionach-polski/), [roboty budowlane](https://kb.pl/porady/cennik-robot-budowlanych-w-roznych-regionach-polski/), [dach](https://kb.pl/porady/cennik-uslug-dekarskich-w-roznych-regionach-polski/)
- [Oferteo, usługi elektryczne](https://www.oferteo.pl/artykuly/cennik-uslug-elektrycznych)
- Murator: [remont](https://muratordom.pl/remont-domu/odnawianie-wnetrz/ile-kosztuje-remont-w-2026-roku-cennik-uslug-remontowych-i-budowlanych-aa-p42H-hMDE-yQG5.html), [więźba](https://muratordom.pl/cenniki-budowlane/koszt-wiezby-dachowej-w-2026-roku-od-czego-zaleza-ceny-aa-xR18-ihfz-FJsq.html)

**Treść techniczna**
- [SEP, wykonywanie pomiarów (2021)](https://sep.com.pl/opracowania/opracowania_wykonywanie_pomiarow-2021.pdf): zakres prób i rezystancja izolacji
- [Montaż więźby krok po kroku](https://cenauslug.pl/poradniki/montaz-wiezby-dachowej-krok-po-kroku-kluczowe-etapy-bledy-i-odbior-prac-od-ciesli): etapy i odbiór
- [Drewno na więźbę](https://muratordom.pl/budowa/dach/jakie-drewno-na-wiezbe-musi-byc-dobrze-przygotowane-zaimpregnowane-o-odpowiedniej-wilgotnosci-i-klasie-wytrzymalosci-aa-RjkA-WJRD-XibB.html): wilgotność
- [Kolejność prac wykończeniowych](https://muratordom.pl/przed-budowa/organizacja-budowy/kolejnosc-prac-wykonczeniowych-od-stanu-surowego-zamknietego-14-najwazniejszych-etapow-aa-yAZ4-q5RR-PVpa.html): etapy
