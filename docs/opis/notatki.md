# Notatki

Część opisu technicznego Notatnika (spis: [`opis.md`](../../opis.md)). Stan bieżący, nie historia — przy zmianie funkcji poprawiaj jej opis.

## Notatki — zapisane widoki, porównanie wersji, opis na zdjęciu (nowy plan 2026-11-05, Etap 6)

Commit: d09405a1 (2026-11-05), na wip/mobile-fala1.

Plan: `docs-zrobione/nowyplan.md`, Etap 6 (6.1–6.3; źródła: Notatki 6.2, 5.1, 5.2). W tym samym commicie są poprawki z przeglądu bezpieczeństwa Etapu 5 (opis na końcu sekcji).

### Co robi, gdzie jest i jak działa

- **6.1 Zapisane widoki.**
  - Pasek boczny ma grupę „Widoki” pod Filtrami. Przycisk „Zapisz bieżący widok” (aktywny tylko na liście notatek: Notatki, folder, etykieta) zapisuje pod nazwą:
    - źródło (`ViewSource`: wszystkie, folder albo etykieta);
    - zapytanie wyszukiwarki;
    - układ, sortowanie i grupowanie;
    - filtry koloru, etykiety, przypomnienia i priorytetu.
  - Klik w widok ustawia te preferencje widoku (`setViewPref`) i przechodzi do źródła z zapytaniem (`openSavedView` w `Index.tsx`). Widok z folderem, którego już nie ma, pokazuje komunikat. Wiersz widoku świeci jako aktywny, gdy źródło, zapytanie, układ, sortowanie i grupowanie są takie same jak na ekranie. Zmiana nazwy i usuwanie (z „Cofnij”) są w menu wiersza.
  - Dane: mapa `views` w dokumencie Yjs (`src/lib/savedViews.ts`). Każdy widok to jedna wartość LWW (cały obiekt), synchronizowana między urządzeniami. Limit: 30 widoków, nazwa do 40 znaków. Wpis od peera przechodzi przez `sanitizeView`: nieznany układ, sortowanie czy grupowanie wracają do domyślnych, a wpis bez nazwy jest pomijany. Moduł jest na liście plików z dostępem do Yjs w `eslint.config.js`, jak `yPlans`.
  - Wiersz w pasku to uogólniony `SidebarFilterItem` (`kind="view"`, bez licznika), a przycisk to uogólniony `SidebarAddFolderButton` (`kind="view"`).
- **6.2 Porównanie wersji słowami.**
  - `src/lib/wordDiff.ts`: `diffWords` (LCS na tokenach słowo/odstęp, bez biblioteki; wspólny początek i koniec obcinane przed tablicą). Powyżej 2 mln komórek przechodzi na diff linii, żeby nie zamrozić karty.
  - `paragraphHunks` dzieli treść na akapity (pusta linia), układa wspólne i zmienione bloki. `restoreHunk` składa treść z jednym blokiem wziętym z wersji.
  - `VersionHistoryDialog.tsx`: przy rozwiniętej wersji przełącznik „Treść”, „Zmiany w tekście” i „Obok”:
    - „Zmiany w tekście” pokazuje usunięte słowa przekreślone na czerwonym tle, a dopisane podkreślone na zielonym. Kolor nie jest jedyną wskazówką.
    - „Obok” to bloki „Ta wersja” i „Teraz”, a przy każdej zmianie „Przywróć tylko ten akapit” (`onRestoreContent` z `NoteCardActions.tsx`, z „Cofnij”).
- **6.3 Opis na zdjęciu.** Galeria obrazów notatki w czytniku (`PhotoGalleryDialog`, właściwość `onAnnotate`) ma „Opisz na zdjęciu”. Przycisk otwiera `DrawingCanvas` z obrazem jako tłem. Zapis dodaje opisaną kopię tuż za oryginałem (`saveAnnotate` w `NoteReader.tsx`, `imageStore.putDataUrl`), a oryginał zostaje. Toast ma „Cofnij”. Przycisku nie ma w koszu ani w notatce prywatnej.

### Poprawki z przeglądu bezpieczeństwa Etapu 5 (agent `security-reviewer`)

- Przegląd nie znalazł nic krytycznego, wysokiego ani średniego. Poprawione drobne uwagi:
  - `openAttachment`: przy błędzie odczytu karta `about:blank` się zamyka.
  - Nazwy urządzeń od peera są bez znaków sterujących i formatujących (`cleanDeviceName` w `syncSeen.ts`, także w dymku „Połączono z” w `yjsSync.ts`).
  - `mergeSeen` nie zapisuje ponownie tych samych urządzeń częściej niż raz na minutę (awareness zmienia się często).
  - Limit `templateId` przy odczycie z Yjs jest ujednolicony z kopią (100 znaków).
- Do sprawdzenia ręcznie: czy CSP `object-src 'none'`, dziedziczona przez dokument `blob:`, nie blokuje wbudowanego podglądu PDF w Chromium na wdrożeniu. Polityki nie luzować.

### Ograniczenia i pułapki

- **Widoki są w pełnej kopii JSON** (sekcja `views`, `exportFullBackup` i `restoreFullBackup` w `exportNotes.ts`; scalanie przez `mergeViewsDump`, który waliduje każdy wpis). Przy resecie danych nie są kasowane osobno.
- **Otwarcie widoku zmienia globalne preferencje widoku** (układ, sortowanie, filtry) — tak jak ręczna zmiana w pasku narzędzi. Po wyjściu z widoku zostają.
- **Widoczne kolumny tabeli:** menu „Kolumny” nad tabelą, w jednym pasku z „Pola” (`NoteTable.tsx`, prop `actions` — przycisk „Pola” podaje `Index.tsx`; preferencja `tableHidden` w `viewPrefs.ts`, lista kluczy kolumn). Tytuł i „Zmieniono” nie chowają się. Zapisany widok zapamiętuje ukryte kolumny (`SavedView.tableHidden`). Test: `e2e/board-table.spec.ts`.
- **Dwie zmiany tego samego widoku naraz** (dwa urządzenia): zostaje jedna, cała.
- **Diff akapitów** porównuje całe akapity. Zmiana jednego słowa daje blok „zmieniony”, a przywrócenie bierze cały akapit z wersji.
- **Opisana kopia zdjęcia** to nowy obraz w `imageStore` (więcej miejsca). Usunięcie kopii nie rusza oryginału.

### Testy

- Vitest: `src/lib/wordDiff.test.ts` (składanie tekstu, wstawienia, długie teksty, akapity, przywrócenie jednego bloku), `savedViews.test.ts` (widok z bieżącego stanu, wpis od peera, projekcja mapy), `syncSeen.test.ts` (ograniczenie zapisów, znaki sterujące, `__proto__`).
- e2e: `e2e/etap6.spec.ts` (zmiany w tekście i „Obok” z przywróceniem akapitu, opis na zdjęciu, zapis i otwarcie widoku).

## Edytor CodeMirror 6 — krok 1a, bez podłączenia (plan rozbudowy, Faza 1, 2026-10-23)

### Co robi

- Na razie nic widocznego: komponent edytora Markdown na CodeMirror 6 gotowy do podłączenia za flagą `cmEditor` (Ustawienia → Ogólne → „Funkcje w przygotowaniu”). `NoteEditor` nadal używa zwykłego pola tekstowego.

### Gdzie jest

- `src/components/editor/cmExtensions.ts` — `buildCmExtensions(opts)`: czysta konfiguracja (historia, zaznaczenie, zawijanie, język Markdown, kolory składni, klawisze domyślne, placeholder, `spellcheck`, `aria-label`, motyw z tokenów `--foreground`/`--ring`/`--app-font`, tryb tylko do odczytu, `onChange`).
- `src/components/editor/CmEditor.tsx` — `CmEditor({ value, onChange, … })`: opakowanie o kształcie zwykłego pola.
- Zależności (wersje przypięte, starsze niż 2 tygodnie): `@codemirror/state` 6.7.6, `view` 6.43.13, `commands` 6.11.1, `language` 6.13.1, `lang-markdown` 6.5.2, `autocomplete` 6.20.3, `search` 6.7.2, `@lezer/markdown` 1.8.0.

### Jak działa i dlaczego

- **Widok tworzony raz.** Zmiana `value` z zewnątrz podmienia dokument; zmiana z klawiatury wraca przez `onChange` jako ta sama wartość, więc nie resetuje kursora.
- **Brak `indentWithTab`.** Tab zostaje w przeglądarce, żeby klawiatura nie utknęła w edytorze (dostępność).
- **`onChange` przez `useLatestRef`** — zmiana callbacku nie tworzy widoku od nowa.
- **Paczka.** Nic w aplikacji jeszcze nie importuje edytora, więc paczka startowa go nie zawiera. Podłączenie zrobi go leniwym (`lazy`).

### Ograniczenia i pułapki

- Nie ma jeszcze: podpowiedzi `[[`, menu `/`, `@`, skrótów z `editorKeys.ts`, przycisków formatowania, podglądu na żywo (dekoracje), synchronizacji z Yjs (`y-codemirror.next`). Każdy z tych punktów to osobny krok Fazy 1.
- Zewnętrzna zmiana `value` podmienia cały dokument i resetuje kursor. Dla notatek w Yjs (krok 1b) zastąpi to wiązanie `yCollab`.
- W jsdom CodeMirror zgłasza brak `getClientRects`; to szum testów, nie błąd logiki.

### Testy

- `src/components/editor/cmExtensions.test.ts` — stan i język, `onChange`, tryb tylko do odczytu, atrybuty `spellcheck`/`aria-label`.
- `src/components/editor/CmEditor.test.tsx` — render z wartością, zewnętrzna zmiana wartości.

### Commity

- Nie zacommitowane (2026-10-23): krok 1a, czeka na podłączenie za flagą.

## Notatki — stan aktualny (kafel, edytor, czytnik, kompozytor, lista, wyszukiwanie, właściwości)

Dział opisany w jednym miejscu. Refaktor `Index.tsx` i `NoteCard.tsx` (etapy 4 planu) jest uwzględniony jako struktura kodu, nie jako historia.

### Co robi

- **Kafel notatki** (`NoteCard`): tryb podglądu (okładka, tytuł z ikoną i kłódką, treść albo fragment trafienia, lista zadań, etykiety, przypomnienie, priorytet, załączniki, „Gotowe”/„Jutro” przy zaległym terminie, link zwrotny, podstrony, odliczanie kosza z „Przywróć”, czas czytania) oraz tryb edycji w kaflu. Przypięcie, kolor, przypomnienie, priorytet, archiwizacja i usuwanie są na stopce (mysz) albo w arkuszu „⋯” (dotyk). „Więcej opcji” zawiera resztę: ikona, ulubione, szerokość, większy tekst, blokada, podstrona, obraz, rysunek, etykiety, folder, prywatna, udostępnij, wersje, prezentacja, duplikat, kopiuj jako Markdown (nie dla notatek prywatnych).
- **Edycja w kaflu:** tytuł, treść, lista zadań, autozapis, „Zapisz”, zapis przy zamknięciu, skróty w polu treści (Ctrl+F/H, lista, Tab, Alt+↑/↓), podpowiedzi `[[` i `/`, pasek formatowania, podgląd Markdown.
- **Pełny edytor** (na telefonie każde otwarcie notatki, na komputerze „Pełny ekran”): okno rośnie z kafla, który stuknięto, i przy zamknięciu wraca do niego. U góry pasek koloru notatki; nagłówek dostaje cień po przewinięciu treści.
- **Gesty na dotyku:** przesunięcie w prawo przypina (albo odpina), w lewo archiwizuje (w Archiwum przywraca). Po przypięciu dymek „Przypięto”/„Odpięto” z „Cofnij”. Przytrzymanie 450 ms zaznacza kafel. Kosz nie ma gestu. Przy myszy: przechył 3D, gdy włączony w ustawieniach i bez redukcji ruchu.
- **Efekty:** animacja wyjścia (kosz, archiwum), iskra „klik pinezki” przy przypięciu, pieczątka „gotowe” po odhaczeniu ostatniego zadania. Przy redukcji ruchu bez przechyłu, animacji i iskier.
- **Obrazy kafla:** „Dodaj obrazek” (w „Więcej opcji”), wklejony zrzut do pola treści, rysunek z płótna, usuwanie z „Cofnij”.
- **Czytnik** (`NoteReader`): podgląd i pełny ekran. ←/→ i przyciski „Poprzednia/Następna notatka” przechodzą po widocznej liście (bez notatek prywatnych); ←/→ są ignorowane w polach tekstowych i przy modyfikatorach.
- **Kompozytor nowej notatki** (`AddNoteBar`): zwinięty pasek to kafelek z bursztynowym plusem; rozwinięty ma pole tytułu (`TitleField`, zawija się), treść, rozpoznawanie fraz (`#etykieta`, `@folder`, `!`/`!!`, daty „jutro 9:00”, „za 2h”), „Odłóż” na listę roboczą szkiców, wklejanie HTML jako Markdown.
- **Lista robocza szkiców:** „Odłóż” zapisuje szkic na listę (rząd „Odłożone” nad tytułem); kliknięcie wznawia, „×” usuwa z „Cofnij”. Limit 20, najstarszy odpada. Lokalna dla przeglądarki.
- **Lista (checklista):** każda nieodhaczona pozycja ma „Przesuń w górę/w dół” (wyłączane na krawędzi, na komputerze po najechaniu, na dotyku zawsze). Alt+↑/↓ działa jak dotąd. Pozycję da się też przeciągnąć za uchwyt myszą i palcem (`SortableOpenRow` w `src/components/ChecklistEditor.tsx`, dnd-kit; nowy plan 5.2).
- **Scalanie zaznaczonych notatek:** przycisk „Scal zaznaczone w jedną notatkę” na pasku zbiorczym (tylko lista). Pierwsza notatka dostaje treść pozostałych (pogrubiony tytuł, oddzielone `---`), etykiety, obrazy, załączniki, listy, najwyższy priorytet; termin pierwszej, a gdy go nie ma — najwcześniejszy z pozostałych. Pozostałe idą do kosza. „Cofnij” przywraca wszystko. Odmowa: mniej niż 2 notatki, prywatna, tylko do odczytu, archiwum, kosz, podstrony, otwarty edytor celu.
- **Udostępnianie z innej aplikacji** (Share Target): „Udostępnij → G” tworzy notatkę. Tekst i link do treści (link bez dubla). Obrazy stają się zdjęciami, PDF załącznikiem; inne typy są pomijane z komunikatem. Service worker (`public/sw-share.js`) przyjmuje do 30 plików, każdy do 10 MB, razem do 50 MB. Resztę pomija, a aplikacja mówi o tym w dymku (`skipped` w meta, `SharedInbox.skipped`). **Ochrona przed obcą stroną (Plan-nowy 1.8, 2026-11-03):** (1) POST `/share` z nagłówkiem `Origin` innej domeny SW przekierowuje na `/` i nic nie zapisuje. `Sec-Fetch-Site` nie dochodzi do SW, a `Origin` tak. Przepuszczane są: nasz origin, `null` i brak nagłówka, bo tak wygląda „Udostępnij” z systemu. Zostaje luka: strona z nieprzezroczystym originem (piaskownica, `data:`) też wysyła `null`. (2) GET `/share?title=&text=&url=` (zakładka-clipper, stare instalacje, dowolny link) nie zapisuje od razu. Pokazuje dymek „Zapisać w NOTKACH?” z „Zapisz” i „Pomiń” na 30 s (`useLaunchIntents.ts`). Clipper ma przez to jedno stuknięcie więcej. **Sprzątanie (Plan-nowy 1.10):** każdy wpis w `share-inbox-v1` ma nagłówek `x-at`. Po 10 s od startu `sweepShareInbox` (`src/lib/shareInbox.ts`) kasuje wpisy starsze niż godzina albo bez `x-at`. Testy: `shareInbox.test.ts` („sweepShareInbox”), e2e `share-files.spec.ts` („POST na /share z obcej strony nie zapisuje niczego”, strona `obca.test` z `page.route`), `routes.spec.ts` („Zapisać?” i „Pomiń”), `pwa.spec.ts`.
- **Skróty PWA** (przytrzymanie ikony): Nowa notatka, Wpis z budowy, Wpis głosowy, Grafik, Szukaj, Nowa lista, Dziś, Przypomnienia. Kolejność celowa: Android pokazuje kilka pierwszych.
- **Wyszukiwanie:** trafienia zaznaczone w tytule kafla; przy trafieniu tylko w treści kafel pokazuje fragment z zaznaczeniem. Dopasowanie bez ogonków i wielkości liter („zolw” zaznacza „żółw”). Słowa muszą wystąpić wszystkie (AND), kolejność bez znaczenia; prefiksy i literówki działają („zakup” znajduje „zakupy”). Trafność liczy się z wagami pól: tytuł 4, aliasy 3, etykiety 2, pozycje listy 1,5, treść 1. Pole „Szukaj notatek...” ma stałą etykietę; podpowiedzi operatorów (`etykieta:`, `ma:`, `starsze:`, `pole:`) pokazują się w zdaniu pustego wyniku. Operatory `alias:x` (notatka ma alias), `link:x` (notatka linkuje `[[x]]`) i `zadanie:otwarte` (= `lista:otwarte`) zawężają pulę. `ścieżka:Praca/Budowa` (`path:`, `sciezka:`) dopasowuje folder o dokładnie tej ścieżce od korzenia, bez podfolderów (w odróżnieniu od `folder:`, który je obejmuje); spacje wokół `/` są ignorowane, wartość ze spacją w cudzysłowie. Porównania pól: `pole:Cena>5`, `<`, `>=`, `<=` — liczby numerycznie (przecinek i kropka), daty ISO i tekst leksykalnie po `fold`; notatka bez wartości w polu nie pasuje. **Nagłówki i bloki w palecie poleceń** (`Ctrl+K`): przy wpisanym tekście grupa „Nagłówki i bloki” pokazuje nagłówki (`#`) i bloki z `^id`, które zawierają wszystkie słowa (AND, bez ogonków, bez wielkości liter), z nazwą notatki po prawej. Wybór otwiera notatkę i przewija do sekcji (`requestHeading` z tekstem nagłówka albo `^id`). Grupa respektuje operatory (`etykieta:`, `folder:` itd.), ale nie używa indeksu MiniSearch — to zwykłe dopasowanie linia po linii, limit 20 trafień. Logika w `src/lib/sectionHits.ts` (`sectionHits`), wpis w `src/components/CommandPalette.tsx`. Zablokowane notatki są pomijane. Testy: `src/lib/sectionHits.test.ts` (8).
- **Wyszukiwanie w czytniku (2026-12-29):** otwarta notatka zaznacza trafienia tak samo jak kafle, bez ogonków i wielkości liter, w tytule, pozycjach listy i we fragmentach „Pasuje do:”. Kafle i czytnik korzystają z `src/lib/searchHighlight.ts` (`matchParts`, `matchSnippets`, `firstSnippet`) i `Marked` (`src/components/SearchMarks.tsx`); zakresy wracają do oryginalnego tekstu, także w NFD. Treść notatki pod spodem nie ma zaznaczeń. Testy: `searchHighlight.test.ts`, `NoteReader.highlight.test.tsx`.
- **Widok:** trzy ikony po prawej w nagłówku (układ, sortowanie, filtry) na jasnej kartce. W stylu Zeszyt pasek nagłówka ma tylko cienką kreskę. Liczba notatek przy nagłówku grupy jest pieczątką (obwódka). Kafel ma promień `rounded-card` (16 px); uniesienie przy najechaniu tylko dla myszy.
- **Puste stany:** każdy pusty widok (Notatki, Archiwum, Kosz, Przypomnienia, Kalendarz, Grafik, Dziś, Tydzień, etykieta, folder, Skrzynka) ma nagłówek i zdanie z następnym krokiem. Jeden główny przycisk (N-3, 2026-10-26): w Notatkach „Napisz pierwszą notatkę” (inna nazwa, żeby nie dublować „Nowa notatka” z kompozytora), w pozostałych „Nowa notatka” (`EmptyState.tsx`, `onNew`). Dawniej w Notatkach bez przycisku.
- **Właściwości notatek** (pola własne): tekst, liczba, data, wybór z listy. Okno „Pola notatek” nad tabelą; wartości wpisuje się w komórki tabeli (kolumna na każde pole). Sortowanie po polu (nagłówek kolumny, menu „Sortuj wg”), filtr `pole:Nazwa=wartość`, wiersz „Nazwa: wartość” pod tytułem na telefonie, sekcja „Pola” w czytniku, eksport (Markdown wiersz `*Pole: …*`, ZIP klucz `props`), import z ZIP-a (dopasowanie po nazwie, typ z wartości).
- **Podział widoku w Index:** `Index.tsx` (ok. 960 linii) zostawia stan okien (paleta, ustawienia, statystyki) i widoki.

### Gdzie jest

**Kafel (`NoteCard` i hooki):**
- `src/components/NoteCard.tsx` — otoczka kafla: przechył, `motion.div`, stany okien, `renderEditor(full)`, `useLatch` dla leniwego montowania.
- `src/components/NoteCardBody.tsx` — tryb podglądu (`BACKLINKS_SHOWN`, `subpage`, `trashCountdown`, „Gotowe”/„Jutro”).
- **Data i czas w formularzu nowej notatki.** `AddNoteBar.tsx` pokazuje nad narzędziami „Data i czas: 14 paź 2026, 12:00” (`<time dateTime>`). Wartość `openedAt` ustawia się przy każdym otwarciu formularza (`useEffect` na `expanded`). Zapis nie zmienia `createdAt` — w modelu danych nie ma pola na datę wpisaną ręcznie. Test: `e2e/composer-datetime.spec.ts`.
- **Godzina zawsze przy terminie.** `formatReminderShort` (`src/lib/reminderTime.ts`) pokazuje godzinę także przy „Cały dzień” (stoi na 9:00): „dziś, 09:00”, „jutro, 09:00”, „25 paź, 09:00”. Parametr `allDay` usunięty. Testy: `src/lib/reminderTime.test.ts`; e2e `calendar-phase2`, `entry-check`, `report-nudge`, `site-service`, `card-reminder-edit`.
- **QoL partia 3 (plan z audytu).** Paleta: „Utwórz notatkę „X”” przekazuje wpisany tekst jako tytuł (`CommandPalette.tsx` → `Index.tsx` `expandAddNote(action, prefill)` → `AddNoteBar` `expand`). Test: `e2e/palette-new-note-title.spec.ts`.
- **Skróty do Ustawień i Statystyk:** Ctrl+, i Alt+I (`useGlobalShortcuts.ts`, dialog skrótów). Test: `e2e/shortcuts-settings-stats.spec.ts`.
- **Dziennik budowy, pusty wpis:** komunikat przy polu (`role=alert`, `aria-invalid`, `aria-describedby`), znika przy pisaniu; blokada podwójnego zapisu (`JournalEntrySheet.tsx`). Test: `e2e/journal-empty-entry.spec.ts`.
- **Kompozytor, podwójny zapis** (`commit` w `AddNoteBar.tsx`): dwa Ctrl+Enter oddalone o kilka ms tworzyły dwie notatki (w około połowie przebiegów e2e). Blokada zwalniana `setTimeout(0)` nie wystarczała. Teraz `draftKey` (JSON tytułu, treści, obrazów, załączników, listy, `useMemo`) jest zapamiętywany w `committedRef` po zapisie, a powtórne wywołanie z tą samą migawką jest pomijane. Migawkę kasuje efekt, gdy pojawi się niepusty szkic (pisanie, prefill z palety, wznowienie, dyktowanie), a nie samo `reset` po zapisie. Pusty szkic to stała `EMPTY_DRAFT_KEY` na poziomie modułu. Przy okazji dopisane brakujące zależności `reminderAllDay` i `images`/`attachments`/`checklist` w `commit`. Test: `e2e/composer-double-save.spec.ts` (8/8 powtórzeń po poprawce).
- **Esc w kompozytorze zapisuje i zamyka** (jak Ctrl+Enter i klik poza edytorem); puste szkice nic nie tworzą (`AddNoteBar.tsx`, `handleClose`). Test: `e2e/composer-escape-saves.spec.ts`. Test „podpowiadają” w `composer.spec.ts` bywa niestabilny pod obciążeniem zestawu, przechodzi osobno.
- **„Wstecz” na telefonie zapisuje i zamyka nową notatkę**, jak Esc; pusta nie powstaje (decyzja właściciela 2026-12-28). Notatka prywatna przy zablokowanym skarbcu tylko się zwija, a tekst wraca po „+”. Test: `e2e/mobile.spec.ts`.
- **Widżet jako osobny skrót PWA:** wpis „Na dziś” (`/widget`) na końcu listy skrótów w `public/manifest.webmanifest` (na końcu, bo Android pokazuje tylko kilka pierwszych). Test: `src/lib/manifest.test.ts`, `e2e/grid-reminder-key.spec.ts`.
- **Klawisz R na kaflu** otwiera okno przypomnienia tego kafla: klika ten sam przycisk dzwonka (`NoteGrid.tsx`, `onOpenReminder`; `gridKeyboardNav.ts`). Test: `e2e/grid-reminder-key.spec.ts`.
- **Nauka: pytania liczbowe z kalkulatorów (Etap 4 § 4.4).** `lib/study/calcQuestions.ts`: trzy pytania liczone tymi samymi funkcjami co kalkulatory (próba 1,5×, spadek 2% na 10 m, pojemność rury 20×2), dołączone do puli quizu w `store.ts` (`studyLists`). Testy: `src/lib/study/calcQuestions.test.ts`; przy zmianie liczby pytań zaktualizowane `customStore.test.ts` i `e2e/study.spec.ts` (runda na temat "Spadki" ma dwa pytania, kolejność losowa).
- **Nauka: rozwiązany problem → własne pytanie (Etap 4 § 4.2).** Przycisk "Zamień w pytanie" przy rozwiązanym problemie z opisem i sposobem naprawy (`JournalItem.tsx`) wysyła zdarzenie `kaczy:study-custom-prefill` (`lib/study/customPrefill.ts`). Jedyny dialog "Moje pytania" w `StudyView.tsx` otwiera się z wypełnionym pytaniem i poprawną odpowiedzią; trzy błędne odpowiedzi trzeba dopisać. Test: `e2e/problem-to-question.spec.ts`.
- **Etap 5, testy (§5.6), dalej.** Dodane testy dla `lib/study/draft.ts` (odporność szkicu na zepsute dane) i `lib/study/sites.ts` (`cleanSite`, katalog budów bez duplikatów): `src/lib/study/draftSites.test.ts`.
- **Etap 5, testy (§5.6).** Dodane testy dla `lib/study/reportLink.ts` (parametr raportu) i `lib/study/siteKey.ts` (klucz budowy niezależny od ogonków). Pozostałe moduły bez testów: `sites`, `draft`, `entrySheet`, `toNote`, `entryCheckStore`, `images`.
- **Nauka: podpowiedź "Umiem" (Etap 4 § 4.1).** Temat z trafnością co najmniej 90% przy co najmniej 10 odpowiedziach (`suggestsDone` w `lib/study/stats.ts`) dostaje na karcie tablicy propozycję "Oznacz jako Umiem". Nie przenosi sam — tylko klik. Testy: `src/lib/study/suggestDone.test.ts`, `e2e/study-board-focus.spec.ts`.
- **Nauka: zapamiętana kolumna tablicy na telefonie (Etap 4 § D4).** Wybór kolumny (`phoneCol` w `StudyBoard.tsx`) zapisuje się w `localStorage` pod `kaczy.study.boardColumn.v1` i wraca po przejściu do innego widoku. Odczyt i zapis chronione przed błędem pamięci.
- **Region aria-live w Grafiku (audyt UI, pkt 9).** Jeden region `role="status"` (`announce`) ogłasza akcje na dniach i zmianę tygodnia lub miesiąca (efekt na `periodLabel` w `ShiftsView.tsx`), niezależnie od przycisku, gestu czy skrótu. Drugi region usunięty. Do potwierdzenia w czytniku ekranu. Test `shifts.spec.ts` "paleta poleceń znajduje dzień" czekał za krótko na zamontowanie aplikacji przed Ctrl+K; poprawione (czeka na przycisk "Zapisz notatkę...").
- **UI, partia 3 (pkt 6 i 7).** Promienie: przyciski i ikony przycisków używają tokenów `rounded-control`, pasek Grafiku `rounded-field`, a przyciski tematów na tablicy `rounded-control` (`ui/button.tsx`, `ui/icon-button.tsx`, `StudyBoard.tsx`, `ShiftsView.tsx`); wartości tokenów są takie same jak klasy Tailwinda, więc wygląd bez zmian. Chipy: wspólne tony w `src/components/ui/chip.ts` (`CHIP_NEUTRAL`, `CHIP_ACCENT`); linki na kafelku używają neutralnego (zamiast `bg-foreground/5`), etap w dzienniku akcentowego. Testy: `e2e/card*.spec.ts`, `e2e/journal-*.spec.ts`, `e2e/shifts-grid.spec.ts`, `e2e/mobile-layout.spec.ts`.
- **UI, partia 4 (wg audytu, pkt 8).** Treść kafla notatki dostaje fokus (`tabIndex`) i otwiera się Enterem lub Spacją przez ten sam klik (`NoteCard.tsx`); widoczny obrys fokusa. Test: `e2e/card-keyboard-open.spec.ts`. Region `aria-live` (pkt 9) nie zmieniony: wymaga sprawdzenia w czytniku ekranu.
- **UI, partia 3 (wg audytu, pkt 5).** Pasek narzędzi Grafiku ma jedną stałą `TOOLBAR_BTN` (`src/components/shifts/shiftControlStyles.ts`, od G3.2 wspólna dla widoku i menu eksportu) zamiast sześciu kopii; wszystkie przyciski mają wysokość h-10 (wcześniej jeden h-9). Testy: `e2e/shifts*.spec.ts`, `e2e/touch-targets.spec.ts`. Chipy kafla (pkt 6) i promienie (pkt 7) czekają na przegląd wizualny.
- **UI, partia 2 (wg audytu).** Wersalikowe nagłówki grup mają jedną klasę `.section-caps` (`index.css`) zamiast czterech przepisów; pola tekstowe mają pełny fokus `ring-ring` zamiast `ring-primary/30`; rozmiary poza skalą (`text-[11px]`, `text-[0.65rem]`, `text-[0.875rem]`) zmapowane na `text-2xs`/`text-sm`. Testy: `e2e/study.spec.ts`, `e2e/touch-targets.spec.ts`, `e2e/mobile-layout.spec.ts`, `e2e/card*.spec.ts`.
- **Dostępność i dotyk (audyt UI, pierwsza partia).** Przyciski tylko z `title` dostały `aria-label` (`LabelPicker`, `PriorityPicker`, `ReminderPicker`; `title` zostaje, bo skrót R na kaflu go używa). Przycisk dodawania etykiety ma 44 px na dotyku. Pola checklisty mają widoczny fokus, a na dotyku min. 16 px (brak zoomu na iOS, `index.css`).
- **Nauka: edycja własnego pytania (Etap 4 § P6).** W "Moje pytania" przycisk "Edytuj" wypełnia formularz; zapis (`updateCustomQuestion`, `yStudy.updateCustom`) podmienia treść pod tym samym id, więc powtórki i błędy zostają. Testy: `e2e/study-custom-edit.spec.ts`, `e2e/study-custom.spec.ts`.
- **Nauka: Ćwicz ze statystyk (Etap 4 § D1).** W oknie statystyk (`StudyStats.tsx`) przycisk "Ćwicz" zamyka okno i otwiera quiz (`StudyView.tsx`, `onPractice`). Wynik quizu ma już "Na dziś" i "Jeszcze raz". Test: `e2e/stats-practice.spec.ts`.
- **Nauka: szkielet przy wczytywaniu (Etap 4 § D3).** Zamiast pustego ekranu przy wczytywaniu Yjs `StudyView` pokazuje dwie karty-szkielety (`StudySkeleton`, `CardSkeleton`). Testy: `e2e/study.spec.ts`, `e2e/study-delivery.spec.ts`.
- **Nauka: podpowiedź "Dodaj własne" przy słabym temacie (Etap 4 § D2).** Karta tematu na tablicy (`StudyBoard.tsx`, `TopicCard`) pokazuje podpowiedź, gdy temat ma co najwyżej dwa pytania (wbudowane z `QUESTIONS` plus własne z `study.custom`), i otwiera dialog "Moje pytania". Testy: `e2e/study-custom.spec.ts`, `e2e/study-board-focus.spec.ts`.
- **Etap 5, podział plików (§5.5), 2/3.** Wiersz przypomnienia (`ReminderRow` i mapa ikon) wydzielony z `StudyJournal.tsx` do `src/components/study/ReminderRow.tsx`. Test `e2e/study-delivery.spec.ts` czeka na sekcję Dziś do 30 s (wolne wczytywanie na obciążonym dysku).
- **Dane Nauki w Yjs (Etap 6 planu, opcje A i B).** Analiza i opcje: `docs-zrobione/plan-dane-yjs-2026-10-25.md`.
  - *Potwierdzenie przy przywracaniu.* Okno „Przywrócić ten backup?” (`src/components/settings/BackupSettings.tsx`) pokazuje ostrzeżenie, gdy zaznaczona jest „Praca i dziennik z budowy”: zastąpi dane także na sparowanych urządzeniach.
  - *Karta budowy jako mapa pól.* `studySites` przechowuje kartę jako `Y.Map` pól (`src/lib/study/yStudy.ts`, `readCard`, `writeCard(id, card)`). Zapis zmienia tylko pola, które się różnią. Dwa telefony zmieniające różne pola karty nie nadpisują się. Stary zapis (zwykły obiekt) nadal się czyta i przechodzi na mapę przy pierwszym zapisie.
  - *Odhaczenia wpisu jako mapa.* `checked` wpisu dziennika to `Y.Map` `id → true` (`setEntryField`). Kolejność nie ma znaczenia.
  - *Zdjęcia i kształtki jako uporządkowane listy (wersja 2).* `images` i `fittings` wpisu to `Y.Array` (`setOrderedList`): zapis usuwa pozycje, których nie ma, i wstawia brakujące na właściwe miejsca, więc zdjęcia dodane na dwóch telefonach zostają obie, a kolejność się zachowuje. Stare zapisy (zwykła tablica) czyta się bez zmian i zamieniają się na `Y.Array` przy pierwszej zmianie wpisu (migracja leniwa).
  - *Odczyt.* `journalFields` (`src/lib/study/journalFields.ts`) zwraca zwykłe obiekty i tablice, więc `cleanEntry`, raporty, kopie i `journalRefsIn` (odśmiecanie zdjęć) nie wiedzą o `yjs`.
  - *Wersja dumpa.* `StudyDump.version` to teraz `1 | 2`; zapis daje `2`. Kształt kopii się nie zmienił (tablice i mapy jak dotąd), więc kopie wersji 1 wczytują się bez zmian.
  - Testy: `src/lib/study/yStudy.test.ts` (karty budów, odhaczenia, zdjęcia: dwa telefony, kolejność, usuwanie, stary zapis).

- **Etap 4, szukanie na liście kontrolnej (4.5).** Pole „Szukaj na liście kontrolnej” nad modułami w zakładce „Lista kontrolna” (`src/components/study/StudyChecklist.tsx`). Szuka w punkcie, ryzyku i temacie; porównuje przez `fold` z `src/lib/study/siteKey.ts`, więc „szczelnosc” znajduje „szczelność”. Filtr łączy się z „Tylko punkty krytyczne”. Bez trafień pokazuje komunikat ze słowem wyszukiwanym. Licznik postępu nadal liczy wszystkie punkty. Zakres: tylko lista kontrolna; pytań quizu nie przeszukuje. Test: `e2e/study-checklist-search.spec.ts`.
- **Etap 3, nazwy i liczniki (3.5, 3.6).** Nagłówek działu na zakładkach innych niż Dziennik to „Nauka” (było „Nauka: instalacje wod-kan”), w `StudyView.tsx`; Dziennik nie ma własnego nagłówka od planu wyglądu 2026-11-01 (tytuł „Praca” w główce kartki, „Dziennik” w zakładce). Liczniki kolumn tablicy (`StudyBoard.tsx`, `count-*`) są w pełnym kontraście, na tle `bg-background`, zamiast przytłumionych 70 %. Pozostałe punkty Etapu 3 były już w kodzie: pieczątka OTWARTY, pigułki arkusza, kratki quizu, obwódka kratek dni, galeria, `Wpis z budowy`, jedno „Otwarte”. Testy: `e2e/study.spec.ts` (31/31), `src/components/study` (48/48).
- **Etap 5, podział plików (§5.5), 3/3.** Pasek zdjęć wpisu i formularz podpisu wydzielone z `JournalEntrySheet.tsx` do `src/components/study/PhotoStrip.tsx` (propsy: zdjęcia, przetwarzanie, stan podpisu, akcje). Stan wpisu i cofanie usuwania zostają w arkuszu. Testy: `e2e/journal-*.spec.ts`, `e2e/attachments.spec.ts`, `e2e/study.spec.ts`.
- **Etap 5, testy (§5.6), domknięte.** Dodane testy: `lib/study/images.ts` (referencje zdjęć dziennika, także ze starego zapisu), `toNote.ts` i arkusz edycji `entrySheet.ts` (`src/lib/study/toNoteEntrySheet.test.ts`), `entryCheckStore.ts` (wejście, wyjście, zrzut). Testy wymagające Yjs używają `yjsStore.resetForTests()`.
- **Etap 5, podział plików (§5.5), 1/3.** Kartka raportu (`ReportPaper`, `DaysTable`, `ReportPrint`) wydzielona z `JournalReport.tsx` do `src/components/study/ReportPaper.tsx`; okno raportu zostaje z logiką. Testy: `e2e/report-whatsapp.spec.ts`, `e2e/journal-*.spec.ts`.
- **Etap 5, udostępnianie (§5.4).** Wzorzec "udostępnij, a bez tego kopia do schowka" jest w jednym miejscu: `lib/shareOrCopy.ts` (zwraca wynik, komunikaty zostają u wywołującego). Używają go protokół odbioru (`SiteCardDialog.tsx`) i wysyłka raportu do grupy (`JournalReport.tsx`). Test: `src/lib/shareOrCopy.test.ts`. Martwej gałęzi w `ReminderRow` nie ma (łańcuch obejmuje wszystkie rodzaje).
- **Etap 5, sprzątanie (§5.4).** Komunikat o błędzie zapisu zdjęcia (pamięć pełna) jest w jednej funkcji `photoSaveFailed` w `src/components/study/useJournalPhotoEdits.ts` (wyciągniętej z arkusza wpisu w P6.1) zamiast trzech kopii.
- **Nauka: jedna ściąga wysokości (Etap 4 § P7).** Zostawiony arkusz `HeightsSheet.tsx` (przycisk "Wysokości" w nagłówku działu). Usunięty zduplikowany blok `<details>` z `StudyChecklist.tsx`. Test: `e2e/study.spec.ts` (lista kontrolna).
- **Nauka, quiz: objaśnienie pod przyklejonym „Dalej” (Etap 4 § P4).** Na telefonie za objaśnieniem jest przerwa `phone:h-16` (`QuizPanel.tsx`), więc cały tekst da się przewinąć ponad przycisk. Test: `e2e/study.spec.ts` ("Dalej" w quizie, mobile).
- **Nauka, quiz: „Przerwij rundę” (Etap 4 § P3).** Przycisk w `QuizPanel.tsx` wraca do startu rundy; odpowiedzi już zapisane w powtórkach zostają. Test: `e2e/quiz-abort-round.spec.ts`.
- **Etap 3, dokończenie (plan Praca 2026-10-24).** Szukanie w dzienniku obejmuje kształtki i próbę (`lib/study/journalView.ts`, \`filterJournal\`). Oś czasu: każdy rodzaj przypomnienia ma swoją ikonę (\`REMINDER_ICON\` w \`StudyJournal.tsx\`), a świeżo dodany wpis jest podświetlony przy montażu (\`freshEntry\` w \`entrySheet.ts\`, wspólne podświetlenie \`lightRows\` z \`src/lib/litRows.ts\`). Miniatury zdjęć mają numer i opis "zdjęcie 1 z 3" (\`JournalItem.tsx\`). Quiz: postęp kratkami (\`QuizPanel.tsx\`), tekst "X z N na dziś", komunikat dla nowego użytkownika. Dni nauki z obwódką (\`StudyStats.tsx\`). "Ćwicz" pierwsze i wyróżnione na karcie tematu (\`StudyBoard.tsx\`). Testy: \`journalView.test.ts\`, \`e2e/journal-fresh-entry.spec.ts\`, \`e2e/study.spec.ts\`, \`e2e/journal-photos.spec.ts\`.
- **Arkusz wpisu pigułkami (Etap 3, § D5).** W `JournalEntrySheet.tsx` zamiast jednego długiego bloku są pigułki "+ Próba", "+ Kształtki", "+ Temat" (ten ostatni pokazuje temat i licznik odhaczonych). Sekcja otwiera się pigułką, a sekcje z danymi (próba, kształtki, temat) są widoczne od razu. Komunikat przy pustym wpisie wymienia nagranie, próbę, kształtki i etap. Pigułki etapu nie dodano (etapy są już w kafelkach "Skończony etap?"). Testy: `e2e/journal-*.spec.ts`, `e2e/study.spec.ts`.
- **Galeria zdjęć z budowy (Etap 3, § D3).** `src/components/study/PhotoGallery.tsx` (`PhotoGalleryDialog`): czarne tło na cały ekran, przesuwanie palcem między zdjęciami (próg 50 px), szczypanie do 4×, przesuwanie powiększonego zdjęcia, dwukrotne stuknięcie = 2,5×, zmiana zdjęcia zeruje powiększenie. Strzałki, licznik i klawiatura zostają. Używa jej `StudyJournal.tsx`. Testy: `e2e/journal-photos.spec.ts`, `e2e/study.spec.ts` (gesty dotykowe nie mają osobnego testu).
- **Logo na telefonie.** `AppHeader.tsx`: animowany monogram „h” (`NMonogramLogo`) jest w nagłówku telefonu w każdym widoku, nie tylko w Notatkach. Pełny napis „hydra” (`NotkiLogo`) zostaje w Notatkach (na telefonie chowa się w innych widokach). Poniżej 360 px monogram w innych widokach się chowa, żeby nagłówek nie wypychał przełącznika widoków poza ekran. Tytuł ma obcinanie (`truncate`). Przy starcie aplikacji za monogramem rozchodzi się jednorazowa poświata (`.logo-intro` i `logo-ring` w `index.css`, tylko poniżej 640 px; przy ograniczonym ruchu wyłączona). Testy: `e2e/mobile-logo.spec.ts`, `e2e/mobile-logo-intro.spec.ts`, `e2e/mobile-layout.spec.ts`.
- **Porządki motywów (audyt).** Usunięte martwe reguły `html:not([data-skin])` (`.section-label`, ziarno `.paper-grid`; nigdy nie działały, wygląd bez zmian) i nieużywany `--season-wash` (`src/index.css`). Tekst i placeholdery z przezroczystością (`/40`, `/50`) zamienione na `text-muted-foreground` w `ChecklistEditor.tsx`, `AddNoteBar.tsx`, `FocusMode.tsx` (kontrast). Do decyzji: czy ziarno papieru ma wrócić w Zeszycie.
- **Akcent sezonów:** wiosna, lato i zima nie nadpisują już `--accent` (długopis w Zeszycie), tylko `--season-accent` i dekoracje (`src/index.css`). Regresja: `src/lib/skinContrast.test.ts`.
- **Widżet „Na dziś” (widok `widget`, adres `/widget`).** `src/components/WidgetPanel.tsx`: terminy na dziś (`TodayDueList`), „Nowa notatka”, „Cały dzień”. Widok nie pokazuje siatki (`useFilteredNotes.ts`, `Index.tsx`). Test: `e2e/widget-panel.spec.ts`. Decyzja właściciela (2026-12-05): widżet zostaje w tej formie — osobny skrót PWA, bez widżetu systemowego.
- **Cofnij (Ctrl+Z) dla zbiorczych zmian.** `useBulkNoteOps.ts`: każdy toast „Cofnij” idzie przez `undoToast`, który dodatkowo zapisuje wpis `kind: "bulk"` w `actionHistory.ts` (tylko w sesji). Ctrl+Z cofa też przypięcie, etykiety, folder, scalanie i priorytet.
- **Zbiorcze ulubione i priorytet** w pasku zaznaczenia (`BulkActionBar.tsx`): `favoriteSelected`, `prioritySelected` z „Cofnij”.
- **Eksport zaznaczonych do HTML i PDF** (`Index.tsx`, `exportSelectedAs`; biblioteki leniwie). Prywatne pomijane.
- **Klawisz F na kaflu** przełącza ulubione (`gridKeyboardNav.ts`, `NoteGrid.tsx`). Test: `e2e/grid-favorite-key.spec.ts`.
- **Licznik ulubionych w pasku bocznym:** „i N więcej w Notatkach” zamiast cichego obcięcia (`AppSidebar.tsx`).
- **QoL: partia 1 (plan z audytu, 2026-10-25).** Parser dat (`src/lib/parseNaturalDate.ts`): „jutro 15” to 15:00 (nie 9:00), „dziś” bez godziny to najbliższa pełna godzina w przyszłości, „za tydzień” działa. Testy: `src/lib/parseNaturalDate.test.ts`.
- **Import przypomnień .ics.** `src/lib/icsImport.ts`: VEVENT z DTSTART (lokalny, UTC `Z`, cały dzień = 9:00), RRULE daily/weekly/monthly jako powtarzanie, pomija terminy w przeszłości i duplikaty. Podpięte w `useImportExport.ts` (`pickFiles`): gdy wybrano same `.ics`, zapis od razu bez podglądu. Test: `src/lib/icsImport.test.ts`, `e2e/ics-import.spec.ts`.
- **Skróty wyszukiwania.** `useGlobalShortcuts.ts`: „/” i Alt+S biorą pierwsze *widoczne* pole (`offsetParent`), a gdy go nie ma, pokazują informację zamiast nic nie robić.
- **Skróty „g” do Skrzynki, Grafiku, Pracy, Długów, Ćwiczeń** (`src/lib/goChord.ts`); lista i dialog zgodne (`ShortcutsDialog.tsx`, Alt+N dopisany, Ctrl+Z opisany uczciwie).
- **Szybkie przypomnienie.** Enter w polu „jutro 15” zapisuje termin od razu, gdy jest poprawny (`ReminderPicker.tsx`, `handleTypedParsed`). Przyciski szybkich terminów nadal tylko wypełniają pola. Test: `e2e/quick-reminder-enter.spec.ts`.
- **Puste stany.** Pusty wynik wyszukiwania ma „Wyczyść wyszukiwanie” (`data-testid=empty-clear-search`); pusty widok poza Notatkami ma „Nowa notatka” (`EmptyState.tsx`), oprócz Terminów, Archiwum i Kosza, gdzie nowa notatka by nie powstała. Test: `e2e/empty-states-qol.spec.ts`.
- **Do zrobienia / pytania:** widok `widget` nie ma żadnego ekranu (tylko typy, paleta i adres) — do decyzji: usunąć czy zbudować.
- **Kontrast ostrzeżeń w stylach (plan motywów).** `warning-ink` używa `--warning-ink-base` (domyślnie `--warning`) i `--warning-ink-mix` (domyślnie `--ink-mix`), patrz `tailwind.config.ts`. Miedź: mieszanie 55% (`skins.css`, blok miedz). Plan: baza 38 92% 60% (ciemne ostrzeżenie dawało 4,3:1 na karcie). Test `src/lib/skinContrast.test.ts` sprawdza `warning-ink` na karcie i tle dla każdego stylu (≥4,5:1).
- **Mikrointerakcje.** `AnimatedNumber` (`src/components/ui/animated-number.tsx`) przelicza liczbę zamiast przeskakiwać; licznik „Terminy z Praca” na Dziś ją używa. Wiersze Dziś wchodzą kolejno (`StudyDueRows.tsx`, `motion.li`, opóźnienie 50 ms). Przy `prefers-reduced-motion` bez animacji. Testy: `e2e/study-delivery.spec.ts`, `e2e/today-site-card.spec.ts`.
- **Nazwa i logo: „hydra”.** Wordmark `NotkiLogo.tsx` (litery `h y d r a`, `aria-label="hydra"`), monogram `NMonogramLogo.tsx` (litera „h”, `H_PATH` i `offset-path` w `index.css` muszą być zgodne), pasek boczny (`AppSidebar.tsx`: aria-label, stopka „hydra v1.0”), tytuł karty i `BASE_TITLE` (`src/lib/overdueBadge.ts`), `index.html` (title, og:title, apple-title), `public/manifest.webmanifest`, `package.json` (`name`). Zostawione celowo: klucze localStorage `kaczy.*` i `kaczy-yjs-v1` (zmiana kasowałaby dane), `author="G"`, cytat „✍️ G” w `dailyQuote.ts`, tagline „Notuj, zanim zapomnisz”, Ikony PWA (`public/pwa-*.png`, `apple-touch-icon.png`, `favicon.png`) narysowane od nowa z literą „h” w gradiencie marki (render Playwright, skrypt poza repo). Ręcznie rysowany napis na pustym ekranie (`NotatnikWordmark.tsx`) pisze teraz „hydra” pociągnięciami (`LETTERS`, `UNDERLINE`, pozycja kursora). Zostawione celowo: klucze localStorage `kaczy.*` i `kaczy-yjs-v1` (zmiana kasowałaby dane), `author="G"`, cytat „✍️ G” w `dailyQuote.ts`, tagline „Notuj, zanim zapomnisz”. Testy: `src/hooks/useOverdueBadge.test.ts`, `e2e/brand-hydra.spec.ts`.
- **Edycja terminu z odznaki na karcie.** Odznaka przypomnienia na kaflu (`ReminderBadge` w `ReminderPicker.tsx`, prop `interactive`) jest przyciskiem, który otwiera `ReminderPicker` przez `trigger` — z godziną i pozostałymi polami, bez menu. Klik nie otwiera notatki w edytorze (`stopPropagation`). Tylko przy edytowalnym kaflu (nie w koszu, archiwum, zaszyfrowanej); w innych miejscach zwykły `div`. Test: `e2e/card-reminder-edit.spec.ts`.
- **Godzina w stopce kafla.** Stopka pokazuje datę ostatniej zmiany z godziną (`d MMM, HH:mm`, `updatedAt`). Przypomnienia już pokazują godzinę na odznace (`formatReminderShort`); okna dodawania mają pole „Godzina”. Testy: `src/lib/reminderTime.test.ts`, `e2e/card*.spec.ts`, `e2e/reminder*.spec.ts`, `e2e/composer*.spec.ts`.
- `src/components/NoteCardActions.tsx` — `ActionBtn`, `PrimaryActions` (stopka i arkusz), `MoreActions` (rozwinięcie i arkusz), kopiuj Markdown.
- `src/components/NoteCardDialogs.tsx` — `ActionSheet`, `ImagePreviewDialog`, `DeleteNoteDialog`.
- `src/components/NoteEditor.tsx` — edytor w kaflu i w oknie (`NoteEditSession` z `useNoteEditSession`).
- `src/hooks/useNoteEditSession.ts` — sesja edycji: stan, `handleEditKeyDown`, `handleFormatInsert`, autozapis, `commitDraft`, `begin`.
- `src/hooks/useLiveNoteText.ts` — tekst peera w otwartym polu: zdalna zmiana → `rebaseNoteTextEdit` → wstawienie do szkicu z zachowaniem zaznaczenia.
- `src/hooks/useNoteImages.ts` — `handleImageUpload`, `handleEditPaste`, `addDrawing`, `removeImage` (przez `prepareImage` i `imageStore`; usuwanie zapisuje poprzednią listę dla „Cofnij”).
- `src/hooks/useCardMotion.ts` — przechył, `cardVariants`, `pinFx`, `stampKey`.
- `src/hooks/useCardGestures.ts` — gesty dotykowe (własny gest na zdarzeniach wskaźnika zamiast `drag` framer-motion, `touch-action: pan-y`, próg 110 px albo 60 px przy szybkim ruchu), długie przytrzymanie, przechył myszą.
- `src/hooks/useOriginFromTile.ts` — origin animacji okna z kafla; wspólny z czytnikiem.
- `src/lib/swipeHint.ts` — `showSwipeLabels`, `countSwipe`, klucz `kaczy.swipeHints.v1` (maks. 3 podpisy).
- `src/components/AddNoteBar.tsx` — kompozytor (zwinięty pasek, pole treści, „Odłóż”, `handleContentPaste`).
- `src/components/TitleField.tsx` — pole tytułu jako `textarea` z automatyczną wysokością.

**Index i hooki widoku:**
- `src/hooks/useReaderNav.ts` — czytnik: `previewId`, `readerId`, `readerNote`, `readerSteps`, `closeReader`, `stepReader`, `editFromReader`.
- `src/hooks/useSelection.ts` — `selectedIds`, `selectionMode`, `clearSelection`; zmiana widoku, etykiety lub folderu zdejmuje zaznaczenie.
- `src/hooks/useSelectionGestures.ts` — klik, Shift-zakres, Ctrl/Cmd+A (nie działa przy otwartym oknie, czytniku, prezentacji ani w kalendarzu, grafiku i nauce).
- `src/hooks/useAchievementToasts.ts` — pieczątka odznaki albo paczkowany cichy toast „Nowe odznaki: N” (stałe `id`); „Zobacz” otwiera Statystyki.
- `src/hooks/useLaunchIntents.ts` — raz przy starcie: udostępnianie (`/share`, `?inbox=`), skróty PWA (`?new=1`, `?new=list`, `?szukaj=1`); parametr znika z adresu.
- `src/hooks/useBulkNoteOps.ts` — `restoreSelected`, `pinSelected`, `moveSelectedToFolder`, `labelSelected`, `moveToColumn`, `mergeSelected`.
- `src/hooks/useWikiLinkIndex.ts` — `allNotesForLinks`, `knownTitles`, `wikiIndex` (stabilne przez `useStableByKey` z `src/hooks/useLatestRef.ts`).
- `src/hooks/useNoteActions.ts` — kosz, archiwum, kolor.
- `src/hooks/useFilteredNotes.ts` — typ `View`, `sortNotes`, filtry, `filterNotes`.
- `src/components/TrashConfirmDialogs.tsx` — `DeleteForeverDialog`, `EmptyTrashDialog`.
- `src/components/sidebar/sidebarItems.ts` — pozycje paska bocznego.
- `src/components/BulkActionBar.tsx` — pasek zbiorczy z „Scal”.
- `src/lib/mergeNotes.ts` — `planMerge` (czysta funkcja scalania).
- `src/lib/readerStep.ts` — `readerNeighbors(ids, current)`.
- `src/components/NoteReader.tsx` — czytnik (`onStep`, `canPrev`, `canNext`, sekcja „Pola”, kopiuj Markdown/tekst).
- `src/lib/noteMarkdown.ts` — `copyNoteToClipboard(note, "markdown" | "text")`, eksport Markdown i ZIP.

**Lista, widok, wyszukiwanie:**
- `src/components/ChecklistEditor.tsx` — `canMove(id, dir)`, przyciski przesuwania; przesuwanie przez `moveItem`.
- `src/components/NoteGrid.tsx` — `DENSITY_GAPS` (gęstość w jednej tabeli).
- `src/components/ViewControls.tsx` — grupa trzech ikon w nagłówku.
- `src/components/AppHeader.tsx` — nagłówek (`app-header`, `app-title`).
- `src/components/NoteGroupSection.tsx` — nagłówek grupy, licznik jako `stamp-tag`.
- `src/components/emptyStateCopy.ts` — `HEADINGS` (krótkie etykiety) i `DESCRIPTIONS` (zdania z następnym krokiem); rysuje je `EmptyState.tsx`.
- `src/lib/htmlToMarkdown.ts` — `htmlToMarkdown(html)` (`parseInertHtml` z `trustedTypes.ts` — DOMParser w oknie Trusted Types; wybrane znaczniki).
- `src/lib/quickCapture.ts` — `scanField`, `applyCapture`, `PREPOSITION_BEFORE_RE`.
- `src/lib/parkedDrafts.ts` — `addParked`, `removeParked`, `parkedLabel`, `PARKED_MAX` = 20; klucz `kaczy.drafts.v1`. Odczyt i zapis szkicu oraz listy roboczej: `src/lib/noteDraft.ts` (rozdział A3.2 niżej).
- `src/lib/shareInbox.ts`, `src/lib/shareTarget.ts`, `public/sw-share.js` (przechwytuje `POST /share`, cache `share-inbox-v1`), `public/manifest.webmanifest` (`shortcuts`, `share_target`).
- `src/lib/searchHighlight.ts`, `src/lib/searchTerms.ts`, `src/components/SearchMarks.tsx`, `src/components/SearchBar.tsx`, `src/lib/searchQuery.ts` (`fold`, `parseSearchQuery`, `matchesProp`, `matchesPropCompare`, `folderPathOf`, `matchesClauses`; typy `propCompare` i `path`). Podpowiedzi operatorów w `src/lib/searchSuggest.ts` (`OPERATORS`).
- `src/lib/searchNotes.ts` — `searchNotes(notes, query, ctx, source)`, `loadSearchIndex`, `useSearchReady`. Silnik MiniSearch ładowany leniwie (`import("minisearch")`); jeden indeks dla wszystkich notatek, `syncIndex(source)` dokłada i przebudowuje tylko zmienione dokumenty (porównanie z `docs`, dokument cache'owany w `WeakMap` po obiekcie notatki). Pola: `title`, `aliases`, `labels`, `checklist`, `content`; tokenizacja przez `fold`. Notatki zablokowane są z indeksu usuwane. Indeks żyje w Workerze (`src/workers/search.worker.ts`, `noteSearchHandlers.ts`), a bez Workerów — w wątku głównym. Ograniczenia: indeks nie jest zrzucany do IndexedDB — po odświeżeniu budowany jest przy pierwszym wyszukiwaniu. Notatki usunięte na stałe zostają w indeksie do końca sesji, ale wyniki są zawężane do tablicy wywołania, więc się nie pokazują.
- `src/lib/skins.ts` — `data-skin` na `<html>` (domyślnie `zeszyt`).

**Właściwości (pola własne):**
- `src/lib/noteProps.ts` — `PropDef`, `PropType` (`text | number | date | select`), `cleanPropDef(s)`, `cleanNoteProps`, `parsePropInput`, `propDisplayText`, `comparePropsForSort`, `filledPropEntries`, `PROP_LIMITS`.
- `src/lib/yjsStore.ts` — mapa `propDefs` w korzeniu dokumentu; `src/lib/yjs/codec.ts` — pole `props` na notatce, `applyPropsDiff`; `src/lib/yjs/taxonomy.ts` — `upsertPropDef`, `deletePropDef`.
- `src/hooks/useNotes.ts` — `Note.props`, `propDefs`, `addPropDef`, `updatePropDef`, `deletePropDef`.
- `src/components/NoteTable.tsx` — kolumny pól, `PropCell`.
- `src/components/PropDefsDialog.tsx` — okno „Pola notatek” (leniwe).
- `src/lib/sortOptions.ts` — jedna lista opcji sortowania dla menu i arkusza telefonu.
- `src/lib/import/markdown.ts` (`parsePropsFrontmatter`), `src/lib/import/commit.ts` (`inferPropType`, `resolvePropDefs`, `undoImport`).

### Jak działa i dlaczego

- **Stan w kafelku przez hooki, nie props.** Logika kafla jest podzielona na hooki (`useNoteEditSession`, `useCardMotion`, `useCardGestures`, `useNoteImages`), a komponenty (`NoteCardBody`, `NoteCardActions`, `NoteCardDialogs`, `NoteEditor`) dostają wartości przez props. Jedna sesja edycji obsługuje kafel i pełne okno, więc rozwinięcie nie zmienia ścieżki zapisu.
- **Hook sesji trzyma szkic** (`draftRef`, `versionSavedRef`), bo `commitDraft` jest wołane z cleanupu przy odmontowaniu. `begin()` bierze treść z `beginNoteTextEdit`, a nie z `note`, żeby pokazać to, co widzi peer.
- **Zapis tylko zmienionych pól (2026-12-28):** `commitDraft` wysyła tytuł, treść i listę tylko wtedy, gdy zmieniono je tutaj (`titleBase`, `savedChecklistRef`). Tytuł zmieniony w tym czasie na drugim urządzeniu wchodzi do pola. `applyPatch` w `yjsStore.ts` pomija zapis tej samej wartości. **Ograniczenie:** odhaczenie z drugiego urządzenia nie ginie, ale otwarty edytor pokaże je dopiero po ponownym otwarciu. Test: `useNoteEditSession.test.ts`.
- **Obrazy:** skalowanie do 2 MB (`prepareImage`), bajty w `imageStore`, do notatki trafia klucz SHA-256. Obrazy, których nie da się przeskalować, są liczone w jednym komunikacie.
- **Gest jest własny** (`handleSwipeDown`/`Move`/`Up` w `useCardGestures`), nie `drag="x"` framer-motion: ten przy montowaniu każdej karty tworzył węzeł projekcji i mierzył układ, co kosztowało ~0,5 s przy wejściu wyników wyszukiwania na telefonie. Gest odtwarza poprzednie zachowanie: start poza uchwytem przeciągania dnd-kit, blokada kierunku po 8 px (ruch pionowy oddaje gest przewijaniu), przechwycenie wskaźnika, granice ±160 px ze sprężystością 0,25, szybkość z ostatniego ruchu (zerowana, gdy palec stał > 100 ms), powrót sprężyną (`useSpring`: `jump` w trakcie, `set(0)` po puszczeniu). `pointercancel` cofa kartę bez akcji. Gest nie startuje myszą (jak wcześniej `isTouch`). Kosz bez gestu, żeby przypadkowy ruch nie usuwał. Archiwizacja gestem idzie przez `runWithoutConfirm` — jest odwracalna „Cofnij”.
- **Origin animacji okna** to środek kafla. Element okna trzymany w stanie, nie w `useRef`: treść `Dialog` montuje się w portalu po otwarciu. Bez `layoutId`, bo kolidowałoby z dnd-kit.
- **Czytnik i zaznaczenie** korzystają z widocznej listy (`visibleNotes`), nie z wszystkich notatek; notatka spoza listy nie ma sąsiadów.
- **Share Target** działa w dwóch etapach, bo POST nie ma gdzie wylądować: SW odkłada pliki w cache i przekierowuje na `/share?inbox=<id>`, aplikacja odbiera je po starcie. Meta zapisywana ostatnia — przerwany zapis nie daje notatki bez plików.
- **Scalanie** jest funkcją czystą (`planMerge`), więc odmowa i wynik są testowane bez UI.
- **Właściwości:** definicja w `propDefs` (klucz = id), wartość w `props` notatki (klucz = id definicji). Zmiana nazwy pola nie rusza wartości. Zapis tylko różnic. Walidacja tym samym `clean*` przy odczycie, przywracaniu kopii i wejściu z komórki; zły wpis jest pomijany.
- **Notatka prywatna** nie dostaje właściwości: nie ma ich w szyfrogramie, zapis jest pomijany w `applyPatch`.
- **Lista robocza szkiców** ma osobny klucz, nie rozszerza `kaczy.draft.v1`, więc starsze wersje i przywracanie szkicu działają jak dawniej.

### Ograniczenia i pułapki

- Kafel: przeciąganie kolejności tablicy jest w `useNoteDnd` (nie w kaflu); na telefonie kolumny tablicy są poza ekranem przy 390 px.
- Przechył 3D i `isTouch` liczone przy renderze przez `matchMedia`; zmiana urządzenia w trakcie sesji nie jest wykrywana.
- Edytor: `NoteEditor` czyta `session` przez destrukturyzację — nowe pole sesji trzeba dopisać w tym pliku.
- Dodanie akcji kafla wymaga zmiany w `NoteCardActions.tsx` (w obu miejscach: stopka/arkusz i „Więcej”).
- Wklejanie zrzutu do pola treści nie ma e2e; „Dodaj obrazek” jest w menu „Więcej”, nie na pasku kafla.
- Kompozytor: `htmlToMarkdown` nie obsługuje tabel, zagnieżdżonych list i obrazów; działa tylko w kompozytorze nowej notatki, nie w edytorze.
- Kompozytor: „Spotkanie w piątek” w tytule nie ustawi przypomnienia (przyimek przed datą); „Zadzwonić jutro 9:00” w tytule nadal ustawia.
- Lista robocza i licznik szkiców są lokalne dla przeglądarki; nie synchronizują się.
- Czytnik: notatka otwarta z linku spoza bieżącej listy nie ma sąsiadów — krok nic nie robi.
- Udostępnianie z plikiem wymaga aktywnego SW; po aktualizacji SW pierwsze udostępnienie z plikiem może trafić na 405.
- Do sprawdzenia na telefonie: jaki `Origin` wysyła Chrome na Androidzie przy „Udostępnij” z plikiem. Zakładamy `null` albo brak nagłówka. Gdyby przychodził inny origin, SW odrzuci udostępnienie i trzeba poprawić warunek w `sw-share.js`.
- Wyszukiwanie: na telefonie są dwa pola `input[type=search][aria-label="Szukaj w notatkach"]` (jedno ukryte). Testy muszą brać widoczne (`offsetParent !== null`).
- Właściwości: edycja tylko w tabeli (od `md`) i w czytniku; typ pola jest stały po utworzeniu; usunięcie opcji nie kasuje wartości, które jej używały.
- Właściwości: z `props` w imporcie nie idzie pojedynczy wiersz `*Pole: …*` — tylko frontmatter ZIP-a.
- Scalanie nie przenosi właściwości ani kolorów; wikilinki do scalonych tytułów po wyrzuceniu do kosza przestają wskazywać na żywą notatkę.
- Eager bundle: właściwości podniosły próg; ostatni pomiar 392,4 KB przy progu 393 KB.

### Testy

- Jednostkowe: `src/lib/searchHighlight.test.ts`, `src/lib/readerStep.test.ts`, `src/lib/mergeNotes.test.ts` (14), `src/lib/quickCapture.test.ts` (38), `src/lib/parkedDrafts.test.ts`, `src/lib/htmlToMarkdown.test.ts`, `src/lib/swipeHint.test.ts`, `src/lib/shareInbox.test.ts`, `src/lib/shareTarget.test.ts`, `src/lib/manifest.test.ts`, `src/lib/noteProps.test.ts`, `src/lib/yjsStore.props.test.ts`, `src/lib/noteSchema.props.test.ts`, `src/lib/searchQuery.test.ts` (operatory `pole:` z porównaniem i `ścieżka:`), `src/lib/searchNotes.test.ts` (indeks, operatory `alias:`/`link:`/`zadanie:`, 5000 notatek < 50 ms), `src/lib/import/markdown.test.ts`, `src/lib/import/commit.test.ts`, `src/lib/achievements.test.ts`, `src/lib/achievementStamp.test.ts`, `src/components/EmptyState.copy.test.ts` (12), `src/lib/exportZip.test.ts`.
- E2E (chromium, z zapisanych przebiegów): `notes`, `editing`, `editor-keys`, `editor-open`, `reader`, `reader-step`, `wikilinks`, `live-text`, `live-text-focused`, `checklist`, `checklist-move`, `composer`, `quick-capture`, `paste-html`, `parked-drafts`, `card-images`, `card-motion`, `card-copy`, `merge-notes`, `note-props`, `note-props-view`, `search-highlight`, `search-backup`, `share-files`, `board-table`, `mobile`, `mobile-layout`, `touch-targets`, `editor-open`, `note-groups`, `subpages`, `private-notes`, `read-only-note`, `reminder-toast`, `routes`, `pwa`. Ostatnie pełne przebiegi: 365/365 (2026-10-16), później punktowe; przy zmianach z 2026-10-19/20 e2e nie uruchamiano w całości.

### Commity

- Skróty PWA: `c1a431f` (2026-10-15). Kafel, hooki i gesty (etap 4): `1ccb86d`, `3342c00`, `ff09430`, `bea4f33`, `c513247`, `39231e6`, `6ab66bf`, `2141f60`, `a8ae0a5`, `3596e41`, `c55f50e`, `ad2df94`, `7437879`, `53e7886`, `1ca6108`, `b091505`, `1d1811c` (gesty na telefonie, 2026-10-15).
- Wyszukiwanie: `8f01351` (2026-10-16). Kompozytor i listy: `682f69f`, `4b02b6f`, `86479bf`, `0aa1c77`.
- Właściwości: `a5976a1`, `fd377a5`, `5bb3966`, `f64dd9d` (2026-10-16).
- Scalanie: `5f003ca` (2026-10-18). Kopiuj Markdown: `d0c6eed` (2026-10-18).
- Kompozytor i wygląd (2026-10-19): `6e95430`, `280f294`, `2745eaf`, `d3f446f`, `707e7a0`, `bb48640`, `f5e418c`, `0284db6`.
- Dopracowanie (2026-10-20): `02c1560`.

## Notatki — import: sprawdzanie przed zapisem, porcje, „Cofnij ostatni import” (Z-18.8 audytu 2, 2026-11-17)

- **Co robi:** import z Google Keep / Markdown / ZIP najpierw składa i sprawdza wszystkie notatki, a dopiero potem zapisuje. Uszkodzony wpis (np. tytuł, który nie jest tekstem, albo odrzucenie przez schemat) jest pomijany i liczony — dymek po imporcie mówi „Pominięto uszkodzone notatki: N”. Zapis idzie porcjami po 500 notatek, każda w jednej transakcji, z oddaniem wątku przeglądarce między porcjami. W Ustawieniach → Kopia i dane przez dobę od importu jest sekcja „Ostatni import” z „Cofnij import” (z potwierdzeniem); dymek mówi, że tam jest.
- **Gdzie jest:** `src/lib/import/commit.ts` — `commitImportPlan` (obrazy → składanie w pamięci: `buildNote`, nowe foldery i pola bez zapisu → lista do cofnięcia → porcje `IMPORT_BATCH`), `readLastImport`, `clearLastImport`, `LAST_IMPORT_KEY` (`kaczy.import.last.v1`, lokalnie, poza kopią), `LAST_IMPORT_TTL_MS`, `ImportResult.failed`; `undoImport` przyjmuje też zapis z Ustawień i czyści go. `src/lib/yjsStore.ts` — `importBatch({ notes, folders, labels, propDefs })` w jednej transakcji. `src/components/settings/LastImportUndo.tsx` (w `BackupSettings.tsx`), `src/hooks/useImportExport.ts` (opis dymka).
- **Jak działa i dlaczego:** dawniej każda notatka, etykieta i folder to była osobna transakcja Yjs (tysiące zapisów i aktualizacji synchronizacji), a wyjątek przy notatce N zostawiał N−1 zapisanych bez możliwości cofnięcia. Lista identyfikatorów trafia do `localStorage` **przed** pierwszym zapisem, więc przerwanie (zamknięta karta, błąd) zostawia ją do „Cofnij import” — cofnięcie usuwa tylko to, co istnieje. Import tylko dodaje, więc każdy stan pośredni jest bezpieczny. Pierwsza porcja niesie foldery, etykiety i pola; folder, którego żadna zapisana notatka nie używa, nie powstaje.
- **Ograniczenia:** cofnięcie usuwa notatki z importu także wtedy, gdy je potem zmieniono (mówi o tym potwierdzenie). Zapamiętany jest tylko ostatni import. Bajty obrazów sprząta odśmiecanie magazynu.
- **Testy:** `src/lib/import/commit.batch.test.ts` (notatka nr 300 uszkodzona → 0 wyjątków i `failed`; transakcji nie więcej niż porcji; przerwanie po pierwszej porcji → cofnięcie z Ustawień usuwa dokładnie zapisane; wygaśnięcie po dobie), `src/lib/import/commit.test.ts`; e2e `import-external`, `file-launch`, `settings-links`.

## Limit rozmiaru plików tekstowych przy imporcie (Plan-nowy 1.10, 2026-11-03)

- **Co robi:** plik `.ics`, `.csv` albo `.md` większy niż 5 MB jest odrzucany z komunikatem „Plik „…” jest za duży (limit 5 MB).”. Wcześniej `file.text()` na ogromnym pliku zawieszało kartę.
- **Gdzie:** `src/lib/readTextFile.ts` (`readTextFile`, `MAX_TEXT_IMPORT_BYTES`). Używają go `src/lib/icsImport.ts` (`importIcsFiles`, błąd trafia do okna importu), `src/components/shifts/ShiftsIcsImport.tsx` (dymek) i `src/components/study/CustomQuestionsDialog.tsx` (dymek).
- **Testy:** `src/lib/readTextFile.test.ts`.

## Notatki — czytnik na telefonie: dolny pasek (Fala 4, 2026-10-22)

- **Co robi:** na telefonie (`phone:`) nagłówek czytnika zostaje z tytułem, Pełnym ekranem i Zamknij. Kopiuj, Edytuj, Poprzednia i Następna są w dolnym pasku 44 px (Poprzednia, Kopiuj, Edytuj, Następna). Podpowiedzi klawiszy na telefonie są ukryte.
- **Gdzie:** `src/components/NoteReader.tsx` (nagłówek: klasy `phone:hidden`; pasek: `hidden phone:flex` przed stopką z podpowiedziami).
- **Testy:** `e2e/reader.spec.ts` — "telefon: dolny pasek …" (@mobile, iphone-14). Wysokość mierzona przez `expect.poll`, bo czytnik wchodzi ze skalą 0,94. Regresja reader/reader-step/mobile: 36/36.

## Edytor CodeMirror — podłączenie za flagą `cmEditor` (Faza 1a, 2026-10-23)

- **Co robi:** z włączoną flagą (Ustawienia → „Funkcje w przygotowaniu”) pole treści w edytorze otwartej notatki to CodeMirror 6 zamiast `textarea`. Zapis, autozapis, skróty (Ctrl+B/I/K/Enter/Tab/Alt+↑↓), lista `[[`, menu `/`, `Znajdź i zamień`, licznik i przywracanie zaznaczenia przy zmianie z innego urządzenia działają jak dotąd. Wyłączona flaga = dawny `textarea`, bez zmian.
- **Gdzie:** `src/lib/textControl.ts` (interfejs `TextControl` wspólny dla textarea i CM, `getCaretCoords`, `isTextControlFocused`); `src/components/editor/cmTextControl.ts` (adapter `createCmTextControl(view)`, zmiany przez transakcje, więc Ctrl+Z je cofa); `src/components/editor/CmEditor.tsx` (`textControlRef`, `onSelect`, przechwytywanie klawiszy i schowka w fazie capture); `src/components/NoteEditor.tsx` (`renderEditor`: wybór textarea/CM po fladze, CM leniwie); `src/hooks/useNoteEditSession.ts` (ref `TextControl`, klawisze biorą pole z ref).
- **Jak działa:** `CmEditor` przechwytuje `keydown` i `paste` w fazie capture. Jeśli obsługa wywoła `preventDefault`, zdarzenie zatrzymuje się przed CodeMirrorem (tak jak w textarea, gdzie własny handler wygrywa). Zewnętrzna zmiana `value` jest różnicowa (wspólny prefiks i sufiks), więc karetka zostaje przy tym samym znaku. Zmiany zewnętrzne oznaczone `External` nie wracają jako `onChange`.
- **`applyEdit`:** dla adaptera CM wstawia wynik jedną transakcją `setRangeText`. Ścieżka `execCommand` (natywne Ctrl+Z textarea) zostaje tylko dla prawdziwego `HTMLTextAreaElement`.
- **Ograniczenia i pułapki:**
  - Kompozytor nowej notatki (`AddNoteBar`) nadal jest textarea; flaga dotyczy tylko edycji istniejącej notatki.
  - Pasek boczny i kafel w siatce nie montują CM; CM tworzy się przy edycji.
  - `CmEditor` ma ok. 500 KB (chunk `CmEditor-*.js`), wykluczony z precache w `vite.config.ts` (`globIgnores`), żeby paczka precache mieściła się w progu 3,2 MB. Pierwsze użycie offline wymaga połączenia.
  - Wysokość: w trybie pełnym ekranu bez listy edytor wypełnia okno; autosize (`useNoteEditSession`) działa tylko dla textarea.
  - Nie sprawdzone jeszcze: IME i autokorekta Androida, pasek formatowania na telefonie, zdalna zmiana tekstu (`live-text`) przy włączonej fladze.
- **Testy:** `src/components/editor/cmTextControl.test.ts` (adapter, `setRangeText`, `applyEdit`); `src/components/editor/CmEditor.test.tsx`, `cmExtensions.test.ts`; `e2e/editor-cm.spec.ts` (4 przypadki z flagą: zapis, Ctrl+B/Ctrl+Z, lista, `[[`). Regresja z flagą wyłączoną: `editing`, `editor-keys`, `slash-menu`, `wikilinks`, `mentions`, `live-text` — 25/25. `bundle.spec.ts` 6/6 po wykluczeniu chunka CM z precache.
- **Commit:** `a5e5404` (2026-10-23).

## Edytor CodeMirror — domknięcie Fazy 1a (2026-10-23)

- **Projekt `chromium-cm`** (`playwright.config.ts`): te same testy edytora z zapisaną flagą `cmEditor` (`e2e/fixtures/cm-on.storage.json`). Uruchomienie: `npx playwright test --project=chromium-cm`. Stan 32/32.
- **Wspólny helper** `e2e/helpers/editor.ts`: `editorBody(scope)` znajduje pole treści w obu trybach (textarea albo textbox CM); `readEditorText` czyta tekst (dla CM z linii `.cm-line`, bez placeholdera); `expectEditorText` to asercja z ponawianiem. Testy `checklist`, `editing`, `editor-keys`, `live-text`, `live-text-focused`, `mentions`, `slash-menu`, `wikilinks` używają go zamiast `getByPlaceholder("Treść notatki...")` i `toHaveValue`. Pola inne niż treść (tytuł, pozycje listy) bez zmian.
- **Fokus po Enter w tytule:** CM ładuje się leniwie, więc Enter może przyjść przed montażem. `NoteEditor` zapamiętuje żądanie (`bodyFocusPending`), a `CmEditor` przyjmuje `autoFocus` i ustawia fokus przy montażu. Chunk CM ładuje się też od razu po otwarciu edytora (prefetch w `useEffect`).
- **Regresja bez flagi:** 33/33 (`--project=chromium`, pliki edytora razem z `editor-cm.spec.ts`).
- **Zostaje:** pełna przeglądarka mobilna (iPhone, Pixel) z flagą; IME i autokorekta Androida na prawdziwym telefonie.

## Notatki — edytor wiązany z dokumentem Yjs (Faza 1b, 2026-10-23)

- **Co robi:** z flagą `cmEditor` w edytorze otwartej notatki (nie prywatnej) każda zmiana tekstu trafia od razu do dokumentu Yjs i do IndexedDB. Zdalne zmiany pojawiają się w otwartym edytorze bez scalania szkicu. Ctrl+Z cofa przez historię Yjs (osobno pisanie, osobno formatowanie i podpowiedzi). „Zapisz” nie jest potrzebne, żeby tekst przetrwał przeładowanie.
- **Gdzie:**
  - `src/components/editor/CmEditor.tsx` — prop `yText`: tworzy stan z `Y.Text`, nie synchronizuje `value`, tworzy `Y.UndoManager` na sesję i czyści ref tylko własnego adaptera.
  - `src/components/editor/cmExtensions.ts` — `buildCmExtensions({ yText, yUndoManager })`: `yCollab` (y-codemirror.next 0.3.6, przypięty) i `yUndoManagerKeymap` zamiast `history()`.
  - `src/components/editor/cmTextControl.ts` — `setRangeText` zamyka grupę cofania przed i po operacji (`stopCapturing`).
  - `src/hooks/useNoteEditSession.ts` — `collab`/`collabText`, `writeContent` (wszystkie zapisy treści), `commitDraft` bez treści w trybie wiązania, `savedContentRef` i `openContentRef` (wersja z chwili otwarcia).
  - `src/lib/yjs/textEdit.ts` — `getNoteText(id)`: `Y.Text` notatki, `null` dla zaszyfrowanej.
  - `src/hooks/useNotes.ts` — `getNoteYText`, `newNoteUndoManager`, typy `NoteYText`, `NoteUndoManager` (jedyne miejsce, gdzie wolno importować `yjs` w edytorze).
  - `src/components/NoteEditor.tsx` — `yText` i `key` zależny od trybu; wszystkie zapisy treści przez `writeContent`.
- **Jak działa:**
  - Tryb wiązania włącza się, gdy flaga jest włączona i `getNoteYText` zwraca `Y.Text` (czyli notatka nie jest prywatna). Inaczej działa stara ścieżka szkicu (`beginTextEdit`/`rebaseTextEdit`).
  - `commitDraft` w tym trybie zapisuje tylko tytuł i listę. Wersję historii robi raz na sesję z treścią z chwili otwarcia. Zapis treści ponawia się tylko wtedy, gdy zmieniła się od ostatniego zapisu (`savedContentRef`), żeby autozapis nie podbijał `updatedAt` co 5 s.
  - `writeContent` z adaptera CM (`applyEdit`) albo, gdy CM jeszcze się nie zamontował (chunk ładuje się leniwie), bezpośrednio do `Y.Text` w jednej transakcji — jako jedno wycięcie ze wstawką, nie podmiana całej treści. Zakres liczy `rebaseSplice(prev, next, current)` w `src/lib/yTextEdit.ts`: zmianę `prev → next` przenosi na bieżący tekst dokumentu, więc dopisek z innego urządzenia poza zmienianym zakresem zostaje. Gdy drugie urządzenie zmieniło ten sam zakres, funkcja zwraca `null`: nic się nie zapisuje, treść się odświeża i pojawia się komunikat „Treść zmieniła się na innym urządzeniu. Powtórz zmianę.”. Osobny efekt trzyma `editContent` w zgodzie z `Y.Text` przez cały czas wiązania (wcześniej stan nie nadążał za dokumentem w podglądzie). Dotyczy Znajdź/Zamień i „Zamień na listę” w podglądzie. `writeContent` zwraca `false`, gdy zapis odrzucono — „Zamień na listę” i Ctrl+Shift+L nie ruszają wtedy listy zadań (inaczej linie zostałyby w treści i jednocześnie trafiły na listę). Granice zmienianego zakresu liczy wspólna `changedRange` (także dla `applyTextEdit`) i nie stawia ich w środku pary zastępczej UTF-16: Yjs przy rozcięciu pary zamienia obie połówki na U+FFFD, więc zamiana jednego emoji na inne o tej samej pierwszej połówce psuła znak. Testy: `src/lib/yTextEdit.test.ts`; e2e tej ścieżki jeszcze nie ma — zlecenie Z-4.T w `docs-zrobione/zlecenia-fable-2026-11-15.md`. Edytor wchodzi potem z aktualnym tekstem.
  - Wybór podpowiedzi `[[`/`@` idzie przez `writeContent` (wcześniej przez szkic — w trybie wiązania tekst nie wchodził do dokumentu).
- **Ograniczenia i pułapki:**
  - `fill` w Playwright (i zastąpienie całej treści) to w CRDT usunięcie i ponowne wstawienie wszystkiego. Współbieżne dopiski drugiego urządzenia zostają przed nowym tekstem. W testach dopisuje się na początku (Ctrl+Home), a nie zastępuje całość.
  - Undo grupuje zmiany w oknie `captureTimeout` (500 ms). Bez `stopCapturing` przy operacjach dyskretnych Ctrl+Z cofał pisanie razem z pogrubieniem.
  - Ref adaptera: po zmianie `key` stara instancja nie może wyzerować nowej (sprawdzane po własnym adapterze).
  - Notatki prywatne (szyfrogram, `locked`) zostają przy ścieżce szkicu, bez `Y.Text`.
  - Każdy `UndoManager` żyje tyle, ile montaż edytora: po zamknięciu edycji historia cofania się zaczyna od nowa (jak w textarea).
  - Test „bez Zapisz” czeka 1,5 s na zapis IndexedDB przed przeładowaniem. To świadome, bo zapis jest asynchroniczny.
- **Testy:**
  - Jednostkowe: `src/components/editor/cmTextControl.test.ts`, `CmEditor.test.tsx`, `cmExtensions.test.ts`.
  - E2E z flagą (`chromium-cm`, 34/34): `e2e/editor-cm.spec.ts` (w tym Ctrl+Z osobno od pisania i zapis bez „Zapisz”), `live-text.spec.ts` (zdalna zmiana, dopisek na początku), `checklist`, `editing`, `editor-keys`, `mentions`, `slash-menu`, `wikilinks`.
  - E2E bez flagi (`chromium`, 41/41), w tym `bundle.spec.ts`.
- **Nie zrobione:** Faza 1b w planie „motywy” (animacje per styl) — osobny krok. Telefon (IME, pasek formatowania) nadal bez przeglądu na urządzeniu.
- **Commit:** `afa048e` (2026-10-23).

## Edytor CodeMirror — podgląd na żywo Markdown (Faza 1c, 2026-10-23)

- **Co robi:** w edytorze CM (flaga `cmEditor`) znaczniki Markdown znikają z linii, na której nie ma kursora: `#` nagłówka (wraz ze spacją), `**`, `*`, `` ` `` w kodzie, `~~`, nawiasy i adres linku `[tekst](adres)`, `>` cytatu. Treść dostaje styl: nagłówki H1–H6, pochylenie, pogrubienie, kod, przekreślenie, link, pionowa kreska cytatu. Kursor albo zaznaczenie na danej linii przywraca znaczniki do edycji.
  Widżety: **pole zadania** `- [ ]`/`- [x]` jest zawsze widoczne jako pole wyboru (klik odhacza w treści notatki); **linia pozioma** `---` poza kursorem jest kreską; **tabela GFM** poza kursorem jest prawdziwą tabelą (nagłówek i wiersze, komórki to zwykły tekst); **obraz** `![alt](adres)` poza kursorem to etykieta „obraz: alt” (nic nie ładuje się z sieci, jak w czytniku); **`[[link]]`** poza kursorem traci nawiasy, a tekst dostaje styl wikilinku (kropkowane podkreślenie). Klik w taki link otwiera notatkę (jak w czytniku); na linii z kursorem klik tylko ustawia kursor, żeby dało się edytować znaczniki.
- **Gdzie:**
  - `src/components/editor/livePreview.ts` — `buildLivePreview(state, from, to)` (czysta funkcja: dekoracje i zbiór ukrytych zakresów), `activeLineNumbers(state)`, `wikiTargetAt(state, pos)` (tytuł linku pod pozycją albo `null`; `null` na linii z kursorem i w kodzie), `livePreview({ onWikiClick })` (rozszerzenie: `ViewPlugin` + `EditorView.atomicRanges` + `baseTheme` z klasami `cm-lp-*` + `domEventHandlers` na `mousedown` dla kliku w link). Widżety: `TaskWidget` (pole zadania, klik przez `view.posAtDOM` zmienia znak w `[ ]`), `RuleWidget` (`<hr>`); stałe `WIKI_LINK`, `CODE_NODES`, funkcja `insideCode`.
  - `src/components/editor/livePreview.ts` (obrazy i tabele): `ImageWidget(alt)` (etykieta obrazu, klik ustawia kursor w `![…]`), `TableWidget(rows)` (`<table>`, klik w tabelę ustawia kursor na jej początku), `tableCells(line)` (dzieli wiersz po `|`, respektuje `\|`), `tableIsRendered(state, node, active)` (tabela jest blokiem tylko, gdy zajmuje całe linie i żadna z nich nie jest aktywna), `buildTables(state)`, `tableField` (StateField z dekoracjami blokowymi i `atomicRanges`).
  - `src/components/editor/cmExtensions.ts` — `livePreview({ onWikiClick })` dodane po `markdown(...)` w `buildCmExtensions`; opcja `onWikiClick` w `CmExtensionOptions`. Parser to `markdown({ base: markdownLanguage, extensions: [GFM] })` z `@lezer/markdown` (już w `package.json`), bo bez GFM tabele nie są rozpoznawane.
  - `src/components/editor/CmEditor.tsx` — prop `onWikiClick` idzie przez `useLatestRef`, więc widok (tworzony raz) zawsze woła aktualną funkcję.
  - `src/components/NoteEditor.tsx` — przekazuje `onWikiClick` do CM (ta sama funkcja co w czytniku: `handleWikiClick` z `pages/Index.tsx`, otwiera notatkę albo pokazuje „nie istnieje”).
  - `src/components/EditorStats.tsx` — poprawka typów (patrz niżej).
- **Jak działa:**
  - Drzewo składni z `@codemirror/lang-markdown` (Lezer). `ensureSyntaxTree` z limitem 200 ms, potem iteracja tylko po `view.viewport`.
  - Linia aktywna = linia każdego zaznaczenia (`activeLineNumbers`). Znacznik ukrywa się, gdy jego linia nie jest aktywna. Ukrycie to `Decoration.replace({})`, więc dokument się nie zmienia, a zapis, Yjs i kopie działają jak dotąd.
  - Przebudowa dekoracji tylko przy zmianie tekstu, widoku albo zestawu aktywnych linii (klucz tekstowy). Ruch kursora w tej samej linii nic nie kosztuje.
  - Ukryte zakresy są „atomowe” (`atomicRanges`): strzałka i Backspace przeskakują przez znacznik, zamiast wchodzić w środek.
  - Dekoracje blokowe (tabela zajmuje kilka linii) nie mogą pochodzić z ViewPlugin, więc tabele liczy StateField `tableField`. Przelicza się przy zmianie tekstu albo zaznaczenia, a parser jest cache'owany. Obraz jest inline i zostaje w pluginie.
  - Nagłówek to dekoracja linii (`Decoration.line`), więc wygląd zostaje, nawet gdy `#` jest ukryte.
  - Pole zadania i linia pozioma to `Decoration.replace({ widget })`, dodane też do zbioru `hidden`, więc są atomowe. Pole zadania nie zależy od kursora. Klik nie zmienia stanu widżetu: wysyła transakcję zmieniającą jeden znak (`[ ]`↔`[x]`), a widżet przerysowuje się z tekstu. Dzięki temu odhaczenie trafia do Yjs i do zapisu jak zwykła edycja.
  - Klik: `mousedown` (nie `click`), żeby kliknięcie w link poza kursorem otwierało notatkę zamiast przesuwać kursor. `wikiTargetAt` sprawdza, czy linia nie jest aktywna, i zwraca `null` w kodzie. Dopiero wtedy `preventDefault` i `onWikiClick(tytuł)`. Tytuł to część przed `#` (jak w `splitWikiTarget`); alias `[[cel|tekst]]` nie jest jeszcze obsługiwany ani w czytniku, ani tu.
  - `[[link]]` nie jest składnią GFM. Skan (`WIKI_LINK`, ten sam kształt co `lib/wikiLinks.ts`) działa na widocznych liniach i pomija fragmenty kodu (`insideCode`). Parser widzi `[[Tytuł]]` jako link `[Tytuł]` z zewnętrznym `[` w tekście, więc `enter` zwraca `false` dla takiego węzła `Link` (pomija dzieci). Bez tego nawiasy byłyby ukrywane podwójnie.
- **Ograniczenia i pułapki:**
  - Tekst w DOM nie jest dokumentem: poza linią kursora `textContent` nie zawiera `**`. Testy czytające `.cm-line` widzą wtedy treść bez znaczników. Źródłem prawdy jest zawsze `state.doc`.
  - `Setext` (podkreślenie `===`/`---`) nie ukrywa podkreślenia, tylko styluje linię tytułu.
  - Przekreślenie `~~` pojawia się tylko, jeśli parser je zwraca. Konfiguracja `markdown({ base: markdownLanguage })` nie włącza GFM; nie sprawdzono, czy `~~` jest wtedy rozpoznawane.
  - Viewport: dekoracje powstają tylko dla widocznego fragmentu. Przy bardzo długiej notatce parser może nie zdążyć w 200 ms; wtedy część stylu pojawia się dopiero po przewinięciu.
  - Komórki tabeli w CM to zwykły tekst: `**` i `[[link]]` w komórce pokazują się dosłownie, choć w czytniku są stylizowane. Tabela z kursorem w dowolnej linii wraca do tekstu.
  - Obraz nie pokazuje podglądu, nawet lokalnego: obrazy notatek są załącznikami poza treścią Markdown, a zdalne adresy celowo się nie ładują (piksel śledzący).
  - Tabele są liczone dla całego dokumentu przy każdej zmianie tekstu i zaznaczenia, więc bardzo długie notatki z wieloma tabelami mogą być wolniejsze niż widok na samą widoczną część. Parser ma limit 200 ms.
  - Z GFM rozpoznawane jest też przekreślenie `~~` (wcześniej nie było pewne, patrz wyżej), a gołe adresy są linkami w składni.
  - KaTeX (wzory) nie ma widżetu; to Faza 6 i wymaga nowej zależności.
  - Klik otwiera notatkę tylko na linii bez kursora. Żeby postawić kursor w środku wyrenderowanego linku, trzeba kliknąć inną część linii albo użyć strzałek. To kompromis.
  - `onWikiClick` jest brany przy montażu widoku: `CmEditor` podpina obsługę tylko wtedy, gdy funkcja istnieje w chwili montażu. Późniejsze dodanie funkcji nie zadziała do ponownego montażu (`key` w `NoteEditor`). Obecnie `Index.tsx` przekazuje stałą funkcję, więc to nie boli.
  - Pole zadania ma 1,1 em (ok. 18 px) i jest opakowane w `span.cm-lp-task-hit` 44 × 44 px (cel dotyku, ujemne marginesy nie przesuwają tekstu). Dotyk na prawdziwym telefonie nadal do sprawdzenia w QA.
  - Pole zadania i linia pozioma są widżetami, więc ich wpisy nie pojawiają się w `textContent`. Testy czytające tekst muszą to uwzględniać (`e2e/helpers/editor.ts` zamienia pole z powrotem na `[ ]`/`[x]`).
  - Zachowanie dla `[[a|b]]` (alias) jest takie samo jak dla zwykłego linku: nawiasy znikają, cały tekst z `|` zostaje widoczny.
- **Naprawy przy okazji (typecheck był czerwony od commitów 1a/1b):**
  - `EditorStats.tsx`: porównania `e.target` i `document.activeElement` z `TextControl` (typy się nie łączyły). Fokus sprawdza `isTextControlFocused`. Dla CM oznacza to, że licznik liczy zaznaczenie także w adapterze CM (wcześniej warunek zawsze kończył wczesnym `return`).
  - `cmExtensions.ts`: `undoManager` idzie do `yCollab` tylko, gdy istnieje, w przeciwnym razie `undefined` (domyślny menedżer biblioteki, jak wcześniej).
- **Testy:**
  - Jednostkowe: `src/components/editor/livePreview.test.ts` (18 testów: ukrywanie `**`/`*`, nagłówek z kursorem i bez, `` ` ``, link, cytat, dokument niezmieniony, klasa nagłówka; widżety: pole zadania zawsze, klik odhacza i cofa w DOM `EditorView`, linia pozioma, `[[link]]` z kursorem i bez, `[[...]]` w kodzie zostaje; `wikiTargetAt`: tytuł pod kliknięciem, `null` na linii z kursorem, poza linkiem i w kodzie). Reszta `cmExtensions.test.ts`.
  - Jednostkowe, dodane: `tableCells` (dzielenie wierszy, `\|`); DOM: tabela renderuje się poza kursorem i wraca do tekstu z kursorem, obraz to etykieta bez `<img>`, a dokument się nie zmienia.
  - E2E z flagą (`--project=chromium-cm`): 37/37, w tym `editor-keys`, `editor-cm` (pole zadania i `[[link]]` poza kursorem; klik w `[[link]]` otwiera notatkę; tabela i obraz w `editor-cm`), `checklist`, `mentions`, `slash-menu`, `wikilinks`.
  - E2E bez flagi: `bundle`, `editing`, `editor-keys`, `live-text`, `checklist` — 27/27.
  - Vitest pełny: 1920 testów; `e2e/bundle.spec.ts` (budżety) 6/6. Typecheck (`tsconfig.app.json`) i lint czyste.
  - Brak e2e w przeglądarce sprawdzającego samo znikanie znaczników; pokrywa to test DOM w jsdom.
- **Nie zrobione (kolejne kroki Fazy 1):** podgląd wzoru (KaTeX, Faza 6); pasek formatowania nad klawiaturą na telefonie, test IME i autokorekty Androida na prawdziwym urządzeniu, przegląd na Pixel 7 / iPhone; QA celu dotyku pola zadania na telefonie (44 px zrobione).
- **Commit:** `b9e2e11` (widżety), `a2c58f0` (klik w `[[link]]`), `075384b` (tabele i obrazy), 2026-10-23.

## Sieć wiedzy — aliasy notatek i `[[cel|tekst]]` (Faza 3.1, 2026-10-23)

- **Co robi:**
  - **Aliasy:** notatka może mieć inne nazwy (np. „łazienka”, „PL”). `[[alias]]` prowadzi do niej tak samo jak do tytułu. Ustawiane w „Więcej opcji” kafla (przycisk „Aliasy”, pole oddzielone przecinkami, Enter zapisuje). Tytuł zawsze wygrywa z aliasem, więc alias nie przesłania istniejącej notatki.
  - **`[[cel|tekst]]`:** cel prowadzi tak jak zwykły link, a w czytniku widać `tekst` zamiast celu.
  - Aliasy są w podpowiedziach `[[` po tytułach, bez duplikatów, i liczą się jako wsteczne linki do notatki.
- **Gdzie jest:**
  - `src/lib/wikiLinks.ts` — `splitWikiTarget` (zwraca `display`), `resolveWikiTarget` (tytuł, potem alias), `buildWikiIndex` (aliasy w `titles`), `backlinksOf` (po tytule i aliasach), `cleanAliases` (przycinanie, duplikaty, limity `ALIAS_MAX_COUNT` = 20, `ALIAS_MAX_LENGTH` = 200).
  - `src/hooks/useNotes.ts` — pole `aliases?: string[]` w `Note` (opcjonalne, starsze notatki go nie mają).
  - `src/lib/noteSchema.ts`, `src/lib/safeProjection.ts` (`REMOTE_LIMITS.aliases`), `src/lib/yjs/codec.ts` — zapis do Yjs (`y.set("aliases")`, tylko niepuste), odczyt w projekcji (pole dołączane tylko gdy niepuste), `aliases` w `NOTE_SCALAR_FIELDS` (patch).
  - `src/components/AliasPicker.tsx` — popover z polem; `src/components/NoteCardActions.tsx` — przycisk w „Więcej opcji”, nie dla zaszyfrowanych i zarchiwizowanych.
  - `src/components/WikiLinkPreview.tsx` — prop `label` (tekst wyświetlany), `src/components/MarkdownRendererImpl.tsx` przekazuje `display`.
- **Ograniczenia:**
  - Podgląd w edytorze CodeMirror (Faza 1c) pokazuje `[[cel|tekst]]` jako `cel|tekst` bez nawiasów; czytnik pokazuje sam tekst. Ujednolicenie w CM to osobny krok.
  - Aliasy nie są jeszcze w eksporcie Markdown/ZIP ani w imporcie (plan Fazy 3.1 wymienia frontmatter); notatka wyeksportowana i zaimportowana gubi aliasy.
  - Pole w menu jest tylko na komputerze i w arkuszu „Więcej opcji”; brak osobnego widoku zarządzania aliasami.
- **Testy:**
  - `src/lib/wikiLinks.test.ts` — split z `|`, aliasy w resolve/indeksie/backlinkach, `cleanAliases` (wraz z dotychczasowymi).
  - `src/lib/yjsStore.test.ts` — aliasy przez zapis, patch i synchronizację, brak pola przy pustej liście.
  - `e2e/note-aliases.spec.ts` — alias z menu, link po aliasie, `[[cel|tekst]]`, klik otwiera cel.
  - Istniejące e2e linków (`note-links`, `wikilinks`, `wiki-heading`) przechodzą.

## Sieć wiedzy — etykiety zagnieżdżone (Faza 3.2, 2026-10-23)

- **Co robi:** etykieta `budowa/łazienka` to etykieta „łazienka” wewnątrz „budowa”. Pasek boczny pokazuje drzewo z wcięciem; klik w rodzica filtruje też jego dzieci; zmiana nazwy rodzica przepina całe poddrzewo (w notatkach i w zbiorze etykiet). Etykieta użyta w notatce zawsze jest w pasku bocznym, nawet gdy nie została dodana osobno (np. z importu).
- **Gdzie jest:**
  - `src/lib/labelTree.ts` — `cleanLabelPath` (przycina segmenty, usuwa puste, limit `LABEL_MAX_DEPTH` = 6), `isUnderLabel`, `noteMatchesLabel` (filtr po rodzicu), `renameLabelBranch`, `buildLabelRows` (spłaszczone drzewo: głębokość, nazwa, czy ma dzieci).
  - `src/lib/yjs/taxonomy.ts` — `renameLabelEverywhere` przepina poddrzewo; `projectLabels` = zbiór etykiet + etykiety używane w notatkach.
  - `src/hooks/useNotes.ts` — `addLabel` i `renameLabel` czyszczą ścieżkę; `src/hooks/useFilteredNotes.ts` — filtr po rodzicu.
  - `src/components/AppSidebar.tsx` (lista z `buildLabelRows`), `src/components/sidebar/SidebarLabelItem.tsx` (prop `displayName`, `depth` → wcięcie 12 px na poziom).
- **Ograniczenia:** brak składni `#budowa/łazienka` w treści (model etykiet to wybór z menu, nie parsowanie tekstu). Gałąź z etykietami podrzędnymi zwija się chevronem przed nazwą (N3 planu rozwoju, 2026-12-15): `visibleLabelRows` w `src/lib/labelTree.ts` chowa potomków zwiniętych gałęzi, a gałąź z aktywną etykietą głębiej zostaje otwarta. Stan zwinięcia jest w tym samym zapisie co grupy paska (`kaczy.sidebarGroups.v1`, klucze `etykieta:<ścieżka>`), więc przeżywa odświeżenie; liście w drzewie z gałęziami mają puste miejsce na chevron, żeby nazwy stały w jednej linii (`SidebarLabelItem`: `expanded`, `onToggle`, `alignToggle`). Testy: `src/lib/labelTree.test.ts`, `e2e/label-tree.spec.ts`.
- **Testy:** `src/lib/labelTree.test.ts` (9); `src/lib/yjsStore.test.ts` (przepinanie gałęzi); `e2e/label-tree.spec.ts` (wcięcie dziecka, filtr po rodzicu).
- **Commit:** w historii poniżej.

## Sieć wiedzy — osadzanie notatek `![[…]]` (Faza 3.3, 2026-10-23)

- **Co robi:** linia zawierająca tylko `![[Tytuł]]` albo `![[Tytuł#Nagłówek]]` pokazuje treść notatki (albo tylko sekcję od nagłówka do następnego nagłówka tego samego lub wyższego poziomu) w ramce, tylko do odczytu. Zagnieżdżenie idzie dalej, ale najwyżej 3 poziomy. Cykl (A osadza B, B osadza A) kończy się komunikatem. Notatka prywatna, brakujący tytuł lub nagłówek też dają komunikat zamiast treści.
- **Gdzie jest:**
  - `src/lib/embeds.ts` — `extractSection`, `splitEmbedTarget`, `isBlockEmbed` (nagłówek zaczynający się od `^` = blok, patrz 3.4), `MAX_EMBED_DEPTH` = 3, typ `EmbedContext` (poziom + łańcuch odwiedzonych notatek).
  - `src/components/WikiEmbed.tsx` — rozwiązuje cel (`lookupWikiTarget`), sprawdza cykl, głębokość, prywatność; renderuje treść przez `MarkdownRenderer` z `embed` o poziom wyżej.
  - `src/components/MarkdownRendererImpl.tsx` — `MarkdownRendererImpl` wycina linie będące wyłącznie osadzeniem (`EMBED_LINE_RX`) i renderuje je jako `WikiEmbed`; reszta idzie przez `MarkdownBlocks` (dawny renderer bez zmian).
  - `src/components/MarkdownRenderer.tsx` — prop `embed` (wewnętrzny).
- **Dlaczego bloki, a nie znaczniki w tekście:** próbowałem zastąpić `![[…]]` znacznikami Unicode przed parsowaniem, ale Markdown (`![` to początek obrazu) rozbijał tekst tak, że osadzenie znikało. Blok (cała linia) omija parser.
- **Ograniczenia:**
  - Osadzenie w środku zdania (`Zobacz ![[X]] tutaj`) zostaje surowym tekstem; obsługa wymagałaby parsera inline.
  - Edytor CodeMirror nie pokazuje podglądu osadzenia (plan wymienia widżet w CM — do zrobienia osobno).
  - Notatka, która osadza samą siebie, pokazuje się raz więcej niż należy: łańcuch zaczyna się od pustego, bo renderer nie zna id notatki-właściciela.
- **Testy:**
  - `src/lib/embeds.test.ts` (6): sekcje, poziomy, dopasowanie, cele, limit.
  - `e2e/note-embeds.spec.ts` (2): sekcja z nagłówkiem zamiast całej notatki; cykl A ↔ B kończy się komunikatem.
  - Istniejące `MarkdownRenderer*` i e2e linków wiki przechodzą.
- **Commit:** w historii (Sieć wiedzy 3.3, `1852153`).

## Sieć wiedzy — bloki `^id` i `![[…#^id]]` (Faza 3.4, 2026-10-24)

- **Co robi:** na końcu linii (po spacji) można oznaczyć blok znacznikiem `^id`, np. `Pomysł na szafkę ^szafka`. Znacznik nie jest widoczny w czytniku. `![[Notatka#^szafka]]` osadza tylko ten blok, a `[[Notatka#^szafka]]` otwiera notatkę i przewija do akapitu. Podczas pisania `[[Notatka#^` lista podpowiada id bloków tej notatki. Blok bez id nie ma adresu, więc nie da się do niego linkować.
- **Gdzie jest:**
  - `src/lib/blockRefs.ts` — `blockIdOfLine`, `stripBlockId`, `blockIdOfHeading`, `findBlock` (tekst bloku bez znacznika), `listBlockIds` (kolejność, bez duplikatów), `blockRefQuery` (rozbija `Tytuł#^pre`).
  - `src/components/MarkdownRendererImpl.tsx` — `splitParagraphId` chowa znacznik na końcu akapitu i ustawia `data-block-id`.
  - `src/components/needsMarkdown.ts` — `needsMarkdown` zwraca `true` dla linii z `^id`, żeby taka notatka przeszła przez renderer, który go chowa (zwykły tekst by go pokazał).
  - `src/components/WikiEmbed.tsx` — osadzenie `^id` bierze `findBlock`; brak bloku → komunikat „Nie ma bloku ^id”.
  - `src/lib/wikiHeading.ts` — `findBlockElement` i `scrollToHeading` przewijają do `[data-block-id]`, gdy cel zaczyna się od `^`.
  - `src/hooks/useWikiAutocomplete.tsx` — po `#^` podpowiedzi to id bloków z `lookupWikiTarget`, wstawiane jako `[[Tytuł#^id]]`.
- **Jak działa:** blok to grupa linii między pustymi liniami. Punkt listy i nagłówek zaczynają nowy blok, a nagłówek jest zawsze jednolinijkowy, więc `![[…#^id]]` przy liście nie wciąga całej listy. Znacznik jest częścią tekstu w Yjs (nie osobną mapą), więc działa na każdym urządzeniu i w eksporcie bez zmian w modelu danych. Dopasowanie id bez względu na wielkość liter.
- **Dlaczego znacznik w tekście, a nie osobna mapa:** osobna mapa rozjechałaby się przy edycji tekstu (przesunięte akapity). Tekst jest źródłem prawdy, a id wyciągamy z niego przy każdym renderze.
- **Ograniczenia i pułapki:**
  - Generator id (N5 planu rozwoju, 2026-12-15): w edytorze notatki z tytułem menu „/” ma „Link do tego akapitu”. Usuwa `/zapytanie`, a blokowi z karetką bez id dopisuje `^id` z pierwszych trzech słów (do 24 znaków, polskie litery zostają, unikalne w notatce: `-2`, `-3`…) na końcu ostatniej linii. Potem kopiuje `[[Tytuł#^id]]` do schowka; bez schowka pokazuje link w dymku. Blok z id dostaje tylko link. W kompozytorze nowej notatki komendy nie ma (bez tytułu link nie ma celu). Gdzie: `ensureBlockIdAt`, `blockIdFromText` (`src/lib/blockRefs.ts`), `BLOCK_LINK_COMMAND`, `applyBlockLink` (`src/lib/slashMenu.ts`), `blockLinkTitle` w `useSlashMenu`. Tytuł ze znakami `[ ] | #` daje link, który się nie rozwinie — jak każdy `[[…]]` z takim tytułem. Testy: `src/lib/blockRefs.test.ts`, `e2e/slash-menu.spec.ts`.
  - Linki zwrotne na poziomie bloku (plan 3.4) **nie są zrobione**: panel „Linki zwrotne” pokazuje tylko linki do całej notatki.
  - `^id` w środku linii nie jest znacznikiem (`2^3` zostaje tekstem); id musi być na końcu linii.
  - W edytorze CodeMirror znacznik widać surowo (podgląd bloku w CM to osobna praca, jak przy osadzeniach).
  - Dwa bloki z tym samym id: wygrywa pierwszy w kolejności tekstu.
  - Przewijanie do bloku działa tylko w czytniku (`NoteReader`, ta sama ścieżka co nagłówki `[[…#nagłówek]]`).
- **Testy:**
  - `src/lib/blockRefs.test.ts` (10): znacznik, polskie litery, granice bloków (akapit, lista, nagłówek), brak id, podpowiedzi.
  - `src/lib/embeds.test.ts`: nagłówek `^` to osadzenie bloku.
  - `src/components/MarkdownRenderer.plain.test.tsx`: `needsMarkdown` dla `^id` i dla `2^3`.
  - `e2e/note-block-refs.spec.ts` (2): osadzenie samego akapitu bez znacznika; brak bloku pokazuje komunikat.
- **Commit:** `c197808`, 2026-10-24.

## Sieć wiedzy — lokalny graf w czytniku (Faza 3.5, 2026-10-24)

- **Co robi:** w czytniku (nie w trybie prezentacji, nie w koszu i nie przy notatce prywatnej) jest „Lokalny graf” — od xl w zakładce „Graf” bocznego panelu, poniżej xl jako sekcja pod treścią (`useMediaQuery`, zob. Sieć wiedzy — boczny panel czytnika): notatka otwarta i jej sąsiedzi do dwóch kroków po linkach w obu kierunkach. Notatka otwarta jest w środku i ma pogrubiony obrys. Filtry nad rysunkiem: **Etykieta** (notatki z tą etykietą i z jej dziećmi, np. „praca” łapie „praca/projekt”) i **Folder** (notatki z tego folderu i podfolderów). Filtr dotyczy sąsiadów, nie notatki otwartej, która zawsze zostaje. Klik w węzeł otwiera tę notatkę w czytniku. Bez połączeń albo bez pasujących sąsiadów pokazuje się komunikat zamiast rysunku.
- **Gdzie jest:**
  - `src/lib/noteGraph.ts` — `localGraph(notes, centerId, { depth, label, folderIds }, limit)` (BFS wszerz od środka, sortowanie: najbliżej, potem najwięcej linków, potem tytuł); `collectEdges` wspólne dla grafu lokalnego i globalnego (`buildGraph`).
  - `src/components/NoteGraph.tsx` — prop `centerId` (+ `folders`) przełącza na tryb lokalny; filtry etykiety i folderu (`data-testid="graph-filter-label"`, `graph-filter-folder`). Układ przychodzi asynchronicznie, rysowanie jak wcześniej (rozkładanie z okręgu).
  - `src/components/NoteReader.tsx` — sekcja `[data-local-graph]` z leniwym `NoteGraph` (osobny kawałek bundla); dane z `treeNotes` (żywe i zarchiwizowane), folder z `useNotesContext`. Od 3.6 blok jest w `sideSlot("graph", …)`.
  - `src/workers/graphLayout.ts` — klient: `layoutGraph(nodes, edges, w, h)` wysyła do Workera przez RPC; bez `Worker` (jsdom) albo przy błędzie liczy `forceLayout` w wątku. Bezczynny Worker zamyka się po 30 s.
  - `src/workers/graphLayout.worker.ts` — punkt wejścia Workera (`serveRpc` na `workerScopeTransport(self)`).
  - `src/workers/graphLayoutHandlers.ts` — metoda `layout`; zwraca pary `[id, punkt]`, bo `Map` nie jest potrzebny po drugiej stronie.
  - `src/workers/rpc.ts` — dodany `workerScopeTransport` (transport po stronie Workera) i typ `WorkerScope` (bez typów `WebWorker` w tsconfig).
- **Jak działa i dlaczego:**
  - Sąsiedzi liczą się po krawędziach całej bazy (bez notatek w koszu i prywatnych), więc prywatna notatka nie przecieka do grafu jawnej.
  - Filtr działa na sąsiadach, a nie na środku: inaczej otwarta notatka mogłaby zniknąć z własnego grafu.
  - Układ siłowy idzie do Workera, bo przy setkach węzłów liczy się dziesiątki-setki milisekund w wątku UI. Wynik jest deterministyczny, więc Worker i wątek dają ten sam rysunek (test to sprawdza).
  - Przy zmianie notatek graf przelicza się i układ też (jak wcześniej w globalnym). Poprzednie pozycje zostają na ekranie do czasu nowego układu, więc nie ma migotania.
  - Aliasy (3.1) liczą się też w grafie globalnym: cel linku to tytuł, a dopiero potem alias — tak jak `resolveWikiTarget`.
- **Ograniczenia i pułapki:**
  - Limit `GRAPH_NODE_LIMIT` (150) obowiązuje też lokalnie; przy obcięciu zostają najbliżsi, potem najbardziej połączeni.
  - Brak filtra głębokości w UI — zawsze dwa kroki (`depth` jest w funkcji, nie w interfejsie).
  - Jeśli Worker zawiesi się bez błędu (nie zgłosi `error`), układ nie przyjdzie: transport RPC nie podpina `onerror`. Dotąd nie zaobserwowane; do rozważenia timeout.
  - Filtry nie są zapamiętane między notatkami (stan komponentu, nie `viewPrefs`).
  - Folder w filtrze to `Note.folderId` (foldery), a nie podstrony (`parentId`) — podstrony są w sekcji „Podstrony”.
- **Testy:**
  - `src/lib/localGraph.test.ts` (8): dwa kroki, depth 1, notatka bez połączeń, kosz i prywatne, etykieta z dziećmi, folder z podfolderami, limit, alias.
  - `src/workers/graphLayout.test.ts` (2): metoda Workera równa się `forceLayout`; `layoutGraph` bez Workera daje ten sam wynik.
  - `src/lib/noteGraph.test.ts` (dotychczasowe, bez zmian): globalny graf i układ.
  - `e2e/local-graph.spec.ts` (2): sąsiedzi i filtr etykiety w czytniku; klik w węzeł otwiera notatkę.
  - `e2e/bundle.spec.ts`: budżet wejściowego JS bez zmian (graf jest leniwy).
- **Commit:** `6c05814`, 2026-10-24.

## Sieć wiedzy — boczny panel czytnika (Faza 3.6, 2026-10-24)

- **Co robi:** od szerokości xl (1280 px) czytnik notatki (nie w trybie prezentacji) jest szerszy (`max-w-5xl`) i ma z prawej panel z trzema zakładkami: **Linki** (Linkują tutaj i Niepołączone wzmianki; bez obu — komunikat), **Pola** (pola notatki albo „Ta notatka nie ma pól”), **Graf** (lokalny graf, zob. wyżej). Zakładki to `role="tablist"`, domyślnie „Linki”. Poniżej xl panel znika, a te same sekcje stoją pod treścią jak dotąd.
- **Gdzie jest:**
  - `src/hooks/useMediaQuery.ts` — `useMediaQuery(query)`: `matchMedia` z reakcją na zmianę; bez `matchMedia` (jsdom) zwraca `false`.
  - `src/components/NoteReader.tsx` — `wide` (xl i nie prezentacja), `sideTab`, `sideEl` (kontener panelu), `sideSlot(tab, node)`: w wąskim układzie zwraca węzeł w miejscu, w szerokim — `createPortal` do panelu, jeśli zakładka jest aktywna. Typ `SideTab` i `SIDE_TABS`. Blok `<aside data-reader-side>` z zakładkami; wewnętrzny układ czytnika to teraz `flex` z kolumną treści i panelem.
  - `src/components/NoteGraph.tsx` — prop `compact`: w panelu etykiety 34 jednostki zamiast 15 i krótsze tytuły (rysunek jest skalowany w dół, bez tego były nieczytelne).
- **Jak działa i dlaczego:**
  - Bloki (Linki, Pola, Graf) są napisane raz, w tym samym miejscu JSX. Portal przenosi je do panelu tylko w szerokim układzie, więc nie ma podwójnego DOM-u ani zduplikowanych `data-testid`.
  - Graf jest montowany tylko, gdy jego zakładka jest aktywna — obliczenia układu nie idą bez potrzeby.
  - Prezentacja (`present`) zawsze ma układ bez panelu.
  - Kolejność sekcji pod treścią (wąski ekran) zostaje jak w 3.5.
- **Ograniczenia i pułapki:**
  - Konspekt (spis treści `ReaderToc`) został **w treści**, nie w panelu, jak było w planie 3.6: spis jest zbudowany z DOM-u treści i wymagałby osobnego przeniesienia. Do decyzji.
  - Zakładki zamiast jednej listy: „Linki” łączy dwie sekcje; na wąskim ekranie są one nadal osobno.
  - Szerokość panelu stała (`w-80`, 320 px); na 1280 px treść czytnika ma ~640 px.
  - Klasy `mt-8 pt-4 border-t` z sekcji zostają także w panelu (lekki odstęp u góry zakładki).
  - Zakładka nie zapamiętuje wyboru między notatkami (stan komponentu, nie `viewPrefs`).
- **Testy:**
  - `e2e/reader-side-panel.spec.ts` (2): na 1440 px panel z zakładkami, „Linki” pokazuje linkującą notatkę, „Graf” rysuje 3 węzły; na 900 px panelu nie ma, a linki i graf są pod treścią.
  - `e2e/local-graph.spec.ts` (2): teraz klika zakładkę „Graf” (na desktopie graf jest w panelu).
  - `e2e/note-links.spec.ts`, `e2e/wikilinks.spec.ts`: bez zmian, przechodzą (linki zwrotne i wzmianki na xl są w panelu).
- **Commit:** `40b25bb`, 2026-10-24.

## Sieć wiedzy — podział czytnika: Ctrl+klik otwiera notatkę „Obok” (Faza 3.7, 2026-10-24)

- **Co robi:** na szerokim ekranie (od xl, nie w prezentacji) Ctrl+klik (Cmd na Macu) na `[[link]]` w treści czytanej notatki nie przenosi czytnika, tylko otwiera tę notatkę w zakładce **Obok** bocznego panelu. Czytana notatka zostaje na miejscu, a zakładka przełącza się sama. Zakładka pokazuje tytuł (klik otwiera notatkę w czytniku), treść renderowaną jak w czytniku i przycisk zamknięcia. Zwykły klik nadal przechodzi do notatki.
- **Gdzie jest:**
  - `src/lib/viewPrefs.ts` — pole `readerSplitId: string | null` (stan w viewPrefs, zgodnie z planem); wpis w `VIEW_PREF_LABELS` („panel obok w czytniku”).
  - `src/hooks/useReaderNav.ts` — `splitNote` (notatka z `readerSplitId`, bez prywatnych i bez tej, którą już czytasz) i `setSplit`.
  - `src/pages/Index.tsx` — przekazuje `splitNote` i `onSplit` do `NoteReader`.
  - `src/components/NoteReader.tsx` — `splitClickRef` (ostatni klik miał Ctrl/Cmd; zapisywany przez `onClickCapture` na treści i na panelu), w `handleWiki` gałąź Ctrl+klik, zakładka `split` w `SIDE_TABS`, panel z `data-split-note`.
- **Jak działa i dlaczego:**
  - Podział to panel, nie drugi czytnik. Czytnik jest nakładką z własnym tłem, historią (`useOverlayHistory`) i klawiaturą; dwie nakładki obok siebie wymagałyby przebudowy tego wszystkiego. Panel daje „dwie notatki obok siebie” bez ryzyka dla klawiatury i historii.
  - Ctrl wykrywa się w fazie capture (`onClickCapture`), bo `WikiLink` przekazuje do `onWikiClick` tylko tekst, bez zdarzenia.
  - Stan w viewPrefs przeżywa przeładowanie. Odczyt sprawdza `typeof`, więc uszkodzony zapis to brak notatki, a nie błąd.
- **Ograniczenia i pułapki:**
  - Tylko jedna notatka obok (nie lista kart). Karty (kilka notatek w pasku) to osobny krok, jeśli będzie potrzebny.
  - Na węższym ekranie Ctrl+klik działa jak zwykły klik (brak panelu).
  - Klik w link w panelu „Obok” przenosi czytaną notatkę (nie zmienia panelu) — zwykły klik, bez Ctrl.
  - Konspekt nadal w treści, nie w panelu (jak w 3.6).
- **Testy:**
  - `e2e/reader-side-panel.spec.ts`: Ctrl+klik na `[[Plan]]` przełącza na „Obok”, pokazuje „Cel”, a „Zakupy” zostaje czytana.
  - `src/hooks/useFilteredNotes.test.ts` i `viewPrefs` (typy): dopisane pole `readerSplitId`.
- **Poprawka (2026-10-26):** czytnik w trybie podglądu zamykał się po Ctrl+kliku. Przyczyna: efekt rejestracji sekcji siatki (`NoteGrid.tsx`) zależał od `notes` i callbacków; każda ich zmiana wyrejestrowywała sekcję, a `registerGridNavSection` przy wyrejestrowaniu czyści `previewId`, gdy notatka nie należy do pozostałych sekcji. Teraz handlery są w ref, a sekcja rejestruje się tylko przy zmianie `navOrder` lub listy kafli (`noteIdsKey`); odczyt przez `Proxy`, więc semantyka opcjonalnych handlerów się nie zmienia. Ta sama poprawka dotyczy każdej zmiany `notes` w trakcie podglądu, nie tylko Ctrl+kliku.
- **Dalsza korekta (2026-10-26):** czyszczenie podglądu po odrejestrowaniu sekcji (`gridKeyboardNav.ts`) odbywa się w mikrozadaniu, więc ponowna rejestracja tej samej listy (także przy zmianie listy kafli, nie tylko `notes`) nie zdejmuje podglądu. Test: `gridKeyboardNav.test.ts` (ponowna rejestracja zachowuje podgląd). Handlery w ref aktualizuje `useLayoutEffect`, nie render.
- **Commit:** `47c93fe`, 2026-10-24. Poprawka z 2026-10-26 jest niezacommitowana (do commita po zielonym e2e).

## Sieć wiedzy — notatki tygodnia i miesiąca (Faza 3.8, 2026-10-24)

- **Co robi:** obok notatki dnia są teraz notatka tygodnia (np. „Tydzień 43 · 2026”) i notatka miesiąca („Październik 2026”). Klik w chip w composerze („Notatka tygodnia”, „Notatka miesiąca”) albo pozycja w palecie poleceń otwiera notatkę okresu, a jeśli jej nie ma, tworzy ją z szablonem (cele, co wyszło, wnioski). Jedna notatka na okres: kolejne kliknięcie otwiera tę samą.
- **Gdzie jest:**
  - `src/lib/periodNote.ts` — logika: `isoWeek` (tydzień ISO 8601, poniedziałek na początku), `periodKey(kind, now)` (`YYYY-Www` / `YYYY-MM`), `periodTitle`, `findPeriodNote`, stałe `PERIOD_LABEL` (etykiety „tydzień”, „miesiąc”) i `PERIOD_TEMPLATE`. Typ `PeriodKind = "week" | "month"`.
  - `src/lib/safeProjection.ts` — `safePeriodKey` (walidacja wartości z Yjs).
  - `src/lib/yjs/codec.ts` — pole `periodKey` w `NOTE_SCALAR_FIELDS`, zapis i odczyt.
  - `src/lib/noteSchema.ts` — `periodKey` w schemacie notatki (zod, `catch(undefined)`).
  - `src/hooks/useNotes.ts` — typ `Note.periodKey`; kopia notatki go pomija.
  - `src/lib/privateNotes.ts` — kopia notatki prywatnej też go pomija.
  - `src/pages/Index.tsx` — `openPeriodNote(kind)`, przekazywane do `CommandPalette` i `QuickTemplates`.
  - `src/components/QuickTemplates.tsx` — dwa chipy obok „Notatka dnia”.
  - `src/components/CommandPalette.tsx` — dwie pozycje w grupie „Akcje”.
- **Jak działa i dlaczego:**
  - Notatka okresu rozpoznawana jest po polu `periodKey`, nie po tytule — tak jak notatka dnia po `dailyDate`. Tytuł można zmienić, a wikilinki i tak wskazują po tytule, więc duplikaty tytułów by psuły oba mechanizmy.
  - Osobne pole zamiast rozszerzenia `dailyDate`: nie zmienia się format danych notatki dnia, a starsze wersje aplikacji ignorują nieznane pole (zod `catch`, `safe*` zwracają `undefined`).
  - Klucz tygodnia to rok ISO, nie rok kalendarzowy: 2026-01-01 należy do `2026-W01`, a 2025-12-29 też do `2026-W01`.
  - Liczenie tygodnia idzie na dacie UTC zbudowanej z lokalnych składowych, więc strefa czasowa nie przesuwa dnia.
  - Duplikaty (dwa urządzenia offline) — wygrywa starsza notatka, jak przy notatce dnia.
- **Ograniczenia i pułapki:**
  - Brak szablonów zmiennych (`templateVars`) — szablon jest stały; plan przewidywał ewentualne zmienne, na razie nie są potrzebne.
  - Na Dziś (N4 planu rozwoju, 2026-12-15) karta zmiany ma pod notatką dnia wiersz „Tydzień: …” i „Miesiąc: …”, ale tylko dla notatek, które już istnieją — kto ich nie używa, nie dostaje nowego wiersza. Klik otwiera notatkę (`openNote`); zablokowana prywatna pokazuje „w skarbcu” zamiast tytułu (`periodNotesNow` w `src/components/review/TodayCards.tsx`, `periodNotes`/`onOpenNote` w `TodayShiftCard.tsx`; test `e2e/period-note.spec.ts`). W przypomnieniach notatek okresu nadal nie ma. Notatka okresu nie dopisuje znacznika godziny (w przeciwieństwie do dziennej).
  - Kosz się nie liczy (przy ponownym kliknięciu powstaje nowa notatka), Archiwum tak.
  - Stare wersje aplikacji nie pokazują pola `periodKey`, ale nie gubią notatki — pole jest po prostu nieznane.
- **Testy:**
  - `src/lib/periodNote.test.ts` — tydzień ISO na granicy roku (2025-12-29, 2026-12-31 → W53), klucze, tytuły, wybór po kluczu, kosz, duplikaty, `safePeriodKey`.
  - `e2e/period-note.spec.ts` — chip „Notatka tygodnia” tworzy raz i kolejne kliknięcie nie dubluje; „Notatka miesiąca” ma osobny klucz.
  - `e2e/daily-note.spec.ts` i `e2e/bundle.spec.ts` — bez zmian w zachowaniu, zielone.
- **Commit:** `19f3eb3`, 2026-10-24.

## Sieć wiedzy — wyodrębnij zaznaczenie do nowej notatki (Faza 3.9, 2026-10-24)

- **Co robi:** w pasku narzędzi edytora notatki jest przycisk z nożyczkami („Wyodrębnij zaznaczenie do nowej notatki”). Zaznaczony fragment treści trafia do nowej notatki, a w bieżącej w tym samym miejscu zostaje `[[tytuł]]`. Tytuł nowej notatki to pierwsza niepusta linia zaznaczenia (bez znaczników Markdown, do 60 znaków). Jeśli tytuł jest już zajęty przez inną żywą notatkę, dostaje sufiks „(2)”, żeby link nie wskazał na starą notatkę. Bez zaznaczenia pojawia się podpowiedź i nic się nie zmienia.
- **Gdzie jest:**
  - `src/lib/extractNote.ts` — `titleFromSelection`, `uniqueNoteTitle`, `replaceSelectionWithLink`, stałe `EXTRACT_TITLE_MAX` i `EXTRACT_TITLE_FALLBACK`.
  - `src/lib/wikiNoteActions.ts` — `createNoteFromSelection(selected)` tworzy notatkę; `createNoteWithTitle` dostało drugi parametr `content` (domyślnie pusty).
  - `src/hooks/useNoteEditSession.ts` — `handleExtractSelection`: czyta zaznaczenie z `textareaRef`, podmienia treść przez `writeContent`, pokazuje toast i ustawia kursor za linkiem.
  - `src/components/NoteEditor.tsx` — przycisk (ikona `Scissors`) tuż za paskiem formatowania.
- **Jak działa i dlaczego:**
  - Zaznaczenie bierze się z `TextControl` (`selectionStart`/`selectionEnd`), tak jak „Pogrubienie”, więc działa w obu silnikach edytora (textarea i CodeMirror).
  - Kolejność: najpierw powstaje nowa notatka, potem podmiana w bieżącej. Zmiana bieżącej idzie szkicem, więc zapisze ją autozapis, „Zapisz” albo odmontowanie.
  - Nowa notatka idzie przez `yjsStore.upsertNote` tą samą ścieżką co notatka z wikilinka — bez osobnej logiki zapisu.
  - Tytuł musi być unikalny, bo `resolveWikiTarget` bierze pierwszą notatkę o danym tytule. Sprawdzane są tylko żywe notatki, tak jak przy rozwiązywaniu linków (kosz się nie liczy).
  - Znaki `[ ] | #` są usuwane z tytułu, bo złamałyby składnię `[[cel|tekst#nagłówek]]`.
- **Ograniczenia i pułapki:**
  - Toast ma „Cofnij” (N2 planu rozwoju, 2026-12-15): usuwa nową notatkę i wstawia wyodrębniony tekst z powrotem w miejsce `[[tytuł]]` (`restoreExtractedSelection` w `src/lib/extractNote.ts`). Bierze bieżącą treść, więc tekst dopisany po wyodrębnieniu zostaje. Gdy edytor jest już zamknięty albo link zmieniono, nic nie usuwa i mówi to w dymku. Testy: `src/lib/extractNote.test.ts`, `e2e/extract-note.spec.ts`.
  - Zaznaczenie obejmujące część istniejącego `[[linku]]` nie jest pilnowane; wynik może być zepsutym linkiem, jak przy każdej ręcznej edycji.
  - Nowa notatka nie otwiera się sama — użytkownik zostaje w bieżącej.
  - Przycisk jest zawsze widoczny, także bez zaznaczenia. Nie śledzimy stanu zaznaczenia po każdym ruchu kursora.
  - Tytuł przycinany do granicy słowa przy 60 znakach.
- **Testy:**
  - `src/lib/extractNote.test.ts` — tytuł z Markdown i znaków składni, przycinanie, tytuł zastępczy, unikalność bez względu na wielkość liter, podmiana i rozpoznanie nowego linku.
  - `e2e/extract-note.spec.ts` — zaznaczenie wyodrębnia się, a w bieżącej zapisuje się `[[link]]`; bez zaznaczenia tylko podpowiedź. Spec działa w `chromium` i w `chromium-cm` (dopisany do `testMatch` w `playwright.config.ts`).
- **Commit:** `ec05e34`, 2026-10-24.

## Kompozytor — „Cały dzień” i termin z pustych Terminów (2.5, 2026-10-26)

- **Co robi:** w wyborze terminu paska nowej notatki działa „Cały dzień (o 9:00)” i zapisuje się jako przypomnienie całodzienne (`reminderAllDay`). Przycisk „Nowa notatka” w pustych Terminach otwiera kompozytor z otwartym oknem terminu (akcja `"reminder"` w `ComposerAction`).
- **Gdzie:** `src/components/AddNoteBar.tsx` (stan `reminderAllDay`, `reminderOpenSignal`, `ComposerExtras.reminderAllDay`, akcja `reminder` w `expand` i w efekcie); `src/components/ReminderPicker.tsx` (`openSignal`, otwarcie po zmianie sygnału); `src/pages/Index.tsx` (zapis `reminderAllDay` w `handleComposerAdd`, `onNew` w pustym widoku Terminów).
- **Szkic:** od 2026-12-15 (D2 planu rozwoju) „Cały dzień” jest w szkicu (`Draft.reminderAllDay`, tylko przy terminie) — przeżywa odświeżenie i wznowienie odłożonego szkicu. Starsza wersja pole pomija i traci samą flagę (pole opcjonalne, zasada 5 w `docs/dane-wersje.md`). Test: `src/lib/noteDraft.test.ts`.
- **Testy:** `e2e/composer-reminder.spec.ts` (okno terminu po „Nowa notatka”, zapis z „Cały dzień”).

## Notatki — arkusz „⋯” w grupach (plan mobile A4, 2026-10-28)

### Co robi
- Arkusz „⋯” na telefonie (i rozwinięcie „Więcej opcji” na komputerze) grupuje akcje notatki pod nagłówkami: **Wygląd** (ikona i okładka, ulubione, rozciągnięcie, większy tekst), **Porządek** (blokada edycji, podstrona, obrazek, rysunek, etykiety, folder, duplikat), **Udostępnij** (udostępnianie, prezentacja, kopia jako Markdown), **Zaawansowane** (alias, notatka prywatna, historia wersji).
- Pusta grupa (np. w archiwum) nie pokazuje nagłówka.

### Gdzie jest
- `src/components/NoteCardActions.tsx` — `MoreGroup` (nagłówek `h3`, `display: contents`) i `MoreActions`, który zwraca cztery grupy. Elementy nie zmieniły treści, tylko kolejność i opakowanie.
- `src/components/NoteCardDialogs.tsx` — `ActionSheet`: usunięty dawny nagłówek „Więcej”, reszta arkusza bez zmian (Kolor, Szybkie).

### Jak działa i dlaczego
- `contents` wkłada przyciski grupy wprost do rodzica. Dzięki temu ta sama struktura działa w siatce arkusza (`note-sheet-grid`, nagłówek `col-span-full`) i w rzędzie `flex-wrap` na komputerze (nagłówek `w-full`).
- Etykiety przycisków (`title`) zostały bez zmian, więc testy i czytniki ekranu widzą te same nazwy.

### Ograniczenia i pułapki
- Grupy są dla skanowania, nie hierarchią: „Wygląd” zawiera ulubione i obrazek. Nazwy zgodne z planem, przyporządkowanie to decyzja, którą można zmienić przez przestawienie elementu.
- Etykieta „Przypomnienie” w rzędzie Szybkie zawija się w środku słowa („Przypomnieni / e”) na 390 px. To problem sprzed tej zmiany, nie zrobione.

### Testy
- Vitest: grupa „Note” — 221 testów zielonych; jeden test wydajności wyszukiwania (`searchNotes.test.ts`, 50 ms) przegrywa pod obciążeniem, a w izolacji przechodzi.
- `tsc` i eslint czysto.
- Przeglądarka (Pixel 7, poza repo): arkusz pokazuje nagłówki Kolor, Szybkie, Wygląd, Porządek, Udostępnij, Zaawansowane; brak przewijania w bok; brak błędów na stronie.
- E2e nie uruchamiane.

## Graf notatek — telefon: pionowe płótno i przybliżanie (plan mobile D1 + E5, 2026-10-28)

### Co robi
- Na telefonie graf ma pionowe płótno (600×760), węzły i etykiety są czytelniejsze. Przyciski **przybliż / oddal / cały graf** (skala 1–3). Na komputerze bez zmian.

### Gdzie jest
- `src/components/NoteGraph.tsx` — `PHONE` / `DESKTOP` (wymiary płótna), stan `view`, pasek przybliżania (tylko gdy `phone`), `viewBox` z `graphViewBox`.
- `src/lib/noteGraph.ts` — `GraphView`, `zoomView`, `graphViewBox`, `GRAPH_VIEW_RESET`, `GRAPH_MAX_SCALE`.

### Ograniczenia i pułapki
- **Nie zrobione:** szczypanie i przesuwanie widoku palcem oraz arkusz z podglądem węzła (plan D1). Przybliżanie działa przyciskami, a przesuwanie tylko przez zmianę środka widoku (`cx`, `cy`), które jeszcze nie są ustawiane gestem.
- Układ liczy Worker z wymiarami `W`/`H`, więc zmiana z telefonu na komputer przelicza układ.

### Testy
- `src/lib/noteGraph.view.test.ts` (skala, granice płótna, reset).

## Wyszukiwanie na telefonie (A1, plan mobile 2026-10-28)

- **Co robi.** Na telefonie każdy widok ma wejście do wyszukiwania. W widokach bez własnego pola szukania (Grafik, Kalendarz, Nauka, Długi, Ćwiczenia) jest lupa „Szukaj i polecenia” w nagłówku i slot „Szukaj” w dolnym pasku; oba otwierają paletę poleceń. W widokach z polem szukania (Notatki, Dziś, Archiwum itd.) pole jest w treści, a lupy w nagłówku nie ma.
- **Gdzie.** `src/components/AppHeader.tsx` (przycisk lupy, warunek `!viewSearches && onOpenPalette`), `src/lib/viewSearch.ts` (`viewHasSearch`, zbiór `VIEWS_WITHOUT_SEARCH`).
- **Decyzja (2026-10-28).** Lupa zostaje w nagłówku i w dolnym pasku — oba miejsca, bo na telefonie nagłówek bywa daleko od kciuka, a pasek jest pod ręką. Slot w pasku pojawia się tylko tam, gdzie nie ma pola szukania, więc pasek nie puchnie w widokach z polem.
- **Pole szukania na komputerze.** Ten sam `viewSearches` steruje polem `SearchBar` w nagłówku (`hidden sm:block`): pole jest tam, gdzie `viewHasSearch(view)` zwraca `true`. Pułapka: w `c4e3fe3` warunek pola został odwrócony razem z lupą (`!viewSearches`) — pole znikło z Notatek, a pojawiło się w Grafiku i Kalendarzu. Naprawione 2026-10-29; wyłapuje to `e2e/search-backup.spec.ts`.
- **Testy.** `e2e/search-phone.spec.ts` (Grafik na 390 px: lupa i slot otwierają paletę; Notatki: lupy w nagłówku nie ma). 2/2 zielone. `e2e/search-backup.spec.ts` (pole w nagłówku na komputerze).

## Wyszukiwanie notatek w Workerze (Cykl 3, punkt 3.2, 2026-11-12)

- **Co robi:** indeks MiniSearch notatek żyje w Workerze, więc budowa indeksu (ok. 0,5 s przy 5000 notatek na komputerze, kilka razy więcej na telefonie) i zapytania nie blokują pisania. Widoki działają jak dotąd; do czasu odpowiedzi Workera pokazują dokładne trafienia (bez ogonków), potem wynik rozmyty.
- **Gdzie:** `src/lib/noteSearchCore.ts` (wspólny rdzeń: `IndexDoc`, pola, wagi, `tokenize`, `createNoteIndex`), `src/lib/noteSearchEngine.ts` (strona: różnicowa synchronizacja, pamięć podręczna wyników, `lookup`, `subscribe`), `src/workers/noteSearchHandlers.ts` (`noteSync`, `noteSearch`), `src/workers/search.worker.ts` (jeden Worker dla notatek i Pracy), `src/lib/searchNotes.ts` (`searchNotes` bez zmiany sygnatury, `useSearchVersion`, `setNoteSearchEngine` do testów), `src/lib/fold.ts` (`fold` wydzielony, żeby Worker nie ciągnął `searchQuery.ts`).
- **Jak działa:** do Workera idą tylko dokumenty, które zmieniły się od ostatniej wysyłki (dokument liczony raz na obiekt notatki). Wynik zapytania to uszeregowane id w pamięci podręcznej ważnej do następnej zmiany indeksu; `searchNotes` mapuje je na notatki z tablicy wywołania, więc kosz i archiwum nie wypływają w innych widokach. Notatki zablokowane są usuwane z indeksu. Worker zwalniany po 120 s bezczynności wstaje z pustym indeksem — strona poznaje to po znaczniku życia (`epoch`) w odpowiedzi i wysyła wszystko jeszcze raz. Bez Workerów (jsdom) albo po błędzie działa dotychczasowy indeks w głównym wątku. Widoki, które wołają `searchNotes` (lista, pasek boczny, paleta, Kalendarz, szybkie dodawanie, archiwum w Terminach), mają `useSearchVersion` w zależnościach `useMemo`.
- **Ograniczenia:** zysk widać dopiero razem z renderem siatki przy przewijaniu (ADR-7, `docs/PERFORMANCE.md`): najdłuższe zadanie przy 3000 notatkach 0,3–0,7 s zamiast ok. 2 s bez Workera. Do odpowiedzi Workera wynik to poprzednia lista (gdy zapytanie jest jej rozwinięciem lub skróceniem) albo dokładne trafienia; indeks w Workerze nie usuwa notatek, które zniknęły z każdej tablicy (jak dotąd w głównym wątku); zrzut indeksu do IndexedDB nie jest zrobiony (wstawanie Workera po bezczynności buduje indeks od nowa).
- **Testy:** `src/lib/noteSearchEngine.test.ts` (kanał w pamięci: wynik z pamięci podręcznej, edycja, blokada, zawężanie do tablicy, restart Workera, błąd Workera, integracja z `searchNotes`), dotychczasowe `searchNotes.test.ts`, `workSearch.test.ts`.

## Siatka notatek: karty montowane przy przewijaniu (Cykl 3, 2026-11-12)

- **Co robi:** lista notatek pokazuje od razu pierwszą paczkę kart (24), a kolejne (po 48) dorysowuje, gdy przewijanie zbliża się do końca zamontowanej części. Wcześniej reszta dociągała się w tle, aż w DOM były wszystkie karty — przy tysiącach notatek wpisanie zapytania blokowało telefon na kilka sekund.
- **Gdzie:** `src/components/NoteGrid.tsx` (`useRenderedCount`, strażnik `data-grid-sentinel`, `renderUpTo`, `whenRendered`), `src/lib/gridReveal.ts` (`requestNoteRender`, `onNoteRenderRequest`), `src/hooks/useNoteNavigation.ts` (`revealNote` prosi o dorysowanie karty).
- **Jak działa:** pod listą stoi strażnik obserwowany przez `IntersectionObserver` z zapasem 1200 px; po każdej paczce powstaje nowy obserwator, którego pierwsze wywołanie dociąga kolejną paczkę, jeśli strażnik wciąż jest blisko (krótka lista na wysokim ekranie wypełnia się bez przewijania). „Pokaż tę notatkę”, strzałki, Enter i skróty klawiatury proszą siatkę o zamontowanie zakresu do wskazanej karty i czekają na nią do kilkunastu klatek. Przeciąganie i mozaika działają na zamontowanych kartach. Bez `IntersectionObserver` (jsdom, stare przeglądarki) — dociąganie w wolnych chwilach jak dawniej.
- **Ograniczenia:** „Znajdź na stronie” przeglądarki nie widzi kart, do których jeszcze nie przewinięto; przeciągnięcie karty na miejsce poniżej zamontowanej części wymaga najpierw przewinięcia; karty raz zamontowane zostają w DOM (to nie pełna wirtualizacja — przy przewinięciu przez tysiące notatek DOM rośnie jak dawniej).
- **Testy:** `src/components/NoteGrid.test.tsx` (paczki przy strażniku, prośba o dorysowanie, krótka lista bez strażnika); pomiar `scripts/measure-notatki.mjs` w `docs/PERFORMANCE.md`.

## Notatki — podzadania: rodzic odhacza dzieci (plan 2.2, 2026-11-12)

- **Co robi:** odhaczenie pozycji głównej listy odhacza też jej nieukończone podzadania (wcięte pozycje zaraz pod nią); w edytorze dymek „Odhaczono też podzadania: N” z „Cofnij”. Cofnięcie odhaczenia rodzica zostawia podzadania bez zmian. Tak samo na kaflu i w czytniku.
- **Gdzie:** `src/lib/checklistTree.ts` (`childIds`, `toggleChecklistItem`), `ChecklistEditor.tsx`, `NoteCard.tsx` (`handleChecklistToggle`), `Index.tsx` (odhaczanie w czytniku).
- **Ograniczenia:** bez zwijania podzadań i bez przeciągania rodzica razem z dziećmi (reszta punktu 2.2); dymek z „Cofnij” tylko w edytorze.
- **Testy:** `src/lib/checklistTree.test.ts`.

## Notatki — link [[…]] z palety (plan 2.5, część, 2026-11-12)

- **Co robi:** przy otwartej notatce z tytułem paleta poleceń ma w „Ta notatka” pozycję „Kopiuj link [[tytuł]]” — kopiuje link do wklejenia w innej notatce.
- **Gdzie:** `src/lib/noteMarkdown.ts` (`wikiLinkOf`, `copyWikiLink`), `CommandPalette.tsx`.
- **Przenieś i eksportuj:** w „Ta notatka” doszły „Przenieś do folderu…” (drugi ekran palety z listą folderów ze ścieżką „A / B”, „Bez folderu” i „Wróć”; ta sama funkcja co na kaflu, z błyskiem) oraz „Eksportuj jako HTML / PDF / Markdown” (biblioteki ładowane leniwie; bez notatek prywatnych). Stan ekranu: `pickFolder` w `CommandPalette.tsx`, prop `onMoveToFolder` z `Index.tsx`.
- **Ograniczenia:** z punktu 2.5 nadal brak w palecie: historii wersji i wyodrębnienia (działają na sesji edytora i zaznaczeniu, nie na samej notatce); trafienia w nagłówkach i blokach już są jako osobna sekcja (`sectionHits.ts`). Notatki prywatne (zablokowane) nie mają „Kopiuj link” ani eksportu. Bez testu e2e (pełne e2e na końcu).
- **Testy:** `src/lib/noteMarkdown.test.ts`.

## Notatki — pliki przeciągnięte na edytor (plan 2.6, 2026-11-12)

- **Co robi:** obraz albo PDF przeciągnięty na otwartą notatkę trafia do niej — obraz do zdjęć notatki, PDF do załączników — z dymkiem „Dodano plik do notatki”. Wklejony PDF też idzie do załączników (wklejony obraz jak dotąd do zdjęć). Przeciągany tekst działa jak wcześniej.
- **Gdzie:** `src/hooks/useNoteImages.ts` (`handleEditDragOver`, `handleEditDrop`, `addFiles`), `NoteEditor.tsx` (`onDragOverCapture`/`onDropCapture` na całym edytorze, poza notatkami zablokowanymi), `NoteCard.tsx`.
- **Jak działa:** pliki idą przez `importNoteFiles` (ta sama droga co udostępnianie i Skrzynka: zmniejszanie obrazów do 2 MB, limit łączny załączników, komunikaty o odrzuconych). Zdarzenie jest łapane w fazie przechwytywania, zanim CodeMirror wstawiłby zawartość pliku jako tekst.
- **Ograniczenia:** obraz nie jest wstawiany w treść jako `![[…]]` — trafia do galerii zdjęć notatki, jak przy „Dodaj obraz”; brak paska postępu przy dużych plikach.
- **Testy:** `src/hooks/useNoteImages.test.ts`.

## Notatki — zmiana nazwy i scalanie etykiet z „Cofnij” (plan 3.4, 2026-11-12)

- **Co robi:** po zmianie nazwy etykiety w pasku bocznym dymek mówi, ile notatek się zmieniło („Zmieniono #dom na #mieszkanie · 5 notatek”), a gdy nowa nazwa już istnieje — że to scalenie („Scalono #a z #b · 3 notatki”). „Cofnij” przywraca dokładne etykiety każdej zmienionej notatki (także w archiwum i koszu) i dawną gałąź etykiet; nowa etykieta bez notatek znika.
- **Gdzie:** `src/lib/labelTree.ts` (`planLabelRename`), `AppSidebar.tsx` (`renameLabelWithUndo`); sama zmiana jak dotąd w `yjsStore.renameLabelEverywhere`.
- **Ograniczenia:** liczba notatek jest w dymku po zmianie, nie w podglądzie przed nią; notatki prywatne (zablokowane) mogą nie dać się przywrócić przez „Cofnij”.
- **Testy:** `src/lib/labelTree.test.ts`; e2e `label-tree.spec.ts`, `saved-filters.spec.ts`.

## Notatki — podpowiedź duplikatu przy tworzeniu (plan 3.5, 2026-11-12)

- **Co robi:** gdy tytuł nowej notatki w pasku dodawania pokrywa się z tytułem istniejącej (bez ogonków, wielkości liter i interpunkcji), pod polem tytułu pojawia się „Masz już notatkę „X”.” z przyciskiem „Otwórz istniejącą”. Zapis działa dalej normalnie — to tylko podpowiedź.
- **Gdzie:** `src/lib/noteDuplicate.ts` (`titleKey`, `findTitleDuplicate`), `AddNoteBar.tsx` (propsy `findDuplicate`, `onOpenDuplicate`, liczone odroczonym tytułem), `Index.tsx` (notatki aktywne i z archiwum).
- **Ograniczenia:** dopasowanie dokładne po normalizacji, bez literówek (MiniSearch z planu pominięty, żeby nie było fałszywych podpowiedzi); tytuły krótsze niż 3 znaki i kosz się nie liczą.
- **Testy:** `src/lib/noteDuplicate.test.ts`; e2e `notes.spec.ts`, `quick-capture.spec.ts`, `editing.spec.ts` bez zmian.

## Notatki — fragment treści na kaflu gaśnie zamiast urywać się (plan 4.2, 2026-11-12)

- **Co robi:** fragment treści na kaflu (4 linie, na telefonie 3) przy dłuższej notatce kończy się wygaszoną ostatnią linią, jak tekst schodzący pod krawędź kartki, zamiast wielokropka w pół zdania. Treść, która się mieści, zostaje w pełni czytelna.
- **Gdzie:** `src/index.css` (`.tile-fade`, `.tile-fade[data-clipped]`), `src/lib/clipObserver.ts` (`observeClip` — jeden wspólny `ResizeObserver` ustawia `data-clipped`), `NoteCardBody.tsx`.
- **Jak działa:** pole ma wysokość 6em (telefon 4,5em) przy interlinii 1,5; maska `linear-gradient` działa tylko z `data-clipped`, ustawianym, gdy `scrollHeight` > `clientHeight`. Zastępuje `line-clamp`, który przy kilku akapitach Markdownu ucinał w pół linii.
- **Ograniczenia:** atrybut odświeża się przy zmianie rozmiaru pola — gdy treść skróci się z długiej do dokładnie mieszczącej się, ostatnia linia może zostać wygaszona do najbliższej zmiany rozmiaru; bez `ResizeObserver` brak wygaszenia. Obwódka akcentu przy najechaniu (reszta punktu 4.2) — bez zmian.
- **Testy:** sprawdzone zrzutem (komputer 1280 px, telefon 390 px: kafle ucięte gasną, mieszczące się nie); `designTokens.test.ts`.

## Notatki — oś czasu wersji (plan 4.8, 2026-11-12)

- **Co robi:** okno „Historia wersji” pokazuje wersje na pionowej osi (kropka przy każdej, najnowsza w kolorze akcentu) z datą względną („około 2 godziny temu”, pełna data w podpowiedzi) i liczbą słów, które potem dopisano i usunięto („+4 −1 sł.” względem wersji nowszej albo bieżącej treści).
- **Gdzie:** `VersionHistoryDialog.tsx` (`data-testid="version-timeline"`), `src/lib/wordDiff.ts` (`wordChanges` na bazie `diffWords`).
- **Ograniczenia:** bez autora urządzenia — wersje go nie zapisują (wymagałoby zmiany modelu `versionsStore`); bardzo długie teksty liczone diffem linii (jak porównanie wersji), więc liczba słów jest wtedy przybliżona.
- **Testy:** `src/lib/wordDiff.test.ts`; sprawdzone zrzutem okna z trzema wersjami.

## Notatki — płótno w stylu zeszytu (plan 4.4, 2026-11-13)

- **Co robi:** płótno rysowania ma długopis, ołówek, zakreślacz i gumkę, przełącznik „Kratka” oraz jeden przewijany poziomo pasek narzędzi (bez zawijania w kilka rzędów). Rysik reaguje na nacisk, a szybki ruch jest gładszy.
- **Gdzie:** `src/components/DrawingCanvas.tsx` (`paintStrokes`, `paintGrid`, `compose`, `toPoint`, `startDrawing`/`draw`/`stopDrawing`).
- **Jak działa:** zamiast zdarzeń myszy i dotyku są Pointer Events z `setPointerCapture` (kreska nie urywa się na krawędzi) i tylko głównym wskaźnikiem (druga ręka nie zaczyna drugiej kreski). Punkt niesie `p` (nacisk); tylko dla `pointerType === "pen"` długopis rysuje odcinkami o grubości 0,35–1,65 × ustawiona, dla myszy i palca grubość jest stała. `getCoalescedEvents()` dokłada pośrednie próbki. Ołówek to 0,7 × grubość i 75 % krycia, zakreślacz 4 × grubość, 35 % krycia i zakończenie proste; oba rysowane jedną ścieżką, żeby kreska nie ciemniała na przecięciach. Kreska w toku jest też w `liveRef`, więc kilka zdarzeń w klatce nie gubi punktów. Kratka (24 px, jasnoniebieska) jest rysowana w `compose`, także w eksporcie.
- **Ograniczenia:** paleta kolorów nadal stała (8 kolorów, białe tło), bez kolorów z motywu i bez kratki dla ciemnego motywu — rysunek jest zapisywany jako obraz na białym tle. Kratka jest niedostępna przy rysowaniu po zdjęciu. Nazwa narzędzia „Ołówek” dotyczy teraz nowego, cieńszego narzędzia; dawny „Ołówek” nazywa się „Długopis”.
- **Testy:** brak nowych; istniejące e2e płótna to `photo-drawing`, `card-images`, `qol-etap5`, `etap6`, `site-plan-mark` (niepuszczane po tej zmianie).

## Notatki — wzory matematyczne (plan 5.4, 2026-11-13)

- **Co robi:** w notatce `$x^2$` (w linii) i `$$ … $$` (blok) są wyświetlane jako wzory KaTeX w czytniku i na kaflu. Błędny wzór pokazuje się czerwonym źródłem, reszta notatki działa.
- **Gdzie:** `src/lib/mathHint.ts` (`hasMath`), `src/lib/markdownMath.ts` (wtyczki `remark-math` i `rehype-katex` plus arkusz KaTeX), `MarkdownRendererImpl.tsx` (`useMathPlugins`), `needsMarkdown.ts` (`needsMarkdown` zna `hasMath`), `vite.config.ts` (`globIgnores`).
- **Jak działa:** `hasMath` stosuje regułę Pandoc: bez spacji po otwierającym i przed zamykającym `$` i bez cyfry po zamykającym, więc „kosztuje $5 i $10” nie jest wzorem. Dopiero wtedy renderer pobiera dynamicznie moduł z KaTeX (do czasu pobrania wzór jest tekstem). KaTeX nie jest w głównej paczce ani w precache (`markdownMath`, `KaTeX_*` w `globIgnores`); po pierwszym użyciu trafia do `static-assets`. `trust` wyłączone, `throwOnError: false`.
- **Ograniczenia:** offline przed pierwszym użyciem wzór zostaje tekstem. Wzory nie są w edytorze CodeMirror (podgląd tylko w czytniku i na kaflu), nie ma ich w eksporcie HTML/PDF. Notatka z prawdziwym wzorem i ceną w formie `$5 i $10` w jednej linii może zinterpretować cenę jako wzór.
- **Testy:** `src/lib/mathHint.test.ts`, `src/components/MarkdownRenderer.math.test.tsx`; `e2e/bundle.spec.ts` (budżety) przechodzi.

## Wyszukiwanie przy 3000 notatkach — koszty w głównym wątku (2026-12-07)

- **Co robi:** z Workerem kolejne zapytanie przy 3000 notatkach i dławieniu ×4 skraca się ze 185 do 64 ms, a najdłuższe zadanie z 1,15 do 0,86 s. Użytkownik niczego nowego nie widzi.
- **Gdzie jest:** `src/lib/searchNotes.ts` (`hayOf`, `exactHits`), `src/lib/searchHighlight.ts` (`foldChar`, `foldWithMap`), `src/components/NoteGrid.tsx` (prop `searching`, `animateLayout`), `src/pages/Index.tsx` (`searching={!!deferredSearch.trim()}`).
- **Jak działa:** profil CPU pokazał trzy koszty w głównym wątku. (1) Dokładne trafienia, pokazywane do odpowiedzi Workera, przy każdym znaku zdejmowały ogonki z całej treści wszystkich notatek. Teraz tekst bez ogonków jest liczony raz na obiekt notatki (`WeakMap`, jak `docOf`). Zmieniona notatka to nowy obiekt, więc nie ma nieaktualnych wpisów. (2) Wyróżnianie trafień na kafelku (`firstSnippet` → `foldWithMap`) wołało `fold` (z `normalize("NFD")`) na każdym znaku treści. Teraz ASCII jest zamieniane od ręki, a reszta znaków idzie przez mapę. (3) Zawężenie listy z tysięcy kart do kilkudziesięciu włączało `layout` framer-motion (próg 40 kart). Każda nowa karta mierzyła wtedy przewinięcie i wymuszała przeliczenie stylu całej strony. Podczas wyszukiwania siatka nie animuje przesunięć.
- **Ograniczenia i pułapki:** w czasie wyszukiwania przypięcie albo usunięcie karty nie animuje przesunięcia sąsiadów (wyjście karty nadal działa). Koszt `drag="x"` (węzeł projekcji framer-motion na każdej karcie, ~0,5 s przy wejściu wyników) usunięty 2026-12-08 — własny gest w `useCardGestures`; najdłuższe zadanie z Workerem 862 → 308 ms, suma długich zadań 2545 → 1453 ms. Tekst bez ogonków dubluje w pamięci treść notatek, przy których szukano (ok. 3 MB przy 3000 × 1 KB).
- **Testy:** `src/lib/searchHighlight.test.ts`, `src/lib/searchNotes.test.ts`, `src/components/NoteGrid.test.tsx`; e2e `search-highlight`, `search-phone`, `search-backup`, `card-motion`, `motion-frames`; pomiar `scripts/measure-notatki.mjs` (napisy przywracania poprawione na „Przywróć z pliku kopii” / „Przywróć kopię”), wyniki w `docs/PERFORMANCE.md`.
- **Commit:** `543cf132`, 2026-12-07; własny gest zamiast `drag="x"` — `a89b6f97`, 2026-12-08.

## Notatki — zrzut indeksu wyszukiwania w IndexedDB (plan 3.2, 2026-11-13)

- **Co robi:** wyszukiwanie notatek nie buduje indeksu od zera przy każdym starcie. Worker zapisuje indeks i po starcie go wczytuje, więc przy tysiącach notatek indeksowane są tylko te zmienione.
- **Gdzie:** `src/workers/noteSearchHandlers.ts` (`noteSync` z parametrem `full`, `flushNoteIndexSnapshot`, `INDEX_DB`), `src/lib/noteSearchCore.ts` (`loadNoteIndex`, `docFingerprint`, `INDEX_FORMAT`), `src/lib/noteSearchEngine.ts` (pierwsza wysyłka i wysyłka po restarcie Workera są `full`), `ErrorBoundary.tsx` (twardy reset usuwa też bazę).
- **Jak działa:** osobna baza `kaczy-note-index-v1` (`idb-keyval`, klucz `snapshot`) trzyma `MiniSearch#toJSON` i odciski dokumentów (cyrb53 z pól). Zapis idzie 3 s po ostatniej zmianie. Po starcie Worker wczytuje zrzut, a pierwsza synchronizacja `full` pomija notatki o tym samym odcisku, podmienia zmienione i usuwa te, których strona już nie ma. Do czasu pierwszej synchronizacji `noteSearch` zwraca pustą listę, żeby nie pokazać notatek ze starego zrzutu (np. usuniętych albo zablokowanych w międzyczasie). Zrzut z innym `INDEX_FORMAT` (pola, wagi) albo uszkodzony jest odrzucany.
- **Usunięte słowa:** `MiniSearch#discard` tylko odznacza dokument, więc przed zapisem zrzutu po usunięciu albo zablokowaniu notatki Worker robi `vacuum`. Zrzut z odznaczonymi dokumentami ze starszej wersji czyści się przy pierwszym szukaniu.
- **Ograniczenia:** zrzut zawiera tekst notatek jawnych (prywatne są z indeksu usuwane, jak wcześniej) i leży obok danych w IndexedDB. Po zmianie samego `tokenize` trzeba ręcznie podnieść numer w `INDEX_FORMAT`. Zmiany z ostatnich 3 s przed zamknięciem karty nie trafiają do zrzutu, ale następny start je nadrabia po odcisku. Przy `full` notatki spoza pierwszego źródła są dopisywane później, gdy widok ich użyje.
- **Testy:** `src/workers/noteSearchHandlers.test.ts`, `src/lib/noteSearchEngine.test.ts` (restart Workera).

## Notatki — podgląd PDF w czytniku (plan 5.6, 2026-11-13)

- **Co robi:** przy załączniku PDF w czytniku jest „Pokaż podgląd”, który rozwija plik w ramce pod wierszem załącznika („Ukryj podgląd” zwija). Na iPhonie i iPadzie podglądu nie ma — zostaje „Otwórz w nowej karcie”.
- **Gdzie:** `src/components/AttachmentsList.tsx` (`PdfPreview`, użyty w `AttachmentsReadOnlyList`), `netlify.toml` i `vercel.json` (CSP `frame-src 'self' blob:`).
- **Jak działa:** bajty z `readAttachment` trafiają do `Blob` o stałym typie `application/pdf`, a ramka dostaje `URL.createObjectURL`. Adres jest zwalniany przy zwinięciu i zamknięciu czytnika. Typ jest narzucony, więc plik nigdy nie jest renderowany jako HTML. Nie używamy `<object>` ani `<embed>` (`object-src 'none'`).
- **Ograniczenia:** podgląd wymaga wbudowanej przeglądarki PDF (na części telefonów z Androidem ramka pokaże tylko przycisk pobrania — wtedy działa „Otwórz”). Tylko w czytniku, nie w edytorze i na kaflu. Nie ma podglądu pliku, którego nie ma jeszcze na tym urządzeniu (pokazuje błąd wczytania).
- **Testy:** `e2e/attachments.spec.ts`, `src/lib/securityHeaders.test.ts`.

## Notatki — kolorowanie bloków kodu (plan 5.3, 2026-11-13)

- **Co robi:** bloki kodu z językiem (` ```ts `, ` ```json `, ` ```sql ` …) mają kolory składni w czytniku, na kaflu i w edytorze. Obsługiwane: JavaScript, JSX, TypeScript, TSX, JSON, CSS, HTML, XML/SVG, SQL, Python, YAML (z aliasami jak `js`, `py`, `yml`). Blok bez języka albo z nieznanym zostaje zwykłym tekstem.
- **Gdzie:** `src/lib/codeLanguages.ts` (lista `CODE_LANGUAGES`), `src/lib/codeHighlight.ts` (`highlightCode`, `knownCodeLanguage`), `src/components/HighlightedCode.tsx`, `MarkdownRendererImpl.tsx` (komponent `code`), `src/components/editor/cmExtensions.ts` (`codeLanguages`), `src/index.css` (klasy `.code-hl .tok-*`), `vite.config.ts` (grupa `codelang`).
- **Jak działa:** jedna lista języków dla edytora i czytnika. Czytnik używa tej samej gramatyki Lezer przez `highlightTree` z `classHighlighter`, więc nie ma drugiej biblioteki. Każdy język to osobny `import()`, pobierany przy pierwszym bloku. Gramatyki są w grupie `codelang` poza precache (`globIgnores`), a komponent ładuje je dynamicznie, więc nie wchodzą do startu. Do czasu pobrania blok jest zwykłym tekstem w tym samym `<pre>`. Kolory to tokeny motywu (`accent`, `success`, `warning`) zmieszane z kolorem tekstu.
- **Ograniczenia:** zamiast pełnego `@codemirror/language-data` jest krótka lista 11 języków (powód: budżet precache 4,3 MiB, który jest prawie wyczerpany — 4,28 MiB). Bloki powyżej 20 000 znaków nie są kolorowane. Offline przed pierwszym użyciem danego języka blok jest zwykłym tekstem. Kontrast kolorów nie był sprawdzany axe osobno dla bloków kodu.
- **Testy:** `src/lib/codeHighlight.test.ts`, `e2e/code-highlight.spec.ts`, `e2e/bundle.spec.ts` (budżety).

## Notatki — nowe typy pól (plan 6.1, 2026-11-13)

- **Co robi:** własne pola notatek (Pola w tabeli i czytniku) mają pięć nowych typów: **Tak/nie** (pole wyboru), **Odnośnik** (klikalny adres), **Wiele wyborów** (kilka opcji z listy, menu z polami zaznaczenia) oraz **Utworzono** i **Zmieniono** (tylko do odczytu, z dat notatki). Wszystkie działają w sortowaniu kolumn i w wyszukiwarce (`pole:Zapłacone`, `pole:Tagi=praca`, `pole:Utworzono>2026-01-01`).
- **Gdzie:** `src/lib/noteProps.ts` (`PROP_TYPES`, `coerce`, `parsePropInput`, `cleanPropDef`, `isReadOnlyPropType`, `hasPropOptions`, `NoteTimes`), `src/components/NoteTable.tsx` (`PropCell`), `src/components/PropDefsDialog.tsx`, `src/lib/searchQuery.ts` (`matchesProp`, `matchesPropCompare`), `src/lib/import/commit.ts` (`inferPropType`), `src/lib/yjsStore.ts` i `src/hooks/useNotes.ts` (opcje także dla wielu wyborów), `src/hooks/useFilteredNotes.ts`.
- **Jak działa:** model danych bez zmiany kształtu (`PropValue` to nadal tekst lub liczba, więc Yjs, kopia i schemat nie potrzebują migracji). Tak/nie to `1` (odznaczone = brak klucza); wiele wyborów to opcje złączone znakiem nowej linii w kolejności opcji pola (opcje tracą przecinki i nowe linie); odnośnik przyjmuje tylko `http(s)://` albo gołą domenę (dostaje `https://`) — `javascript:` i `data:` są odrzucane także przy odczycie z dokumentu. „Utworzono” i „Zmieniono” nie trafiają do `props`: `propValueFor` bierze je z `createdAt`/`updatedAt` notatki (trzeci argument `NoteTimes`). Limit zapisanego tekstu `PROP_LIMITS.stored` (1000) pozwala na 20 opcji po 40 znaków.
- **Eksport i import:** pola tylko do odczytu nie trafiają do eksportu `.md`/ZIP (są w metadanych notatki). Tak/nie jest eksportowane jako „Tak”, a import rozpoznaje pole, w którym wszystkie wartości to „Tak” (tak/nie) albo adresy `http(s)://` (odnośnik); wiele wyborów wraca jako tekst, chyba że istnieje pole o tej samej nazwie (wartości po przecinku są wtedy dopasowywane do opcji).
- **Ograniczenia:** typ pola zmienia się według rozdziału „Notatki — panel „Pola” w edytorze i zmiana typu pola” (N7). Wartość wielu wyborów z opcją usuniętą z pola pokazuje tylko pozostałe opcje. Wpis wielu wyborów z jedną nieznaną opcją jest odrzucany w całości (nie zapisuje się po cichu bez literówki).
- **Testy:** `src/lib/noteProps.types6.test.ts`, `src/lib/noteProps.test.ts`, `e2e/note-props.spec.ts`.

## Notatki — układ „Galeria” (plan 6.3, 2026-11-13)

- **Co robi:** nowy układ widoku obok Mozaiki, Siatki, Listy, Tablicy i Tabeli: kafle z okładką (pierwszy obraz notatki), tytułem i do trzech wypełnionych pól pod nim. Wybór w menu „Widok i kolumny” albo w arkuszu widoku na telefonie, w Ustawieniach (domyślny układ) i w zapisanych widokach.
- **Gdzie:** `src/components/NoteGallery.tsx`, `src/lib/viewPrefs.ts` (`Layout`), `src/lib/savedViews.ts`, `ViewControls.tsx`, `ViewSheet.tsx`, `settings/AppearanceSettings.tsx`, `NoteGrid.tsx`, `src/pages/Index.tsx` (`galleryMode`).
- **Jak działa:** CSS grid `auto-fill` z kolumnami od 11 rem (telefon: dwie kolumny). Okładka to miniatura z `useImageUrl(images[0], true)`; bez obrazu jest pole z ikoną notatki albo ikoną zastępczą. Pola to `formatPropValue` pierwszych trzech definicji z wartością (w tym „Utworzono”/„Zmieniono”). Przypięte idą na początku (jak w tabeli), grupowanie jest wyłączone. Jak tabela: kliknięcie albo Enter/Spacja otwiera czytnik, bez edycji pól na karcie. Zapisany układ `gallery` w kopii zapasowej wczytuje się w starszych wersjach jako Mozaika (nieznany układ wraca do domyślnego).
- **Ograniczenia:** brak wyboru, które pola i jaka okładka (zawsze pierwszy obraz i pierwsze trzy pola z wartością); brak przeciągania, zaznaczania zbiorczego myszą ani klawiszy siatki (A, P, M, L) w tym układzie — tak samo jak w tabeli. Notatki prywatne nie pokazują okładki ani pól.
- **Testy:** `e2e/note-gallery.spec.ts`.

## Notatki — osadzony widok zapytania w notatce (plan 6.4, 2026-11-13)

- **Co robi:** blok ` ```zapytanie ` (albo ` ```query `) w notatce pokazuje tabelę innych notatek pasujących do zapytania, np. `etykieta:budowa pole:Status=Nowe sortuj:-termin kolumny:Status,Klient limit:20`. W czytniku i na kaflu wartości pól można zmieniać w miejscu (te same komórki co w tabeli notatek); tytuł otwiera notatkę. W edytorze blok poza kursorem jest podglądem tylko do odczytu, a z kursorem zwykłym tekstem.
- **Gdzie:** `src/lib/queryBlock.ts` (`parseQueryBlock`, `runQueryBlock`, magazyn `setQueryBlockData`/`getQueryBlockData`), `src/components/QueryBlock.tsx`, `MarkdownRendererImpl.tsx` (komponent `code`), `src/components/editor/livePreview.ts` (`QueryWidget`, `queryBlockSource`, `buildTables`), `src/hooks/NotesProvider.tsx` (`useNotesContextOptional`, odświeżanie magazynu).
- **Jak działa:** zapytanie to ta sama składnia co w wyszukiwarce (`parseSearchQuery`, `searchNotes`), więc działają `etykieta:`, `folder:`, `pole:`, `ma:` i wolny tekst. Trzy operatory bloku są wycinane przed wyszukiwaniem: `sortuj:` (tytul, zmiana, utworzono, termin albo nazwa pola; `-` przed nazwą = malejąco; puste na końcu), `kolumny:` (nazwy pól po przecinku; domyślnie pierwsze trzy pola) i `limit:` (domyślnie 25, najwyżej 100). Bez `sortuj:` wyniki są od najnowszej zmiany, a przy wolnym tekście wg trafności. Wynik nigdy nie zawiera notatek prywatnych, z kosza ani z archiwum. Nieznane kolumny i sortowanie są zgłaszane nad tabelą. Widżet CodeMirror czyta dane z magazynu odświeżanego przez `NotesProvider` (CodeMirror nie ma Reacta).
- **Ograniczenia:** widżet w edytorze odświeża się dopiero przy następnej zmianie tekstu albo ruchu kursora, nie w chwili zmiany innej notatki, i nie ma edycji komórek ani otwierania notatki. Blok pokazuje tylko notatki aktywne (bez archiwum). Poza `NotesProvider` (izolowane testy) czytnik pokazuje samo zapytanie. Blok nie ma osobnych kolumn „Utworzono”/„Zmieniono”, chyba że istnieją jako pola typu tylko do odczytu. **Budżet:** precache po tej zmianie to 4,292 z 4,3 MiB — następna zmiana dokładająca kod do startu wymaga przeniesienia czegoś poza precache albo decyzji o nowym progu.
- **Testy:** `src/lib/queryBlock.test.ts`, `src/components/QueryBlock.test.tsx`, `src/components/editor/queryWidget.test.ts`, `e2e/query-block.spec.ts`.

## Notatki — diagramy Mermaid (plan 5.5, 2026-11-13)

- **Co robi:** blok ` ```mermaid ` w notatce rysuje diagram (schemat blokowy, sekwencja, Gantt itd.) w czytniku i na kaflu, w kolorach aktualnego motywu. Błąd składni pokazuje komunikat z pierwszą linią błędu, a pod nim źródło. W edytorze blok zostaje tekstem.
- **Gdzie:** `src/components/MermaidBlock.tsx`, `src/lib/mermaidRender.ts` (`renderMermaid`, `resolveTokenColor`, `MERMAID_VERSION`), `scripts/copy-mermaid.mjs`, `MarkdownRendererImpl.tsx` (komponent `code`), `vite.config.ts` (`globIgnores` i reguła `mermaid-engine`), `package.json` (`predev`/`prebuild`), `.gitignore` (`public/mermaid/`).
- **Jak działa:** biblioteka NIE jest w paczce Vite. `copy-mermaid.mjs` (jak `copy-ocr.mjs` dla OCR) kopiuje `mermaid.esm.min.mjs` i jego chunki (ok. 24 MB) do `public/mermaid/<wersja>/`, a `renderMermaid` ładuje ją przez `import(/* @vite-ignore */ "/mermaid/<wersja>/…")` dopiero przy pierwszym diagramie. Bundlowanie przez Vite wciągało ok. 5 MiB do precache (diagramy, elk, cytoscape), więc odpadło. Service worker ma CacheFirst dla `/mermaid/` (po pierwszym diagramie działa offline) i nie trzyma tych plików w precache. Motyw: kolory z tokenów (`--foreground`, `--card`, `--primary` …) są zamieniane na `#rrggbb` przez płótno (Mermaid nie rozumie `oklch`), a zmiana jasny/ciemny albo stylu przemalowuje diagram. `securityLevel: "strict"` (Mermaid czyści etykiety DOMPurify, wyłącza `click`), bo treść notatki bywa od peera; SVG po czyszczeniu trafia do `<img src="blob:…">`, nie do DOM strony (S1.6; szczegóły w `docs/opis/jakosc.md`). Diagramy są rysowane po jednym naraz (Mermaid ma globalny stan).
- **Ograniczenia:** `MERMAID_VERSION` musi być równa wersji w `package.json` (pilnuje `mermaidRender.test.ts`); przy aktualizacji Mermaida zmienić obie. Pierwszy diagram pobiera moduł (kilkaset KB do kilku MB zależnie od typu), offline przed pierwszym użyciem pokazuje komunikat o błędzie. Nie sprawdzałem Mermaida pod produkcyjnym CSP (`script-src 'self'`) — w testach działa serwer bez nagłówków Netlify; biblioteka nie używa `eval`, ale to do potwierdzenia po wdrożeniu. Wymaga `npm run build` z `node_modules/mermaid` (dzieje się w `prebuild`). Precache po tej zmianie: 4 508 471 B z limitu 4 508 877 B (zapas ok. 400 B).
- **Testy:** `src/lib/mermaidRender.test.ts`, `src/components/MermaidBlock.test.tsx`, `e2e/mermaid.spec.ts`, `e2e/bundle.spec.ts` (Mermaid poza precache i paczką startową).

## Notatki — pasek akcji wąskiego kafla nie zakrywa tytułu (2026-11-23)

- **Co robi:** na komputerze (mysz) pasek akcji kafla pokazuje się po najechaniu, nałożony na dół kafla. Na kaflu o szerokości do 13 rem (np. trzy kolumny przy otwartym panelu bocznym) ikony zawijały się w dwa wiersze, pasek rósł w górę i zakrywał tytuł krótkiej notatki — klik w tytuł trafiał w akcję (np. flagę) zamiast otwierać notatkę.
- **Gdzie jest:** `src/styles/app/features.css`, zapytania kontenerowe `note-card` w `@media (hover: hover)`.
- **Jak działa:** do 13 rem ikony mają dopełnienie 4 px (cel 24 px, minimum WCAG 2.2 AA) i pasek bez odstępów — siedem ikon (~188 px) mieści się w jednym wierszu. Zawijanie (żeby „Więcej opcji” nie było ucięte, W7.2) zostaje dopiero od 11,75 rem w dół.
- **Pułapki:** bardzo wąskie kafle (< 11,75 rem) nadal zawijają pasek — tam krótki kafel może mieć zakryty tytuł; dotyk tego nie dotyczy (stopka to sam „⋯”).
- **Testy:** `e2e/note-groups.spec.ts` („Ostatnio otwierane” — klik w tytuł kafla 208 px, wcześniej przechwytywany przez pasek), `e2e/subpages.spec.ts` (dokładne nazwy przycisków: ciało kafla z `role="button"` zawiera w nazwie tekst chipu rodzica).

## Notatki — krótka nazwa dostępna kafla (2026-11-23)

- **Co robi:** czytnik ekranu przy fokusie na kaflu czyta tytuł notatki (albo pierwszą linię treści), a nie całą zawartość kafla razem z nazwami przycisków w środku.
- **Gdzie jest:** `src/components/NoteCard.tsx` — `aria-label={cardLabel(note)}` na ciele kafla (`div role="button"`), funkcja `cardLabel` na końcu pliku.
- **Jak działa:** tytuł; bez tytułu pierwsza niepusta linia treści bez przedrostków Markdown (nagłówek, cytat, punkt listy z polem wyboru, numeracja), do 60 znaków; inaczej „Notatka bez tytułu”. W trybie edycji w kaflu bez etykiety (to wtedy nie jest przycisk).
- **Pułapki:** przyciski w kaflu (termin, „Gotowe”, chip rodzica, linki `[[…]]`) dalej są zagnieżdżone w elemencie z `role="button"` — to osobny dług dostępności (reguła axe `nested-interactive`). Wcześniej nazwa ciała kafla zawierała ich nazwy, więc selektory `getByRole("button", { name })` trafiały w dwa elementy — stąd sześć stałych porażek e2e (`card-reminder-edit`, `quick-reminder-enter`, `reminder-toast`, `reminders-phase2`, `wiki-heading`, `wikilinks`).
- **Testy:** te sześć plików oraz `a11y`, `subpages`, `note-groups`, `editor-open`, `mobile` na wszystkich projektach — 314 zaliczonych.

## Notatki — szkic kompozytora: reduktor pól w `lib/noteDraft.ts` i części paska (A3.2, 2026-11-25)

- **Co robi:** nic nowego dla użytkownika. Wyjątek: wznowienie odłożonego szkicu nie przenosi wyprzedzenia terminu z szkicu, który był otwarty wcześniej („Cały dzień” przenosi od 2026-12-15). Pola formularza zerują się razem.
- **Gdzie jest:** `src/lib/noteDraft.ts`. Typ szkicu `Draft` i funkcje `sanitizeDraft`, `readDraft`, `writeDraft`, `clearDraft`, `readParked`, `writeParked`, `isTextEmpty` przeniesione z `src/components/AddNoteBar.tsx` bez zmian w działaniu. Nowe: `ComposerFields`, `EMPTY_FIELDS`, `fieldsFromDraft`, `draftFromFields`, `FieldsAction`, `composerReducer`. Widoki wydzielone do `src/components/composer/ComposerPickers.tsx`: `ComposerImages` (miniatury z usuwaniem), `ComposerChipsRow` (wybrane etykiety i termin), `ComposerLabelPicker` (wybór i dopisanie etykiety; pole nowej etykiety ma tu własny stan), `ComposerParentPicker` (podstrona). `AddNoteBar.tsx` zmalał z 965 do 781 linii.
- **Jak działa:** 15 pól formularza (tekst, lista, kolor, etykiety, termin z powtarzaniem, „Cały dzień”, wyprzedzenie, rodzic, priorytet, zdjęcia, pliki) siedzi w jednym `useReducer(composerReducer, draft0, fieldsFromDraft)`. Settery (`setTitle`, `setChecklist` …) mają sygnaturę `useState`: przyjmują wartość albo funkcję. Dlatego reszta komponentu się nie zmieniła. `reset` to `{ type: "reset" }`, a wznowienie z listy to `{ type: "load", draft }`. Każde z nich jest jedną akcją, a nie piętnastoma setterami. Efekt zapisu szkicu woła `writeDraft(draftFromFields(fields))`. Kolor sprawdzany przez `NOTE_COLORS` z `safeProjection.ts`, bo `lib` nie importuje z komponentów (`colorClasses`).
- **Ograniczenia i pułapki:** stan interfejsu (rozwinięcie, lista widoczna, rysowanie, odrzucone chipy, tryb prywatny) został w `useState` komponentu. Nowe pole szkicu trzeba dopisać w `ComposerFields`, `EMPTY_FIELDS`, `fieldsFromDraft`/`draftFromFields` i, jeśli ma przeżyć przeładowanie, w `Draft` i `sanitizeDraft`. Części paska dostają wartości i zdarzenia w props. Stan zostaje w `AddNoteBar`, więc szkic się nie przemontowuje (`playEnter`), a `handleClickOutside` widzi te same węzły DOM. Nie wydzielono: paska narzędzi z przyciskami trybów (prywatna, dyktowanie, obraz, plik, rysunek), synchronizacji notatki prywatnej i listy roboczej. Są związane ze stanem i refami paska, więc ich wydzielenie wymaga hooków (`usePrivateComposer`, `useParkedDrafts`). To kolejny krok, jeśli pasek znów urośnie.
- **Testy:** `src/lib/noteDraft.test.ts` (sprawdzanie pól, zapis i lista robocza, reduktor, przejście szkic → pola → szkic), `src/lib/parkedDrafts.test.ts`. Ścieżkę UI sprawdzają e2e kompozytora i notatek prywatnych.
- **Commit:** `564da3be`, 2026-11-25.

## Schowek z sensem (Q3.6, 2026-11-27)

- **Co robi.** Adres (http/https) wklejony na zaznaczony tekst robi link Markdown `[tekst](adres)` — w kompozytorze nowej notatki i w każdym edytorze CodeMirror (otwarta notatka, notatka dnia, okresowa). Lista wklejona do listy zadań rozpoznaje też punktory z Worda w zwykłym tekście (`·`, `§`, `o` z tabulatorem), pola wyboru jako znaki z Keepa i czatów (`☐` — do zrobienia; `☑`, `☒`, `✓`, `✔`, `✅` — odhaczone) i myślnik `–` z WhatsAppa. Zrzut ekranu albo skopiowane zdjęcie wklejone w arkuszu wpisu z budowy trafia do zdjęć wpisu (wcześniej obrazy wklejały się tylko do notatek).
- **Gdzie.** `src/lib/clipboardPaste.ts` (`linkOverSelection`, `pastedImageFiles`), `src/components/editor/CmEditor.tsx` (`pasteLinkOverSelection` w `onPasteCapture`, po własnym `onPaste` rodzica — obraz ma pierwszeństwo), `src/components/AddNoteBar.tsx` (`handleContentPaste`), `src/lib/checklistPaste.ts` (`BOX_RE`, `BULLET_RE`), `src/components/study/JournalEntrySheet.tsx` (`onPaste` arkusza).
- **Jak działa.** Link tylko gdy schowek to sam adres, zaznaczenie jest jednolinijkowe i samo nie jest adresem (adres na adresie = zwykła podmiana). Nawiasy kwadratowe w tekście są poprzedzane `\`, okrągłe w adresie zamieniane na `%28`/`%29`. Tylko `http:`/`https:` (`parsePastedUrl`), więc `javascript:` nie zrobi linku. W CodeMirror wstawienie idzie jedną transakcją `input.paste` (jedno „Cofnij”), także przy wiązaniu Yjs. `o` jako punktor tylko z tabulatorem — „okno”, „odpływ” zostają całe.
- **Ograniczenia.** Wiele zaznaczeń naraz w CodeMirror — zwykłe wklejenie. Arkusze ze zdjęciami poza wpisem z budowy (punkty, usterki, karta budowy, dowód długu) dalej biorą zdjęcia tylko z przycisku. Edytor otwartej notatki nie zamienia HTML na Markdown (robi to tylko kompozytor).
- **Testy.** `src/lib/clipboardPaste.test.ts` (link, nawiasy, przypadki bez linku, obrazy; fragmenty z Worda, Keepa i WhatsAppa), `src/components/editor/CmEditor.test.tsx` (wklejenie na zaznaczenie).
- **Commit.** `741ee904` — 2026-11-27.

## Lista notatek z klawiatury: jeden punkt Tab (Q5.1, 2026-11-27)

- **Co robi.** Do siatki notatek (także „Przypięte” + „Inne” i kolumn tablicy) wchodzi się jednym `Tab`, a po kaflach chodzi strzałkami; następny `Tab` wychodzi z siatki zamiast przechodzić przez każdy kafel i jego przyciski. Kafel z fokusem ma swoje przyciski (Przypnij, Kolor, Przypomnienie…) w kolejce `Tab`, pozostałe nie. Strzałka przenosi fokus przeglądarki na nowy kafel (wcześniej przesuwała tylko pierścień). W układzie tablicy ←/→ przechodzą do sąsiedniej kolumny na tej samej pozycji (pusta kolumna jest pomijana, krótsza — ostatni kafel), ↑/↓ chodzą w kolumnie. Kalendarz i Grafik miały to już wcześniej (`DayCell`, `ShiftMonthGrid`).
- **Gdzie.** `src/lib/gridKeyboardNav.ts` (`isGridNavTabStop`, `useIsGridNavTabStop`, `GRID_TAB_ATTR`, `moveDomFocus`, `neighbourColumnId`, pole `columns` w `GridNavHandlers`, pamięć `flatCache`), `src/lib/rovingTabStops.ts` (`suppressTabStops`), `src/components/NoteGrid.tsx` (`GridItem`: `onFocus` ustawia fokus siatki, efekt zdejmuje przyciski nieaktywnego kafla z kolejki), `src/components/NoteCard.tsx` (treść kafla, obrazy i uchwyt przeciągania: `tabIndex` z `useIsGridNavTabStop`).
- **Jak działa.** Punkt `Tab` = kafel z fokusem siatki, a bez niego pierwszy kafel wszystkich sekcji; kafel spoza siatki zostaje zwykłym punktem `Tab`. `suppressTabStops` ustawia `tabindex="-1"` tylko elementom bez własnego `tabindex` (te z własnym ustawia React — przywrócenie starej wartości nadpisałoby nową) i oznacza je `data-roving-off`; nowo dorysowane łapie `MutationObserver`; otwarty edytor kafla (`data-tile-editing`) zostaje w spokoju. Fokus przeglądarki idzie za strzałką tylko wtedy, gdy już był w siatce — strzałki z pola szukania nie wciągają do kafli.
- **Ograniczenia.** Elementy z własnym `tabindex="0"` wewnątrz kafla (poza treścią, obrazami i uchwytem) zostają w kolejce. Tablica Pracy (tematy nauki) ma przyciski przenoszenia, bez strzałek między kartami. Czytniki ekranu dalej słyszą kafel jako przycisk w liście (bez `role="grid"`).
- **Testy.** `src/lib/gridKeyboardNav.test.ts` („Q5.1”: punkt Tab, przeniesienie fokusu, fokus poza siatką, kolumny tablicy). Sprawdzone w przeglądarce: `Tab` → pierwszy kafel, strzałki przenoszą fokus, `Tab` z aktywnego kafla wychodzi z siatki.
- **Commit.** `a83173e5` — 2026-11-27.

## Notatki — poprawki z przejścia po ekranach na 390 px (2026-12-06)

**Co robi.** Przejście Notatek w emulacji telefonu (pusty stan, kompozytor, karta, edycja, filtry, widoki, szukanie, „Więcej”) i poprawki tego, co przeszkadzało:
- **Podgląd w edytorze na telefonie.** Oko („Podgląd Markdown”) na wąskim ekranie włączało tylko zakładki „Edycja / Podgląd” z aktywną „Edycją” — nic widocznego się nie działo. Teraz włączenie podglądu od razu wybiera zakładkę „Podgląd” (`NoteEditor.tsx`, `setPhoneTab("preview")`). Od `sm` obie kolumny i tak są obok siebie.
- **Nagłówki w podglądzie karty.** Tytuł karty to `h3`, a `##` z treści dawało `h2` — konspekt strony dla czytnika miał nagłówki treści wyżej niż tytuły kart. `MarkdownRenderer` ma prop `headingOffset` (karta: 3, więc `#` → `h4`, `##` → `h5`, dalej `h6`). Wygląd zostaje wg poziomu w Markdownie, zmienia się tylko znacznik. Czytnik i edytor renderują bez przesunięcia.
- **Filtr kolorów.** Próbki w menu „Filtry” nie miały nazwy (tylko `title` z kluczem, np. „coral”) ani stanu. Teraz `aria-label` „Kolor: Koral”, `aria-pressed` i polski `title`. Nazwy kolorów są w `src/lib/noteColors.ts` (`NOTE_COLORS`, `noteColorLabel`), wspólne z `ColorPicker.tsx`.
- **Biała próbka „Domyślny”.** W filtrze i w `ColorPicker` miała obrys `border-border/50` albo przezroczysty i znikała na białym tle. Teraz `SWATCH_PLAIN_BORDER` (`border-muted-foreground/60`), kontrast elementu nietekstowego co najmniej 3:1.
- **Pasek nad tabelą.** „Pola” i „Kolumny” stały w dwóch osobnych wierszach, a między paskiem a tabelą był odstęp 32 px (`NoteTable` zwracał fragment, a `main` ma `gap-stack`). Teraz pasek i tabela są w jednym elemencie, w jednym wierszu, a „Pola” ma cel dotyku 44 px (`coarse:h-11`).
- **Pusty widok Tabela i Galeria.** Przy zerze notatek (np. puste Archiwum) nad pustym stanem stał pasek „Pola / Kolumny” i pusty nagłówek tabeli, które spychały komunikat poza ekran telefonu. Teraz tabela i galeria renderują się tylko przy `displayNotes.length > 0` (`Index.tsx`).

**Gdzie jest.** `src/components/NoteEditor.tsx`, `src/components/MarkdownRenderer.tsx` i `MarkdownRendererImpl.tsx` (`headingOffset`, `hTag`), `src/components/NoteCardBody.tsx`, `src/components/ViewControls.tsx`, `src/components/ColorPicker.tsx`, `src/lib/noteColors.ts`, `src/components/NoteTable.tsx` (`actions`), `src/pages/Index.tsx`.

**Ograniczenia i pułapki.**
- `NoteCard.tsx` nie był ruszany (znane pułapki CRLF i bajtów NUL) — dlatego `colorClasses` zostaje w `ColorPicker.tsx`, a nowe stałe są w `lib/noteColors.ts`.
- Nagłówki `####`–`######` dostały komponenty bez klas (jak wcześniej domyślne), tylko z przesunięciem poziomu.
- Wzorce `@visual` z paletą kolorów mogą różnić się obrysem białej próbki — odświeżać przez `playwright.visual.config.ts`.

**Testy.** `src/components/MarkdownRenderer.blocks.test.tsx` („poziomy nagłówków”); e2e `board-table`, `note-props`, `note-props-view`, `editing`, `editor-open`, `composer`, `reader`, `qol`, `query-block`, `wiki-heading`, `note-links`, `mobile`, `mobile-layout`, `search-highlight`, `label-tree`, `a11y`.

**Commit.** `971f8ef2`, 2026-12-06.

## Notatki — aliasy w eksporcie i imporcie Markdown/ZIP (sieć wiedzy, 2026-12-09)

- **Co robi.** Eksport ZIP zapisuje aliasy notatki we frontmatterze (`aliases:` jak w Obsidianie), a import Markdown/ZIP je odczytuje — `[[alias]]` po przeniesieniu notatek dalej prowadzi do właściwej notatki. Przy okazji import odkodowuje `\"` i `\\` w wartościach w podwójnym cudzysłowie, więc tytuł z cudzysłowem wraca po eksporcie bez znaków ucieczki.
- **Gdzie jest.** `noteToMarkdownFile` w `src/lib/exportZip.ts` (lista blokowa `  - "alias"`); `parseFrontmatter` (`unquote`) i `parseMarkdownNote` w `src/lib/import/markdown.ts` (klucze `aliases` i `alias`, czyszczenie `cleanAliases` z `src/lib/wikiLinks.ts`); pole `aliases` w `ParsedNote` (`src/lib/import/types.ts`); `commitImportPlan` w `src/lib/import/commit.ts`.
- **Jak działa.** Aliasy idą listą blokową, bo lista w nawiasach (`[a, b]`) dzieli się po przecinku, a alias może go mieć. Import przyjmuje obie postaci i pojedynczą wartość jako jeden alias. `cleanAliases` przycina, usuwa duplikaty (bez względu na wielkość liter), alias równy tytułowi i nadmiar ponad limit. Kształt danych notatki bez zmian (pole `aliases` jest w dokumencie od Fazy 3) — zmienia się tylko treść pliku `.md`.
- **Ograniczenia.** Notatki prywatne nie trafiają do ZIP-a (jak dotąd). Starsza wersja aplikacji zignoruje `aliases` przy imporcie.
- **Testy.** `src/lib/exportZip.test.ts` („aliasy w frontmatterze”: przecinek, cudzysłów, ukośnik, `alias`, nawiasy, tytuł z cudzysłowem), `src/lib/import/commit.test.ts` („aliasy”); e2e `import-external`, `bundle`.
- **Commit.** `4ce491ae` (2026-12-09).

## Notatki — osadzenie `![[…]]` w podglądzie na żywo edytora (sieć wiedzy, 2026-12-09)

- **Co robi.** W edytorze (CodeMirror, podgląd na żywo) linia z samym `![[notatka]]`, `![[notatka#nagłówek]]` albo `![[notatka#^blok]]` poza kursorem pokazuje ramkę z nazwą i pierwszymi liniami osadzonej treści — jak czytnik. Stuknięcie w ramkę stawia kursor w linii i wraca tekst `![[…]]` do edycji.
- **Gdzie jest.** `embedPreview` i `EDITOR_EMBED_LINES` w `src/lib/embeds.ts` (rozwiązanie celu przez `resolveWikiTarget`, sekcja `extractSection`, blok `findBlock` z `src/lib/blockRefs.ts`); `EmbedWidget` i `embedLineTarget` w `src/components/editor/livePreview.ts` — widżet blokowy w tym samym polu stanu co tabele (`tableField`), style `.cm-lp-embed*` w `livePreviewTheme`.
- **Jak działa.** Dane notatek bierze z `getQueryBlockData()` (to samo źródło co tabela zapytania, odświeżane przez `NotesProvider`); `version` w `eq` odświeża ramkę po zmianie notatek przy następnej zmianie dokumentu albo ruchu kursora. Pokazuje najwyżej 8 niepustych linii jako zwykły tekst (bez Markdown), resztę po „…”. Notatki w Koszu się nie liczą, prywatne nie są osadzane — te same komunikaty co `WikiEmbed`.
- **Ograniczenia.** Tylko osadzenie zajmujące całą linię (w środku zdania zostaje tekstem, jak dotąd). Bez zagnieżdżania i bez obrazów — pełny widok jest w czytniku. Osadzenie w bloku kodu zostaje tekstem. Kod jest w leniwym kawałku edytora, nie w paczce startowej.
- **Testy.** `src/lib/embeds.test.ts` („embedPreview”), `src/components/editor/livePreview.test.ts` („osadzenie ![[…]] w widoku CodeMirror”); e2e `editor-cm`, `note-embeds`, `note-block-refs`, `bundle` — 21/21.
- **Commit.** `d2e5b7de` (2026-12-09).

## Notatki — Cofnij / Ponów w edytorze notatki (NN-1, 2026-12-10)

- **Co robi.** Na początku paska narzędzi edytora są przyciski „Wycofaj zmianę” (↶) i „Ponów zmianę” (↷) — także na telefonie, gdzie nie ma Ctrl+Z. W zwykłym edytorze cofają tekst i zmiany listy (odhaczenie, usunięcie pozycji, „Zamień na listę”) w kolejności, w jakiej się zdarzyły. Obok jest „Poprzednia wersja” (ikona zegara, gdy notatka ma zapisaną wersję inną niż szkic): wstawia treść najnowszej takiej wersji — zwykle tę sprzed ostatniej edycji — z toastem „Cofnij”. Ctrl+Z, Ctrl+Shift+Z i Ctrl+Y w treści używają tej samej historii; gdy jest pusta, klawisz wraca do przeglądarki. Po cofnięciu kursor staje w miejscu zmiany.
- **Gdzie jest.** Stos migawek `recordEdit`, `undoEdit`, `redoEdit` w `src/lib/editHistory.ts`; podpięcie w `useNoteEditSession` (`src/hooks/useNoteEditSession.ts`: `historyRef`, `lastSnapRef`, `stepHistory`, zwraca `undo`, `redo`, `canUndo`, `canRedo`); przyciski i `prevVersion` w `NoteEditor.tsx` (wersje z `NoteCard` przez prop `versions`, bez notatek zablokowanych); metody `undo`/`redo` w `TextControl` (`src/lib/textControl.ts`) i adapterze CodeMirrora (`src/components/editor/cmTextControl.ts`).
- **Jak działa.** Efekt w sesji porównuje `{ content, checklist }` z ostatnią migawką i zapisuje poprzedni stan. Pisanie skleja się w jeden krok, dopóki przerwa jest krótsza niż `TEXT_GROUP_MS` (1 s). Zmiana listy (inna referencja tablicy) jest zawsze osobnym krokiem. Stos ma najwyżej `HISTORY_LIMIT` (100) kroków, a nowa zmiana kasuje „Ponów”. Przywrócony stan od razu staje się „ostatnią migawką”, więc efekt nie zapisuje go jako nowej zmiany. `begin()` czyści historię przy każdym otwarciu edycji. Kursor po kroku liczy się z różnicy starej i nowej treści (wspólny początek i koniec) — bez tego podmiana `value` przez Reacta stawiałaby go na końcu. Gdy pole ma własną historię (CM), efekt nic nie zapisuje. W edytorze CodeMirror (flaga `cmEditor`) przyciski wołają historię silnika: z Yjs `Y.UndoManager` cofa tylko własne zmiany, nie tekst z innego urządzenia, a bez Yjs działa historia CM. Etykiety nie zawierają słowa „Cofnij”, bo testy e2e szukają przycisku toastu po podciągu „Cofnij”.
- **Ograniczenia.** W edytorze CodeMirror przyciski cofają tylko tekst, bez zmian listy, i są zawsze aktywne. W zwykłym edytorze tekst wmieszany z innego urządzenia (`useLiveNoteText`) nie jest krokiem historii: `rebaseText` nanosi go na starsze migawki (Fala 1, 1.11). Gdy własna poprawka leży w tym samym miejscu co zmiana peera, migawka zostaje bez zmian i cofnięcie tamtej poprawki może zdjąć tekst peera. Historia żyje tylko w trakcie jednej edycji, a po zamknięciu zostaje historia wersji w menu. Pasek nowej notatki (kompozytor) dalej ma natywne Ctrl+Z przeglądarki. „Poprzednia wersja” przywraca tylko treść (tytuł zostaje); pełne okno z porównaniem jest dalej w menu „Historia wersji”.
- **Testy.** `src/lib/editHistory.test.ts`; e2e `e2e/notes-undo-lists-stamp.spec.ts` (testy „Wycofaj zmianę” i „Poprzednia wersja”).
- **Commit.** `a2fdbf48` (2026-12-10).

## Notatki — szablony list codziennych (NN-2, 2026-12-10)

- **Co robi.** W pasku szablonów nad pustą nową notatką jest chip „Listy” z menu: Zakupy, Do spakowania, Sprzątanie, Do zrobienia w domu, Prezenty, Lista leków. Wybór tworzy notatkę z listą zadań. Zakupy, pakowanie i sprzątanie są podzielone na działy (np. Warzywa i owoce, Nabiał, Chemia). Te same listy są w menu „/” („Lista: Zakupy” itd.) jako Markdown i można je ustawić jako domyślny szablon folderu.
- **Gdzie jest.** Dane i zamiana w `src/lib/listTemplates.ts` (`LIST_TEMPLATES`, `listTemplateChecklist`, `listTemplateMarkdown`); menu w `QuickTemplates.tsx` (`DropdownMenu`), wybór dla folderu w `templateChoices` (`templateChoices.ts`, id `list-<id>`); pozycje „/” w `slashCommands` (`src/lib/slashMenu.ts`).
- **Jak działa.** Dział to pozycja główna listy, a produkty są pod nim podzadaniami (`indent: 1`). Odhaczenie działu odhacza jego produkty (`toggleChecklistItem`). Odhaczone schodzą do „ukończonych” na dole, a „Usuń ukończone” (z „Cofnij”) czyści kupione — notatka zostaje na następny raz. „Odznacz wszystkie” obok (B2.3 planu końcowego, 2026-12-17, `uncheckAll` w `ChecklistEditor.tsx`, z „Cofnij”; test `ChecklistEditor.uncheck.test.tsx`) przywraca całą listę do zrobienia — lista wielokrotna (zakupy, pakowanie) bez przepisywania. W „/” dział to `### nazwa`, a pozycje to `- [ ] …`. Wstawka zaczyna się od nowej linii.
- **Ograniczenia.** Pozycje to przykłady do podmiany. Nie ma osobnego stanu „kupione do następnych zakupów” — użyj „Usuń ukończone” albo „Odznacz wszystkie”. Zwijanie podzadań i przeciąganie działu z produktami — jeszcze nie (B2.3).
- **Testy.** `src/lib/listTemplates.test.ts`, `src/lib/slashMenu.test.ts` („lista zakupów…”); e2e `e2e/notes-undo-lists-stamp.spec.ts` („Listy” → „Zakupy”).
- **Commit.** `a2fdbf48` (2026-12-10).

## Notatki — data i godzina w nowej notatce (NN-3, 2026-12-10)

- **Co robi.** Menu „/” ma „Godzina” (`14:35`) i „Data i godzina” (`10 gru 2026, 14:35`). W pasku narzędzi nowej notatki przycisk 🕒 „Wstaw datę i godzinę” wstawia znacznik w miejscu kursora. W Ustawieniach → Ogólne (edytor) opcja „Wstawiaj datę i godzinę na początku nowej notatki” (domyślnie wyłączona) przy zapisie dopisuje znacznik chwili otwarcia edytora w pierwszej linii.
- **Gdzie jest.** `timeHm` i `dateTimePl` w `src/lib/dateFormat.ts` (polskie skróty miesięcy, ten sam zapis co dawny `date-fns` „d MMM yyyy, HH:mm”); pozycje `time` i `datetime` w `src/lib/slashMenu.ts` (zbiór `INLINE` — bez przejścia do nowej linii); `insertDateTime` i znacznik w `commit` w `AddNoteBar.tsx`; pole `stampNewNote` w `ViewPrefs` (`src/lib/viewPrefs.ts`, grupa `edytor`); przełącznik w `GeneralSettings.tsx`.
- **Jak działa.** Znacznik bierze `openedAt` — tę samą chwilę, którą pasek pokazuje jako „Data i czas”. Treść notatki to `znacznik\n\ntreść`, a pusta treść to sam znacznik. Napis „Data i czas” w pasku używa teraz `dateTimePl`, więc `AddNoteBar` nie importuje już `date-fns`.
- **Ograniczenia.** Opcja działa przy zapisie z paska nowej notatki, nie przy szablonach ani notatce prywatnej (ta zapisuje się na bieżąco do skarbca). `stampNewNote` to nowe pole w `kaczy.viewPrefs.v1`. Starsza wersja zachowuje je przy zapisie (`{ ...get() }`) i ignoruje. Kopia ustawień przenosi je jak resztę klucza.
- **Testy.** `src/lib/dateFormat.test.ts`, `src/lib/slashMenu.test.ts` („godzina i data z godziną…”); e2e `e2e/notes-undo-lists-stamp.spec.ts`, `e2e/composer-datetime.spec.ts`.
- **Commit.** `a2fdbf48` (2026-12-10).

## Notatki — Kanwa (Faza 8, 2026-12-12)

**Co robi.** Za flagą „Kanwa” (Ustawienia → Ogólne → Funkcje w przygotowaniu) jest dział „Kanwa” (`/kanwa`, pasek boczny w grupie „Codziennie”, „Więcej” na telefonie). Kanwa to kartka w kratkę, na której układa się karty: notatki (tytuł i początek treści, „Otwórz”), tekst, linki do stron i grupy (przerywana ramka z nazwą), i łączy je strzałkami. Kilka kanw, zmiana nazwy, usuwanie (z potwierdzeniem w drugim przycisku), zapis i wczytanie pliku `.canvas` (JSON Canvas 1.0 — otwiera się w Obsidianie). Działa na komputerze i telefonie: przesuwanie tła palcem lub myszą, powiększanie dwoma palcami albo Ctrl + kółko, przyciski −/+/„Pokaż wszystkie karty”.

**Gdzie jest.** Model: `src/lib/canvas/model.ts` (`CanvasNode`, `CanvasEdge`, `cleanCanvas`, `cleanNode`, `cleanEdge`, `cleanUrl`, `toJsonCanvas`, `fromJsonCanvas`), `src/lib/canvas/yCanvas.ts` (mapa `canvases`: `createCanvas`, `renameCanvas`, `deleteCanvas`, `readCanvas`, `upsertNodes`, `patchNodes`, `removeNodes`, `upsertEdges`, `removeEdges`, `canvasUndoManager`, `observeCanvasList`, `observeCanvas`, `canvasesDump`, `mergeCanvasesDump`), `src/lib/canvas/store.ts` (sekcja kopii), `src/lib/canvas/useCanvas.ts` (`useCanvasList`, `useCanvasData`). Widok: `src/components/canvas/CanvasView.tsx` (lista, plik), `CanvasBoard.tsx` (tablica, gesty, pasek narzędzi, `freeSpot`), `CanvasAddDialog.tsx` (notatka z wyszukiwaniem, link), `canvasGeometry.ts` (`GRID`, `snap`, `zoomAt`, `fitView`, `edgePath`, kolory). Wpięcie: widok `canvas` w `src/lib/types/view.ts`, `viewRoute.ts` (`kanwa`), `viewMeta.ts`, `viewSearch.ts`, `pages/indexViews.ts` (leniwy `CanvasView`), `pages/Index.tsx`, `sidebar/sidebarItems.ts` (`extra.canvas`), `BottomNav.tsx`; flaga `canvasBoard` w `featureFlags.ts`.

**Jak działa.**
- **Dane w Yjs:** mapa `canvases` → `Y.Map` kanwy (`name`, `createdAt`, `updatedAt`, `nodes`, `edges`); każdy węzeł i krawędź to osobny `Y.Map`, każde pole osobny klucz. Przesunięcie karty na jednym urządzeniu i zmiana jej tekstu na drugim scalają się bez konfliktu; nieznane pole nowszej wersji przeżywa zapis (`writeFields` usuwa tylko znane pola opcjonalne). Odczyt zawsze przez `cleanNode`/`cleanEdge` (limity: 2000 kart, 4000 strzałek, tekst 20 000 znaków; link tylko `http(s)`). Kategoria `EXEMPT` w `docMapsInventory.test.ts`.
- **Karta notatki** trzyma `noteId` — tytuł i treść czyta na żywo z notatek; notatka prywatna pokazuje „Notatka prywatna” bez treści i nie da się jej dodać (okno wyboru jej nie pokazuje); usunięta — „Notatka usunięta”.
- **Kratka i przyciąganie (znak rozpoznawczy):** tło tablicy to kratka zeszytu 20 px (`--grid`), która przesuwa się i skaluje z widokiem; karty po puszczeniu lądują na kratce (`snap`). Nowa karta szuka wolnego miejsca obok środka widoku (`freeSpot`), żeby nie przykryć poprzedniej. Kolory JSON Canvas 1–6 → paleta notatek (`data-note-color`), więc działają w każdym stylu i schemacie; kolor `#rrggbb` z pliku zostaje w danych, a rysuje się bez koloru.
- **Gesty:** jeden wskaźnik na tle — przesuwanie widoku; na karcie — przeciąganie (zapis dopiero po puszczeniu, jako jeden krok); uchwyt w rogu zaznaczonej karty — rozmiar; dwa palce — powiększenie wokół środka; podwójne stuknięcie — edycja tekstu/nazwy grupy albo otwarcie notatki. „Połącz”: stuknij kartę źródłową, potem docelową — strzałka. Strzałki: krzywa Béziera między stronami kart zwróconymi do siebie (albo podanymi w pliku), znacznik `context-stroke`, szeroki niewidzialny obszar do stuknięcia.
- **Cofnij/Ponów:** `Y.UndoManager` na `nodes` i `edges` z `trackedOrigins` = `canvas-local` i `captureTimeout: 0` — cofa tylko własne zmiany (nie z synchronizacji), każdy zapis osobno; też Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y.
- **Klawiatura:** tablica ma fokus (`role="application"` z opisem): strzałki przesuwają zaznaczoną kartę o kratkę (Shift — o 5), Enter otwiera, Delete usuwa, Esc odznacza.
- **Po przeglądzie kodu (10 ustaleń, wszystkie poprawione):** podwójne stuknięcie liczone samodzielnie (`lastTap`; `detail` zdarzeń wskaźnika jest zawsze 0), trafienie karty po położeniu (`elementFromPoint` — drugie stuknięcie szło jeszcze do tablicy), szkic przeciągania w refie (ostatni ruch przed puszczeniem nie ginie), kółko przez własny nasłuch bez `passive` (Ctrl + kółko nie powiększa strony), karta linku jak inne karty z małym przyciskiem „Otwórz stronę”, kolor i „Usuń” zawsze w pasku (rząd pojawiający się po zaznaczeniu przesuwał tablicę pod palcem), podpowiedź „Połącz” nad tablicą zamiast nad nią w układzie, widok `/kanwa` przy wyłączonej fladze mówi, jak ją włączyć, kanwa widzi też notatki z archiwum, kolejność przejść jak w pasku bocznym, kafel w „Więcej” szanuje ukryte działy, lista kanw w kolejności założenia (zakładki nie skaczą), subskrypcje zawężone (`observeCanvasList`, `observeCanvas`), kopia przywraca datę założenia.
- **Plik `.canvas`:** eksport zamienia kartę notatki na `file` z `Tytuł.md` (usunięta notatka → tekst); import łączy `file` z notatką o tym tytule (bez `.md`, bez wielkości liter), inne pliki (obrazy, PDF) zamienia na kartę z nazwą pliku; nowe id, limit 5 MB.
- **Kopia zapasowa:** sekcja „Kanwy” (`canvases` w kopii JSON) — scalanie bez nadpisywania: nowa kanwa powstaje, w istniejącej dochodzą tylko brakujące karty i strzałki.

**Zaznaczanie wielu (K1 planu rozwoju, 2026-12-15).** Shift+klik dokłada kartę do zaznaczenia albo ją zdejmuje; Shift + przeciągnięcie po tle rysuje ramkę i zaznacza karty leżące w niej w całości. Przeciągnięcie jednej z zaznaczonych przesuwa wszystkie, a przeciągnięcie grupy zabiera karty leżące w całości w jej ramce — jeden zapis `patchNodes`, czyli jeden krok Cofnij. Strzałki, kolor i Delete działają na wszystkich zaznaczonych. Gdzie: stan `extra`, `shift` (przesunięcie przed zapisem, też w refie — jak szkic karty), `box` i gest `box` w `src/components/canvas/CanvasBoard.tsx`. Na dotyku bez Shift — tylko jedna karta naraz. Test: `e2e/canvas.spec.ts`.

**Ograniczenia i pułapki.** Tekst karty to zwykły napis, nie `Y.Text` — równoczesna edycja tego samego tekstu na dwóch urządzeniach zostawia jedną wersję. Minimapa (K2 planu rozwoju, 2026-12-15): od `sm` w prawym dolnym rogu tablicy — prostokąty kart w kolorach notatek, grupy przerywane, ramka widocznego obszaru; stuknięcie albo przeciągnięcie ustawia tam środek widoku (`CanvasMinimap.tsx`). Ukryta przed czytnikiem ekranu — klawiatura ma „Pokaż wszystkie karty”. Eksport PNG (K3, 2026-12-15): „Zapisz PNG” obok „Zapisz .canvas” rysuje kanwę na 2D canvas w jasnej palecie (karty, grupy, strzałki z opisami, kratka), skala 2×, dłuższy bok najwyżej 6000 px; notatka prywatna to sam napis „Notatka prywatna” (`src/components/canvas/canvasImage.ts`, test `canvasImage.test.ts` i `e2e/canvas.spec.ts`). Etykietę strzałki dopisuje się w pasku narzędzi po zaznaczeniu strzałki — pole „Opis strzałki”, do 200 znaków, zapis po wyjściu z pola; puste usuwa opis (K4 planu rozwoju, 2026-12-15; test `e2e/canvas.spec.ts`). Flaga ma nową nazwę `canvasBoard` — dawny martwy klucz `canvas` (S-1) ze starej kopii odpada (zasada 9 w `docs/dane-wersje.md`). Starsza wersja aplikacji pomija sekcję kopii „Kanwy” i nie zna mapy `canvases`.

**Testy.** `src/lib/canvas/model.test.ts` (walidacja, link tylko http(s), eksport/import, plik z Obsidiana), `src/lib/canvas/yCanvas.test.ts` (lista, węzły i krawędzie, scalanie dwóch urządzeń, nieznane pole przeżywa, Cofnij tylko własnych zmian, kopia zapasowa), `src/lib/backup/backupSnapshot.test.ts` (kształt kopii z `canvases`), `src/pages/indexViews.test.ts`, `e2e/canvas.spec.ts` (karty, strzałka, przeciąganie na kratkę, Cofnij, po przeładowaniu, plik `.canvas`; bez flagi brak w pasku), `e2e/a11y/kanwa.spec.ts` (axe WCAG 2.2 AA: 390/1440, jasny/ciemny, okno wyboru, zaznaczona karta), `e2e/bundle.spec.ts`.

**Commit.** Faza 8, 2026-12-12.


## Notatki — Szukanie po znaczeniu, lokalne AI (Faza 9, 2026-12-12)

**Co robi.** Za flagą „Szukanie po znaczeniu” (Ustawienia → Ogólne → Funkcje w przygotowaniu) pod przełącznikiem pojawia się karta modelu: „Pobierz model (150 MB)” z paskiem postępu i „Przerwij”, stan indeksu („Indeksuję notatki: 120 z 400”, „Gotowe: 400 notatek w indeksie”) i „Usuń model z urządzenia”. Po pobraniu, na tym urządzeniu i bez internetu:
- wyszukiwarka listy notatek i palety poleceń dokłada notatki o tym samym, zapisane innymi słowami („grzejnik” znajduje „Kaloryfer w łazience”), wymieszane z trafieniami po słowach;
- czytnik pokazuje „Podobne notatki” (pod linkami albo w zakładce „Linki” bocznego panelu) z przyciskiem „Dodaj link” (dopisuje `[[tytuł]]` na końcu notatki, z Cofnij) przy notatkach, do których ta jeszcze nie linkuje; prawie identyczne mają znacznik „podobna treść” i przycisk „Scal…” (A-1 planu końcowego, opis niżej);
- Skrzynka (porządkowanie) podpowiada folder i etykiety: „Podobne notatki są w: Budowa · #hydraulika”, a nad kartą pokazuje „Możliwe duplikaty” — pary notatek ze Skrzynki z prawie identycznym odpowiednikiem, każda ze „Scal…”.
Na wolnym urządzeniu (średnio ponad 1,5 s na fragment) karta mówi to wprost i proponuje wyłączenie.

**Gdzie jest.** `src/lib/ai/model.ts` (`AI_MODEL`, `MODEL_TAG`, `MODEL_CACHE`, `MODEL_FILES` z rozmiarami i SHA-256), `src/lib/ai/modelCache.ts` (`downloadModel`, `isModelReady`, `deleteModel`, `readModelFile`), `src/lib/ai/passages.ts` (`embeddable`, `plainText`, `chunkText`, `notePassages`), `src/lib/ai/vectors.ts` (`meanPoolNormalize`, `topNotes`, `centroid`, `rrf`, `confidentHits`), `src/lib/ai/suggestions.ts` (`linkedTitles`, `appendWikiLink`, `voteFromNeighbours`, `DUPLICATE_SCORE`), `src/lib/ai/meaningIndex.ts` (`startMeaning`, `stopMeaning`, `syncMeaning`, `lookupMeaning`, `similarNotes`, `nearestForText`, `passagesOf`, stan `meaningStatus`/`subscribeMeaning`), `src/lib/ai/modelEvents.ts`. Worker: `src/workers/embedHandlers.ts` (`embedHandlers`: `init`, `index`, `remove`, `query`, `similar`; prefiks e5 w `embed`), `src/workers/embed.worker.ts`. Widoki: `src/components/MeaningHost.tsx` (w `pages/IndexHosts.tsx`), `src/components/settings/MeaningSettings.tsx` (w `FeatureFlagsSettings.tsx`), `src/components/SimilarNotes.tsx` (w `NoteReader.tsx`), `src/components/TriageSuggest.tsx` (w `InboxTriage.tsx`), wspólne `src/hooks/useEmbeddableById.ts`. Wyszukiwarka: `setMeaningRanker` i `rrf` (z `vectors.ts`, czysta matematyka bez importów) w `src/lib/searchNotes.ts`, opcja `meaning` w `SearchContext` (włączona w `useFilteredNotes.ts` i `CommandPalette.tsx`). Flaga `meaningSearch` w `featureFlags.ts`.

**Jak działa.**
- **Model:** `Xenova/multilingual-e5-small`, ONNX int8 (118 MB), tokenizer XLM-R (17 MB), przypięty do rewizji `761b726d…`. Biblioteki: `onnxruntime-web` 1.31.1 (`onnxruntime-web/wasm`, jeden wątek, bez proxy) i `@huggingface/tokenizers` 0.2.0 — bez `@huggingface/transformers` (ciągnie `onnxruntime-node` i `sharp`). Silnik WASM (14,8 MB) to zasób paczki (alias `@ort-wasm?url` w `vite.aliases.ts`, wspólnym dla Vite i Vitest, bo `exports` pakietu nie udostępnia `dist/`), poza precache.
- **Pobranie** tylko po kliknięciu (karta mówi, że plik idzie z huggingface.co): `endpointFetch` (Hugging Face) i `sameOriginFetch` (WASM), bez odsyłacza, strumieniem z postępem, rozmiar i SHA-256 każdego pliku (także silnika WASM — po wdrożeniu stary adres zwraca `index.html`, który bez sumy trafiłby do cache) przed `cache.put` — przerwane albo złe pobranie nic nie zostawia, następna próba pomija gotowe pliki. Wszystko w jednym Cache Storage `notki-ai-e5s-761b726d`. Worker czyta bajty z cache (`env.wasm.wasmBinary`, `InferenceSession.create(bytes)`), więc po pobraniu działa offline.
- **Fragmenty:** notatka (jawna, nie w koszu — `embeddable`) → pierwsze 16 000 znaków bez znaczników Markdown (regexy z limitem długości, bez przechodzenia przez nową linię — niedomknięte `[` w imporcie nie blokują wątku), akapity sklejone do ~900 znaków, najwyżej 6 fragmentów, każdy z tytułem; prefiksy e5 (`passage: ` / `query: `) dokłada Worker przy osadzaniu, więc dane i odciski są zwykłym tekstem. Osadzenie: średnia po tokenach z maską i normalizacja (jak w karcie modelu), porcje po 8 fragmentów z dopełnieniem, ucięcie do 512 tokenów; zapis i kasowanie w IndexedDB jedną transakcją na porcję (`setMany`/`delMany`). Pobranie pisze do jednego bufora o znanym rozmiarze (bez drugiej kopii 118 MB).
- **Indeks:** osadzenia w pamięci Workera i w IndexedDB `notki-ai-embeddings-v1` / `vectors` (klucz = id notatki, `{ model, fp, vecs: Float32Array }`) — per urządzenie, poza Yjs, synchronizacją i kopią. Strona trzyma odciski (`fp` = `MODEL_TAG` + FNV-1a fragmentów) i w wolnych chwilach (`requestIdleCallback`) wysyła tylko zmienione notatki, po 4, od ostatnio zmienionych — zapytanie czeka najwyżej na jedną porcję. Notatka usunięta, w koszu albo zablokowana znika z indeksu od razu (`remove`), a pamięć zapytań się czyści. **Wyłączenie flagi kasuje całą bazę osadzeń** (`deleteEmbeddings`, bez Workera) — wektory da się częściowo odwrócić do tekstu, więc nie zostają po notatce zablokowanej przy wyłączonej funkcji. Przy wyłączonej fladze karta pokazuje tylko „Usuń model z urządzenia”, gdy model leży na dysku. „Wyczyść dane lokalne” w `ErrorBoundary` kasuje też bazę i cache `notki-ai-*`. Wyniki po `stopMeaning` są ignorowane (numer uruchomienia `epoch`, pętla indeksu związana z epoką, porcja w locie `inFlight` nie liczy się jako gotowa); błąd Workera zeruje silnik (`fail`), a karta ma „Spróbuj ponownie”. Pobieranie żyje w module (`startDownload`/`abortDownload`) — zamknięcie Ustawień go nie przerywa. Leniwe dodatki (`lazyOptional`) offline się nie pokazują zamiast wywracać widok. Przy wyłączonej fladze host sprawdza bazę bez ładowania AI (`hasEmbeddings` w `modelEvents.ts`, tam też `EMBED_DB` i `AI_CACHE_PREFIX` dla resetu); wyszukiwarka przelicza listę tylko po nowym wyniku zapytania (`subscribeMeaningQueries`), nie po każdej porcji indeksu. Zmiana modelu = nowy `MODEL_TAG`, stare wpisy odpadają przy wczytaniu.
- **Wyszukiwanie:** `lookupMeaning` zwraca wynik z pamięci (40 ostatnich zapytań) albo `null` i pyta Worker w tle; odpowiedź przelicza widok przez `useSearchVersion` (jak Worker MiniSearch). Wynik notatki = najlepszy fragment; zostają tylko pewne trafienia (≥ 0,80 i nie dalej niż 0,04 od najlepszego — e5 daje ściśnięte wyniki). Listy słów i znaczenia łączy Reciprocal Rank Fusion (k = 60), remis wygrywają słowa. Zablokowana notatka nie wraca przez ranking (filtr `locked` w `searchNotes`).
- **Podobne notatki:** środek (średnia) fragmentów notatki porównany z najlepszym fragmentem innych. **Skrzynka:** 10 najbliższych sąsiadów głosuje podobieństwem na etykiety i folder; podpowiedź tylko przy dwóch zgodnych albo jednym bardzo bliskim (≥ 0,9). Świeża notatka bez osadzenia liczona z tekstu.
- **Paczka:** kod AI w leniwych chunkach poza precache (`embed.worker`, `meaningIndex`, `MeaningSettings`, `modelCache`, `SimilarNotes`, `TriageSuggest`) — po pierwszym użyciu w `static-assets`. W paczce startowej tylko `MeaningHost` i opcja w `searchNotes`.

**Ograniczenia i pułapki.** Pierwsze wczytanie modelu w Workerze trwa ok. 1 s na komputerze i ~200 MB pamięci — Worker nie jest zamykany przy bezczynności (zamyka go wyłączenie flagi albo usunięcie modelu). Wynik znaczeniowy dla zapytań krótszych niż 3 znaki nie jest liczony. Wyszukiwanie po znaczeniu działa w liście notatek i palecie, nie w filtrach zapisanych, kalendarzu ani blokach zapytań. Brak WebGPU (plan przewidywał — WASM wystarcza dla modelu small). „Wykrywanie duplikatów” to znacznik w „Podobnych notatkach”, nie osobny krok w scalaniu (`mergeNotes.ts` bez zmian). Model nie jest sprawdzany ponownie przy wczytaniu z cache (skrypt z tego samego źródła i tak mógłby więcej). Aktualizacja `onnxruntime-web` wymaga nowej sumy i rozmiaru WASM w `model.ts` (pilnuje test) i ponownego pobrania całego modelu. Przegląd bezpieczeństwa (security-reviewer, 2026-12-12): bez krytycznych i wysokich; poprawione średnie (regexy, osadzenia po wyłączeniu, suma WASM) i niskie (reset awaryjny, nieaktualne wiersze „Podobnych”, wyścigi uruchomienia, odświeżanie listy, pamięć przy pobraniu). Starsza wersja aplikacji odrzuca klucz `meaningSearch` z kopii ustawień (flaga wraca do wyłączonej); bazę i cache AI ignoruje.

**Testy.** `src/lib/ai/ai.test.ts` (pooling z maską, ranking po fragmentach, środek, RRF, próg pewności, prywatne i kosz bez fragmentów, czyszczenie Markdown, 64 KB niedomkniętych nawiasów poniżej 0,5 s, odciski, cięcie na fragmenty, suma WASM z `node_modules`, linki, głosowanie sąsiadów), `src/lib/ai/meaningIndex.test.ts` (udawany Worker przez `serveRpc`: indeks bez prywatnych i kosza, zablokowana wypada od razu, bez ponownego liczenia przy tym samym odcisku, pamięć zapytań i powiadomienie, wynik po `stopMeaning` ignorowany, `searchNotes` z RRF tylko przy `meaning` i bez prywatnych), `e2e/meaning-search.spec.ts` (karta bez modelu nie łączy się z siecią; z `NOTKI_AI_MODEL_DIR` — prawdziwy model z lokalnego serwera: pobranie, indeks, „jak odpowietrzyć grzejnik” → „Kaloryfer w łazience”, podobne notatki i „Dodaj link”, po przeładowaniu z IndexedDB, usunięcie), `e2e/a11y/znaczenie.spec.ts` (axe WCAG 2.2 AA karty: 390/1440, jasny/ciemny), `e2e/bundle.spec.ts`.

**Commit.** `342d6c2c`, 2026-12-12.

## Notatki — scalanie duplikatów (A-1 planu końcowego, 2026-12-17)

- **Co robi.** Przy „podobna treść” w „Podobnych notatkach” i w liście „Możliwe duplikaty” w porządkowaniu Skrzynki przycisk „Scal…” otwiera podgląd: która notatka zostaje, która trafia do kosza, treść po scaleniu i „Zamień” (kolejność). „Scal” łączy notatki jak scalenie zaznaczonych (treść, listy, etykiety, zdjęcia), z „Cofnij” w dymku i w Ctrl+Z.
- **Gdzie.** `src/hooks/runMerge.ts` (`runMerge` — wspólne z `useBulkNoteOps.ts`), `src/components/MergePairDialog.tsx`, `SimilarNotes.tsx`, `InboxDuplicates.tsx` (leniwy, w `InboxTriage.tsx`), logika `planMerge` w `src/lib/mergeNotes.ts`.
- **Jak działa.** Pary z lokalnego modelu (Faza 9): wynik podobieństwa ≥ `DUPLICATE_SCORE` (0,95). W Skrzynce do 8 par, po trzech sąsiadów na notatkę. Notatki prywatne pomijane (i odmawia ich sam `planMerge`), tak samo tylko do odczytu, w archiwum i z podstronami.
- **Ograniczenia i pułapki.** Tylko przy włączonym szukaniu po znaczeniu (`meaningSearch`) i gotowym indeksie. Właściwości (`props`), kolor i przypięcie zostają z notatki, która zostaje.
- **Testy.** `src/components/MergePairDialog.test.tsx` (podgląd, zamiana, scalenie i „Cofnij”, odmowa dla prywatnej), `src/lib/mergeNotes.test.ts`, testy `src/hooks`.
- **Commit.** `3278543e` (2026-12-17).

## Notatki — wklejanie HTML do otwartej notatki (B2.1 planu końcowego, 2026-12-17)

- **Co robi.** Tekst skopiowany ze strony albo dokumentu i wklejony do otwartej notatki (CodeMirror i zwykłe pole) zamienia się na Markdown w miejscu kursora — jak dotąd w kompozytorze. Nowe w konwerterze: tabele (tabela Markdown z `|`), listy zagnieżdżone (wcięcie 2 spacje na poziom), obrazy. Obraz z adresem http/https staje się linkiem `[obraz: opis](adres)` (bez ładowania z cudzego serwera); obraz osadzony (`data:image/png|jpeg|gif|webp`, do 10 na wklejenie) trafia do obrazów notatki z komunikatem.
- **Gdzie.** `src/lib/htmlToMarkdown.ts` (`htmlToMarkdown`, `htmlToMarkdownWithImages`, `stripImageMarkers`, `listLines`, `tableText`, `imageText`), `src/components/editor/CmEditor.tsx` (`pasteHtmlAsMarkdown`, prop `onPasteImages`), `src/components/NoteEditor.tsx` (`pasteHtmlInTextarea`), `src/hooks/useNoteImages.ts` (`addDataImages`), `NoteCard.tsx`.
- **Jak działa.** Kolejność przy wklejeniu: pliki ze schowka (zrzut ekranu, PDF — `handleEditPaste`), potem adres na zaznaczenie (Q3.6), potem HTML. Gdy Markdown z HTML jest taki sam jak zwykły tekst ze schowka i nie ma obrazów, zostaje domyślne wklejanie. Obrazy `data:` dostają w tekście znacznik `[[obraz-wklejony-N]]`, który przed wstawieniem jest usuwany, a same obrazy idą przez `imageStore.putDataUrl`.
- **Ograniczenia.** Obrazy `data:` z wklejonego HTML trafiają do galerii notatki, nie w miejsce kursora — w miejsce kursora trafiają tylko wklejone i upuszczone pliki obrazów (B2.2, opis niżej). Notatka prywatna nie przyjmuje obrazów z wklejenia (M-1). Komórki tabeli tracą łamanie wierszy.
- **Testy.** `src/lib/htmlToMarkdown.test.ts` („B2.1”), `e2e/editor-cm.spec.ts` („B2.1”, oba tryby edytora).

## Notatki — zwijanie podzadań i przeciąganie rodzica z dziećmi (B2.3 planu końcowego, 2026-12-17)

- **Co robi.** Pozycja główna listy z otwartymi podzadaniami ma strzałkę „Zwiń/Rozwiń podzadania” (zwinięta pokazuje ich liczbę). Przeciągnięta pozycja główna jedzie razem ze swoimi otwartymi podzadaniami i ląduje przed blokiem, na który ją upuszczono (w górę) albo za nim (w dół) — nigdy w środku cudzych podzadań. Podzadanie przeciąga się samo, jak dawniej.
- **Gdzie.** `src/lib/checklistOrder.ts` (`moveOpenItem` → `moveBlock`/`moveSingle`), `src/components/ChecklistEditor.tsx` (stan `collapsed`, `openChildren`, `hiddenIds`); dzieci z `childIds` (`checklistTree.ts`).
- **Zapamiętanie (N5).** `src/lib/checklistFolds.ts` (`useChecklistFolds`, `toggleFold`): zwinięte pozycje każdej notatki w `kaczy.checklistFolds.v1` (id notatki → id pozycji), tylko na tym urządzeniu. Zwinięcie to sposób patrzenia, więc nie rusza `updatedAt`, synchronizacji ani kopii. Limit 200 notatek po 100 pozycji; ponad limit wypadają najdawniej zmieniane. Nowa notatka (kompozytor) nie ma jeszcze id, więc jej zwinięcia żyją do zapisu.
- **Ograniczenia.** Odhaczone podzadania stoją na swoich miejscach w tablicy (przeciąga się tylko otwarta część listy), więc po przeniesieniu rodzica mogą trafić pod inną pozycję w „Ukończonych”. Alt+↑/↓ dalej zamienia pojedyncze pozycje.
- **Testy.** `src/lib/checklistOrder.test.ts` („B2.3”), `src/lib/checklistFolds.test.tsx` (limit, ponowne otwarcie), `e2e/checklist.spec.ts` (zwiń/rozwiń).

## Notatki — tekst z drugiego urządzenia poza stosem Cofnij (Fala 1, 1.11 planu dopracowania, 2026-12-18)

- **Co robi:** w zwykłym edytorze (bez CodeMirror) „Wycofaj zmianę” cofa tylko twoje poprawki. Tekst dopisany w tym czasie na drugim urządzeniu zostaje. Wcześniej wlanie cudzego tekstu było osobnym krokiem historii, więc pierwsze cofnięcie zdejmowało go ze szkicu.
- **Gdzie jest:** `src/lib/editHistory.ts` (`rebaseText`, `rebaseHistory`), `src/hooks/useLiveNoteText.ts` (opcja `onRemote`), `src/hooks/useNoteEditSession.ts` (`rebaseHistoryForRemote`).
- **Jak działa:**
  - `useLiveNoteText` zgłasza zmianę peera (`before` → `after`) przed wpisaniem jej do szkicu.
  - Sesja nanosi ją na każdą migawkę w stosie „Cofnij” i „Ponów” oraz na „ostatnią migawkę”. Dzięki temu efekt zapisujący historię nie widzi zmiany jako kroku.
  - `rebaseText` znajduje jeden zamieniony fragment (wspólny początek i koniec) i wstawia go w migawce, gdy ta zgadza się z tekstem sprzed zmiany peera albo w całej części przed fragmentem, albo w całej części po nim.
- **Ograniczenia i pułapki:** gdy własna poprawka i zmiana peera dotyczą tego samego miejsca (obie zmieniają ten sam fragment), migawka zostaje bez zmian i cofnięcie może zdjąć tekst peera. Lepszy wynik jest niemożliwy bez śledzenia znaków. Przy powtarzających się znakach różnica dwóch tekstów bywa niejednoznaczna, więc fragment może trafić o kilka znaków obok. Edytor CodeMirror z Yjs nie ma tego problemu (`Y.UndoManager` cofa tylko własne zmiany).
- **Testy:** `src/lib/editHistory.test.ts` (`rebaseText`, `rebaseHistory`, dwie własności z fast-check), e2e `live-text`, `live-text-focused`, `notes-undo-lists-stamp`.
- **Commit:** Fala 1 planu dopracowania, 2026-12-18.

## Notatki — obraz w miejscu kursora (B2.2 planu końcowego, 2026-12-19)

- **Co robi.** Obraz wklejony (zrzut ekranu, skopiowany plik) albo upuszczony na otwartą notatkę staje w treści w miejscu kursora — przy upuszczeniu w edytorze CodeMirror w miejscu pod wskaźnikiem — jako osobna linia `![[_zalaczniki/<sha256>.<ext>]]`. Czytnik i podgląd na żywo pokazują obraz w tym miejscu treści, a galeria pod treścią — tylko pozostałe obrazy. W czytniku stuknięcie w obraz otwiera galerię (przesuwanie, szczypanie). Kafel pokazuje obrazy jak dawniej, w swojej galerii (jedna miniatura i „+N”). Gdy przygotowanie trwa dłużej niż 300 ms, tościk „Dodaję obraz…” / „Dodaję obrazy: 2 z 5” ma pasek postępu. „Dodaj obrazek” z menu dalej dodaje obraz do galerii, nie do treści. Usunięcie obrazu w edycji kafla zdejmuje też jego linię z treści, a „Cofnij” przywraca jedno i drugie.
- **Gdzie jest.**
  - `src/lib/imageEmbeds.ts` — postać osadzenia i czysta logika: `ATTACH_DIR`, `IMAGE_EXT_BY_TYPE` (wspólne z folderem na dysku), `attachEmbed`, `imageEmbedLine`, `imageEmbedRef`, `inlineImageRefs`, `galleryImages`, `missingImageRefs`, `stripImageEmbeds`, `removeImageEmbed`, `insertBlockAt`, typ `InsertPoint`.
  - `src/lib/embedLines.ts` — `embedLineTarget` i `embedLineTargets` (z pominięciem bloków kodu ``` i ~~~): jedna reguła „linia jest tylko osadzeniem” dla czytnika, podglądu na żywo, galerii, eksportów i usuwania. Moduł bez zależności, bo liczenie obrazów w `fileRefs` jest w paczce startowej.
  - `src/lib/wikiLinks.ts` — `ATTACH_DIR` i `isAttachmentTarget`: cel `[[_zalaczniki/…]]` to plik, nie notatka (`extractWikiLinks`, czytnik, podgląd na żywo).
  - `src/lib/yjs/fileRefs.ts` — `addNoteImages`: odśmiecanie i synchronizacja plików liczą też obrazy z treści.
  - `src/lib/yTextEdit.ts` — `rebaseOffset` (wspólne z `rebaseSplice`).
  - `src/lib/imageStore.ts` — `watchUrl` (adres obrazu z czekaniem na bajty; używa go `useImageUrl` i widżet edytora), opóźnione unieważnianie adresów (`REVOKE_DELAY_MS`).
  - `src/hooks/useNoteImages.ts` — `addImages(files, point)` (wklejenie, upuszczenie, „Dodaj obrazek”), `dropPoint`, pasek postępu w tościku (`progressBar`), `removeImage` z linią osadzenia (`toastWithUndo`).
  - `src/hooks/useNoteEditSession.ts` — `insertBlock`, `replaceText` (treść z zaznaczeniem, które wraca po renderze), `showsInlineImages`, dopisywanie brakujących obrazów w `commitDraft`.
  - `src/lib/textControl.ts`, `src/components/editor/cmTextControl.ts` — `posAtCoords` (pozycja w tekście pod punktem ekranu, tylko CM).
  - `src/components/MarkdownRendererImpl.tsx` — `ImageEmbed` (`<figure data-image-embed>`), propy `onImageClick` i `inlineImages`; `src/components/NoteReader.tsx` (`openImage`); `src/components/NoteCard.tsx` (`shownImages`), `src/components/NoteCardBody.tsx` (`inlineImages={false}`).
  - `src/components/editor/livePreview.ts` — `ImageEmbedWidget`, `caretOnPress`.
  - Eksporty: `src/lib/exportPdf.ts`, `src/lib/backup/download.ts` (`stripImageEmbeds`); folder na dysku: `noteFileText` w `src/lib/folderSync/reconcile.ts`.
- **Jak działa.**
  - Bajty idą przez `prepareImage` (zmniejszanie do 2 MB) do magazynu obrazów (`imageStore.putBlob`, klucz SHA-256), a klucz trafia też do `note.images`. Kształt danych się nie zmienia — linia w treści to zwykły tekst, a lista obrazów notatki zostaje tą, z której korzystają kopia, eksport, blokada notatki i folder na dysku. Ta sama postać co w folderze na dysku (F-1), więc Obsidian pokazuje obraz bez tłumaczenia.
  - Bajty obrazu z treści chronią dwie rzeczy. Odśmiecanie magazynu i synchronizacja plików (`referencedImages`, `syncableRefs`, `noteFileRefs` w `src/lib/yjs/fileRefs.ts`) liczą obrazy z `imageHashes` i z treści. Treść mogła przyjść bez listy: przywrócona wersja, plik z dysku, Znajdź/Zamień. Zapis szkicu (`commitDraft`: autozapis, „Zapisz”, zamknięcie edycji, oba tryby edytora) dopisuje do `note.images` klucze z `missingImageRefs` — z listy korzystają kopia, eksport PDF i blokada notatki. Tak linia przywrócona przez Ctrl+Z albo wklejona z innej notatki wraca do listy. Notatka prywatna jest pomijana (M-1).
  - Miejsce wstawienia (`InsertPoint`: tekst pola i pozycja) zapamiętuje się przed przygotowaniem obrazu. Gdy w tym czasie zmieni się tekst, `rebaseOffset` przenosi pozycję — ta sama reguła co przy zapisie bez zamontowanego edytora (`rebaseSplice`): zmiana tylko za pozycją zostawia ją, zmiana tylko przed nią liczy ją od końca, zmiana w samym miejscu stawia blok na końcu. `insertBlockAt` wstawia blok zawsze w osobnych liniach (w środku linii tekst się łamie). Kursor idzie za blok tylko wtedy, gdy stał w tym miejscu. Zaznaczenie kończące się w tym miejscu (wklejenie obrazu na zaznaczony tekst) zostaje bez zmian — obraz go nie zastępuje i nie wchodzi do zaznaczenia. Tekst dopisany w czasie przygotowania tuż za miejscem wklejenia zostaje za blokiem.
  - Kilka obrazów naraz trafia jednym blokiem, w kolejności plików. Obraz za duży nawet po zmniejszeniu — komunikat, reszta się dodaje. Typ spoza PNG, JPEG, WebP i GIF (np. SVG) i edytor zamknięty w trakcie — obraz trafia tylko do galerii. Obraz, który notatka już ma, nie dubluje się w `note.images`.
  - Galeria pokazuje obrazy, których dany widok nie rysuje w treści (`galleryImages`; `index` zostaje pozycją w `note.images` — usuwanie, adnotacja). Czytnik rysuje je w treści, więc jego galeria ma resztę. Kafel ich w treści nie rysuje (`inlineImages={false}`: pełne obrazy ucięłaby wysokość podglądu, a każdy byłby osobnym odczytem z IndexedDB), więc galeria kafla ma wszystkie. W edycji zwykłym polem (flaga `cmEditor` wyłączona, ustawienie domyślne) osadzenie widać tylko jako tekst, więc galeria edycji ma wszystkie obrazy z przyciskiem „Usuń obrazek” (także przy włączonym „Podglądzie” — na telefonie zakładka „Edycja” go chowa). Edytor CM rysuje je w treści (`session.showsInlineImages`), a galeria edycji pokazuje resztę. Usunięcie zdejmuje linię z treści i cofa karetkę stojącą za nią o długość linii (`replaceText`).
  - `ImageEmbedWidget` w CM bierze adres przez `imageStore.watchUrl` i oddaje go w `destroy`. `watchUrl` nie pobiera adresu drugi raz, gdy obraz dotrze w trakcie pierwszego pobrania (dwa pobrania i jedno zwolnienie zostawiłyby adres na zawsze). Sprzątanie siedzi w `WeakMap` po elemencie DOM, bo CodeMirror przekazuje DOM nowemu widżetowi o tym samym kluczu i woła `destroy` na tym, który ma DOM w chwili usunięcia. Adres bez użytkowników żyje jeszcze 5 s (`REVOKE_DELAY_MS`, jeden licznik na adres, liczony od ostatniego zwolnienia), więc kursor przechodzący przez linię obrazu nie czyta bajtów od nowa.
  - Plik z `_zalaczniki/` w środku zdania (`zdjęcie ![[_zalaczniki/…png]] dalej`, np. po złączeniu linii Backspace'em) zostaje tekstem — w czytniku i w edytorze nie jest linkiem do brakującej notatki, a klik w edytorze tylko ustawia kursor. Tylko ten katalog: notatka o tytule „Plan.png” dalej jest celem linku `[[Plan.png]]`.
  - Eksporty PDF, HTML i Markdown pomijają linie obrazów (`stripImageEmbeds`); PDF dokłada obrazy notatki pod treścią jak dawniej. Folder na dysku: obraz osadzony w treści stoi w pliku w swoim miejscu i nie powtarza się w sekcji `<!-- obrazy -->`.
- **Ograniczenia i pułapki.**
  - Osadzenie w środku zdania nie wycina obrazu z galerii. Rozmiar po `|` (`![[…|300]]`) jest pomijany.
  - Usunięcie samej linii z treści nie usuwa obrazu z notatki — wraca do galerii. Obraz z notatki usuwa „Usuń obrazek”.
  - Obrazy z wklejonego HTML (`data:`, B2.1) trafiają do galerii, nie do treści.
  - Notatka prywatna nie przyjmuje wklejonych ani upuszczonych obrazów (M-1).
  - Eksport ZIP zamienia linię `![[_zalaczniki/…]]` na zwykły odnośnik względny i dokłada plik obrazu (DA3, rozdział „Notatki — eksport ZIP ze zdjęciami”).
  - Bloki kodu rozpoznaje prosta reguła (linie ``` i ~~~ od początku linii, do 3 spacji wcięcia); kod wcięty 4 spacjami edytor CM traktuje jako kod, a czytnik i galeria — nie.
  - Starsza wersja aplikacji pokaże linię `![[_zalaczniki/…]]` jako brakującą notatkę, a obraz w galerii.
  - Osadzenie dopisane na dysku w Obsidianie jest chronione przed odśmiecaniem od razu (z treści), a do `note.images` wchodzi przy następnym przebiegu synchronizacji folderu (F-1 krok 2, opis w `dane.md`) albo przy edycji notatki w aplikacji.
- **Testy.** `src/lib/imageEmbeds.test.ts` (postać, cel-plik, bloki kodu, galeria, brakujące, eksport, wstawianie, usuwanie, własność przesunięcia pozycji z fast-check), `src/hooks/useNoteImages.test.ts` (upuszczenie, wklejenie, „Dodaj obrazek”, kilka obrazów, duplikat, pasek postępu, usunięcie z „Cofnij” i karetką), `src/components/MarkdownRenderer.images.test.tsx` (czytnik, kafel, blok kodu, obraz w środku zdania), `src/lib/yjs/fileRefs.test.ts` („B2.2”), `src/components/editor/livePreview.test.ts` („B2.2”), `src/lib/imageStore.test.ts` (`watchUrl`, opóźnione unieważnianie), `src/lib/wikiLinks.test.ts`, `src/lib/folderSync/run.test.ts` („B2.2”), e2e `e2e/editing.spec.ts` („B2.2”, oba tryby edytora: projekty `chromium` i `chromium-cm`; kafel i czytnik po przeładowaniu).
- **Commit.** `ca673853` (2026-12-19).

## Notatki — linki po scaleniu, sieroty i linki do akapitów (Fala 3: N1, N4, N6, 2026-12-23)

- **Co robi.**
  - Scalenie dopisuje tytuły i aliasy scalonych notatek jako aliasy tej, która zostaje. Linki `[[…]]` do nich dalej prowadzą do treści. „Cofnij” zdejmuje dopisane aliasy.
  - Wyszukiwarka zna `brak:linków` (notatka z nikim niepołączona) i `ma:pusty-link` (link do notatki, której nie ma). Oba są w podpowiedziach, działają z negacją, w zapisanych filtrach i w bloku `zapytanie`.
  - Panel „Linki” w czytniku ma listę „Do konkretnych akapitów”: tekst akapitu z `^id` i notatki, które na niego wskazują. Stuknięcie w tekst przewija do akapitu. Link do usuniętego akapitu jest nazwany wprost.
- **Gdzie jest.** `src/lib/mergeNotes.ts` (`planMerge`), `src/hooks/runMerge.ts`; `src/lib/linkState.ts` (`linkStateOf`, `linkTargetsByName` — wspólne z grafem), `src/lib/searchQuery.ts` (klauzule `noLinks`, `danglingLink`, pole kontekstu `linkNotes`), `src/lib/searchSuggest.ts`; `src/lib/blockBacklinks.ts`, `wikiTargets` w `src/lib/wikiLinks.ts`, `src/components/NoteReader.tsx` (`data-block-backlinks`).
- **Jak działa.**
  - `linkStateOf` liczy stan raz na tablicę notatek, a cele linków raz na obiekt notatki (`WeakMap`). Cel to najpierw tytuł, potem alias, jak w `resolveWikiTarget`.
  - `linkNotes` to notatki aktywne i archiwum, niezależnie od oglądanego widoku. Bez niego liczy się tablica `source` z `searchNotes`.
  - `blockBacklinks` przeszukuje tylko notatki z `backlinksOf`, więc nie skanuje całej bazy.
- **Ograniczenia i pułapki.** Aliasów jest najwyżej 20 po 200 znaków (`cleanAliases`); własne aliasy notatki mają pierwszeństwo. Notatki prywatne nie są sierotami ani celem linku, bo ich treść jest zaszyfrowana. Link do samej siebie nie łączy notatki z niczym.
- **Testy.** `src/lib/mergeNotes.test.ts` („aliasy”), `src/lib/linkState.test.ts`, `src/lib/blockBacklinks.test.ts`, `e2e/note-block-refs.spec.ts` („N6”).
- **Commit.** `d490904b`, 2026-12-23.

## Notatki — szukanie w nazwach plików i polach (Fala 3: N3, 2026-12-23)

- **Co robi.** Wyszukiwanie znajduje notatkę także po nazwie załączonego pliku i po wartości własnego pola.
- **Gdzie jest.** `src/lib/noteSearchCore.ts` (pola `files` i `props` w `IndexDoc`, `propsText`), `src/lib/searchNotes.ts` (`hayOf` — dokładne trafienia do czasu odpowiedzi Workera, teraz też z aliasami).
- **Jak działa.** Oba pola mają wagę 1,5. Lista pól jest częścią `INDEX_FORMAT`, więc zapisany zrzut indeksu sam się unieważnia i Worker buduje go od nowa.
- **Ograniczenia.** Zaznaczone pole „Tak/nie” i liczba 1 są zapisane tak samo, więc samej jedynki nie indeksujemy. Daty pól są w postaci `RRRR-MM-DD`. Nazw obrazów nie ma w danych notatki.
- **Testy.** `src/lib/searchNotes.test.ts` („N3”).
- **Commit.** `d490904b`, 2026-12-23.

## Notatki — własny szablon notatki dnia, tygodnia i miesiąca (Fala 3: N2, 2026-12-23)

- **Co robi.** W oknie własnego szablonu przełącznik „Używaj jako” (Zwykły, Dzień, Tydzień, Miesiąc) sprawia, że nowa notatka dnia albo okresu powstaje z tego szablonu, ze zmiennymi `{{data}}` itd. Podpowiedź mówi, który szablon straci tę rolę.
- **Gdzie jest.** `src/lib/customTemplates.ts` (`role`, `TemplateRole`, `templateForRole`), `src/lib/roleTemplate.ts` (`roleDraft`), `src/hooks/useNoteNavigation.ts` (`openDailyNote`, `openPeriodNote`), `src/components/CustomTemplateDialog.tsx`.
- **Jak działa.** `role` to opcjonalne pole wpisu w `kaczy.templates.v1`. Rolę ma najwyżej jeden szablon: zapis zabiera ją poprzedniemu, a odczyt zostawia pierwszemu. Pusty tytuł szablonu zostawia tytuł wbudowany, a etykieta wbudowana („dziennik”, „tydzień”, „miesiąc”) zostaje zawsze.
- **Ograniczenia.** Szablon jest lokalny dla urządzenia (wchodzi do pełnej kopii). Starsza wersja aplikacji odrzuca `role` przy zapisie szablonów i wraca do układu wbudowanego. Istniejąca notatka dnia się nie zmienia.
- **Testy.** `src/lib/roleTemplate.test.ts`, `e2e/daily-note.spec.ts` („N2”).
- **Commit.** `d490904b`, 2026-12-23.

## Notatki — panel „Pola” w edytorze i zmiana typu pola (Fala 3: N7, 2026-12-23)

- **Co robi:** edytor notatki ma zwinięty przycisk „Pola (N)”; po rozwinięciu wartości wpisuje się tak jak w tabeli. W oknie „Pola notatek” można zmienić typ istniejącego pola. Jeśli pole ma już wartości, okno mówi najpierw, ile z nich pasuje do nowego typu.
- **Gdzie jest:** `src/components/NotePropsPanel.tsx` (leniwie z `NoteEditor`), `src/components/PropDefsDialog.tsx`, `src/lib/noteProps.ts` (`retypeValue`, `retypePropDef`, `retypePreview`, `RETYPE_TYPES`), `changePropType` w `src/lib/yjs/taxonomy.ts`.
- **Jak działa:** nowa wartość powstaje z tekstu, który było widać („12,5” → 12,5). Definicja i wartości zmieniają się w jednej transakcji Yjs, także w archiwum i koszu. Tekst zmieniany na wybór dostaje opcje z wpisanych wartości. Panel używa `PropCell`, więc walidacja jest jedna w tabeli, czytniku i edytorze.
- **Wartości, które nie pasują:** zostają w dokumencie, a pole wygląda na puste. Wracają po przywróceniu poprzedniego typu, o ile nikt nie wpisał w to miejsce nowej wartości.
- **Ograniczenia:** „Utworzono” i „Zmieniono” nie zmieniają typu i nie są celem zmiany. Opcji wyboru jest najwyżej 20, po 40 znaków; wartości ponad limit liczą się jako niepasujące. Notatka prywatna nie ma pól. Kształt danych się nie zmienił.
- **Testy:** `src/lib/noteProps.retype.test.ts`, `e2e/note-props.spec.ts` („N7”).
- **Commit:** `0aab0993`, 2026-12-23.

## Notatki — eksport ZIP ze zdjęciami (DA3 planu dopracowania, 2026-12-23)

- **Co robi.** „Eksportuj jako ZIP z plikami .md” (menu Import/Eksport) i „Eksportuj zaznaczone” (pasek zaznaczonych) dołączają zdjęcia notatek. Obraz wstawiony w treść stoi w pliku w swoim miejscu, pozostałe są na końcu treści. Import tej paczki (Importuj → Markdown) wczytuje zdjęcia z powrotem. Komunikat podaje liczbę notatek i zdjęć oraz to, co pominięto.
- **Gdzie jest.** `src/lib/notesZip.ts` (`buildNotesZip`, `notesZipMessage`, `exportNotesZip`; ładowany przy eksporcie), `src/lib/zipImages.ts` (`withZipImages` — zapis, `restoreZipImages` — odczyt, `ZIP_IMAGE_EXT`), `createZipWriter`, `folderDirName` i `IMAGES_MARKER` w `src/lib/exportZip.ts`, odczyt w `src/lib/import/plan.ts`.
- **Jak działa.**
  - Notatki leżą w `Folder/Podfolder/Tytuł.md`, zdjęcia raz w `_zalaczniki/<sha256>.<ext>` — ta sama nazwa co w folderze na dysku (F-1). Odnośnik jest względny (`![obraz](../_zalaczniki/…)`), więc działa w każdym programie.
  - Zdjęcia spoza treści stoją po znaczniku `<!-- obrazy -->`, przed listą zadań.
  - Każde zdjęcie po odczycie od razu staje się osobną częścią pliku, więc w pamięci nie leży cała paczka.
  - Notatki prywatne są pomijane, zanim cokolwiek z nich zostanie odczytane.
  - Zdjęcie bez bajtów na tym urządzeniu zostawia w pliku linię „Pominięte zdjęcie (powód): nazwa” i liczy się w komunikacie.
- **Ograniczenia i pułapki.** SVG i nieznane typy nie wchodzą do paczki, HEIC wchodzi, ale import go nie przyjmuje. Import nie przyjmuje ZIP ponad 300 MB — komunikat o tym mówi. Inne załączniki (PDF) nadal nie są dołączane. Import własnej paczki na tym samym urządzeniu zwykle powiela notatki, bo data utworzenia w pliku ma dokładność do minuty, a porównanie do sekundy (stan sprzed DA3). Zdjęcia w tej paczce zachowują metadane aparatu, także lokalizację.
- **Testy.** `src/lib/notesZip.test.ts`, `src/lib/zipImages.test.ts`, `src/lib/exportZip.test.ts`; `e2e/import-external.spec.ts` („eksport ZIP: zdjęcie w _zalaczniki/…”).
- **Commit.** `b5913f76` — 2026-12-23.

## Nagrania głosowe — odzyskanie po zamknięciu aplikacji (krok 1.5, 2026-12-26)

- **Co robi.** Gdy telefon zamknie aplikację w trakcie nagrywania, po ponownym otwarciu jest dymek „Znaleziono przerwane nagranie”. „Pokaż” otwiera okno z datą, długością i odsłuchem. „Zachowaj” robi nową notatkę z nagraniem, „Usuń” pyta o potwierdzenie. Bez decyzji nic nie znika.
- **Gdzie jest.** `src/lib/voiceRecorder.ts` (zapis co sekundę), `voiceFragments.ts` (baza i wykrywanie), `voiceRecovery.ts` („Zachowaj”, „Usuń”), `voicePendingMark.ts` (znacznik), `src/components/VoiceRecovery.tsx` i `VoiceRecoveryHost.tsx`.
- **Jak działa.** Fragmenty leżą w bazie `kaczy-voice-fragments` i znikają dopiero, gdy plik jest w magazynie załączników. Trwające nagranie trzyma blokadę Web Locks, więc druga karta nie uzna go za porzucone; bez Web Locks decyduje 60 s ciszy. Start czyta tylko `kaczy.voice.pending.v1`, a reszta ładuje się, gdy jest co odzyskać. Błąd zapisu fragmentu nie przerywa nagrywania.
- **Prywatność.** Fragmenty są jawne na dysku. Notatka prywatna nie ma nagrywania, a „Prywatna” w nowej notatce jest zablokowana, dopóki trwa nagranie (wcześniej taki plik trafiał jawnie do magazynu).
- **Ograniczenia i pułapki.** Ginie najwyżej ostatnia sekunda. Nagranie z Pracy też trafia do nowej notatki, nie do wpisu. Gdy plik odrzuci magazyn (brak miejsca, limit), formularz rzuca `recordingRejected()` (`voiceSupport.ts`), więc fragmenty zostają do odzyskania. Przy pełnej pamięci fragmenty też mogą się nie zapisać: `kept()` rejestratora to sprawdza, a `recordingLostToast` (`src/lib/recordingLost.ts`) obiecuje odzyskanie tylko przy całym nagraniu na dysku, inaczej daje przycisk „Pobierz”; pusty plik i duplikat ich nie trzymają. Rejestrator wczytuje `VoiceRecorderPart.tsx`: po nieudanym pobraniu zamyka nagrywanie, a następne „Nagraj” próbuje od nowa. Nie sprawdzone na prawdziwym iPhonie i w APK.
- **Testy.** `voiceFragments.test.ts`, `voiceRecorder.test.ts`, `VoiceRecovery.test.tsx`, `e2e/voice-note.spec.ts` (1.5, z prawdziwym odtworzeniem).
- **Commit.** zob. `git log` (krok 1.5), 2026-12-26.

## Notatki — link do notatki bez treści w dziennikach serwera (2026-12-28)

- **Co robi.** „Udostępnij” → „Kopiuj link” kopiuje adres z całą notatką (tytuł, treść, lista, etykiety, kolor; bez zdjęć i załączników). Po otwarciu aplikacja pyta „Dodać udostępnioną notatkę?” i zapisuje dopiero po „Dodaj”.
- **Gdzie jest.** `src/lib/shareLink.ts` (`shareLink`, `takeShareParam`, `parseShareParam`), `src/lib/publicOrigin.ts` (`PUBLIC_ORIGIN`, `publicOrigin`), `src/components/ShareNoteDialog.tsx`, `src/hooks/useImportExport.ts`, `src/lib/startView.ts` (`launchPath`).
- **Jak działa.** Treść jest po `#` (`#share=`), a tej części adresu przeglądarka nie wysyła do serwera. `takeShareParam` czyta najpierw `#share=`, potem dawne `?share=`, i zdejmuje parametr z adresu, zostawiając resztę. Odczyt następuje przy starcie i na `hashchange`, bo link otwarty w działającej karcie zmienia sam fragment. Adres z fragmentem nie jest przekierowywany na dział startowy; wcześniej ginęły tak też `#pair=` i `#wyglad=`. W APK strona działa pod `https://localhost`, więc linki do notatki, parowania i wyglądu dostają adres produkcyjny.
- **Ograniczenia i pułapki.** Link nie jest szyfrowany: kto go ma, czyta notatkę. Stary link `?share=` przy otwarciu nadal trafia do dzienników, a stara wersja aplikacji nie rozpozna nowego linku, dopóki się nie zaktualizuje. Zmiana domeny wymaga zmiany `PUBLIC_ORIGIN`. Zakładka do zapisu stron w APK nadal ma adres `localhost`.
- **Testy.** `src/lib/shareLink.test.ts`, `src/hooks/useImportExport.test.ts`, `src/components/ShareNoteDialog.test.tsx`, `src/lib/startView.test.ts`, `e2e/share-link.spec.ts`.
- **Commit.** zob. `git log`, 2026-12-28.

## Notatki — limit pikseli obrazu przed otwarciem (2026-12-28)

- **Co robi.** Obraz ponad 120 Mpx nie jest dodawany, nawet gdy plik jest mały, bo mógłby zawiesić telefon. Pojawia się „Obrazek ma za dużo pikseli (limit 120 Mpx)”, a treść notatki i pozostałe pliki z tej samej partii zostają.
- **Gdzie jest.** `src/lib/imageHeader.ts` (`sniffImage`, `imagePixels`, `blobPixels`), `src/lib/imagePrepare.ts` (`MAX_IMAGE_PIXELS`, `hasTooManyPixels`, `prepareImageOrReason`, `pixelLimitNotice`). Używają ich `useNoteImages.ts`, `AddNoteBar.tsx`, `shareInbox.ts`, `inboxFiles.ts` i `import/commit.ts`.
- **Jak działa.** Wymiary PNG, JPEG, WebP i GIF są czytane z pierwszych 64 KB pliku, bez dekodowania; JPEG z dużymi metadanymi jest czytany w całości. Dekoder potrzebuje ok. 4 bajtów na piksel, więc 120 Mpx to ok. 480 MB. Zdjęcia 108 Mpx przechodzą, 200 Mpx już nie. `prepareImage` zwraca `null`, więc limit obejmuje też zdjęcia w Pracy i dowody długów. Plany używają tego samego czytnika, ale mają własne limity.
- **Ograniczenia i pułapki.** HEIC, AVIF, SVG i pliki z uszkodzonym nagłówkiem mają nieznane wymiary i idą dalej jak dotąd. Limit nie obejmuje obrazów już zapisanych ani przychodzących z synchronizacji i kopii (odrzucenie groziłoby utratą danych), załączników, miniatur skarbca, skanu QR i zdjęć w Diecie.
- **Testy.** `src/lib/imagePrepare.test.ts`, `src/lib/shareInbox.test.ts`, `src/hooks/useNoteImages.test.ts`, `src/lib/import/commit.test.ts`, `src/lib/plans/imageSniff.test.ts`.
- **Commit.** zob. `git log`, 2026-12-28.

## Notatki — kolejność wyników wyszukiwania (2026-12-28)

- **Co robi.** Przy wpisanym tekście pierwsza jest najlepiej pasująca notatka, a nie najnowsza. Przypięte zostają osobno na górze. Same operatory (`etykieta:dom`) tylko zawężają listę, więc działa wtedy wybrane sortowanie.
- **Gdzie.** `isRankedSearch` w `src/lib/searchNotes.ts`, `useFilteredNotes.ts`. Terminy zostają po dacie.
- **Pułapka.** Przeciąganie w takiej liście nie zmienia ręcznej kolejności (`ranked` w `useNoteDnd`): zapisałoby kolejność trafień.
- **Testy.** `useFilteredNotes.test.ts`.

## Edycja na dwóch urządzeniach: lista, notatka prywatna, scalenie (2026-12-29)

- **Lista zadań:** `mergeChecklist` (`src/lib/checklistMerge.ts`) scala bazę, szkic i dokument po id pozycji. Zmiany z drugiego urządzenia wchodzą do otwartego edytora i do migawek „Cofnij”; zapis nie kasuje dopisanych tam pozycji.
- **Notatka prywatna** nie ma `Y.Text`, więc nowa treść wchodzi do szkicu przez `rebaseText`. Nietknięty szkic niczego nie zapisuje. Przy zmianach w tym samym miejscu wygrywa zapis stąd, z ostrzeżeniem.
- **„Cofnij” scalenia** (`runMerge.ts`): gdy po scaleniu coś dopisano, źródła wracają z kosza, a scalona notatka zostaje.
- **Przywrócenie wersji albo akapitu** w trakcie edycji jest wstrzymane z komunikatem (szkic i tak by je nadpisał).
- **Pliki dodawane równolegle** (`useNoteImages.ts`) dopisują się do bieżącej listy. **Skrzynka:** odrzucony plik nie zabiera wpisanego tekstu, a długi wklejony tekst się nie ucina.
- **Testy.** `checklistMerge.test.ts`, `useNoteEditSession.test.ts`, `runMerge.test.ts`.
