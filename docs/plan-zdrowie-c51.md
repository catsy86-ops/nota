# C5.1 — kroki i tętno z telefonu (Health Connect): specyfikacja i stan (2026-11-29)

> **Status (2026-11-29):** zrobione w kodzie: warstwa danych, adapter, wtyczka `@capgo/capacitor-health` 8.13.0, manifest z minimalnym zakresem, polityka prywatności i blok w zakładce Trening (decyzje właściciela: wtyczka tak, polityka w APK, karta w „Trening”). **Zostaje budowa APK i próba na telefonie.** Plan źródłowy: `plan-cwiczenia-2026-11-15.md` (C5.1) i wymaganie z `plan-uzycia-fable-cz2-2026-11-17.md`: dane zdrowotne nie mogą trafić do Yjs.

## 1. Co ma robić

W APK (Android, powłoka Capacitor) karta „Kroki i tętno” w Ćwiczeniach pokazuje kroki dzienne i średnie tętno z ostatnich 7 dni, odczytane z Health Connect po zgodzie użytkownika. Nic nie jest wysyłane poza telefon. W PWA (przeglądarka, iPhone) karty nie ma.

## 2. Gdzie wolno zapisać dane (zrobione)

| Miejsce | Dane zdrowotne? | Dlaczego |
|---|---|---|
| `localStorage`, klucz `kaczy.health.v1` (`CWICZENIA.health`), flaga `sensitive` | **tak, tylko tu** | jedno urządzenie, poza pozostałymi kanałami |
| Yjs (dowolna mapa) | **nie** | idzie przekaźnikiem i P2P na wszystkie urządzenia grupy |
| Kopia JSON (`SETTINGS_KEYS`) | **nie** | klucz nie jest `backup`; `defineKey` odrzuca `backup` + `sensitive` naraz |
| Raport diagnostyczny | **nie** | klucze `sensitive` są z niego wyłączone |
| Przekaźnik, push, udostępnianie plików | **nie** | nie ma ścieżki, która by je czytała |

Zakres danych: dzień lokalny, `steps` (0–200 000), `avgHr` (20–250), najwyżej 30 dni (`HEALTH_DAYS_MAX`). Wartości spoza zakresu odpadają przy odczycie (`cleanHealth`). „Zapomnij dane zdrowotne” (`clearHealth`) kasuje wszystko z urządzenia.

Skutek dla użytkownika: po wymianie telefonu dane zdrowotne wracają z Health Connect (nie z kopii aplikacji).

## 3. Uprawnienia i wtyczka (do zrobienia)

- **Wtyczka:** `@capgo/capacitor-health` (MIT, linia 8.x zgodna z Capacitor 8; Health Connect na Androidzie 8+/API 26+, na Androidzie 14+ jest wbudowany). Alternatywa płatna: Capawesome. Przed dodaniem zależności: `security-reviewer` na pakiecie (nowa zależność natywna, dane zdrowotne) i sprawdzenie peer dependencies.
- **Manifest:** wtyczka dokłada `READ_` i `WRITE_` dla 10 typów danych (kroki, dystans, kalorie, tętno, waga, sen, oddech, saturacja, tętno spoczynkowe, HRV). Potrzebne są **tylko** `READ_STEPS` i `READ_HEART_RATE`. Pozostałe usunąć w manifeście aplikacji (`tools:node="remove"`) — najmniejszy możliwy zakres, bo uprawnienia zdrowotne są widoczne w sklepie i w Health Connect.
- **Zgoda w czasie działania:** `Health.requestAuthorization` dopiero po stuknięciu „Połącz z Health Connect” i po ekranie z wyjaśnieniem (po co, że dane zostają na telefonie). Odmowa = karta wraca do stanu „Połącz”, bez ponawiania w pętli.
- **Polityka prywatności:** Health Connect wymaga ekranu polityki przy „Prywatność” w oknie zgód. Plik `android/app/src/main/assets/public/privacypolicy.html` albo własny adres (`health_connect_privacy_policy_url`). Treść: czytamy kroki i tętno, zapisujemy lokalnie, nie wysyłamy, nie dzielimy, usuwanie jednym przyciskiem.
- **Odczyt:** `queryAggregated` (kroki: suma, tętno: średnia) za 7 dni, przy otwarciu karty i przy powrocie aplikacji na pierwszy plan; wynik przez `cleanHealth` → `saveHealthDays`. Nie odczytujemy w tle.

## 4. Interfejs (do zrobienia, po wtyczce)

Karta w „Trening” albo osobna zakładka „Aktywność”: stany **brak Health Connect** (odsyłacz do instalacji), **niepołączone** (przycisk), **połączone** (kroki dziś, średnia 7 dni, średnie tętno, „Zapomnij dane”). Widoczna tylko gdy `isNativeShell()`. Dostępność: liczby w tekście, nie tylko na wykresie.

## 5. Decyzje (właściciel, 2026-11-29)

1. Wtyczka `@capgo/capacitor-health` — **tak** (przegląd paczki: bez zależności, bez skryptów instalacyjnych, bez kodu sieciowego; MPL-2.0).
2. Polityka prywatności jako plik w APK — **tak** (`public/privacypolicy.html`).
3. Miejsce: zakładka **Trening**.
4. Budowa APK i próba na telefonie — do zrobienia przez właściciela (`npm run build:android`).

## 6. Stan i testy

Zrobione: `src/lib/health/model.ts` (typy, `cleanHealth`, `mergeDays`, `recentSummary`), `store.ts` (`getHealth`, `saveHealthDays`, `clearHealth`), klucz `CWICZENIA.health` (`src/lib/storage/names.ts`). Testy: `src/lib/health/health.test.ts` (klucz wrażliwy i poza kopią, czyszczenie, scalanie i limit 30 dni, średnie 7 dni, zapis i „zapomnij”, uszkodzona pamięć).
