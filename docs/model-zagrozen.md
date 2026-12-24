# Model zagrożeń

Stan: 2026-11-29 (skarbiec po przeglądzie końcowym K7). Źródła: `docs-zrobione/plan-security-2026-11-15.md` (§1a — weryfikacja z kodem), `docs-zrobione/plan-skarbiec-krypto-2026-11-15.md` (§5a). Zgłaszanie błędów: [`SECURITY.md`](../SECURITY.md).

## 1. Co chronimy

| Aktywo | Gdzie jest | Poufność | Integralność | Dostępność |
|---|---|---|---|---|
| Notatki zwykłe, Praca, Długi, Grafik, klienci, faktury | IndexedDB (dokument Yjs), kopie, urządzenia w synchronizacji, przekaźnik (szyfrogram) | wysoka | wysoka | wysoka |
| Notatki prywatne | jak wyżej, dodatkowo szyfrowane kluczem skarbca | bardzo wysoka | wysoka | wysoka |
| Hasło skarbca, kod awaryjny | tylko w głowie i na papierze | bardzo wysoka | — | utrata = utrata notatek |
| Kod synchronizacji | `localStorage`, kod QR przy parowaniu | wysoka (daje cały dokument) | — | — |
| Token i klucze VAPID serwera powiadomień | zmienne środowiska serwera, `localStorage` klienta | średnia | wysoka | średnia |
| Dane klientów i NIP-y (KSeF) | dokument, eksporty XML | wysoka (dane osobowe — RODO) | wysoka | średnia |
| Obrazy i załączniki | `imageStore`, przekaźnik (bloby szyfrowane) | wysoka | średnia | średnia |
| Pliki notatek prywatnych (K6.1–K6.3) | `imageStore` jako bloby `NV1`, przekaźnik i P2P do 2 MB, kopia JSON; klucze plików tylko w szyfrogramie notatki | bardzo wysoka (jawne: liczba plików notatki, rozmiar z dokładnością do 31 B, czas dodania) | wysoka | średnia (powyżej 2 MB tylko na jednym urządzeniu) |
| Dane zdrowotne: kroki i tętno (C5.1, tylko APK) | `localStorage` tego urządzenia (`kaczy.health.v1`, klucz `sensitive`): poza Yjs, kopią JSON i raportem diagnostycznym; manifest APK tylko z odczytem kroków i tętna (`androidManifest.test.ts`) | wysoka (dane o zdrowiu, art. 9 RODO) | średnia | niska |
| Zaszyfrowany eksport faktur (ADR-6) | plik u użytkownika: PBKDF2-SHA-256 600 000 + AES-256-GCM, AAD z formatem (`ksef/invoiceExport.ts`) | wysoka (dane nabywców) | wysoka | średnia |
| Wycofane klucze skarbca (K2–K4) | dokument (`retired:*` opakowane bieżącym kluczem), kopia lokalna, kopia JSON; poprzednie nagłówki w `localStorage` | bardzo wysoka | wysoka | średnia |

## 2. Granice zaufania

1. **Przeglądarka użytkownika** — zaufana. Rozszerzenia przeglądarki i inne aplikacje w tej samej domenie — nie.
2. **Hosting statyczny (Vercel)** — zaufany co do dostarczenia kodu. Kto zmieni wdrożenie, ma wszystko; nie da się tego wykluczyć w aplikacji webowej, da się zmniejszyć (przypięte wersje, przegląd wdrożeń, APK jako alternatywa).
3. **Serwer sygnalizacyjny WebRTC** — niezaufany: widzi nazwy pokoi i adresy IP, nie treść.
4. **Przekaźnik** — niezaufany co do poufności i integralności treści (widzi szyfrogram, rozmiary, czasy, IP); zaufany tylko co do dostępności.
5. **Serwer powiadomień** — treść przypomnień szyfrowana po stronie klienta (S3.1); serwer widzi czas wysyłki, klucz pozycji i adres subskrypcji.
6. **Inne urządzenie w synchronizacji** — zaufane co do zwykłych notatek (zna kod), niezaufane co do skarbca (stąd pin i AAD).
7. **Plik importu, kopia, udostępnienie z innej aplikacji, schowek, plan DWG/PDF** — niezaufane wejście.
8. **Open-Meteo** (`api.open-meteo.com`, P2.6 „Pogoda we wpisach”, domyślnie wyłączone) — niezaufane co do integralności (odpowiedź walidowana kształtem, rozmiarem ≤ 64 KB i zakresem wartości); widzi IP i User-Agent telefonu, współrzędne budowy zaokrąglone do 0,05° i daty wpisów; bez ciasteczek i `Referer`. Najwyżej 10 zapytań na przejście, limit czasu 10 s. Osoba z kodem synchronizacji (T5) może zmienić lokalizację budowy albo wpisać dowolną pogodę w zakresie — mieści się w T5.

## 3. Przepływ danych

```
Urządzenie A ──WebRTC (DTLS, hasło = kod)──► Urządzenie B
      │  ▲                                        ▲
      │  └── nazwa pokoju (skrót kodu) ──► serwer sygnalizacyjny (widzi pokój i IP, nie treść)
      │
      ├──HTTPS, szyfrogram AES-GCM──► przekaźnik (widzi rozmiary, czasy, IP)
      │
      └──HTTPS, {key, at, enc}──► serwer powiadomień ──► usługa Web Push ──► service worker
                                                         (enc odszyfrowuje SW kluczem z IndexedDB)
```

## 4. Przeciwnicy i scenariusze

| Kod | Przeciwnik | Co może | Główna obrona | Otwarte |
|---|---|---|---|---|
| T1 | Znalazca albo złodziej odblokowanego telefonu | Czyta wszystko poza skarbcem | Blokada skarbca po czasie i przy ukryciu, ukrywanie kwot | Blokada całej aplikacji (S1.8) |
| T2 | Złośliwa treść (wklejka, import, udostępnienie, plik planu) | XSS → odczyt dokumentu i sekretów z `localStorage`, wysyłka na dowolny host | CSP z egzekwowanymi Trusted Types (S1.1, poza Firefoksem i starszym Safari), brak ujść HTML (strażnik), Mermaid w trybie `strict` i jako obraz `blob:` | `connect-src` |
| T3 | Operator albo włamywacz na przekaźniku | Analiza ruchu, usuwanie i cofanie wpisów, zapełnienie pokoju | Szyfrowanie, AAD z identyfikatorem pokoju, limity | Powtórzenie i cofnięcie stanu (S2.3) |
| T4 | Operator albo włamywacz na serwerze powiadomień | Wysyła fałszywe powiadomienia; treść niewidoczna (szyfrowana) | Token, lista hostów, szyfrowanie treści | Token na urządzenie (S3.2) |
| T5 | Osoba znająca kod synchronizacji (były współużytkownik, podejrzany QR) | Pełny odczyt i zapis zwykłych danych, łamanie hasła skarbca offline, wstrzyknięcie metadanych skarbca, dopisywanie i usuwanie wpisów `retired:*` i `vaultBlobs`, cofanie szyfrogramów notatek prywatnych, podrzucenie nieczytelnej notatki | Pin, walidacja, AAD, łańcuch opakowany bieżącym kluczem z kopią lokalną, znacznik „sprawdź treść”, odśmiecanie tylko według manifestu w szyfrogramie, wymiana kodu z wyrzuceniem urządzenia (S2.1) | Metadane skarbca w dokumencie, cofnięcie w obrębie epoki (patrz §6) |
| T6 | Atak na łańcuch dostaw (zależność npm, akcja CI) | Kod w paczce produkcyjnej | Plik blokady | S5 |
| T7 | Podsłuch w sieci | Nic (TLS, DTLS), o ile adresy są `https`/`wss` | `safeUrl.ts` | Wymuszenie schematu dla adresów serwerów (S1.2) |
| T8 | Utrata urządzenia albo danych | Brak dostępu | Kopie, kod awaryjny | — |
| T9 | Stara albo zmodyfikowana wersja klienta | Zapis w starym formacie, utrata nowych pól | Bramka formatu | Plan migracji |

**Poza zakresem:** złośliwe oprogramowanie na urządzeniu z dostępem do pamięci przeglądarki, przymus wobec użytkownika, błędy w przeglądarce i WebCrypto, ataki kanałem bocznym na sprzęt.

## 5. Ujścia HTML (S0.2, S1.6)

W `src/` nie ma żadnego ujścia HTML. Do S1.6 było jedno: SVG Mermaida wstawiane przez `dangerouslySetInnerHTML`. Teraz `MermaidBlock` zamienia SVG na `Blob` i pokazuje go jako `<img src="blob:…">` — skrypty i obsługa zdarzeń w SVG wczytanym jako obraz się nie wykonują, więc błąd w czyszczeniu Mermaida (`securityLevel: "strict"`, DOMPurify) nie kończy się XSS. Markdown, podgląd importu i nazwy plików renderuje React.

Koszt: diagramu nie da się zaznaczyć, a czcionki strony nie sięgają obrazu (stąd jawna czcionka systemowa i `htmlLabels: false` — WebKit nie rysuje `foreignObject` w obrazach SVG).

Pilnuje tego `src/lib/htmlSinkGuard.test.ts`: lista dozwolonych jest pusta, więc każde nowe `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `srcdoc`, `document.write`, `insertAdjacentHTML` lub `createContextualFragment` wymaga wpisu z uzasadnieniem i przeglądu tutaj.

## 6. Znane ograniczenia

- **Sekrety w `localStorage`.** Kod synchronizacji (`kaczy.sync.v1`), token powiadomień (`kaczy.push.token.v1`) i adres przekaźnika (`kaczy.relay.v1`) leżą jawnie, bo `y-webrtc` dostaje kod jako napis, a klucze przekaźnika wyprowadza się z tego samego kodu. XSS = utrata kodu. Do kopii JSON nie trafiają (`SETTINGS_KEYS` je pomija), raport diagnostyczny je wycina (`redact`).
- **`connect-src 'self' https: wss:`.** Adresy serwerów wpisuje użytkownik, więc listy hostów nie da się wpisać z góry. Zawężenie nie zamyka wycieku po XSS: kanały danych WebRTC i nawigacja (`location =`, `window.open`) są poza `connect-src`. Od S1.2 (2026-11-24) kod łączy się z serwerami użytkownika tylko przez `src/lib/net/endpoints.ts` (`https:`/`wss:`, nieszyfrowane tylko do pętli zwrotnej; reguła ESLint pilnuje reszty) — to chroni przed pomyłką w kodzie i `ws://` do obcego hosta, nie przed atakującym po XSS, który ma własny `fetch`.
- **Metadane skarbca w dokumencie.** `wrapped` i `salt` synchronizują się z dokumentem, więc każdy znający kod może łamać hasło skarbca offline. Chroni siła hasła (min. 12 znaków) i PBKDF2 600 000. Decyzja KR-1 w planie Skarbca.
- **Zachowany stary klucz skarbca (K2–K4).** Po resecie hasła kodem awaryjnym (KR-6) i po odzysku drugiego skarbca (wpis `foreign`) stary klucz danych żyje w łańcuchu 90 dni (do 180, gdy któraś notatka jest nieczytelna). W tym czasie stare hasło z kodem synchronizacji pozwala dopisać albo podmienić każdą notatkę prywatną, a sam kod — cofnąć ją do wycofanej epoki. Jedyną obroną jest znacznik „sprawdź treść” (klient sprzed K3 go nie pokazuje, sprzed K0 gubi przy edycji). Zwykła zmiana hasła usuwa wszystkie zachowane klucze, także `foreign` (decyzja 2026-11-29). Zwykła zmiana hasła starego klucza nie zachowuje (KR-5), a nagłówek sprzed niej nie jest proponowany jako „inny skarbiec” (K7, M-2).
- **Cofnięcie w obrębie epoki.** AAD szyfrogramu notatki to epoka i id, bez numeru wersji: osoba z kodem może po cichu podstawić starszy szyfrogram tej samej epoki. Nie ma znacznika. Przy plikach oznacza to utratę wpisu manifestu — blob dostaje wtedy świeżą karencję (K7, L-6) i znika po 7 dniach, jeśli nic go nie wskazuje.
- **Czego zwykła zmiana hasła nie unieważnia:** kopii dziennych (OPFS, 7 dni) i kopii JSON z dawnym nagłówkiem — przywrócenie kopii przywraca też dawne hasło i dawny kod awaryjny; poprzednich nagłówków (`kaczy.vault.pin.prev.v1`, do 180 dni) na innych urządzeniach, które pozwalają łamać stare hasło offline z pamięci urządzenia; stanu dokumentu u osoby, która zna kod.
- **Podrzucona nieczytelna notatka** (wystarczy kod synchronizacji) trzyma niepuste `failed`: bloby plików skarbca na tym urządzeniu nie są odśmiecane, wpisy łańcucha i poprzednie nagłówki żyją do 180 dni, a aplikacja może podpowiadać odzysk. Usunięcie takiej notatki przywraca normalny stan.
- **Dostępność łańcucha.** Wpisy `retired:*` w dokumencie można usuwać; kopia lokalna je odtwarza, ale tylko w obrębie jednej epoki i tylko na urządzeniu, które ją ma. Śmieci w łańcuchu są pomijane (do 256 wpisów o poprawnym kształcie), ponad ten próg zmiana hasła i odzysk drugiego skarbca odmawiają zapisu.
- **Pliki notatek prywatnych.** Jawne `vaultBlobs` ujawnia liczbę plików notatki i wspólne bloby duplikatów; długość blobu — rozmiar pliku. Osoba z kodem może dopisać cudze identyfikatory (do 40 na notatkę): przytrzyma nimi blob skarbca do 30 dni albo wymusi wysłanie pliku do 2 MB, jak przy podpisach i dowodach długów. Na urządzeniu, na którym skarbiec nie jest odblokowywany, bloby skarbca nie są odśmiecane.
- **Starsze klienty (T9) a skarbiec:** przy zmianie hasła nie przepakowują łańcucha (wpisy stają się nieodpakowywalne i są sprzątane); przed K0 gubią pola treści (`files`, `recovered`) przy edycji; ich odśmiecanie nie zna `vaultBlobs` i kasuje bloby skarbca — stąd bramki interfejsu plików (K6.3, §4.5 planu krypto): schemat 4 i `docFormat["vault-files"]`. Wersje ze schematem 3 (18.11–3.12) nie znają żetonu `v3`: widzą notatkę z plikami jako nieczytelną, a przy zmianie hasła proponują przeniesienie nieczytelnych do kosza — zgoda niszczy treść i klucze plików. Bramka chroni tylko przed urządzeniami widzianymi w 30 dniach (MG-3); urządzenie offline dłużej z wersją sprzed K6.3 (albo sprzed K0) może zniszczyć klucze plików. Warunek „30 dni od K0 i D4.1” uchylił właściciel 2026-12-04.
- **Cofnięcie żetonu a pliki (przegląd K6.3, N-2):** ktoś z kodem synchronizacji może podstawić starszy żeton notatki tej samej epoki (AAD bez wersji treści). Dla tekstu to utrata edycji, dla pliku — trwała utrata CEK (blob zostaje nieczytelny). Obrona: kopia zapasowa; lokalny dziennik CEK do rozważenia.
- **Pliki skarbca poza skarbcem:** pobrany plik i PDF otwarty w karcie przeglądarki nie podlegają blokadzie (karta jest zamykana przy blokadzie, plik w Pobranych zostaje).
- **Liczniki prób i wygaszanie liczone na urządzeniu.** Liczniki prób hasła (główny i drugiego skarbca) są w `localStorage` tej przeglądarki; równoległe próby w kilku kartach się ścigają. Termin 90/180 dni liczy zegar urządzenia i jego `failed`, więc urządzenie ze spóźnionym zegarem może przywrócić z kopii lokalnej wpis wygaszony gdzie indziej.
- **Kod krótki ma ok. 59 bitów** (12 znaków z 31) — tylko na życzenie i w starszych grupach; domyślny kod długi (28 znaków, D-W1) ma ok. 128,8 bitu. Przy krótkim kodzie PBKDF2 200 000 w `relayKeys.ts` daje ok. 2⁷⁷ operacji na zgadywanie offline. „Zmień kod” (Z-15.3) przenosi grupę na kod długi. Stałej soli w `relayKeys.ts` nie da się zmienić, bo identyfikator pokoju wynika z kodu.
- **Operator przekaźnika może wstrzymywać wpisy** — wykrywalne dopiero przy kontakcie z drugim urządzeniem inną drogą.

## 7. Przegląd roczny (S6.4)

**Ostatni przegląd: 2026-12-10** (Q-3 planu ostatecznego; poprzedni 2026-11-25, plan bezpieczeństwa z 15.11, punkty S0–S6). Następny: listopad 2027 albo wcześniej, po większej zmianie (nowy serwer, nowe ujście danych, zmiana szyfrowania).

- [ ] Sekcje 1–6 tego pliku zgadzają się z kodem (granice zaufania, przepływ danych, znane ograniczenia).
- [ ] Strażnik ujść HTML (`src/lib/htmlSinkGuard.test.ts`) ma tylko uzasadnione wyjątki. Polityka Trusted Types (`src/lib/trustedTypes.ts`) i CSP w `vercel.json`/`netlify.toml` nie mają nowych luzów.
- [ ] `npm audit` dla aplikacji i obu serwerów jest przejrzany, a Dependabot nie ma zaległych PR-ów.
- [ ] Wyjątki gitleaks (`.gitleaks.toml`) to nadal fałszywe alarmy.
- [ ] Procedury w `docs/reagowanie.md` są przećwiczone na sucho, a nazwy przycisków aktualne.
- [ ] Serwery: klucze VAPID i `PUSH_TOKEN` tylko ze zmiennych, dzienniki 7 dni, monitor `/health` działa (`deploy/README.md`).
- [ ] Parametry kryptografii (PBKDF2, długość kodu, klucze) są zgodne z bieżącymi zaleceniami OWASP.
- [ ] Data przeglądu wyżej jest zaktualizowana.

**Wynik przeglądu 2026-12-10 (Q-3 planu ostatecznego, po K6–K8, C5.1 i KSeF Etap 1):**

- **Sekcje 1–6.** Dopisane aktywa: dane zdrowotne z Health Connect i zaszyfrowany eksport faktur. Opis długości kodu poprawiony: domyślny kod ma ok. 128,8 bitu, a 59 bitów ma tylko kod krótki.
- **HTML, Trusted Types, CSP.** Strażnik ujść HTML ma pustą listę wyjątków. Od 2026-11-25 nie zmieniły się CSP (`vercel.json` = `netlify.toml`) ani polityka Trusted Types; jedyna zmiana w niej to usunięty `export`. Nazwa polityki `dompurify` zostaje, bo używa jej DOMPurify w Mermaid i jsPDF.
- **Zależności.** `npm audit`: 0 podatności w aplikacji (z zależnościami deweloperskimi) i w `push-server`, `relay-server`, `signaling-server`; `ksef-server` ma tylko skrypty. Dependabot: 0 otwartych alertów i PR-ów.
- **gitleaks.**
  - Zadanie `secrets` w CI padało na każdym pushu od 2026-11-28. Przyczyna: celowo złe hasło „zle-haslo-123456” w `privateNotes.k4.test.ts`, które reguła `generic-api-key` brała za klucz.
  - Dwa odciski są dopisane do `.gitleaksignore`. Pozostałe wyjątki to nadal fałszywe alarmy.
  - Lokalnie gitleaks nie był uruchamiany (brak programu), więc potwierdzeniem będzie następny przebieg CI.
- **Procedury.** Nazwy przycisków w `docs/reagowanie.md` istnieją w aplikacji. Kroki „wygeneruj nowy kod” wskazują teraz przycisk „Zmień kod” (Z-15.3). Ćwiczenia na sucho na telefonie nie było — zostaje do sesji z właścicielem.
- **Serwery.** W produkcji serwer powiadomień nie wstaje bez `VAPID_*` w zmiennych; plik z kluczami jest tylko do pracy lokalnej. Retencja dzienników i monitor `/health` są opisane w `deploy/README.md`. Działania monitora nie da się sprawdzić, dopóki serwery nie są wdrożone.
- **Kryptografia.**
  - Skarbiec i eksport faktur: PBKDF2-SHA-256 z 600 000 iteracji, zgodnie z zaleceniem OWASP dla SHA-256.
  - Klucze przekaźnika: 200 000 iteracji, ale wejściem jest losowy kod, nie hasło. Kod długi ma ok. 128,8 bitu, a krótki z tym kosztem daje ok. 2⁷⁷ operacji na zgadywanie offline.

## 8. Niesprawdzone

Zachowanie COOP z oknem passkey i `window.open` (wymaga przeglądarki), faktyczne limity wiadomości WebRTC w `y-webrtc`. Skarbiec: łańcuch wycofanych kluczy przy równoległych zapisach Yjs na prawdziwych urządzeniach (testy są na jednym dokumencie w pamięci); odszyfrowanie pliku 20 MB na telefonie (test 10 z §6 planu krypto, po K6.3). `tickStore` w serwerze powiadomień jest sprawdzony 2026-11-25 (wpisy znikają po wysyłce).

## Jawne ślady notatek prywatnych (2026-12-24)

Notatka zablokowana później zostaje jawna w plikach kopii dziennych (OPFS) do ich wygaśnięcia, a przypięta kopia nie wygasa. Aplikacja nie pokaże jej bez odblokowanego skarbca, ale osoba z dostępem do plików przeglądarki ją odczyta. Historia wersji, aliasy, pola własne i tytuły powiadomień są sprzątane (`src/lib/private/traces.ts`).
