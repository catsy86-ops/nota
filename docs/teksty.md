# Teksty w aplikacji

Krótki przewodnik dla każdego, kto pisze napis widoczny w NOTKI: etykietę, przycisk, podpowiedź, komunikat, powiadomienie. Punkt WS-1 planu `docs-zrobione/plan-ostateczny-2026-12-09.md`; poprawki istniejących tekstów to O-5.

## Kto mówi

- **Do użytkownika na „ty”, w trybie rozkazującym.** „Wpisz hasło skarbca”, „Odczekaj 12 s”, „Zapisz kod poza urządzeniem”. Bez „Pan/Pani” i bez „proszę”.
- **Aplikacja nie mówi „ja”.** Zamiast „Nie znalazłem kodu” — „Nie znaleziono kodu” albo „Na zdjęciu nie ma kodu”. Zamiast „Usłyszałem: …” — „Rozpoznano: …”.
- **Bez form zależnych od płci**, także gdy tekst mówi za użytkownika (przycisk, pole wyboru). Zamiast „Zapisałem kod” — „Kod jest zapisany w bezpiecznym miejscu”. Zamiast „co zauważyłeś” — „co widać”, „uwagi”. Czas przeszły w 2. osobie („skończyłeś”) ma ten sam problem: „tam, gdzie była ostatnio otwarta karta”.

## Przyciski i akcje

- **Czasownik, który mówi, co się stanie:** „Zmień hasło”, „Przenieś do kosza”, „Pobierz .txt”. Nie „OK” ani „Tak”.
- **Ten sam czasownik w tytule okna i w przycisku**, który je zamyka: okno „Zmień hasło skarbca” → przycisk „Zmień hasło”.
- **Stan w toku jako czasownik z wielokropkiem:** „Sprawdzam…”, „Szyfruję…”, „Przeszyfrowuję…”. Wyjątek od reguły „bez ja” — krótki stan pracy, bez formy przeszłej, więc bez rodzaju.
- **Akcja nieodwracalna mówi o skutku:** „Przenieś nieczytelne do kosza i zmień hasło”, nie „Kontynuuj”.
- **Etykiety przycisków edytora nie zawierają słowa „Cofnij”** — około 50 testów e2e szuka toastu z „Cofnij” po podciągu.

## Zdania i słownictwo

- **Zdania, nie wersaliki.** Wielka litera tylko na początku. Strażnik: `src/test/sentenceCase.test.ts` (klasa `uppercase` tylko w wyjątkach z listy).
- **Słownik Ustawień:** „kopia” (nie „backup”), „styl” i „krój” (nie „skórka”, „czcionka”). Strażnik: `src/test/settingsVocabulary.test.ts` — sprawdza okno Ustawień i komunikaty z całego `src/lib`.
- **Komunikat błędu: co się stało i co zrobić.** „Za dużo prób. Spróbuj ponownie za 30 s.” — nie „Błąd 429”. Szczegół techniczny (kod błędu) idzie do dziennika (`logDiag`), nie do toastu.
- **Liczebniki z odmianą:** `pluralPl(n, ["notatka", "notatki", "notatek"])` z `src/lib/plural.ts`, nigdy „notatek(i)”.
- **Krótko.** Podpowiedź pod polem — jedno zdanie. Dłuższe wyjaśnienie — w opisie sekcji albo w „Co nowego”.

## Liczby, daty, godziny

- Daty i godziny tylko przez `src/lib/dateFormat.ts`: `dateDmy` (11.12.2026), `dateDm` (11.12), `dayKeyDmy` (klucz dnia → 11.12.2026), `timeHm` (07:30), `dateTimePl` (data z godziną), `dateWeekdayLong` (środa, 9 grudnia), `dateMonthYear` (grudzień 2026), `dateLong` (9 grudnia 2026). Nie składać ręcznie z `getDate()`.
- Kwoty: przecinek dziesiętny, spacja tysięcy, „zł” po liczbie — gotowe formatery działów: `money` (`src/lib/study/billing.ts`, Praca), `formatAmount` (`src/lib/debts/model.ts`, grosze), `formatMoney` (`src/lib/shifts/time.ts`, Grafik). Nowy dział korzysta z jednego z nich.
- Czas trwania: „12 s”, „3 min”, „2 h” (spacja przed jednostką).

## Poprawione w O-5 (2026-12-12)

Wszystkie teksty z dawnej tabeli „Do poprawy” są przepisane — opis w `docs/opis/wspolne.md` („teksty bez form męskich”). Decyzje właściciela z 2026-12-12: Grafik „Koniec zmiany teraz” / „Koniec zmiany”; Długi „Pożyczka dla”, „Zwrot od”, „Pożyczka od”, „Zwrot dla”, „Zwrot całości”, saldo „Twój dług”, w zestawieniu „Do zwrotu ode mnie”.

