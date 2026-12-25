# Wydanie 1.0 — kolejność, decyzje i sprawdzenie na telefonie

Uzupełnia Etap 7 z `ostateczny.md`. Stan na 2026-12-25.

## Kolejność

1. **Testy na `master`:** po scaleniu dwa pełne przebiegi CI pod rząd bez porażek. Ostatni zielony był 14.12.
2. **Numer wersji i nowości** (niżej).
3. **Plik licencji zależności** w „O aplikacji” („Do zrobienia” w `docs/licencje-zaleznosci.md`).
4. **Decyzje** o funkcjach w przygotowaniu i mikrofonie.
5. **Nowy plik APK**, podpisany tym samym kluczem co `notki-2360` z 12.12.
6. **Sprawdzenie na telefonie** według listy na końcu.
7. **Aktualizacja obu urządzeń tego samego dnia**, po zrobieniu kopii.

## Numer wersji

- `src/content/changelog.ts`: `APP_VERSION` i wpis z pięcioma punktami.
- `src/content/about.ts`: `NEWS.since` i nowa lista.
- `src/test/fixtures/backups/`: nowy wzorzec kopii `release-*.json`.
- **Pułapka:** `about.test.ts` i `releases.test.ts` przyjmują tylko numer w postaci daty. „1.0” wymaga zmiany obu testów albo numer zostaje datą, a „1.0” jest nazwą wydania w tekście.
- **Android:** skrypt lokalny liczy `versionCode` z liczby commitów, a workflow na GitHubie z numeru przebiegu. Workflow zacząłby od 1 i telefon odrzuciłby plik jako starszy. Oba muszą liczyć tak samo.

## Starszy telefon i nowszy komputer

Strona produkcyjna zapisuje dane w formacie 5 (od 25.12), a APK z 12.12 w formacie 4 (`SCHEMA_VERSION`). Tego APK nie używaj już do edycji.

- Aktualizacja niczego nie przepisuje w danych.
- Starszy telefon nie wczyta kopii z nowej wersji, a przy edycji może zgubić nowe pola.
- „Folderu na dysku” nie łączyć ze starszą wersją aplikacji.

## Decyzje właściciela

| Decyzja | Propozycja |
|---|---|
| Mikrofon w APK | Dodać zgodę `RECORD_AUDIO`. Bez niej przycisk nagrywania się pokazuje, ale nagranie raczej się nie uda |
| Sześć funkcji w przygotowaniu (`src/lib/featureFlags.ts`) | Zostawić wyłączone |
| Otwieranie PDF i DXF prosto w APK | Po 1.0; plik da się dodać w Planach |
| Miejsce pobierania APK | GitHub Releases |

## Sprawdzenie na telefonie

Wynik wpisz obok punktu. Gdy coś się nie zgadza, nie odinstalowuj aplikacji: odinstalowanie usuwa dane.

1. Zrób kopię na telefonie i komputerze i zapisz pliki poza nimi. → Oba pliki widać np. na Dysku.
2. Zainstaluj nowy APK na wierzch starego. → Notatki są, „O aplikacji” pokazuje nową wersję.
3. Połącz telefon z komputerem kodem QR, z aplikacją otwartą na obu. → Aparat się włącza, notatki przychodzą.
4. Na obu naraz odhacz różne pozycje tej samej listy i dodaj zdjęcie. → Oba mają wszystkie zmiany.
5. W trybie samolotowym dodaj wpis, zdjęcie i godziny, potem zamknij i otwórz aplikację. → Wszystko jest.
6. Włącz sieć i otwórz aplikację na komputerze. → Zmiany docierają bez błędu.
7. Ustawienia → „Alarmy telefonu” → „Próbny alarm za minutę”, potem usuń aplikację z ostatnich. → Alarm przychodzi.
8. Ustaw termin za 10 minut, zrestartuj telefon i nie otwieraj aplikacji. → Alarm o czasie.
9. „Wyłącz oszczędzanie”, termin na rano, telefon na noc bez ładowarki. → Alarm o czasie.
10. Na alarmie „Odłóż do…” wpisz „za 10 minut”, przy następnym stuknij „Gotowe”. → Alarm wraca raz, potem termin znika.
11. Zrób zdjęcie w Pracy z latarką i zeskanuj kod kreskowy. → Zdjęcie jest we wpisie, kod odczytany.
12. Nagraj notatkę głosową w APK, a w Chrome podyktuj „trzy kolanka szesnaście”. → Nagranie się odtwarza, tekst się zgadza.
13. Odblokuj skarbiec hasłem, potem odciskiem i wyjdź z aplikacji na ponad minutę. → Skarbiec sam się blokuje. Odcisk może nie działać w APK.
14. Otwórz PDF i DXF z FastView, powiększ i zmierz, także w rękawicach i w słońcu. → Działa płynnie, przyciski dają się trafić.
15. Wczytaj kopię z punktu 1, najlepiej na innym telefonie. → Liczba notatek, budów i zdjęć się zgadza.
16. W Pracy stuknij „Hydraulik” obok tytułu, wybierz „Elektryk” i dodaj jego budowę, potem wróć na „Hydraulik”. → Etapy i punkty nowej budowy są elektryczne, a po powrocie na ekranie jest poprzednia budowa bez zmian.
17. Na budowie elektryka wpisz obwód, izolację „>500”, popraw ją na „0,3”, podpisz i udostępnij PDF. → W PDF jest „0,3” bez „>”, podpis i polskie znaki.
18. Dodaj do cennika „Malowanie 25 zł/m²”, wstaw do wyceny i udostępnij PDF. → Jednostka „m²” jest w wycenie i w PDF.

Punkty 16–18 rób dopiero po aktualizacji obu urządzeń: starsza wersja nie zna branż, pomiarów ani jednostek.

Szczegóły dla Pracy: `docs/qa-praca-telefon.md`.
