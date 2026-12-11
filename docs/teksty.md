# Teksty w aplikacji

Krótki przewodnik dla każdego, kto pisze napis widoczny w NOTKI: etykietę, przycisk, podpowiedź, komunikat, powiadomienie. Punkt WS-1 planu `docs/plan-ostateczny-2026-12-09.md`; poprawki istniejących tekstów to O-5.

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
- **Słownik Ustawień:** „kopia” (nie „backup”), „styl” i „krój” (nie „skórka”, „czcionka”). Strażnik: `src/test/settingsVocabulary.test.ts`.
- **Komunikat błędu: co się stało i co zrobić.** „Za dużo prób. Spróbuj ponownie za 30 s.” — nie „Błąd 429”. Szczegół techniczny (kod błędu) idzie do dziennika (`logDiag`), nie do toastu.
- **Liczebniki z odmianą:** `pluralPl(n, ["notatka", "notatki", "notatek"])` z `src/lib/plural.ts`, nigdy „notatek(i)”.
- **Krótko.** Podpowiedź pod polem — jedno zdanie. Dłuższe wyjaśnienie — w opisie sekcji albo w „Co nowego”.

## Liczby, daty, godziny

- Daty i godziny tylko przez `src/lib/dateFormat.ts`: `dateDmy` (11.12.2026), `dateDm` (11.12), `dayKeyDmy` (klucz dnia → 11.12.2026), `timeHm` (07:30), `dateTimePl` (data z godziną). Nie składać ręcznie z `getDate()`.
- Kwoty: przecinek dziesiętny, spacja tysięcy, „zł” po liczbie — gotowe formatery działów: `money` (`src/lib/study/billing.ts`, Praca), `formatAmount` (`src/lib/debts/model.ts`, grosze), `formatMoney` (`src/lib/shifts/time.ts`, Grafik). Nowy dział korzysta z jednego z nich.
- Czas trwania: „12 s”, „3 min”, „2 h” (spacja przed jednostką).

## Do poprawy w O-5 (stan 2026-12-11)

Teksty widoczne dla użytkownika, które łamią zasady wyżej. Zmiana wymaga przejrzenia testów e2e, które ich szukają.

| Gdzie | Teraz | Kierunek |
|---|---|---|
| `vault/VaultDialogs.tsx` | „Zapisałem kod w bezpiecznym miejscu.” | „Kod jest zapisany w bezpiecznym miejscu.” |
| `sync/QrScanDialog.tsx` | „Nie znalazłem kodu na tym zdjęciu.” | „Na tym zdjęciu nie ma kodu QR.” |
| `hooks/useDictation.ts` | „Nic nie usłyszałem — spróbuj jeszcze raz.” | „Nic nie słychać — spróbuj jeszcze raz.” |
| `study/SiteShortagesPanel.tsx` | „Usłyszałem: „…”.” | „Rozpoznano: „…”.” |
| `settings/BackupSettings.tsx` | „Nie zapisałem kopii sprzed przywrócenia…” | „Kopia sprzed przywrócenia się nie zapisała…” |
| `settings/AppearanceSettings.tsx` | „…ten, w którym skończyłeś” | „…ten, który był otwarty ostatnio” |
| `study/entry/EntryTextField.tsx` | „co zauważyłeś” | „uwagi” |
| `study/SitePackageDialogs.tsx` | „co usunąłeś u siebie” | „co usunięto na tym urządzeniu” |
| Grafik: `NowCard`, `TodayShiftCard`, paleta, powiadomienie (`push/schedule.ts`, `push/history.ts`, `reminders/nativeSink.ts`) | „Skończyłem teraz”, „Skończyłem” | do decyzji właściciela, np. „Koniec zmiany teraz” / „Koniec zmiany” |
| Długi: `personStatement` w `lib/debts/model.ts`, `lib/debts/statementPdf.ts` | „Jestem winien: …” | „Do zwrotu ode mnie: …” albo „Mój dług: …” |
| Długi: `DEBT_KIND_LABEL` w `lib/debts/model.ts`, `PersonSheet.tsx` | „Pożyczyłem”, „Pożyczyłem od”, „Oddałem”, „Oddałem całość” | do decyzji właściciela, np. „Pożyczka dla”, „Pożyczka od”, „Zwrot”, „Zwrot całości” |

Etykiety Grafiku i Długów są nazwami rodzajów wpisów, więc ich zmiana dotyka też komunikatów, raportów i słów w wyszukiwarce palety — osobny commit z przeglądem wszystkich miejsc.
