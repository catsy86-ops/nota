# Roadmap

> Stan na 2026-12-17. Tylko to, co nadal otwarte, i decyzje, które dalej obowiązują.
> **Opis działających funkcji:** `opis.md` i `docs/opis/`. **Historia audytów i decyzji od 2026-09-22:**
> `docs-zrobione/roadmap-historia-2026-09-22-do-2026-12-09.md`. **Zrobione plany:** `docs-zrobione/README.md`.

## Plany w toku

| Plan | Co otwarte |
|---|---|
| `ostateczny.md` | **Plan nadrzędny od 2026-12-24:** naprawy, wygląd, ruch, wygoda, rozbudowa, wydanie 1.0, branże. Zbiera to, co zostało z planów niżej. |
| `docs/plan-praca-branze-2026-12-24.md` | Praca dla elektryka, cieśli i wykończeń: paczki branżowe, stawki GUS, fazy B0–B8. Bez kodu. |
| `docs/plan-ostateczny-2026-12-09.md` | Fale 0, 2 i 3 zamknięte, cały kod bez telefonu i decyzji zrobiony (2026-12-12). Zostaje Fala 1 (telefon) i Fala 4 (pomiary, decyzje). |
| `docs/plan-praca-2026-12-08.md` | Telefon: P3.2 i próba w rękawicach (P1.6 zmierzone w emulacji). |
| `docs/plan-powiadomienia-2026-12-04.md` | Telefon: A1. Po decyzji SE-1: tor B (B2–B4). |
| `docs/plan-apk-2026-12-04.md` | Część §5/§5a sprawdzona na emulatorze (2026-12-12, APK `notki-2360-466c0316`, nowy klucz). Zostaje telefon: bateria producenta, Health Connect, aparat, Skarbiec/passkey, ikona, 5a.2 i 5a.4–5a.12; zamknięcie §7. |
| `docs/plan-ksef-etap2.md` | Cały Etap 2 — czeka na token testowy KSeF i decyzje D-K3, D-K4. |
| `docs/plan-praca-w-pracy-2026-12-06.md` | W0.3: tydzień liczników u właściciela, potem drugi przegląd kolejności ekranu Budowa. |
| `docs/plan-co-zostalo-2026-12-02.md` | Zbiorczy spis rzeczy poza kodem (telefon, decyzje). |
| `docs/plan-wyglad-ux-2026-12-13.md` | **Wygląd i UX:** fazy 0–8 zrobione (2026-12-15); zostaje ręczne QA telefonu (grupa WG w liście Fali 1, klatki W-3, zestaw „Noc” w Safari). |
| `docs/plan-rozwoj-qol-2026-12-15.md` | Etapy 0–3 zrobione poza F-1, F-2, A-1 — przeniesione do planu końcowego. Etap 4 (R1, R2) już był (K3.2, K3.6). |
| `docs/plan-koncowy-2026-12-16.md` | **Plan końcowy 1.0:** Plany jak DWG FastView (PDF i DXF wektorowo, warstwy, pomiar z przyciąganiem, pinezki → Dziennik, porównanie wersji; P1–P8 zrobione 2026-12-17), domknięcie (F-2 zrobione; F-1, A-1, codzienne braki, B4 powiadomienia push), szlif całej aplikacji, wydanie 1.0 i jedna sesja na telefonie. Czeka: prawdziwy PDF/DXF z FastView od właściciela. |
| `docs/plan-praca-2026-12-23.md` | **Praca po analizie 23.12:** błędy A1–A3, stan i numer KSeF przy fakturze (A4, A5), usterki, pieniądze, ekrany; kolejność punktów PR, PL i KW. |
| `docs/plan-dopracowanie-2026-12-18.md` | **Dopracowanie wszystkich działów przed 1.0:** przegląd 11 działów agentami i wzorcami (Obsidian, Things, Todoist, Fieldwire, inFakt, Anki, Strong). Fale 0–5: obietnice P4–P6, błędy i utrata danych, wspólne fundamenty (dzień, kwoty, daty, parser terminów, szyfrowana kopia), usprawnienia działów razem z C1–C3, architektura i testy, wydajność. Decyzje 18.12: cały plan przed 1.0; notatka z terminem wychodzi ze Skrzynki. |

Bieżące zadania i pytania bez planu: `TODO.md`.

## Kod do zrobienia bez decyzji

- Wyszukiwanie: zrzut indeksu do IndexedDB (odłożone do pomiaru, który pokaże potrzebę). Indeks w Workerze już jest (`src/workers/search.worker.ts`, zapas w wątku głównym).

## Czeka na właściciela

- **Telefon:** jedna sesja QA (`docs/qa-praca-telefon.md`, Cykl 4 w `TODO.md`), pomiar pamięci pod `<Activity>` (3.5), Health Connect (C5.1), etykieta ze zdjęcia w Diecie (C4.5), iOS: S3.1 z `docs/TESTING.md`.
- **Hosting:** `push-server`, przekaźnik i aplikacja (Vercel/Netlify skonfigurowane, repo niepołączone). Od hostingu zależą: tor B powiadomień, KSeF z serwera, zawężenie `connect-src` w CSP.
- **Źródła:** więcej pytań do Nauki (P4.1, P4.4, P4.6).
- **Przegląd bezpieczeństwa:** lista kontrolna w `docs/model-zagrozen.md` (okresowa).
- **Monetyzacja:** rozmowy o cenie wg `docs/plan-monetyzacja-2026-12-04.md`; bez kodu płatności przed nimi.

## Nierozpoczęte kierunki (plan rozbudowy z 2026-10-23)

Fazy 0–4 i 6 zrobione. Faza 5 (bazy) zrobiona bez formuł i relacji (N-2: odłożone). Zostają, każda jako osobny projekt po decyzji o kolejności:

- **Faza 7** ✅ 2026-12-12 — folder `.md` na dysku w obie strony, za flagą `diskFolder` (`docs/opis/dane.md`). Zostaje: obrazy do `_zalaczniki/` (plan końcowy B1, F-1). Pola własne z dysku wracają do notatki z typem (liczba, data, wybór, wiele wyborów, pole wyboru) — test F-2 w `src/lib/folderSync/reconcile.test.ts` (2026-12-17).
- **Faza 8** ✅ 2026-12-12 — kanwa (JSON Canvas) za flagą `canvasBoard` (`docs/opis/notatki.md`). Zostaje: minimapa, eksport PNG, zaznaczanie wielu kart.
- **Faza 9** ✅ 2026-12-12 — szukanie po znaczeniu za flagą `meaningSearch`: model `multilingual-e5-small` int8 pobierany po zgodzie (Cache Storage, SHA-256), Worker z ONNX Runtime WASM, osadzenia w IndexedDB; hybryda RRF w wyszukiwarce, „Podobne notatki” z „Dodaj link”, podpowiedź folderu i etykiet w Skrzynce (`docs/opis/notatki.md`). Zostaje: próba na telefonie (czas na fragment), WebGPU, duplikaty jako krok scalania. Osobno: streszczenie wpisu modelem przeglądarki w Pracy (`src/lib/aiModel.ts`, B3.6).

## Decyzje, które dalej obowiązują

- **Bez konta i synchronizacji przez chmurę.** Urządzenia łączą się P2P, przez plik albo przez szyfrowany przekaźnik (E2E, bez konta).
- **Wersje notatek i bajty obrazów poza głównym `Y.Doc`.**
- **Bez współedycji z kursorami** — synchronizacja służy urządzeniom jednej osoby.
- **Bez automatycznych testów prawdziwego WebRTC.**
- **Bez pełnego okienkowania siatki notatek** — wystarcza `content-visibility` i render progresywny; wracamy, gdy pomiar na telefonie pokaże przewijanie poniżej 60 fps przy 300+ notatkach.
- **Własny serwer sygnalizacji nie jest domyślny** — lista adresów do ustawienia.
- **Web Push:** serwer `push-server/` istnieje, ale zostaje lokalnie do decyzji o hostingu (SE-1); APK ma własne alarmy.
- **Zgodność wersji:** przed zmianą formatu danych wszystkie urządzenia muszą mieć nową wersję (zasady w `docs/dane-wersje.md`).
- **Odłożone decyzje działów (2026-10-26):** webcal (K-2), formuły i relacje w notatkach (N-2), długi za skarbcem i inna waluta (Długi D-2, D-3), baza produktów w Ćwiczeniach (C-3), React Compiler tylko przy poprawie INP lub renderów (UI D-2).
- **Budżety paczki:** wejściowy JS ≤ 525 KB gzip, precache ≤ 5,15 MiB (`e2e/bundle.spec.ts`; 520 → 525 KB i 5,0 → 5,05 MiB 2026-12-19, 5,05 → 5,15 MiB 2026-12-23).
