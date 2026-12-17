# Wersje danych i migracje

Zasady zmiany kształtu danych w Notatniku i dziennik formatów. Czytaj przed każdą zmianą, która dodaje, przenosi albo usuwa pole, mapę Yjs, klucz `localStorage`, bazę IndexedDB albo sekcję kopii. Decyzja: [ADR-11](adr.md#adr-11-jedna-wersja-formatu-wymaganie-w-dokumencie-rejestr-migracji). Plan źródłowy: `docs-zrobione/plan-migracje-yjs-2026-11-15.md`.

## Zasady

1. **Najpierw dodawaj, potem przenoś, na końcu usuwaj** — w trzech osobnych wydaniach. Stare pole albo mapę usuwasz dopiero, gdy wszystkie urządzenia z rejestru (widziane w ostatnich 30 dniach) mają wersję czytającą nowe i minęło 90 dni.
2. **Migracja jest idempotentna i deterministyczna.** Dwa uruchomienia albo dwa urządzenia naraz dają po scaleniu ten sam stan. Identyfikatory wynikają z danych źródłowych (bez losowania), w przenoszonych danych nie ma `Date.now()`. O tym, czy migracja jest zrobiona, decyduje obecność znacznika, nie jego wartość.
3. **Migracja nie jest zmianą użytkownika.** Nie rusza `updatedAt`, ma własne `origin` transakcji (`migration:<id>`), nie trafia do historii wersji.
4. **Znacznik w tej samej transakcji co dane** (mapa `docMigrations` dla dokumentu). Znaczniki w `localStorage` tylko dla danych lokalnych.
5. **Nieznane przeżywa.** Kod, który przepisuje wpis, zachowuje pola, których nie zna (`mergeStored`, `toStored` w `src/lib/extraFields.ts`). Kod, który czyta mapę, ignoruje nieznane klucze.
6. **Nowsze dane = tylko odczyt.** Wymaganie w dokumencie (`docFormat`) wyższe niż `SCHEMA_VERSION` aplikacji — baner i prośba o aktualizację.
7. **Jedna wersja formatu, jeden rejestr.** `SCHEMA_VERSION` rośnie przy każdej zmianie, której stary klient nie przeżyje bez strat. Każda zmiana ma wpis w dzienniku niżej i wzorzec dokumentu w tym samym commicie.
8. **Przed migracją migawka** stanu (14 dni, najwyżej 3).
9. **Nie zmieniaj znaczenia pola.** Pole o nowym znaczeniu albo jednostce dostaje nową nazwę; stare dalej znaczy to samo. Wzorce: `src/lib/migrations/patterns.ts`.
10. **Klucz `localStorage` w nowym kształcie dostaje nową nazwę** (`.v1` → `.v2`) i przechodzi przez `migrateKey` (`src/lib/storage/migrateKey.ts`): nowy zapisany raz, pod blokadą migracji, stary zostaje do następnego wydania i dopiero wtedy `dropOldKey`.
11. **Baza IndexedDB w nowym kształcie dostaje nową nazwę** (np. `kaczy-images-v2`) i migrację kopiującą ze starej. Nie używaj `onupgradeneeded` w bazie, którą otwiera cudza biblioteka (`idb-keyval`, `y-indexeddb`) — biblioteka nie zna twojej wersji i może skasować magazyn. Starą bazę usuwasz dopiero po potwierdzonym odczycie nowej (liczba wpisów się zgadza), najwcześniej wydanie później. Spis baz: `docs/dane-spisy.md`.

### Limity pól nowszej wersji

Pole, które ma przeżyć zapis w starszej wersji, musi zmieścić się w limitach `pickExtra` (`src/lib/extraFields.ts`): najwyżej **8** nieznanych pól na wpis, klucz `[a-z][A-Za-z0-9]{0,23}`, wartości proste (napis do **200** znaków, liczba, wartość logiczna) albo płaska tablica do **16** takich wartości, razem do **512** bajtów JSON. Większe pole wymaga podniesienia `SCHEMA_VERSION` i wymagania w `docFormat` — nie licz, że przeżyje w starszym kliencie. Wpis, którego starsza wersja w ogóle nie powinna widzieć, dostaje `v` (minimalna wersja czytelnika, `tooNew`).

Wyjątki od zasady 5 są w `src/lib/docMapsInventory.test.ts` (`EXEMPT`) — każdy z uzasadnieniem. Nowa mapa bez kategorii zatrzymuje test.

## Dziennik formatów

| `SCHEMA_VERSION` | Od | Commit | Co się zmieniło | Zgodność do usunięcia |
|---|---|---|---|---|
| 1 | 2026-10-26 | `53decc7b` | Numer formatu ogłaszany w awareness, baner starszej wersji. Wcześniejsze dokumenty traktowane jak 0. | — |
| 2 | 2026-10-26 | `98706d2f` | Notatki prywatne w szyfrogramie v2 (metadane w treści), zapis za bramką wersji. | odczyt v1 skarbca: nie wcześniej niż 2027-10 (MG-1: 12 miesięcy) |
| 3 | 2026-11-18 | `ec8be170` | `clean*` zachowuje nieznane pola i zna `v`; wymaganie wersji w dokumencie (`docFormat`, `75487586`). | — |
| 4 | 2026-12-04 | K6.3 | Pliki skarbca: manifest `files` w szyfrogramie notatki prywatnej, żeton `v3` (AAD z wersją), cecha `docFormat["vault-files"] = 4`, jawne `vaultBlobs`. Bramka `writeFormatAllowed(4)`: wersje ze schematem 3 nie znają `v3`. | — |

Granica (D1.4): klienci sprzed **2026-11-18** nie znają `docFormat` ani zachowywania pól. Zmiana niszcząca dla nich wymaga rejestru urządzeń (od 2026-11-19, `069616d6`) — bramka `writeFormatAllowed` liczy urządzenia z ostatnich 30 dni.

Pola dodane bez zmiany `SCHEMA_VERSION` (starszy klient je przeżywa albo gubi bez szkody): `VaultMeta.vid` i `vid` w pinie `kaczy.vault.pin.v1` (K8, 2026-11-30) — starsza wersja zachowuje je przy dopisaniu passkeya (`{...meta}`), gubi przy zmianie hasła; brak `vid` = dawna reguła następcy w `rememberPrevHeader`. Pola wpisu `testSystem`, `testPhoto`, `testSigner`, `testSigned`, `testSignature` (P3.1, 2026-12-02) i `wTemp`, `wRain` (P2.6, 2026-12-02) — proste liczby w limitach `pickExtra`, starsza wersja je zachowuje. Klucz `workTrials` w `kaczy.features.v1` (R2.4, 2026-12-03) — starsza wersja go odrzuca, flaga wraca do wyłączonej. Usunięcie ośmiu kluczy `relaySync`, `graphLocal`, `searchIndex`, `bases`, `richContent`, `folderSync`, `canvas`, `localAi` z `kaczy.features.v1` (S-1, 2026-12-10) — kod ich nie czytał; nowsza wersja odrzuca je ze starszej kopii, starsza dostaje je jako wyłączone. Pole `quiet` (`{ from, to }`, „GG:MM”) w `kaczy.push.v1` (godziny ciszy, C1 planu powiadomień, 2026-12-04) — starsza wersja zachowuje je przy zapisie (`{ ...get() }`) i ignoruje. Pole `morning` („GG:MM”) w tym samym kluczu (poranne podsumowanie, C2, 2026-12-04) i pole `snooze` (`in10` | `inHour` | `evening` | `tomorrow9`, przycisk „Odłóż”, C5, 2026-12-04) — tak samo. Pole `urgent` (`true` albo brak) w `kaczy.alarms.v1` („Pilne jak budzik”, A6, 2026-12-04) — starsza wersja zachowuje je przy zapisie i ignoruje. Klucz `kaczy.alarms.plan.v1` (`{ savedAt, items: [{ key, at, title, url }] }`, do 400, A7 planu powiadomień, 2026-12-04) — tylko APK, per urządzenie, poza kopią; zły kształt = brak (`cleanSavedPlan`), starsza wersja go nie zna. Wpis `/__push-log` (lista do 50 `{ at, src, ev, title, url?, id? }`, historia powiadomień, C4, 2026-12-04) w Cache Storage `notki-push` — lokalny, poza kopią i synchronizacją, czyszczony przy odczycie (`cleanNotifyLog`). Wpis `/__push-snooze` (`{ label }`) w Cache Storage `notki-push` (C5) — tylko dla workera, odtwarzany przy kolejnym wyborze; bez niego worker pokazuje „Odłóż 10 min”. Mapa `studyEntryVersions` (P2.3, 2026-12-02) — historia wpisów dziennika; starsza wersja jej nie czyta ani nie zapisuje, więc nic nie traci. Baza `kaczy-photo-queue` (kolejka zdjęć R4.2, 2026-12-05) — lokalna, poza kopią i synchronizacją; starsza wersja jej nie zna, a zdjęcie zostawione w kolejce dopisze się po powrocie do nowszej wersji. Kształt wpisów dziennika bez zmian. Pole `stampNewNote` (wartość logiczna) w `kaczy.viewPrefs.v1` (NN-3, 2026-12-10) — starsza wersja zachowuje je przy zapisie (`setViewPref` rozpakowuje cały obiekt) i ignoruje; brak = wyłączone. Klucze `diskFolder` (Faza 7) i `canvasBoard` (Faza 8) w `kaczy.features.v1` (2026-12-12) — nowe nazwy zamiast dawnych martwych `folderSync` i `canvas` (zasada 9: stara kopia z włączonym martwym przełącznikiem nie włącza nowej funkcji); starsza wersja je odrzuca. Uchwyt `kaczy.folderSyncHandle` w `idb-keyval` (Faza 7) — per urządzenie, poza kopią. Mapa `canvases` (Faza 8, 2026-12-12): `Y.Map` na kanwę z `nodes`/`edges` (`Y.Map` na węzeł i krawędź) — pole nowszej wersji to osobny klucz, starsza wersja mapy nie zna i jej nie rusza; kategoria `EXEMPT` w spisie map. Sekcja kopii `canvases` (JSON tablica kanw) — starsza wersja aplikacji ją pomija (schemat kopii odrzuca nieznane pola), więc wczytanie nowej kopii w starej wersji gubi tylko kanwy; scalanie bez nadpisywania, koperta i `schema` bez zmian. Klucz `meaningSearch` w `kaczy.features.v1` (Faza 9, 2026-12-12) — nowa nazwa zamiast dawnego martwego `localAi`; starsza wersja go odrzuca. Baza `notki-ai-embeddings-v1` / `vectors` (osadzenia notatek, własne `idb-keyval`, wpis `{ model, fp, vecs }`) i Cache Storage `notki-ai-e5s-761b726d` (pliki modelu) — per urządzenie, poza kopią i synchronizacją; zmiana modelu albo sposobu liczenia = nowy `MODEL_TAG` (stare wpisy odpadają przy odczycie) i nowa nazwa cache. Analizy planów (P1 planu rozwoju, 2026-12-15): pole projektu `wastePct` (liczba 1–50, przeżywa zapis starszej wersji przez `mergeStored`) i klucz `m␁pid` w mapie `plans` z cenami jednostkowymi (obiekt materiał → zł, `cleanPrices`). Starsza wersja klucz `m` pomija przy odczycie i przy scalaniu kopii, a przy usuwaniu analizy kasuje go razem z resztą (wszystkie klucze z `pid`); traci najwyżej ceny przy odtworzeniu z kopii. Plany z PDF (P3 planu końcowego, 2026-12-17): klucz `x␁pid` w mapie `plans` ze źródłem `{ kind: "pdf", ref, size, page, pages, pageW, pageH }` (`cleanSource`) i plik PDF w `kaczy-images-v1` (typ `application/pdf`). Źródło niezgodne z `cleanSource` albo bez projektu `p␁pid` jest pomijane przy odczycie i w kluczach plików. Osobny klucz, nie pole projektu — obiekt nie mieści się w `pickExtra`, a starsza wersja zgubiłaby go przy zapisie projektu. Raster strony siedzi w `image`/`work` jak zrzut, więc starsza wersja otwiera taką analizę normalnie (bez ostrych kafli z PDF). Starsza wersja klucz `x` pomija przy odczycie i scalaniu kopii, a przy usuwaniu analizy kasuje go z resztą. Jej odśmiecanie nie zna pliku PDF i po 7 dniach (`GC_GRACE_MS`) może skasować go u siebie — podkład rastrowy dalej działa, a nowsza wersja dostaje wtedy kafle z oryginału rastra. Znaczniki planu (P4 planu końcowego, 2026-12-17): klucz `a␁pid␁id` w mapie `plans`, wartość `{ id, type, pts, shape?, text?, color?, entryId?, at }` (`cleanMark`; `type`: `measure`, od P5 `pin`, `cloud`, `arrow`, `text`; `color` to nazwa tokenu, nie hex). Starsza wersja nie zna rodzaju `a` i pomija go przy odczycie i scalaniu kopii, a przy usuwaniu analizy kasuje razem z resztą (wszystkie klucze z `pid`); traci najwyżej znaczniki przy odtworzeniu z kopii. Plany z DXF (P6 planu końcowego, 2026-12-17): źródło `x␁pid` z `kind: "dxf"` (`{ kind, ref, size, minX, minY, w, h, units }`, `cleanSource`) i plik DXF w `kaczy-images-v1` (typ `application/dxf`); starsza wersja (P3–P5) odrzuca nieznany `kind` w `cleanSource` i otwiera analizę z samego rastra, a jej `planRefsIn` nie liczy pliku DXF (odśmiecanie po 7 dniach może go u niej skasować — nowsza wersja dostaje wtedy raster). Klucz `l␁pid` (`{ hidden: string[] }`, `cleanLayers`, do 2000 nazw po 255 znaków) — ukryte warstwy; starsza wersja go pomija, a przy usuwaniu analizy kasuje z resztą. Wersje planu (P7 planu końcowego, 2026-12-17): pola projektu `series` (id) i `rev` (1–999) — proste wartości, starsza wersja zachowuje je przy zapisie projektu (`mergeStored`); klucz `v␁pid` (`{ to, m: [6 liczb] }`, `cleanAlign`) — wyrównanie do porównania, starsza wersja go pomija. Bloki → symbole (P8 planu końcowego, 2026-12-17): klucz `b␁pid` (`{ map: { nazwa bloku: rodzaj symbolu } }`, `cleanBlockMap`, do 500 nazw) — starsza wersja go pomija, a przy usuwaniu analizy kasuje z resztą.

### Kopia zapasowa i pliki wymiany

| Plik | Pole wersji | Wersje | Reguła |
|---|---|---|---|
| Pełna kopia JSON (`exportNotes.ts`) | `version` (koperta) i od 2026-11-23 `schema` (= `SCHEMA_VERSION`) | koperta 1–3 | nowsza koperta albo `schema` — odmowa przed czymkolwiek; starsza — wczytanie (wzorce `src/test/fixtures/backups/`) |
| Plik synchronizacji (`yjsFileSync.ts`) | `version` | 1–2 | nowsza — odmowa, starsza — wczytanie |
| Paczka budowy (`study/sitePackage.ts`) | `version` | 1 | nowsza — odmowa, starsza — wczytanie |

**Limity pełnej kopii JSON (2026-12-08, plan Pracy P0.2).** Budżet plików w kopii `BACKUP_ATTACHMENTS_BUDGET_BYTES` 40 → 100 MB, limit wczytywania `MAX_IMPORT_FILE_SIZE` 120 → 200 MB. Koperta i `schema` bez zmian. Starsza wersja aplikacji odmówi wczytania kopii większej niż 120 MB komunikatem o rozmiarze (nic nie zapisuje) — najpierw aktualizacja. Zdjęcia dziennika w kopii idą od budów nie w archiwum i od najnowszych (`journalImageOrderIn`).

**Pole `Note.futureContent` (2026-12-07).** Klucz `futureContent` w `Y.Map` notatki istnieje od K0 cz. 2 (2026-11-20); teraz jest też w projekcji `Note`, w kopii JSON i w schemacie importu (`noteSchema`, napis ≤ 64 KB). Bez podniesienia `SCHEMA_VERSION`: starszy klient nie traci więcej niż dotąd (gubił pole przy `upsertNote` i imporcie także przed zmianą), a w kopii JSON nieznane pole notatki pomija. Nowy klient czyta kopie bez pola jak wcześniej.

## Decyzje właściciela (2026-11-23)

- **MG-1:** kopie zapasowe wczytywane bezterminowo; migracje dokumentu usuwane po 12 miesiącach (`D7.3`, każda osobnym commitem ze wzorcem).
- **MG-2:** dokument z nowszej wersji — tylko odczyt.
- **MG-3:** urządzenie niewidziane 30 dni przestaje blokować nowy format.
- **MG-4 / QL-1:** migawki przed migracją i kopie OPFS bez szyfrowania kluczem skarbca (notatki prywatne są w nich i tak zaszyfrowane).

## Lista kontrolna: zmieniam kształt danych

1. Czy zmiana dodaje pole, które starsza wersja zgubi albo źle odczyta? Jeśli zmieści się w limitach wyżej i nie zmienia znaczenia istniejącego pola — wystarczy zasada 5 i test w spisie map.
2. Czy istniejące pole zaczyna znaczyć co innego? Wtedy nowa nazwa (zasada 9).
3. Czy starsza wersja nie powinna pisać do tych danych? Cecha w `docFormat` z wymaganą wersją i blokada w magazynie (`docWritable`).
4. Czy trzeba przepisać istniejące dane? Migracja w `src/lib/migrations/registry.ts` (`DOC_MIGRATIONS`), z `check`, testem na wzorcach (`src/test/fixtures/docs/registry.test.ts` przechodzi przez cały rejestr) i testem spóźnionego starego klienta (D3.4) oraz rozmiaru (D3.6).
5. `SCHEMA_VERSION` + 1, wiersz w dzienniku wyżej, nowy wzorzec dokumentu (`GEN_DOC_FIXTURE=1 npx vitest run src/test/fixtures/docs/generate.test.ts`).
6. Nowa sekcja kopii, nowy klucz `localStorage` albo baza IndexedDB? Wpis w rejestrze sekcji kopii, klucz w `src/lib/storage/keys.ts` (flaga `backup` dodaje go do kopii) i w `docs/dane-spisy.md`; zmiana kształtu klucza lub bazy — zasady 10 i 11; wzorzec kopii (`GEN_BACKUP_FIXTURE=1 npx vitest run src/test/fixtures/backups`) przy zmianie koperty.
7. Opis w `docs/opis/dane.md`.
8. Przy wydaniu (podbiciu `APP_VERSION`): wzorzec kopii wydania `GEN_RELEASE_FIXTURE=1 npx vitest run src/test/fixtures/backups/releases` w tym samym commicie (DA-1). Starych wzorców `release-*.json` nie zmieniać.

## Gdzie jest kod

- `src/lib/formatSchema.ts` — `SCHEMA_VERSION`, bramka zapisu nowego formatu (`writeFormatAllowed`, `canWriteSchema`).
- `src/lib/docFormat.ts` — wymagania cech w dokumencie, baner, „Ignoruj i pisz”.
- `src/lib/deviceRegistry.ts` — rejestr urządzeń (mapa `devices`).
- `src/lib/migrations/` — rejestr (`registry.ts`), wykonawca na kopii roboczej (`runner.ts`), wzorce zmian w CRDT (`patterns.ts`).
- `src/lib/extraFields.ts` — zachowanie nieznanych pól; spis map `src/lib/docMapsInventory.test.ts`.
- Wzorce: `src/test/fixtures/docs/` (dokument 1–3), `src/test/fixtures/backups/` (kopia v1–v3).
- `docs/dane-spisy.md` — spisy baz IndexedDB, kluczy `localStorage` i istniejących migracji (D0.2–D0.4).
- `src/lib/storage/migrateKey.ts` — przejście klucza `localStorage` na nową nazwę (D6.3).
- `src/lib/storage/keys.ts` — rejestr kluczy `localStorage` (`defineKey`, `jsonKey`, `readKey`, `writeKey`, flagi `backup`/`sensitive`); z niego `SETTINGS_KEYS` kopii (D6.1, D6.5).
