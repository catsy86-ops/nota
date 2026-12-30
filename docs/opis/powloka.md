# Powłoka, Ustawienia i telefon

Część opisu technicznego Notatnika (spis: [`opis.md`](../../opis.md)). Stan bieżący, nie historia — przy zmianie funkcji poprawiaj jej opis.

## Powłoka — hosty i efekty w tle poza `Index.tsx` (N-2, 2026-12-11)

- **Co robi.** Nic nowego dla użytkownika: przebudowa bez zmiany zachowania.
- **Gdzie jest.** `src/pages/IndexHosts.tsx` (`IndexBackground`, `IndexHosts`); `src/hooks/useInboxCapture.ts` (nasłuch `onNotificationInput("inbox")`); mapa `docs/index-mapa.md` §4.
- **Jak działa.** Analiza historii `Index.tsx` od A2.5 pokazała, że plik zmieniał się głównie przy dopisywaniu globalnych hostów i efektów. Te trafiły do dwóch komponentów stojących w tych samych miejscach drzewa co wcześniej (przed `IndexOverlays` i po `BulkActionBar`), więc warstwy, kolejność fokusu i montaż leniwych części są bez zmian; `useReminderSinkOn` i stabilny `openShifts` przeszły razem z nimi. Odpowiedź z powiadomienia do Skrzynki jest w hooku Skrzynki.
- **Ograniczenia i pułapki.** `AboutHost` musi zostać poza `Suspense` (leniwe sąsiedztwo gubiło kliknięcie „O aplikacji”). `Index.tsx` ma nadal 760 linii — reszta to logika listy notatek, rozdzielona w A2.1–A2.5.
- **Testy.** `src/pages/*.test.*` (19), `src/lib/notificationInput.test.ts`; e2e `@smoke` 43/44 przy 3 workerach, jedyna porażka (`composer.spec.ts:18`) przechodzi osobno.
- **Commit.** zob. historię `src/pages/IndexHosts.tsx` (2026-12-11).

## Telefon — aplikacja Android (APK) z alarmami telefonu (F1, ADR-8, 2026-11-16)

- **Co robi.** Oprócz PWA jest aplikacja Android — ten sam interfejs w powłoce Capacitor. W niej przypomnienia (terminy notatek, zmiany z Grafiku, próby, serwis i pozostałe kategorie) to alarmy telefonu: przychodzą przy zamkniętej aplikacji, bez internetu i bez serwera push. W Ustawieniach → Powiadomienia zamiast Web Push jest przełącznik **„Alarmy telefonu”**, linia stanu (ile alarmów zaplanowano, kiedy), przycisk **„Próbny alarm za minutę”**, ostrzeżenie, gdy system nie pozwala na dokładne alarmy, i przełączniki kategorii. Powiadomienie ma te same przyciski co w PWA (odłóż, zrobione, koniec zmiany). **Stan: APK próbny zbudowany lokalnie 2026-12-04, nie uruchomiony na telefonie** — kroki w `docs/plan-apk-2026-12-04.md`.
- **Gdzie.** `src/lib/native/platform.ts` (`isNativeShell`); `src/lib/reminders/sink.ts` (`ReminderSink`, `webpushSink`, `nativeAlarmPrefs`, `activeSink`, `useReminderSinkOn`), `nativePlan.ts` (`alarmId`, `channelOf`, `toAlarms`, `sentinelFor`, `planNative`), `nativeSink.ts` (`nativeSink`, `enableNativeAlarms`, `disableNativeAlarms`, `scheduleTestAlarm`); `src/components/PushScheduleSync.tsx`, `src/components/settings/PushSettings.tsx` (`NativeAlarmSettings`), `src/lib/systemNotification.ts`, `src/lib/registerSW.ts`, `src/pages/Index.tsx`; powłoka: `capacitor.config.ts`, `android/`, `scripts/cap-prepare.mjs`, `.github/workflows/android.yml`; skrypt `npm run build:android`.
- **Jak działa.** `PushScheduleSync` liczy plan jak dotąd (`buildSchedule`) i oddaje go do aktywnego ujścia: `webpush` (wysyłka na serwer) albo `native`. Ujście natywne ładuje się dynamicznie tylko w powłoce, więc paczka startowa PWA nie rośnie. `planNative` porównuje plan z alarmami już zaplanowanymi w systemie (`getPending`) i zwraca tylko różnicę: identyfikator alarmu to skrót FNV-1a klucza pozycji (kolizje rozsuwane w stałej kolejności), a skrót treści leży w `extra.h` — niezmieniony alarm nie jest ruszany. Plan sięga 60 dni i 400 alarmów (`NATIVE_HORIZON_DAYS`, `NATIVE_MAX_ITEMS`; Web Push — 14 dni i 200, limit serwera); gdy coś wypada w ostatnich 2 dniach albo lista została obcięta, dochodzi alarm-wartownik „otwórz aplikację”. Dłuższy horyzont (A3 planu powiadomień, 2026-12-04) zastąpił pomysł powtarzanych alarmów systemowych: `schedule.on` wtyczki zaczyna od najbliższej pasującej chwili, nie zna daty końca serii, odłożenia, wcześniejszego „Gotowe” ani godzin ciszy, a `every`/`repeats` to niedokładny `setRepeating`, który w Doze nie budzi — osobne dokładne alarmy zachowują wszystkie te zasady. `PushScheduleSync` wybiera horyzont po ujściu (`sink.id`). Kanały Androida odpowiadają kategoriom (`notki-<kategoria>`); notatki, grafik i próby są głośne, treść notatek jest ukryta na ekranie blokady. Stuknięcie przycisku w powiadomieniu trafia do tej samej obsługi co komunikaty Service Workera w PWA. Ustawienie: `localStorage` `kaczy.alarms.v1` (`{ enabled, last }`), per urządzenie. W powłoce nie ma Service Workera, a `showSystemNotification` nic nie robi — przypomnienie ma jedno źródło. CSP trafia do `dist/index.html` jako `<meta>` z polityki w `vercel.json`. APK buduje GitHub Actions (ręcznie albo tag `apk-*`); podpis z sekretów `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- **Ograniczenia i pułapki.** Sprawdzone na emulatorze Androida 17 (2026-12-12, rozdział niżej): alarm przy zamkniętej aplikacji, po restarcie telefonu i przyciski powiadomienia działają; prawdziwy telefon (bateria, producent) nadal niesprawdzony. APK ma osobną bazę od PWA — trzeba dołączyć do grupy synchronizacji jak nowe urządzenie. Bez sekretów powstaje APK próbny, którego nie da się zaktualizować kolejnym przebiegiem. Po 60 dniach bez otwarcia aplikacji (albo wcześniej, gdy terminów jest ponad 400) dalsze przypomnienia nie przyjdą (uprzedza o tym wartownik). Android pozwala aplikacji na ok. 500 alarmów naraz — limit 400 zostawia zapas. Pobieranie i udostępnianie plików w powłoce (`downloadBlob`, kopia, PDF) nie ma jeszcze gałęzi natywnej. Ikona aplikacji i ekran startowy z logo „N” generuje `node scripts/gen-android-icons.mjs` (z `public/pwa-512-maskable.png` i `pwa-512.png`, przez Chromium z Playwrighta, bez nowych zależności); podpisany APK buduje `scripts/apk-local.ps1` (hasła z klawiatury, odcisk certyfikatu przez `apksigner`). minSdk 26 (Android 8.0) — wymaga go wtyczka Health Connect; przy 24 build padał na scalaniu manifestu. Lokalny Gradle za antywirusem skanującym HTTPS potrzebuje `JAVA_TOOL_OPTIONS=-Djavax.net.ssl.trustStoreType=Windows-ROOT` (błąd PKIX). Kopia systemowa Androida wyłączona (`allowBackup="false"`). Pliki źródłowe są w CRLF — skrypty edytujące muszą to uwzględniać.
- **Testy.** Brak nowych (zlecenia Z-13.1–Z-13.3 w `docs-zrobione/zlecenia-fable-2026-11-15.md`). Istniejące `src/lib/push/*.test.ts` i `securityHeaders.test.ts` przechodzą bez zmian; `npm run typecheck`, eslint i `npm run build` czyste.
- **Commit.** Niezacommitowane (2026-11-16).

## Telefon — przeniesienie danych do aplikacji Android (PW2, 2026-12-23)

- **Co robi.** Pierwsza karta samouczka w aplikacji Android pyta, czy masz już notatki w przeglądarce, i daje dwa przyciski: „Zeskanuj kod QR” (Ustawienia → Synchronizacja) i „Wczytaj plik kopii” (Ustawienia → Kopia). Tak samo aplikacja z ekranu początkowego iPhone’a. W przeglądarce tych przycisków nie ma.
- **Gdzie.** `src/components/OnboardingTour.tsx` (`moveIn`), `android/app/src/main/AndroidManifest.xml` (`CAMERA`).
- **Jak działa.** Aplikacja ma inne pochodzenie niż PWA (`https://localhost`), więc osobną, pustą bazę. Zgoda na aparat w manifeście jest potrzebna, bo bez niej WebView odmawia `getUserMedia` i podgląd w skanerze (kod QR, kody kreskowe) się nie włącza; o zgodę pyta Capacitor przy pierwszym użyciu.
- **Ograniczenia i pułapki.** Skoro manifest wymienia aparat, system zapyta o zgodę także przy zwykłym „Zrób zdjęcie”. Nagrania głosowe w aplikacji Android nie mają zgody na mikrofon (`RECORD_AUDIO`). Nie sprawdzone na telefonie; wymaga nowego APK.
- **Testy.** `src/components/OnboardingTour.test.tsx`.
- **Commit.** zob. `git log` (PW2), 2026-12-23.

## Telefon — numer wersji APK i klucz podpisu (2026-12-29)

- **Co robi.** Numer APK (`versionCode`) to czas commita w minutach, liczony tak samo na komputerze i na GitHubie, więc nowszy commit zawsze ma wyższy numer. Klucz podpisu nie jest dostępny dla kodu z paczek npm i Gradle. Gotowy plik przechodzi kontrolę uprawnień i certyfikatu, a obok powstaje spis bibliotek.
- **Gdzie jest.** `.github/workflows/android.yml` (zadania `build` i `sign`), `scripts/apk-local.ps1`, `scripts/check-apk.mjs`, `scripts/apk-policy.mjs` (dozwolone uprawnienia, otwarte komponenty, odcisk certyfikatu), `scripts/sbom.mjs`, `android/app/build.gradle` (bez `signingConfig`).
- **Jak działa.**
  - `build` nie widzi sekretów i oddaje APK bez podpisu z sumą SHA-256. `sign` działa w środowisku `release`, nie instaluje paczek, sprawdza sumę, podpisuje `apksigner`em i porównuje certyfikat. Uruchamia go tag `apk-*` albo ręczny przebieg z opcją `sign`; brak klucza to błąd.
  - Skrypt lokalny pyta o hasło na początku, ale oddaje je dopiero `apksigner`owi. Plik trafia do `dist-apk` po udanej kontroli.
  - `check-apk.mjs plik.apk [--signed]` czyta scalony manifest z gotowego pliku (`aapt2`), bo aktualizacja wtyczki może dołożyć uprawnienie niewidoczne w naszym manifeście. Zatrzymuje też `debuggable`, `testOnly`, `allowBackup` i `usesCleartextTraffic`.
  - Spis CycloneDX: npm z `package-lock.json`, biblioteki z `releaseRuntimeClasspath`, pliki z `scripts/vendored-assets.json`.
- **Ograniczenia i pułapki.** Aktualizacja wymaga tego samego klucza. Nowe uprawnienie trzeba świadomie dopisać do `apk-policy.mjs`. Środowisko `release` z zatwierdzaniem i sekretami zakłada właściciel w ustawieniach GitHuba; samo wpisanie nazwy w pliku nie włącza zatwierdzania. Przebieg na GitHubie nie był jeszcze uruchomiony. Ręczny przebieg bez podpisu daje plik, którego telefon nie zainstaluje (dawniej wersję próbną).
- **Testy.** `src/test/apkVersion.test.ts`, `src/test/apkPolicy.test.ts`. Skrypt lokalny sprawdzony z kluczem próbnym (odrzucony certyfikat), kontrola także na `notki-29975480-62600a6f.apk`.
- **Commit.** Zob. `git log`, 2026-12-29.

## Telefon — wersja do Google Play (2026-12-30)

- **Co robi.** Ten sam kod daje dwa wydania: plik APK do pobrania i wersję do sklepu (AAB). Wersję ze sklepu aktualizuje Google Play, więc nie pyta GitHuba o nowe wydania. Nie ma w niej karty „Kroki i tętno” ani pogody we wpisach (darmowe Open-Meteo jest tylko niekomercyjne). O dokładne alarmy i wyłączenie oszczędzania baterii użytkownik decyduje na ekranach systemu. Nowa instalacja zaczyna od Pracy: Długi, Ćwiczenia i Nauka są schowane, a włącza się je w samouczku albo w Ustawieniach → Wygląd → „Działy na pasku”.
- **Gdzie jest.** `scripts/apk-local.ps1 -Store`, `vite.config.ts` (`__STORE__`), `src/lib/native/platform.ts` (`isStoreBuild`), `capacitor.config.ts` (`STORE_PLUGINS`), `android/app/src/store/AndroidManifest.xml`, `android/app/build.gradle`, `scripts/apk-policy.mjs` (`STORE_PERMISSIONS`, `STORE_EXPORTED`, `bundleCerts`), `scripts/check-apk.mjs`, `ReliabilityPlugin.java`.
- **Jak działa.**
  - Wszystko włącza zmienna `NOTKI_STORE=1`, ustawiana przez skrypt. Osobnego wariantu Gradle nie ma, żeby zwykły APK budował się jak dotąd.
  - `isStoreBuild()` wyłącza pytanie o wydanie (`main.tsx`, `useNewApk`), zmienia „Aktualizacje” w Ustawieniach i chowa `HealthBlock`. `useWeatherOn()` oddaje wtedy `false`, a przełącznika pogody w Ustawieniach nie ma; pogoda zapisana we wpisach zostaje.
  - Nakładka manifestu usuwa `USE_EXACT_ALARM`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` i uprawnienia zdrowotne, a z `SCHEDULE_EXACT_ALARM` zdejmuje limit wersji Androida. Bez uprawnienia do prośby o baterię wtyczka otwiera listę ustawień.
  - Skrypt oddaje AAB (do wysłania) i APK z tą samą zawartością (do sprawdzenia na telefonie). APK przechodzi kontrolę manifestu (`--store`), AAB kontrolę podpisu i certyfikatu (`--bundle`).
  - `cap-prepare.mjs` wpisuje do strony znacznik `notki-wydanie` (`sklep` albo `plik`); z `-SkipWebBuild` skrypt nie zapakuje strony drugiego wydania.
  - `applyStoreStart()` (`src/lib/storeStart.ts`, w `main.tsx` przed `applyStartView`) przy pierwszym starcie stosuje odpowiedź „Praca na budowie” (`applyPurpose`), a w tym wydaniu ta odpowiedź ustawia też „Otwieraj na: Praca” i chowa Naukę. Gdy na urządzeniu jest zamknięty samouczek albo własny wybór działów, paska lub startu, nic się nie zmienia, więc aktualizacja starszego APK zachowuje układ. Skarbca nie trzeba chować: kłódka i „Prywatne” pojawiają się dopiero po jego założeniu.
- **Ograniczenia i pułapki.** Na Androidzie 14 i nowszym dokładne alarmy są na początku wyłączone; bez zgody przypomnienie może się spóźnić. Klucz podpisu trzeba przekazać Google przed pierwszym wydaniem, inaczej sklep nie zaktualizuje aplikacji zainstalowanej z pliku. Budowa do sklepu zmienia pliki wtyczek w `android/`; skrypt przywraca je na końcu (`cap update android`). Folder `dist/` zostaje w wersji sklepowej do następnego builda.
- **Testy.** `src/test/apkPolicy.test.ts`, `src/lib/native/androidShell.test.ts` (lista wtyczek), `UpdateSettings.store.test.tsx`, `HealthBlock.test.tsx`, `weatherPrefs.test.ts`, `storeStart.test.ts`.
- **Commit.** Zob. `git log`, 2026-12-30.

## Telefon — próba APK na emulatorze (Fala 1, 2026-12-12)

- **Co robi.** Nic nowego dla użytkownika: zamyka część listy z `docs/plan-apk-2026-12-04.md` §5/§5a bez telefonu i poprawia cztery błędy znalezione w tej próbie.
- **Gdzie jest.** Poprawki: `src/components/AppHeader.tsx` (pasek stanu), `src/components/InboxBar.tsx`, `src/components/NoteBoard.tsx` (przyklejone paski pod paskiem stanu), `src/components/useReminderNotifications.ts` (`dueToastId`, `handleFromNotification`), `src/components/SearchBar.tsx` (`z-raised`), `src/components/settings/GeneralSettings.tsx` (`NotificationStatus` ukryty w APK), `UpdateSettings.tsx` (bez przełącznika automatycznej aktualizacji, wersja widoczna), `BackupSettings.tsx` („Dane na tym telefonie”), `SettingsDialog.tsx` („w tej aplikacji”); skrypt `scripts/apk-local.ps1` (log Gradle'a w `%TEMP%
otki-apk-gradle.log`, `--no-daemon`).
- **Jak działa.** Emulator `Pixel_4a` (Android 17, API 37) z Android SDK; podpisany APK release instalowany `adb install -r` (ten sam klucz — aktualizacja zachowuje dane). Sterowanie przez `adb`: `uiautomator dump` (WebView udostępnia węzły dostępności, więc da się stukać po tekście), `input tap/text/keyevent`, `screencap`; stan systemu przez `dumpsys alarm` i `dumpsys notification`. Puppeteer/CDP nie wchodzi do APK release, bo Capacitor wyłącza debugowanie WebView poza buildem debug — i dobrze, bo testowany jest dokładnie plik dla telefonu.
  - Wyniki: 5.1 ✅ (start ok. 10 s przy renderowaniu programowym emulatora, notatka zapisuje się i zostaje po zamknięciu); 5.2 ✅ (próbny alarm przyszedł po usunięciu z ostatnich; w systemie `RTC_WAKEUP`, dokładny, `policy_permission`); 5.3 ✅ dla restartu (po `adb reboot` system odtworzył alarm, przyszedł o czasie); 5a.1 ✅ (zgoda na powiadomienia, „Niezawodność” z wierszami); 5a.3 ✅ (trzy przyciski: „Odłóż 10 min”, „Gotowe”, „Odłóż do…”); 5.4 ✅ po poprawce; 5.5 ✅ dla kopii (systemowy arkusz z plikiem `.json`); 5.9 ✅ po poprawce (klawiatura nie zasłania pól edytora); aktualizacja APK na wierzch zachowuje notatki.
  - **Błąd 1 — pasek stanu na nagłówku.** Przy `targetSdk 36` Android 15+ rysuje aplikację pod paskiem stanu; z `viewport-fit=cover` WebView ≥ 140 podaje `env(safe-area-inset-top)`, ale nagłówek go nie używał. Teraz `pt-[env(safe-area-inset-top)]`, a schowany nagłówek przesuwa się tylko o `100% − inset`, żeby treść nie przewijała się pod ikonami. W PWA i przeglądarce inset = 0.
  - **Błąd 2 — dymek terminu po „Gotowe” z alarmu.** Zimny start: w APK akcja przychodzi po `yjsStore.ready()` + 300 ms, a sprawdzenie terminów zdążyło już pokazać dymek; dymek nie znikał. Teraz dymek ma stały id `reminder-due-<id>`, a każda akcja z powiadomienia go zamyka i wpisuje termin do `handledRef` (droga `?akcja=` bez workera ma odwrotną kolejność — sprawdzenie widzi jeszcze stary termin).
  - **Błąd 3 — podpowiedzi wyszukiwania pod kaflami.** Skala pola przy fokusie (`motion.div`) tworzyła kontekst warstw bez z-index; kafle późniejsze w drzewie malowały się nad listą. Dotyczyło też PWA.
  - **Błąd 4 — teksty o przeglądarce w APK.** Karta „Status powiadomień w przeglądarce” ukryta (są „Alarmy telefonu”), przełącznik „Aktualizuj automatycznie” ukryty przy `sw.state === "off"`, karta trwałości przeglądarki zastąpiona opisem pamięci aplikacji.
- **Ograniczenia i pułapki.** Emulator to nie telefon: oszczędzanie baterii producenta (Xiaomi, Samsung), Health Connect, aparat, passkey i dwa urządzenia zostają na prawdziwy telefon. Zegar emulatora jest w innej strefie niż komputer (logi o godzinę wcześniej). Antywirus przechwytuje HTTPS także w emulatorze (`ERR_CERT_AUTHORITY_INVALID` w logach usług Google) — synchronizacji przez sieć tu nie sprawdzisz. W Git Bash ścieżki `/sdcard/…` trzeba chronić `MSYS_NO_PATHCONV=1`; zrzut ekranu przez `exec-out screencap` tylko z basha (PowerShell psuje bajty). Nie sprawdzone tu: 5a.4–5a.12 poza 5a.3, 5.6–5.8, 5.10.
- **Testy.** `src/components/useReminderNotifications.test.ts` (dymek ze stałym id; `?akcja=done` nie pokazuje dymku — test pada bez poprawki), `src/components/settings`, typecheck, eslint. Wynik na emulatorze sprawdzony zrzutami po każdej poprawce (APK `notki-2360-466c0316`).
- **Commit.** 309b6e90 (klucz, skrypt), de1d0548, 466c0316 (2026-12-12).

## Telefon — zapis i udostępnianie plików w aplikacji Android (Z-13.4, F1.4, 2026-11-18)

- **Co robi.** W APK każde „Pobierz”/„Zapisz plik” (kopia danych, eksporty, PDF-y, faktury, paczki budowy, kalendarz .ics, obraz miesiąca Grafiku) i każde „Udostępnij” z plikami otwiera systemowy arkusz udostępniania z plikiem; stamtąd „Zapisz w plikach”, Dysk, poczta, komunikator. Wcześniej w WebView pobieranie przez link nic nie robiło, a udostępnianie z plikami spadało do kopiowania tekstu.
- **Gdzie.** `src/lib/native/fileShare.ts` (`nativeShare`, `writeCacheFile`, `saveBlob`, `installShareShim`, `safeFileName`, `blobToBase64`, `WRITE_CHUNK_BYTES`); `src/lib/downloadBlob.ts` (gałąź `isNativeShell`); `src/main.tsx` (zamiennik przy starcie). Zależności `@capacitor/filesystem` 8.1.5 i `@capacitor/share` 8.0.3 (wersje dokładne); `android/capacitor.settings.gradle` i `android/app/capacitor.build.gradle` odświeżone przez `npx cap update android`.
- **Jak działa.** Zamiast zmieniać ~25 miejsc wywołań, powłoka zakłada przy starcie `navigator.share`/`canShare` na wtyczce, a `downloadBlob` w powłoce woła `saveBlob`. Plik zapisuje się w pamięci podręcznej aplikacji (`Directory.Cache`, `out/<czas>-<nr>/<nazwa>`, udostępniany przez istniejący FileProvider — `cache-path` w `res/xml/file_paths.xml`), a arkusz dostaje jego adres. Zapis idzie porcjami po 3 MiB (`WRITE_CHUNK_BYTES`, Fala 1 pkt 1.14): pierwsza porcja przez `Filesystem.writeFile`, kolejne przez `Filesystem.appendFile`, każda czytana z `blob.slice` i kodowana do base64 osobno przez `FileReader.readAsDataURL` (`blobToBase64` bierze część po przecinku — kodowanie w jednym natywnym przejściu, bez bufora bajtów i napisu binarnego w JS). Pliki jednego udostępnienia zapisują się po kolei, nie równolegle. W pamięci WebView jest naraz ~4 MB tekstu zamiast całego pliku w base64 (kopia 100 MB dawała ~133 MB). Rozmiar porcji to wielokrotność 3, więc base64 każdej porcji jest pełny, bez `=` w środku pliku — wtyczka Androida dekoduje każde wywołanie osobno i dopisuje bajty. Anulowanie arkusza zwraca `AbortError` jak w przeglądarce, więc wywołujący działają bez zmian. Błąd zapisu kończy się komunikatem. Pliki udostępnienia są kasowane 60 s po zamknięciu arkusza (`SHARE_CLEANUP_MS`, także po anulowaniu — aplikacja docelowa czyta adres asynchronicznie), a resztki z poprzednich sesji przy starcie. `url` przechodzi tylko jako http(s), `canShare` działa jak w przeglądarce (coś do udostępnienia musi być). FileProvider (`res/xml/file_paths.xml`) zawężony do `cache/out/` — usunięty szablonowy `external-path` na całą pamięć współdzieloną. Moduł i wtyczki ładują się dynamicznie tylko w powłoce — paczka startowa PWA ma tylko leniwe odwołania (budżety `e2e/bundle.spec.ts` zielone).
- **Anulowana kopia.** `downloadBlob` i `saveBlob` zwracają `saved`, `unsure` albo `failed`. Android zgłasza anulowanie także wtedy, gdy aplikacja docelowa pokazała tylko okienko i plik przyjęła. Dlatego przy `unsure` jest pytanie „Czy kopia się zapisała?”, a termin następnej kopii przesuwa dopiero „Tak, zapisana”. W przeglądarce wyniku pobrania nie da się poznać, tam zawsze jest `saved`.
- **Ograniczenia i pułapki.** Nie sprawdzone na telefonie (krok właściciela w ADR-8). `showSaveFilePicker` (automatyczna kopia do wybranego pliku) w WebView nie istnieje — zostaje dotychczasowe zachowanie zastępcze. Dyktowanie bez internetu: WebView nie ma Web Speech, a `SpeechRecognition.available()` jest wołane tylko po stuknięciu w Ustawieniach, więc pułapka z wywracaniem karty nie dotyczy startu; wynik to „nieobsługiwane”. Przez minutę po udostępnieniu plik (np. jawna kopia danych) leży w prywatnej pamięci podręcznej aplikacji. Błąd w połowie zapisu porcji (np. brak miejsca) kończy udostępnianie błędem, arkusz się nie otwiera, a niepełny plik kasuje to samo sprzątanie po 60 s. Zapis porcjami nie był jeszcze sprawdzony na telefonie (jak cały moduł). Przegląd `security-reviewer` 2026-11-18: M1, M2, L1–L3 naprawione.
- **Testy.** `src/lib/native/fileShare.test.ts` (atrapy wtyczek): bezpieczna nazwa pliku, base64 dużego pliku, zapis porcjami (`writeFile` + `appendFile`, porcje składają się w te same bajty, bez `=` poza ostatnią; mały i pusty plik — jedno `writeFile`; błąd dopisania nie otwiera arkusza; test składa dwie pełne porcje 3 MiB i ogon — szybki dzięki `readAsDataURL`), zapis do pamięci podręcznej i adresy w arkuszu, anulowanie jako `AbortError`, komunikat przy błędzie, odrzucenie `file://`/`content://` w `url`, kasowanie plików po arkuszu, `downloadBlob` w powłoce bez klikania linku.
- **Commit.** Z-13.4, 2026-11-18; zapis porcjami (1.14) — `1e515ec7`, 2026-12-18.

## Telefon — przyciski w powiadomieniach i jedno okno aplikacji (plan mobilny M1.1, M1.2, 2026-10-18)

- **Co robi:** powiadomienie o przypomnieniu z serwera push (aplikacja zamknięta) ma te same przyciski co powiadomienie ze strony: „Gotowe” i — dla przypomnień jednorazowych — „Odłóż 10 min”. Gdy żadna karta aplikacji nie jest otwarta, przycisk otwiera aplikację i wykonuje akcję po wczytaniu notatek (toast „Przypomnienie odhaczone” / „Odłożono o 10 minut”). Skrót z ikony, udostępnienie i powiadomienie otwierają istniejące okno aplikacji zamiast nowego.
- **Gdzie jest:** `public/sw-notifications.js` (push: `noteId` z klucza `n:<id>:<termin>`, `actions`; `notificationclick` bez karty → `?akcja=done|snooze10`); `src/lib/notificationAction.ts` (`parsePendingAction`, `withoutActionParam`); `src/components/useReminderNotifications.ts` (wspólne `applyActionRef`, akcja z adresu po pojawieniu się notatki); `src/lib/push/schedule.ts` (pole `snooze` przy notatkach); `push-server/core.js` (`cleanItems` i `payloadOf` przepuszczają `snooze`); `public/manifest.webmanifest` (`launch_handler: navigate-existing`, `background_color` = ciepłe tło ciemnego Zeszytu). **Zaufanie do adresu:** worker (a w APK bez workera `nativeSink.ts`) przed otwarciem adresu stawia jednorazowy znacznik ważny 5 minut (`src/lib/actionMark.ts`: `putActionMark`, `takeActionMark`, klucz `noteActionKey` albo dzień zmiany). Bez niego, np. z linku na obcej stronie, aplikacja pyta „Odhaczyć termin „…”?” i zmienia termin dopiero po stuknięciu. Worker sprzed aktualizacji znacznika nie zostawia, więc raz może zapytać niepotrzebnie. Testy: `actionMark.test.ts`, `e2e/notification-action.spec.ts`.
- **Jak działa:** worker nie zmienia dokumentu Yjs, więc przy zamkniętej aplikacji przekazuje akcję w adresie; parametr znika z adresu po wykonaniu, żeby odświeżenie go nie powtórzyło. `navigate-existing` (a nie `focus-existing`) przeładowuje istniejące okno pod adresem skrótu — parametry `?new=1`, `?szukaj=1` i formularz udostępniania (POST `/share`) działają bez dodatkowego kodu.
- **Ograniczenia i pułapki:** na iPhonie powiadomienia nie mają przycisków (stuknięcie otwiera notatkę). Serwer push wymaga ponownego wdrożenia, żeby wysyłał `snooze`; stary serwer wysyła powiadomienia tylko z „Gotowe”. `launch_handler` obsługuje Chrome; Safari go ignoruje.
- **Testy:** `src/lib/notificationAction.test.ts`, `src/lib/push/schedule.test.ts`, `push-server/core.test.js` (test `snooze`), e2e `notification-action.spec.ts`, `push.spec.ts`, `pwa.spec.ts`.
- **Commit:** brak — zmiany niezacommitowane.

## Telefon — notatka głosowa (plan mobilny M1.3, 2026-10-18)

- **Co robi:** w pasku nowej notatki przycisk z falą dźwięku („Nagraj notatkę głosową”), w edytorze notatki „Nagraj” obok „Dodaj plik”. Pasek nagrywania pokazuje czas i limit 3:00 z „Zatrzymaj”; nagranie („Nagranie 2026-10-18 14-05.webm”, na iPhonie `.m4a`) trafia do załączników i ma odtwarzacz na liście. Dyktowanie (mikrofon) zostaje osobno — to tekst, a nagranie to dźwięk.
- **Gdzie jest:** `src/lib/voiceRecorder.ts` (`startVoiceRecording`, `pickAudioType`, `voiceFileName`, `voiceErrorMessage`, limit `VOICE_MAX_MS`; 32 kb/s); `src/lib/voiceSupport.ts` (`canRecordVoice`); `src/components/VoiceAttachmentParts.tsx` (`VoiceRecorder`, `RecordingBar`, `AudioPreview`); `src/components/AttachmentsPanel.tsx` (uchwyt `record()`, flaga `recording`); `src/components/AttachmentsList.tsx` (rodzaj „Nagranie”, odtwarzacz); `src/lib/attachments.ts` (rodzaj `audio`, typy m4a/mp3/ogg/opus/wav); `src/components/AddNoteBar.tsx` (przycisk w pasku).
- **Jak działa:** nagranie jest zwykłym załącznikiem, więc obowiązują limity i synchronizacja załączników: do 2 MB plik jedzie na inne urządzenia (3 min przy 32 kb/s ≈ 0,7 MB). Nagrywanie, pasek i odtwarzacz są w osobnej paczce ładowanej dopiero po „Nagraj” albo przy załączniku audio. Zamknięcie edytora w trakcie kończy nagranie, a plik i tak trafia do notatki.
- **Ograniczenia i pułapki:** decyzja domyślna „tylko na telefonie” nie została zastosowana — nagrania synchronizują się jak inne małe załączniki. We wpisach Dziennika nagrań nie ma (wpis ma zdjęcia, nie załączniki). W trybie deweloperskim (podwójny efekt) anulowana pusta sesja nie pokazuje błędu.
- **Testy:** `src/lib/voiceRecorder.test.ts`; e2e `voice-note.spec.ts` (sztuczny mikrofon Chromium).
- **Commit:** brak — zmiany niezacommitowane.

## Ustawienia — stan aktualny (okno, karty, reset, linki, zgoda na dyktowanie)

Dział opisany w jednym miejscu; obejmuje fazy 1–3 planu z 2026-10-19 i zgodę na dyktowanie z 2026-10-20.

### Co robi

- **Okno Ustawień** ma sześć kart: **Wygląd**, **Ogólne**, **Praca**, **Powiadomienia**, **Kopia i dane**, **Sync** (U3.2, 2026-12-28; wcześniej Praca i powiadomienia były w „Ogólne”). Na telefonie stoją w dwóch rzędach po trzy. Linki: `?settings=wyglad|ogolne|praca|powiadomienia|kopia|sync`.
  - **Wygląd** (plan motywów 3.4) w czterech grupach `SettingsGroup` (`SettingsShared.tsx`, `<section>` z nagłówkiem h3; sekcje w grupie dostają h4 przez kontekst `SectionLevel`): **Styl** (galeria, akcent, kształt, tło, jasność, pora roku), **Tekst** (rozmiar, krój, tryb budowa), **Układ** (działy na pasku, dolny pasek, karty Dziś, układ siatki, sortowanie, gęstość, kolumny, czas czytania, backlinki, „Przywróć domyślne” widoku), **Ruch** (ruch i animacje, `EffectsSettings`). Nad grupami przyklejony pasek skoku `nav` „Części Wyglądu” (`APPEARANCE_GROUPS`, `jumpTo`: przewinięcie i fokus na nagłówku grupy, bez płynnego przewijania przy ograniczonym ruchu). Pułapka: przewijany kontener okna ma `pt-3`, więc pasek ma `-top-3 -mt-3 pt-4.5` i pełne `bg-background` — bez tego nad paskiem prześwituje tekst; cele 44 px na dotyku (`coarse:min-h-11`), grupy mają `scroll-mt-14` / `coarse:scroll-mt-20`. Przyklejony pasek części ma zmienną wysokość (zawija się na telefonie); `ResizeObserver` w `AppearanceSettings` wpisuje ją jako `scroll-padding-top` przewijanej karty, więc fokus z klawiatury i przewinięcie do elementu nie chowają go pod paskiem (WCAG 2.4.11; wcześniej przycisk stylu Zeszyt lądował pod paskiem, `e2e/skins.spec.ts` padał). Klucze localStorage bez zmian.
  - **Ogólne** (`GeneralSettings.tsx`): aktualizacje, edytor, prywatne notatki, dyktowanie, zakładka do zapisu stron, funkcje w przygotowaniu, skróty klawiszowe.
  - **Praca** (`WorkSettings.tsx`): branże, dane firmy, cennik, warunki wyceny, faktury, imię we wpisach, „Praca i Grafik” z przyciskiem „Ustawienia grafiku” (`ShiftSettingsDialog`), „Praca pod robotę”, odcisk protokołu.
  - **Powiadomienia** (`NotificationSettings.tsx`): zgoda przeglądarki albo „Alarmy telefonu”, znaczek na ikonie, przegląd tygodnia, przypomnienia „Dziś” i „Ten tydzień”, podpowiedzi o raporcie.
  - **Kopia i dane:** kopia zapasowa, przypomnienie o kopii (mierzy czas od ostatniej kopii), automatyczne kopie.
  - **Sync:** parowanie urządzeń, kody, „Zapomnij”, synchronizacja przez plik (`SyncFileSection`).
- **Szukanie w ustawieniach** (U3.1): pole nad zakładkami. Od dwóch znaków zamiast zakładek widać listę pasujących sekcji z nazwą zakładki. Wybór otwiera zakładkę, rozwija zwinięty blok, przewija do sekcji, podświetla ją i przenosi na jej nagłówek fokus. Escape najpierw czyści pole, a dopiero potem zamyka okno.
  - Kod: `SettingsDialog.tsx` (`query`, `hits`, `jumpTo` — ta sama droga co sekcja otwierana z palety), spis i `searchSettings` w `lib/settingsIndex.ts`. Zakładki są wtedy ukryte klasą, nie odmontowane, więc wpisany kod grupy nie ginie.
  - Przy otwarciu fokus dostaje wybrana zakładka, nie pole: na telefonie wysunęłaby się klawiatura.
  - Pułapka: nowa sekcja musi trafić do `SETTINGS_INDEX`. Test pilnuje tylko tego, że tytuły ze spisu istnieją w kodzie.
  - Testy: `e2e/settings-search.spec.ts`, `src/lib/settingsIndex.test.ts`.
- **Opis okna** to jedno zdanie: „Zmiany zapisują się od razu.”

**Przegląd P1 (2026-10-21):**
- **Globalny reset** (`AppearanceSettings.tsx`) kasuje też ustawienia kopii (`autoExportDays`, `backupReminderDays`) — opis w potwierdzeniu nie mówi już, że kopia zostaje. Reset jest pełny z potwierdzeniem (decyzja z 19.10).
- **Stan wyboru dla czytnika:** Układ, Gęstość i Liczba kolumn mają `aria-pressed`.
- **Kopia do jednego pliku** (`BackupSettings.tsx`): opis mówi, że każdy kolejny backup, także automatyczny, nadpisuje poprzedni.
- **Zakres kopii** (`exportNotes.ts` → `SETTINGS_KEYS`): dodane `kaczy:review.day`, `kaczy:badge.enabled`, `kaczy.vault.autolock.v1` oraz `kaczy.push.v1`. Przy przywracaniu push zostaje z adresem serwera, ale wyłączony, a `sentHash`/`last` są czyszczone (`pushPrefsForRestore`). Zgoda na dyktowanie (`kaczy.dictation.consent`) i parowanie sync są celowo poza kopią.
- **Destrukcyjny styl** potwierdzeń: „Odłącz to urządzenie”, „Przywróć backup”, reset globalny i reset sekcji używają `buttonVariants({ variant: "destructive" })`.
- **Serwery sync** (`SyncSettings.tsx`): ostrzeżenie w opisie — zmiana tylko na jednym urządzeniu może je odłączyć od grupy.
- Testy: `src/lib/fullBackup.test.ts` (blok „ustawienia w kopii — zakres i push”).

**Przegląd P2 (2026-10-21):**
- **Reset w grupie:** każdy `ResetSectionButton` stoi na końcu swojej grupy. Paska skoków na górze „Ogólne” już nie ma: zastąpiły go osobne zakładki i szukanie (U3.2).
- **Diagnostyka** przeniesiona z „Ogólne” do „Kopia i dane” (`BackupSettings.tsx`, `handleDownloadReport`).
- **„Przywracanie z kopii”:** nagłówek sekcji wokół przycisku przywracania w „Kopia i dane”.
- **Etykiety:** „Autozapis” (było „Autosave”), „Zakładka do zapisu stron w G” (było „Web clipper (zakładka w przeglądarce)”), „Tryb budowa: większy tekst i przyciski” (nazwa radiogrupy „Tryb budowa” zostaje — testy ją używają).
- **Cele dotykowe 44 px** (`coarse:`): godziny i dzień przypomnień, kolumny w Wyglądzie, wybór auto-blokady skarbca.
- **Skarbiec:** status w `role="status"`, żeby czytnik ogłaszał „Zablokuj teraz”.

**Przegląd P3 (2026-10-21):**
- **Odmiana:** `src/lib/plural.ts` → `dniPl` („1 dzień”, „2 dni”) i `godzinPl` (biernik: „1 godzinę”, „22 godziny”, „12 godzin”). Używają ich Kopia (auto-backup, przypomnienie, „N dni temu”) i Ogólne („Dziś”, 24 h+). Testy: `src/lib/plural.test.ts`.
- **Dni tygodnia** w „Ten tydzień” z `REVIEW_DAY_NAMES` (`weeklyReview.ts`), jak w przeglądzie.
- **Nazwa Grafiku** małą literą jak w oknie („Ustawienia grafiku”) — e2e szuka tej nazwy.
- **Sync:** podpowiedź mówi, że 8-znakowy kod już nie działa; nagłówki podsekcji to `h3`.
- **Push:** z opisu zniknęła nazwa folderu `push-server`. W przeglądarce pola własnego serwera są w zwiniętym bloku „Mam własny serwer powiadomień” (`PushSettings.tsx`, `ownServerOpen`), a kategorie i poranne podsumowanie widać dopiero przy włączonym serwerze, bo bez niego nic nie robią. APK bez zmian. Test: `e2e/push.spec.ts`.
- **Efekty:** przycisk „Test” → „Podgląd”.
- **Wygląd:** globalny reset „Przywróć domyślne” jest nieaktywny, gdy nie ma czego resetować.
- **Kopie:** w tekstach zamiast „Backupy” jest „Kopie” (spójnie z resztą zakładki).
- **Świadomie bez zmian:** etykiety „wyczyść”/„wyłącz” (różne znaczenie), przełącznik „Zgodność ze starszą wersją” jako checkbox (zmiana wyglądu bez zysku), `aria-pressed` w skórkach i krojach (zmiana semantyki wymaga osobnego przeglądu).

**QOL — top 5 (2026-10-21):**
- **Cofnij przy nadpisaniu w Grafiku** (`ShiftsView.tsx`, `toastReplaced`): malowanie zmianą innego rodzaju (albo zmianą godzin) pokazuje toast „Cofnij” z poprzednim wpisem (`restoreDays`). Test: `e2e/shifts-undo.spec.ts`.
- **Ctrl+Z w Grafiku** (`yShifts.ts`, `undoManager`; `store.ts`, `undoShifts`/`canUndoShifts`; `Index.tsx`, `onUndo`): `Y.UndoManager` na mapie dni, tylko zmiany z `SHIFTS_ORIGIN`. Sync z innego urządzenia, import, przywracanie i migracje idą z `SHIFTS_SYSTEM_ORIGIN` i nie trafiają na stos. Poza widokiem Grafiku Ctrl+Z działa jak dotąd. Testy: `src/lib/shifts/undo.test.ts`.
- **Kopia sprzed przywrócenia** (`BackupSettings.tsx`, `RestoreBackup.restore`): przed każdym przywróceniem pobiera się `hydra-przed-przywroceniem-RRRR-MM-DD.json` (dawniej `kaczy-…`; przywracanie czyta obie nazwy). Gdy zapis się nie uda, przywracanie się zatrzymuje. Przywrócenie tego pliku cofa przywracanie.
- **Ostatnio użyte w palecie** (`CommandPalette.tsx`, `NAV_ITEMS`; `src/lib/recentCommands.ts`): grupa Nawigacja jest tablicą danych; ostatnie 3 użyte widoki pokazują się przy pustym polu wyszukiwania. Testy: `src/lib/recentCommands.test.ts`.
- **Budżet paczki startowej:** po Ctrl+Z w Grafiku 400,33 KB; próg podniesiony do 401 KB (decyzja użytkownika), `e2e/bundle.spec.ts` przechodzi.

**Wygląd telefonu (2026-10-21):**
- **Siatka miesiąca** (`ShiftMonthGrid.tsx`): nagłówki i komórki dni są w tej samej siatce `grid-cols-7` — pomiar na 390 px potwierdził równe kolumny. Test regresyjny: `e2e/shifts-grid.spec.ts`.
- **Zakładki Ustawień** (`SettingsDialog.tsx`): na telefonie `max-sm:text-xs`, „Kopia i dane” w jednej linii, kolumny od długości nazwy (rozdział „Telefon: stały „+”…”).
- **Style** (`SkinPicker.tsx`): nieparzysta liczba stylów — ostatni kafel na telefonie zajmuje cały wiersz, z niższą miniaturą (`max-sm:aspect-[16/6]`).
- **Kroje** (`FontPicker.tsx`): dwie kolumny od 340 px (wcześniej od 400 px).
- **Reset „Przywróć domyślne” w Wyglądzie** kasuje cały widok (decyzja właściciela: „Wszystko”). Potwierdzenie to lista tego, co wróci do domyślnych, i tego, czego reset nie dotyczy. Lista zmian liczona jest z aktualnego stanu przy każdym renderze.
- **Reset w sekcji.** W Ogólne (edytor, przypomnienia) i w Kopii i danych jest przycisk „Przywróć domyślne w tej sekcji”. Wyłącza się, gdy nic w sekcji nie różni się od domyślnych; potwierdzenie wymienia tylko ustawienia, które faktycznie się zmienią (np. „Zmienią się: autosave”).
- **Link do karty** `?settings=wyglad|ogolne|kopia|sync` otwiera Ustawienia na tej karcie i znika z adresu. Nieznana wartość nie otwiera okna. Działa przy otwieraniu aplikacji i przy zmianie adresu w otwartym oknie; nie zmienia otwartej aplikacji, jeśli adres zmieni się bez przeładowania.
- **Zgoda na dyktowanie głosem** (Ogólne → „Dyktowanie głosem”): pokazuje stan zgody i przycisk „Cofnij zgodę”. Po cofnięciu następne dyktowanie znowu pyta o zgodę. Nie rusza uprawnienia mikrofonu w przeglądarce.
- **Dostępność.** Przełączniki mają nazwy dla czytników ekranu (`ToggleRow` łączy etykietę z przełącznikiem przez `useId` i `aria-labelledby`); kolory mają polskie `aria-label` (`COLOR_LABEL`) i `aria-pressed`; suwak autosave i suwaki kopii mają nazwy; pola godziny i dnia też.
- **Cele dotyku 44 px** na dotyku dla przełączników, zakładek, suwaka i przycisków „Test”, „wyczyść”, „wyłącz”. Przełącznik powiększa pseudo-element tylko na dotyku; wygląd się nie zmienił.

### Gdzie jest

- `src/components/SettingsDialog.tsx` — okno, karty, opis, szkielet przy ładowaniu karty Sync, efekt czytający `?settings=` (obok `?pair=`). Prop `open` / `onOpenChange` wymagany; niekontrolowana gałąź `trigger` usunięta.
- `src/components/settings/AppearanceSettings.tsx` — globalny reset (`resetOpen`, `AlertDialog`) z listą zmian; renderuje `EffectsSettings` przed resetem.
- `src/components/settings/EffectsSettings.tsx` — sekcja „Efekty i zabawa” i `previewEffect`.
- `src/components/settings/GeneralSettings.tsx` — przypomnienia po `<ReviewSettings />`, `WorkSettingsLink`, `DictationConsentRow`, przyciski resetu „edytor” i „przypomnienia”.
- `src/components/settings/BackupSettings.tsx` — kopia i jej przypomnienie, przycisk resetu „kopia”; używa `LAST_AUTO_EXPORT_KEY`.
- `src/components/settings/SyncFileSection.tsx` — „Synchronizacja przez plik” (`exportSyncNow`, `mergeSyncNow`, `newNotesLabel`).
- `src/components/SyncSettings.tsx` — „Zapomnij” z `AlertDialog` (`forgetOpen`); nazwy przełącznika synchronizacji i przycisku kopiowania kodu.
- `src/components/settings/SettingsShared.tsx` — `ToggleRow`, `ResetSectionButton({ title, keys })`, tytuł sekcji jako `h3`.
- `src/lib/viewPrefs.ts` — `VIEW_PREF_GROUPS` (rozłączne grupy kluczy), `VIEW_PREF_LABELS` (nazwy po polsku), `changedViewPrefs(keys)`, `resetViewPrefKeys(keys)`; domyślny `weekReminderDay` = 0 (niedziela).
- `src/lib/settingsDeepLink.ts` — `SETTINGS_PARAM`, `SETTINGS_TABS` (polskie nazwy → karty), `settingsTabFromParam`. `src/pages/Index.tsx` ustawia stan początkowy `settingsOpen` dla poprawnego parametru.
- `src/lib/effectsSettings.ts`, `src/lib/confirmPrefs.ts`, `src/lib/viewPrefs.ts` — `merge` wraca do domyślnych, gdy zapis nie jest obiektem.
- `src/lib/backupReminder.ts` — `LAST_AUTO_EXPORT_KEY` (jedna stała dla klucza ostatniej kopii).
- `src/components/ui/switch.tsx`, `tabs.tsx`, `slider.tsx` — cele dotyku; `Slider` przekazuje `aria-label` do kciuka.
- `src/hooks/useDictation.ts` — `hasDictationConsent()`, `withdrawDictationConsent()` (używane też w `toggle`).

### Jak działa i dlaczego

- **Uszkodzony zapis.** `persistedStore` przy błędnym JSON przekazuje surowy tekst do `merge`. Wcześniej `{...defaults, ...stored}` rozsypywało znaki tekstu w klucze „0”, „1”… w stanie. Teraz wracają wartości domyślne w całości.
- **Reset pełny w Wyglądzie, cząstkowy w sekcjach.** Grupy są rozłączne, więc każdy klucz ma dokładnie jeden reset per sekcja. Wygląd nie ma resetu per sekcja, bo globalny już wymienia zmiany. Sortowanie i filtry są tylko w globalnym resecie, bo ustawia je arkusz widoku.
- **Przypomnienia „Dziś”/„Ten tydzień”** są w Powiadomieniach, bo to ustawienia powiadomień, nie kopii. Przypomnienie o kopii zostaje w Kopii, bo mierzy czas od ostatniej kopii.
- **Synchronizacja przez plik** jest w Sync, bo to też synchronizacja między urządzeniami.
- **Efekty w Wyglądzie** zamiast piątej karty: pięć kart na telefonie nie mieści się w jednym wierszu.
- **Domyślny dzień przeglądu tygodnia** to niedziela. Zmienia tylko nowe ustawienia; zapisane dni zostają.
- **Nazwy w linkach** są po polsku, bez znaków spoza ASCII, żeby dały się wkleić w wiadomości.
- **Zgoda na dyktowanie** to osobny stan, wycofywany z Ustawień; mikrofon w przeglądarce zarządza przeglądarka.

### Ograniczenia i pułapki

- Reset per sekcja nie obejmuje ustawień spoza `viewPrefs` (efekty, potwierdzenia, sejf, push, skórka).
- Istniejące kopie i zapisane ustawienia się nie zmieniają; zmienia się tylko domyślny dzień przeglądu, gdy użytkownik nigdy nie ustawił godziny.
- Nazwy kolorów są po polsku w kodzie (`COLOR_LABEL`); nowy kolor wymaga wpisu.
- Zakładka „Kopia i dane” może się zawijać na wąskim ekranie — QA na telefonie nie zrobiono.
- **Wyszukiwanie ustawień nie jest zrobione** (decyzja właściciela — odrzucone).
- Porządki: usunięto nieużywane eksporty `getEffectsSettings`, `getSeasonPref`, `getBadgeEnabled`, `getAutoLockMinutes`. Klucz `kaczy.lastAutoExport` jest jedną stałą.

### Testy

- `src/lib/settingsPrefs.test.ts` — uszkodzony JSON i tekst zamiast obiektu, częściowy zapis, reset, `confirmPrefs`, `normalizePushServer`, `changedViewPrefs`, `resetViewPrefKeys` (tylko podane klucze), rozłączność grup i etykiety, domyślny dzień tygodnia.
- `src/lib/settingsDeepLink.test.ts` — mapowanie nazw, nieznane i puste wartości, nazwy z prototypu.
- `src/hooks/useDictation.consent.test.ts` (2) — zgoda i jej cofnięcie.
- E2E: `e2e/settings-links.spec.ts` (link otwiera kartę i czyści adres; nieznana karta nie otwiera okna; reset w sekcji zmienia tylko edytor), `mobile.spec.ts` (karta „Kopia i dane”), `file-sync`, `live-text`, `live-text-focused`, `images` (karta Sync), `skins`, `clipper`, `push`, `diagnostics`, `sync-code`, `search-backup`, `private-notes`, `a11y`, `toggle-group`, `site-mode`, `card-motion`. Pełne e2e z 2026-10-19 było zielone (386/386) przed fazą 3 i zmianami z 2026-10-20 — nieuruchomione od tamtego czasu.

### Commity

- `cb2ecff` (2026-10-19) — faza 1: potwierdzenia resetu i zapomnienia, dostępność.
- `430379d` (2026-10-19) — faza 2: struktura kart, „Kopia i dane”.
- `842db18` (2026-10-19 / 2026-10-20) — faza 3: reset per sekcja i linki `?settings=`.
- `c2eeb7f` (2026-10-20) — zgoda na dyktowanie i porządki.
- `ed7d2ce` — hash w `opis.md`.

## Komputer — aplikacja na Windows (Electron, 2026-12-29)

- **Co robi.** Ta sama aplikacja w osobnym oknie, z instalatorem `notki-komputer.exe`. Działa bez internetu, pamięta położenie okna, a linki otwiera w domyślnej przeglądarce. W pasku bocznym strony, nad dolnym rzędem ikon, jest „Pobierz na komputer” (tylko w przeglądarce na Windows).
- **Gdzie jest.**
  - `desktop/main.mjs`: okno i proces główny. `desktop/lib.mjs`: czyste funkcje (pliki, nagłówki, adresy, zgody, położenie okna).
  - `desktop/build.mjs`: instalator (electron-builder, NSIS). `desktop/smoke.mjs`: próba w prawdziwym oknie.
  - W aplikacji: `isDesktopShell()` i `isPackagedApp()` w `src/lib/native/platform.ts`, `DesktopDownloadButton.tsx`, `DesktopDownloadDialog.tsx`.
- **Jak działa.**
  - Pliki z `dist/` idą spod `app://notki`, z nagłówkami z `vercel.json` (CSP ma jedno źródło). Adres widoku, który nie jest plikiem, dostaje `index.html`.
  - Strona nie ma dostępu do Node ani mostka `preload`; działa w piaskownicy. Nawigacja poza aplikację jest blokowana, a systemowi trafiają tylko adresy `http(s)`, `mailto`, `tel` i `sms`. Zgody dostaje tylko własna strona, z listy. Bezpieczniki Electrona wyłączają uruchamianie jako Node i podmianę plików programu.
  - Service workera nie ma: pliki są na dysku. Dlatego powiadomienia idą przez `new Notification()`.
  - Zależności Electrona są w osobnym `desktop/package.json`, żeby zwykłe `npm ci` ich nie pobierało.
  - Nowa wersja: to samo pytanie do GitHuba co w APK (`apkUpdate.ts`), ale tylko gdy wydanie ma plik `notki-komputer.exe`.
- **Ograniczenia i pułapki.**
  - Nie zmieniaj `app://notki`: nowy adres to pusta baza danych.
  - Dane są osobne od przeglądarki. Przenosi je kopia albo synchronizacja. Odinstalowanie ich nie usuwa.
  - Przypomnienia przychodzą tylko przy otwartej aplikacji, także zminimalizowanej.
  - Plik nie ma podpisu wydawcy, więc Windows ostrzega przy instalacji.
  - Passkey w Skarbcu jest ukryty, bo Chromium odrzuca WebAuthn pod własnym protokołem. Zostaje hasło.
  - `build.mjs` bierze numer z `APP_VERSION`. Czwarty człon (drugie wydanie dnia) odpada, bo instalator wymaga trzech.
- **Testy.** `src/test/desktopShell.test.ts`, `src/lib/native/apkUpdate.test.ts`; `e2e/desktop-download.spec.ts`; w oknie: `npm run build`, potem `npm --prefix desktop run smoke`.

## Pasek boczny — „Trening mózgu” (2026-10-22)

Pozycja w stopce paska bocznego (`src/components/AppSidebar.tsx`, nad „Narzędzia”), otwiera https://neuroklik.vercel.app/ w nowej karcie. Adres w małym module `src/lib/neuroklik.ts` (pasek boczny jest w paczce startowej, więc nie ciągnie tam logiki zmian). Ta sama strona jest na karcie Dziś (`BrainTrainingCard`).

Budżet paczki startowej: po tej zmianie 411 696 B (próg 410 624 B). Przekroczenie rośnie razem z falą 3 (fokus i rola okna na pasku bocznym na telefonie, aria w notatkach).

## Pasek boczny — grupy i nazwa „Terminy” (PW-1, PW-4, 2026-10-26)

- **Co robi:** działy na pasku są w grupach: „Codziennie” (Notatki, Skrzynka, Dziś, Terminy, Kalendarz), „Praca” (Grafik, Praca, Plany), „Osobiste” (Długi, Ćwiczenia), a na dole Archiwum i Kosz bez nagłówka. Nagłówek grupy zwija i rozwija listę (`aria-expanded`); stan zapamiętany w `localStorage` pod `kaczy.sidebarGroups.v1`.
- **„Prywatne” (SK4, 2026-12-23):** w „Osobistych”, przed Archiwum, tylko gdy jest notatka prywatna (`hasPrivate`). To nie osobny dział, lecz Notatki z zapytaniem: `SidebarItem.query` (`PRIVATE_QUERY = "ma:prywatne"`), otwierane przez `onGoFilter`. Przy tym zapytaniu podświetlone jest „Prywatne”, a nie „Notatki”; kliknięcie „Notatki” zdejmuje wtedy filtr (tak samo przy filtrze zapisanym), bo widok jest ten sam i zwykłe przejście nic by nie zmieniło. Paleta i „Więcej” na telefonie tej pozycji nie mają.
- **Domyślnie zwinięte „Osobiste”** (plan wyglądu, Faza 7, 2026-11-02): bez zapisanego stanu (i przy błędzie dostępu do pamięci) `readCollapsedGroups` zwraca `DEFAULT_COLLAPSED_GROUPS = { osobiste: true }` — pasek mieści się na 900 px bez przewijania. Kto już zwijał grupy, ma swój zapis i nic się nie zmienia. Grupa z otwartym działem (np. jesteś w `/dlugi`) jest zawsze rozwinięta; kliknięcie nagłówka zapisuje stan przeciwny do widocznego (`setGroupCollapsed`), więc nie trzeba klikać dwa razy.
- **Nazwa:** dział przypomnień nazywa się wszędzie „Terminy” (PW-1): pasek, paleta, skrót `g` + `p`, nagłówek widoku. Adres `/przypomnienia` bez zmian. Nagłówek „Przypomnienia” w ustawieniach powiadomień i „Przypomnienia notatek” w Push zostają, bo dotyczą powiadomień, nie działu.
- **Gdzie:** `src/components/sidebar/sidebarItems.ts` (pole `group`, `groupSidebarItems`), `src/components/AppSidebar.tsx` (render grup, `readCollapsedGroups`), `src/lib/goChord.ts`, `src/components/AppHeader.tsx`, `src/components/CommandPalette.tsx`.
- **Testy:** `src/components/sidebar/sidebarItems.test.ts`; e2e `private-notes.spec.ts` („SK4”), `desktop-columns.spec.ts` (zwijanie i zapamiętanie), `reminders-*.spec.ts`, `routes.spec.ts`.

## Ukrywanie działów (PW-3, 2026-10-26)

- **Co robi:** w Ustawieniach → Wygląd, sekcja „Działy na pasku”, przełączniki: Skrzynka, Terminy, Kalendarz, Grafik, Praca, Długi, Ćwiczenia. Ukryty dział znika z paska bocznego, z „Więcej” na telefonie i z palety poleceń. Notatki, Dziś, Archiwum i Kosz są zawsze widoczne. Dane zostają, a adres (`/dlugi` itd.) działa dalej.
- **Gdzie:** `src/lib/hiddenViews.ts` (`HIDEABLE_VIEWS`, `hiddenViewsStore` pod kluczem `kaczy.hiddenViews.v1`, `setViewHidden`, `isViewShown`); filtr w `src/pages/Index.tsx` (`navItems`), `src/components/CommandPalette.tsx` (lista nawigacji i ostatnie), `src/components/BottomNav.tsx` (arkusz „Więcej”), przełączniki w `src/components/settings/AppearanceSettings.tsx`.
- **Jak działa:** odczyt odrzuca nieznane wartości i działy stałe, więc uszkodzony zapis nie ukrywa niczego. Ukrycie nie zmienia danych ani tras.
- **Ograniczenie:** „Przywróć domyślne” w Wyglądzie nie zeruje ukrytych działów (to osobna lista). Ustawienie nie jest w kopii zapasowej.
- **Testy:** `src/lib/hiddenViews.test.ts`; e2e `e2e/hidden-views.spec.ts`.

## Co nowego (U-4, 2026-10-26)

- **Co robi:** po zmianie wersji aplikacji jednorazowy dymek „Co nowego w wersji …” z najwyżej 5 punktami. Pierwsze uruchomienie tylko zapamiętuje wersję, bez dymka.
- **Źródło:** `src/content/changelog.ts` (ręcznie pisane zdania; `APP_VERSION` i wpisy). Ostatnio widziana wersja w `kaczy.lastSeenVersion.v1` (per urządzenie).
- **Gdzie:** `src/hooks/useWhatsNew.ts` (wołany z `Index.tsx`), `src/lib/whatsNew.ts` (decyzja `whatsNewDecision`).
- **Testy:** `src/lib/whatsNew.test.ts`; e2e `e2e/whats-new.spec.ts`.

## Ustawienia — skaner kodu grupy (U-2, 2026-10-26)

- **Co robi:** w „Dołącz do istniejącej grupy” jest „Zeskanuj kod”. Okno skanera: na Androidzie z `BarcodeDetector` podgląd kamery tylnej, a zawsze „Wybierz zdjęcie kodu”. Odczytany kod (sam kod albo link `?pair=…`) trafia do pola, a użytkownik klika „Dołącz”. Zdjęcie bez kodu daje komunikat, a nie wpisuje śmieci.
- **Biblioteka zapasowa:** `jsqr@1.4.0` (dokładna wersja, Apache-2.0), ładowana dopiero przy wyborze zdjęcia, gdy nie ma `BarcodeDetector` (np. iPhone). Osobny chunk, poza paczką startową.
- **Gdzie:** `src/lib/qrScan.ts` (`codeFromScan`, `decodeQrImage`, `barcodeDetectorCtor`); `src/components/sync/QrScanDialog.tsx`; `src/components/SyncSettings.tsx` (przycisk, stan, leniwe okno). `CODE_ALPHABET` w `yjsSync.ts` wyeksportowany.
- **Ograniczenia:** podgląd kamery działa tylko tam, gdzie jest `BarcodeDetector`; na iPhonie jest wybór zdjęcia. Nie testowano na prawdziwym telefonie. Nowa zależność: wymagany przegląd wydajności (CLAUDE.md) — nie zrobiony.
- **Testy:** `src/lib/qrScan.test.ts`; e2e `e2e/sync-qr-scan.spec.ts` (okno i zdjęcie bez kodu). Pozostałe e2e synchronizacji i push zielone.

## Ustawienia — zgodność ze starszą wersją wygasa (U-3, 2026-10-26)

- **Co robi:** gdy przełącznik „Zgodność ze starszą wersją aplikacji” jest włączony i przez 30 dni żadne urządzenie nie pojawiło się w starym pokoju, wyłącza się sam. Przy otwarciu Ustawień → Synchronizacja pokazuje się komunikat „Zgodność ze starszą wersją wyłączona”. Włączenie przed tą zmianą zaczyna licznik od teraz.
- **Jak liczy:** start licznika zapisuje się przy włączeniu, a czas ostatniego urządzenia w starym pokoju przy każdym sygnale z pokoju nr 1 (`yjsSync.ts`, zdarzenie `peers`). Dane: `kaczy.legacyRoomIdle.v1` (per urządzenie).
- **Gdzie:** `src/lib/legacyRoomIdle.ts` (licznik, `legacyIdleExpired`); `src/lib/yjsSync.ts` (`setLegacyRoom`, `expireLegacyRoomIfIdle`, zapis pojawienia się); `src/components/SyncSettings.tsx` (sprawdzenie przy otwarciu).
- **Do zrobienia w kodzie później (plan 2.6):** usunięcie samej obsługi starego pokoju, gdy wszystkie urządzenia mają nowszą wersję.
- **Testy:** `src/lib/legacyRoomIdle.test.ts`; e2e `e2e/legacy-room-idle.spec.ts`.

## Powłoka — czwarta pozycja dolnego paska (2.3) i kropka synchronizacji (2.4), 2026-10-26

- **2.3 Czwarta pozycja:** prawa pozycja dolnego paska (obok „+”) pokazuje wybrany dział: Terminy (domyślnie), Grafik, Praca, Kalendarz lub Skrzynka. Wybór w Ustawieniach → Wygląd, „Dolny pasek” (`Segmented`). Zapis per urządzenie (`kaczy.bottomSlot.v1`, `src/lib/bottomSlot.ts`). `BottomNav.tsx` czyta go przez `SLOT_META`. Nieznana wartość wraca do Terminów. Nie zrobione: wybór przez przytrzymanie pozycji na pasku (plan dopuszcza „w Dostosuj”).
- **Ukryty dział na pasku:** pozycja pokazuje wybrany dział, jeśli jest widoczny, inaczej pierwszy widoczny z `BOTTOM_SLOT_VIEWS`; bez żadnego zostaje puste miejsce. „Terminy” mają kafel w „Więcej”, gdy nie ma ich na pasku. Test: `BottomNav.test.tsx`.
- **Fokus nie chowa się pod paskami (PW1, WCAG 2.4.11, 2026-12-23):** `scroll-padding-top` i `scroll-padding-bottom` na `html` (`src/styles/app/base.css`) zostawiają miejsce na nagłówek (`--app-header-h`) i dolny pasek telefonu. Grafik ma pod nagłówkiem jeszcze przyklejoną paletę zmian, więc jego kontrolki mają własny `scroll-mt` (`ShiftsView.tsx`). Ograniczenie: przy bardzo wielu rodzajach zmian (paleta w trzech rzędach na tablecie) zapas nie wystarczy, a na telefonie dni zasłania jednorazowa podpowiedź Grafiku, dopóki nie stuknie się „Rozumiem”. Test: `e2e/focus-not-obscured.spec.ts`.
- **Dni bez wymiany (DA2, 2026-12-23):** gdy żadnego urządzenia nie widać od 3 pełnych dni, kropka jest żółta z napisem „Brak wymiany od N dni” (`exchangeIdleDays` w `src/lib/sync/syncIndicator.ts`, dane z `syncSeen`). Z ustawionym przekaźnikiem tego napisu nie ma, bo zmiany idą przez serwer bez spotkania urządzeń.
- **2.4 Kropka stanu:** w nagłówku, tylko gdy urządzenie jest w grupie (stan różny od `disabled`). Zielona — połączono; szara — łączenie; żółta — offline (`navigator.onLine`), zmiany czekają; czerwona — błąd (`lastError`). Stuknięcie otwiera Ustawienia na karcie Synchronizacja: `requestSettingsTab("sync")` zapisuje prośbę, a `SettingsDialog` odczytuje ją przy montowaniu (`src/lib/settingsDeepLink.ts`). Komponent: `src/components/sync/SyncStatusDot.tsx`, wstawiony w `AppHeader.tsx`.
- **Nie zrobione z 2.4:** baner „starsza wersja” (plan Ustawień 2.1) i żółty stan oparty o kolejkę zmian (dziś tylko offline).
- **Testy:** `src/lib/bottomSlot.test.ts`; e2e `e2e/bottom-slot.spec.ts`, `e2e/sync-status-dot.spec.ts`.

## Skrzynka na znaczku aplikacji (5.3) i widżet z linią zmiany (4.5), 2026-11-02

- **Co robi.**
  - **5.3:** w Ustawieniach → Powiadomienia przełącznik „Skrzynka na znaczku aplikacji” (domyślnie wyłączony). Gdy włączony, znaczek ikony aplikacji pokazuje zaległe i nieposortowane notatki Skrzynki. Tytuł karty nadal liczy tylko zaległe.
  - **4.5:** widżet `/widzet` („Na dziś”) pokazuje nad listą jedną linię dzisiejszej zmiany z Grafiku, np. „R 06:00–14:00 · za 2 godz.”. Bez zmiany: „Dziś nie ma zmiany”.
- **Gdzie.** `src/lib/overdueBadge.ts` (`inboxStore`, `appBadgeCount`), `src/hooks/useOverdueBadge.ts` (trzeci argument `inbox`), `src/pages/Index.tsx` (`inboxBadge`), `src/components/settings/GeneralSettings.tsx`; `src/components/WidgetPanel.tsx` i nowy `src/components/WidgetShiftLine.tsx` (ładowany leniwie).
- **Testy.** `src/lib/overdueBadge.test.ts`, `src/components/WidgetShiftLine.test.tsx`. Jednostkowe przechodzą; pełny zestaw e2e i zrzuty nie były jeszcze puszczane po tej zmianie.
- **Commit.** `e41fd4b` (2026-11-02).

## Ustawienia — naprawy, wyszukiwarka z historią i opisami, więcej zestawów wyglądu (2026-11-02)

Prośba właściciela: „W ustawieniach napraw i dopracuj, rozbuduj szukaj notatek i szybko zestawy”. Usterki znalezione na zrzutach okna Ustawień (390 i 1440 px) i wyszukiwarki.

- **Naprawy w Ustawieniach.**
  - **Prześwit pod nagłówkiem:** po przewinięciu tekst wchodził w szczelinę między paskiem kart a paskiem sekcji (np. „Przejdź do trybu Dziś” w Ogólnych). Przyczyna: kontener przewijania miał górny `padding` (`pt-3`), a przyklejony pasek stawał pod nim. Odstęp jest teraz nad kontenerem (`mb-3` listy kart w `SettingsDialog.tsx`), paski sekcji stoją na `top-0` (Wygląd przestał kompensować `-top-3 -mt-3`).
  - **Przewinięcie przy zmianie karty:** zostawało z poprzedniej karty („Ogólne” otwierało się przy Skrótach). `chooseTab` przewija kontener na górę.
  - **Sync na komputerze:** pola kodu i „Zeskanuj kod” wychodziły poza kartę, a „Dołącz” nie było widać — formularz zawija się (`sm:flex-wrap`).
  - **Rozwijane sekcje** („Serwery łączące urządzenia”, „Przekaźnik”, „Jak to działa” w skarbcu): strzałka aplikacji obracana przy otwarciu (`details.disclosure` w `index.css`) zamiast trójkąta przeglądarki.
  - **Teksty:** „gdy G są zamknięte” → „gdy aplikacja jest zamknięta”, „(3) G” → „(3) NOTKI”, dymek instalacji „NOTKI są teraz na ekranie głównym”; pod przełącznikami kategorii push „Po wyłączeniu terminy tej kategorii nie trafiają na serwer” (dawne „Wyłączone: …” pod włączonym przełącznikiem wyglądało jak stan).
- **Wyszukiwarka notatek** (`SearchBar.tsx`, `lib/searchSuggest.ts`).
  - Jeden „×”: natywny przycisk czyszczenia `type="search"` jest ukryty (dawniej dwa krzyżyki obok siebie).
  - Puste pole w fokusie: **ostatnie wyszukiwania** (wspólne z paletą poleceń — `lib/recentSearches.ts`, klucz `kaczy.recentSearches.v1`, zapis przy wyjściu z pola), **szybkie filtry** (`ma:przypomnienie`, `przypięte`, `lista:otwarte`, `nowsze:7d`) i „Wyczyść ostatnie wyszukiwania” (`emptySuggestions`).
  - Każdy operator ma **opis** po polsku („ma:obraz — ze zdjęciem lub obrazem”), nazwy etykiet i folderów — „etykieta” / „folder”.
  - Po dwukropku innego operatora („ma:”, „brak:”) lista pokazuje pasujące operatory — dawniej była pusta.
- **Szybkie zestawy wyglądu** (`lib/appearancePresets.ts`, `QuickPresets.tsx`, ikony w `settings/presetIcons.ts`; sekcja „Zestawy” w Ustawieniach usunięta 2026-11-03).
  - Nowe zestawy: **Czytanie** (tekst 112,5%, ciche tło, zwykłe ramki, bez poświaty i ruchu) i **Oszczędny** (ciemny Zeszyt z czarnym tłem OLED, gładkie tło, bez ruchu i poświaty).
  - **Duże cele** (Q5.4, `22550d6c`, 2026-11-25): tryb budowa (pole dotyku 56 px dla `.tap-target`, tekst 112,5%, mocniejsze krawędzie) i wyraźne ramki, bez zmiany stylu, tła i ruchu — w odróżnieniu od „Budowy”. Zamiast większego `Button` dla wszystkich (cofniętego 15.11) większe cele są tylko po włączeniu. Ikona `Hand` (`presetIcons.ts`). Test: `src/lib/appearancePresets.test.ts`.
  - Zestawy mają ikony, a **włączony** zestaw jest oznaczony (ptaszek w okienku szybkich zestawów; `isPresetActive` porównuje wartości po sparsowanym JSON).
  - Własne „Mój 1–3” pokazują, co zapisano („Zorza, ciemny · tekst 125% · bez ruchu”, `slotSummary`).
- **Pułapki przy tej zmianie.** `src/lib/recentSearches.ts` już istniał (historia palety) — omyłkowo nadpisany i przywrócony z gita; wyszukiwarka używa jego API. Pliki z mieszanymi końcami linii (CRLF/LF) — skrypty zmian normalizują do LF.
- **Testy.** `src/lib/searchSuggest.test.ts` (puste pole, opisy, operatory po dwukropku), `src/lib/appearancePresets.test.ts` (włączony zestaw, nowe zestawy, opis slotu).
- **Commit.** `e771952` (2026-11-02).

## Powłoka — logo bez pętli, „Szukaj” z arkusza, boczne wycięcie ekranu (1.1, 1.5, 1.6, 2026-11-02)

- **Co robi.**
  - **1.1 (WCAG 2.2.2):** monogram w nagłówku i pasku bocznym rysuje się raz przy pojawieniu (kropka przebiega obrys i gaśnie), potem stoi; najechanie kursorem powtarza przebieg. Dawniej pętla 4,8 s bez końca. Przy ograniczonym ruchu litera stoi od razu (także `data-motion="reduced"`).
  - **1.5:** „Szukaj” w arkuszu „Więcej” ustawia kursor w polu po zamknięciu arkusza (`onCloseAutoFocus`), a nie po `setTimeout(400)` — Radix nie odbiera już fokusu polu.
  - **1.6:** przy `viewport-fit=cover` telefon w poziomie z wycięciem: `body` ma boczne `env(safe-area-inset-*)`, dolny pasek i pasek boczny na telefonie mają własne odsunięcie. W pionie bez zmian.
- **Gdzie.** `.n-mark*` w `src/index.css` (osobne klatki `n-mark-draw-again` / `n-mark-dot-again` do powtórki), klasa `n-mark` w `NMonogramLogo.tsx`; `searchAfterClose` w `BottomNav.tsx`; `body` w `index.css`, klasy w `BottomNav.tsx` i `AppSidebar.tsx`.
- **Stan planu Powłoki.** 1.7 (kolor paska przy starcie) robi już `public/prepaint.js`; 1.3, 2.1 zrobione wcześniej (VIEW_META, PW-1/PW-4). W `index.css` zostają inne pętle (fala hasła, puls „teraz”, połysk paska) — poza 1.1.
- **Testy.** `src/test/logoMotion.test.ts` (brak `infinite` w `.n-mark*`), `e2e/mobile.spec.ts` („Więcej → Szukaj” ustawia kursor).
- **Commit.** `dc80318` (2026-11-02).

## Ustawienia — wersja i format na innych urządzeniach (2.1, 2026-10-26)

- **Co robi:** każde urządzenie w grupie ogłasza w awareness `device: { name, version, schema }` (`version` = wersja aplikacji z `changelog.ts`, `schema` = numer formatu danych). Lista „Urządzenia w grupie” w Ustawieniach → Synchronizacja pokazuje wersję przy każdym urządzeniu. Gdy któreś ma niższy `schema` niż ten w aplikacji albo nie ogłasza go wcale (wersja sprzed tej zmiany), pojawia się baner: „… ma starszą wersję aplikacji — część danych może być na nim niewidoczna. Zaktualizuj go.”
- **Bramka zapisu nowego formatu:** `canWriteSchema(required, devices)` w `src/lib/formatSchema.ts` — nowy format zapisuje się tylko, gdy wszystkie widziane urządzenia mają `schema ≥ required`. Na razie żaden zapis z niej nie korzysta; V-3 (przełączenie zapisu na v2) ma ją użyć.
- **Gdzie:** `src/lib/formatSchema.ts` (`SCHEMA_VERSION = 1`, `canWriteSchema`, `olderDevices`, `localDeviceSchema`); `src/lib/yjsSync.ts` (awareness, `SyncDevice.version/schema`, `refreshDevices`); `src/components/SyncSettings.tsx` (baner i wersja).
- **Nie zrobione z 2.1:** baner pokazany tylko w Ustawieniach → Synchronizacja, nie na całej aplikacji (plan mówił „baner w aplikacji”).
- **Testy:** `src/lib/formatSchema.test.ts`.

## Fala 4 mobile (2026-10-28) — E4, B5, E3, A3

### Nauka: import pytań z .md (E4 / P4.5)
- **Co robi:** w „Moje pytania” przycisk „Importuj z pliku .md” czyta pliki z pytaniami i dodaje poprawne do wybranego tematu. Błędne wiersze są pomijane i raportowane z numerem wiersza.
- **Format:** `P:` pytanie, `A:` poprawna odpowiedź, `N:` odpowiedź błędna (dokładnie trzy), `X:` wyjaśnienie (opcjonalnie). Nowy `P:` zaczyna kolejne pytanie.
- **Gdzie:** `src/lib/study/questionsMd.ts` (`parseQuestionsMd`), `src/components/study/CustomQuestionsDialog.tsx` (`importQuestionsMd`). Zapis przez `addCustomQuestion`, więc obowiązują te same zasady co przy ręcznym dodawaniu.
- **Testy:** `src/lib/study/questionsMd.test.ts` (5 testów: poprawny plik, CRLF, błędy z numerami wierszy, duplikaty odpowiedzi, wiersz przed pierwszym `P:`).

### Grafik: pasek wypłaty (G4.4 / B5)
- **Co robi:** w podsumowaniu miesiąca pole „Wypłacono brutto (zł)”. Pokazuje różnicę od szacunku i podpowiedzi, czego zwykle brakuje (nocne, urlop i L4, premie).
- **Jak działa:** kwota leży w mapie `meta` jako `paidGross:YYYY-MM` (synchronizowana przez Yjs; 0 usuwa wpis). `cleanPaidGross` w `model.ts` oczyszcza ją tak samo jak przy `migrate`. Logika różnicy: `src/lib/shifts/payslip.ts` (`comparePayslip`, tolerancja 1 zł).
- **Kwota:** pole czyta ją przez `parseMoney` (spacje, przecinek). Nieczytelny tekst zostaje z błędem pod polem, puste pole kasuje kwotę. Przywrócenie kopii zastępuje kwoty, scalanie dokłada brakujące miesiące. Testy: `ShiftSummary.test.tsx`, `backupRoundTrip.test.ts`.
- **Rodzaj zmiany spoza grafiku:** gdy bieżący grafik nie ma wybranego rodzaju, `ShiftsView` działa jak „Szczegóły”, a `useShiftPaint` niczego nie zapisuje. Test: `ShiftsView.test.tsx`.
- **Gdzie:** `src/components/shifts/ShiftSummary.tsx` (`PaySlipPanel`), `src/lib/shifts/yShifts.ts` (`setPaidGross`, `readPaidGross`), `src/lib/shifts/store.ts` (`setPaidGross`).
- **Testy:** `payslip.test.ts` (różnica, tolerancja, szacunek 0, czyszczenie), `yShifts.test.ts` („Wypłaty brutto w Yjs”: przejście między dwoma dokumentami).

### Grafik: import zmian z pliku .ics i .csv (G4.5 / E3)
- **Co robi:** w „Ustawienia grafiku” sekcja „Import zmian z pliku”. Przyjmuje **.ics** (każde zdarzenie to dzień z wybranym rodzajem zmiany) i **.csv** z karty czasu (rodzaj z kolumny „Zmiana”, odchylenie i notatka z tych samych kolumn). Najpierw podgląd: liczba dni i rozwijana lista „Podgląd dzień po dniu” z rodzajem i oznaczeniem pominiętych dni. Dopiero potem „Importuj”. „Cofnij” w tostcie przywraca dni sprzed importu.
- **Reguły:** dzień z już wpisaną zmianą i drugie zdarzenie tego samego dnia są pomijane (pokazane w podglądzie jako pominięte). Zdarzenia z przeszłości są importowane (`parseIcs(…, { keepPast: true })`). Cykliczne zdarzenia (RRULE) rozwijają się do wystąpień: DAILY, WEEKLY i MONTHLY z `INTERVAL`, `COUNT` i `UNTIL`. Miesiąc bez tego dnia (31 lutego) jest pomijany. Bez `COUNT` i `UNTIL` rozwijamy najwyżej 366 dni od dziś i 400 wystąpień. Dla CSV rodzaje muszą mieć nazwę dokładnie taką jak w eksporcie; nieznana nazwa to nieczytelny wiersz.
- **Dlaczego tak:** import CSV to odwrotność `buildTimesheetCsv`, więc plik z eksportu wraca do Grafiku bez ręcznego poprawiania. Limit 366 dni chroni przed zalaniem grafiku przy zdarzeniu bez końca; reszta zdarzeń rozwija się normalnie.
- **Gdzie:** `src/lib/shifts/icsShifts.ts` (`occurrenceKeys`, `finishPlan`, `planShiftsFromIcs`, `previewDayLabel`), `src/lib/shifts/csvShifts.ts` (`parseSemicolonCsv`, `planShiftsFromCsv`), `src/lib/icsImport.ts` (`IcsEvent.rrule`, opcja `keepPast`), `src/lib/shifts/store.ts` (`applyShiftImport`, przywracanie przez `restoreDays`), `src/components/shifts/ShiftsIcsImport.tsx`.
- **Testy:** `src/lib/shifts/icsShifts.test.ts` (rozwijanie RRULE, podgląd, zdarzenia bez daty), `src/lib/shifts/csvShifts.test.ts` (odwrotność eksportu, pominięte zajęte dni, nieznana nazwa, plik bez nagłówka), e2e `e2e/shifts-import.spec.ts` (CSV z podglądem i Cofnij; ICS z COUNT).
- **Nie zrobione:** brak importu odchyleń z kolumn „Od/Do” (godziny wynikają z rodzaju i odchylenia); brak wyboru rodzaju dla CSV (świadomie, rodzaj jest w pliku).

### Notatki: zakładki Edycja / Podgląd na telefonie (A3 / plan 1.1)
- **Co robi:** po włączeniu podglądu na telefonie (poniżej `sm`) edycja i podgląd są zakładkami, a nie dwiema kolumnami. Od `sm` wracają obok siebie. Z klawiatury: jeden przystanek Tab, strzałki w lewo i w prawo oraz Home i End zmieniają zakładkę, a fokus zostaje na zakładkach.
- **Gdzie:** `src/components/NotePreviewTabs.tsx` (`Tabs` z `ui/tabs.tsx`, `variant="plain"`, wygląd z `Button`), `src/components/NoteEditor.tsx` (`phoneTab`, `tabsId`, panele `role="tabpanel"`, klasy `max-sm:hidden`).
- **Jak działa:** same zakładki ładują się leniwie (`lazyPart`), bo `ui/tabs` przekroczyłoby budżet paczki startowej; do tego czasu stoi puste miejsce tej samej wysokości. Panele zostają w `NoteEditor` zamiast `TabsContent`, więc pole treści nie montuje się od nowa. Łączą je z zakładkami `id`, `aria-controls` i `aria-labelledby`.
- **Pułapki:** `NotePreviewTabs` zatrzymuje strzałki, Home i End, bo w kaflu te same klawisze przenoszą fokus po siatce notatek (`gridKeyboardNav.ts`, nasłuch na `window`). Role paneli są też na szerokim ekranie, gdzie pasek zakładek jest ukryty.
- **Testy:** `src/components/NoteEditor.tabs.test.tsx`.

### Tryb skupienia: zegar i pierścień (A3 / plan 4.5)
- **Co robi:** zegar liczy z `performance.now()`, więc w tle nie dryfuje. Pasek postępu zastąpiony cienkim pierścieniem SVG. Cyfry nie animują się co sekundę (wcześniej klucz animacji powodował „pulsowanie”).
- **Gdzie:** `src/components/FocusMode.tsx` (`endAtRef`, `leftRef`, pierścień `role="timer"`).
- **Ograniczenia:** w czasie pauzy zapisywana jest reszta; po przełączeniu trybu zegar startuje z pełnego czasu nowego trybu. Brak testu jednostkowego zegara; sprawdzenie w przeglądarce nie zrobione.

### Nie zrobione z Fali 4
- **B4:** pędzel „Własne godziny” i zapisany szablon tygodnia (G2.5, G4.6). Wymaga zmian w widoku tygodnia (`ShiftsView.tsx`), które wymagają osobnego przeglądu.

## Ustawienia — „Wyślij kopię” przez arkusz udostępniania (plan mobile C3 / 3.1, 2026-10-28)

### Co robi
- Na telefonie, który umie wysłać plik, w Ustawieniach → Kopia pojawia się przycisk **„Wyślij kopię”**. Otwiera arkusz udostępniania z plikiem `notki-kopia-RRRR-MM-DD-HHmm.json` (pełny backup, ten sam co „Pobierz”).

### Gdzie jest
- `src/lib/exportNotes.ts` — `shareFullBackup(confirm?)` zwraca `"shared" | "cancelled" | "unsupported"`.
- `src/components/settings/BackupSettings.tsx` — `canShareBackupFile()`, `shareNow()`, przycisk pod „Pobierz pełny backup teraz”.

### Jak działa i dlaczego
- Ta sama budowa kopii co przy zapisie (`buildFullBackupWithReport`) i to samo pytanie o pominięte załączniki (`confirm`).
- Przycisk widać tylko wtedy, gdy `navigator.canShare({ files })` działa. Na komputerze go nie ma, zamiast pokazywać przycisk, który nie zadziała.
- Anulowanie arkusza (`AbortError`) to zwykłe „anulowano”, bez komunikatu o błędzie.

### Ograniczenia i pułapki
- Duża kopia z załącznikami może przekroczyć limit pliku, który telefon przyjmie w arkuszu. Wtedy pojawia się komunikat o błędzie, a nie cichy brak akcji. Limit załączników jest taki sam jak przy pobieraniu.
- Kopia zawiera szyfrogram notatek prywatnych, nie ich treść, ale nadal zawiera dane. Wysyła ją tylko użytkownik, świadomym kliknięciem.

### Testy
- `tsc` czysto. Vitest: `src/components/debts`, `src/components/study`, `src/components/settings`, `src/lib/exportNotes`, `src/lib/debts` — 91 testów zielonych. Brak nowego testu dla `shareFullBackup` (wymaga atrapy `navigator.share`).

### Commit
- Patrz historia (`git log --oneline -1`), commit „Plan mobile fala 1: długi, ostrzeżenie egzaminu, wyślij kopię”.

## Powłoka: ekran startowy z animowanym „notki” (2026-10-30)

- **Co robi.** Po uruchomieniu zainstalowanej aplikacji (PWA) na ciemnym tle pisze się słowo „notki”, kreska po kresce jak długopisem, w gradiencie bursztyn → koral → róż z ikony „N”. Na końcu wskakuje kropka nad „i” i rysuje się cienkie podkreślenie. Ekran gaśnie, gdy notatki są wczytane. Zastępuje dawny łuk „G”.
- **Gdzie.** `index.html` (`#boot-splash`: style w `<head>`, SVG w `<body>`), `src/lib/bootSplash.ts` (`hideBootSplash`, `MIN_MS`).
- **Jak działa.** Czysty SVG i CSS w `index.html`, bez JS i bez czcionki: widać go, zanim wczyta się paczka. Każda kreska to osobna ścieżka z `pathLength="1"` i animacją `stroke-dashoffset`; kolejność i tempo ustawiają zmienne `--d` (opóźnienie) i `--t` (czas) w atrybucie `style`. Do startu kreska ma `opacity: 0`, bo zaokrąglony koniec kreski o zerowej długości rysuje kropkę. Kropka nad „i” to `circle` ze skalą od 0 i lekkim odbiciem. Poświata: `filter: drop-shadow` na całym SVG. Tło (`#15110e`) to `background_color` z manifestu, więc systemowy ekran startowy przechodzi w ten bez błysku.
- **Ograniczenia.** Widoczny tylko w trybie `standalone`/`fullscreen` albo z `?splash` w adresie (podgląd w przeglądarce). Najkrócej 1,45 s (300 ms przy ograniczonym ruchu), najdłużej 3 s. Przy `prefers-reduced-motion` słowo jest od razu narysowane. Systemowy ekran startowy Androida (ikona „N” z manifestu) jest poza aplikacją i zostaje.
- **Testy.** Brak testu automatycznego; sprawdzone zrzutami klatek w Playwright (`/?splash`).
- **Commit.** `00e477c` (2026-10-30).

## Powłoka: samouczek, przewodnik po Pracy i podpowiedzi w działach (2026-10-30, pytanie na start od 2026-12-26)

- **Co robi.** **Samouczek na start** (pierwsze uruchomienie oraz „Więcej → Samouczek” i panel boczny) ma dwie karty (krok 4.1): 1) „Do czego użyjesz NOTEK?” — „Notatki i przypomnienia”, „Praca na budowie” (z wyborem: Hydraulik, Elektryk, Obie) albo „Wszystko”. Wybór od razu chowa niepotrzebne działy, ustawia dolny pasek i branżę; 2) „Gotowe, pisz” — jak zapisać notatkę, gdzie są widoczne działy i przyciski „Zrób kopię” (`exportNow`; gdy kopia pominęłaby załączniki, otwiera Ustawienia → Kopia i dane) oraz „Połącz urządzenie” (Ustawienia → Sync). Styl wybiera się tylko w Ustawieniach → Wygląd. Na iPhonie w Safari przy pierwszym uruchomieniu wcześniej jest karta „Najpierw dodaj do ekranu” (krok 4.2). Opisy działów z dawnych kart są w jednorazowych podpowiedziach przy pierwszym wejściu: **Dziś** („Pierwszy raz w Dziś?”, nowa), **Grafik** („Pierwszy raz w Grafiku?” — paleta, stuknięcie dni, „Cykl”) i **przewodnik po Pracy** (5 kart: wpis, karta budowy, punkty, materiał, rozliczenie i raport; sam przy pierwszym wejściu, potem z „?” w nagłówku Dziennika). Po zamknięciu podpowiedź nie wraca. Każda karta ma ilustrację: kartkę w kratkę z rysunkiem kreślonym długopisem. Nawigacja: Dalej/Wstecz, kropki (stuknięcie = skok do karty), strzałki na klawiaturze, przesunięcie palcem w bok. Przy pierwszym uruchomieniu odpowiedź „Praca na budowie” zmienia ostatnią kartę na „Gotowe, dodaj budowę” (`WORK_READY_STEP`), a „Otwórz Pracę” przechodzi do Pracy (`onOpenWork`); „Pomiń” zostawia bieżący widok. Ta odpowiedź wyłącza też na Dziś kartę „Trening mózgu” (`applyPurpose`), a jej zmiana włącza ją z powrotem.
- **„Jak przełączać branże”** (2026-12-24): pięć kart (przycisk obok tytułu, nowa budowa, zmiana na karcie, dwie branże naraz, jedna branża). Otwiera się tylko na życzenie: z Ustawień → Ogólne → „Branże” i z ostatniej karty przewodnika po Pracy. Treść `TRADE_STEPS` w `src/lib/guides.ts`, okno `src/components/guide/TradeGuide.tsx`, sceny `toggles` i `trades` w `GuideArt.tsx`. Przewodnik po Pracy bierze słowa z bieżącej branży. Test: `e2e/electrician.spec.ts`.
- **Kiedy przewodnik Pracy (4.7).** Sam pokazuje się przy pierwszym wejściu, gdy jest już choć jedna budowa, a nie ma jeszcze własnego wpisu (wpisy przykładowej budowy się nie liczą; `WorkGuide` czeka na `yjsStore.ready()`); wcześniej karty opisywały pusty ekran. Z „?” i „Przewodnik” działa zawsze.
- **Gdzie.** `src/lib/guides.ts` (treść: `TOUR_STEPS`, `IOS_INSTALL_STEP`, `WORK_STEPS`; stan: `guideSeen`, `markGuideSeen`, `shouldAutoShow`, `openGuide`, klucze), `src/components/guide/GuideDialog.tsx` (wspólne okno), `GuideArt.tsx` (sceny SVG), `WorkGuide.tsx` (w `StudyView.tsx`), `ShiftsHint.tsx` (w `ShiftsView.tsx`), `TodayHint.tsx` (leniwie w `src/components/review/TodayCards.tsx`, nad kartami), `src/components/OnboardingTour.tsx` (samouczek na start), `src/lib/purpose.ts` (`PURPOSES`, `applyPurpose`, `purposeOf`, `whereTips`). Animacje `.guide-draw`, `.guide-pop`, `.guide-grow`, `.guide-slide` w `src/index.css`.
- **Jak działa.** Samouczek na start zapisuje `kaczy.tour.seen.v1` = „1” jak dawniej, więc kto go widział, nie zobaczy go znowu. Przewodniki działów i podpowiedzi zapisują się w `kaczy.guides.seen.v1` (`{ "work": 1, "today-hint": 1, "shifts-hint": 1 }`). Odpowiedź nie ma własnego klucza: `applyPurpose` zapisuje te same ustawienia co „Działy na pasku” (`hiddenViewsStore`, `bottomSlotStore`), a branża idzie do `tradePrefsStore`. `purposeOf` odczytuje odpowiedź z ukrytych działów; gdy ktoś ułożył je po swojemu, żadna nie jest zaznaczona. Ta sama odpowiedź drugi raz nic nie zmienia, więc ponowne otwarcie samouczka nie rusza ustawień. „Pomiń” zostawia wszystkie działy. Ilustracje to czysty SVG z animacją `stroke-dashoffset` (`pathLength="1"`), opóźnienia w zmiennej `--d`; `key` = id karty, więc rysunek startuje od nowa na każdej karcie. Kreski są przezroczyste do startu (zaokrąglony koniec o zerowej długości rysuje kropkę). Przy ograniczonym ruchu (systemowym albo `data-motion="reduced"`) rysunek jest od razu gotowy. Przewodnik po Pracy siedzi w chunku Pracy, nie w paczce startowej.
- **Ograniczenia.** Pod automatem testów (`navigator.webdriver`) przewodnik Pracy i podpowiedzi Dziś i Grafiku nie pokazują się same, bo zasłoniłyby ekran w setkach testów e2e; testy samouczka ustawiają `kaczy.guides.force` = „1”. Samouczek na start działa jak dawniej (testy ustawiają `kaczy.tour.seen.v1`). Właściciel, który widział stary samouczek, nowego sam nie zobaczy — otworzy go z „Więcej → Samouczek”; przewodnik po Pracy i podpowiedź Grafiku zobaczy przy następnym wejściu. Karta „Gotowe” jest najwyższa; test sprawdza, że „Zaczynamy” mieści się na ekranie 390×844 (przy 360×740 też, sprawdzone zrzutem). Najwyżej jedna podpowiedź naraz (`claimHintSlot`), więc „Pierwszy raz w Dziś?” czeka, gdy miejsce zajmuje inna.
- **Testy.** Vitest: `src/lib/purpose.test.ts`, `src/lib/guides.test.ts`, `src/components/OnboardingTour.test.tsx`. E2E: `e2e/guides.spec.ts` (wybór Pracy i Elektryka ustawia działy, pasek i branżę, axe, „Zaczynamy” w widoku, zapamiętane zamknięcie; karta na iPhonie; „Połącz urządzenie”; podpowiedzi Dziś, Grafiku i Pracy).
- **Commit.** `905a3ed` (2026-10-30); trzy karty i podpowiedź Dziś: zobacz commit Fazy 6 planu wyglądu (2026-12-15).

## Powłoka: iPhone — dodanie do ekranu przed notatkami (krok 4.2, 2026-12-26)

- **Co robi.** Safari może usunąć dane strony po tygodniu bez wizyty, a aplikacja z ekranu początkowego ma osobną pamięć. Dlatego nowa osoba na iPhonie widzi najpierw kartę „Najpierw dodaj do ekranu”. Kto ma już notatki w Safari, od pierwszej widzi baner „Nie strać notatek: dodaj do ekranu”, a w oknie z krokami najpierw przycisk „Zrób kopię”. Aplikacja otwarta z ekranu początkowego przy pierwszym starcie proponuje wczytanie kopii.
- **Gdzie jest.** `src/lib/guides.ts` (`IOS_INSTALL_STEP`), `src/components/OnboardingTour.tsx` (`steps`, `moveIn`), `src/components/InstallBanner.tsx`, `src/components/InstallAppButton.tsx`, `src/components/InstallHelpDialog.tsx` (`IosInstallSteps`, `install-ios-backup`; okno ładuje się po stuknięciu), `src/hooks/usePwaInstall.ts` (`isIos`).
- **Jak działa.** Na innych urządzeniach baner czeka trzy dni używania (`usedLongEnough`), na iPhonie wystarczy jedna notatka. iPad przedstawia się jak Mac, więc `isIos` rozpoznaje go po ekranie dotykowym.
- **Ograniczenia i pułapki.** Zachowanie pamięci Safari i przeniesienie kopii nie są sprawdzone na prawdziwym iPhonie. Baner zamknięty krzyżykiem nie wraca, a instalacja zostaje w „Więcej”.
- **Testy.** `InstallBanner.test.tsx`, `e2e/guides.spec.ts` (iPhone w Safari).
- **Commit.** zob. `git log` (kroki 4.1, 4.2), 2026-12-26.

## Powłoka — nazwa aplikacji w jednym miejscu (1.2, 2026-11-06)

- **Co robi.** Ustawienia zakładki do zapisu stron mówią o aplikacji jej obecną nazwą („Zapisz w NOTKI”), zamiast starej marki „G”. Tytuł sekcji to „Zakładka do zapisu stron” — bez nazwy, więc nie zestarzeje się przy kolejnej zmianie marki.
- **Gdzie.** `src/lib/appName.ts` (`APP_NAME`). Używają go: `ClipperSettings.tsx` (treść i przycisk), `overdueBadge.ts` (`BASE_TITLE`, tytuł karty), `passkey.ts` (nazwa strony w WebAuthn), `VaultSettings.tsx` (etykieta passkeya), `exportNotes.ts` (nagłówek eksportu HTML), etykiety `aria-label` logo w `AppSidebar.tsx`, `NotatnikWordmark.tsx`, `NotkiLogo.tsx`.
- **Ograniczenia.** Pliki statyczne (`index.html`, `public/manifest.webmanifest`) nie importują modułów — nazwę trzeba w nich zmienić ręcznie. Komentarze w kodzie wspominające dawne marki zostały.
- **Testy.** `src/lib/settingsIndex.test.ts` (tytuł sekcji nadal w kodzie), `e2e/clipper.spec.ts` („Zapisz w NOTKI”).

## Powłoka — karty Ustawień w palecie (plan 2.5, 2026-11-12)

- **Co robi:** paleta poleceń ma skróty prosto na kartę Ustawień: „Ustawienia: Wygląd”, „Ustawienia: Ogólne”, „Zrób kopię zapasową (Kopia i dane)”, „Połącz urządzenie (Sync)”. Znajdują się też po słowach kluczowych (np. „backup”, „parowanie”, „motyw”).
- **Gdzie:** `CommandPalette.tsx` (`SETTINGS_SHORTCUTS`, `requestSettingsTab` z `settingsDeepLink.ts`).
- **Ograniczenia:** „Zrób kopię” otwiera kartę kopii, nie zapisuje pliku od razu — zapis od razu pominąłby pytanie o pominięte załączniki (D3). „Zablokuj prywatne notatki” i „Do skrzynki” były już w palecie; „Styl”, „Krój”, „Jasność” jako osobne polecenia — bez zmian (styl jest).
- **Testy:** e2e `palette-settings-tabs.spec.ts`.

## Powłoka — cień nagłówka przy przewijaniu (plan 4.3, 2026-11-12)

- **Co robi:** po zjechaniu ze szczytu strony pod nagłówkiem pojawia się delikatny cień (narasta przez pierwsze 80 px przewijania).
- **Gdzie:** `src/index.css` (`.app-header::after`, `@keyframes header-shade`, `animation-timeline: scroll(root)`).
- **Ograniczenia:** bez wsparcia `animation-timeline` (Safari, Firefox) cienia nie ma — jak dotąd; zwężenie nagłówka i wjazd tytułu działu (reszta 4.3) — nie zrobione. Powłoka 4.1 (88 × `uppercase tracking-wider`) i 4.4 (arkusz „Więcej” jako siatka kafli z licznikami) okazały się zrobione wcześniej.
- **Testy:** sprawdzone w przeglądarce (krycie cienia 0 na szczycie, 1 po przewinięciu 400 px).

## Powłoka — wznowienie: ostatni dział, a po 4 h „Dziś” (Q3.4, decyzja QL-3, 2026-11-23)

Od 2026-12-07 to domyślny wybór „Ostatni” w „Otwieraj na” — opis decyzji startu niżej, w rozdziale „Otwieraj na”. Tu zostaje tylko zapis miejsca.

- **Gdzie jest:** `src/lib/resumeView.ts` (`readLastSeen`, `writeLastSeen`, `isRestorablePath`, `RESUME_TODAY_AFTER_MS`, klucz `kaczy.lastSeen.v1`), `src/hooks/useResumeView.ts` (podpięty w `pages/Index.tsx` obok `useLaunchIntents`).
- **Jak działa:** w zainstalowanej aplikacji przy schowaniu (`visibilitychange` → `hidden`, `pagehide`) zapis `{ at, path }` lokalnie (poza kopią). Nie zapisuje udostępniania (`/share`) ani jednorazowych akcji (`?new=`, `?szukaj=`, `?skrzynka=`, `?inbox=`, `?akcja=`) — wtedy zapisuje `/`. `navigate` idzie przez ref (2026-11-29: efekt zależał od `navigate`, które w React Router 7 zmienia tożsamość przy każdej zmianie adresu, więc każde stuknięcie „Notatki” w dolnym menu wyglądało jak zimny start). Przy powrocie hook pyta `resumePath` i nie przełącza, gdy otwarte jest okno (`role=dialog` z `data-state=open`) albo fokus jest w polu tekstowym.
- **Ograniczenia:** plan Q3.4 mówił o 8 h — właściciel wybrał 4 h. Pozycja przewijania w dziale nie jest przywracana.
- **Testy:** `src/lib/resumeView.test.ts`, `src/hooks/useResumeView.test.tsx` (montaż na „/” zostaje, powrót po 5 h do działu startowego), `e2e/resume-view.spec.ts`.

## Powłoka — linki `web+notatnik:` i adres notatki (Q3.7, 2026-11-25)

- **Co robi:** zainstalowana aplikacja otwiera linki `web+notatnik:` z tagu NFC, skrótu albo innej aplikacji. Obsługiwane linki:
  - `web+notatnik:notatka/<id>` otwiera notatkę od razu w edytorze (`useNoteNavigation.ts`; tak samo „Otwórz” w dymku i powiadomieniu). Wyjątek: adres z `?akcja=` tylko załatwia termin,
  - `web+notatnik:budowa/<id>` otwiera kartę budowy,
  - `web+notatnik:dzis` (także `kalendarz`, `grafik`, `dlugi`, `praca`, `skrzynka` i inne widoki) otwiera dział.
  
  W palecie poleceń przy otwartej notatce jest „Kopiuj adres notatki”. Kopiuje zwykły adres `https://…/notatka/<id>`, który działa też bez instalacji, np. do zapisania na tagu NFC albo jako zakładka. W powłoce Androida (APK) polecenia nie ma (`isNativeShell`): adres byłby `https://localhost/…` i poza aplikacją nic by nie otworzył.
- **Gdzie jest:** `src/lib/protocolLink.ts` (`protocolLinkPath`, `applyProtocolLink`, `PROTOCOL`); wywołanie w `src/main.tsx` przed `createRoot`; `protocol_handlers` w `public/manifest.webmanifest` (`/?link=%s`); `copyNoteAddress` w `src/lib/noteMarkdown.ts`; polecenie w `src/components/CommandPalette.tsx`.
- **Jak działa:** przeglądarka otwiera `/?link=<zakodowany link>`. `applyProtocolLink` zamienia go przez `history.replaceState`, bez nowego wpisu w historii, zanim router przeczyta adres. Dalej działa zwykła ścieżka `/notatka/:id` albo `/praca?budowa=`. Ochrona przed przekierowaniem na zewnątrz: z linku przechodzą tylko znane kształty. Identyfikator musi pasować do `[A-Za-z0-9_-]{1,100}`, a widok musi być z białej listy. Nieznany albo obcy link prowadzi na stronę główną.
- **Ograniczenia i pułapki:** protokół działa tylko w zainstalowanej aplikacji w przeglądarkach z `protocol_handlers` (Chrome/Edge na komputerze i Androidzie). Safari i Firefox go nie obsługują, wtedy zostaje adres `https://…/notatka/<id>`. Osoba w Długach nie ma jeszcze własnego adresu (plan wspominał o nim, ale widok Długów nie czyta parametru osoby). Identyfikatory notatek z innym alfabetem niż `[A-Za-z0-9_-]` nie przejdą przez protokół, choć przejdą przez `/notatka/`.
- **Testy:** `src/lib/protocolLink.test.ts` (kształty, obce linki, podmiana adresu), `src/lib/manifest.test.ts` (wpis w manifeście).
- **Commit:** `22550d6c` (protokół), `18edca1f` (polecenie w palecie), 2026-11-25.

## Ustawienia — słownik „kopia”, „styl”, „krój” i odmiana urządzeń (U1.2, U1.3, 2026-11-26)

- **Co robi:** w oknie Ustawień, przypomnieniach o kopii, „Koniec dnia” w Pracy i kaflu notatki prywatnej jest „kopia” zamiast „backup” (np. „Pobierz pełną kopię teraz”, „Przywróć z pliku kopii”, „Kopia automatyczna co 7 dni”), a w Wyglądzie „styl, krój tekstu” zamiast „skórka, czcionka”. Sync bez drugiego urządzenia: „wpisz na nim ten kod albo zeskanuj QR”. Liczba urządzeń odmienia się wspólnym `devicesPl` („5 urządzeń”).
- **Gdzie jest:** `src/components/settings/*`, `SyncSettings.tsx`, `OfflineQueuePanel.tsx`, `src/hooks/useBackupReminders.ts`, `src/components/study/EndDaySheet.tsx`, `src/components/vault/LockedNoteTile.tsx`, `src/lib/plural.ts` (`devicesPl`), `src/lib/settingsIndex.ts` (tytuł „Miejsce zapisu kopii”; słowo „backup” zostaje w `words`, żeby wyszukiwanie dalej je znajdowało).
- **Ograniczenia:** identyfikatory, klucze i nazwy plików (`backup`, `BackupSettings`) zostają — strażnik sprawdza tylko napisy ze spacją i tekst JSX.
- **Testy:** `src/test/settingsVocabulary.test.ts` (strażnik słownika), `src/lib/plural.test.ts` (`devicesPl`); e2e z nowymi nazwami przycisków: `restore-*.spec.ts`, `search-backup.spec.ts`, `images.spec.ts`, `private-notes.spec.ts`, `daily-snapshot.spec.ts`.
- **Commit:** `24275fca` (2026-11-26).

## Powłoka — okno „O aplikacji”: autor, wyróżniki i wszystkie funkcje (2026-11-26)

- **Co robi:** okno „O aplikacji” otwiera się z ikony „i” obok Ustawień w stopce paska bocznego, z wiersza „O aplikacji · wersja …” pod nią, a na telefonie z kafla „O aplikacji” obok „Ustawienia” w arkuszu „Więcej”. W oknie jest nazwa i wersja, podpis „Made by Grzegorz K.” z kreską pióra w kolorze akcentu i „Co wyróżnia NOTKI”, czyli osiem kafli: bez internetu i konta, synchronizacja bez cudzej chmury, Skarbiec, praca instalatora, grafik, który liczy, kopie, sieć wiedzy, wygląd. Pod kaflami są „Wszystkie funkcje”: działy w rozwijanych `<details>` z liczbą punktów, a na dole „Wersja i aktualizacja” (dawny panel 5.7).
- **Gdzie jest:** treść w `src/content/about.ts` (`AUTHOR_LINE`, `HIGHLIGHTS`, `FEATURE_GROUPS`); okno `src/components/about/AboutDialog.tsx` (ikony wyróżników w `ICONS`, panel wersji `AboutPanel` z `src/components/AboutPanel.tsx`); nasłuch `src/components/about/AboutHost.tsx`; sygnał `SIGNALS.about` (`kaczy:about`) w `src/lib/storage/names.ts`; wejścia w `AppSidebar.tsx` (`openAbout`) i `BottomNav.tsx` (`SheetTile`); `AboutHost` zamontowany w `src/pages/Index.tsx`.
- **Jak działa:** wejścia tylko wysyłają zdarzenie okna, jak Samouczek (`SIGNALS.tour`), więc pasek boczny i dolny pasek nie dostają nowych propsów. `AboutHost` jest mały i importowany wprost. Samo okno z treścią to osobny kawałek (`lazy`), ładowany przy pierwszym otwarciu, więc paczka startowa praktycznie nie rośnie. Dawne małe okno „O aplikacji” w `AppSidebar.tsx` zostało scalone z nowym, żeby nie było dwóch różnych okien o tej samej nazwie. Ustawienia → Kopia i dane → „O aplikacji” dalej pokazują sam `AboutPanel`.
- **Ograniczenia i pułapki:** `AboutHost` musi być **poza** `<Suspense>` z leniwymi sąsiadami. W jednym `Suspense` z `OnboardingTour` montował się dopiero po doładowaniu samouczka, a kliknięcie sprzed montażu przepadało (złapane w e2e). Leniwy sam host miał ten sam błąd. Spis funkcji jest pisany ręcznie, więc przy nowej funkcji trzeba dopisać ją w `content/about.ts` w jej dziale; źródłem są `opis.md` i `docs/opis/`. Na telefonie pasek boczny jest oknem z pułapką fokusu, dlatego `openAbout` najpierw go zamyka.
- **Testy:** `e2e/about.spec.ts`: ikona w stopce, wiersz z wersją (jedno okno, sekcja wersji), kafel w arkuszu „Więcej” na telefonie (`@mobile`), podpis autora, rozwinięcie działu, axe WCAG 2.2 AA, zamknięcie Escape.
- **Commit:** `27d5fc65`, 2026-11-26.

## Powłoka — rejestr poleceń palety (A3.4, 2026-11-26)

- **Co robi:** dla użytkownika nic się nie zmienia — paleta (Ctrl+K) ma te same grupy Kalendarz, Praca, Grafik i Akcje, z tymi samymi nazwami, słowami wyszukiwania, skrótami i warunkami. Zmiana jest pod spodem: te polecenia są teraz danymi w rejestrze, więc dział dopisuje polecenie bez edycji palety.
- **Gdzie jest:** `src/lib/commands/types.ts` (`Command`, `CommandSource`, `CommandContext`, `GoView`), `src/lib/commands/registry.ts` (`registerCommandSource`, `commandGroups`, `commandsWithShortcuts`, `resolveLabel`, `resolveShortcut`), `src/lib/commands/builtin.ts` (`registerBuiltinCommands` — dawne grupy z `CommandPalette.tsx`, w tym skróty do kart Ustawień z Powłoki 2.5). `CommandPalette.tsx` buduje `CommandContext` z propsów i rysuje `commandGroups(cmdCtx)`; element ma `data-command-id`.
- **Jak działa:** polecenie = `{ id, label (napis albo funkcja kontekstu), icon?, keywords?, shortcut?, hint?, when?, run(ctx) }`. Źródło ma nagłówek grupy, `order` i `mutedIcons`. Polecenia nie importują Reacta ani routera — wszystko, co robią z interfejsem, dostają w `CommandContext` (nawigacja, otwarcie okien, bieżący styl, stan skarbca). `registerCommandSource` odrzuca zduplikowane `id` i zwraca funkcję wycofania. `value` w cmdk to `etykieta + keywords`, więc wyszukiwanie działa jak wcześniej.
- **Ograniczenia i pułapki:** w palecie zostały grupy zależne od zapytania i stanu (wyniki notatek, klientów, budów, pytań, ustawień, dni grafiku, „Ta notatka”, „Ostatnie notatki”, „Ostatnio użyte”, filtry, lista stylów przy wpisanym tekście, nawigacja z ukrywaniem działów). Źródło spoza `builtin.ts` musi zostać zarejestrowane, zanim paleta się otworzy — najprościej w module importowanym przez `Index.tsx` albo przez samą paletę.
- **Testy:** `src/lib/commands/registry.test.ts` (kolejność grup, `when`, dopisanie i wycofanie źródła, duplikat, wywołanie kontekstu, skróty); e2e palety bez zmian: `palette-*.spec.ts`, `command-palette-study.spec.ts`, `clients.spec.ts`, `private-notes.spec.ts`, `inbox-quick.spec.ts`, `note-links.spec.ts`.
- **Commit:** `a37ffae6`, 2026-11-26.

## Ustawienia — „Sprawdź aktualizacje” i auto-aktualizacja (2026-11-26)

- **Co robi:** Ustawienia → Ogólne zaczynają się od bloku „Aktualizacje” (też w szybkim skoku i w wyszukiwarce Ustawień/palecie). Przycisk „Sprawdź aktualizacje” sprawdza nową wersję i, gdy jest, od razu ją instaluje — aplikacja się przeładowuje. Gdy wersja już czeka, przycisk mówi „Zainstaluj nową wersję”. Wynik w dymku: „Masz najnowszą wersję”, brak sieci albo „czeka na zapis ostatniej zmiany”. Pod spodem przełącznik **„Aktualizuj automatycznie”** (domyślnie włączony): nowa wersja instaluje się sama, gdy użytkownik wyjdzie z aplikacji albo przez minutę niczego nie dotyka i nie pisze, a sprawdzanie jest co 30 min (bez auto — co godzinę) i po powrocie do aplikacji. Dymek „Dostępna nowa wersja” przy auto mówi, kiedy wersja wejdzie sama, i ma „Odśwież teraz”.
- **Gdzie jest:** `src/lib/autoUpdate.ts` (`useAutoUpdate`, `getAutoUpdate`, `setAutoUpdate`, `shouldAutoApply`, `trackActivity`, `idleFor`, `AUTO_UPDATE_IDLE_MS`, `AUTO_UPDATE_CHECK_MS`); `src/lib/registerSW.ts` (`refreshToLatest`, w `watchForUpdates` — `tryAutoApply` przy zmianie widoczności i co 15 s; interwał sprawdzania); `src/components/settings/UpdateSettings.tsx`; wpis w `GeneralSettings.tsx` (`JUMP_GROUPS`) i `src/lib/settingsIndex.ts`; tekst dymku w `src/main.tsx`.
- **Dwie karty.** Karta, która włączyła nową wersję, przeładowuje się od razu. Pozostałe czekają (`mayReloadAfterSwap`), aż nie ma niezapisanych zmian, otwartego okna ani nagrywania, a użytkownik wyszedł albo od minuty nic nie robi. Do tego czasu mają dymek z „Odśwież teraz”; wraca on, gdy plik starej wersji już się nie wczyta (`vite:preloadError`). Test: `autoUpdate.test.ts` (sama reguła; przeładowania dwóch kart w przeglądarce nie sprawdza żaden test).
- **Jak działa:** podmiana wersji to przeładowanie strony, więc `shouldAutoApply` wymaga: auto włączone, wersja czeka, `hasUnsavedWork()` fałszywe, a do tego karta schowana albo ≥ 60 s bez `pointerdown`/`keydown`/`wheel`/`touchstart`/`input`. Wcześniej wersja podmieniała się sama tylko po schowaniu karty i to bez względu na ustawienie — teraz wyłączenie przełącznika wyłącza też to (zastąpiona `canApplyWaitingUpdate`). Ustawienie to klucz `kaczy.autoUpdate.v1` (`POWLOKA.autoUpdate`), zwykła preferencja w kopii (`BACKUP_KEYS` w `keys.ts`). Dawny panel „Wersja i aktualizacja” w oknie „O aplikacji” i w Kopia i dane zostaje.
- **Co jeszcze wstrzymuje samoczynną podmianę:** otwarte okno (`overlayDepth()`), wybór pliku lub aparat i nagrywanie (`holdAutoUpdate`, `updateHeld`). Każda blokada wygasa sama (plik 10 min, nagranie 3 min 10 s), a po zwolnieniu trzyma jeszcze 30 s. Ręcznego „Odśwież” to nie dotyczy. Druga karta (`controllerchange`) nadal przeładowuje od razu.
- **Brakujące `/assets/*`** daje 404 (`vercel.json`, `netlify.toml`), a pamięć `static-assets` przyjmuje tylko odpowiedzi 200 inne niż HTML. Testy: `autoUpdate.test.ts`, `securityHeaders.test.ts`.
- **Ograniczenia i pułapki:** bez service workera (tryb deweloperski, `?sw=off`, ramka) przycisku nie ma. W APK przycisk i przełącznik dotyczą nowego wydania, patrz „Android: informacja o nowej wersji”. Formularz wypełniony, ale niezapisany poza notatkami (np. pole w oknie) `hasUnsavedWork` nie widzi; dlatego przy otwartej karcie czekamy na minutę bezczynności, a nie podmieniamy od razu.
- **Testy:** `src/lib/registerSW.test.ts` (`shouldAutoApply`: schowana karta, minuta bezczynności, niezapisana praca, brak wersji, wyłączone auto), `src/lib/settingsIndex.test.ts` (tytuł „Aktualizacje” w kodzie), `e2e/settings-updates.spec.ts` (przycisk z prawdziwym workerem, przełącznik domyślnie włączony i zapamiętany).
- **Commit:** `b98886b8`, 2026-11-26.

## Powłoka — więcej poleceń w palecie: kopia, kroje, jasność, style (2.5, 2026-11-26)

- **Co robi:** w palecie (Ctrl+K) w „Akcjach” są „Zrób kopię teraz” (od razu pobiera albo zapisuje pełną kopię, jak przycisk w Ustawieniach) i — na telefonie, gdzie przeglądarka umie wysłać plik — „Wyślij kopię”. Skrót do karty kopii nazywa się teraz „Ustawienia: Kopia i dane” (wcześniej „Zrób kopię zapasową (Kopia i dane)” — mylił się z prawdziwą kopią). Po wpisaniu tekstu pojawiają się listy „Styl: …” (bez bieżącego, z „Cofnij”), „Krój: …” (bez bieżącego, zmiana od razu z dymkiem) i „Jasność: jasna / ciemna / jak w systemie”. Wcześniej z 2.5 były już karty Ustawień, „Połącz urządzenie”, „Zablokuj prywatne notatki” i „Do skrzynki…”.
- **Gdzie jest:** `src/lib/commands/builtin.ts` (polecenia `akcje.zrob-kopie`, `akcje.wyslij-kopie`, źródła „Styl” i „Krój i jasność”); `src/lib/backup/actions.ts` (`exportNow`, `shareNow`, `SkipConfirm` — wydzielone z `BackupSettings.tsx` bez zmian zachowania), `src/lib/backup/canShare.ts` (`canShareBackupFile`); w `CommandContext` doszły `hasQuery`, `font` i `setThemeMode`.
- **Jak działa:** kod kopii ładuje się dopiero po wybraniu polecenia (`import("@/lib/backup/actions")`), a warunek „Wyślij kopię” sprawdza malutki `canShare.ts`, więc paczka palety nie rośnie o kod kopii. Gdy kopia pominęłaby załączniki (D3), paleta nie decyduje za użytkownika: dymek „Kopia pominęłaby część załączników” i Ustawienia → Kopia i dane, gdzie jest pytanie z wyborem. Jasność idzie przez kontekst, bo `useTheme.ts` jest w warstwie hooks, a `lib` jej nie importuje (reguła warstw w eslint). Grupa „Styl” przeszła z palety do rejestru.
- **Ograniczenia:** listy stylów, krojów i jasności tylko po wpisaniu tekstu. Bieżąca jasność nie jest zaznaczona.
- **Testy:** `src/lib/commands/registry.test.ts` (pusta paleta bez list, listy bez bieżącego, jasność przez kontekst, „Wyślij kopię” zależne od `navigator.canShare`), `e2e/palette-settings-tabs.spec.ts` („Krój: Lexend” zapamiętany, „Zrób kopię teraz” pobiera `.json`); kopia z Ustawień bez zmian: `search-backup.spec.ts`, `restore-before-copy.spec.ts`, `images.spec.ts`, `private-notes.spec.ts`.
- **Commit:** `0c41849a`, 2026-11-26.

## Powłoka — ściąga skrótów z rejestru, z wyszukiwaniem (Q5.2, 2026-11-26)

- **Co robi:** okno „Skróty klawiszowe” (klawisz `?`, paleta, pasek boczny) ma pole „Szukaj skrótu lub polecenia”, które filtruje po nazwie, klawiszu i grupie, także bez polskich znaków („zrob kopie”). Pod grupami klawiszy są grupy „Paleta poleceń (Ctrl+K): Akcje / Praca / Kalendarz / Grafik” — wszystkie polecenia z rejestru, ze skrótem, jeśli go mają. Brak trafień: „Nic nie pasuje do „…”. Spróbuj innego słowa albo klawisza.”
- **Gdzie jest:** `src/components/ShortcutsDialog.tsx`; `cheatSheetGroups`, `staticLabel` w `src/lib/commands/registry.ts`; flaga `cheatSheet: false` w `CommandSource` (style i kroje nie trafiają do ściągi). `shortcut` polecenia to teraz funkcja `() => shortcutFor("…")` z `src/lib/shortcuts.ts` — dawne „Alt+K”, `modShortcut("N")`, „?” i „Alt+T” przy „Dziś” w nawigacji palety nie są już wpisane na sztywno.
- **Jak działa:** jedno źródło klawiszy to `SHORTCUT_GROUPS`; paleta, podpowiedzi (`HoverTip`) i ściąga czytają z niego. Lista poleceń w ściądze to te same dane co w palecie, bez warunków `when` (ściąga pokazuje całość). Szukanie przez `fold` z `src/lib/fold.ts`.
- **Ograniczenia:** polecenia z etykietą zależną od stanu (funkcja) nie trafiają do ściągi — dziś takich nie ma w grupach ściągi.
- **Testy:** `src/lib/commands/registry.test.ts` (każdy skrót polecenia rozwiązuje się z tabeli, konkretne wartości, grupy ściągi bez stylów i krojów), `src/lib/shortcuts.test.ts`, `e2e/shortcuts-sheet.spec.ts` (`?`, szukanie bez ogonków, brak trafień, axe).
- **Commit:** `a147713f`, 2026-11-26.

## Powłoka — prawy przycisk otwiera menu „⋯” (Q5.3, 2026-11-26)

- **Co robi:** prawy przycisk myszy (a na Androidzie przytrzymanie, które wysyła to samo zdarzenie) otwiera **to samo** menu „⋯” co przycisk: na wpisie dziennika budowy („Opcje wpisu”), na wierszu folderu, etykiety, filtra i widoku w pasku bocznym, a na kaflu notatki na komputerze rozwija „Więcej opcji”. Zwykłe menu przeglądarki zostaje w polach tekstowych, w edytorze, na linkach, przy zaznaczonym tekście i z wciśniętym Shiftem.
- **Gdzie jest:** `src/lib/contextMenu.ts` (`requestContextMenu`, `subscribeContextMenu`, `shouldOpenContextMenu`), `src/hooks/useContextMenu.ts` (`contextMenuTrigger(id)` dla wiersza, `useContextMenuTarget(id)` dla menu); podpięte w `study/JournalItem.tsx` + `JournalItemMenu.tsx` (`journal:<id>`), `sidebar/SidebarRow.tsx` (`menuId` w `SidebarRow` i `SidebarRowMenu`; `SidebarFolderItem`, `SidebarLabelItem`, `SidebarFilterItem`), `NoteCard.tsx` (`onContextMenu` → `setShowMore(true)`).
- **Jak działa:** „jeden opis akcji” to dosłownie jeden komponent: wiersz nie ma własnej listy pozycji, tylko otwiera istniejące menu przez id (menu Radix sterowane `open`), więc pozycje nie mogą się rozjechać. Menu kotwiczy się przy przycisku „⋯”, nie przy kursorze.
- **Przytrzymanie kafla na dotyku (decyzja właściciela 2026-11-26):** przytrzymanie (450 ms) otwiera arkusz akcji — to samo menu, co „⋯” na telefonie (`onLongPress` w `src/hooks/useCardGestures.ts`). W trybie zaznaczania przytrzymanie dalej przełącza zaznaczenie. Znacznik przytrzymania (`longPressed`) zeruje się przy każdym nowym dotyku — po arkuszu przeglądarka nie wysyła `click`, który by go zdjął, i następne stuknięcie w kafel było połykane (notatka się nie otwierała; naprawione 2026-11-27, test w `e2e/mobile.spec.ts` „po przytrzymaniu i zamknięciu menu”). Wejście w zaznaczanie: nowa pozycja „Zaznacz” w arkuszu (`onSelect` w `ActionSheet`, `NoteCardDialogs.tsx`). Wcześniej przytrzymanie od razu zaznaczało kafel.
- **Ograniczenia i pułapki:** iOS Safari nie wysyła `contextmenu` przy przytrzymaniu, więc tam przytrzymanie wiersza dziennika i paska nic nie otwiera. Menu przypomnień (`ReminderQuickActions`) i raportu nie dostały prawego przycisku — to przyciski, nie wiersze.
- **Testy:** `src/lib/contextMenu.test.ts` (wiersz, pole tekstowe, edytor, link, zaznaczenie, Shift, słuchacze), `e2e/context-menu.spec.ts` (wpis dziennika, folder, kafel, brak przejęcia w polu wyszukiwania), `e2e/journal-menu.spec.ts` (menu „⋯” bez zmian), `e2e/mobile.spec.ts` i `e2e/mobile-layout.spec.ts` (przytrzymanie → arkusz → „Zaznacz” → pasek zbiorczy; w `mobile-layout` puszczenie palca na uchwycie elementu, bo otwarty arkusz ukrywa tło przed lokatorem po roli).
- **Commit:** `5cccec88`, 2026-11-26.

## Powiadomienia — godziny ciszy (C1 planu powiadomień, 2026-12-04)

- **Co robi.** Ustawienia → Powiadomienia (Web Push w PWA, „Alarmy telefonu” w APK): przełącznik „Godziny ciszy” i dwie godziny (domyślnie 22:00–07:00). Przypomnienie wypadające w tym oknie przychodzi na jego koniec. O czasie zostają: alarm przed zmianą w Grafiku (ma budzić), koniec próby szczelności i koniec przerwy w treningu (liczniki uruchomione przez użytkownika).
- **Gdzie.** `src/lib/push/quiet.ts` (`QuietHours`, `cleanQuietHours`, `cleanTime`, `moveOutOfQuiet` — osobny lekki moduł, bo `prefs.ts` jest w paczce startowej, a import z `schedule.ts` dociągał do niej logikę Pracy: +15 KB gzip, budżet przekroczony do 2026-12-04); `src/lib/push/schedule.ts` (`QUIET_EXEMPT`, pole `quiet` w `PushInput`, przesunięcie w `buildPushSchedulePlan`); `src/lib/push/prefs.ts` (pole `quiet` w `PushPrefs`, `setQuietHours`, `DEFAULT_QUIET_HOURS`); `src/components/PushScheduleSync.tsx`; `src/components/settings/PushSettings.tsx` (`QuietHoursRow` w obu sekcjach).
- **Jak działa.** Ustawienie per urządzenie w `kaczy.push.v1` (`quiet: { from, to }`), czyszczone przy odczycie (`GG:MM`, różne od siebie). Przesunięcie robi wspólny plan, więc działa tak samo dla serwera push i alarmów telefonu. Okno może przechodzić przez północ: termin przed północą idzie na rano następnego dnia. Klucz terminu się nie zmienia — „już pokazane” i odhaczenie działają jak dotąd. Zmiana ustawienia wysyła plan od nowa. Otwarta karta też milczy w oknie ciszy: `showSystemNotification` sprawdza `silencedNow` (`src/lib/push/quiet.ts`, wspólna lista wyjątków `QUIET_EXEMPT`) i nie zapisuje „pokazane”, więc kopia z Web Push przychodzi na koniec ciszy; dymek w aplikacji zostaje.
- **Weekend (B2.12 planu końcowego, 2026-12-17).** Pod godzinami przełącznik „Inne godziny w weekend” (domyślnie do 09:00) z własnym oknem. Obowiązuje dla nocy, których koniec wypada w sobotę albo niedzielę (z piątku na sobotę i z soboty na niedzielę); noc z niedzieli na poniedziałek liczy się według zwykłego okna. Dane: `quiet.weekend: { from, to }` w `kaczy.push.v1` (`cleanQuietHours`, `moveOutOfQuiet` w `quiet.ts`); starsza wersja pole pomija i przy zapisie ustawień je gubi. Test: `src/lib/push/quiet.test.ts` („B2.12”).
- **Ograniczenia.** Bez wariantu „bez dźwięku”. Kilka przypomnień z nocy przychodzi naraz o końcu ciszy — w APK zwija je grupa z C3, w PWA — Chrome. Stałe przesuwanie problemów i dostaw z nocy na 7:00 (`outsideQuietHours`) działa niezależnie.
- **Testy.** `src/lib/push/schedule.test.ts` („godziny ciszy”), `e2e/push.spec.ts` („godziny ciszy: włączenie, zmiana godziny…”).
- **Termin, który minął w trakcie ciszy,** zostaje na liście do jej końca, także po odświeżeniu w nocy (`since` w `buildPushSchedulePlan`). Alarm przed zmianą (`a:`) i koniec zmiany (`s:`) pokazują się także przy otwartej aplikacji, bo strona nie ma dla nich własnego dymka (`public/sw-notifications.js`).
- **Commit.** Commit z 2026-12-04 „Powiadomienia: godziny ciszy (C1)”.

## Powiadomienia — poranne podsumowanie (C2 planu powiadomień, 2026-12-04)

- **Co robi.** Ustawienia → Powiadomienia (Web Push w PWA, „Alarmy telefonu” w APK): przełącznik „Poranne podsumowanie” i godzina (domyślnie 07:00). Rano przychodzi jedno powiadomienie z planem dnia, np. „Dziś: zmiana 06:00–14:00, 2 przypomnienia, serwis”; w treści godziny i tytuły przypomnień, serwis, dostawy i terminy usterek. Stuknięcie otwiera Dziś. Dzień bez niczego nie ma podsumowania.
- **Gdzie.** `src/lib/push/schedule.ts` (`foldIntoMorning`, `MORNING_FOLDED`, `cleanTime`, pole `morning` w `PushInput`); `src/lib/push/shown.ts` (`pushKey.morning` → `m:RRRR-MM-DD`); `src/lib/push/prefs.ts` (pole `morning` w `PushPrefs`, `setMorningSummary`, `DEFAULT_MORNING`); `src/components/PushScheduleSync.tsx`; `src/components/settings/PushSettings.tsx` (`MorningSummaryRow` w obu sekcjach).
- **Jak działa.** Podsumowanie liczy wspólny plan po filtrze kategorii i godzinach ciszy, więc mówi o tym, co naprawdę przyjdzie, i działa tak samo dla serwera push i alarmów telefonu. Zmiana pochodzi z Grafiku (tylko dni pracy). Przypomnienia notatek od godziny podsumowania do północy są wymienione, ale przychodzą też o swojej godzinie. Serwis, dostawa, termin usterki „dziś” i usterka dzień po terminie (z natury poranne) wchodzą do podsumowania i nie przychodzą osobno; serwis zaległy następnego dnia zostaje osobnym powiadomieniem. Godzina w oknie ciszy przesuwa się na koniec ciszy; jeśli wypada wtedy po północy, podsumowania tego dnia nie ma. Notatka prywatna występuje pod tytułem zastępczym („Przypomnienie z notatki prywatnej”). Ustawienie per urządzenie w `kaczy.push.v1` (`morning`), czyszczone przy odczycie.
- **Bez szczegółów** (2.8, 2026-12-30). Przełącznik „Podsumowanie bez szczegółów” (`morningPlain` w `kaczy.push.v1`) zostawia w tytule zmianę i liczby, a w treści „Plan dnia w zakładce Dziś.” — kanał „inne” jest widoczny na zablokowanym ekranie, więc tytuły notatek i nazwy budów były tam do przeczytania. Domyślnie wyłączone.
- **Ograniczenia.** Treść ma najwyżej 240 znaków (limit serwera) — przy wielu terminach ucina się wielokropkiem. W APK idzie na kanale „inne” (bez osobnej kategorii do wyciszenia). Podsumowanie nie ma przycisków.
- **Testy.** `src/lib/push/schedule.test.ts` („poranne podsumowanie”), `e2e/push.spec.ts` („poranne podsumowanie: włączenie, zmiana godziny…”).
- **Commit.** Commit z 2026-12-04 „Powiadomienia: poranne podsumowanie (C2)”.

## Telefon — niezawodność alarmów (A2 planu powiadomień, 2026-12-04)

- **Co robi.** W APK, w Ustawieniach → Powiadomienia → „Alarmy telefonu” (po włączeniu), jest lista trzech ustawień telefonu, od których zależy, czy alarm przyjdzie przy zamkniętej aplikacji: powiadomienia aplikacji, dokładne alarmy i oszczędzanie baterii. Każde ma znak „w porządku” albo „do poprawy”, a gdy coś jest nie tak — przycisk otwierający właściwy ekran telefonu („Włącz powiadomienia”, „Zezwól na alarmy”, „Wyłącz oszczędzanie”). Na telefonach Xiaomi, Samsung, Huawei/Honor, OPPO/realme/OnePlus i vivo pod listą jest wskazówka, gdzie wyłączyć usypianie aplikacji producenta, z przyciskiem „Ustawienia aplikacji”. Po powrocie z ustawień stan odświeża się sam.
- **Gdzie.** `android/app/src/main/java/pl/kaczy/notki/ReliabilityPlugin.java` (wtyczka `Reliability`: `status`, `open`), rejestracja w `MainActivity.java`, uprawnienie `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` w `AndroidManifest.xml`; `src/lib/reminders/reliability.ts` (`reliabilityChecks`, `vendorHint` — czyste funkcje); `src/lib/reminders/reliabilityNative.ts` (`readReliability`, `openReliability` — tylko w powłoce, ładowany dynamicznie); `src/components/settings/AlarmReliability.tsx`, wstawiony w `NativeAlarmSettings` (`PushSettings.tsx`) w miejsce dawnego ostrzeżenia o dokładnych alarmach.
- **Jak działa.** Wtyczka czyta `NotificationManager.areNotificationsEnabled()`, `PowerManager.isIgnoringBatteryOptimizations()` i `Build.MANUFACTURER`; dokładne alarmy sprawdza `LocalNotifications.checkExactNotificationSetting()` i otwiera `changeExactNotificationSetting()`. „Wyłącz oszczędzanie” wysyła `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` (systemowe okno z pytaniem); bez niego — lista `ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`. Powiadomienia: `ACTION_APP_NOTIFICATION_SETTINGS`, w razie braku — ekran aplikacji. Producent rozpoznawany wyrażeniem regularnym. Bez wtyczki Java (starsze APK) `readReliability` zwraca stan częściowy z wtyczki powiadomień — zgoda i dokładne alarmy, bez wiersza baterii — więc ostrzeżenie o dokładnych alarmach nie znika. Bez zapisu danych.
- **Ograniczenia.** Bezpośrednia prośba o zwolnienie z oszczędzania baterii jest dozwolona, bo APK jest rozprowadzany poza sklepem (decyzja N-2); w wersji do Google Play przycisk otwiera listę ustawień baterii. Ustawień producenta (autostart, „aplikacje uśpione”) nie da się odczytać przez API — stąd tylko wskazówka tekstowa; nazwy menu różnią się między wersjami systemu. Starsze APK bez wtyczki pokazują tylko dwa wiersze. Nie sprawdzone na telefonie (razem z A1).
- **Testy.** `src/lib/reminders/reliability.test.ts` (kolejność i stan kontroli, rozpoznanie producenta), `src/components/settings/AlarmReliability.test.tsx` (przyciski naprawy, wszystko w porządku, brak wtyczki). Kod Java skompilowany `gradlew :app:compileDebugJavaWithJavac`.
- **Commit.** Commit z 2026-12-04 „Telefon: niezawodność alarmów (A2)”.

## Powiadomienia — przycisk „Odłóż” z zapamiętanym czasem (C5 planu powiadomień, 2026-12-04)

- **Co robi.** Przycisk „Odłóż” w powiadomieniu przypomnienia (z otwartej karty, z Web Push i z alarmu telefonu) odkłada o 10 min, 1 h, do 18:00 albo do jutra 9:00 — o to, co użytkownik ostatnio wybrał przy odkładaniu w aplikacji („Jutro”, „+1 h”, menu „⋯”). Wybór widać i zmienia się w Ustawieniach → Ogólne → powiadomienia („Przycisk „Odłóż” w powiadomieniu”). Napis na przycisku mówi, na ile odkłada („Odłóż 1 h”). Domyślnie 10 min, jak dotąd.
- **Gdzie.** `src/lib/snoozeChoice.ts` (`SnoozeKind`, `SNOOZE_KINDS`, `SNOOZE_BUTTON_LABEL`, `SNOOZE_CHOICE_LABEL`, `cleanSnoozeKind` — lekki moduł dla paczki startowej); `src/lib/reminderActions.ts` (`snoozeAt`, `notificationSnoozeKind`, `SNOOZE_MESSAGE`); `src/lib/push/prefs.ts` (pole `snooze`, `setSnoozeChoice`); `src/lib/push/shown.ts` (`writeSnoozeLabel`); `src/components/ReminderQuickActions.tsx` (zapamiętanie wyboru); `src/components/useReminderNotifications.ts` (obsługa akcji i napis na powiadomieniu z karty); `public/sw-notifications.js` (`snoozeLabel`); `src/lib/reminders/nativeSink.ts` (`registerActions`), `nativePlan.ts` (napis w skrócie alarmu); `src/components/PushScheduleSync.tsx`; `src/components/settings/PushSettings.tsx` (`SnoozeChoiceRow`).
- **Jak działa.** Jeden przycisk z zapamiętanym czasem zamiast czterech: Chrome i Android pokazują najwyżej 2–3 przyciski, a „Gotowe” musi zostać. Identyfikator akcji to nadal `snooze10` (nazwa z czasów jednej opcji) — stare powiadomienia i linki `?akcja=snooze10` działają; strona w chwili akcji czyta `pushPrefs.snooze` i liczy termin (`snoozeAt`, `snoozeTarget` — w serii odkłada jedno wystąpienie). „Odłóż do 18:00” z powiadomienia odkłada zawsze do najbliższej 18:00 — dziś albo jutro (`notificationSnoozeAt`), bo napis jest wklejony do powiadomienia z góry; dymek mówi „Odłożono do …”. Worker nie widzi `localStorage`, więc napis dostaje z Cache Storage (`notki-push` / `/__push-snooze`; zapis przy zmianie wyboru i przy każdym montowaniu `PushScheduleSync`, więc po resecie albo przywróceniu kopii napis się wyrównuje). Wtyczka Androida wkleja przyciski do powiadomienia już przy planowaniu, dlatego napis wchodzi do skrótu alarmów z „Odłóż” — zmiana wyboru planuje je od nowa; przy napisie domyślnym skrót jest taki jak przed C5, więc aktualizacja niczego nie przeplanowuje.
- **Ograniczenia.** Napis na już zaplanowanym alarmie telefonu i na powiadomieniu wyświetlonym wcześniej odpowiada wyborowi z chwili planowania, ale akcja zawsze używa bieżącego wyboru. „Odłóż do…” z własną godziną nie zmienia zapamiętanego wyboru. Ustawienie per urządzenie.
- **Testy.** `src/lib/reminderActions.test.ts` („odłożenie z przycisku powiadomienia”), `src/components/ReminderQuickActions.test.tsx`, `src/lib/push/swNotifications.test.ts` („napis „Odłóż” z ustawienia”), `src/lib/push/schedule.limit.test.ts` („napis „Odłóż””), `e2e/push.spec.ts` („przycisk „Odłóż”…”).
- **Commit.** Commit z 2026-12-04 „Powiadomienia: przycisk „Odłóż” z zapamiętanym czasem (C5)”.

## Telefon — grupowanie alarmów przychodzących naraz (C3 planu powiadomień, 2026-12-04)

- **Co robi.** W APK kilka alarmów z jednej kategorii o tej samej chwili (najczęściej na koniec godzin ciszy albo kilka notatek na tę samą godzinę) przychodzi jako jedno zwijane powiadomienie: na wierzchu podsumowanie „Przypomnienia notatek: 3” z tytułami, pod nim pojedyncze przypomnienia z przyciskami „Odłóż” i „Gotowe”. Stuknięcie w podsumowanie otwiera Dziś.
- **Gdzie.** `src/lib/reminders/nativePlan.ts` (`withGroups`, `GROUP_NOUN`, pola `group` i `groupSummary` w `NativeAlarm`); `src/lib/reminders/nativeSink.ts` (`toNotification` przekazuje grupę wtyczce).
- **Jak działa.** `planNative` łączy alarmy po kanale (kategorii) i chwili. Paczka (co najmniej 2) dostaje grupę Androida `notki-<kategoria>` i dodatkowy alarm-podsumowanie o tej samej chwili (`g:<kategoria>:<chwila>`, `groupSummary`, ten sam kanał). Grupa wchodzi do skrótu członków paczki, więc zmiana składu paczki kasuje ją i planuje od nowa; alarmy spoza paczek mają skrót jak przed C3 i nie są ruszane. Pojedyncze alarmy zostają bez grupy, bo wtedy Android sam zwija 4 i więcej powiadomień aplikacji (alarm z grupą bez podsumowania by tego nie dostał). PWA bez zmian: `tag` w Web Notifications zastępuje poprzednie powiadomienie zamiast grupować (zginęłyby przypomnienia z przyciskami), a Chrome na Androidzie zwija powiadomienia jednej strony sam.
- **Ograniczenia.** Paczka to ta sama minuta — przypomnienia z 9:00 i 9:05 nie łączą się (zwija je ewentualnie system). Podsumowanie jest na kanale kategorii, więc może dać dodatkowy sygnał dźwiękowy (wtyczka nie pozwala ustawić `setGroupAlertBehavior`). Kolejność wystrzału podsumowania i członków przy tej samej chwili zależy od systemu. Nie sprawdzone na telefonie.
- **Testy.** `src/lib/push/schedule.limit.test.ts` („paczki w grupie”).
- **Commit.** Commit z 2026-12-04 „Alarmy telefonu: grupowanie przychodzących naraz (C3)”.

## Powiadomienia — historia w Ustawieniach (C4 planu powiadomień, 2026-12-04)

- **Co robi.** Ustawienia → Powiadomienia: zwijana „Historia powiadomień (N)” — ostatnie 50 na tym urządzeniu, najnowsze na górze: tytuł, godzina, co się stało („pokazane”, „otwarte”, „Gotowe”, „odłożone”, „Skończyłem”, „w zasobniku przy otwarciu”) i skąd („z aplikacji”, „Web Push”, „alarm telefonu”). Stuknięcie w wiersz zamyka Ustawienia i otwiera notatkę albo widok z powiadomienia. Przycisk „Wyczyść historię”.
- **Gdzie.** `src/lib/push/history.ts` (`NotifyLogEntry`, `cleanNotifyLog`, `appendNotifyLog`, `logNotify`, `readNotifyLog`, `clearNotifyLog`, `notifyEventOf`, etykiety); `public/sw-notifications.js` (`logNotify` przy pokazaniu Web Push i przy kliknięciu; `data.src`); `src/lib/systemNotification.ts` (pokazanie z karty, `data.src: "tab"`); `src/lib/reminders/nativeSink.ts` (akcje w `onAction`, `logTray` przy starcie); `src/components/settings/NotifyHistory.tsx`; `src/lib/settingsOpenPath.ts` i `src/components/SettingsDialog.tsx` (zamknięcie okna i przejście, jak w „Ostatnich akcjach”).
- **Jak działa.** Dziennik leży w Cache Storage `notki-push` / `/__push-log`, bo zapisuje do niego i strona, i service worker (worker nie widzi `localStorage`). Najwyżej 50 wpisów, czyszczonych przy odczycie (kształt, adres tylko w obrębie aplikacji, tytuł ≤ 120 znaków). Zapisujemy tytuł powiadomienia, nie treść — notatka prywatna ma w nim tylko „Przypomnienie z notatki prywatnej”. Próbne powiadomienie Web Push nie trafia do historii. Odczyt i zapis listy idą pod blokadą Web Locks `notki-push-log` (`PUSH_LOG_LOCK`, w stronie przez `withExclusiveLock` z `src/lib/tabLock.ts`, w workerze przez `self.navigator.locks`) — zapis strony, workera i kilku kart naraz nie gubi wpisów. Bez `navigator.locks` (stare WebView) zostaje kolejka w obrębie jednej karty. Przejście z historii idzie zdarzeniem `notki:settings-open-path`: Ustawienia się zamykają i wysyłają `open-url`, jak kliknięcie w powiadomienie przy otwartej karcie.
- **Ograniczenia.** APK: system nie mówi aplikacji, kiedy pokazał alarm, a lista dostarczonych nie ma godziny ani klucza — historia ma akcje (stuknięcie, przyciski) i powiadomienia zastane w zasobniku przy otwarciu (z chwilą otwarcia, raz na numer alarmu i tytuł). Alarm usunięty z zasobnika przed otwarciem aplikacji zostawia ślad tylko jako „przy zamkniętej aplikacji” z A7 (poza notatkami). Bez synchronizacji i poza kopią.
- **Testy.** `src/lib/push/history.test.ts`, `src/lib/push/swNotifications.test.ts` („historia powiadomień”; „wspólna blokada strony i workera” — zapis z obu stron naraz na spowolnionej pamięci, bez blokady gubi wpis), `e2e/push.spec.ts` („historia powiadomień…”).
- **Commit.** Commit z 2026-12-04 „Powiadomienia: historia w Ustawieniach (C4)”; blokada zapisu — 2026-12-05.

## Telefon — co przyszło przy zamkniętej aplikacji (A7 planu powiadomień, 2026-12-04)

- **Co robi.** W APK po otwarciu albo powrocie do aplikacji dymek mówi, które powiadomienia przyszły w międzyczasie i nie zostały obsłużone z samego powiadomienia: „Gdy aplikacja była zamknięta, przyszły 3 powiadomienia” i do 4 tytułów (przy większej liczbie — odesłanie do historii). Te same terminy trafiają do historii powiadomień (C4) jako „przy zamkniętej aplikacji”, z godziną terminu.
- **Gdzie.** `src/lib/reminders/missed.ts` (`planSnapshot`, `cleanSavedPlan`, `missedAlarms`, `missedMessage` — czyste); `src/lib/reminders/nativeSink.ts` (`readPlan`, `writePlan`, `markSeen`, `reportMissed`, `watchReturn`, zapis planu w `replaceNow`); klucz `DZIEN.alarmsPlan` w `src/lib/storage/names.ts`; zdarzenie `due` w `src/lib/push/history.ts`.
- **Jak działa.** Android nie mówi aplikacji, że pokazał alarm, a `getDeliveredNotifications` nie podaje godziny — więc APK zapamiętuje ostatni plan alarmów (`kaczy.alarms.plan.v1`, bez notatek, do 400). `savedAt` znaczy „do tej chwili aplikacja była na ekranie”: przesuwa go planowanie przy widocznej i już sprawdzonej aplikacji, schowanie aplikacji i samo sprawdzenie. Przy starcie (po wpisaniu powiadomień z zasobnika) i przy każdym powrocie `missedAlarms` bierze terminy między `savedAt` a teraz, bez tych, które użytkownik obsłużył z powiadomienia (wpis historii C4 ze stuknięciem albo przyciskiem dla tego samego klucza; stuknięcie w podsumowanie grupy C3 `g:<kategoria>:<chwila>` obsługuje wszystkie terminy z tej chwili). Planowanie przy schowanej albo jeszcze niesprawdzonej aplikacji dokleja minione, niesprawdzone terminy do nowego planu, żeby nie zginęły. Notatki pomijamy: zaległe terminy notatek strona pokazuje sama po otwarciu (`useReminderNotifications`), drugi dymek byłby powtórzeniem.
- **Ograniczenia.** Nie wiadomo, czy użytkownik widział powiadomienie i zamknął je bez stuknięcia — takie też jest na liście (lepiej powiedzieć raz za dużo niż przegapić). Alarm, którego system nie pokazał wcale (np. zabity przez oszczędzanie baterii), też wygląda jak „przyszło” — aplikacja tego nie rozróżni. Tylko APK; w PWA Web Push nie ma odpowiednika. Nie sprawdzone na telefonie.
- **Testy.** `src/lib/reminders/missed.test.ts` (plan, minione, obsłużone, czyszczenie, tekst), `src/lib/reminders/nativeSink.missed.test.ts` (przepływ: alarm przy otwartej aplikacji bez dymka, przy schowanej — dymek po powrocie, bez powtórki).
- **Commit.** Commit z 2026-12-04 „Telefon: co przyszło przy zamkniętej aplikacji (A7)”.

## Telefon — odpowiedź z pola powiadomienia: „Odłóż do…”, „Dopisz do Skrzynki” (A5 planu powiadomień, 2026-12-04)

- **Co robi.** W APK przypomnienie z notatki (jednorazowe) ma trzeci przycisk „Odłóż do…” z polem tekstowym: wpisane „piątek 8:00” albo „jutro 9:00” przesuwa termin, a niezrozumiały tekst zostawia go bez zmian z dymkiem „Nie rozumiem…” i przyciskiem „Otwórz”. Poranne podsumowanie (C2) ma pole „Dopisz do Skrzynki”: wpisany tekst staje się notatką w Skrzynce (pierwsza linia — tytuł), z „Cofnij” w dymku. W historii (C4) — „odłożone” albo „dopisane do Skrzynki”.
- **Gdzie.** `src/lib/notificationInput.ts` (`INBOX_ACTION`, `SNOOZE_AT_ACTION`, `dispatchNotificationInput`, `onNotificationInput`); `src/lib/reminders/nativeSink.ts` (`registerActions` z `input: true`, obsługa `inputValue` w `onAction`); `src/lib/reminders/nativePlan.ts` (rodzaj `capture` dla `m:`, `INPUT_ACTIONS`, `ACTIONS_REV` w skrócie); `src/pages/Index.tsx` (Skrzynka przez `captureToInbox`); `src/components/useReminderNotifications.ts` („Odłóż do…”: `parseNaturalDate`, `snoozeTarget`).
- **Jak działa.** Wtyczka `@capacitor/local-notifications` dodaje do przycisku `RemoteInput`; po wysłaniu otwiera aplikację i oddaje `inputValue`. `nativeSink` wysyła zdarzenie okna `notki:notification-input` (tekst ≤ 2000 znaków; bez zapisanego słuchacza odpowiedź czeka w kolejce `notificationInput.ts`, a „Odłóż do…” dla notatki jeszcze niewczytanej — w `pendingInputRef`, bo przy zimnym starcie z powiadomienia widok i dane przychodzą później), a wykonują je te same ścieżki co w aplikacji: `captureToInbox` (jak Enter w polu Skrzynki) i `snoozeTarget` (jak okno „Odłóż do…” na kaflu — w serii odkłada jedno wystąpienie). Przyciski wkleja się do alarmu przy planowaniu, więc znacznik `ACTIONS_REV` w skrócie alarmów z polem tekstowym raz planuje je od nowa po aktualizacji.
- **Ograniczenia.** Wtyczka otwiera aplikację przy każdym przycisku (także przy „Gotowe”) — obsługa całkiem bez otwierania wymagałaby własnego odbiornika w Javie. Przypomnienia z serii mają nadal tylko „Gotowe” (Android pokazuje najwyżej 3 przyciski). PWA bez zmian — Chrome nie ma pola odpowiedzi w powiadomieniach. Nie sprawdzone na telefonie.
- **Testy.** `src/lib/notificationInput.test.ts`, `src/lib/reminders/nativeSink.input.test.ts` (rejestracja przycisków, tekst z pola → zdarzenie), `src/lib/push/schedule.limit.test.ts` („przyciski z polem tekstowym”), `e2e/notification-action.spec.ts` („Odłóż do…”, „Dopisz do Skrzynki”).
- **Commit.** Commit z 2026-12-04 „Telefon: odpowiedź z pola powiadomienia (A5)”.

## Telefon — pilne jak budzik (A6 planu powiadomień, 2026-12-04)

- **Co robi.** W APK, w sekcji „Alarmy telefonu” (po włączeniu), przełącznik „Pilne jak budzik” (domyślnie wyłączony). Gdy jest włączony, alarm przed zmianą w Grafiku i przypomnienia notatek z wysokim priorytetem przychodzą na kanale „Pilne — jak budzik”: dźwięk budzika z głośnością budzika (gra też przy wyciszonym dzwonku), dłuższa wibracja, wysoka ważność (dymek na górze ekranu).
- **Gdzie.** `android/app/src/main/java/pl/kaczy/notki/ReliabilityPlugin.java` (`alarmChannel`); `src/lib/reminders/reliabilityNative.ts` (`Reliability`); `src/lib/push/schedule.ts` (pole `urgent` w `PushItem`, `priority` w `PushNote`; pilne: `a:` i notatki `priority: "high"`, bez zapowiedzi); `src/lib/reminders/nativePlan.ts` (`CHANNEL_URGENT`, parametr `urgentOn` w `planNative`); `src/lib/reminders/nativeSink.ts` (`ensureUrgentChannel`); `src/lib/reminders/sink.ts` (pole `urgent` w `kaczy.alarms.v1`); `src/components/PushScheduleSync.tsx`; `src/components/settings/PushSettings.tsx`.
- **Jak działa.** Wtyczka local-notifications tworzy kanały tylko z dźwiękiem powiadomienia albo z pliku w zasobach, więc kanał `notki-pilne` tworzy nasza wtyczka Java (`USAGE_ALARM`, `RingtoneManager.TYPE_ALARM`, `IMPORTANCE_HIGH`), a alarmy wtyczki trafiają na niego po `channelId`. Kanał wchodzi do skrótu tylko pilnych alarmów, więc przełączenie przeplanowuje tylko je. Bez wtyczki Java (starsze APK) pilne idą kanałem kategorii — alarm na nieistniejącym kanale by nie przyszedł. Web Push pole `urgent` pomija (serwer i szyfrowany format go nie przenoszą).
- **Ograniczenia.** Bez pełnoekranowego powiadomienia (`USE_FULL_SCREEN_INTENT`): wtyczka nie ustawia `setFullScreenIntent`, a własne planowanie alarmów w Javie to osobna, duża zmiana. Dźwięk gra raz (bez powtarzania do wyłączenia). Ustawień kanału nie da się zmienić z kodu po pierwszym utworzeniu — tylko w ustawieniach systemu. Pilne notatki podlegają godzinom ciszy (C1) jak inne; o czasie przychodzi alarm przed zmianą. W trybie „Nie przeszkadzać” gra tylko, jeśli system przepuszcza alarmy. Nie sprawdzone na telefonie.
- **Testy.** `src/lib/push/schedule.test.ts` („pilne terminy”, alarm przed zmianą z `urgent`), `src/lib/push/schedule.limit.test.ts` („pilne jak budzik”). Kod Java skompilowany `gradlew :app:compileDebugJavaWithJavac`.
- **Commit.** Commit z 2026-12-04 „Telefon: pilne jak budzik (A6)”.

## Ustawienia — poprawki z przejścia po ekranach na 390 px (2026-12-06)

**Co robi.** Przejście Ustawień w emulacji telefonu (Wygląd, Ogólne, Kopia i dane, Sync) i poprawki tego, co przeszkadzało:
- **Nagłówek okna uciekał.** Skok do podsekcji („Zaawansowane”, „Układ”…, też w „Ogólne” i skok z linku do sekcji) przez `scrollIntoView` przewijał nie tylko listę, ale i samo okno (`overflow: hidden` da się przewinąć z kodu). Nagłówek „Ustawienia” znikał, a na dole zostawał pusty pas. Teraz skoki używają `scrollToStartWithin` (`src/lib/scrollBehavior.ts`), który przewija tylko najbliższy przewijany kontener i uwzględnia `scroll-margin-top`. Okno ma `overflow-clip` zamiast `overflow-hidden`, więc nie przewinie go też fokus (Tab do pola niżej).
- **Cennik robocizny.** Trzy pola w jednym rzędzie miały po 92 px i obcinały podpowiedzi („Np. WC p”, „Cena (z”). Na telefonie nazwa jest na całą szerokość, cena i rodzaj punktu pod nią; od `sm` trzy kolumny. Pola dostały nazwy („Nazwa pozycji cennika”, „Cena w zł”, „Rodzaj punktu”) — wcześniej miały tylko podpowiedź (`PricingManager.tsx`).
- **„Aplikacja działa źle? Pobierz pliki od nowa”.** Przycisk z `whitespace-nowrap` wystawał 9 px poza „Kopia i dane”, co dawało poziomy pasek przewijania. Teraz napis się zawija (`AboutPanel.tsx`).

**Gdzie jest.** `src/lib/scrollBehavior.ts` (`scrollToStartWithin`), `src/components/SettingsDialog.tsx`, `src/components/settings/AppearanceSettings.tsx` i `GeneralSettings.tsx` (`jumpTo`), `src/components/settings/PricingManager.tsx`, `src/components/AboutPanel.tsx`.

**Ograniczenia i pułapki.**
- „Co nowego” (`src/content/changelog.ts`) stało na 2026.10.26. Na prośbę właściciela dopisany wpis `2026.12.06` (pięć punktów: Praca ×2, powiadomienia, pliki w notatkach prywatnych, nowe style) i podbite `APP_VERSION`. `e2e/whats-new.spec.ts` czyta numer z `APP_VERSION`, więc kolejne wydanie nie wymaga zmiany testu. Dymek „Co nowego” ma opis z `whitespace-pre-line` (`useWhatsNew.ts`, `classNames.description`): punkty łączone `
` sklejały się w jeden akapit.
- Przyczyna, dla której korzeń okna ma `scrollHeight` większe od wysokości, nie została znaleziona; `overflow-clip` usuwa skutek.

**Testy.** `src/lib/scrollBehavior.test.ts`; `e2e/settings-a11y.spec.ts` (nowy: axe w czterech zakładkach na 390 px); e2e `settings*`, `appearance*`, `about`, `payment-reminder` (cennik po podpowiedziach), `sync-code`, a11y Ustawień.

**Commit.** `0f232639`, 2026-12-06.

## Powłoka — „Otwieraj na”: jedna decyzja startu (D-1 / W0.2 planu „Praca w pracy” + QL-3)

**Co robi.** Ustawienia → Wygląd → Układ → „Otwieraj na”: Notatki, Dziś, Praca albo Ostatni (domyślnie). Otwarcie aplikacji z ikony prowadzi do wybranego działu, a powrót do schowanej zainstalowanej aplikacji po co najmniej 4 h — też do niego. „Ostatni” w zainstalowanej aplikacji (PWA `standalone` albo powłoka Androida) wraca do miejsca, w którym skończyłeś, a po 4 h przerwy zaczyna od „Dziś” (decyzja QL-3); w zwykłej karcie przeglądarki goły `/` to Notatki. Linki, skróty PWA, powiadomienia i przeładowanie karty zostają tam, dokąd prowadzą.

**Gdzie jest.** `src/lib/startView.ts` (`startViewStore`, `launchPath`, `resumePath`, `applyStartView`, `isInstalledApp`), wywołanie `applyStartView` w `src/main.tsx` zaraz po `applyProtocolLink`, powrót z tła w `src/hooks/useResumeView.ts`, zapis ostatniego miejsca w `src/lib/resumeView.ts`, wybór w `src/components/settings/AppearanceSettings.tsx` i przełącznik „Otwieraj aplikację w Pracy” w karcie W0.1.

**Jak działa.** Zimny start rozstrzyga wyłącznie `applyStartView` — przed routerem, więc Notatki nie migają przed Pracą. Przepisuje adres przez `history.replaceState` (bez wpisu w historii) tylko wtedy, gdy adres to goły `/` bez parametrów i to pierwsze wejście w sesji — znacznik `kaczy.startView.session` w `sessionStorage`. Nowe uruchomienie PWA to nowa sesja; przeładowanie karty i powrót do `/` w trakcie pracy niczego nie przenoszą. Nowa karta otwarta z linku w aplikacji (np. środkowy przycisk na „Notatki”) też ma pusty znacznik, więc `applyStartView` pomija ją, gdy `document.referrer` ma ten sam origin. „Ostatni” czyta `kaczy.lastSeen.v1` (ścieżka z zapytaniem, np. `/praca?budowa=x`). Ukryty dział (`hiddenViews`) albo nieznana wartość — zostają Notatki.

Do 2026-12-07 start miał dwie ścieżki: `applyStartView` (D-1) i zimny start w `useResumeView` (QL-3). Przy domyślnych „Notatkach” zainstalowana aplikacja i tak otwierała ostatni dział, „Ostatni” czytał osobny zapis (`kaczy.viewMemory.v1:lastView`), a po 4 h powrót zawsze szedł na „Dziś”, nawet przy wybranej Pracy. Właściciel wybrał: „Ostatni” = QL-3 i to domyślne, wybrany dział wygrywa także po przerwie.

**Dane.** Klucz `kaczy.startView.v1` (na tym urządzeniu, poza kopią) — domyślna wartość zmieniona z `notes` na `last`; zapisane wybory zostają. `kaczy.viewMemory.v1:lastView` nie jest już pisany ani czytany (stara wartość zostaje w pamięci bez skutku). `kaczy.startView.session` w `sessionStorage`. Bez zmian dokumentu Yjs.

**Ograniczenia.** „Ostatni” w karcie przeglądarki nie działa (adres wybiera użytkownik). Kto wybrał Notatki, dostaje Notatki także po 4 h przerwy.

**Testy.** `src/lib/startView.test.ts` (wybór, „Ostatni” w aplikacji i w karcie, powrót po 4 h, wartość domyślna), `e2e/start-view.spec.ts`, `e2e/resume-view.spec.ts` (w tym Praca wygrywa z ostatnim działem i z „Dziś”).

**Commit.** `fc8cc91e`, 2026-12-06; scalenie z QL-3 — `92bda1c2`, 2026-12-07.

## Powiadomienia — testy planu alarmów i godzin ciszy (C6 planu powiadomień, 2026-12-09)

- **Co.** Brakujące testy części C planu powiadomień. Bez zmian dla użytkownika.
- **Gdzie.** `src/lib/reminders/nativePlan.test.ts` — stałe numery i skróty niezależnie od kolejności, różnica z alarmami w systemie (zostaje / kasowany / nowy), podwójny numer w systemie, pomijanie przeszłości, przyciski (`note-snooze`, `note`, `shift-end`, `capture`), kanał z kategorii, „inne” i budzik przy „Pilne jak budzik”, strażnik serii (doba przed końcem 60 dni, pełna godzina, stały w kolejnym przebiegu). `src/lib/push/quiet.test.ts` — `silencedNow` (okno przez północ, wyjątki `QUIET_EXEMPT`), `cleanTime`, `minutesOf`.
- **Już było:** grupowanie i limit listy w `src/lib/push/schedule.limit.test.ts`, przesuwanie przez ciszę w `schedule.test.ts`, podsumowanie poranne w `summary.test.ts`, Ustawienia (cisza, podsumowanie, „Odłóż”) w `e2e/push.spec.ts`.
- **Commit.** `66a803b3` (2026-12-09).

## „O aplikacji” — „Co nowego” i wcześniejsze wydania (2026-12-24)

- **Co robi.** Okno „O aplikacji” pokazuje na górze nowości od ostatniego wydania, dalej wszystkie funkcje i wcześniejsze wydania.
- **Gdzie jest.** `src/content/about.ts` (`NEWS`, `FEATURE_GROUPS`), `src/content/changelog.ts` (`CHANGELOG`), `src/components/about/AboutDialog.tsx` (`FoldedGroups`).
- **Jak działa.** Każda zmiana widoczna dla użytkownika dostaje zdanie w `NEWS` w tym samym zadaniu (reguła w `CLAUDE.md`). Dymek po aktualizacji nadal czyta `CHANGELOG` i zmienia się tylko przy wydaniu. Przy wydaniu `NEWS.since` znika, a lista zostaje pod nagłówkiem „Co nowego w wersji …”; bieżące wydanie nie powtarza się wtedy we „Wcześniejszych wydaniach” (`EARLIER`). Pierwsza nowość po wydaniu zaczyna nową listę z `since` = dzień tego wydania, czego pilnuje `about.test.ts`.
- **Testy.** `src/content/about.test.ts`, `e2e/about.spec.ts`.
- **Commit.** `19f49749` (2026-12-24).

## Znacznik „Zapisano” w nagłówku i krzyżyk dymku (Etap 1, 2026-12-24)

- **Co robi.** „Zapisano” pojawia się w stałym miejscu nagłówka (na telefonie sam ptaszek), a nie na treści. Pigułka na dole zostaje dla błędu zapisu i pracy offline. Krzyżyk dymku siedzi w jego prawym górnym rogu. Plakietka w koszu mówi krótko „29 dni”.
- **Gdzie jest.** `src/components/OfflineStatus.tsx` (portal do `#save-slot` w `AppHeader.tsx`), `src/components/ui/sonner.tsx`, `src/lib/trashCountdownLabels.ts` (`trashCountdownShort`).
- **Ograniczenia i pułapki.** Gdy nagłówek jest schowany albo zasłonięty oknem, ptaszka nie widać; czytnik ekranu nadal słyszy „Stan zapisu: Zapisano”.
- **Testy.** `e2e/editor-cm.spec.ts`, `src/hooks/useTrashCountdown.test.ts`.
- **Commit.** `19f49749` (2026-12-24).

## Telefon: stały „+”, baner instalacji i puste ekrany (Etap 2, 2026-12-24)

- **Co robi:** dolny pasek ma zawsze pięć pozycji, więc „+” nie zmienia miejsca; szukanie jest pod lupą w nagłówku i w „Więcej”. Zachęta do instalacji to jeden wiersz, pokazywany po trzech dniach używania (na iPhonie od pierwszej notatki). Pole szukania mówi, co przeszukuje („Szukaj terminów…”). Puste widoki z listą, Długi, Praca (zakładka Budowa) i Ćwiczenia (Odżywki) mieszczą się z przyciskami nad dolnym paskiem przy 390×664. W Grafiku bez żadnego wpisu główną akcją na telefonie jest wypełniony „Cykl” w palecie nad siatką. Zakładki Ustawień mają na telefonie równe odstępy między nazwami.
- **Gdzie jest:** `BottomNav.tsx`, `InstallBanner.tsx`, `InstallAppButton.tsx` (`compact`), `src/lib/installPrompt.ts` (`usedLongEnough`), `SearchBar.tsx` (`SCOPE`), `EmptyState.tsx`, `reminders/RemindersView.tsx`, `study/SiteHome.tsx`, `cwiczenia/CwiczeniaView.tsx` (`EmptyList`), `shifts/ShiftsView.tsx` (`patternInPalette`), `shifts/EmptyShifts.tsx`, `shifts/BrushBar.tsx` (`patternPrimary`), `SettingsDialog.tsx` (`TAB`).
- **Jak działa:** dni używania to różne dni sprzed dzisiaj, w których powstała albo zmieniła się notatka, bez nowego klucza w pamięci. Zakres szukania wynika z adresu, więc pole w nagłówku i w treści mówi to samo. Skrót „/” znajduje pole po atrybucie `data-notes-search`, a nie po podpowiedzi. Terminy mają jeden przycisk „Nowy termin”, w główce działu.
  - *Praca i Ćwiczenia:* poniżej `sm` pusty stan jest bez rysunku i z mniejszym odstępem. Opis w Pracy jest krótszy na każdym ekranie.
  - *Grafik:* pusty stan zostaje na telefonie pod siatką, bo nad nią przesunąłby ją za próg 420 px (`layout-fold.spec.ts`), a po pierwszej zmianie siatka podjechałaby pod palcem. Dlatego `patternInPalette` (telefon, zero wpisów w grafiku) zdejmuje z niego „Nałóż cykl” i wypełnia „Cykl” w palecie. Rozmiar przycisku się nie zmienia, więc nic się nie przesuwa. „Szablon tygodnia” zostaje.
  - *Grafik, pierwsze wejście:* podpowiedź „Pierwszy raz w Grafiku?” (`guide/ShiftsHint.tsx`) ma dwa krótkie zdania, bo dłuższa spychała „Cykl” pod pasek.
  - *Dziś:* nad pustą listą stoją karty dnia, więc na telefonie lista ma sam napis, bez rysunku (poniżej `sm`) i bez „Nowa notatka” (poniżej `md`). Zapisuje „+” i „Notatka dnia”.
  - *Zakładki Ustawień:* kolumny `repeat(4, auto)` z `justify-stretch` zamiast czterech równych. W równych „Kopia i dane” była szersza niż jej pole i stykała się z wybraną zakładką. Wspólny `ui/tabs.tsx` bez zmian.
- **Ograniczenia:** dzień samego przeglądania nie liczy się do baneru, a notatki z importu liczą się od razu. Pomiary dotyczą domyślnego tekstu na dotyku (112,5 %); przy większym puste stany mogą wyjść pod pasek.
- **Testy:** `InstallBanner.test.tsx`, `installPrompt.test.ts`, `SearchBar.test.tsx`, `EmptyState.test.tsx`, `shifts/EmptyShifts.test.tsx`, `e2e/search-phone.spec.ts`, `e2e/empty-states-qol.spec.ts` (każdy dział przy 390×664, siatka Grafiku nieruchoma po pierwszej zmianie), `e2e/guides.spec.ts` (podpowiedź Grafiku nad paskiem), `e2e/settings-a11y.spec.ts` (odstępy zakładek przy 390 i 360 px), `e2e/reminders-phase2.spec.ts`.
- **Commit:** `19f49749`, 2026-12-24; Praca, Ćwiczenia, Dziś, Grafik i zakładki Ustawień — `d848c926`, 2026-12-24.

## Leniwe części przy słabym zasięgu (2026-12-24)

- **Co robi.** Gdy jakiś plik aplikacji się nie pobierze (pierwsze otwarcie albo aktualizacja przy słabym zasięgu), reszta działa dalej. Dodatek po prostu się nie pokazuje, okno i narzędzie mówią o tym w dymku „Nie wczytała się ta część aplikacji”, a treść notatki widać jako zwykły tekst. Wcześniej brak jednego dodatku w tle, np. „Jesteś przy budowie”, zamieniał całą aplikację w ekran „Nie wczytała się część aplikacji”.
- **Gdzie.** `src/lib/lazyOptional.ts` (`lazyOptional`, `lazyPart`); `src/pages/indexViews.ts` (dodatki w tle i okna), `src/pages/Index.tsx` (Terminy w `ViewErrorBoundary`), `src/components/MarkdownRenderer.tsx` (`RawText`) i leniwe części w `src/components/*.tsx`.
- **Jak działa.** `React.lazy` rzuca błąd pobrania do najbliższej granicy błędu, a poza widokami jest nią cała aplikacja. `lazyOptional` zamienia nieudane pobranie w pusty komponent, a `lazyPart` w komponent, który pokazuje dymek. Widoki (Kalendarz, Praca, Terminy…) mają własny `ViewErrorBoundary` z przyciskiem „Odśwież stronę”.
- **Ograniczenia i pułapki.** React pamięta wynik pobrania, więc część wraca dopiero po odświeżeniu strony; dymek o tym mówi. Dymek ma stały identyfikator, więc kilka braków naraz daje jeden. Nowa leniwa część w `src/pages` albo bezpośrednio w `src/components` musi użyć jednej z tych funkcji.
- **Testy.** `src/test/lazyParts.test.ts` (strażnik: zwykłe `lazy` tylko w widokach z osłoną), `src/lib/lazyOptional.test.tsx`; e2e `e2e/lazy-parts.spec.ts` (zablokowane pliki dodatków i Ustawień).
- **Commit.** `87d7d8bf` (2026-12-24).

## „O aplikacji” — prywatność i „Zgłoś problem” (krok 4.9, 2026-12-26)

- **Co robi.** „Prywatność” mówi, gdzie są dane, kiedy coś wychodzi z urządzenia i o jakie zgody pyta aplikacja. „Zgłoś problem” prosi o opis, pokazuje raport i otwiera arkusz udostępniania, a na komputerze zapisuje plik.
- **Gdzie jest.** `src/content/privacy.ts` (`PRIVACY`), `public/privacypolicy.html`, `src/components/about/AboutDialog.tsx`, `src/components/ReportProblem.tsx`, `src/lib/problemReport.ts` (`reportFile`, `sendReport`), `src/lib/diagnosticsReport.ts`.
- **Jak działa.** Strona HTML ma tę samą treść co okno, bez skryptów, bo pokazuje ją też okno zgód Health Connect. Raport to ten sam `collectDiagReport`, co w Ustawieniach → Kopia i dane. Pobieranie stamtąd idzie teraz przez `downloadBlob`, więc działa też w APK.
- **Ograniczenia i pułapki.** Nowe połączenie z siecią albo nowa zgoda wymaga zmiany w `privacy.ts` i w stronie HTML. Raport nie ma wpisanego odbiorcy: wybiera go użytkownik. Adres do pytań o prywatność jest w „Kontakt” (wymóg Google Play).
- **Testy.** `privacy.test.ts` (zgodność strony z oknem), `problemReport.test.ts`, `fileNameDates.test.ts`, `e2e/about.spec.ts`.
- **Commit.** zob. `git log` (krok 4.9), 2026-12-26.

## „O aplikacji” — licencje bibliotek (krok 6.3, 2026-12-26)

- **Co robi.** „Pokaż licencje” na dole „O aplikacji” wczytuje spis pakietów z wersją, licencją, adresem kodu i pełną treścią licencji.
- **Gdzie.** `scripts/licencje.mjs` (`collectLicenses`, `licensesText`) tworzy `public/licencje.txt` w `predev`/`prebuild`; plik jest w `.gitignore`. Widok: `src/components/about/Licenses.tsx`.
- **Jak działa.** Lista to pakiety z `package-lock.json` bez `dev`, plus kroje i dane OCR. Pakiety z tą samą treścią licencji są razem. Bez pliku licencji w pakiecie spis podaje nazwę licencji i autora.
- **Ograniczenia.** Plik (ok. 420 KB) jest poza precache, więc w przeglądarce wymaga sieci; w APK jest na miejscu. Serwer może podstawić stronę główną, dlatego widok sprawdza pierwszą linię (`HEADER`).
- **Testy.** `src/test/licencje.test.ts`, `e2e/about.spec.ts` („6.3”).

## Powłoka — zgody APK: położenie i mikrofon (krok 6.2, 2026-12-26)

- **Co robi.** W aplikacji na Androida telefon pyta o położenie przy „Tu jestem” i najbliższej budowie oraz o mikrofon przy nagraniu głosowym. Wcześniej system odmawiał bez pytania.
- **Gdzie.** `android/app/src/main/AndroidManifest.xml`: `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`; aparat, GPS i mikrofon nie są wymagane do instalacji.
- **Pułapka.** Capacitor (`BridgeWebChromeClient`) prosi o oba wpisy z pary naraz: brak jednego daje odmowę. Położenia w tle nie ma.
- **Testy.** `src/lib/health/androidManifest.test.ts`. Oba pytania, odczyt położenia i start nagrania sprawdzone na emulatorze z Androidem 17; na prawdziwym telefonie nie (lista w `docs/wydanie-1.0.md`).

## Powłoka — „Offline” w nagłówku i strona offline (krok 4.10, 2026-12-26)

- **Co robi.** Bez internetu w nagłówku jest przekreślona chmura (od `sm` z napisem „Offline”); stuknięcie otwiera stan zapisu. Wcześniej pływająca pigułka zasłaniała przyciski nad dolnym paskiem. Strona `offline.html` ma aktualne logo „N”.
- **Gdzie.** `src/components/OfflineBadge.tsx` (w `AppHeader`), `src/components/OfflineStatus.tsx` (dymki, „Zapisano”, komunikat dla czytnika, ostrzeżenie o nieudanym zapisie), `public/offline.html`.
- **Jak działa.** W grupie synchronizacji znaku nie ma, bo to samo mówi `SyncStatusDot`. Pływa już tylko zwinięte ostrzeżenie „Zmiany się nie zapisują”: ma być widać je także nad otwartym oknem.
- **Testy.** `e2e/sync-status-dot.spec.ts` („4.10”, 320 px), `e2e/pwa.spec.ts`.

## Ustawienia — układ „Kopia i dane” i części „Praca” (kroki 4.5 i 4.6, 2026-12-26)

- **Co robi.** „Kopia i dane” zaczyna się od „Kopia zapasowa” (data ostatniej kopii, „Pobierz”, „Wyślij kopię”, hasło) i „Przywracanie z kopii”. Niżej są kopie dzienne i trwałość danych. Rzadkie rzeczy są w zwiniętym bloku: miejsce zapisu, kopia automatyczna, przypomnienie, co jest w kopii, miejsce na zdjęcia, nieużywane pliki, zdarzenia bezpieczeństwa i diagnostyka. Dane firmy, cennik, warunki wyceny, faktury, imię, pogoda, układ do jednej ręki i odcisk protokołu są w „Ogólne” w części „Praca”, a nie pod „Przypomnieniami”.
- **Zwinięte listy.** Długie, rzadko zmieniane sekcje mają tytuł i przycisk ze stanem („Pokaż: widoczne 8 z 8”): „Działy na pasku”, „Karty na Dziś”, „Efekty i zabawa” (Wygląd), „Praca pod robotę”, „Sprawdź odcisk protokołu” (Praca) i „Funkcje w przygotowaniu” (Ogólne). Robi to `FoldedSection` w `SettingsShared.tsx`; po zamknięciu Ustawień sekcje wracają do zwiniętych. Domyślny widok notatek (układ, sortowanie, gęstość, kolumny, czas czytania, backlinki) jest w bloku `wyglad-widok-tresc`, a własny styl i gęstość interfejsu w „Zaawansowanych”. Nic nie usunięto, więc zapisane ustawienia nie wymagają zmian.
- **Szukanie i skoki.** Każda zwinięta sekcja musi mieć w `settingsIndex.ts` pole `expand` równe `id` bloku, inaczej wynik szukania trafi w zwiniętą kartę.
- **Długość.** Zakładka na telefonie (390×844) ma najwyżej 5 ekranów, gdy nic nie jest rozwinięte. Pilnuje tego `e2e/settings-length.spec.ts`.
- **Gdzie jest.** `src/components/settings/BackupSettings.tsx`, `GeneralSettings.tsx`, `AdvancedBlock` w `SettingsShared.tsx` (używa go też Wygląd), `src/lib/settingsIndex.ts`.
- **Jak działa.** Zwinięty blok nie rysuje treści. Paleta poleceń rozwija go sama: wpis w `SETTINGS_INDEX` ma `expand` równe `aria-controls` przycisku. Ostrzeżenie „Dane wymagają nowszej wersji” stoi poza blokiem, na samej górze.
- **Ograniczenia i pułapki.** Nowa sekcja w bloku musi mieć `expand` w indeksie, inaczej paleta do niej nie przewinie. Blok w „Kopia i dane” nie pamięta rozwinięcia (w Wyglądzie pamięta). Zakładka Sync bez zmian: serwery były już zwinięte.
- **Testy.** `BackupSettings.test.tsx`, `settingsIndex.test.ts`, `e2e/settings-a11y.spec.ts`, `e2e/diagnostics.spec.ts`, `e2e/site-storage.spec.ts`, `e2e/unused-files.spec.ts`.
- **Commit.** zob. `git log` (kroki 4.5 i 4.6), 2026-12-26.

## Powłoka — „Gotowe do pracy bez zasięgu” (krok 2.7, 2026-12-28)

- **Co robi.** Aplikacja sprawdza, czy jej pliki, PDF-y Pracy i Plany naprawdę leżą w telefonie. Na Budowie linia stanu danych kończy się na „bez zasięgu: gotowe”, „pobieram 120 z 393”, „bez PDF i Planów”, „brakuje plików” albo „brak miejsca”. „O aplikacji” mówi to pełnym zdaniem i ma przycisk „Pobierz na budowę” albo „Pobierz brakujące”. Na Budowie braki dociągają się same.
- **Gdzie jest.** `public/sw-offline.js` (liczenie, pobieranie i podawanie plików), `src/lib/offlineReady.ts` (`offlineState`, `offlineShort`, `offlineLong`, `offlineAction`, `fillOffline`, `useOfflineReady`), `scripts/sw-trusted-types.mjs` (`withFileLists`, `WORK_FILES`), `src/components/AboutPanel.tsx`, `src/components/study/DataStatusLine.tsx`, `src/lib/study/dataStatus.ts`, `src/lib/pdfType.ts` (`addPdfFonts`), `src/lib/registerSW.ts` (`swRegistering`).
- **Jak działa.** Po buildzie skrypt dopisuje do `sw.js` dwie listy: `__NOTKI_FILES` (precache Workboxa) i `__NOTKI_WORK` (PDF-y Pracy, czcionki protokołu i Plany, które są poza precache z powodu budżetu). Strona pyta workera wiadomością `OFFLINE_STATUS` albo `OFFLINE_FILL` przez `MessageChannel`. Odpowiada worker, a nie strona, bo tylko on zna listę swojej wersji; `/sw.js` z sieci mógłby być już nowszy. Pliki Pracy leżą w osobnej pamięci `work-files`, bo `static-assets` kasuje po 60 dniach i 200 wpisach. Pobieranie idzie po cztery pliki naraz.
- **Czcionki PDF.** jsPDF pobierał je synchronicznym żądaniem, które omija service workera, więc bez sieci PDF nie powstawał, choć pliki były w telefonie. `addPdfFonts` pobiera je teraz sam (`sameOriginFetch`) i jest asynchroniczne. Nie mają skrótu w nazwie, więc build dopisuje im `revision`: poprawiona czcionka zastępuje starą.
- **Aktualizacja.** Telefon, który miał komplet plików Pracy (znacznik: pusta pamięć `work-ready`), pobiera je dla nowej wersji w `install`, przed jej przejęciem, także przy oszczędzaniu danych, bo stare pliki zaraz znikną; nieudane pobranie nie wstrzymuje instalacji. Pliki poprzedniej wersji kasuje `activate`, bo ta pamięć nie wygasa; przy kilku otwartych kartach przenosi je do `static-assets`, żeby karta na starej wersji dalej działała. Kopie sprzed 2.7 (`static-assets`, `pdf-fonts`) są używane dalej.
- **Przerwana pierwsza instalacja.** Przeglądarka wyrzuca wtedy workera, więc `fillOffline` rejestruje go od nowa. `swRegistering()` odróżnia „tu workera nie ma” od „rejestracja jeszcze trwa”.
- **Ograniczenia i pułapki.** Zmiana nazwy części z `WORK_FILES` albo kształtu `sw.js` przerywa build celowo. Plik z `revision` (np. `index.html`) przycisk dociąga tylko wtedy, gdy `sw.js` na serwerze ma tę samą `revision`. Samo pobieranie rusza najwyżej trzy razy na otwarcie aplikacji, żeby padająca instalacja nie zużywała danych bez końca; bez sieci i po zerwaniu czeka na zdarzenie `online`, a przy oszczędzaniu danych nie rusza. Na słabej sieci `fillOffline` pyta workera ponownie co 3 minuty (do 5 razy), a ten dołącza prośbę do trwającego pobierania. APK ma pliki w środku i od razu mówi „gotowe”. Poza „gotowe” zostają synchronizacja oraz to, co działa bez sieci dopiero po pierwszym użyciu: Nauka, statystyki, eksport notatek do PDF, plany z PDF i rozpoznawanie tekstu. `offlineReady.ts` nie może trafić do kodu startowego (budżet).
- **Testy.** `src/lib/offlineReady.test.ts`, `src/lib/offlineReadyHook.test.ts`, `src/lib/swOffline.test.ts`, `src/lib/pdfType.test.ts`, `src/lib/study/dataStatus.test.ts`, `e2e/offline-ready.spec.ts` (puszczać bez `PW_NO_SW`).
- **Commit.** zob. `git log`, 2026-12-28.

## Pobieranie APK ze strony (2026-12-28)

- **Co robi.** Obok instalacji PWA jest pobranie aplikacji na Androida: „Pobierz APK” w „Więcej” na telefonie, „Pobierz na Androida (APK)” w Narzędziach paska bocznego i „APK” w banerze instalacji na Androidzie. Otwiera okno z krokami, przyciskiem „Pobierz APK” i „Zrób kopię”.
- **Gdzie.** `src/components/ApkDownloadButton.tsx` (warianty `row`, `tile`, `compact`), `src/components/ApkDownloadDialog.tsx` (ładowane leniwie; `APK_URL` jest w `src/lib/native/apkRelease.ts`), `InstallHelpDialog.tsx` (`InstallSteps`), użycie w `AppSidebar.tsx`, `BottomNav.tsx`, `InstallBanner.tsx`.
- **Jak działa.** Link prowadzi do `releases/latest/download/notki.apk`, czyli zawsze do najnowszego wydania na GitHubie. Okno ostrzega o osobnej pamięci, bo aplikacja ma inne pochodzenie niż strona i zaczyna pusta.
- **Ograniczenia i pułapki.** Każde wydanie musi mieć plik o nazwie dokładnie `notki.apk` i nie może być oznaczone jako wstępne, inaczej link daje 404. Przycisku nie ma na iPhonie ani w samym APK; `usePwaInstall` w APK zwraca `isInstalled`, więc nie widać tam też „Zainstaluj”. O nowszej wersji mówi sama aplikacja (rozdział niżej).
- **Testy.** `e2e/apk-download.spec.ts`.

## Android: informacja o nowej wersji (2026-12-28)

- **Co robi.** Aplikacja z pliku raz dziennie pyta GitHuba o numer najnowszego wydania. Gdy jest nowsze, pokazuje raz dymek „Jest nowa wersja aplikacji” z „Pobierz”. Ustawienia → Ogólne → „Aktualizacje”: „Sprawdź aktualizacje” i przełącznik „Sprawdzaj nową wersję raz dziennie”.
- **Gdzie.** `src/lib/native/apkUpdate.ts` (`checkApk`, `isNewer`, `tellNewApk`, `startApkUpdates`), `src/lib/native/apkRelease.ts` (adresy), start w `src/main.tsx` 8 s po uruchomieniu, `src/components/settings/UpdateSettings.tsx`.
- **Jak działa.** Porównuje tag wydania (`v` + numer) z `APP_VERSION`, część po części jak liczby. `kaczy.apkUpdate.v1` trzyma czas ostatniego udanego pytania i wersję, o której już była mowa; klucz jest poza kopią. Po błędzie następna próba najwcześniej za godzinę, bo GitHub przyjmuje 60 pytań na godzinę z jednego adresu. Przełącznik to to samo ustawienie co auto-aktualizacja w przeglądarce (`kaczy.autoUpdate.v1`). „Pobierz” otwiera przeglądarkę telefonu.
- **Ograniczenia i pułapki.** Każde wydanie APK musi mieć podbite `APP_VERSION` i tag `v<APP_VERSION>`; drugie wydanie tego samego dnia to np. `2026.12.28.1`. Bez tego telefon nie dowie się o nowym pliku. APK do `e23d276e` włącznie nie ma tej funkcji. Emulator na komputerze z Avastem odrzuca połączenia szyfrowane, więc prawdziwe pytanie trzeba sprawdzić na telefonie.
- **Testy.** `src/lib/native/apkUpdate.test.ts`; dymek i „Pobierz” sprawdzone na emulatorze (Android 17) z podstawioną odpowiedzią.

## Android: PDF i DXF z innej aplikacji (2026-12-28)

- **Co robi.** Plik PDF albo DXF otwarty lub udostępniony z komunikatora, poczty czy menedżera plików trafia do „Nowej analizy” w Planach. Na liście aplikacji widać „NOTKI: Plany”.
- **Gdzie.** `android/app/src/main/java/pl/kaczy/notki/OpenFilePlugin.java`, filtry `VIEW` i `SEND` w `AndroidManifest.xml`, `src/lib/native/openFile.ts` (`startOpenFiles`), podpięcie w `src/hooks/useLaunchIntents.ts`, dalej `openFileInPlans` (`src/lib/plans/planHandoff.ts`), wspólne z „Do Planów” z udostępniania w PWA.
- **Jak działa.** Wtyczka kopiuje plik do `cache/in/` poza wątkiem interfejsu i budzi aplikację zdarzeniem `file`; aplikacja odbiera go przez `take`, wczytuje do pamięci i usuwa kopię (`done`). Plik czeka po stronie telefonu, więc działa też zimny start. Rodzaj pliku rozpoznają Plany po bajtach. Przy dwóch plikach pod rząd liczy się ostatni (jeden wątek i numer). Zamiar jest oznaczany jako odebrany, więc odtworzenie aktywności (np. zmiana wielkości czcionki) nie otwiera pliku drugi raz. Kopie nieodebrane przed zamknięciem aplikacji znikają przy następnym starcie. Schowana zakładka Plany włącza się z powrotem, z dymkiem. Plik z zewnątrz zawsze zaczyna nową analizę, nigdy nową wersję innego planu.
- **Bezpieczeństwo.** Tylko `content://` od innych aplikacji. `file://` i adresy własnego pakietu są odrzucane, żeby obca aplikacja nie podsunęła nam naszych prywatnych plików. Limit kopii 120 MB.
- **Ograniczenia i pułapki.** Komunikatory podają DXF jako `application/octet-stream`, dlatego NOTKI widać też przy innych nieznanych plikach; kończą się komunikatem w „Nowej analizie”. Drugi plik otwarty w trakcie wczytywania albo tworzenia analizy czeka i wraca w oknie; podmienia też nazwę wpisaną z pliku, ale nie ręczną. Udostępnione zdjęcia i tekst opisuje rozdział „Android: aparat, drukowanie, udostępnianie i skróty”.
- **Testy.** `src/lib/native/openFile.test.ts`, `src/lib/plans/planHandoff.test.ts`, `src/components/plans/NewAnalysisDialog.test.tsx`; na emulatorze (Android 17): zimny start z PDF, udostępniony DXF, nieznany plik, własny adres, dwa pliki naraz, schowane Plany, odtworzenie aktywności, sprzątanie kopii.

## Android: aparat, drukowanie, udostępnianie i skróty (2026-12-28)

- **Co robi.**
  - Każdy przycisk zdjęcia z `capture="environment"` otwiera aparat telefonu. Skrzynka ma na dotyku własny przycisk aparatu.
  - „Drukuj” (raport, protokół odbioru, Kalendarz, Grafik) otwiera systemowe okno z „Zapisz jako PDF”.
  - „Otwórz” przy PDF i obrazie pokazuje plik w innej aplikacji, a pobieranie załącznika otwiera arkusz udostępniania.
  - „Udostępnij” z innej aplikacji przyjmuje zdjęcia (do 30) i tekst: notatka albo wpis z budowy, po potwierdzeniu.
  - Przytrzymanie ikony: Zdjęcie na budowę, Wpis głosowy, Nowa notatka, Zakończ dzień.
  - Nowsze wydanie zostaje widoczne jako kropka na „Więcej” i linijka z „Pobierz” w Aktualizacjach.
  - Przycisk × okien na cały ekran stoi pod paskiem stanu.
- **Gdzie.** `DocumentsPlugin.java` (`print`, `open`), `OpenFilePlugin.java`, `AndroidManifest.xml` (`queries`, filtry `SEND`), `res/xml/file_paths.xml`, `res/xml/shortcuts.xml`; `src/lib/native/fileShare.ts` (`installNativeFiles`, `openBlob`), `openFile.ts` (`SHORTCUTS`), `apkNews.ts` (`useNewApk`), `src/lib/receiveShared.ts` (wspólne z PWA), `InboxCapture.tsx`, `ui/dialog.tsx` i `ui/sheet.tsx`.
- **Jak działa.**
  - Capacitor otwiera aparat tylko wtedy, gdy manifest ma `queries` dla `IMAGE_CAPTURE`, a FileProvider zna katalog `Pictures`. Brak któregokolwiek po cichu otwiera wybór pliku; pilnuje tego `androidShell.test.ts`.
  - Capacitor nie kasuje zrobionych zdjęć. Robi to `cleanCameraFiles`: minutę po wyborze i przy starcie, żeby zdjęcie do Skarbca nie zostało jawnie w telefonie.
  - WebView wysyła `afterprint` po każdym ułożeniu stron. Do zamknięcia okna drukowania przechodzi tylko własne zdarzenie, a `PrintRoot` trzyma `onDone` w refie, żeby odświeżenie rodzica nie drukowało drugi raz.
  - Okno na cały ekran ustawia `--close-inset`; o tyle niżej stoi ×. Nowe takie okno też musi je ustawić.
  - `kaczy.apkUpdate.v1` ma pole `latest` (najnowsze znane wydanie). Porównuje się je z `APP_VERSION`, więc po instalacji informacja znika sama.
- **Bezpieczeństwo.** Skrót z zamiaru to tylko nazwa, adres pochodzi z listy `SHORTCUTS`. `open` przyjmuje wyłącznie PDF i obrazy z `cache/out/`. Udostępnione pliki muszą być `content://` od innej aplikacji, a zapis czeka na „Zapisz”.
- **Ograniczenia.** Kod awaryjny Skarbca drukuje się z osobnej ramki, której WebView nie wydrukuje. Gdy system zamknie NOTKI podczas robienia zdjęcia (mało pamięci), to zdjęcie przepada. Otwarty PDF jest dostępny dla czytnika 10 minut, a ze Skarbca minutę.
- **Testy.** `openFile.test.ts`, `fileShare.test.ts`, `apkUpdate.test.ts`, `androidShell.test.ts`, `PrintRoot.test.tsx`, `InboxCapture.test.tsx`, `e2e/safe-area-close.spec.ts`; na emulatorze (Android 17): zdjęcie do Skrzynki i sprzątanie, wydruk Kalendarza, otwarcie PDF, udostępniony tekst, cztery skróty (dwa też przy zimnym starcie).

## „Więcej” i szukanie w Ustawieniach (2026-12-28)

- **Co robi.** W „Więcej” na telefonie najpierw są działy, a Archiwum i Kosz na końcu grupy. Szukanie w Ustawieniach zna słowa „alarm”, „budzik” i „cisza”.
- **Gdzie.** `BottomNav.tsx`, `src/lib/settingsIndex.ts` (`only: "native"` — sekcja tylko w APK).
- **„O aplikacji”** nie obiecuje już przekaźnika ani powiadomień push bez własnego serwera.
- **Testy.** `settingsIndex.test.ts`.
