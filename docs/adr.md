# Decyzje architektoniczne (ADR)

Krótki zapis decyzji, które łatwo podważyć przy następnej zmianie (Plan-nowy 3.4). Każda ma powód, skutki i miejsce w kodzie. Szczegóły działania są w `opis.md`; tu jest tylko „dlaczego tak”.

## ADR-1. Przypomnienie notatki to jedna wartość LWW (`reminderSpec`)

- **Decyzja:** cały termin notatki (moment, powtarzanie, dzień serii, koniec, odłożenie, „cały dzień”) zapisujemy jako jedną wartość `reminderSpec` w `Y.Map` notatki, a nie jako osobne pola.
- **Powód:** przy dwóch urządzeniach osobne pola scalały się pole po polu. Konflikt mógł dać mieszankę, np. termin z jednego urządzenia i powtarzanie z drugiego. Jedna wartość wygrywa w całości (last-writer-wins).
- **Skutki:**
  - Stare pola (`reminder`, `reminderRepeat`, `reminderDay`, `reminderRepeatUntil`) zapisujemy dalej tą samą wartością dla starszych wersji.
  - Odczyt bierze najpierw `reminderSpec`, a gdy go nie ma — stare pola. Migracja nie jest potrzebna.
  - Dwie równoczesne zmiany tego samego terminu: zostaje jedna, cała. Notatki starszej wersji dostają `reminderSpec` dopiero przy zmianie.
- **Kod:** `src/lib/reminderSpec.ts`, test `src/lib/reminderSpec.test.ts`.
- **Ten sam wzorzec:** zapisane widoki (`src/lib/savedViews.ts`, jedna wartość na widok) i domyślny szablon folderu (`templateId`).

## ADR-2. CSP egzekwowane, ale `connect-src` szerokie (`https:`/`wss:`)

- **Decyzja:** `Content-Security-Policy` jest egzekwowane (nie `Report-Only`): `script-src 'self'`, `object-src 'none'`, obrazy tylko z `'self'`, `data:` i `blob:`. Natomiast `connect-src` zezwala na każde `https:` i `wss:`.
- **Powód:** adres przekaźnika synchronizacji, serwerów sygnalizacyjnych WebRTC i serwera push wpisuje użytkownik w Ustawieniach. Kod nie zna ich z góry, więc nie da się ich wypisać w nagłówku.
- **Skutki:**
  - Wstrzyknięty skrypt i tak nie ruszy (`script-src 'self'`), ale `connect-src` nie chroni przed wysłaniem danych pod obcy adres `https:`.
  - Nowy kod nie może robić `fetch` na `data:` ani `blob:` (konwersja przez `dataUrlToBlob`) ani mieć skryptów inline.
  - Załącznik otwierany w nowej karcie (`blob:`) dziedziczy tę politykę. Dlatego otwieramy tylko PDF i obrazy rastrowe (`openableType`).
- **Kod:** `vercel.json` (źródło) i `netlify.toml` (kopia; test pilnuje zgodności), `vite.config.ts` (`previewSecurityHeaders`, całe e2e biegnie pod CSP), `src/lib/securityHeaders.test.ts`, `e2e/csp.spec.ts`.
- **Do zmiany, gdy:** będzie stały hosting przekaźnika i push — wtedy `connect-src` można zawęzić do tych adresów.
- **`style-src` zostaje z `'unsafe-inline'` (S1.4, 2026-11-23, zmierzone).** Próba `style-src 'self'; style-src-attr 'unsafe-inline'` (style w atrybutach zostają, elementy `<style>` tylko własne) łamie każdą stronę: wstrzykują je trzy źródła — `<style>` ze splash screenu w `index.html` (nasz, 1234 znaki), `sonner` (14,9 KB, przy imporcie modułu) i Radix `react-remove-scroll-bar` (przy otwarciu każdego okna). Skróty SHA-256 tych trzech nie wystarczają: `sonner` wstawia pusty `<style>` i dopiero potem dopisuje tekst, a Chromium blokuje go przy wstawieniu mimo poprawnego skrótu; Radix dopisuje przy blokadzie przewijania drugi blok o treści zależnej od szerokości paska przewijania, więc skrótu mieć nie może. Nonce wymaga serwera generującego nagłówek, a hosting jest statyczny. Zysk z zamknięcia byłby mały: po XSS atrybuty `style` i tak działają, a skrypty blokuje `script-src 'self'`. **Wracamy do tematu, gdy** biblioteki przestaną wstrzykiwać style w czasie działania (np. `sonner` z własnym arkuszem, Radix bez `react-remove-scroll`).

## ADR-3. Web Push z własnego serwera, uruchamianego lokalnie

- **Decyzja:** powiadomienia przy zamkniętej aplikacji wysyła własny mały serwer (`push-server/`, Node, klucze VAPID przy pierwszym starcie), a nie usługa zewnętrzna. Aplikacja liczy terminy, serwer tylko wysyła.
- **Powód:** notatki, Grafik i dziennik są w Yjs na urządzeniu, więc serwer ich nie zna i nie powinien znać. Aplikacja liczy terminy na 14 dni tymi samymi funkcjami co timery strony i wysyła listę (`PUT /schedule`). Serwer widzi tylko terminy, tytuły i krótkie opisy; notatka prywatna ma stały tytuł.
- **Skutki:**
  - Bez uruchomionego serwera (https przed portem 4455) przypomnienia działają tylko przy otwartej aplikacji.
  - Lista na serwerze jest najwyżej tak świeża jak ostatnie otwarcie aplikacji.
  - Przyciski w powiadomieniu („Odłóż”, „Gotowe”) są tylko w powiadomieniach z timera strony.
  - Nie sprawdzone na prawdziwym telefonie (Cykl 4).
- **Kod:** `push-server/`, `src/lib/push/schedule.ts` (`buildPushSchedule`), Ustawienia → Ogólne → „Powiadomienia przy zamkniętej aplikacji”.

## ADR-4. Bez hostingu po stronie serwera (przekaźnik i push lokalnie)

- **Decyzja (2026-10-23):** przekaźnik synchronizacji i serwer push zostają do uruchomienia przez użytkownika. Aplikacja nie zawiera adresu żadnego serwera i nie ma TURN.
- **Powód:** brak decyzji o hostingu i jego kosztach. Synchronizacja i tak działa bezpośrednio między urządzeniami (WebRTC); przekaźnik i push są dodatkami.
- **Skutki:**
  - Przez część sieci komórkowych połączenie WebRTC się nie uda (brak TURN), a oba urządzenia muszą być online jednocześnie, chyba że jest przekaźnik.
  - Adres przekaźnika i serwera push wpisuje się w Ustawieniach.
  - Wdrożenie wymaga `security-reviewer` przed uruchomieniem (Plan-nowy, Cykl 4).
- **Kod:** `src/lib/sync/relayRuntime.ts`, `relay-server/`, `push-server/`; Ustawienia → Sync → Przekaźnik.

## ADR-5. Model stylów i motywów: styl × schemat × akcent, wszystko w CSS

- **Decyzja:** wygląd to trzy niezależne osie ustawiane atrybutami na `<html>`:
  - **styl** (`data-skin`: Zeszyt, Plan, Neon, Zorza, Beton i patyna, Matryca, Hydraulika, Odblask, Kafle, Tablica);
  - **schemat** (jasny albo ciemny; każdy styl ma oba);
  - **akcent** (`data-accent`, pięć odcieni na styl).

  Każdy styl jest jednym plikiem CSS z pełnym kompletem tokenów dla obu schematów. Nie ma logiki wyglądu w komponentach.
- **Powód:** nowy styl nie może wymagać zmian w komponentach, a kontrast musi dać się sprawdzić automatycznie. Tokeny w CSS sprawdzają testy (komplet i kontrast), a e2e biorą listę stylów z jednego miejsca.
- **Skutki:**
  - Nowy styl to wpis w `skinList.ts`, `SKIN_META` w `skinGallery.ts`, odcienie w generatorze akcentów i plik `src/styles/skins/<id>.css` z blokiem drugiego schematu.
  - Zeszyt słucha wspólnego przełącznika jasności, inne style pamiętają własny schemat (`kaczy.skinScheme.v1`).
  - Kolory zapisane w CSS stylu (ozdoby) nie zmieniają się z akcentem.
- **Kod:** `src/lib/skinList.ts`, `src/lib/skins.ts`, `src/hooks/useTheme.ts` (`resolveDark`), `src/styles/skins/*.css`, `src/styles/accents.css` (generowany), testy `src/lib/skinContract.test.ts`, `src/lib/skinContrast.test.ts`, `e2e/a11y/`.

## ADR-6. Faktury w KSeF: moduł `src/lib/ksef/`, Etap 1 bez wysyłki (uchyla H-3)

- **Decyzja:** uchylamy H-3 („faktur w aplikacji nie ma”). Aplikacja wystawia faktury VAT w schemacie FA(3) z wyceny zlecenia własnego. **Etap 1 (ta decyzja):** generowanie XML FA(3) i wizualizacji PDF, eksport do ręcznego wgrania do KSeF lub programu księgowego — bez wysyłki z aplikacji. Wysyłka (Etap 2) wymaga własnego serwera-pośrednika (patrz niżej) i będzie osobną decyzją.
- **Zakres Etapu 1:** czynny podatnik VAT, zwykła faktura (`RodzajFaktury` = VAT) dla klienta krajowego (firma albo konsument), stawki 23 / 8 / 5 / 0 (krajowa), ceny netto albo brutto. Poza zakresem: odwrotne obciążenie, zaliczki, korekty, waluty obce, tryby offline24/awaryjny z kodami QR.
- **Powód wysyłki przez serwer:** API KSeF (prod/test/demo) nie zwraca nagłówków CORS i odrzuca preflight (405), więc przeglądarka nie może go wołać bezpośrednio (sprawdzone 2026-11-11). Poświadczenia KSeF (token, certyfikat) nie mogą trafić do Yjs, przekaźnika, kopii zapasowej ani logów.
- **Zasady:**
  - kwoty w groszach (liczby całkowite), VAT liczony raz na stawkę; wystawiona faktura jest niezmienna (korekta zamiast edycji, Etap 3);
  - XML składany z typowanych struktur z escapowaniem i usuwaniem znaków niedozwolonych w XML 1.0 (`src/lib/ksef/xml.ts`), kolejność elementów zgodna z XSD, kontrola `scripts/ksef/ValidateFa3.java`;
  - numeracja bez kolizji między urządzeniami (jedno urządzenie wystawiające albo serie per urządzenie) — licznik w Yjs odrzucony, bo offline daje duplikaty;
  - dane osobowe nabywców tylko na urządzeniu i w Yjs w obrębie grupy; faktury poza share inbox; eksport faktur szyfrowany.
- **Kod:** `src/lib/ksef/` (`nip.ts`, `xml.ts`, `invoice.ts`, `fa3.ts`), testy `src/lib/ksef/ksef.test.ts`, rozpoznanie w `docs/ksef-integracja-2026-11-11.md`.

## ADR-7. Wyszukiwanie notatek w Workerze i render siatki przy przewijaniu (Cykl 3)

- **Decyzja (2026-11-12, właściciel):** indeks MiniSearch notatek żyje w Workerze (`src/lib/noteSearchEngine.ts`, `src/workers/noteSearchHandlers.ts`, wspólny `search.worker.ts` z wyszukiwaniem Pracy). `searchNotes` zostaje synchroniczne: wynik z pamięci podręcznej Workera, a do odpowiedzi poprzedni wynik (rozwinięcie lub skrócenie zapytania) albo dokładne trafienia.
- **Pomiar (emulacja Pixel 7, CPU ×4, 3000 notatek, zapytanie trafiające w 1%, `scripts/measure-notatki.mjs`, mediana z 2 sesji):** pierwsze zapytanie Worker 26,2 s / główny wątek 19,7 s; kolejne zapytanie 121 / 76 ms; najdłuższe zadanie 8,9 / 5,5 s. Prawie cały czas pierwszego zapytania to przebudowa siatki notatek z 3000 kart do 30 — w obu trybach — a nie budowa indeksu (na komputerze bez dławienia 0,5 s przy 5000 notatkach).
- **Wniosek:** wąskim gardłem jest rysowanie i zdejmowanie kart w siatce, nie wyszukiwanie. Worker nie poprawia mierzalnie interakcji przy tym rozmiarze danych, a dodaje opóźnienie rundy do Workera (kilkadziesiąt ms na zapytanie). Do rozważenia: wirtualizacja albo stronicowanie siatki notatek (roadmap, Faza 10) — to da realny zysk; Worker zostawić albo wycofać po tym kroku, gdy pomiar wyszukiwania nie będzie zasłonięty kosztem siatki.
- **Druga decyzja (2026-11-12, właściciel):** siatka notatek (`NoteGrid`) montuje karty przy przewijaniu (strażnik z `IntersectionObserver`, zapas 1200 px), zamiast dociągać w tle wszystkie. Po tej zmianie (ten sam pomiar): najdłuższe zadanie Worker 0,27–0,71 s / główny wątek 2,1 s, suma długich zadań 3,2–3,4 / 4,7–5,0 s (wcześniej 8,9 / 5,5 s i 30,8 / 22,3 s). Worker zostaje: bez niego budowa indeksu blokuje wątek na ok. 2 s.
- **Koszt renderu na żądanie:** karty daleko na liście nie są w DOM, dopóki się do nich nie przewinie — „Znajdź na stronie” przeglądarki ich nie widzi; „pokaż tę notatkę” i nawigacja klawiaturą proszą siatkę o dorysowanie (`src/lib/gridReveal.ts`).
- **Ścieżka awaryjna:** bez Workerów (testy) i po błędzie Workera działa dotychczasowy indeks w głównym wątku; bez `IntersectionObserver` siatka dociąga karty w wolnych chwilach jak dawniej.

## ADR-8. Aplikacja Android (APK w Capacitorze) z alarmami telefonu zamiast serwera push

- **Decyzja (2026-11-16, właściciel: N-1…N-3 według ustawień domyślnych planu):** obok PWA powstaje APK — ta sama aplikacja (`dist/`) w powłoce Capacitor 8. Przypomnienia w APK to lokalne alarmy systemu (`@capacitor/local-notifications`), więc przychodzą przy zamkniętej aplikacji i bez internetu, bez serwera push (ADR-3 i ADR-4 zostają dla PWA). APK jest rozdawany jako plik z GitHub Actions, poza sklepem. PWA działa dalej bez zmian.
- **Powód:** Web Push wymaga stale działającego serwera, którego nie hostujemy (ADR-4). Alarm zaplanowany w telefonie nie potrzebuje nikogo po drugiej stronie.
- **Zasady:**
  - **Jedno ujście naraz.** Plan przypomnień (`buildSchedule`) trafia do `ReminderSink`: `webpush` w przeglądarce, `native` w powłoce. W powłoce nie ma Service Workera ani powiadomień z karty (`showSystemNotification` nic nie robi) — inaczej to samo przypomnienie przyszłoby dwa razy.
  - **Kod natywny poza paczką startową PWA.** `isNativeShell()` czyta `window.Capacitor` bez importu; `nativeSink.ts` i wtyczka ładują się dynamicznie tylko w powłoce.
  - **Dokładne alarmy:** `USE_EXACT_ALARM` (Android 13+, bez pytania użytkownika). To uprawnienie sklep Google dopuszcza tylko dla budzików i kalendarzy — dlatego dystrybucja poza sklepem. Wejście do sklepu wymaga powrotu do `SCHEDULE_EXACT_ALARM` z ekranem zgody.
  - **Horyzont 14 dni i wartownik.** System trzyma ograniczoną liczbę alarmów, więc planujemy 14 dni naprzód; gdy coś wypada w ostatnich 2 dniach horyzontu, dochodzi alarm „Otwórz notki, żeby zaplanować dalsze przypomnienia”.
  - **Osobne dane.** Powłoka ma źródło `https://localhost`, więc jej baza jest osobna od PWA — telefon z APK dołącza do grupy synchronizacji jak nowe urządzenie.
  - **`allowBackup="false"`:** kopia systemowa Androida wyniosłaby do chmury Google bazę z notatkami i kluczami grupy. Kopię robi aplikacja (plik kopii, synchronizacja).
  - **CSP jako `<meta>`** generowane z `vercel.json` (`scripts/cap-prepare.mjs`) — WebView nie dostaje nagłówków; dyrektywy działające tylko w nagłówku odpadają.
  - **Klucz podpisu tylko w sekretach środowiska `release`**, nigdy w repozytorium. Zadanie budujące go nie widzi (krok 29, 2026-12-29); bez klucza przebieg daje APK bez podpisu.
- **Niesprawdzone (wymaga telefonu, F1.0):** alarm przy zamkniętej aplikacji, po restarcie i w trybie oszczędzania; most Capacitora pod `script-src 'self'` na starszych WebView; akcje powiadomień przy zimnym starcie. Jeśli próba się nie powiedzie, wracamy do Web Push — port `ReminderSink` zostaje.
- **Kod:** `capacitor.config.ts`, `android/`, `.github/workflows/android.yml`, `scripts/cap-prepare.mjs`, `src/lib/native/platform.ts`, `src/lib/reminders/` (`sink.ts`, `nativePlan.ts`, `nativeSink.ts`), `src/components/settings/PushSettings.tsx` (`NativeAlarmSettings`).

## ADR-11. Jedna wersja formatu, wymaganie w dokumencie, rejestr migracji

- **Status:** przyjęty 2026-11-23 (D7.2 planu migracji; decyzje MG-1…MG-4 tego samego dnia).
- **Kontekst:** dane żyją w jednym dokumencie Yjs synchronizowanym między urządzeniami w różnych wersjach aplikacji. CRDT nie cofa transakcji, a starsza wersja przepisująca wpis gubiła pola dodane przez nowszą.
- **Decyzja:**
  - **Jedna liczba** `SCHEMA_VERSION` (`src/lib/formatSchema.ts`) opisuje format całych danych; każda zmiana ma wpis w dzienniku (`docs/dane-wersje.md`) i wzorzec dokumentu.
  - **Wymaganie w dokumencie** (`docFormat`, na cechę): starsza wersja widzi baner i nie pisze do objętych map (MG-2: tylko odczyt).
  - **Rejestr migracji** (`src/lib/migrations/`): migracje dokumentu wykonywane na kopii roboczej z migawką przed nimi, ze znacznikiem w `docMigrations`; idempotentne i deterministyczne.
  - **Nieznane pola przeżywają zapis** we wszystkich mapach (wyjątki z uzasadnieniem w spisie map).
  - **Rejestr urządzeń w dokumencie** decyduje, kiedy wolno pisać nowy format (urządzenia widziane w 30 dniach, MG-3).
  - **Zasada trzech wydań:** dodaj → przenieś → usuń, usunięcie po 90 dniach i gdy wszystkie urządzenia czytają nowe.
- **Konsekwencje:** zmiana kształtu danych kosztuje wpis w dzienniku, wzorzec i test; migracje dokumentu usuwane po 12 miesiącach (MG-1), kopie zapasowe czytane bezterminowo. Klienci sprzed 2026-11-18 nie znają `docFormat` — zmiany niszczące tylko przez bramkę rejestru urządzeń.
- **Kod:** `src/lib/formatSchema.ts`, `src/lib/docFormat.ts`, `src/lib/deviceRegistry.ts`, `src/lib/migrations/`, `src/lib/extraFields.ts`.
