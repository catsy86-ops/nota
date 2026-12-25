# Plan: aplikacja gotowa na budowę, dla klientów i dla znajomych

> Stan na 2026-12-25. To plan bieżący. `ostateczny.md` zostaje spisem pomysłów na później.
> Punkty pochodzą z audytu sześciu obszarów w kodzie. Czego nie dało się sprawdzić bez telefonu albo przepisu, ma dopisek „sprawdzić”.

## Co znaczy „gotowa”

| Dla kogo | Gotowa, gdy |
|---|---|
| **Ty na budowie** | Żaden wpis, zdjęcie ani wynik nie ginie po cichu i nie trafia na złą budowę. Dane przechodzą na drugie urządzenie. |
| **Klient** | Dostaje dokument z poprawnymi kwotami, danymi wykonawcy i bez wyników, których nikt nie wpisał. |
| **Znajomy** | Instaluje sam, w minutę ma pierwszą notatkę albo budowę, widzi tylko swoje działy i wie, gdzie są jego dane. |

## Droga do 1.0

Do 1.0 wchodzi to, co chroni dane, poprawia dokumenty dla klienta albo jest potrzebne do instalacji. Reszta czeka. Numery odsyłają do tabel niżej. Paczki idą po kolei, każda kończy się testami i commitem.

| Paczka | Kroki | Gotowa, gdy |
|---|---|---|
| **A. Zielona podstawa** | 0.3, 0.4, z 0.1 zostały wzorce zrzutów i `code-review` | Pełne testy na GitHubie są zielone |
| **B. Nic nie ginie** | 1.2, 1.3, 1.4, 1.6, 1.A, 1.C, 1.D, 1.F, 1.G, z 1.B sprawdzenie rozmiaru, z 1.E zdjęcia usuniętego wpisu | Przerwany wpis, zdjęcie i dyktowanie wracają po ponownym otwarciu |
| **C. Dokumenty dla klienta** | 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.9, z 2.1 blokada dla zwolnionych z VAT; po decyzjach 1.9 (D3) i 1.10 (D5) | Wycena, protokół i faktura obejrzane na PDF, kwoty równe |
| **D. Telefon z komputerem** | 6.7, 3.4; po decyzji D1 także 3.0–3.3 i 3.5 | Próba na dwóch urządzeniach przeszła albo aplikacja jasno prowadzi do przenoszenia plikiem |
| **E. Nowa osoba** | 4.1, 4.2, 4.3, 4.8, 4.9, 4.12 | Dwie osoby zainstalowały i zapisały pierwszą rzecz bez pomocy (4.13) |
| **F. Wydanie** | 6.1–6.6, `docs/wydanie-1.0.md` | Dwa zielone przebiegi na `master` pod rząd, 18 prób na telefonie zaliczone |
| **G. Pilotaż** | Etap 7, punkty 1–3 | Dwa tygodnie na jednej budowie bez utraty danych |

**Po 1.0:** 0.5, 1.5, 1.7, 1.8, 1.H, kopia zdjęć w częściach (1.B), kosz wpisów (1.E), stawka „zw” (2.1), 2.8, 2.10, 4.4–4.7, 4.10, 4.11, cały etap 5, nowe branże, wysyłka do KSeF.

**Bez serwera (D1) 1.0 też może wyjść:** wtedy dane przenosi się plikiem kopii, a próby 3–6 z listy na telefonie przechodzą na później.

## Jak pracować z tym planem

1. Bierz kroki po kolei. Jeden krok to jedna zamknięta zmiana z testem.
2. Najpierw potwierdź usterkę w kodzie: numery linii mogły się przesunąć. Jeśli jej nie ma, dopisz to przy kroku i idź dalej.
3. Po zmianie: `npm run typecheck`, `npx eslint <pliki>`, testy jednostkowe zmienionych plików, potem `npm run build` i testy e2e działu.
4. Zapisz zmianę w `docs/opis/` i w `src/content/about.ts`, tu wpisz ✅ z datą.
5. Commit i push tylko za zgodą właściciela.
6. Zatrzymaj się i zapytaj, gdy krok zmienia kształt danych inaczej niż opisano, wymaga decyzji z tabeli na końcu albo test pada dwa razy z tego samego powodu.

**Pułapki**
- Nie buduj, gdy trwają testy e2e: korzystają z `dist/`. Vitest i e2e puszczaj osobno, inaczej połączenia stoją po 10 s.
- Pliki mają różne końce linii (CRLF i LF). Zachowaj te, które są.
- Przed zmianą pola, mapy Yjs albo klucza `localStorage` przeczytaj `docs/dane-wersje.md`.
- Repozytorium jest publiczne. Szczegóły słabości bezpieczeństwa są tylko w lokalnym `docs/owasp-2026-12-24.md` i tam mają zostać.

**Rozmiar:** S do 3 plików, M jeden dział, L kilka działów. **[W]** robi właściciel, **[C]** Claude.

## Etap 0 — zamknąć to, co w toku

| # | Co | Rozmiar |
|---|---|---|
| 0.1 | Przełącznik branż obok tytułu Pracy: testy e2e, wzorce zrzutów, `simplify` i `code-review`, commit | S |
| 0.2 | Pierwsza paczka poprawek z audytu (lista niżej, „Zrobione 25.12”): testy i commit | S |
| 0.3 | Pewniejsze testy, osobne commity: strefa `Europe/Warsaw` w e2e, typy także dla `e2e/`, `engines.node` ≥ 22.12 (`playwright.config.ts`, `package.json`, `README.md`) | S |
| 0.4 | Wzorzec kopii i test scalania obejmują Grafik, drugi grafik, elektryka i pomiary (`src/test/fixtures/backups/`) | S |
| 0.5 | Escape wciśnięty zaraz po otwarciu protokołu odbioru zamyka też kartę budowy (WebKit; krzyżyk i „wstecz” działają dobrze). Odtwarza to `e2e/electrician.spec.ts` „dzień elektryka” w układzie `iphone-14` | S |
| 0.6 | ✅ 2026-12-25 (potwierdzić przebiegiem na GitHubie; w (a) i (d) poprawiony test, w (b) aplikacja). Zielone pełne e2e na GitHubie (przebieg `d93c0aac`: 11 błędów, 4 przyczyny; na Windowsie część przechodzi, bo inne są kroje pisma). (a) Karta budowy 390 px: dolna krawędź przewijanej listy etapów zasłania wiersz „Próba szczelności”, axe `target-size` (`a11y/wypelnione`, `site-sections`). (b) Puste Ćwiczenia 390×664 wchodzą 3 px pod dolny pasek (`empty-states-qol`). (c) WebKit zapisuje spacje w nazwie pliku jako `_`: porównywać jak w `quote.spec.ts` (`electrician`, `site-faults`). (d) Na WebKit po zamknięciu listy budów fokus nie wraca do panelu (`work-screens`) | M |

### Zrobione 25.12, czeka na testy i commit

- Nieudany zapis do bazy (brak miejsca) pokazywał „Zapisano”. Teraz aplikacja dopisuje cały stan albo pokazuje błąd.
- Raport do szefa nie pokazuje zleceń własnych; „Wchodzę” ustawia budowę; dymek mówi o dopisanych krokach punktu.
- Korekta faktury nie połyka złej liczby i pyta o numer KSeF; PDF faktury pokazuje wpłaty; przypomnienie na WhatsApp ma +48.
- Aktualizacja nie przeładowuje aplikacji przy otwartym oknie, aparacie i nagrywaniu.
- Dziennik: wyniki szukania porcjami, godziny liczone raz. Kolejka zdjęć ponawia sama.
- Ekran awarii daje kopię i raport przed kasowaniem. Ukryty dział znika z dolnego paska.
- Okna otwierają się na środku; dymki rosną z rozmiarem tekstu; brakujący plik po wdrożeniu daje 404 (sprawdzić na produkcji: `curl -I <adres>/assets/nie-ma.js`).

## Etap 1 — nic nie ginie i nic nie kłamie

### Dane i kopia

| # | Co jest źle | Co zrobić | Gdzie | Rozmiar |
|---|---|---|---|---|
| 1.A ✅ | Zamknięte połączenie z bazą albo baza, która nie otwiera się w 8 s, nie daje komunikatu | Stały baner „Zmiany się nie zapisują” z „Pobierz kopię” i „Odśwież”; limit czasu także dla zdjęć | `src/lib/yjsStore.ts`, `imageStore.ts` | S |
| 1.B ✅ rozmiar paczki | Zdjęcia ponad 100 MB nie przechodzą na nowy telefon, a zbyt duża paczka budowy powstaje bez ostrzeżenia | Sprawdzić rozmiar przed wysłaniem (S). „Kopia zdjęć” w częściach, wczytywana po treści pliku (M) | `src/lib/backup/build.ts`, `attachments.ts`, `study/sitePackage.ts`, `sitePackageIo.ts`, `yjsFileSync.ts` | S, potem M |
| 1.C | ✅ 2026-12-25. Zabezpieczenia przed utratą liczą tylko notatki; kto używa samej Pracy, nie zobaczy ostrzeżenia ani przypomnienia o kopii | Jedna funkcja licząca całą treść w pięciu miejscach | `DocReplaceBanners.tsx`, `dailySnapshot.ts`, `backupReminder.ts`, `useBackupReminders.ts` | S–M |
| 1.D | ✅ 2026-12-25. Automatyczna kopia może zastąpić dobry plik pustym stanem | Nie pisać, gdy dane się nie wczytały albo ubyło ponad połowę; zapytać | `useBackupReminders.ts`, `backupFileHandle.ts` | S |
| 1.E ✅ zdjęcia | Usunięty wpis z budowy ma tylko „Cofnij” przez 5 s | Od ręki zachować zdjęcia wpisu; potem kosz na 30 dni (przeczytać `docs/dane-wersje.md`) | `JournalItemMenu.tsx`, `JournalEntrySheet.tsx`, `yStudy.ts` | S, potem M |
| 1.F | ✅ 2026-12-25. APK pisze „Kopia pobrana” także po zamknięciu arkusza udostępniania | `downloadBlob` zwraca wynik; znacznik kopii dopiero po udanym zapisie | `downloadBlob.ts`, `native/fileShare.ts`, `backup/download.ts` | S |
| 1.G | ✅ 2026-12-25. Druga karta po aktualizacji przeładowuje tę, w której trwa praca | Ten sam warunek także przy `controllerchange` | `src/lib/registerSW.ts` | S |
| 1.H | Zegar przestawiony do przodu opróżnia kosz | Po dużym skoku pominąć jedno sprzątanie | `useNotes.ts`, `imageStore.ts` | S |

### Budowa

| # | Co jest źle | Co zrobić | Gdzie | Gotowe, gdy | Rozmiar |
|---|---|---|---|---|---|
| 1.1 | ✅ 2026-12-25. Próba szczelności zapisana bez wpisywania wychodzi jako „instalacja szczelna”. Protokół odbioru drukuje wynik także dla gazu, choć aplikacja mówi, że gazu nie ocenia | Wynik wybiera człowiek. Bez wyniku w PDF jest puste miejsce, a przypomnienie o próbie zostaje. Ostrzeżenie przy „szczelna” i spadku większym od zera | `src/lib/study/pressureTest.ts`, `testProtocol.ts`, `handover.ts`, `report.ts`, `reminders.ts` | Test: zapis bez wpisywania nie daje wyniku w żadnym dokumencie; gaz nigdy | M |
| 1.2 | ✅ 2026-12-25 (zdjęcie z dymku czeka w niezapisanych zmianach, nie zapisuje się samo). Zamknięcie edycji zapisanego wpisu gubi tekst i zdjęcie | Edycja ma szkic jak nowy wpis; zdjęcie z dymku „Dodaj zdjęcie” zapisuje się od razu | `src/lib/study/entrySheet.ts`, `JournalEntrySheet.tsx` | Test: zmiana, gest wstecz, ponowne otwarcie, treść jest | M |
| 1.3 | ✅ 2026-12-25. Niedokończony wpis zmienia budowę po przełączeniu budowy albo branży | Szkic z treścią pamięta swoją budowę i pokazuje ją w arkuszu; budowa, punkt i etap zmieniają się razem (`entry/useEntrySite.ts`) | `src/lib/study/draft.ts`, `tradeSwitch.ts`, `photoQueue.ts` | Test przełączenia z niepustym szkicem | M |
| 1.4 ✅ | Zdjęcie punktu, usterki i wpisu jest tylko w pamięci do końca zmniejszania | **Po 1.2.** Najpierw opcjonalne pole `target` w `QueuedPhoto` (punkt, usterka, szkic); brak pola działa jak dziś. Bez tego zdjęcie punktu trafi do dziennika jako nowy wpis, a zdjęcie po naprawie przestawi bieżącą budowę. Potem podpiąć trzy miejsca i `PhotoDayDialog.tsx` | `SitePointsPanel.tsx`, `SiteFaultsPanel.tsx`, `entry/useEntryPhotos.ts`, `photoQueue.ts` | Test: przeładowanie w trakcie, zdjęcie jest | M |
| 1.5 | Nagranie głosowe istnieje tylko w pamięci, do 3 minut | Fragmenty co sekundę do IndexedDB, odzyskanie po starcie | `src/lib/voiceRecorder.ts` | Test odzyskania | M |
| 1.6 | ✅ 2026-12-25; zostaje przycisk „Nagraj zamiast tego” bez sieci. „Zapisz wpis” w trakcie dyktowania gubi ostatnie zdanie albo przenosi je do następnego wpisu | Zapis zatrzymuje dyktowanie i krótko czeka na wynik; bez sieci przycisk „Nagraj zamiast tego” | `JournalEntrySheet.tsx`, `src/hooks/useDictation.ts` | Test z opóźnionym wynikiem | S–M |
| 1.7 | Trwająca próba blokuje wszystkie inne wpisy | Próba w osobnym kluczu, szkic wpisu niezależny | `JournalEntrySheet.tsx`, `PushScheduleSync.tsx` | e2e: start próby, zwykły wpis, wynik próby | M |
| 1.8 | „Zacznij dzień” i „Zakończ dzień” nie dają godzin | „Zakończ dzień” zapisuje wyjście z godziną do poprawienia i pokazuje się po samym wejściu | `nextAction.ts`, `entryCheck.ts`, `EndDaySheet.tsx`, `SiteHome.tsx` | Test: wejście, zakończenie, godziny na budowie | S–M |
| 1.9 ✅ | Ostatnia kratka punktu dopisuje u elektryka „pomiar”, którego nie było; etapy mają kolejność osprzęt, pomiary, a kratki odwrotną | Po decyzji D3 zmienić kolejność etykiet elektryka; klucze danych bez zmian. Sprawdzić stawkę za punkt i pary zdjęć | `trades/elektryk.ts`, `points.ts` | `points.test.ts`, `handover.test.ts`, `electrician.spec.ts` | S–M |
| 1.10 | Aplikacja domyślnie podpowiada próbę powietrzem 6 bar, a kalkulator podaje dwie różne wartości | [W] sprawdza wartości w karcie producenta. Potem brak wartości domyślnej, ostrzeżenie i jedna liczba w kalkulatorze | `pressureTest.ts`, `content.ts`, `calc.ts`, `CalculatorsSheet.tsx` | Wartości ze źródłem w kodzie | S |

## Etap 2 — dokumenty i pieniądze

Od 1.01.2027 obowiązek KSeF obejmuje też najmniejsze firmy; kary odłożono do końca 2027 r. Przepisy przy każdym kroku trzeba potwierdzić u księgowej.

| # | Co jest źle | Co zrobić | Gdzie | Rozmiar |
|---|---|---|---|---|
| 2.1 | Wykonawca zwolniony z VAT wystawi fakturę z naliczonym VAT | Pytanie „czynny podatnik czy zwolniony” przy danych sprzedawcy; dla zwolnionego blokada z wyjaśnieniem. Stawka „zw” z podstawą dopiero po D4 | `ksef/invoice.ts`, `fa3.ts`, `InvoiceDialog.tsx` | S, potem M |
| 2.2 | Faktura z brakami wychodzi bez ostrzeżenia: bez adresu nabywcy lub sprzedawcy, bez konta przy przelewie, z nazwą budowy jako nabywcą | „Sprawdź przed wystawieniem” z listą braków; nazwa budowy nigdy nie jest nabywcą | `InvoiceDialog.tsx`, `ksef/invoice.ts` | M |
| 2.3 | PDF sprzed wgrania do KSeF wygląda jak gotowa faktura | Firma bez numeru: „Niewysłana do KSeF” i pytanie przed udostępnieniem. Konsument: bez kodu QR i zdania o XML | `ksef/invoicePdf.ts`, `InvoiceItem.tsx`, `TodayInvoiceDue.tsx` | S–M |
| 2.4 | Przy marży cena razy ilość nie daje wartości, a faktura ma inną kwotę niż przyjęta wycena | Wartość liczona z zaokrąglonej ceny klienta; test: wycena równa fakturze dla losowych ilości, marż i rabatów. Sumy starych wycen z marżą mogą się zmienić o grosze lub złote, więc podpisanych nie przeliczać | `study/jobs.ts`, `jobPdf.ts`, `toInvoice.ts` | M |
| 2.5 | Należność liczy się z wyceny, choć faktura ma inną kwotę | Gdy jest faktura, kwota z faktury plus to, co doszło | `study/receivables.ts`, `jobs.ts` | M |
| 2.6 | Wycena i protokoły nie mówią, od kogo są | Jedna sekcja „Dane firmy” (nazwa, NIP, adres, telefon, konto) dla wszystkich PDF-ów, pytanie przy pierwszym dokumencie | `jobPdf.ts`, `pdfWriter.ts`, `GeneralSettings.tsx` | M |
| 2.7 | Numer wyceny może wrócić do innego klienta; po starej kopii powtórzą się numery faktur | Pamiętać najwyższy wydany numer; po przywróceniu kopii zapytać o ostatni | `study/jobsStore.ts`, `yJobs.ts` | S–M |
| 2.8 | Przy dużej fakturze za roboty brak ostrzeżenia o podzielonej płatności | Ostrzeżenie przy firmie i kwocie od progu; dopisek po potwierdzeniu | `InvoiceDialog.tsx`, `fa3.ts` | S |
| 2.9 | Osiem PDF-ów ma tytuł przyklejony do nazwy firmy; PDF gubi znaki → ✓ ≤ Ω | Wspólny nagłówek i zamiana znaków w `PdfWriter`; obejrzeć każdy PDF | `study/pdfWriter.ts` | S |
| 2.10 | Drobne: „(kopia)” i uwagi robocze widoczne dla klienta, „bez zastrzeżeń” bez miejsca na uwagi, NIP z samych zer, kropka zamiast przecinka, „Moja stawka” bez słowa o VAT | Jedna paczka | `duplicateJob.ts`, `billingPdf.ts`, `jobPdf.ts`, `ksef/nip.ts` | S–M |

## Etap 3 — telefon i komputer razem

Domyślny serwer łączący urządzenia (`y-webrtc-eu.fly.dev`) nie odpowiadał 25.12. Bez własnego serwera synchronizacja i parowanie kodem QR nie działają. **Do tego czasu przenoś dane plikiem kopii.**

| # | Krok | Kto | Rozmiar |
|---|---|---|---|
| 3.0 | Zanim cokolwiek stanie w sieci: poprawki serwerów i wysyłania zdjęć z Pracy, lista w `docs/owasp-2026-12-24.md` (tylko na tym komputerze), część „przed wystawieniem serwerów” | [C] | M |
| 3.1 | Wybrać i opłacić mały serwer (decyzja D1). Sprawdzić przed zakupem na rok: stałe połączenia WebSocket, HTTPS i limit transferu | [W] | — |
| 3.2 | Postawić `signaling-server/` i `relay-server/` według `deploy/README.md`, z limitami dysku dla małej maszyny i sprawdzaniem `/health` | [W]+[C] | M |
| 3.3 | Wpisać adres do aplikacji jako domyślny (`src/lib/yjsSync.ts`, `src/lib/sync/relayRuntime.ts`); własny adres użytkownika ma pierwszeństwo | [C] | S |
| 3.4 | Gdy serwer milczy, powiedzieć „Serwer nie odpowiada” z przyciskiem „Przenieś plikiem”, zamiast stałego „szukanie urządzeń…”. Ponawiać coraz rzadziej, dziś próba idzie co 2,5 s | [C] | M |
| 3.5 | Próba na dwóch urządzeniach: 50 wpisów, 20 zdjęć, praca bez zasięgu po obu stronach, połączenie | [W]+[C] | — |

## Etap 4 — nowa osoba

| # | Co | Gdzie | Rozmiar |
|---|---|---|---|
| 4.1 | Pierwsze pytanie „Do czego użyjesz NOTEK?”: Notatki i przypomnienia, Praca na budowie (hydraulik, elektryk, obie) albo Wszystko. Wybór naprawdę chowa działy, ustawia pasek i branżę. Styl przechodzi do Ustawień | `OnboardingTour.tsx`, `src/lib/guides.ts`, `hiddenViews.ts`, `tradePrefs.ts` | M |
| 4.2 | iPhone: w samej karcie Safari dane mogą zniknąć po tygodniu bez wizyty, a aplikacja z ekranu początkowego ma osobną pamięć, więc notatki z Safari „znikają” (sprawdzić na iPhonie). Zachęta przed pierwszą notatką, a przy istniejących najpierw kopia | `InstallAppButton.tsx`, `Index.tsx`, `OnboardingTour.tsx` | M |
| 4.3 | Uczciwe przypomnienia: wspólna podpowiedź dla pięciu stanów (sama strona, odmowa, iPhone, APK, push). Domyślnie „Powiadomienie przyjdzie tylko przy otwartej aplikacji” i przycisk dodania do kalendarza telefonu | `TodayHint.tsx`, `ReminderPickerPanel.tsx`, `ReminderQuickAddDialog.tsx` | M |
| 4.4 | APK: przy pierwszym terminie zaproponować alarmy telefonu | `src/lib/reminders/sink.ts`, `PushSettings.tsx` | S |
| 4.5 | Kopia: „Wyślij kopię”, „Pobierz” i „Przywróć” na górze, reszta pod „Zaawansowane” | `BackupSettings.tsx`, `SyncSettings.tsx` | M |
| 4.6 | Ustawienia Pracy (firma, cennik, KSeF, konto) w części „Praca”, nie pod „Przypomnieniami”; wszystkie do wyszukania | `GeneralSettings.tsx`, `src/lib/settingsIndex.ts` | M |
| 4.7 | Praca bez przewodnika, dopóki nie ma budowy; pole szablonu tylko, gdy jest z czego kopiować | `WorkGuide.tsx`, `NewSiteDialog.tsx` | S |
| 4.8 | „Standard firmy” zamienić na „Wysokości startowe, popraw je według projektu” | `HeightsSheet.tsx`, `StudyView.tsx`, `trades/hydraulik.ts`, `content.ts`, `toNote.ts` | S |
| 4.9 | Strona prywatności dla całej aplikacji z linkiem w „O aplikacji”; „Zgłoś problem” z raportem do wysłania przez użytkownika | `public/privacypolicy.html`, `AboutDialog.tsx`, `diagnosticsReport.ts` | S–M |
| 4.10 | `public/offline.html` z aktualnym logo; pigułka „Offline” nie zasłania przycisków | `public/offline.html`, `OfflineStatus.tsx` | S |
| 4.11 | Instalacja APK u znajomych: bezpłatne konto Google z ograniczoną dystrybucją, do 50 urządzeń. Od 2027 r. Google stopniowo wymaga weryfikacji wydawcy; dla Polski daty nie podano | [W] | — |
| 4.12 | Tag `apk-*` bez klucza ma kończyć się błędem, nie wersją próbną, której nie da się zaktualizować. Klucz i hasło skopiować poza komputer | `.github/workflows/android.yml` | S |
| 4.13 | Próba z dwiema osobami: instalacja, pierwsza notatka, pierwszy termin, kopia. Patrzeć i nie podpowiadać | [W] | — |

## Etap 5 — szybkość i dopracowanie

Każdą zmianę szybkości mierz przed i po: `node scripts/measure-praca.mjs`.

| # | Co | Gdzie | Rozmiar |
|---|---|---|---|
| 5.1 | Karta budowy: pierwsze otwarcie 463–537 ms, cel 300. Godziny liczone raz, stan karty poza osią dziennika | `SiteCardDialog.tsx`, `useJournalDialogs.ts` | S–M |
| 5.2 | Arkusze: fokus w następnej klatce, bez przewijania; po zmianie `e2e/a11y` | `ui/dialog.tsx`, `ui/sheet.tsx` | M |
| 5.3 | Okładka karty, plany i kafle z miniatur zamiast pełnych zdjęć | `SiteCardDialog.tsx`, `SiteDocsPanel.tsx`, `NoteCard.tsx` | S–M |
| 5.4 | Zamknięty raport i arkusz nie liczą w tle; działy ładują się po jednym | `JournalReport.tsx`, `JournalEntrySheet.tsx`, `viewPreload.ts` | S |
| 5.5 | Mniej małych plików do pobrania offline (dziś 466) i napis „Gotowe do pracy bez zasięgu” | `vite.config.ts` | M |
| 5.6 | Zapis w Pracy nie buduje od nowa wszystkich budów | `src/lib/study/yStudy.ts` | M |
| 5.7 | Przyciski na dotyku zawsze co najmniej 44 px; test także dla okien | `ui/button.tsx`, `e2e/touch-targets-phone.spec.ts` | S |
| 5.8 | Test dostępności pierwszego uruchomienia, jasny i ciemny motyw | nowy `e2e/a11y/start.spec.ts` | S |
| 5.9 | Głębia w ciemnych motywach i karta budowy w dwóch kolumnach (2.8 i 2.12 z `ostateczny.md`) | — | M |

## Etap 6 — wydanie 1.0

Kolejność, numer wersji, plik licencji i 18 prób na telefonie: `docs/wydanie-1.0.md`. Dwa zielone przebiegi CI na `master` pod rząd, kopia danych, oba urządzenia tego samego dnia.

| # | Co | Gdzie | Rozmiar |
|---|---|---|---|
| 6.1 | Numer APK liczony tak samo na komputerze i GitHubie: czas commita w minutach (`git log -1 --format=%ct` przez 60). Dziś plik z GitHuba miałby niższy numer i telefon by go odrzucił | `.github/workflows/android.yml`, `scripts/apk-local.ps1`, `android/app/build.gradle` | S |
| 6.2 | Zgoda na lokalizację w APK, inaczej „Tu jestem” i najbliższa budowa nie zadziałają (sprawdzić na telefonie); z mikrofonem z D6 | `AndroidManifest.xml`, `src/lib/health/androidManifest.test.ts` | S |
| 6.3 | Plik licencji zależności tworzony przy buildzie, link w „O aplikacji” | nowy skrypt, `public/licencje.txt`, `docs/licencje-zaleznosci.md` | S–M |
| 6.4 | Numer wersji zostaje datą, „1.0” to nazwa wydania w tekście | `src/content/changelog.ts` | S |
| 6.5 | Daty w nazwach plików z czasu lokalnego, nie UTC | `ErrorBoundary.tsx`, `BackupSettings.tsx`, `invoiceExport.ts`, `notesZip.ts` | S |
| 6.6 | Nowy APK zaraz po 6.1 i 6.2. Starego z 12.12 nie używać do edycji: zapisuje starszy format danych | [W]+[C] | S |
| 6.7 | Podział `SyncSettings.tsx` przed krokami 3.4 i 4.5, jeden plik na commit. Pozostałe duże pliki po wydaniu | `src/components/SyncSettings.tsx` | M |

## Etap 7 — pilotaż

1. Dwa tygodnie codziennego używania na jednej prawdziwej budowie. Co przeszkadza, zapisuj w notatce „NOTKI: do poprawy”.
2. Jedna prawdziwa wycena i jeden protokół dla klienta, wcześniej obejrzane przez drugą osobę.
3. Jedna faktura sprawdzona z księgową, zanim aplikacja stanie się głównym miejscem fakturowania.
4. Dopiero potem więcej osób niż dwie.

Nowe branże, wysyłka do KSeF, konta, chmura i płatności: po 1.0.

## Decyzje właściciela

| # | Decyzja | Propozycja |
|---|---|---|
| D1 | Serwer do synchronizacji | Mały serwer za ok. 75–140 zł rocznie, po próbie WebSocket |
| D2 | Hosting strony | Bezpłatny plan Vercel jest tylko do użytku niekomercyjnego. Przed zarabianiem na aplikacji przejść na płatny albo inny |
| D3 | Kolejność kratek punktu u elektryka | Kabel, osprzęt, pomiar. Już odhaczone punkty zmienią znaczenie, więc zrobić to teraz, póki jest ich mało |
| D4 | Stawka „zw”, faktury zaliczkowe, podzielona płatność | Po rozmowie z księgową |
| D5 | Wartości prób ciśnieniowych | Sprawdzić w karcie systemu, którego używasz |
| D6 | Mikrofon w APK | Dodać |
| D8 | Przypominanie o końcu gwarancji budów z archiwum | Tak: gwarancja zwykle biegnie po zakończeniu budowy |
| D7 | Sześć funkcji w przygotowaniu | Zostawić wyłączone |
