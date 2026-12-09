# Plan: powiadomienia przy wyłączonej aplikacji — dopracowanie i rozbudowa (2026-12-04)

> **Cel:** przypomnienie przychodzi zawsze na czas — także gdy aplikacja jest zamknięta, telefon w trybie oszczędzania albo bez internetu — i daje się obsłużyć z samego powiadomienia.
> **Rozmiar:** S — do 1 h, M — pół dnia, L — dzień i więcej. **[W]** — właściciel, **[C]** — Claude.

## 0. Stan dziś

| Droga | Zamknięta aplikacja | Wymaga | Stan |
|---|---|---|---|
| **APK — alarmy telefonu** (ADR-8, `src/lib/reminders/nativeSink.ts`) | tak, bez internetu | APK | kod gotowy, APK próbny zbudowany 2026-12-04, **nie sprawdzony na telefonie**; horyzont 14 dni + wartownik |
| **PWA — Web Push** (`push-server/`, ADR-3/ADR-4) | tak | stale działający serwer | serwer gotowy lokalnie, **nie wdrożony** (SE-1) |
| PWA — powiadomienie z karty (`showSystemNotification`) | **nie** | otwarta karta | działa |

Wniosek: przy zamkniętej aplikacji bez serwera przypomnienia daje dziś tylko APK. Plan idzie dwoma torami: **A — APK** (bez serwera, najpierw) i **B — PWA** (zależne od hostingu).

## Tor A — APK (bez serwera)

| Nr | Punkt | Po co | Rozmiar |
|---|---|---|---|
| A1 [W] | Próba na telefonie wg `docs/plan-apk-2026-12-04.md` §5.2–5.4: alarm przy zamkniętej aplikacji, po restarcie, w trybie oszczędzania, przyciski przy zimnym starcie | bez tego reszta toru A nie ma sensu (ADR-8: przy porażce wracamy do Web Push) | S |
| A2 [C] ✅ 2026-12-04 (kod i kompilacja; próba na telefonie razem z A1) | **Ekran „Niezawodność”** w Ustawieniach → Powiadomienia: stan uprawnień (powiadomienia, dokładne alarmy, optymalizacja baterii) z przyciskiem otwierającym właściwy ekran systemu (`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, `ACTION_APP_NOTIFICATION_SETTINGS`); wskazówka dla Xiaomi/Samsung/Huawei („autostart”, „aplikacje uśpione”) po producencie z `Device.getInfo()` | najczęstsza przyczyna „nie przyszło” to oszczędzanie baterii producenta | M |
| A3 [C] ✅ 2026-12-04 — zamiast serii systemowych dłuższy horyzont APK: 60 dni, 400 alarmów (`on` nie zna końca serii, „Gotowe”, odłożenia ani ciszy; `every` nie budzi w Doze) | ~~**Serie zamiast pojedynczych alarmów:** przypomnienia cykliczne (codziennie, dni robocze, co tydzień) jako `schedule: { on: … }` / `every` wtyczki — system powtarza je sam, bez limitu 14 dni~~ | mniej alarmów w systemie, wartownik rzadziej potrzebny | M |
| A4 [C] ⏸ odpuszczone 2026-12-04 (decyzja właściciela): po A3 alarmy sięgają 60 dni, a runner nie widzi danych aplikacji (Yjs w IndexedDB WebView), więc nie złapie zmian z innych urządzeń — przedłużyłby tylko gotową listę, kosztem nowej zależności natywnej. Wrócić, jeśli A1 pokaże, że 60 dni nie wystarcza | ~~**Odświeżanie planu w tle:** `@capacitor/background-runner` (WorkManager, co ok. 12 h) przelicza horyzont z kopii planu zapisanej przez aplikację w `Preferences` (runner nie widzi IndexedDB WebView) | horyzont przesuwa się bez otwierania aplikacji; wartownik zostaje jako zapas~~ | L |
| A5 [C] ✅ 2026-12-04 (APK; wtyczka otwiera aplikację przy każdym przycisku — „bez otwierania” niemożliwe; PWA: Chrome nie ma pola odpowiedzi) | **Odpowiedź z powiadomienia** (`RemoteInput`, akcja z polem tekstowym): „Dopisz do Skrzynki”, „Odłóż do…” z wyborem godziny | obsługa bez otwierania aplikacji | M |
| A6 [C] ✅ 2026-12-04 częściowo: kanał z dźwiękiem budzika (alarm przed zmianą, notatka z wysokim priorytetem), domyślnie wyłączony; BEZ pełnego ekranu — wtyczka nie ma `setFullScreenIntent`, potrzebne byłoby własne planowanie alarmów w Javie | **Ważne jako budzik:** kategoria „pilne” (termin dziś, zmiana w Grafiku za 30 min) na kanale z pełnoekranowym powiadomieniem (`USE_FULL_SCREEN_INTENT`) i dźwiękiem alarmu; domyślnie wyłączone | nie przegapić rzeczy krytycznych | M |
| A7 [C] ✅ 2026-12-04 (z zapamiętanego planu, bez notatek — ich zaległe terminy strona pokazuje sama; `getDeliveredNotifications` nie daje godzin) | **Brakujące powiadomienia:** przy otwarciu porównać zaplanowane z dostarczonymi (`getDeliveredNotifications` + dziennik) i pokazać „2 przypomnienia przyszły, gdy telefon był wyłączony” z listą | użytkownik wie, co przegapił | S |

## Tor C — wspólne (APK i PWA)

| Nr | Punkt | Po co | Rozmiar |
|---|---|---|---|
| C1 [C] ✅ 2026-12-04 (bez osobnego okna weekendowego i bez „bez dźwięku” — termin przesuwa się na koniec ciszy) | **Godziny ciszy** (np. 22:00–6:30, osobno weekend): przypomnienie z tego okna przesuwa się na koniec ciszy albo idzie bez dźwięku; wyjątek dla kategorii „pilne” | dziś brak — przypomnienia w nocy | M |
| C2 [C] ✅ 2026-12-04 (serwis i dostawa „dziś” wchodzą do podsumowania, przypomnienia notatek zostają o swojej godzinie) | **Poranne podsumowanie** o wybranej godzinie: jedno powiadomienie „Dziś: 3 terminy, zmiana 7–15, 2 wizyty” zamiast kilku; stuknięcie otwiera „Dziś” | mniej szumu, plan dnia w jednym miejscu | M |
| C3 [C] ✅ 2026-12-04 (tylko APK; Web `tag` zastępuje, nie grupuje — Chrome na Androidzie zwija powiadomienia strony sam) | **Grupowanie** (Android `group` / Web `tag`): kilka przypomnień z jednej kategorii w jednym zwijanym powiadomieniu | porządek na liście powiadomień | S |
| C4 [C] ✅ 2026-12-04 (APK: akcje i powiadomienia zastane w zasobniku — Android nie podaje godziny pokazania) | **Historia powiadomień** w Ustawieniach (ostatnie 50: kiedy, co, jaka akcja) — lokalnie, bez treści notatek prywatnych | diagnoza „nie przyszło” i powrót do zamkniętego powiadomienia | S |
| C5 [C] ✅ 2026-12-04 (jeden przycisk z zapamiętanym czasem — Android i Chrome pokazują najwyżej 2–3 przyciski; wybór też w Ustawieniach) | **Odłóż — więcej opcji:** 10 min / 1 h / wieczorem / jutro rano, zapamiętany ostatni wybór | dziś jedno „odłóż” | S |
| C6 [C] ✅ 2026-12-09 (`nativePlan.test.ts`, `quiet.test.ts`; reszta pokrycia już była) | Testy: `nativePlan` (serie, cisza, podsumowanie, grupowanie), `push/schedule`, e2e Ustawień; opis w `docs/opis/powloka.md` | | M |

## Tor B — PWA (wymaga serwera)

| Nr | Punkt | Warunek | Rozmiar |
|---|---|---|---|
| B1 [W] | Decyzja SE-1: gdzie hostować `push-server` (np. mały VPS albo darmowy plan z cronem) | — | — |
| B2 [C] | Wdrożenie `push-server` z kluczami VAPID w sekretach, przegląd `security-reviewer` | B1 | M |
| B3 [C] | **Powiadomienie o zmianach z innego urządzenia** („Grafik zmieniony na laptopie”) — serwer wysyła pusty sygnał, aplikacja po wybudzeniu sama pobiera dane przez przekaźnik; treść nigdy nie przechodzi przez serwer push | B2 + przekaźnik | L |
| B4 [C] | Okresowa synchronizacja w tle (`periodicSync`, Chrome na Androidzie, zainstalowana PWA): odświeżenie planu raz na ok. 12 h | — (bez serwera, ale tylko Chrome i nieregularnie) | S |

## Kolejność

A1 [W] → C1 + C2 (największy zysk, działa w obu drogach) → A2 → A3 → C5, C3, C4, A7 → A5, A6 → A4 (największy koszt). Tor B po decyzji SE-1; B4 można wziąć wcześniej jako tani dodatek dla PWA.

## Dane i zgodność

C1, C2, C5: nowe ustawienia w `localStorage` (per urządzenie, jak `kaczy.alarms.v1`) — przed kodem `docs/dane-wersje.md`. A4: kopia planu w `Preferences` bez treści notatek prywatnych (tylko tytuły jawnych, jak dziś w alarmach). C4: dziennik lokalny z limitem, bez synchronizacji.
