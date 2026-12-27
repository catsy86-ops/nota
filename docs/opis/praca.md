# Praca

Część opisu technicznego Notatnika (spis: [`opis.md`](../../opis.md)). Stan bieżący, nie historia — przy zmianie funkcji poprawiaj jej opis.

## Praca — stan aktualny (nauka, quiz, tablica, statystyki, zakładki)

Dział Praca to dziennik instalatora wod-kan połączony z nauką materiału G-HEAT. Dane w dokumencie Yjs notatek; zakładka i preferencje widoku na urządzeniu. Dziennik budowy (wpisy, raport, WhatsApp, „Tu jestem”, dyktowanie) jest w osobnej sekcji „Praca → Dziennik budowy”.

### Nazwa i wejście

- Dział nazywa się „Praca” (ikona kasku, `HardHat`) w pasku bocznym, w „Więcej”, w palecie poleceń, w nagłówku i w kopii („Praca i dziennik z budowy”). Adres `/praca`; stary `/nauka` nadal otwiera dział (`src/lib/viewRoute.ts` mapuje `praca` i `nauka` na widok `study`).
- Kod, klucze zapisu i typy zostają przy `study` — zmiana nazwy nie rusza danych. Notatki tworzone z tematów mają tytuł „Nauka: …” i etykietę `nauka` (opis treści, nie nazwa działu).
- Skrót PWA „Wpis z budowy” otwiera `/praca?wpis=1` (`public/manifest.webmanifest`).
- Zakładki: Quiz, Tablica, Lista, Dziennik. Zakładka jest zapamiętana na urządzeniu (klucz `kaczy.study.tab.v1`, `src/lib/study/tab.ts`); bez zapisu telefon zaczyna od Dziennika, komputer od Quizu. Nieznana wartość daje domyślną zakładkę.

### Nagłówek i pasek opanowania

- Nagłówek „Instalacje wod-kan” z paskiem opanowania: ile z 18 tematów jest w „Umiem”, z podziałem na moduły (Woda użytkowa, Kanalizacja, Wspólne). Każdy temat to kratka: pełna = „Umiem”, połowa = „W trakcie”, pusta = „Do nauki”. Pusta kratka ma obwódkę `border-foreground/50`, bo jasna obwódka na papierze była prawie niewidoczna.
- Kratka to przycisk (`aria-label` „Temat: stan”, `aria-pressed`); na dotyku 44 px. Dotknięcie podpisuje temat pod paskiem (`aria-live="polite"`).
- Gdy cały moduł jest w „Umiem”, przy jego nazwie pojawia się obrócona pieczątka „Umiem” (`data-mastery-stamp`). Pieczątka jest tekstem, więc czytnik czyta ją przy nazwie modułu.
- Licznik w JetBrains Mono (`font-mono tabular-nums`).
- Na Dzienniku nagłówek jest zwinięty do jednego wiersza: nazwa działu, licznik „2/18” (stuknięcie otwiera Tablicę), „Na dziś: N” i ikona statystyk (`data-study-header="compact" | "full"`). Na telefonie pełny nagłówek zajmował ok. 200 px nad listą wpisów. Ikony (Wysokości, Kalkulatory, Statystyki, Przewodnik) są jedną grupą z `ml-auto`: na 390 px przechodzą razem do drugiego wiersza, zamiast zostawiać samą ikonę „?”. Zakładka „Lista kontrolna” na telefonie ma widoczny napis „Lista” i `aria-label` z pełną nazwą (zgodne z WCAG 2.5.3) (`a5a5584`).

### Tablica tematów i lista

- Temat wędruje „Do nauki” → „W trakcie” → „Umiem” strzałkami przy tytule (`moveTopic`, `TopicCard`, `StudyBoard`). Pod opisem trzy przyciski: „Wpis” (arkusz wpisu z tym tematem), „Ćwicz” (runda quizu z tematu), „Do notatki” (notatka z listą kontrolną tematu). Etykiety dostępności mają postać „Temat: wpis z budowy”, podpis jest w nazwie dostępnej (WCAG 2.5.3). Przesunięcie animuje `framer-motion` (`layoutId`).
- Na telefonie tablica pokazuje jedną kolumnę naraz, z przełącznikiem „Do nauki / W trakcie / Umiem” (`ToggleGroup`, `md:hidden`). Przeniesienie tematu pokazuje dymek, dokąd poszedł (tylko na telefonie). Wybrana kolumna nie jest zapamiętywana.
- Lista: „Wyczyść odhaczenia” działa bez pytania, z „Cofnij” w dymku (`resetChecklist` zwraca wyczyszczone id, `restoreChecklist`). „Cofnij” nie przywraca punktów odhaczonych w międzyczasie na drugim telefonie.
- Problem z budowy przypisany do tematu wraca do nauki: w dzienniku otwarty problem ma „Ćwicz teraz”; karta tematu pokazuje ostatni problem (otwarty wyróżniony, rozwiązany przygaszony) i licznik „2 na dziś”. Liczone przy renderze z dziennika i powtórek, bez nowych danych w Yjs (`TopicPractice.lastProblem` w `practiceByTopic`).

### Quiz i powtórki („Na dziś”)

- Po odpowiedzi pytanie wraca do powtórki: po dobrej coraz rzadziej (1 dzień, 3 dni, dalej dłużej), po błędzie następnego dnia. Pod paskiem „Na dziś: N powtórek” z każdej zakładki; w Quizie ramka z „Powtórz”. Runda powtórek bierze najbardziej zaległe pytania (do 10). Gdy nic nie ma na dziś, Quiz podaje, kiedy następne.
- Powtórki FSRS (P-6, 2026-11-06, biblioteka `ts-fsrs` 5.4.2, wersja przypięta, starsza niż 14 dni). `src/lib/study/srs.ts`: `reviewCard(prev, ok, today)` liczy harmonogram przez `fsrs` z wyłączonymi `enable_fuzz` i `enable_short_term` (ten sam wynik na każdym urządzeniu, odstęp to co najmniej dzień), sufit `INTERVAL_MAX` = 180 dni, także po stronie aplikacji. „Dobrze” = Good, „Od nowa” = Again. Karta trzyma `stability`, `difficulty`, `state` (opcjonalne; w `cleanCard` tylko w komplecie). Karta sprzed FSRS: stabilność = dotychczasowy odstęp, trudność z łatwości SM-2 (1,3 → 10, 2,5 → ok. 7, 5 → 1), stan „powtórka”. Pole `ease` zostaje w danych, ale nie wpływa już na terminy. Testy: `srs.test.ts`, `yStudy.test.ts` (pierwsza dobra odpowiedź: termin za 3 dni), `dataCompat.test.ts`. Bundle: `ts-fsrs` w leniwym chunku `yStudy`; paczka startowa 197 KB gzip.
- Dni jako klucze lokalnego dnia („2026-10-15”), nie milisekundy. Druga dobra odpowiedź tego samego dnia nie wydłuża odstępu; błąd zawsze się liczy (`lapses`).
- Karty w mapie Yjs `studyReview` (klucz = id pytania): dwa telefony odpowiadające na różne pytania scalają się bez strat. `recordRound` aktualizuje karty w tej samej transakcji co runda.
- „Powtórka błędów” (`studyMissed`) zostaje osobno: lista ostatnich błędów, nie harmonogram.
- Pytania, na które nigdy nie odpowiedziano, nie są „na dziś”. Karty pytań usuniętych z materiału są pomijane.
- Statystyki: liczniki `seen`/`right` w karcie. Karty sprzed N4 nie mają liczników — `cleanCard` szacuje je z pomyłek i dobrych odpowiedzi z rzędu.

### Statystyki i karta doświadczenia

- Okno „Statystyki”: trafność ogółem (z liczbą odpowiedzi), dni nauki w 30 dniach, seria, wpisy z budowy, otwarte problemy; trafność per temat (słupki od najsłabszego); najtrudniejsze pytania (do 5); siatka dni nauki z 12 tygodni; wpisy z budowy per miesiąc (6 miesięcy) i per budowa (do 6, reszta „Pozostałe”).
- Trafność liczona z kart powtórek, nie z rund. Dni nauki to dni z rundą quizu. Wykresy jednoseryjne, bez biblioteki (recharts dodałby ok. 100 KB do paczki).
- Karta doświadczenia na dole statystyk: budowy z wpisami, liczba prób szczelności, opanowane tematy, trafność. „Kopiuj” i „Pobierz .md” (`karta-doswiadczenia-RRRR-MM-DD.md`). Liczenie w czystej funkcji (`experience.ts`: `buildExperience`, `experienceText`). Plik nazywa się po dniu lokalnym — pobranie tego samego dnia nadpisze poprzedni.

### Kolory, dotyk, ściąga, kalkulatory

- Zielony „OK” i znaki punktów krytycznych biorą kolor z motywu (`success-ink`, `warning-ink`: `color-mix` z czernią, wg `--ink-mix`). Punkty krytyczne mają jedną ikonę `TriangleAlert`.
- Quiz na telefonie: odpowiedzi co najmniej 56 px wysokości, „Dalej” przyklejone nad dolnym paskiem (`data-sticky-action`, `phone:sticky` jako bezpośrednie dziecko sekcji). Plakietka „Zapisano” (`save-status`) przesuwa się wyżej, gdy akcja jest przyklejona (`html:has([data-sticky-action])`).
- Ściąga „Wysokości podejść” (wysokości startowe do poprawienia według projektu, `HeightsSheet`, `HeightsButton`) z nagłówka działu i z arkusza wpisu, gdy temat to „Punkty wodne i wysokości”.
- Plany na telefonie: „Nowa analiza” w rzędzie tytułu to sam plus z nazwą dla czytnika (`PlansList.tsx`, poniżej 640 px), bo obok stoją przełącznik branży i narzędzia; z podpisem główka łamała się na trzy rzędy. Pilnują tego wzorce @visual `plany-telefon-*`.
- Kalkulatory (`CalculatorsSheet`, `src/lib/study/calc.ts`, `src/lib/study/cheats.ts`):
  - **Spadek kanalizacji:** z długości i spadku — różnica wysokości (szybkie 2 / 2,5 / 3%), albo z długości i różnicy — spadek w %. Poza typowym zakresem podpowiedź „sprawdź wymagany spadek dla tej średnicy”.
  - **Próba wodna:** z ciśnienia roboczego — ciśnienie próbne (1,5 × robocze) i najmniejszy zakres manometru (+50%), z przypomnieniem o podziałce 0,1 bar.
  - **Pojemność instalacji:** kilka odcinków rur i suma litrów. Rury (`PIPES`: `od`, `wall`, `innerMm` = od − 2 × ścianka): PEX i wielowarstwowe 16×2, 20×2, 25×2,5, 32×3; PP-R PN20 20×3,4, 25×4,2, 32×5,4 (PN-EN ISO 15874); miedź 15×1, 18×1, 22×1, 28×1 (PN-EN 1057); albo inna średnica wewnętrzna (H6.3).
  - **Wydłużenie cieplne (H6.4):** materiał (PEX, wielowarstwowa z Al, PP-R, PP-R stabilizowana, miedź), długość [m], różnica temperatur [K] → wydłużenie [mm] = α × L × ΔT. Wybór materiału wpisuje α do pola (`EXPANSION`), ale pole da się zmienić — wartości są typowe z kart producentów (PEX 0,15, z Al 0,025, PP-R 0,15, PP-R Stabi 0,03, miedź 0,017 mm/(m·K)) i **wymagają potwierdzenia** w karcie używanego systemu. Pod wynikiem podpowiedź o kompensacji (ramię elastyczne, kompensator U, punkty stałe wg karty systemu), bez liczenia długości ramienia — wzór i stała zależą od producenta.
  - **Jednostki ciśnienia (H6.3):** wartość i jednostka → pozostałe (bar, MPa, kPa, m H₂O, psi; `convertPressure`, `PRESSURE_KPA`). Z definicji jednostek: 1 bar = 100 kPa, 1 m H₂O = 9,80665 kPa (umowny), 1 psi = 6,894757 kPa.
  - **Gwinty rurowe (H6.3):** tabela cale → DN → średnica zewnętrzna gwintu → zwoje na cal od 1/8″ do 2″ (`PIPE_THREADS`, PN-EN ISO 228-1).
  - Pod każdym kalkulatorem jest źródło liczb: materiał G-HEAT (`content.ts`), norma albo karta producenta. Wartości nie zapisują się. Brak doboru średnic — materiał każe brać je z projektu.
  - **Pułapka:** liczby z H6.3–H6.4 dodane bez potwierdzenia źródeł przez właściciela (polecenie 2026-11-02 „rób bez sprawdzenia”) — do przejrzenia z kartami używanych systemów.
  - Testy: `src/lib/study/calc.test.ts`, `src/lib/study/cheats.test.ts`, `e2e/calculators.spec.ts` (z axe). Commit: `1440d16` (2026-11-02).

### Zdjęcia, protokół, kształtki (wpis z budowy)

- **Zdjęcia „przed zakryciem”:** wpis mieści 5 zdjęć (`JOURNAL_MAX_IMAGES`). Przy miniaturze „Podpis na zdjęciu”: tekst (do 80 znaków) i data wpisu są wtopione w dolny pasek zdjęcia (`photoCaption.ts`: `captionLayout`, `captionText`, `captionPhoto` — canvas → JPEG 0,85). Podpis w pikselach, więc zdjęcie wysłane dalej niesie opis. Data to moment wpisu, nie chwila podpisania. W dzienniku galeria ze strzałkami i licznikiem „2/5”, ←/→. Podpisu nie da się zdjąć — usuń i dodaj ponownie.
- **Protokół próby szczelności:** pole wpisu (nie nowy rodzaj) przy tematach „Płukanie i próba szczelności” i „Próba kanalizacji na zalanie”. Czym próba (Powietrze / Woda / Zalanie), ciśnienie [bar], czas [min], spadek na manometrze [bar], wynik (Szczelna / Nieszczelna). Start: woda 6 bar; powietrzem najwyżej 3 bar, wyżej ostrzeżenie (`AIR_TEST_MAX_BAR`, źródło: protokół KAN-therm 2023); dla kanalizacji zalanie bez ciśnienia. Linia „Próba szczelności (woda, 9 bar, 30 min, spadek 0,1 bar): szczelna” w wpisie, raporcie i wiadomości do szefa. Sam protokół wystarcza do zapisu wpisu. Starsza wersja pomija pole, a edytując wpis, zgubi je (`cleanEntry` odrzuca nieznane rodzaje, nieznane pole tylko pomija).
  - **Wynik:** wybiera go człowiek albo minutnik z pomiaru. Nowy protokół ma `noResult`, a wszystkie teksty i kolory biorą wynik z `testVerdict` (`pressureTest.ts`). Bez wyniku lista, raport i protokół odbioru piszą „wynik do wpisania”, protokół próby ma puste miejsce, a przypomnienie o próbie zostaje. Przy gazie nie ma ani wyniku, ani spadku. „Szczelna” przy spadku większym od zera pokazuje ostrzeżenie. Testy: `pressureTest.test.ts`, `e2e/journal-pressure-test.spec.ts`.
- **Kształtki:** „Dodaj kształtki” — pozycje „nazwa + sztuki” (tylko sztuki), podpowiedzi nazw z poprzednich wpisów, pigułki najczęstszych. Ta sama nazwa w różnej pisowni sumuje się (`fittingKey`). Do 20 pozycji, nazwa do 40 znaków, bez metrów rury. Raport ma linię przy wpisie i sekcję „Kształtki (suma)” z okresu.

### Własne pytania i punkty listy (N5)

- Własne pytanie do quizu (poprawna odpowiedź i trzy błędne, plus wyjaśnienie) i własny punkt listy, przypięty do tematu. Liczą się jak materiał: pula quizu, powtórki, statystyki, postęp tematu, arkusz wpisu. Oznaczone „własny”.
- Materiał G-HEAT zostaje statyczny w `content.ts`; własne wpisy są w mapie Yjs `studyCustom` (klucz = id, `c-…`), synchronizują się i jadą w kopii. Limit 200 łącznie, tekst 300, odpowiedź 200, wyjaśnienie 500.
- Walidacja tematu w `store.ts`, nie w `custom.ts`: `yStudy.ts` nie może importować materiału. Wpis z obcym tematem od peera jest pomijany.
- Usunięcie czyści `review`, `missed` i `checked` dla tego id (z „Cofnij”).
- Komponenty czytające materiał biorą listy z `useStudyLists()`, nie z `CHECKLIST`/`QUESTIONS`.
- Okno „Moje pytania” (`CustomQuestionsDialog`), sekcja „Własne punkty” (`CustomChecklistForm`).
- Import plików (PDF, tekst) do Nauki — poza zakresem.

### Gdzie jest (ten fragment)

- Nagłówek i zakładki: `src/components/study/StudyView.tsx` (`MasteryStrip`, `DueTodayChip`, przyciski Statystyki, Kalkulatory, Wysokości), `src/lib/study/tab.ts`.
- Tablica i lista: `src/components/study/StudyBoard.tsx` (`TopicCard`, `StudyBoard`, `ToggleGroup` kolumny), `src/components/study/StudyChecklist.tsx`, `src/lib/study/store.ts` (`moveTopic`, `practiceByTopic`, `resetChecklist`, `restoreChecklist`), `src/lib/study/content.ts` (`MODULES`, `TOPICS`, `CHECKLIST`, `QUESTIONS`), `src/lib/study/toNote.ts`.
- Quiz i powtórki: `src/components/study/QuizPanel.tsx`, `src/lib/study/srs.ts` (`ReviewCard`, `reviewCard`, `dueIds`, `cleanCard`), `src/lib/study/yStudy.ts` (`studyReview`, `recordRound`).
- Statystyki: `src/components/study/StudyStats.tsx`, `src/lib/study/stats.ts`, `src/lib/study/experience.ts`.
- Dziennik — elementy: `src/components/study/JournalEntrySheet.tsx`, `src/components/study/useJournalPhotoEdits.ts`, `src/lib/study/spokenEntryApply.ts`, `StudyJournal.tsx`, `src/components/study/PressureTestFields.tsx`, `src/components/study/FittingsFields.tsx`, `src/components/study/HeightsSheet.tsx`, `src/components/study/CustomChecklistForm.tsx`, `src/components/study/CustomQuestionsDialog.tsx`.
- **Dziennik — podział arkusza (P6.1, 2026-10-27).** Z `JournalEntrySheet.tsx` (946 → 850 linii) wyciągnięte: dyktowanie (`src/lib/study/spokenEntryApply.ts`, `applySpokenEntry` — budowa, rodzaj, kształtki, etap i braki z wypowiedzi, reszta do tekstu; zależności przekazywane jawnie w `SpokenEntryDeps`) oraz zdjęcia (`src/components/study/useJournalPhotoEdits.ts` — `saveCaption`, rysunek `openDrawing`/`saveDrawing`, `photoSaveFailed`). Pola próby i kształtek zostały w osobnych komponentach `PressureTestFields` i `FittingsFields`. Testy: `src/components/study/*.test.tsx` (w tym `JournalEntrySheet.test.tsx`), `src/lib/study` — bez osobnego testu `applySpokenEntry`.
- **Oś dziennika: `content-visibility` (P6.4).** Sekcje dni (`[data-journal-day]` w `StudyJournal.tsx`) mają w `index.css` `content-visibility: auto` i `contain-intrinsic-block-size: auto 320px`, więc dni poza ekranem nie są układane ani malowane. Zdjęcia w protokole są miniaturami — patrz „Protokół: miniatury zdjęć (P6.4)” niżej.
- **Grafik — podział widoku (G3.2, 2026-10-27).** `ShiftsView.tsx` wydziela komponenty: `TransferChooser.tsx` (wybór przenieś/skopiuj/zamień po upuszczeniu, typ `DropChoice`), `ShiftExportControls.tsx` (`ShiftExportMenu` na telefonie, `ShiftExportToolbar` na komputerze, `IMAGE_THEME_LABEL`), `NoShiftTypes.tsx` (stan bez rodzajów zmian: „Dodaj” i „Przywróć startowe”). Okres rozliczeniowy `settlementPeriod` jest w `src/lib/shifts/settlement.ts` i re-eksportowany z `summary.ts`, więc importy się nie zmieniły. Przenoszenie, zamiana, kopiowanie i schowek wpisów są w hooku `src/components/shifts/useShiftTransfer.ts` (`useShiftTransfer(setAsking)` zwraca `clip`, `clearClip`, `transfer`, `actions` dla siatki i `onDrop`). Pytanie o tryb (przenieś/skopiuj/zamień) otwiera `setAsking` w `ShiftsView`. Obsługa `onDay` (pędzel) jest w `useShiftPaint.ts`. Testy: `src/components/shifts` i `src/lib/shifts` (233 testy zielone). Pusty stan miesiąca i tygodnia (G2.2: „Nałóż/Przedłuż cykl”, „Szablon tygodnia”, „Skopiuj poprzedni miesiąc”) jest w `EmptyShifts.tsx` (2026-11-01; sam liczy, czy okres jest pusty, i nic nie renderuje, gdy nie jest). `ShiftsView.tsx` ma ~595 linii; dalszy podział (stan dialogów, eksporty) nie jest pilny. E2e: `e2e/shifts.spec.ts`.
- Biblioteki: `src/lib/study/photoCaption.ts`, `src/lib/study/pressureTest.ts`, `src/lib/study/fittings.ts`, `src/lib/study/custom.ts`, `src/lib/study/customActions.ts`, `src/lib/study/calc.ts`.
- Raport (podpis i protokół): `src/components/study/JournalReport.tsx`.

### Jak działa i dlaczego (ten fragment)

- **Dane w Yjs, ustawienia na urządzeniu.** Wszystkie wpisy, karty powtórek, własne pytania i punkty są w dokumencie notatek (synchronizacja i kopia). Zakładka i preferencje widoku są lokalne: telefon i komputer służą do czego innego.
- **Jeden klucz na pozycję** (wpis, kartę, własne pytanie, pozycję listy): dwa telefony dopisujące różne rzeczy scalają się bez strat. To samo pole — ostatni zapis wygrywa.
- **Pola zamiast nowych rodzajów** (protokół, kształtki): starsza wersja pomija nieznane pole, zamiast odrzucać wpis.
- **Podpis w pikselach**: zdjęcie wysłane szefowi lub inwestorowi niesie opis i datę. To dowód „było zrobione przed zakryciem”.
- **Trafność z kart**, nie z rund: karta zna każde pytanie z osobna, więc da się ją zsumować per temat.
- **Materiał statyczny, własne wpisy w Yjs**: materiał G-HEAT nie zmienia się; własne wpisy mają id z prefiksem `c-`, żeby nie kolidowały.

### Ograniczenia i pułapki (ten fragment)

- Starsza wersja aplikacji nie pokaże protokołu, kształtek ani własnych pytań; edytując wpis, zgubi pola. Własne wpisy są dla niej niewidoczne, ale nic nie psują.
- Pytania i punkty własne muszą mieć cztery różne odpowiedzi (lub unikalną treść punktu); duplikaty odrzuca `cleanCustom`.
- Pieczątka „Umiem” pojawia się tylko przy pełnym module.
- Trafność obejmuje odpowiedzi od wdrożenia powtórek; starsze rundy znały tylko wynik całej rundy.
- Testy e2e z 390 px muszą ustawić rozmiar okna przed wejściem na `/praca`, inaczej startuje Quiz.
- Objaśnienie odpowiedzi w quizie może schodzić pod przyklejony pasek — „Dalej” jest zawsze pod kciukiem.

### Testy (ten fragment)

- Jednostkowe: `src/lib/study/srs.test.ts`, `stats.test.ts`, `experience.test.ts`, `tab.test.ts`, `photoCaption.test.ts`, `pressureTest.test.ts`, `fittings.test.ts`, `custom.test.ts`, `customStore.test.ts`, `calc.test.ts` (6), `study.test.ts`, `yStudy.test.ts` (własne wpisy w Yjs, powtórki, kopia, `mergeIn` nie cofa nowszej karty).
- E2E: `study.spec.ts` (tablica, „Ćwicz”, „Do notatki”, zakładki, powtórki z przestawionym zegarem, statystyki, karta doświadczenia, quiz pod kciuk, raport przez „Więcej”), `journal-photos.spec.ts`, `journal-pressure-test.spec.ts`, `journal-fittings.spec.ts`, `study-custom.spec.ts`, `calculators.spec.ts` (regresja `study.spec.ts` 29/29), `resilience.spec.ts`, `a11y.spec.ts`, `skins.spec.ts`, `touch-targets.spec.ts`.

### Commity (ten fragment)

- `b610ff6` (2026-10-15) — nazwa „Praca”.
- `7f780d9` (2026-10-16) — pasek opanowania. `4c951fa` (2026-10-15) — karty tematów (N1).
- `78a4538` (2026-10-15) — zapamiętana zakładka. `82b7366` (2026-10-15) — powtórki „Na dziś”.
- `95f9c65` (2026-10-15) — problemy z budowy a nauka. `b87ef5b` (2026-10-15) — tablica i lista na telefonie.
- `94e16fc` (2026-10-15) — statystyki. `16cc7e5` (2026-10-16) — karta doświadczenia.
- `b61aba1` (2026-10-15) — kolory z motywu (P1). `5dc3359` (2026-10-15) — zwinięty nagłówek (P2).
- `8abb8f4` (2026-10-15) — quiz pod kciuk (P3). `bd14a71` (2026-10-15) — zdjęcia przed zakryciem (P4).
- `dcb1d66` (2026-10-15) — protokół szczelności (P5a). `e9355ca` (2026-10-15) — raport (P5b).
- `feb318e` (2026-10-15) — kształtki. `8725703` (2026-10-16) — własne pytania i punkty (N5).
- `7740d29` (2026-10-16) — kalkulatory (`c2c112b` — skrócenie opisu rury).

## Nauka — pytania z dokumentacji KAN-therm (2026-12-11, 2026-12-12)

- **Co robi.** Quiz, egzamin, powtórki i karta „Dziś” biorą 30 wbudowanych pytań z dokumentacji producenta na kan-therm.com/pl: ultraLINE (15), ultraPRESS (10) i PP (5). Zastąpiły 29 pytań z materiałów PDF G-HEAT, usuniętych 2026-12-11 na prośbę właściciela. Do tego 3 pytania obliczeniowe (`calcQuestions.ts`) i własne („Moje pytania”). Tematy, lista kontrolna i tabela wysokości (z materiałów G-HEAT) zostają — decyzja właściciela 2026-12-12; w napisach (opis Nauki, ściąga wysokości, kalkulatory, punkty na budowie, notatka z tematu) nie ma nazwy „G-HEAT” ani „standard firmy”: to wysokości startowe, które użytkownik poprawia według projektu (2026-12-26).
- **Gdzie jest.** `src/lib/study/content.ts` (`QUESTIONS`, stałe `UL`/`UP`/`PP` z adresami stron źródłowych); pula quizu w `studyLists` (`studyProjection.ts`) bez zmian w kodzie.
- **Jak działa.** Pytania przypisane do istniejących tematów (najwięcej: „System UltraLine” 9, „Łączenie” 9, „Narzędzia” 5), więc tablica, egzamin i powtórki działają bez zmian. Id mają prefiks `kt-` — postęp dawnych pytań G-HEAT (`q-…`: powtórki FSRS w `studyReview`, błędy w `studyMissed`) zostaje w dokumencie Yjs, ale projekcja filtruje go do istniejących id, więc nie wraca; bez migracji i bez zmiany kształtu danych. Każde wyjaśnienie kończy się „Źródło: kan-therm.com/pl/system/…”. Podpowiedź „Mało pytań w tym temacie” stoi przy 1–2 pytaniach, przy zerze karta milczy.
- **Ograniczenia i pułapki.** Publiczne strony KAN-therm nie podają ciśnień i czasów próby, współczynników wydłużenia ani rozstawu podpór (są w poradnikach dla zalogowanych) — tych pytań nie ma. Systemu Push nie ma już na polskiej stronie. W tabeli profili ultraPRESS część wierszy miała scalone komórki; pytanie o 50 mm opiera się na wierszu jednoznacznym (TH, kalibracja i fazowanie). Tematy kanalizacji (piony, spadki, uszczelki, napowietrzanie, próba na zalanie) i „Dokumentacja” nie mają pytań wbudowanych.
- **Testy.** `src/lib/study/study.test.ts` — strażnik: 30 pytań `kt-…`, 4 różne opcje, źródło w wyjaśnieniu; logika losowania na własnej puli testowej. E2E quizu nadal wczytują dawną pulę jako pytania własne (`importQuizQuestions`, `e2e/fixtures/quiz-questions.md`); `study`, `exam`, `today-study`, `command-palette-study` — 44/44.
- **Commit.** zob. historię `src/lib/study/content.ts` (2026-12-12).

## Praca → Dziennik budowy — stan aktualny (wpisy, problemy, karty budów, raporty, przypomnienia)

Dziennik instalatora wod-kan: co zrobione, jakie problemy, zdjęcia, na której budowie, połączone z tematami materiału do nauki (zakładka Dziennik w `/praca`, `src/components/study/StudyJournal.tsx`). Opis obejmuje wszystkie etapy od 2026-10-15 do 2026-10-20.

### Dane i synchronizacja

- **Gdzie.** `src/lib/study/yStudy.ts` (`createYStudy(doc)`, `JournalEntry`, `StudyState`, `StudyDump`, `cleanEntryParts`, `cleanEntry`, `cleanDump`, `dumpFromLegacy`, `stateFromDump`, `journalRefsIn`); `src/lib/study/data.ts` (jedyna instancja na `yjsStore.doc`, `studyDevice()`, `useStudyReady`); `src/lib/study/store.ts` (fasada dla widoków: `useStudy`, `sanitizeStudy`, akcje wpisów, budów i list); `src/lib/study/keys.ts` (klucze localStorage).
- **Mapy Yjs** w dokumencie notatek: `studyJournal` (id → wpis), `studySites` (id → karta budowy), `studyBoard`, `studyChecked`, `studyMissed`, `studyDays`, `studyRounds` (per urządzenie), `studyMeta` (`site` — bieżąca budowa arkusza; `boss`, `waGroup`), `studyMigrations`, `studySiteItems` (pozycje list karty budowy).
- **Wpis jako mapa pól (D5, 2026-10-20).** Wpis to `Y.Map` z kluczem na każde pole. Edycja różnych pól tego samego wpisu na dwóch telefonach scala się; to samo pole — ostatni zapis wygrywa. `writeEntry` zapisuje tylko zmienione pola i usuwa te, których już nie ma; `readEntry` i `journalFields` (`src/lib/study/journalFields.ts`) czytają obie postacie. Stare wpisy (zwykły obiekt) są czytane bez zmian i zamieniane na mapę przy pierwszej edycji. `dump()` i kopia zawierają wpis jako zwykły obiekt, więc format kopii się nie zmienił. Commit `4167846`.
- **Zgodność.** Starsze wersje aplikacji nie czytają wpisów zapisanych jako mapa pól (`cleanEntry` odrzuca `Y.Map`). Dopóki wszystkie urządzenia nie mają tej wersji, nowe lub edytowane wpisy są na nich niewidoczne.
- **Listy karty budowy** (etapy, braki, zamówienia, godziny, dokumenty, zgłoszenia serwisowe) są w osobnych kluczach `budowa␁rodzaj␁id` (`siteItems.ts`, bez importu `yjs`). Zapis porównuje bazę (`base`, lista z ekranu) z nową listą: usuwa tylko pozycje z bazy i zapisuje zmienione, więc pozycje dopisane na drugim telefonie zostają. Znacznik `budowa␁meta␁rodzaj` odróżnia pustą listę od „jeszcze niezapisanej”. Pozycje, których nie da się oczyścić (`clean*`), są pomijane. Commit `395c311` (wprowadzenie kluczy), `304bbe8` (porządek i odporność).
- **Migracja.** Dawny zapis `kaczy.study.v1` z localStorage przenoszony raz na urządzenie (`mergeIn` + znacznik w `studyMigrations`, w tej samej transakcji). Stary klucz zostaje jako kopia. Zdjęcia ze starego zapisu są widoczne dla odśmiecania.
- **Kopia zapasowa.** Sekcja `study` (`StudyDump`, z kartami budów i listami) oraz Nauka w dawnym kształcie w `settings` dla starszych wersji. Przy przywracaniu osobny przełącznik „Nauka i dziennik z budowy”; `replaceAll` zastępuje dane, `mergeIn` scala. Wpisy odrzucone przy czyszczeniu są liczone i pokazywane w oknie przywracania (`studyDropped`).
- **Granice.** `yStudy.ts` nie importuje materiału (`content.ts`), bo jest w głównej paczce. Przynależność do materiału sprawdza `store.ts`. Wpis: `id`, `at` (ms), `kind` (`ok` | `problem` | `note`), `topic`, `text`, `site` (kopia nazwy), `siteId?`, `checked`, `images`, `recordings?`, `resolved?`, `solution?`, `test?`, `fittings?`, `stage?`, `geo?`. Tekst do 2000 znaków, do 5 zdjęć (`JOURNAL_MAX_IMAGES`), do 3 nagrań, nazwa budowy do 120 znaków.

### Wpis i arkusz

- **Arkusz wpisu** (`JournalEntrySheet.tsx`, od dołu na telefonie): rodzaj (trzy duże przyciski), budowa, kiedy, tekst, zdjęcia, nagrania, temat z listą kontrolną, pola protokołu i kształtek. Ten sam arkusz tworzy i poprawia wpis (z „Cofnij” przy usunięciu). Stan w `entrySheet.ts`, szkic nowego wpisu w `draft.ts` (localStorage `kaczy.study.draft.v1`; przeżywa zmianę zakładki i odświeżenie). Edycja ma osobny formularz w pamięci — poprawka starego wpisu nie rusza szkicu. Przycisk w nagłówku dziennika pokazuje „Dokończ wpis”, gdy szkic ma treść: tekst, zdjęcie, nagranie, odhaczony punkt, próbę albo kształtki (`draftHasContent` w `draft.ts`; wcześniej tylko tekst, zdjęcia i punkty).
- **Budowa z kontekstu** (1.1 planu 2026-10-24): „+ Wpis” przy filtrze budowy otwiera arkusz z tą budową (`contextSiteName` w `journalView.ts` zamienia id z `JournalFilter.site` na nazwę; filtr „Bez budowy” daje wpis bez budowy; „Wszystkie budowy” zostawia bieżącą). „Dokończ wpis” (szkic z treścią) budowy nie zmienia. Karta budowy ma na górze rzędu akcji „+ Wpis tutaj” (`onNewEntry`): zapisuje niezapisane pola karty, zamyka ją i otwiera arkusz z tą budową — także przy szkicu, bo wybór jest jawny. Budowa trafia do `setSite`, jak przy wyborze w arkuszu. Testy: `journalView.test.ts`, `e2e/journal-context-site.spec.ts`.
- **Wejścia:** „+ Wpis” w nagłówku dziennika, „+ Wpis tutaj” w karcie budowy, „+” w dolnym pasku, skrót PWA „Wpis z budowy” (`/praca?wpis=1`), „Wpis z budowy” z karty tematu, skrót „Wpis głosowy” (`/praca?wpis=1&glos=1`, `requestVoiceOnOpen` — dyktowanie startuje od razu; bez zgody zapisanej na urządzeniu pokazuje się pytanie o zgodę).
- **Budowa.** Pigułki: przy pustej budowie 3 ostatnie, przy wpisywaniu do 6 pasujących (`suggestSites`, bez polskich znaków). Archiwalne się nie podpowiadają. Pigułka nie zabiera fokusu z pola. Nazwa budowy musi być unikalna (bez ogonków i wielkości liter).
  - **Zapis przy zatwierdzeniu** (5.2 planu 2026-10-24): pole trzyma tekst w stanie komponentu (`siteText`, `pendingSite`), a do dokumentu (`setSite`, nowy wpis) albo formularza edycji (`patchJournalEditForm`) trafia dopiero po opuszczeniu pola, Enterze, wyborze pigułki albo zapisie wpisu (`commitSite` na początku `submit`). Wcześniej każdy klawisz był zapisem w Yjs i przerysowywał cały dział. Zamknięcie arkusza w trakcie pisania: nowy wpis zachowuje wpisaną budowę (jak szkic), poprawka starego wpisu przepada razem z edycją. Pigułki w trakcie pisania filtrują po wpisywanym tekście.
- **Data.** Pigułka „Kiedy” (`datetime-local`, „Teraz”): wpis „za wczoraj” jest możliwy; przyszłość przycinana do chwili zapisu.
- **Podpowiedzi tekstu.** Pusty nowy wpis na budowie pokazuje pigułki „Jak wczoraj” (tekst najnowszego wpisu tej budowy z poprzedniego dnia kalendarzowego) i do 3 ostatnich różnych tekstów. Znikają, gdy pole ma treść. „Jak wczoraj” kopiuje tylko tekst, nie rodzaj ani temat.
- **Pusty wpis** (bez tekstu, punktów, zdjęć, nagrań, protokołu i kształtek) się nie zapisuje. Wpis z samym etapem, próbą albo kształtkami jest poprawny.
- **Nagłówek wpisu bez tekstu** (`entryHeadline` w `src/lib/study/journalView.ts`): kolejno „Próba szczelności”, „Kształtki”, „Sprawdzone punkty listy”, „Nagranie”, „Zdjęcie”, „Wpis”. Jedna funkcja dla osi dziennika (`StudyJournal.tsx`), okna raportu (`JournalReport.tsx`) i tekstu raportu (`report.ts`, WhatsApp, wydruk) — wcześniej raport pisał „Sprawdzone punkty listy” przy każdym wpisie bez tekstu (Etap 0.3 planu 2026-10-24). Testy: `journalView.test.ts`, `report.test.ts`.
- **Zdjęcia.** `prepareImage` → `imageStore`; w trakcie obróbki kafelek z kółkiem i zablokowany zapis. Limit liczony z góry. Podpis wtopiony w piksele (dolny pasek, data = moment wpisu, `photoCaption.ts`). Galeria w dzienniku ze strzałkami i ←/→. Podpisu nie da się zdjąć — usuń i dodaj ponownie. Rysowanie po zdjęciu (`DrawingCanvas`, warstwa kresek nad tłem, zapis podmienia zdjęcie we wpisie, do 1600 px, JPEG 0,9); kreski nie da się edytować osobno, ale oryginał zostaje i „Cofnij rysunek” go przywraca (H0.1, sekcja niżej).
- **Nagrania głosowe** (U8): przycisk „Nagraj”, do 3 min, do 3 nagrań, osobny załącznik audio (`recordings`), nie zdjęcie. Przeglądarka nagrywa w `audio/webm`, `audio/ogg` lub `audio/mp4`. Nagranie nie jest transkrybowane. W raporcie linia wpisu podaje liczbę nagrań („2 nagrania”), a paczka ZIP budowy ma pliki w `nagrania/` (1.10 planu 2026-10-24). Długości nagrania aplikacja nie zapisuje (`Attachment` ma tylko nazwę, rozmiar i typ), więc raport jej nie podaje — dopisanie pola to zmiana formatu w Yjs, odłożona do Etapu 6. Nagrywanie nie jest testowane e2e (brak fake mikrofonu).
- **Dyktowanie** (`useDictation`, Web Speech `pl-PL`, zgoda przy pierwszym użyciu). Dopisuje zdanie na końcu tekstu. Cały wpis jedną wypowiedzią (`parseSpokenEntry`, `spokenEntry.ts`): budowa tylko na początku (pełna nazwa albo jednoznaczne pierwsze słowo przed przecinkiem lub rodzajem), rodzaj tylko jako pierwsze słowo po budowie, kształtki z liczbą za nazwą. Dymek mówi, co rozpoznano. Mikrofon przy „Dyktuj kształtki” (`spokenFittings.ts`) sumuje sztuki tej samej nazwy. Rury mają własne „Dyktuj” obok pigułek (B2.7 planu końcowego, 2026-12-17, `spokenPipes.ts`: `parseSpokenPipes`, `mergePipes`): „pex 16 dwadzieścia cztery metry, rura 20 dwanaście i pół metra, 110 trzy metry” — metry ze słowem „metr…”/„m” albo ostatnia z dwóch liczb, „i pół” to 0,5 m, „24,5” i „przecinek” to ułamek, sama średnica daje „Rura 16”, znana nazwa z historii (ta sama średnica i słowo) przyjmuje jej pisownię, ta sama rura sumuje metry. Braki dyktowane z treści („Lipowa, brakuje kleju…”) trafiają do karty budowy, nie do treści wpisu. „Etap … zrobiony” odhacza etap w karcie. Web Speech w Chrome idzie do usługi Google; bez internetu nie działa. Nie testowane z prawdziwym mikrofonem.
- **Tu jestem** (M2.1): przycisk w arkuszu zapisuje lokalizację wpisu tylko po stuknięciu, z dokładnością („Tu (±12 m)”, link do map, ×). Gdy w promieniu 300 m jest budowa z zapisaną lokalizacją — „Budowa obok”. Współrzędne zaokrąglone do ~1 m (`geo.ts`). Lokalizacja trafia do raportu jako link „Mapa (±12 m)” (M2.2); raport nie ma przełącznika „bez lokalizacji”.
- **Etap przy wpisie.** Pigułki „Zrobione” z trzema następnymi niezrobionymi etapami (stuknięcie odhacza etap z dymkiem „Cofnij”). Odhaczony z wpisu etap przypina się do wpisu (pasek „Etap: …”, ✕). Przypięty etap widać na osi dziennika jako pigułkę „Etap: …” przy rodzaju wpisu (`JournalItem`, prop `stage`), a w raporcie jako „etap: …” w linii wpisu i w oknie raportu (`ReportEntry.stage`; 1.9 planu 2026-10-24). Nazwę daje `stageName` (`stages.ts`) z karty budowy — w raporcie wszystkich budów z `sites` (karty mają teraz też `stages`), bez własnej listy z domyślnej; etap usunięty z karty nie jest pokazywany. Testy: `report.test.ts`, `stages.test.ts`. Zapisany wpis przypina się do etapu w edycji polem „Zdjęcia do protokołu przy etapie”; stan etapu w karcie się wtedy nie zmienia.
- **Pola protokołu i kształtek** (pola wpisu, nie nowe rodzaje — starsza wersja je pomija, a nie odrzuca wpisu):
  - **Próba szczelności** (tematy „Płukanie i próba szczelności”, „Próba kanalizacji na zalanie”): czym (Powietrze / Woda / Zalanie), ciśnienie [bar], czas [min], spadek [bar], wynik (Szczelna / Nieszczelna). Start: woda 6 bar; powietrzem najwyżej 3 bar, wyżej ostrzeżenie (`AIR_TEST_MAX_BAR`, źródło: protokół KAN-therm 2023); kanalizacja — zalanie bez ciśnienia (`pressureTest.ts`, `PressureTestFields.tsx`). Linia „Próba szczelności (woda, 9 bar, 30 min, spadek 0,1 bar): szczelna” w wpisie, raporcie i wiadomości.
  - **Kształtki** („Dodaj kształtki”, `fittings.ts`): „nazwa + sztuki”, podpowiedzi z poprzednich wpisów, pigułki najczęstszych. Ta sama nazwa w różnej pisowni sumuje się (`fittingKey`). Do 20 pozycji, nazwa do 40 znaków. Bez metrów rury.
- **Tematy.** Temat wpisu z kolumny „Umiem” cofa temat do „W trakcie” (także przy edycji wpisu na problem lub zmianie tematu problemu). Chip tematu we wpisie filtruje dziennik po temacie.

### Problemy

- **Otwarte i rozwiązane.** Problem zostaje otwarty, dopóki nie oznaczysz go jako rozwiązanego (`resolved` = moment, ms). Licznik „Otwarte problemy: N” w nagłówku filtruje do nich. Przyciski „Oznacz jako rozwiązany” / „Otwórz ponownie”. Rozwiązanie przechodzi na drugi telefon.
- **„Jak rozwiązane?”** Po oznaczeniu pod problemem pole opisu rozwiązania (do 500 znaków, `solution`). „Pomiń” zamyka pole, a przycisk „Jak rozwiązane?” zostaje. Opis jest pod wpisem („Rozwiązanie: …”), w raporcie (linia pod problemem), w szukaniu dziennika i na tablicy przy temacie („Moje rozwiązania (N)”). Ponowne otwarcie zostawia opis; zmiana rodzaju na inny niż problem go usuwa. Opisu nie dyktuje się osobnym mikrofonem.
- **Przypomnienie o problemie.** Otwarty problem starszy niż 3 dni (od chwili wpisu, nie od rozwiązania) pojawia się w pasku „Przypomnienia” nad listą.
- **Zrobione (`16b20dd`):** rozwiązany problem zamienia się w szkic własnego pytania quizu.

### Oś czasu i filtry

- Wpisy pogrupowane dzień → budowa, z przyklejonym nagłówkiem dnia (`journalView.ts`: `filterJournal`, `groupJournal`, `splitRecent`, `suggestSites`). Bez filtra ostatnie 30 dni (`RECENT_DAYS`), reszta za „Pokaż starsze”. Przycisk dokłada po 50 starszych wpisów (`OLDER_STEP`, `splitRecent(entries, now, extra)`), od najnowszych, w górę do pełnego dnia — dzień na osi nie urywa się, a licznik w nagłówku dnia się zgadza; licznik na przycisku pokazuje resztę. Wcześniej jedno kliknięcie pokazywało cały dziennik naraz. Filtr dalej pokazuje wszystkie trafienia.
- **Wyniki filtra porcjami:** 100 najnowszych (`RESULTS_FIRST`, w górę do pełnego dnia), dalej „Pokaż starsze” po 50; podpis podaje wszystkie trafienia. Szukanie używa `useDeferredValue`. Dzień z kalendarza budowy spoza porcji jest dorysowywany przed przewinięciem (`resultsUpToDay`). Godziny dni liczą się z jednego grupowania dziennika (`entriesByDay` w `siteHours.ts`). Testy: `StudyJournal.test.tsx`, `journalView.test.ts`, `siteHours.test.ts`.
- Szukanie bez polskich znaków: każde słowo musi wystąpić w tekście, budowie, temacie, rodzaju lub rozwiązaniu. Filtry: rodzaju, budowy (`JournalFilter.site` = id budowy, `""` = bez budowy), tematu. Każdy filtr przeszukuje cały dziennik.
- Budowy w filtrze od ostatnio używanej; archiwalne za „Archiwum (n)”, chyba że wybrane. Nagłówek budowy w grupie to przycisk do karty.
- Wygląd wpisu: linijka w zeszycie — godzina na marginesie (`grid-cols-[3.25rem_minmax(0,1fr)]`), przerywany podział między wpisami. Ikona problemu i szary znacznik rozwiązanego.
- Godziny na budowach (H2): zegar w nagłówku **każdego** dnia (1.5 planu 2026-10-24) otwiera okno „Godziny na budowach”. Przy jednej budowie bez wpisanych godzin pokazuje sumę dnia („10 h”) albo sam zegar, przy kilku budowach „a + b h” albo „podziel godziny”. Godziny przy nazwie budowy na osi — tylko przy kilku budowach lub wpisanych godzinach. W oknie „+ Budowa bez wpisu tego dnia” (lista budów bez archiwum) dokłada budowę, na której był ktoś bez wpisu; taka budowa bez liczby to 0, nie zabiera reszty dnia i nic nie zapisuje. Z karty budowy „Wpisz godziny” otwiera to samo okno nad kartą: ta budowa zawsze na liście, pole „Dzień” (domyślnie dziś, najpóźniej dziś), karta zostaje otwarta po zapisie. Okno (`DayHoursDialog.tsx`) ma świeży stan przy każdym otwarciu (`key` z dnia i budowy). Wcześniej okno było tylko przy dniu z wpisami z kilku budów. W oknie pole godzin przy każdej budowie („6”, „6,5”, „6:30”), resztą dnia i „Po równo” (`evenShare`, zaokrąglenie do 5 min). Zasada bez wpisanych godzin: wpisany podział wygrywa; jedyna budowa dnia dostaje cały dzień z Grafiku; kilka budów bez podziału to „nierozdzielone” i nie wchodzi do sumy (wcześniej każda z budów liczyła pełne 10 h). Godziny to lista karty budowy (`hours`, klucz `budowa␁hours␁dzień`), nie zapis w Grafiku. Wpisane godziny mogą przekroczyć dzień z Grafiku — okno ostrzega, nie blokuje (`siteHours.ts`: `dayHours`, `parseHours`, `cleanSiteHours`; `report.ts`: `splitWork`, `workLine`).

### Karta budowy

- **Układ karty** (1.3 planu 2026-10-24, = §9 W1): nagłówek ze statystyką, szybkie akcje, potem „+ Wpis tutaj”, pasek liczników i panele w kolejności Etapy → Braki → Do zamówienia. Niżej zwinięte „Edytuj dane”, dokumenty, serwis i rząd akcji (wpisy, raport, ZIP, protokół, archiwum). Powód: na budowie zmieniają się etapy, braki i zamówienie, a dane wpisuje się raz.
  - **Liczniki** (`SiteTallyBar` w `src/components/study/SiteTallyBar.tsx`, czysta funkcja `siteTally` w `src/lib/study/siteTally.ts`): Etapy „3/7”, Braki = pozycje „Brakuje” (na czerwono, gdy > 0; pod spodem „w drodze N” dla zamówionych), Zamówić = pozycje kształtek od ostatniego zamówienia (`siteOrder`). Stuknięcie przewija kartę do panelu (`scrollIntoView`, bez płynnego przewijania przy `prefers-reduced-motion`). Dostarczone braki się nie liczą.
  - **„Edytuj dane”**: przycisk z `aria-expanded`; zwinięty pokazuje linijkę „adres · inwestor · kier. imię” albo „bez adresu i kontaktów” oraz „niezapisane”, gdy w zwiniętym formularzu czeka zmiana. Każda karta otwiera się zwinięta. Zwinięcie nie kasuje wpisanego tekstu, a zamknięcie okna i przejścia („Pokaż wpisy”, „Raport”, „+ Wpis tutaj”) dalej zapisują niezapisane pola (`persistDirty`).
- **Etap 3, nazwy i tryb budowy (planu Praca 2026-10-24, 3.5, 3.6, §9 P6–P7).** Nagłówek nauki „Nauka” (`StudyView.tsx`); Dziennik bez własnego nagłówka od planu wyglądu 2026-11-01. Na tablicy przycisk „Wpis z budowy” (`StudyBoard.tsx`, aria-label bez zmian). Ostrzeżenie „problem” w arkuszu w `text-warning-ink` (`JournalEntrySheet.tsx`). Link „Mapa” przy wpisie ma 44 px na dotyku (`JournalItem.tsx`). Testy: `e2e/study*.spec.ts`, `e2e/journal-*.spec.ts`, `e2e/touch-targets.spec.ts`. Filtr „Otwarte” jest jeden: chip w pasku filtrów z licznikiem „Otwarte (N)” (`StudyJournal.tsx`); dawna pigułka „Otwarte problemy” nad listą usunięta (3.7). Na osi czasu nierozwiązany problem ma pieczątkę „OTWARTY” (`JournalItem.tsx`, `data-testid="journal-open-stamp"`; test w `study.spec.ts`).
- **Praca w palecie poleceń (2.5 planu Praca 2026-10-24).** `CommandPalette.tsx`: przy wpisanym tekście grupy „Budowy” (karta budowy, `siteCardUrl`) i „Wpisy w Pracy” (wpis → karta jego budowy), a zawsze grupa „Praca” z „Nowy wpis w Pracy” (`/praca?wpis=1`) i „Raport dnia” (`/praca?raport=dzis`). Dopasowanie bez polskich znaków (`foldName`), po 6 wyników. Test: `e2e/command-palette-study.spec.ts`.
- **Karta „Przed wejściem” na Dziś (2.4 planu Praca 2026-10-24).** `TodaySiteCard` (`src/components/review/TodaySiteCard.tsx`) pokazuje na Dziś `EntryCheckCard` z `EntryCheck.tsx` (budowa z dzisiejszym wpisem, potem bieżąca, Nawiguj, Zadzwoń, „Wpis tutaj”). „Wpis tutaj” ustawia budowę (`setSite`) i przechodzi na `/praca?wpis=1`, gdzie arkusz wpisu już się otwiera. Karta jest leniwa, a w `Index.tsx` tylko w widoku Dziś (nie w Przypomnieniach). Test: `e2e/today-site-card.spec.ts`; `e2e/study-delivery.spec.ts` czeka na sekcję Dziś do 15 s.
- **Godziny na budowach w CSV (2.6 planu Praca 2026-10-24).** Przycisk „Godziny na budowach (.csv)” w Grafiku (menu „Eksport” i pasek). `buildSiteTimesheetCsv` (`src/lib/study/siteTimesheet.ts`) dzieli godziny dnia z Grafiku między budowy zasadą z `dayHours` (`siteHours.ts`), koszt = godziny × `hourlyRate`. Wiersze dzień–budowa, potem podsumowanie per budowa, „Bez budowy” i „Bez podziału”. `cell` (escapowanie CSV) wyeksportowany z `src/lib/shifts/timesheet.ts`. Testy: `src/lib/study/siteTimesheet.test.ts`; e2e `study.spec.ts` (selektor „Raport” dokładny).
- **Dziś zmiana bez wpisu (2.3 planu Praca 2026-10-24).** Wieczorem (godzina z `eveningTime`, tak jak przypomnienie o jutrze) push pyta o dzisiejszą zmianę z Grafiku (`kind: "work"`, nie urlop), gdy nie ma wpisu w dzienniku albo żadna budowa nie ma godzin na dziś (`card.hours`). Tytuł zależy od tego, czego brakuje. Klucz `pushKey.shiftCheck` (`z:<dzień>`). Lista jest liczona przy każdej zmianie danych, więc wpis albo godziny zdejmują przypomnienie. Testy: `src/lib/push/schedule.test.ts` (grupa „2.3”).
- **Dostawa dziś (2.2 planu Praca 2026-10-24).** Braki „Zamówione” z datą dostawy na dziś tworzą przypomnienie `delivery-today` (`lib/study/reminders.ts`). Na Dziś jest z tego wiersz „Dostawa dziś: <budowa>” (`lib/study/dueRows.ts`, kind `delivery`), a baner w dzienniku ma swój tekst (`StudyJournal.tsx`, `ReminderRow`). Push: rano tego dnia o 7:00 (`lib/push/schedule.ts`, klucz `pushKey.delivery`), wskazuje kartę budowy (`siteCardUrl`). Spóźnienie (`late-order`) działa jak dotąd, po końcu dnia dostawy. Testy: `reminders.test.ts`, `dueRows.test.ts`, `push/schedule.test.ts`, `e2e/study-delivery.spec.ts` (braki dodawane przez kartę, bo budowy są w Yjs).
- **Link do karty budowy (2.1 planu Praca 2026-10-24).** Adres `/praca?budowa=<id>` otwiera kartę tej budowy. Wiersze „Dziś” z budową są przyciskami (`StudyDueRows.tsx`, `onOpenStudy(siteId)`), a `Index.tsx` przekazuje id do `go("study", { site })` (`useViewRoute.ts` dopisuje parametr). Push dla serwisu i dostawy wskazuje `siteCardUrl(siteId)` (`lib/push/schedule.ts`). Odczyt i zdejmowanie parametru w jednym miejscu: `src/lib/study/siteLink.ts` (`readSiteParam`, `takeSiteParam`, `siteCardUrl`). `StudyJournal` zdejmuje parametr dopiero, gdy budowa istnieje; nieznana budowa zostawia zwykły dziennik. Testy: `src/lib/study/siteLink.test.ts`, `e2e/site-deeplink.spec.ts`, `src/lib/study/service.test.ts` (adresy push).
- **Odbiorcy raportu w karcie** (1.11 planu 2026-10-24, = 3.8): zwijany wiersz „Odbiorcy raportu” między kartą a danymi — linijka pokazuje szefa i grupę albo „nie ustawieni”, po rozwinięciu to samo okno co w raporcie (`RecipientsForm.tsx`, wydzielone z `JournalReport.tsx`). Zapis idzie do danych Pracy (`saveBoss`, `saveGroup`), więc zmiana w karcie działa też w raporcie. Każda karta otwiera się zwinięta. Testy: `e2e/site-card-mobile.spec.ts` przechodzą po zmianie (układ bez przewijania w bok); Testy: `e2e/site-recipients.spec.ts` (rozwinięcie, walidacja numeru, zapis, zwinięcie z linijką „Marek · „Brygada Lipowa””, przeżycie odświeżenia) oraz `e2e/report-whatsapp.spec.ts` (ten sam formularz w raporcie). Do sprawdzenia nadal na telefonie.
- **Suma godzin** (1.4 planu 2026-10-24): pod statystyką karty linijka „42 h łącznie · 12 h w tym miesiącu”, a przy dniach z kilkoma budowami bez podziału „· N dni do podziału” (na żółto). Liczy `siteMinutesInRange` w `siteHours.ts`: suma `siteMinutesOn` po dniach, w których budowa ma wpis albo wpisane godziny, według tych samych zasad co okno „Godziny na budowach” (wpisany podział wygrywa, jedyna budowa dnia dostaje dzień z Grafiku, nierozdzielone = 0). Tylko do dziś, bo Grafik ma zmiany zaplanowane naprzód; po północy liczy się od nowa (`useDayClock`). Dziennik grupowany raz po dniach. Linijka znika, gdy budowa nie ma ani godzin, ani dni do podziału. Testy: `siteHours.test.ts`, `e2e/site-hours.spec.ts`.
- **Dane.** Nazwa, adres, inwestor (`SiteCardDialog.tsx`, `SiteCard` w `sites.ts`, `cleanSite`). Archiwum (`archived` = moment) chowa budowę z pigułek i filtra; wpisy zostają na osi.
- **Rozwiązywanie nazwy** (`resolveSite`): nazwa z arkusza → istniejąca budowa (porównanie `foldName`) albo nowa karta. Budowa sprzed kart dostaje id `siteKey(nazwa)` (deterministyczny skrót FNV-1a, `siteKey.ts`), liczony przy odczycie, więc urządzenia nie tworzą dwóch kart. Zmiana nazwy aktualizuje projekcję wpisów i bieżącą budowę arkusza (`studyMeta.site`).
- **Kontakt i dojazd** (`contact.ts`): pola „Telefon inwestora”, „Kierownik budowy”, „Telefon kierownika”, „Dostęp do budowy” (np. kod do bramy). Pasek szybkich akcji liczony z zapisanej karty: Nawiguj (link Map z trasą, bez klucza API), telefon i SMS do inwestora, telefon do kierownika. Numer czyści `normalizePhone` z `boss.ts`. Pola pominięte w zapisie zostają bez zmian; kontakt nie trafia do raportu ani protokołu.
- **Lokalizacja budowy.** „Zapisz jako lokalizację budowy” w arkuszu (budowa z kartą) albo w toaście po zapisie nowej budowy (`setSiteGeo`).
- **Etapy** (`stages.ts`): domyślnie kanalizacja podposadzkowa, rozprowadzenie wody, piony i podejścia, próba szczelności, zakrycie instalacji, biały montaż, odbiór. Odhaczenie zapisuje datę; „Następny:” — pierwszy niezrobiony; własny etap na końcu, usunięcie z „Cofnij”. Nazwy nie zmieniają się, nie przestawiają się (usuń i dodaj). `matchStage` rozpoznaje etap z wypowiedzi bez ogonków; przy niejednoznacznym dopasowaniu nic nie robi. Postęp „etapy 3/7” przy budowie w dzienniku. Pierwsza zmiana zapisuje całą listę w karcie.
- **Braki materiału** (`shortages.ts`): dopisujesz, czego brakuje, z ilością. Status *Brakuje → Zamówione → Dostarczone* (data zmiany). „Brakuje” celowo czerwone (bursztyn motywu jest bliski ostrzeżeniu). „Kopiuj braki” do dostawcy lub szefa, „Wyczyść dostarczone” (z „Cofnij”). Ta sama nazwa dopisana ponownie nie tworzy duplikatu. Data dostawy („dostawa dd.mm”, `due`) — zaległe zamówienie dzwoni po końcu dnia dostawy. Limity: 40 braków, 80 znaków nazwy, 20 zamówień w historii.
- **Do zamówienia** (`order.ts`): suma kształtek zużytych od ostatniego zamówienia (`siteOrder`, `orderText`, `whatsappOrderUrl`) i braki „Brakuje” w jednej wiadomości do hurtowni (`supplierOrderText`: „Braki:” i „Kształtki:”; bez braków — dawny tekst kształtek; braki zamówione i dostarczone się nie powtarzają; 1.7 planu 2026-10-24). Panel pokazuje „+ braki do zamówienia: N”. „Kopiuj listę”, „WhatsApp” (`wa.me` z tekstem; z numerem hurtowni z karty — rozmowa z nią, bez numeru odbiorcę wybiera WhatsApp), „Oznacz jako zamówione” (`markSiteOrdered`: zapisuje `orderedAt` i wpis historii — od tej chwili lista kształtek zaczyna od zera — a braki „Brakuje” przechodzą na „Zamówione” z datą zmiany, `markMissingOrdered`). Toast „Zamówione: kształtki i 2 braki” ma „Cofnij” (`undoSiteOrdered`: poprzednie `orderedAt`, historia i statusy braków, zapis różnicy). Przycisk działa także przy samych brakach bez kształtek. Testy: `order.test.ts`, `study.test.ts` („Oznacz jako zamówione” z brakami i „Cofnij”). Historia „Poprzednie zamówienia”. Liczy tylko kształtki, bez metrów rury. Numer hurtowni w karcie (`supplierPhone`) pojawia się w sekcji zamówień (U7) i jest w kopii. Wpisy starsze niż `orderedAt` są pomijane.
- **Dokumenty i plany** (`siteDocs.ts`, `siteDocsAdd.ts`): zdjęcia (rzut, tablica) i PDF-y (projekt), także kilka naraz; limit 30. Zdjęcia jako miniatury z powiększeniem i „100%”. PDF jako wiersz z „Otwórz” (zapisuje plik i otwiera go aplikacją telefonu, bo aplikacja nie pokazuje PDF-ów u siebie). Obrazy do 2 MB zostają bez zmian. PDF powyżej 2 MB zostaje na telefonie, który go dodał. Ten sam plik drugi raz się nie dubluje.
- **Serwis i gwarancja** (`service.ts`): zgłoszenia po odbiorze z datą, opcjonalnym terminem wizyty (dzień, nie godzina) i „Załatwione” z opisem (`solution`). Załatwione chowają się pod licznikiem; „↺” otwiera ponownie. Pole „Gwarancja do” z liczbą dni (od 30 dni na żółto; po terminie „po gwarancji”). Zgłoszenia działają także przy budowie w archiwum. Zgłoszenie z terminem na dziś lub zaległe trafia do przypomnień nad Dziennikiem. Push idzie tylko rano w dniu wizyty i tylko dla terminu na dziś — zaległe widać w dzienniku, nie w powiadomieniach. Limit 50 zgłoszeń na budowę. Gwarancja jest polem karty (`saveSite`), zgłoszenia są listą.
- **Protokół odbioru dla inwestora** (`handover.ts`, `HandoverPaper.tsx`): jedna kartka do wydruku lub PDF — nazwa, adres, inwestor, okres prac, etapy z datami (☑/☐), próby szczelności z wpisów, uwagi (otwarte problemy; bez nich „Brak uwag”), do 12 zdjęć (jako miniatury 360 px, `handoverThumb.ts`), dwa pola podpisów. Zdjęcia wpisów przypiętych do etapu stoją pod nazwą tego etapu, reszta pod „Pozostałe”. „Tekst protokołu” wysyła ten sam dokument jako tekst bez zdjęć (udostępnianie albo schowek).
- **Zdjęcie jednym stuknięciem (P2.1).** Na osi dziennika (`StudyJournal.tsx`) pływa przycisk aparatu nad dolną nawigacją: `src/components/study/JournalPhotoButton.tsx`. Pokazany na telefonie i tablecie (`md:hidden`, na komputerze jest „Wpis” w nagłówku). Z wybraną budową w filtrach (grupa „Budowa”) stuknięcie otwiera aparat (`capture="environment"`), a zdjęcie od razu staje się osobnym wpisem tej budowy. Bez budowy otwiera zwykły arkusz wpisu. Logika zapisu wspólna z kartą budowy: `src/lib/study/photoEntry.ts` (`addPhotoEntry`). Karta budowy (`SiteCardDialog.tsx`) ma swój przycisk „Zdjęcie” obok „Wpis tutaj” (decyzja B2), bez drugiego pływającego. Nowy wpis nie ustawia etapu: plan mówił o „bieżącym etapie”, ale karta też tego nie robi, więc to świadome odstępstwo. Test: `e2e/journal-photo-button.spec.ts` (bez budowy: arkusz; z budową: chooser i komunikat „Dodano zdjęcie do budowy”). Bez zrzutu wyglądu przycisku na telefonie.
- **Zdjęcia przed zakryciem (P2.2).** Pod etapem „Zakrycie instalacji” w karcie budowy (`SiteStagesPanel.tsx`, wiersz z `data-testid="cover-photos"`) jest licznik „Zdjęcia przed zakryciem: N” i przycisk „Zrób zdjęcia” (`CoverPhotoButton.tsx`). Wiersz znika po odhaczeniu etapu. Ten sam przycisk jest w przypomnieniu „próba przed zakryciem” (`ReminderRow.tsx`, z licznikiem). Zdjęcie idzie przez `addPhotoEntry` (`lib/study/photoEntry.ts`) z etapem `zakrycie` i podpisem „Przed zakryciem”. Licznik to zdjęcia wpisów tej budowy przypięte do etapu albo do punktu (`coverPhotoCount` w `lib/study/coverPhotos.ts`, id etapu i podpis w tym samym pliku). Zdjęcie punktu liczy się, bo licznik widać tylko przed odhaczeniem zakrycia (audyt B15, 2026-12-23). Protokół: każde zdjęcie w grupie etapu ma datę swojego wpisu (`HandoverPhotoGroup.dates` w `handover.ts`, podpis pod miniaturą w `HandoverPaper.tsx`). Komunikaty po zdjęciu są wspólne: `photoEntryToast` w `useJournalPhotoEdits.ts`. Testy: `src/lib/study/coverPhotos.test.ts`, `handover.test.ts` (daty w grupach), `e2e/site-cover-photos.spec.ts` (licznik 0 → 1), `site-card-mobile` i `workday` (selektor wykluczający nowe wejście `cover-photo-input`). Odstępstwo: licznik liczy zdjęcia przypięte do etapu albo punktu, nie sam podpis „Przed zakryciem”, bo zdjęcia dodane przez wpis ze stagem bez podpisu też są przed zakryciem.
- **Protokół: miniatury zdjęć (P6.4).** Na kartce zdjęcia są miniaturami (dłuższy bok 360 px, JPEG 0,85), nie pełnymi plikami z magazynu. `src/lib/study/handoverThumb.ts` (`handoverThumbBlob`, `HANDOVER_THUMB_MAX_SIDE`) zmniejsza zdjęcie tą samą funkcją co przy archiwizacji (`makeThumbnail` w `photoShrink.ts`, wcześniej prywatna `thumbnail`). `HandoverPaper.tsx` (`HandoverPhoto`): ramka `bg-muted` podczas przygotowania; gdy miniatury nie ma (adres danych, zdjęcie już małe, brak zdjęcia na urządzeniu, przeglądarka nie umie), pokazuje oryginał przez `NoteImage`. Oryginał nie jest zmieniany. Osobno: PDF (`handoverPdf.ts`) ma własne zdjęcia i tej zmiany nie dotyka. Ograniczenie: wydruku z dużymi zdjęciami nie sprawdzono na papierze, a e2e nie wie, czy powstała miniatura, bo zdjęcia testowe są małe. Testy: `src/lib/study/handoverThumb.test.ts` (rozmiar, zdjęcie małe, adres danych i nieznany klucz), `e2e/site-handover.spec.ts` (7 testów protokołu zielone).

### Raporty

- **Raport z budowy** (`report.ts`: `buildJournalReport`, `reportBody`, `reportText`, `reportSummary`, `reportWhatsApp`; `JournalReport.tsx`). Dzień albo okres dla jednej budowy lub wszystkich. Zestawienie dni od dwóch dni (godziny z Grafiku, liczba wpisów i problemów), linia protokołu przy wpisie, sekcja „Próby szczelności”, „Kształtki (suma)”, „Do zamówienia”, „Braki materiału”, „Etapy (3/7)” z datami, „Rozwiązanie:” przy problemach, miejsca na podpisy „Wykonawca” i „Odbierający / kierownik”. Okres: Dziś / Wczoraj / 7 dni / Ten miesiąc / Poprzedni miesiąc / Wybierz („Poprzedni miesiąc” = cały zamknięty miesiąc kalendarzowy do rozliczenia, 1.8 planu 2026-10-24; presety i ich rozpoznawanie po zakresie w `src/lib/study/reportPresets.ts`, test `reportPresets.test.ts`). Przy kilku budowach „Wszystkie budowy”.
  - **Godziny w dniach bez wpisu** (Etap 0.1 planu 2026-10-24): raport wszystkich budów dokłada dni pracy z Grafiku, w których nie ma wpisu; raport jednej budowy — dni z godzinami wpisanymi na tej budowie (`hours`), także bez zmiany w Grafiku (etykieta „Godziny na budowie”). Takie dni mają pustą listę wpisów, ale wchodzą do „godziny pracy” i do zestawienia dni. Tylko do dziś (`ReportOptions.today`, domyślnie bieżący dzień), bo Grafik ma zmiany zaplanowane naprzód. Raport jest „pusty” (zablokowane udostępnianie, bez podpisów) dopiero bez żadnego dnia, nie przy 0 wpisów. Wcześniej suma godzin była zaniżona. Testy: `report.test.ts` („godziny w dniach bez wpisu”).
- **Akcje raportu.** Główna: wysłanie szefowi (czat WhatsApp `wa.me` z tekstem; zdjęcia tą drogą nie idą) albo do grupy (systemowe „Udostępnij” z tekstem i zdjęciami do 10; w komputerze tekst do schowka). Odbiorców zapisuje się w `studyMeta` (`boss`, `waGroup`, `boss.ts`), trafiają do synchronizacji i kopii. Pozostałe przez menu „Więcej”: „Kopiuj tekst”, „Do notatki” (te same klucze zdjęć, bez kopiowania bajtów), „Drukuj / PDF” (`PrintRoot`, `html.printing-report`).
- **Dlaczego bez automatycznej wysyłki.** Aplikacja nie ma serwera ani konta firmowego do WhatsApp Cloud API; nieoficjalne klienty łamią regulamin. Wysyłka zostaje jednym stuknięciem użytkownika.
- **Paczka ZIP budowy** (`siteZip.ts`): „Paczka ZIP” w karcie — `raport.md` (ten sam tekst co „Kopiuj”) i zdjęcia w `zdjecia/` (numerowane od najstarszego; zdjęcia „po naprawie” zaraz za zdjęciami swojej usterki, np. `02-po-naprawie.jpg`, D12), nagrania głosowe wpisów w `nagrania/` pod własnymi nazwami (`JournalReport.recordings`, 1.10), dokumenty w `dokumenty/`. Powtórzona nazwa pliku w katalogu dostaje numer („(2)”, `uniqueName`). Toast podaje liczbę nagrań. Brak bajtów na tym urządzeniu pomija pozycję i podaje liczbę pominiętych w toaście. PDF nie wchodzi do paczki (osobny układ byłby potrzebny). Cała paczka składa się w pamięci — przy bardzo dużych budowach warto dzielić na okresy.

- **Zdjęcia wychodzą bez lokalizacji (D8 audytu, 2026-12-23).** ZIP budowy (także zdjęcia w `dokumenty/`), wszystkie PDF-y ze zdjęciami i „Udostępnij” / „Do grupy” w raporcie usuwają z pliku EXIF z GPS, XMP, IPTC, komentarze i dane doklejone za obrazem. Zostają profil kolorów i orientacja, a piksele się nie zmieniają (bez ponownej kompresji).
  - Gdzie: `src/lib/imageMetadata.ts` (`stripImageMetadata`: JPEG, PNG, WebP), `exifOrientation` w `src/lib/exif.ts`; wołają `siteZip.ts`, `blobToDataUrl` w `pdfWriter.ts` i `JournalReport.tsx`.
  - Dlaczego na wyjściu, a nie przy zapisie: klucz zdjęcia to SHA-256 bajtów, więc zapisane zdjęcia się nie zmieniają, a czyszczenie działa też dla starych. „Linki do map” w raporcie dotyczą tylko tekstu.
  - Ograniczenia: HEIC, AVIF i GIF wychodzą bez zmian. Oryginał z GPS zostaje w synchronizacji, kopii zapasowej, eksporcie notatek i przy pobraniu pojedynczego dokumentu albo zdjęcia z kolejki. Nie sprawdzono, czy druk raportu do PDF z przeglądarki przenosi EXIF.
  - Testy: `src/lib/imageMetadata.test.ts`, `siteZip.test.ts`, `pdfWriter.test.ts` (pliki wzorcowe w `src/test/fixtures/photoMeta.ts`).
- **PDF usterek (D11 audytu, 2026-12-23)** zmniejsza zdjęcia do 640 px dłuższego boku, po jednym naraz (`faultPhotoUrls`, `FAULT_PDF_PHOTO_MAX_SIDE` w `faultsPdf.ts`). Miniatura ma ok. 43 mm, więc to ponad 300 dpi; wcześniej 80 zdjęć szło w pełnym rozmiarze.

### Przypomnienia

- **Przypomnienia nad listą** (`reminders.ts`: `studyReminders(journal, now, siteCards)`; pasek `ReminderRow` w `StudyJournal.tsx`): znikają same, gdy warunek przestaje być prawdziwy.
  - **Problem otwarty ponad 3 dni** (`stale-problems`).
  - **Montaż bez protokołu próby** (`no-test`): budowa z montażem (kształtki albo temat próby), w której żaden wpis nie ma zakończonej, szczelnej próby (nieszczelna i trwająca nie zamykają przypomnienia; B11, 2026-12-23). Pomijane: budowa w archiwum i budowa z odhaczonym na karcie etapem „Próba” albo „Zakrycie” (Etap 0.2 planu 2026-10-24, test w `reminders.test.ts`).
  - **Materiał zamówiony, a niedostarczony** (`late-order`): status „zamówione” dłużej niż 3 dni (od końca dnia dostawy, jeśli podano). Jedno przypomnienie na budowę; archiwum pomijane.
  - **Próba przed zakryciem** (`pre-cover-test`, U1): odhaczony etap instalacji, a bez odhaczonej próby, bez zakrycia i bez wpisu o montażu lub próbie. Pokazuje się w Dzienniku i w Dziś. Nie idzie do push. Oba przypomnienia o próbie działają w branży z `protocol: "pressure"` albo gdy budowa ma na liście etap „Próba szczelności” (remont z dwiema branżami).
  - **Szkic po zapisie:** `clearJournalDraft` zostawia temat, chyba że jest w `TEST_TOPICS`, a rodzaj ustawia na „Zrobione”.
  - **Budowa szkicu:** szkic z treścią pamięta budowę, na której go zaczęto (`site`, `siteId` w `JournalDraft`; `draftSitePin`, `draftSiteName` w `draft.ts`). Przełączenie budowy albo branży go nie przenosi; arkusz pisze wtedy „Niedokończony wpis z budowy …” i ma przycisk „Przenieś na …”. Wpis głosem i przypomnienie o próbie z innej budowy otwierają wtedy arkusz, ale nie dyktują i nie ustawiają tematu (`draftElsewhere`). Pusty szkic idzie za bieżącą budową, ale bez etapu, punktu, lokalizacji i daty z poprzedniej (`moveEmptyDraft` przy otwarciu arkusza): id etapów są wspólne dla branży, więc etap z jednej budowy trafiłby do protokołu drugiej. Zdjęcie, które zmniejszyło się po zamknięciu arkusza i wyborze innej budowy, staje się osobnym wpisem budowy, na której powstało (`useEntryPhotos`). Przy otwartym arkuszu zmiana budowy to poprawka wpisu i zdjęcie idzie z nim. Zmiana budowy we wpisie czyści punkt i etap. Edycja zapisanego wpisu zmieniająca budowę też zdejmuje punkt (`updateJournalEntry`). Testy: `draftSite.test.ts`, `useEntryPhotos.test.ts`, `photoEntry.test.ts`, `e2e/journal-draft-site.spec.ts`.
  - **Niezapisane zmiany wpisu** (`editDraft.ts`): edycja zapisanego wpisu zapisuje się przy każdej zmianie w `kaczy.study.edits.v1` (id wpisu → formularz i wpis sprzed edycji, najwyżej 20). Po zamknięciu bez zapisu jest dymek z „Dokończ”, a nad zakładkami Pracy karta `EditDraftNotice`, także po ponownym uruchomieniu. Zapis scala zmiany z bazą z pierwszego otwarcia, więc poprawki z innego urządzenia nie giną. Zdjęcie gotowe po zamknięciu arkusza trafia do zmian swojego wpisu (`patchJournalEditForm(…, id)`; pamiętanych jest 5 ostatnio zamkniętych edycji), a budowa, której nie zmieniono, idzie po id karty, także po zmianie jej nazwy. Trwająca próba w zamkniętej edycji dalej zgłasza koniec (`runningTest.ts`). Zdjęcia zmian są chronione przed odśmiecaniem. Zmiany wpisu usuniętego gdzie indziej nie są pokazywane. Testy: `editDraft.test.ts`, `e2e/journal-edit-draft.spec.ts`.
  - **Dyktowanie przy zapisie:** „Zapisz wpis” w trakcie dyktowania zatrzymuje je i czeka na ostatnie zdanie najwyżej 2,5 s (`DICTATION_WAIT_MS`), potem zapisuje to, co jest, i ostrzega dymkiem, że ostatnie zdanie mogło się nie zapisać. Zdanie, które przyjdzie po zamknięciu arkusza, trafia do wpisu, przy którym padło. Nie dotyczy to dyktowania w polach kształtek i rur.
  - **„Nagraj zamiast tego” (1.6):** gdy dyktowanie nie ma sieci (brak zasięgu bez pobranego polskiego albo błąd `network` z usługi), dymek ma przycisk, który od razu zaczyna nagranie głosowe. `useDictation(onText, onRecord)`: `onRecord` podaje formularz, który umie dołączyć nagranie — arkusz wpisu (`photoUi.setRecording`, dopóki nie ma `JOURNAL_MAX_RECORDINGS` nagrań) i nowa notatka (`AddNoteBar.tsx`, nie w prywatnej). Bez `onRecord` dymek zostaje bez przycisku. Podpowiedź offline pod polem tekstu też mówi o „Nagraj”. Zamknięcie arkusza zdejmuje dymek i wyłącza nagrywanie, żeby mikrofon nie ruszył w następnym wpisie.
    - **Paczka nagrywania z wyprzedzeniem:** `VoiceAttachmentParts` jest leniwa, więc bez sieci i przed końcem zapisu offline nie byłoby czym nagrać. `preloadVoiceParts` (`src/lib/voiceSupport.ts`) pobiera ją przy otwarciu arkusza (`EntryRecordings.tsx`) i edytora notatki (`AttachmentsPanel.tsx`). Gdy mimo to jej nie ma, `lazyPart` pokazuje dymek zamiast błędu widoku.
    - **Test:** `e2e/dictation-offline.spec.ts`. Pobranie paczki sprawdza zdarzeniem `requestfinished`: `performance.getEntriesByType("resource")` trzyma tylko 250 wpisów, a aplikacja pobiera więcej.
  - **Wiersze przypomnień:** ikona, tekst i akcja są w mapie `REMINDER_VIEW` (`ReminderRow.tsx`), a wiersze na Dziś i w Terminach w `DUE_ROW` (`dueRows.ts`). Nowy rodzaj `StudyReminder` bez wpisu w obu nie przejdzie typów. Otwarte problemy włączają filtr, `no-test` otwiera nowy wpis z próbą, reszta kartę budowy. Koniec gwarancji pojawia się od 30 do 1 dnia przed terminem i nie liczy się jako zaległość; budowy w archiwum są pominięte.
- Liczone przy renderze (`useMemo` na zmianie dziennika), bez timera. Jeśli strona stoi otwarta i przypomnienie przekroczy próg bez zmiany dziennika, pojawi się po następnym renderze.
- **Raport dnia i tygodnia** (`reportNudge.ts`, `DailyReportNudge.tsx`): raz dziennie po końcu dzisiejszej zmiany z Grafiku (bez zmiany — o 17:00), jeśli są dziś wpisy, dymek „Raport dnia gotowy” i przy zgodzie powiadomienie. W piątek (albo w weekend, jeśli piątku nie było okazji) raport tygodnia, raz na tydzień, zastępuje raport dnia. „Otwórz raport” przechodzi do Dziennika z zakresem (`?raport=dzis`, `dzis-wszystkie`, `tydzien`, `tydzien-wszystkie`). Bez serwera przypomnienia działają tylko przy otwartej aplikacji.
- **Zamówienia i serwis w push** (`push/schedule.ts`): zamówienie z datą dostawy, serwis dziś o 7:00 (`pushKey.service`, bez podwójnych powiadomień).

### Wydajność i struktura

- **Pisanie w arkuszu nie przerysowuje osi** (5.1 planu 2026-10-24):
  - `StudyJournal` słucha tylko „czy jest szkic” (`useHasJournalDraft` — `useSyncExternalStore` z wartością logiczną, zmienia się tylko na granicy pusty/niepusty), nie całego szkicu.
  - Wiersz osi jest w `src/components/study/JournalItem.tsx` (razem z `SolutionLine`), w `memo` z porównaniem treści wpisu (`sameJournalEntry` w `journalView.ts`, porównanie JSON — każda zmiana dokumentu buduje wpisy od nowa, więc porównanie referencji nic by nie dało). Callbacki z dziennika są stabilne (`useCallback`; `onPractice` z widoku przez `useLatestRef`).
  - Liczba punktów listy na temat („punkty 3/7”) liczona raz w dzienniku (`pointsByTopic`) i podawana jako `total`, zamiast `useStudyLists()` w każdym wierszu.
- **Otwarcie karty budowy nie przerysowuje dziennika** (5.1, 2026-12-27): która karta jest otwarta, wie `SiteCardHost.tsx`, a nie `StudyJournal`. Dziennik woła `setCard(id | null)` z `useJournalDialogs.ts`, które przez `cardRef` ustawia stan w hoście. Godziny w karcie liczą się raz: `siteMinutesByDay` za cały okres, a „łącznie” i miesiąc to `sumSiteMinutes` z tej listy i jej końcówki (`siteHours.ts`). Pomiar 2026-12-26 (`scripts/measure-praca.mjs`, mediana z 8, procesor ×4): 552 → 445 ms. Cel 300 ms nie jest osiągnięty; reszta czasu to style i fokus okna (krok 5.2).
- **Jeden spis budów na stan dokumentu** (5.3): `siteDirectoryOf(state)` w `store.ts` trzyma wynik `siteDirectory` w `WeakMap` po obiekcie stanu z `getStudy()`; `useSiteDirectory()` to ten sam wynik w komponencie. Korzystają z niego arkusz (wcześniej 4 osobne wywołania), dziennik, karta budowy, „Przed wejściem”, statystyki oraz `addJournalEntry`, `updateJournalEntry` i `findSite`. Nowy spis powstaje dopiero po zmianie dokumentu.
- **`topicTitle`** jest jedną funkcją w `content.ts` (nazwa tematu albo `null`); quiz i statystyki dokładają własny zapas `?? id`. Wcześniej 5 kopii w komponentach.
- Dziennik i karta budowy są leniwe. `store.ts` ciągnie materiał (`content.ts`, ok. 22 KB); karta Dziś ładuje go przez `dueToday(useStudy())`. Komponent raportu dnia czyta dziennik przez `yStudy` z `data.ts`, nie przez `store.ts`, żeby nie dokładać materiału do startowej paczki.
- `yStudy.ts` jest w paczce startowej; każdy nowy kod tam zużywa budżet (`e2e/bundle.spec.ts`, próg 393 KB; ostatni pomiar 392,4 KB).
- `cleanEntryParts` (`yStudy.ts`) jest jedną funkcją czyszczenia wpisu dla zapisu z arkusza, kopii, drugiego telefonu i projekcji. Różnica zostaje świadoma: projekcja filtruje odhaczenia po materiale przed decyzją o pustości (`empty`), zapis — po niej.

### Ograniczenia i pułapki

- Starsza wersja aplikacji nie zna nowych pól (`recordings`, `solution`, `stage`, `test`, `fittings`, `geo`, `service`, `warranty`, `hours`, `docs`) i przy edycji wpisu lub zapisie karty może je zgubić. Po aktualizacji niektóre listy wracają z kopii, nie zawsze wszystko.
- Ta sama pozycja listy zmieniona naraz na dwóch telefonach: wygrywa ostatni zapis tej pozycji.
- Rozpoznawanie mowy nie stawia przecinków, więc reguły są ostrożne. Pierwsze słowo budowy bez przecinka i bez rodzaju za nim to tekst. „Brak” (nie „brakuje”) to zwykły tekst problemu.
- Przypomnienie „montaż bez próby” jest heurystyczne: wpis z tematu „Próba” bez protokołu też je uruchamia.
- Przycisk w przypomnieniu nazywa się „Dodaj próbę” (`ReminderRow.tsx`), nie „Dodaj protokół”.
- Podpis zdjęcia jest danymi wpisu (P-1, `8450dc9`) i wtapia się w obraz dopiero przy eksporcie ZIP. Rysunek podmienia zdjęcie we wpisie, a oryginał zostaje w `drawnFrom` (H0.1).
- Podpowiedzi „Jak wczoraj” liczą wczoraj wg czasu lokalnego, nie 24 h wstecz.
- Test e2e pułapki: etykieta „Telefon inwestora” zawiera „Inwestor” (`exact: true`); przycisk „Załatwione” w podciągu „Załatwione (1)”; „Dyktuj” (treść) wymaga `exact: true` przy „Dyktuj kształtki”; w e2e otwarty arkusz ukrywa zakładki z drzewa dostępności (`includeHidden: true`).
- Dzienne przypomnienia o raporcie: e2e bez stałego zegara może pokazać dymek w niezwiązanym teście — testy przypomnień ustawiają `page.clock`.
- Nie sprawdzone ręcznie na telefonie: udostępnianie zdjęć, wydruk na prawdziwej drukarce, PDF w telefonie, dyktowanie z prawdziwym mikrofonem, nagrywanie głosu, „Tu jestem”, układ karty na 320 px (po poprawkach zakładek przechodzi e2e).

### Testy

- Jednostkowe: `src/lib/study/yStudy.test.ts` (dwa dokumenty Yjs, D5, listy karty, dokumenty, serwis, szef, kopia), `study.test.ts` (szkic i `draftHasContent`, edycja, problemy, budowy i `siteDirectoryOf`, godziny, „Jak rozwiązano”, „Tu jestem”, „Pokaż starsze” porcjami), `srs.test.ts`, `report.test.ts`, `siteZip.test.ts` (3), `siteDocs.test.ts`, `siteDocsAdd.test.ts`, `siteItems.test.ts`, `siteHours.test.ts`, `stages.test.ts` (10), `shortages.test.ts` (10), `order.test.ts` (10), `handover.test.ts` (4 + 3), `service.test.ts`, `contact.test.ts`, `geo.test.ts`, `boss.test.ts`, `reminders.test.ts` (10 + grupa U1), `reportNudge.test.ts` (11), `journalView.test.ts` (7), `spokenEntry.test.ts`, `spokenFittings.test.ts` (10), `spokenPipes.test.ts` (4, fuzz), `recordings.test.ts`, `workLine.test.ts`, `pressureTest.test.ts`, `photoCaption.test.ts`, `fittings.test.ts`, `dueRows.test.ts`.
- Komponenty: `DayHoursDialog.test.tsx` (także „+ Budowa” i okno z karty), `SiteOrderPanel.test.tsx`, `SiteShortagesPanel.test.tsx`, `SiteStagesPanel.test.tsx`, `SiteDocsPanel.test.tsx`, `SiteServicePanel.test.tsx`, `CalculatorsSheet.test.tsx`, `JournalEntrySheet.test.tsx`, `TodayStudyCard`, `StudyDueRows.test.tsx`.
- `siteTally.test.ts` (liczniki karty).
- E2E: `touch-targets.spec.ts` („Przed wejściem” i karta budowy: „Wpis tutaj”, liczniki, „Edytuj dane”; pomiar po animacji okna), `journal-context-site.spec.ts`, `study.spec.ts` (31), `study-custom.spec.ts`, `journal-photos.spec.ts`, `journal-pressure-test.spec.ts`, `journal-fittings.spec.ts`, `journal-solution.spec.ts`, `journal-geo.spec.ts`, `entry-dictation.spec.ts`, `fittings-dictation.spec.ts`, `report-whatsapp.spec.ts`, `report-nudge.spec.ts`, `site-stages.spec.ts`, `site-shortages.spec.ts`, `site-order.spec.ts`, `site-handover.spec.ts`, `site-contact.spec.ts`, `site-hours.spec.ts`, `site-docs.spec.ts`, `site-service.spec.ts`, `site-card-mobile.spec.ts` (`@mobile`), `photo-drawing.spec.ts`, `today-study.spec.ts`, `weekly-review.spec.ts`, `mobile-layout.spec.ts`, `bundle.spec.ts`.
- Zgłoszone przebiegi działu: 77 zaliczonych + 1 pominięty (2026-10-24, po 5.1–5.3: e2e Praca i `bundle.spec.ts`), 53/53 (2026-10-18, dział Praca), kopia i listy karty 50/50 (2026-10-20). Po zmianach z 2026-10-19/20 (D5, U8, zakładki 320 px) — punktowe; pełne e2e nieuruchomione.

### Commity

- Model i synchronizacja: D1 `6045b5a`, D0 `df308d5`, D2 `92c1015`, D3 `1c40b26` (2026-10-15); pigułki budów D4a `b41e3c9`; oś czasu (plan D5 z 2026-10-15) `cb35c04`; karty budów D4b `e3096c4`; raport D6 `d73d951`; paczka ZIP `50842a6` (2026-10-16).
- Listy karty w dokumencie `395c311` (2026-10-16); kontakt `95159d1`; godziny na budowach `f5186f5`; dokumenty i plany `0f78d36`; serwis i gwarancja `d61e8a2` (kod 2026-10-17); etapy `a25958a`, `b82dda3`, `5ee9858`, `f31f65f`; zamówienia `98e625a`, `a8cf1a9`; braki `f10d6dd`; protokół odbioru `9b169ad`; rysowanie `b1f3842`; „Jak rozwiązane?” `415b7a5`; dyktowanie `b65d58c`, `b61b737`, `db490f7`; raport dnia `5d6008e`, tydzień `83a6383`; przypomnienia nad listą `d41bd89`, `7f95fe9`; podpowiedzi tekstu `7fcff9a`; linijka w zeszycie `162dcdf`.
- Porządki i poprawki: `304bbe8` (2026-10-20, odporność danych); `9a85c10` (zakładki 320 px); `7fd412a` (próba przed zakryciem, U1); `668c7ba` (data dostawy, T4); `19f2ade` (porządki po planie); `5581ece` (nagranie głosowe, U8); `f6867bd` (poprawka raportu kopii); `4167846` (D5, pola wpisu osobno, 2026-10-20).
- Tu jestem (M2.1, `bcf79ce`) i mapa w raporcie (M2.2, `c3387b4`), 2026-10-18.
- Wydajność osi i arkusza, 5.1–5.3 planu 2026-10-24: `7317ccb` (2026-10-24).
- Etap 1 planu 2026-10-24 (2026-10-24): budowa z kontekstu 1.1 `203f73a`; „Przed wejściem” 1.2 `280f331`; układ karty i liczniki 1.3 `5b415ed`; suma godzin 1.4 `52c3082`; okno godzin z każdego dnia i z karty 1.5 `cf290f4`; „Wychodzę” 1.6 `5e6b59b`; braki do hurtowni i „Cofnij” zamówienia 1.7 `9577b02`; etap na osi i w raporcie 1.9 `7bebc34`; nagrania w raporcie i ZIP 1.10 (commit z tym opisem); „Poprzedni miesiąc” 1.8 `71bb66e`; 40 najnowszych braków 1.12 `31d7412`.

## Klienci — kartoteka (plan wycen i klientów, Etap 1: 1.1–1.6 i Etap 2: 2.1–2.6, 2026-11-13)

- **Co robi.** W Pracy jest zakładka „Klienci”: lista z szukaniem po nazwie, telefonie, NIP-ie i adresie, „Nowy klient” (z ostrzeżeniem o duplikacie nazwy), karta klienta z edycją pól w miejscu i skrótami „Zadzwoń”, „SMS”, „Nawiguj”, wyborem telefonu z kontaktów (tam, gdzie jest Contact Picker), archiwum i usuwaniem z „Cofnij”. Baner „W kartach budów jest N inwestorów bez klienta” proponuje jednorazowy import: okno z zaznaczonymi pozycjami, „Utwórz” zakłada klientów i przypisuje im budowy; „Nie teraz” chowa baner do zmiany listy.
- **Klient na budowie i na fakturze (2.1, 2.2).** Pole „Inwestor” na karcie budowy i „Klient” w „Nowym zleceniu” podpowiada klientów z kartoteki (`<datalist>`); wybór uzupełnia puste pola telefonu i adresu. Po zapisie karty nazwa zgodna z klientem (po złożeniu) łączy budowę z nim, inna albo pusta zdejmuje powiązanie; nieznany inwestor po zmianie daje dymek „Dodać „X” do klientów?” z akcją „Dodaj”. W oknie faktury nabywca (nazwa, NIP, adres, kod i miejscowość) wypełnia się z klienta budowy; po edycji pojawia się „Zapisz u klienta” (całość albo nic, zły NIP daje komunikat) i „Przywróć dane klienta”; bez klienta jest „Dodaj nabywcę do klientów” (firma, gdy jest NIP). Wystawiona faktura dalej się nie zmienia — kartoteka tylko podpowiada nabywcę. Kod: `src/lib/clients/siteClient.ts` (`syncSiteClient`, `proposeClient`, `findClientByName`, `fillFromClient`, `buyerFromClient`, `buyerDiffers`, `saveBuyerToClient`, `createClientFromBuyer`), `src/components/clients/ClientDatalist.tsx`; podpięte w `NewSiteDialog.tsx`, `SiteCardDialog.tsx` (zapis i zapis przy wyjściu bez dymka) i `InvoiceDialog.tsx`. Testy: `src/lib/clients/siteClient.test.tsx`. Pułapka: dymek „Dodaj” pyta tylko po zmianie inwestora, żeby zwykły zapis karty nie przypominał o tym za każdym razem.
- **Historia, Długi, paleta, scalanie (2.3–2.6).** Karta klienta pokazuje: podsumowanie („Niezapłacone” = suma wycen zleceń zrobionych, liczba faktur, otwarte zgłoszenia serwisowe), listę budów klienta z zleceniem (status i kwota), numerami faktur, gwarancją i serwisem — stuknięcie otwiera kartę budowy (callback `onOpenSite` z `StudyView`, zamyka kartę klienta) — oraz, tylko do odczytu, saldo z Długów, gdy osoba o tej samej nazwie (po złożeniu) jest w Długach, z przejściem „Otwórz Długi” (`/dlugi`). Kod: `src/lib/clients/history.ts` (`clientHistory`), `src/components/clients/ClientHistory.tsx`. Paleta poleceń ma grupę „Klienci” (aktywni, po nazwie, telefonie, NIP-ie i adresie, do 6 wyników); wynik prowadzi do `/praca?zakladka=klienci&klient=<id>` (`clientUrl` w `tab.ts`), `StudyView` otwiera zakładkę, przekazuje id do `ClientsView` (`requestedId`) i zdejmuje parametry z adresu. Scalanie (`src/lib/clients/merge.ts`, `mergeClients`, `mergePatch`): w karcie klienta podpowiedź „Możliwy duplikat” (`findDuplicates`) i lista „Scal z innym klientem…”; wybrany klient znika, jego budowy przechodzą do klienta z karty, puste pola (telefon, e-mail, NIP, adres w całości) są uzupełniane, a różna notatka doklejana przez „ · ” (limit 500); dymek „Cofnij” przywraca duplikat z budowami i pola sprzed scalenia. Testy: `history.test.ts`, `merge.test.ts`, `ClientHistory.test.tsx`, `ClientsView.test.tsx`, `tab.test.ts`. Pułapki: saldo łączy się z Długami wyłącznie po nazwie (brak stałego powiązania, decyzja WK-2); w testach dymek „Cofnij” woła `toast.dismiss`, więc mock `sonner` musi go mieć.
- **Gdzie jest.** Model i czyszczenie: `src/lib/clients/model.ts` (`Client`, `cleanClient`, `cleanClientField`, `parseClientNip`, `searchClients`, `findDuplicates`). Yjs: `yClients.ts` (`createYClients`). Hooki i akcje: `store.ts` (`useClients`, `useSiteClient`, `useClientLinks`, `addClient`, `setClientField`, `archiveClient`, `removeClient`, `restoreClient`, `linkSiteToClient`, `clientsDump`, `mergeClientsDump`). Import z budów: `fromSites.ts` (`proposeClients`, `applyProposals`). UI: `src/components/clients/ClientsView.tsx` (lista, okno nowego klienta, okno importu; leniwy chunk) i `ClientCard.tsx`. Zakładka: `STUDY_TABS` w `src/lib/study/tab.ts` i `StudyView.tsx` (`ClientsView` przez `lazy`). Kopia: sekcja `clients` w `FullBackup` (`noteSchema.ts`), `buildFullBackupWithReport` i `restoreFullBackup` w `exportNotes.ts`.
- **Jak działa.** Jedna płaska mapa Yjs `clients` (jak `studyJobs`): `c␁id` = moment założenia (klient istnieje, gdy ten klucz jest), `f␁id␁pole` = wartość jednego pola, `s␁budowa` = id klienta przypisanego do budowy. Każde pole ma własny klucz, więc telefon wpisany na jednym urządzeniu i adres na drugim scalają się bez strat; to samo pole edytowane równocześnie wygrywa w całości. Pola zapisane po usunięciu klienta (z drugiego urządzenia) zostają bez klucza `c` i nie wskrzeszają go. Powiązanie ze zniknęłym klientem jest ignorowane (budowa wraca do „bez klienta”). Karta budowy nadal przechowuje własne `investor` i `phone` (zasada 2 planu: starsza wersja nie traci danych); kartoteka tylko je uzupełnia. NIP musi mieć poprawną sumę kontrolną (`isValidNip`) albo być pusty; zły NIP i e-mail są w polu odrzucane z komunikatem i nie trafiają do dokumentu. Pole zapisuje się przy wyjściu z pola; zdalna zmiana pola, którego nie edytujesz, odświeża jego tekst, a odrzucony wpis zostaje na ekranie z błędem, dopóki zapisana wartość się nie zmieni. Import z budów grupuje inwestorów po `foldName` (bez ogonków i wielkości liter), pisownia = najczęstsza w kartach, przy remisie z najnowszej budowy; telefon i adres z najnowszej karty, która je ma; nazwa istniejącego klienta daje propozycję samego podłączenia budów.
- **Ograniczenia i pułapki.** Limit 2000 klientów. Scalanie kopii dodaje brakujących (po id) i niczego nie nadpisuje ani nie kasuje; kopia sprzed tej zmiany nie ma sekcji i nie rusza kartoteki. Starsze wersje aplikacji ignorują mapę `clients` (nie podbito `SCHEMA_VERSION`: nic im nie znika, po prostu nie widzą klientów). Klienci to dane osobowe: nie ma ich w paczce `.budowa`, raporcie dla szefa ani diagnostyce (sprawdzone grepem po `sitePackage*`, `diagnostics*`, `report.ts`, `boss.ts`); są w pełnej kopii JSON, która nie jest domyślnie szyfrowana. Do `localStorage` trafia tylko skrót listy po „Nie teraz” (`kaczy.clients.importDismissed.v1`), nie nazwy. Pułapka testowa: efekt synchronizujący tekst pola nie może zależeć od stanu fokusa (kasował wpisany tekst i błąd po rozmyciu); fokus jest w `ref`. Lint: pliki `yClients.ts` i `clients.test.ts` mają wyjątek od zakazu importu `yjs` w `eslint.config.js`. **Budżet:** precache po tej zmianie 4 529 642 B przy progu 4,3 MiB (4 508 876 B) w `e2e/bundle.spec.ts` — przekroczony o ok. 20 KB (chunk `ClientsView` 12,9 KB plus przetasowanie wspólnych chunków); decyzja właściciela (2026-11-13, wariant 1): próg podniesiony do 4,4 MiB; po Etapie 2 zmierzone 4 545 075 B (zapas ok. 68 KB), wejściowy JS 481,3 KB gzip (+0,2 KB).
- **Testy.** `src/lib/clients/clients.test.ts` (model, Yjs, scalanie dwóch urządzeń, usunięcie z „Cofnij”, zrzut i scalanie), `src/lib/clients/fromSites.test.tsx` (propozycje, `applyProposals`, baner i okno importu), `src/components/clients/ClientsView.test.tsx` (lista, szukanie, karta, walidacja), `src/lib/fullBackup.test.ts` (sekcja `clients`), `src/lib/study/tab.test.ts`. E2E i a11y dla klientów — Etap 6 planu.
- **Commit.** Niezacommitowane (2026-11-13).
- **Commit.** `c749ee2c` (2026-11-13).

## Budowa — telefon hurtowni i ostrzeżenie przed kopią (U7, D3, 2026-10-20)

- **U7 — co robi.** Karta budowy ma pole „Telefon hurtowni (WhatsApp zamówień)”. Przycisk „WhatsApp” w panelu zamówień otwiera rozmowę z tą hurtownią (`wa.me/<cyfry>`). Bez numeru zostaje zachowanie domyślne (WhatsApp pyta o odbiorcę). Decyzja właściciela: numer jest zapisywany w karcie, więc trafia do synchronizacji i kopii.
- **U7 — gdzie jest.** `src/lib/study/sites.ts` (pole `supplierPhone`, czyszczenie), `src/lib/study/store.ts` (`SiteCardInput`, zachowanie pola przy edycji), `src/components/study/SiteCardDialog.tsx` (pole), `src/lib/study/order.ts` (`whatsappOrderUrl(text, phone?)`), `src/components/study/SiteOrderPanel.tsx` (przekazanie numeru z karty).
- **D3 — co robi.** Ręczny „Pobierz pełny backup teraz” pokazuje okno „Kopia będzie niepełna”, gdy kopia pominie załączniki (budżet albo brak bajtów), zanim zapisze plik. „Zapisz mimo to” zapisuje; „Anuluj” nic nie zapisuje.
- **D3 — gdzie jest.** `src/lib/exportNotes.ts` (`exportFullBackup` z opcją `confirm`, wynik `cancelled`), `src/components/settings/BackupSettings.tsx` (okno `AlertDialog`, `exportNow` z potwierdzeniem). Automatyczne kopie (`useBackupReminders`) nie pytają — nie mają okna, a zapis idzie w tle.
- **Testy.** `src/lib/study/whatsappSupplier.test.ts` (3): link bez numeru, z numerem, zepsuty numer. `src/lib/backupConfirm.test.ts` (1): bez pominięć nie pyta. Ścieżki odmowy nie testuje żaden test — do sprawdzenia ręcznie albo w e2e.
- **Commit:** `f39af01` (2026-10-20, U7 i D3); hash dokumentacji `64cda55`.

## Praca — podział arkusza wpisu i karty budowy (R2.1, R2.2, Z-14.3, 2026-11-18)

- **Co robi.** Nic nowego dla użytkownika — podział dwóch największych komponentów Pracy bez zmiany zachowania.
- **Gdzie.**
  - Arkusz wpisu (`src/components/study/JournalEntrySheet.tsx`, 1083 → 920 → 380 linii; cel R2.1 ≤ 400 osiągnięty 2026-11-24). W arkuszu zostaje stan formularza, budowa, etap, dyktowanie, zapis (`submit`, `saveEdit`, `remove`) oraz stan widoku, który ma przeżyć zamknięcie arkusza: otwarte panele (`useReducer(panelsReducer)`) i podpis zdjęcia w trakcie pisania (`usePhotoUi`). Części w `src/components/study/entry/`:
    - `EntryWhereWhen.tsx` — budowa, „Tu jestem”, budowa obok, zapis lokalizacji budowy, „Kiedy”;
    - `EntryStageSection.tsx` — przypięty etap, lista kontrolna P2.9, pigułki następnych etapów;
    - `EntryRecordings.tsx` — rejestrator i lista nagrań;
    - `EntryTextField.tsx` — pole „Co się dzieje?”, przycisk dyktowania, podpowiedź offline, „Jak wczoraj” i ostatnie teksty;
    - `EntryPhotoSection.tsx` — aparat, galeria, nagrania, pasek zdjęć z podpisem, rysunkiem i miarką, przypięcie do punktu, okna `CameraCapture`, `DrawingCanvas`, `DimensionDrawer`;
    - `EntryToolsSection.tsx` — „Dodaj do wpisu”: pigułki i sekcje próby (`PressureTestFields`), kształtek, rur, spadku, kodu, NFC, streszczenia, zestawów i tematu; panele dostaje z arkusza (`panels`, `dispatch`);
    - hooki: `useEntrySite.ts` (pole budowy z zapisem przy zatwierdzeniu), `useEntryPhotos.ts` (`addPhotos`, licznik `processing`), `usePhotoUi.ts` (podpis w trakcie pisania, otwarty rejestrator), `useLocate.ts` („Tu jestem”); wspólny `src/hooks/useOnline.ts` (też w `SyncStatusDot`);
    - `entryForm.ts` — typy `FormFields` i `EntryForm` (`form`, `getForm`, `patch`).
  - Karta budowy (`src/components/study/SiteCardDialog.tsx`, 706 → 548 linii): `site/SiteDataForm.tsx` („Edytuj dane”), `site/siteForm.ts` (`EMPTY_FORM`, `SiteForm`, `formOf`), `site/SiteSegments.tsx` (`SiteTodaySegment`, `SiteMaterialSegment`). Segmenty Punkty i Pieniądze to po jednym panelu — zostały w karcie.
- **Jak działa i dlaczego.** Formularz wpisu żyje w magazynach (`draft.ts`, `entrySheet.ts`); sekcje dostają go jako `EntryForm` (`form` do rysowania, `getForm` do odczytu na świeżo w operacjach asynchronicznych, `patch`). Stan widoku, który ma przeżyć zamknięcie arkusza (Radix odmontowuje treść arkusza), trzyma zawsze zamontowany `JournalEntrySheet`; lokalny stan w sekcjach to tylko okna otwierane na chwilę (aparat). Jeden klucz sesji (`open|topicFirst|editing`) zamyka pola w trakcie edycji i ustawia temat przy otwarciu. W karcie budowy zapisy (`save`, `persistDirty`) zostają w rodzicu. Odstępstwa od planu: (1) R2.1 zakładał „reduktor szkicu w `draft.ts`”, ale szkic nie ma reduktora — to łatki na magazynie (`patchJournalDraft`/`patchJournalEditForm`). Reduktorem stał się stan otwartych paneli „Dodaj do wpisu”: `src/lib/study/entryPanels.ts` (`panelsReducer`, `CLOSED_PANELS`, `entrySections` — sekcja widoczna, gdy otwarta ręcznie albo wymuszona danymi), zamiast kilkunastu `useState`; (2) R2.2 zakładał leniwe ładowanie segmentów, ale karta montuje wszystkie segmenty od razu (`forceMount` + `Activity`, żeby rozwinięte sekcje i wpisany tekst przeżyły zmianę segmentu) — `lazy` pobrałby te same moduły przy otwarciu, tylko kaskadą.
- **Testy.** `src/lib/study/entryPanels.test.ts` (reduktor i widoczność sekcji). Zachowanie sprawdzają istniejące e2e dziennika, zdjęć, czujników, kształtek, rur, zestawów, dyktowania i karty budowy, uruchomione po podziale, oraz `JournalEntrySheet.test.tsx`.
- **Commit.** Z-14.3, 2026-11-18 (pierwszy podział); R2.1 dokończone `cd4ebf6d`, 2026-11-24.

## Praca → Dziennik budowy — lista przed wejściem na budowę (2026-10-22)

Co robi: na górze Dziennika karta „Przed wejściem” dla dzisiejszej budowy. Lista stałych punktów (ochrona, narzędzia, materiał, zgłoszenie u kierownika, zawór, miejsce pracy, apteczka) plus punkty z karty budowy, które dziś mają znaczenie: dostęp do bramy, braki, dostawa na dziś, następny etap, otwarte problemy, zgłoszenia serwisowe. Odhaczasz punkty i „Wchodzę” zapisuje godzinę wejścia; karta pokazuje pieczątkę „Wejście 07:12”. „Wchodzę” ustawia też bieżącą budowę (`setSite`), więc następny „+ Wpis” idzie na tę budowę (Etap 0.4 planu 2026-10-24). Stałą listę można zmienić („Zmień listę”), wspólną dla wszystkich budów; „Przywróć domyślną” cofa do wzorca.

„Wychodzę” (1.6 planu 2026-10-24): po wejściu pierwszy przycisk w rzędzie akcji karty zapisuje godzinę wyjścia (`leftAt` w `CheckRecord`; `leaveSite`, `unleaveSite`, `leaveEntryCheck`, `unleaveEntryCheck`). Pieczątka pokazuje wtedy „07:12–15:30”, a toast — „Wyjście 15:30 — 8,33 h na budowie” z „Cofnij”. W oknie listy „Cofnij wyjście” (wejście zostaje); „Cofnij wejście” zdejmuje oba. Para wejście–wyjście podpowiada godziny budowy w oknie „Godziny na budowach” (`presenceMinutes`, zaokrąglenie do 5 min, najwyżej doba): budowa bez wpisanych godzin dostaje tę liczbę w polu z dopiskiem „z wejścia i wyjścia” — trzeba ją zatwierdzić „Zapisz”; wpisane ręcznie godziny nigdy nie są nadpisywane. `checkLine` dopisuje „wyjście 15:30”. Wyjście bez wejścia albo przed nim jest odrzucane (`cleanRecord`). Po północy, do 5:00, karta, Budowa i kafel „Godziny” trzymają się wczorajszego wejścia bez wyjścia (`openCheckDay` w `entryCheck.ts`), więc „Wychodzę” zapisuje się do właściwego dnia; nowe wejście tego dnia ma pierwszeństwo (audyt B16, 2026-12-23). Zgodność: `setRecord` (`yEntryCheck.ts`) przy zapisie zostawia klucze rekordu nieznane tej wersji (`RECORD_KEYS`), ale starsza wersja aplikacji `leftAt` nie zna i przy własnym odhaczeniu tego dnia może je zgubić.

Szybkie akcje (1.2 planu 2026-10-24): pod kratkami „Nawiguj” (adres z karty, `mapsHref`), „Zadzwoń” (inwestor, a bez jego numeru kierownik — `primaryCall` w `contact.ts`) i „+ Wpis tutaj” (arkusz z tą budową, `onNewEntry` → `openEntryAt` w `StudyJournal.tsx`). Linki pokazują się tylko przy zapisanym adresie lub numerze; „Wpis tutaj” jest zawsze. Wybrana w karcie budowa jest w `sessionStorage` (`kaczy.study.entryPick.v1`), więc przeżywa przejście na inny widok i odświeżenie w tej samej karcie przeglądarki; nowa karta przeglądarki zaczyna od budowy domyślnej. Budowa z archiwum albo usunięta wraca do domyślnej.

Gdzie:
- `src/lib/study/entryCheck.ts` — czysta logika: `DEFAULT_CHECK_ITEMS`, `siteContextItems` (punkty z karty), `checkStatus`, `toggleCheck`, `enterSite`, `reopenCheck`, `addCheckItem`, `cleanCheckItems`, `cleanRecord`, `keepFrom`, `checkLine`.
- `src/lib/study/yEntryCheck.ts` — warstwa Yjs: mapa `studyEntryCheck` (klucz `items` = własna lista, klucze `r␁budowa␁dzień` = odhaczenia). `setRecord` przy zapisie usuwa dni starsze niż 120.
- `src/lib/study/entryCheckStore.ts` — hook `useEntryCheck` i akcje dla widoków.
- `src/components/study/EntryCheck.tsx` — `EntryCheckCard` (karta nad Dziennikiem, wybór budowy, pieczątka, szybkie akcje), `EntryCheckDialog` (okno z dużymi polami), `ItemsEditor` (zmiana listy).
- `src/components/study/QuickLink.tsx` — link-przycisk szybkiej akcji, wspólny z kartą budowy (`SiteCardDialog.tsx`).
- `src/components/study/StudyJournal.tsx` — montaż karty przed przypomnieniami.
- `src/lib/exportNotes.ts`, `src/lib/noteSchema.ts` — pole `entryCheck` w kopii (sekcja `entryCheck` obok `debts`); przywracanie scala, nie kasuje.
- `src/index.css` — `.entry-stamp` i animacja `entry-stamp` (wyłączona przy `reduced motion`).
- `eslint.config.js` — `yEntryCheck.ts` i jego test na liście wyjątków od importu `yjs` (jak `yDebts`).

Jak działa: domyślna budowa to ta z dzisiejszym wpisem, potem bieżąca budowa arkusza, potem ostatnio używana. Odhaczenia są per budowa i dzień, więc nowy dzień zaczyna od zera. Id punktów z karty (`ctx-…`) są stałe dla rodzaju punktu, więc odhaczenie przeżywa zmianę treści (np. dojście kolejnego braku). Postęp liczy tylko punkty, które są dziś na liście — odhaczenie usuniętego punktu nie zawyża wyniku. Stałe punkty mają id `k-…` (własne) albo domyślne; zapis listy zastępuje całą listę (ostatni zapis wygrywa).

Ograniczenia i pułapki:
- Etap z karty pojawia się tylko, gdy budowa ma zapisaną listę etapów (nie z listy domyślnej).
- Dostawa „na dziś” to zamówienie z datą dostawy ≤ koniec dzisiejszego dnia.
- Starsza wersja aplikacji nie zna pola `entryCheck` i przy zapisie kopii je pomija; odhaczenia z nowszego telefonu nie wrócą ze starszej kopii.
- Budżet paczki startowej (401 KB) został zachowany: moduły listy są leniwe, a w `exportNotes.ts` ładowane tylko przy kopii. Wcześniej zmiana przekraczała próg o ~100 B; zwolniono to usunięciem nieczytanego pola `emoji` w `sidebarItems.ts`.

Testy:
- `src/lib/study/entryCheck.test.ts` — model (czyszczenie, odhaczanie, postęp, punkty z karty, granica 120 dni).
- `src/lib/study/yEntryCheck.test.ts` — dwa dokumenty Yjs (lista i odhaczenia scalają się, kopia nie nadpisuje).
- `src/lib/fullBackup.test.ts` — „lista przed wejściem wraca z kopii”.
- `e2e/entry-check.spec.ts` — punkt z karty, odhaczanie, własny punkt, „Wchodzę” z godziną, po przeładowaniu „Cofnij wejście”; szybkie akcje i wybrana budowa po odświeżeniu (1.2).
- `src/lib/study/contact.test.ts` — `primaryCall`.
- `src/lib/study/entryCheck.test.ts` („Wychodzę”: kolejność, cofanie, czyszczenie, czas obecności, linia raportu), `yEntryCheck.test.ts` (pola nowszej wersji zostają, wyjście na drugim telefonie), `DayHoursDialog.test.tsx` (podpowiedź z wejścia i wyjścia), `e2e/entry-check.spec.ts` („Wychodzę”).

Commit: brak (zmiany niezacommitowane, na prośbę).

## Dziennik — karta budowy zapisuje zmianę przy wyjściu (Fala 4, 2026-10-22)

- **Co robi:** „Pokaż wpisy” i „Raport” z karty budowy najpierw zapisują niezapisaną zmianę w karcie, potem przechodzą dalej. Wcześniej rodzic zamykał okno bez zapisu i wpisane dane przepadały. Zamknięcie krzyżykiem, Esc i „Archiwum” działają jak dotąd.
- **Gdzie:** `src/components/study/SiteCardDialog.tsx` — `persistDirty()` (wspólne dla `close`, `toggleArchive`), `leaveTo(go)` (przyciski z `onShowEntries` / `onReport`).
- **Testy:** `e2e/study.spec.ts` — "dziennik: karta budowy zapisuje niezapisaną zmianę przy „Pokaż wpisy”"; cały plik 30/30 na desktopie.

## Dziennik budowy — lista budów i „Nowa budowa” bez wpisu (Fala 5, pkt 4, 2026-10-22)

- **Co robi:** zapisana karta budowy bez wpisów pokazuje się na liście budów (pasek filtrów). „+ Nowa budowa” w pasku i „Nowa budowa” w pustym dzienniku otwierają okno z samą nazwą; po zapisie od razu otwiera się karta, żeby dopisać adres i resztę. Nazwa zajęta przez inną budowę (bez wielkości liter i ogonków) jest odrzucana.
- **Gdzie:** `src/components/study/NewSiteDialog.tsx` (okno, id z `freeSiteId` w `sites.ts`: `siteKey(nazwa)`, a gdy to id trzyma budowa po zmianie nazwy — losowe `s-…`, żeby nowa karta jej nie nadpisała; tak samo „Nowa wycena” i „Duplikuj”; zapis `saveSiteCard`); `src/components/study/StudyJournal.tsx` (filtr `used` = budowy z wpisami albo zapisane; pasek budów zawsze; przycisk; pusty stan z drugą akcją). Sprawdzanie nazw: `findSiteByName` w `src/lib/study/sites.ts`.
- **Ograniczenie:** pasek budów pojawia się dopiero przy pierwszym wpisie albo w tym samym miejscu co wcześniej; w pustym dzienniku nowa budowa jest dostępna i otwiera kartę, ale nie ma jeszcze paska. Lista w pustym dzienniku to świadomy wybór.
- **Testy:** `e2e/site-new.spec.ts` (utworzenie i otwarcie karty, odrzucenie zajętej nazwy). `e2e/study.spec.ts` 30/30; `lib/study` + `components/study` 376/376.

## Praca — braki materiału dyktowane głosem (2026-10-22)

- **Co robi:** w karcie budowy (Dziennik) przy „Braki materiału” jest przycisk Dyktuj. Powiedziana fraza, np. „dokupić trójnik fi 32”, staje się brakiem (pierwsza litera wielka, ilość pusta). Wpisanie ręczne działa jak dotąd.
- **Gdzie:** `src/components/study/SiteShortagesPanel.tsx` (`useDictation`, `listRef`, przycisk mikrofonu w formularzu). Logika dodawania bez zmian: `addShortage` w `src/lib/study/shortages.ts`.
- **Ograniczenie:** rozpoznawanie mowy zależy od przeglądarki (przycisk pojawia się tylko, gdy jest obsługiwane). Słowo „dokupić” zostaje w treści. Brak, którego nie da się zapisać na liście (nie wybrano budowy albo lista jest pełna), trafia do treści wpisu jako „Braki: …”, a komunikat o tym mówi (B6, 2026-12-23; `spokenEntryApply.test.ts`). Ilość trzeba wpisać ręcznie.
- **Testy:** `e2e/site-shortages.spec.ts`, `e2e/site-card-mobile.spec.ts` (ręczne dodawanie) 4/4; jednostkowe `study` 57/57. Dyktowania głosem nie ma w e2e (brak mowy w headless).

## Praca — „Do notatki” bez duplikatów (Faza 0.2, 2026-10-22)

- **Co robi:** notatka z tematu (Tablica → „Do notatki”) ma stałe id `study-topic-<temat>`. Drugie kliknięcie pokazuje „już istnieje” zamiast tworzyć kopię. Dwa telefony tworzą tę samą notatkę, a nie dwie.
- **Gdzie:** `src/lib/study/toNote.ts` (`topicNoteId`, domyślne id w `topicToNote`); `src/components/study/StudyBoard.tsx` (sprawdzenie `yjsStore.notesMap`).
- **Ograniczenie:** notatka w koszu też blokuje ponowne utworzenie; przywrócenie z kosza działa.
- **Testy:** `e2e/study-topic-note.spec.ts`.

## Praca — pełna lista braków w wpisie z dyktowania (Faza 0.3, 2026-10-22)

- **Co robi:** gdy wypowiedź dodaje braki do budowy, a lista ma już 40 pozycji, arkusz wpisu pokazuje błąd z liczbą nieodłożonych braków. Wcześniej nowe pozycje znikały po cichu, a komunikat mówił, że zostały dodane.
- **Gdzie:** `src/components/study/JournalEntrySheet.tsx` (pętla z licznikiem `rejected` przy `SHORTAGES_MAX`).
- **Ograniczenie:** komunikat sukcesu nadal wymienia wszystkie pozycje z wypowiedzi, także odrzucone. Pozycje dodane przez innego peera przy 40 limicie nadal mogą zniknąć z widoku — to osobna pozycja w planie (Faza 2).

## Praca — przypomnienie „bez protokołu próby” z akcją (Faza 0.4, 2026-10-22)

- **Co robi:** przypomnienie „montaż bez protokołu próby” ma przycisk „Dodaj próbę”. Otwiera arkusz wpisu z tą budową i tematem próby (`proba-wody`). Wcześniej przycisk tylko filtrował listę.
- **Gdzie:** `src/components/study/StudyJournal.tsx` (`openTestEntry`, gałąź `no-test` w `ReminderRow`); reguła przypomnienia w `src/lib/study/reminders.ts`.
- **Testy:** `e2e/study-test-reminder.spec.ts`; cały `study.spec.ts` 30/30.

## Praca — braki: fokus i komunikat dla czytnika (Faza 1.1, 2026-10-22)

- **Co robi:** po zmianie statusu braku czytnik ogłasza nowy stan („Złączka 20: Zamówione”). Po usunięciu braku fokus wraca do pola „Czego brakuje”, zamiast ginąć na początku strony.
- **Gdzie:** `src/components/study/SiteShortagesPanel.tsx` (`announce` + `role="status"`, `addRef`, `remove`).
- **Testy:** `e2e/site-shortages.spec.ts` (3/3).

## Praca — tablica: fokus po przesunięciu tematu (Faza 1.2, 2026-10-22)

- **Co robi:** strzałka przesuwa temat do innej kolumny i fokus zostaje na tej samej karcie. Wcześniej karta była odmontowywana, a fokus ginął na początku strony.
- **Gdzie:** `src/components/study/StudyBoard.tsx` (`moveTo` + `tabIndex={-1}` na `li[data-topic]`).
- **Testy:** `e2e/study-board-focus.spec.ts`; `study.spec.ts` przechodzi.

## Praca — arkusz wpisu: fokus na tytule po otwarciu (Faza 1.3, 2026-10-22)

- **Co robi:** po otwarciu arkusza „Wpis z budowy” fokus idzie na tytuł. Na telefonie pole tekstu nie wywołuje klawiatury od razu, a czytnik zaczyna od nazwy arkusza.
- **Gdzie:** `src/components/study/JournalEntrySheet.tsx` (`titleRef`, `onOpenAutoFocus`).
- **Testy:** `e2e/entry-sheet-focus.spec.ts`; `e2e/journal-*.spec.ts` 8/8.

## Praca — przyciski usuwania na dotyku 44 px (Faza 1.4–1.5, 2026-10-22)

- **Co robi:** usuwanie dokumentu z karty budowy i usuwanie lokalizacji wpisu mają na ekranie dotykowym 44 px. Wcześniej 36 px i ok. 34 px.
- **Gdzie:** `src/components/study/SiteDocsPanel.tsx` (`coarse:h-11 coarse:w-11`); `src/components/study/JournalEntrySheet.tsx` (przycisk lokalizacji: `coarse:size-11`, ujemny margines, wysokość wiersza bez zmian).
- **Testy:** `e2e/site-docs.spec.ts` (@mobile: pomiar 44×44). Lokalizacja: `e2e/journal-geo.spec.ts` przechodzi, ale rozmiaru przycisku nie mierzy.

## Praca — dostępność: wybór budowy przy wejściu i ikony quizu (Faza 1.6–1.7, 2026-10-22)

- **Co robi:** wybór budowy w „Przed wejściem” to grupa przycisków z `aria-pressed` (zamiast niepełnego `radiogroup` bez strzałek). Ikony poprawnej i błędnej odpowiedzi w quizie mają rolę `img`, więc czytnik je zapowiada.
- **Gdzie:** `src/components/study/EntryCheck.tsx`; `src/components/study/QuizPanel.tsx`.
- **Testy:** `e2e/entry-check.spec.ts` (1/1); `study.spec.ts` i `today-study.spec.ts` przechodzą.

## Praca — alt zdjęć i cele dotyku na /praca (Faza 1.8–1.9, 2026-10-22)

- **Co robi:** zdjęcia we wpisie mają numerowany tekst alternatywny ("Zdjęcie 2 z 3 we wpisie"). Pusty stan dziennika ma przyciski „Dodaj wpis” i „Nowa budowa” o wysokości 44 px na dotyku.
- **Gdzie:** `src/components/study/JournalEntrySheet.tsx` (alt z indeksem); `src/components/study/StudyJournal.tsx` (`coarse:h-11` w pustym stanie).
- **Testy:** `e2e/touch-targets.spec.ts` — nowy test „praca: zakładki działu i „Dodaj wpis”” (@mobile), pełny plik 3/3; `e2e/journal-photos.spec.ts` przechodzi.

## Praca — limit braków: 40 najnowszych (Faza 2.1–2.2 z 2026-10-22, 1.12 planu 2026-10-24)

- **Co robi:** budowa pokazuje najwyżej 40 braków. Gdy w dokumencie jest więcej (np. dopisane na dwóch telefonach naraz), zostaje 40 najnowszych: najpierw chowają się dostarczone (od najdawniej zmienionych, `changed`, inaczej `at`), dopiero potem najstarsze (`at`). Widoczne zostają w swojej kolejności. Pełna lista (40) zamiast pola dodawania pokazuje „Lista pełna (40). Usuń dostarczone…”, a nadmiar — „Ponad 40 braków: N nie widać — najpierw chowają się dostarczone, potem najstarsze”. Decyzja właściciela z 24.10 (wcześniej zostawało 40 pierwszych w kolejności wejścia, czyli najstarsze).
- **Gdzie:** `cleanShortagesCounted` w `src/lib/study/shortages.ts` (lista + `dropped`); `droppedShortages` w `store.ts` liczy nadmiar z surowego dokumentu (`shortagesDropped`); komunikaty w `SiteShortagesPanel.tsx`.
- **Dlaczego bezpieczne dla danych:** przycinanie jest tylko w odczycie. Składanie list z mapy (`composeSiteLists`) nie przycina, a zapis listy (`setSiteShortages` → `writeListItems`) zapisuje różnicę względem listy widocznej w panelu i kasuje tylko pozycje, które w niej były — ukryte zostają w dokumencie i wracają po usunięciu innych. Starsza wersja aplikacji przycina odwrotnie (pierwsze 40), ale też tylko w odczycie, więc obie wersje nie kasują sobie pozycji.
- **Ograniczenia:** dodanie nowego braku przy pełnej liście jest dalej zablokowane (`addShortage`, dyktowanie liczy odrzucone); reguła „najnowsze” dotyczy tylko nadmiaru z dokumentu. Kopia zapasowa zapisuje listę po przycięciu.
- **Testy:** `src/lib/study/shortages.test.ts` („limit 40 zostawia najnowsze”: najstarszy odpada, dostarczone przed najstarszymi; `cleanShortagesCounted`), `src/lib/study/siteItems.test.ts` (składanie nie przycina), `src/components/study/SiteShortagesPanel.test.tsx` (pełna lista, licznik ukrytych); `e2e/site-shortages.spec.ts`.

## Praca — porządki w stanie danych (Faza 2.3–2.5, 2026-10-22)

- **2.3 replaceAll:** zachowanie „zastępuje cały stan” było już pokryte testem w `yStudy.test.ts` ("replaceAll zastępuje wszystko…"). Bez zmian.
- **2.4 (częściowo):** z `JournalEntrySheet` wyciągnięto czystą funkcję `addShortagesFromDictation` (`lib/study/shortages.ts`): dopisuje braki z wypowiedzi i zwraca liczbę odrzuconych przy pełnej liście. Testy w `shortages.test.ts`. Reszta komponentu (906 linii) bez zmian — kolejne kroki to osobne funkcje z tego samego pliku.
- **2.5:** siedem powtórzeń `siteDirectory(...).find((x) => x.id === id)` w `store.ts` zastąpiono helperem `findSite(s, id)`. Zachowanie bez zmian.
- **Testy:** `src/lib/study` + `src/components/study` 387/387; `e2e/journal-*.spec.ts` i `e2e/site-shortages.spec.ts` 11/11.

## Praca — licznik braków ukrytych ponad limit (Faza 2.2, 2026-10-22)

- **Co robi:** gdy budowa ma więcej niż 40 braków (także od innego urządzenia), panel pokazuje ostrzeżenie z liczbą ukrytych pozycji i wyjaśnieniem, które się chowają (dostarczone, potem najstarsze — patrz „limit braków: 40 najnowszych”).
- **Gdzie:** `src/lib/study/store.ts` (`droppedShortages`, `getStudy` dokłada `shortagesDropped`); `src/lib/study/yStudy.ts` (pole pochodne w `StudyState`, nie zapisywane); `src/components/study/SiteShortagesPanel.tsx`.
- **Ograniczenie:** licznik policzony z dokumentu przed przycięciem.
- **Testy:** `src/components/study/SiteShortagesPanel.test.tsx` (ostrzeżenie); `src/lib/study` 352/352 razem z panelem.

## Praca — reguły arkusza wpisu wydzielone (Faza 2.4, 2026-10-22)

- **Co robi:** komunikaty po zapisie (nowy wpis, poprawka), cofnięcie tematu do powtórki po edycji i propozycja lokalizacji budowy są liczone w czystych funkcjach. Zachowanie bez zmian.
- **Gdzie:** `src/lib/study/entrySheetRules.ts` (`newEntryMessage`, `editSavedMessage`, `editDemotesTopic`, `shouldOfferSiteGeo`); `src/components/study/JournalEntrySheet.tsx` (`submit`, `saveEdit` ich używają).
- **Testy:** `src/lib/study/entrySheetRules.test.ts` 6/6; `e2e/journal-*.spec.ts`, `entry-sheet-focus`, `journal-geo` 9/9.
- **Stan 2026-12-15:** `JournalEntrySheet.tsx` ma ok. 400 linii — dyktowanie, zdjęcia i szkice zostały wydzielone w późniejszych krokach (P5 planu rozwoju zamknięte bez zmian w kodzie).

## Praca — egzamin próbny i plan na dziś w raporcie (P-3, P-5, 2026-10-26)

- **Egzamin próbny (P-3):** przycisk „Egzamin próbny” w zakładce Quiz (`QuizPanel.tsx`). Ogólny sprawdzian działu bez nazwy egzaminu (decyzja P-3). 20 pytań ze wszystkich tematów (`EXAM_SIZE`), limit 30 min (`EXAM_SECONDS`), zegar w nagłówku pytania. W trakcie nie ma informacji, czy odpowiedź była dobra, ani wyjaśnień. Nie zmienia powtórek (SRS), tablicy ani serii. Po końcu (ostatnie pytanie albo czas) wynik: liczba dobrych, czas, wynik po tematach i przycisk „Ćwicz słabe tematy” (zakres `topics`). Nieodpowiedziane liczą się jako błędne.
- **Historia wyników:** każdy egzamin zapisuje się w Yjs (`studyExams`, mapa id → wynik; `recordExam` w `yStudy.ts`, wrapper `recordExam` w `store.ts`). Trzymane ostatnie `EXAM_KEEP` = 30 wyników. Wynik trafia też do kopii (pole `exams` w `StudyDump`, scalanie po id przy `mergeIn`). Na ekranie startowym quizu pokazany jest ostatni wynik. Pełnej historii w statystykach jeszcze nie ma (plan 4.2 mówi „w statystykach” — do zrobienia).
- **Gdzie:** `src/lib/study/exam.ts` (`examResult`, `weakTopicsOf`, `cleanExam`, `keepLatestExams`, stałe), `src/components/study/QuizPanel.tsx` (`startExam`, `finishExam`, zegar, widok wyniku), `src/lib/study/yStudy.ts` i `store.ts` (zapis, kopia, odczyt).
- **Testy:** `src/lib/study/exam.test.ts` (wynik, słabe tematy, walidacja, limit wyników), `src/lib/study/yStudy.test.ts` (zapis w Yjs, limit 30), `e2e/exam.spec.ts` (20 pytań bez podpowiedzi, wynik po tematach, zapis w „Ostatni egzamin”; zegar po 31 min kończy egzamin z 0/20).
- **Ograniczenia:** egzamin nie jest rundą: nie liczy się do serii ani do „Najlepszego wyniku”. Przerwanie w połowie nie zapisuje wyniku.

- **Plan na dziś w raporcie dnia (P-5):** pozycje planu odhaczone danego dnia trafiają do raportu jako wiersz „Zrobione: …” (`report.ts`, `ReportDay.done`, `buildJournalReport`). Dzień, w którym jest tylko odhaczony plan, też wchodzi do raportu. Pozycje spoza zakresu dat są pomijane. Zrobione są uwzględnione w tekście raportu (`reportBody`); widok w interfejsie raportu jeszcze ich nie pokazuje.
- **Test:** `src/lib/study/report.plan.test.ts` (dzień z samym odhaczeniem, zakres dat).
- **Commit:** niezacommitowane (do commita po zielonym e2e).

## Praca — podpis zdjęcia jako dane (P-1, 2026-10-26)

- **Co robi:** podpis zdjęcia zapisuje się w danych wpisu (`captions`: ref zdjęcia → tekst, ≤ 80 znaków) i pokazuje pod paskiem zdjęć. Zdjęcie w magazynie się nie zmienia. Podpis wypala się w pliku dopiero przy eksporcie ZIP budowy (`buildSiteZip`, z datą wpisu). Można go poprawić i usunąć („Usuń podpis”) bez utraty zdjęcia.
- **Stare zdjęcia** z wypalonym podpisem zostają bez zmian (nie mają wpisu `captions`).
- **Gdzie:** `src/lib/study/yStudy.ts` (`cleanCaptions`, pole w `cleanEntryParts`/`cleanEntry`, klucz w `JOURNAL_ENTRY_KEYS`); `src/lib/study/draft.ts`, `entrySheet.ts`, `store.ts` (pole szkicu i wpisu); `src/components/study/JournalEntrySheet.tsx` (`saveCaption`); `src/components/study/PhotoStrip.tsx`; `src/lib/study/report.ts` (`captionsOf`); `src/lib/study/siteZip.ts` (wypalenie).
- **Ograniczenia:** wypalenie wymaga przeglądarki z `createImageBitmap` (bez niej ZIP idzie z oryginałem). Udostępnianie pojedynczego zdjęcia i wydruk nie wypalają podpisu (tylko ZIP). Równoległa edycja podpisów z dwóch urządzeń: ostatni zapis wygrywa dla całej mapy.
- **Testy:** `src/lib/study/captions.test.ts`; e2e `e2e/journal-photos.spec.ts` (zapis podpisu, zdjęcie bez zmian).

## Praca — odchudzanie zdjęć zakończonej budowy (P-4, 2026-10-26)

- **Co robi:** „Do archiwum” przy budowie otwiera potwierdzenie. Pole „Zapisz paczkę ZIP i zmniejsz zdjęcia do miniatur (800 px)” jest domyślnie wyłączone. Gdy je zaznaczysz, najpierw powstaje paczka ZIP budowy (`zip()`), a dopiero po jej zapisaniu zdjęcia wpisów budowy zamieniają się na miniatury JPEG (dłuższy bok 800 px). Oryginały zostają tylko w ZIP. Bez zapisanej paczki archiwizacja nie zmniejsza zdjęć. Bez zaznaczenia archiwizacja działa jak dawniej.
- **Bez „Cofnij”:** zmiana jest nieodwracalna, dlatego najpierw ZIP. Oryginały znikają z magazynu przy odśmiecaniu (`collectGarbage`, karencja 7 dni), bo nieużywane bajty nie są kasowane natychmiast.
- **Gdzie:** `src/lib/study/photoShrink.ts` (`shrinkDimensions`, `shrinkSitePhotos`), `swapEntryImages` i `withSwappedImages` w `journalActions.ts`: na świeżym wpisie podmieniają tylko klucze zdjęć (`images`, `captions`, `dimensions`, `drawnFrom`, `testPhoto`), reszta pól zostaje; `src/components/study/SiteCardDialog.tsx` (`zip()` zwraca wynik, `toggleArchive`, `doArchive`, dialog z polem).
- **Ograniczenia:** oryginałów sprzed rysunku i zdjęć „po naprawie” archiwizacja nie zmniejsza, bo ZIP ich nie zawiera. Wpisy wiążą się z budową przez `siteId` (wpisy bez `siteId` sprzed kart nie są zmniejszane). Miniatury wymagają przeglądarki z `createImageBitmap`. Ścieżka ze zdjęciami nie ma e2e (test tylko wymiarów i istniejący test archiwizacji z potwierdzeniem).
- **Testy:** `src/lib/study/photoShrink.test.ts`, `audyt2312.store.test.ts` („D1”: żadne inne pole się nie zmienia); `e2e/study.spec.ts` (archiwizacja z potwierdzeniem).

## Praca — plan na dziś budowy (P-5, 2026-10-26)

- **Co robi:** w karcie „Przed wejściem” (Dziś, „Przed wejściem na budowę”) jest sekcja „Plan na dziś”: 3–5 zadań na budowę. Dodajesz zadanie, odhaczasz je w ciągu dnia (pozycja się przekreśla), usuwasz kosz-ikoną. Niezrobione zostają na kolejne dni. Zrobione wczoraj znikają z widoku, bo dzień się skończył.
- **Dane:** nowy rodzaj listy karty budowy `todo` w `siteItems` (klucz mapy na pozycję, pole karty `plan`). Pozycja: `{ id, text ≤ 80, at, doneAt? }`, najwyżej 5. Zapis przez `setSitePlan` (`store.ts`) z bazą z karty, tak jak etapy i serwis.
- **Gdzie:** `src/lib/study/planItems.ts` (czyszczenie, `activePlanItems`); `src/lib/study/siteItems.ts` (rodzaj `todo`, składanie listy); `src/lib/study/sites.ts` (pole `plan`); `src/lib/study/store.ts` (`setSitePlan`); `src/components/study/SitePlan.tsx`; `src/components/study/EntryCheck.tsx` (wstawienie sekcji).
- **Nie zrobione z planu 2.6:** „Zrobione” w raporcie dnia (raport nie czyta jeszcze planu). Przypomnienie „wieczorem dzień wcześniej” (plan jest dostępny o każdej porze, bez powiadomienia).
- **Testy:** `src/lib/study/planItems.test.ts` (czyszczenie, widok dnia); `src/lib/study/siteItems.plan.test.ts` (składanie z mapy); e2e `e2e/site-plan.spec.ts` (dodanie, odhaczenie, zapis po przeładowaniu).

## Praca — ocena powtórki „Powtórz jutro / Umiem” (plan mobile E1, 2026-10-28; nazwy P6 planu rozwoju, 2026-12-15)

### Co robi
- Po odpowiedzi na pytanie quizu (runda, nie egzamin) pod objaśnieniem pojawia się pytanie „Jak poszło?” i dwa przyciski: **Powtórz jutro** i **Umiem** (do 2026-12-15 „Od nowa” i „Dobrze” — przegląd `ux-heuristics` pokazał, że „Od nowa” wyglądało jak restart rundy; P6 planu rozwoju). Domyślnie zaznaczony jest wynik odpowiedzi (poprawna = Umiem). Grupa ma nazwę z pytania (`aria-labelledby`, `QuizRound.tsx`). Stuknięcie drugiego przycisku zmienia ocenę, która trafia do powtórek (SRS).
- Liczniki „poprawne” w wyniku rundy zostają takie jak dotąd (liczą odpowiedzi, nie oceny).

### Gdzie jest
- `src/components/study/QuizPanel.tsx` — stan `grades` (id pytania → ocena), reset przy każdej rundzie i egzaminie, grupa przycisków `aria-label="Ocena powtórki"` pod blokiem `reveal`, zapis w `next()`.
- `src/lib/study/srs.ts` — `reviewCard` bez zmian (model q 4 / q 1).

### Jak działa i dlaczego
- Ocena jest jednym stuknięciem po pokazaniu wyniku. Domyślny wybór to wynik odpowiedzi, więc zwykła runda nie wymaga dodatkowego kroku. Przyciski pojawiają się tylko przy objaśnieniu (`reveal`), a nie w egzaminie (`examEnd === null`).
- Wybrano wariant „Od nowa / Dobrze” (dwa wyniki). Trzy oceny („trudne / dobrze / łatwe”) z planu odłożone. Przy dwóch wynikach nie ma q 5. Pierwotnie wzrostu łatwości nie dodano (dobra odpowiedź zostawiała łatwość bez zmian, jak w czystym SM-2). **Od 2026-11-06 (P4.1) dobra odpowiedź podnosi łatwość o 0,1** (`EASE_GOOD_STEP`, sufit `EASE_MAX` = 5), bo bez wzrostu łatwość mogła tylko spadać. Od 2026-11-06 dobra odpowiedź podnosi łatwość o 0,1, a od P-6 (FSRS) łatwość nie wpływa już na terminy (zob. wpis o powtórkach).

### Ograniczenia i pułapki
- Ocena istnieje tylko w pamięci komponentu do końca rundy. Po wyjściu z rundy nie ma zapisu „niezaliczone” poza wynikiem z `recordRound`.
- Brak e2e tego przepływu (zgodnie z zasadą „e2e tylko na prośbę”).

### Testy
- `src/lib/study/**` i `src/components/study/**` (Vitest): 66 plików, 493 testy, zielone. Brak osobnego testu dla samych przycisków.
- `tsc` i ESLint dla `QuizPanel.tsx`: czysto.

### Commit
- Patrz historia (`git log --oneline -1`), commit „Plan mobile: ocena powtórki…”.

## Nauka — ostrzeżenie o małej puli w egzaminie (plan mobile C2 / P4.3, 2026-10-28)

### Co robi
- Gdy pula pytań jest mniejsza niż 20 (rozmiar egzaminu), pod przyciskiem „Egzamin próbny” pojawia się ostrzeżenie: „W puli jest tylko N pytań — egzamin będzie krótszy niż 20.”

### Gdzie jest
- `src/components/study/QuizPanel.tsx` — blok `data-testid="exam-pool-warning"` nad statystykami rundy, warunek `lists.questions.length < EXAM_SIZE`.

### Jak działa i dlaczego
- Egzamin już wcześniej brał tyle pytań, ile było w puli, bez informacji. Ostrzeżenie pokazuje to przed startem.

### Testy
- Istniejące testy `src/components/study/**` zielone. Brak osobnego testu dla samego ostrzeżenia.

## Praca — pierścień postępu serii (plan mobile D3, 2026-10-28)

### Co robi
- Kafelek „Seria” ma pierścień: 7 dni z rzędu zapełnia go całkowicie.

### Gdzie jest i uwagi
- `src/components/study/StudyStats.tsx` — `Tile` z opcjonalnym `ring` (0–1), stała `STREAK_GOAL = 7`.
- Siatka 12 tygodni już istniała (`studyDaysGrid`, `StudyStats.tsx`). Nie uogólniałem jej do `ActivityHeatmap`, bo nie ma drugiego odbiorcy.

## Praca: „Jesteś przy budowie” (P2.10, decyzja P-11 — włączana w Ustawieniach)

- **Co robi.** Gdy włączone w Ustawieniach → Ogólne → „Praca i Grafik” (domyślnie wyłączone), przy otwarciu aplikacji jedno odczytanie położenia (bez śledzenia w tle). Jeśli stoisz w promieniu 300 m od budowy z zapisaną lokalizacją i nie ma jeszcze wejścia na tę budowę dziś, pojawia się dymek „Jesteś przy budowie „X””, z akcją **Wchodzę** (zapisuje wejście jak w karcie kontrolnej). Pytanie jest raz dziennie.
- **Gdzie.** `src/lib/study/siteArrival.ts` (`arrivalSite`, czysta logika), `src/lib/study/siteArrivalPrefs.ts` (preferencja, klucz `kaczy.study.siteArrival.v1`, domyślnie wyłączona), `src/components/study/SiteArrivalPrompt.tsx` (jednorazowe `getCurrentPosition`, dymek), montowany lazy w `src/pages/Index.tsx` obok `DailyReportNudge` (`src/pages/indexViews.ts`), przełącznik w `src/components/settings/GeneralSettings.tsx`.
- **Jak działa.** Lokalizacja budowy (`SiteCard.geo`) jest zapisywana przez „Tu jestem” w arkuszu wpisu i akcję „Zapisz lokalizację budowy” (`setSiteGeo`). Dzień zapytania zapisany w `kaczy.study.siteArrivalAsked.v1`, więc po pierwszym sprawdzeniu nie pytamy ponownie tego dnia (także po odświeżeniu). Odmowa lokalizacji = cisza, bez komunikatu.
- **Prywatność.** Położenie zostaje w przeglądarce, nie idzie na serwer ani do raportu. Brak zgody w przeglądarce nie blokuje aplikacji.
- **Ograniczenia.** Budowy bez zapisanej lokalizacji są pomijane. Promień 300 m (`NEAR_SITE_M`). Przy słabym GPS (`accuracy`) wybór może być przypadkowy; dymek zawsze pyta, więc użytkownik decyduje.
- **Testy.** Vitest: `src/lib/study/siteArrival.test.ts` (5 testów). E2E: `e2e/site-arrival.spec.ts` (zapis budowy z lokalizacją przez UI, włączenie, przeładowanie, „Wchodzę”; oraz brak dymku, gdy wyłączone).

## Praca: Nauka — nowe pytania dziennie, często mylone, fiszki (NA1–NA4, 2026-12-23)

- **Co robi.** Na ekranie quizu wybierasz „Nowe pytania dziennie” (bez nowych, 3, 5 albo 10); dochodzą do rundy „Na dziś” po zaległych powtórkach. Pytanie z czterema i więcej pomyłkami pokazuje po odpowiedzi podpowiedź „Często mylone” z przyciskiem „Notatka tematu”, a w statystykach dopisek „często mylone”. W „Moich pytaniach” można dodać fiszkę: samo pytanie i odpowiedź. W quizie jest „Pokaż odpowiedź”, potem „Nie umiem” albo „Umiem”.
- **Limit dzienny.** Nowe pytanie zużywa limit w dniu pierwszej odpowiedzi (`first` w `ReviewCard`), także gdy tego samego dnia padnie kolejna odpowiedź (audyt B14, 2026-12-23). Karta bez `first` (sprzed zmiany) liczy się po staremu: dziś i jedna odpowiedź.
- **Gdzie.** `learnActions.ts` (`newToday`), `learnPrefs.ts` (`newPerDayStore`, klucz `kaczy.study.newPerDay.v1`), `srs.ts` (`LEECH_LAPSES`), `custom.ts` (puste `wrong` = fiszka), `quiz.ts` (`isFlash`, `FLASH_MISS`); `QuizPanel.tsx`, `QuizStart.tsx`, `QuizRound.tsx`, `LeechHint.tsx`, `CustomQuestionsDialog.tsx`, `StudyStats.tsx`.
- **Jak działa.** Nowe to pytania bez karty powtórek, własne przed wbudowanymi. Limit zmniejszają pytania zaczęte dziś, także w zwykłej rundzie. Ocena fiszki jest odpowiedzią na pytanie, więc liczy się do wyniku rundy i powtórek. Fiszki nie wchodzą do egzaminu próbnego. „Notatka tematu” zakłada notatkę, a otwiera ją dopiero przycisk w dymku, żeby nie przerwać rundy.
- **Ograniczenia.** Karta nie ma daty pierwszej odpowiedzi, więc pytanie zaczęte dziś i powtórzone tego samego dnia przestaje zajmować limit. Licznik „Na dziś” na innych ekranach pokazuje same powtórki. Wersja aplikacji sprzed NA3 nie pokazuje fiszek, ale ich nie usuwa. Własny temat nie ma gotowej notatki, więc zostaje sama podpowiedź. Import .md nie obsługuje fiszek.
- **Testy.** `learnQueue.test.ts`; e2e `study-flashcards.spec.ts` (390 px, axe). `today-study.spec.ts` ma stały los i czeka na stan zapisu zamiast na napis „Zapisano” (NA4).
- **Commit.** `6823213c`, 2026-12-23.

## Praca: przypomnienie o terminie zlecenia i miesiąc w przeglądzie wycen (KW3, KW4, 2026-12-23)

- **Co robi.** Umówione zlecenie własne z terminem daje powiadomienie o 18:00 dnia poprzedniego: „Jutro 14:00: Kowalski kran”; stuknięcie otwiera kartę budowy. W „Zleceniach” strzałki przy podsumowaniu wycen pokazują poprzednie miesiące.
- **Gdzie.** `src/lib/push/schedule.ts` (`PushInput.jobs`, `JOB_EVE_HOUR`, kategoria `zlecenia`), `push/shown.ts` (`pushKey.job`, prefiks `j:`), `PushScheduleSync.tsx`, `reminders/nativePlan.ts` (nazwa grupy w Androidzie); `quoteReview.ts` (`shiftMonth`, `monthLabel`), `JobsDialog.tsx`.
- **Jak działa.** Klucz powiadomienia zawiera termin, więc przełożone zlecenie przypomina od nowa. Kategorię „Jutro termin zlecenia własnego” można wyłączyć w Ustawieniach; godziny ciszy obowiązują jak przy innych. Przegląd pamięta przesunięcie od bieżącego miesiąca, nie sam miesiąc, i nie idzie w przyszłość.
- **Ograniczenia.** Zlecenie umówione po 18:00 na następny dzień nie dostaje przypomnienia. Powiadomienie wymaga włączonych powiadomień na urządzeniu. Podsumowanie wycen jest widoczne od pierwszej wysłanej wyceny, także w miesiącu z samymi zerami.
- **Testy.** `push/schedule.test.ts` („termin zlecenia własnego”), `quoteReview.test.ts`, `JobsDialog.test.tsx`; e2e `quote.spec.ts`.
- **Commit.** `6c93bc15`, 2026-12-23.

## Praca: brak przypisany do miejsca i raport bez lokalizacji (PR5, PR6, 2026-12-23)

- **Co robi.** Przy braku materiału, gdy budowa ma pomieszczenia, jest wybór miejsca: cała budowa, pomieszczenie albo punkt („Łazienka, Umywalka”). Miejsce trafia do kopiowanej listy i do raportu: „Syfon: 2 (Łazienka, Umywalka) — brakuje”. W oknie raportu, gdy któryś wpis ma lokalizację, jest przełącznik „Linki do map przy wpisach”; wyłączony usuwa współrzędne z tekstu, wydruku i paczki ZIP.
- **Gdzie.** `src/lib/study/shortages.ts` (`place`, `setShortagePlace`, `shortagePlaces`), `SiteShortagesPanel.tsx`; `ReportOptions.geo` w `report.ts`, `reportPrefs.ts` (`reportGeoStore`, klucz `kaczy.study.reportGeo.v1`), `JournalReport.tsx`, `useSiteCardActions.ts` (ZIP).
- **Jak działa.** Miejsce jest zapisane jako tekst, nie id, więc zostaje w raporcie po usunięciu punktu. Współrzędne odpadają przy składaniu raportu, więc żaden wariant ich nie dostaje.
- **Ograniczenia.** Zmiana nazwy pomieszczenia nie zmienia miejsca w zapisanych brakach. Przełącznik map działa na tym urządzeniu i domyślnie jest włączony. Samo zdjęcie zapisane przez aplikację nie jest tu zmieniane.
- **Testy.** `shortages.test.ts`, `report.test.ts`; e2e `site-shortages.spec.ts` („PR6”).
- **Commit.** `b4f47d4a`, 2026-12-23.

## Praca: usterki ze statusem (P2.3, decyzja P-7: rozbudowany problem)

- **Co robi.** Problem (wpis `problem`, nierozwiązany) dostaje odpowiedzialnego, termin i zdjęcia przed (zdjęcia wpisu) i po naprawie. W karcie budowy jest sekcja „Usterki (N)” z listą otwartych usterek tej budowy: pole „Odpowiedzialny” (zapis po wyjściu z pola), data „Termin” (zapis od razu), status terminu („termin za N dni”, „dziś”, „po terminie N dni” — czerwony), miniatury „Przed” i „Po” (stuknięcie otwiera galerię), przycisk „Zdjęcie po naprawie” (aparat) i „Naprawione”, które zamyka usterkę z „Cofnij” (B1, 2026-12-23). Zamknięte są w zwiniętej liście „Naprawione (N)” z datą i „Otwórz ponownie” (`fixedFaults` w `faults.ts`). Usterka ma stan „Do naprawy”, „W naprawie” albo „Do sprawdzenia” z datą zmiany (PR2). Kafel „Usterka” na Budowie robi zdjęcie i od razu zapisuje osobną usterkę; „Opisz” w dymku otwiera kartę, gdzie opis wpisuje się w polu zamiast tytułu (PR1). Pod kaflami wiersz „2 usterki · 1 po terminie · 1 do sprawdzenia” prowadzi do panelu. „PDF” w nagłówku panelu robi listę usterek ze zdjęciami przed i po (PR3). W protokole odbioru każda uwaga ma odpowiedzialnego, termin i liczbę zdjęć po naprawie.
- **Gdzie.** Model: `src/lib/study/yStudy.ts` (`JournalEntry.owner`, `due`, `after`; `FAULT_OWNER_MAX`, `FAULT_AFTER_MAX`; `setFault`; `cleanEntry` i `JOURNAL_ENTRY_KEYS`). Logika: `src/lib/study/faults.ts` (`openFaults`, `faultStatus`, `daysToDue`). Zapis: `src/lib/study/store.ts` (`setProblemFault`). UI: `src/components/study/SiteFaultsPanel.tsx`, montowany w `SiteCardDialog.tsx` pod panelem braków; wspólne pola `FaultFields.tsx` (też panel pinezki na planie); kafel i wiersz w `SiteHome.tsx`; „Opisz” w `StudyView.tsx`. PDF: `src/lib/study/faultsPdf.ts` (`faultRows`, `buildFaultsPdf`, `FAULT_PDF_PHOTOS`). Protokół: `src/lib/study/handover.ts` (`HandoverRemark` z `owner`, `due`, `photosBefore`, `photosAfter`; tekst w `handoverText`), `src/components/study/HandoverPaper.tsx`.
- **Jak działa.** Zdjęcie „po” idzie tą samą drogą co zdjęcie wpisu (`prepareImage` do 2 MB, `imageStore.putBlob`) i trafia do `after` (`addFaultAfter`, na świeżym wpisie), a `images` zostaje zdjęciami przed. `after` jest listą `Y.Array` jak `images`, więc zdjęcia z dwóch telefonów zostają oba (D5 audytu, 2026-12-23). Pusty odpowiedzialny i zły termin (nie `YYYY-MM-DD`) kasują pole zamiast zapisywać śmieć. Usterka bez terminu nie jest przeterminowana. Stan to pola wpisu `faultStage` (`fixing`, `check`; brak = do naprawy) i `faultStageAt`; „Naprawione” (`resolved`) jest od nich niezależne. „Otwórz ponownie” (`reopenProblem`) czyści stan, bo naprawa nie wyszła i usterka jest znów „do naprawy”; „Cofnij” oddaje stan i datę naprawy. Zdjęcie z kafla idzie zwykłą kolejką (`photoQueue.ts`, pole `fault`), ale nigdy nie dołącza do serii — każda usterka ma własny stan i termin.
- **Ograniczenia.** PDF bierze do 4 zdjęć „przed” i 4 „po” na usterkę, razem 80; o pominiętych mówi dymek. Starsza wersja aplikacji nie pokazuje stanu naprawy. Zdjęć po naprawie najwyżej 20 na usterkę. Usterka jest otwarta, dopóki nie ma `resolved`; „Naprawione” w karcie i „Oznacz jako rozwiązany” w dzienniku ustawiają to samo pole. Termin to data bez godziny. Brak powiadomień o zbliżającym się terminie (to osobna decyzja).
- **Testy.** Vitest: `src/lib/study/faults.test.ts` (otwarte usterki, status terminu, dni do terminu, czyszczenie pól, stan z datą, wiersze PDF i limit zdjęć), `src/lib/study/handover.test.ts` (uwagi z nowymi polami). E2E: `e2e/site-faults.spec.ts` (odpowiedzialny i termin po przeładowaniu, czerwony status po terminie, zdjęcie po naprawie; usterka z kafla, opis z dymku, stan i PDF).

## Praca: zaznaczanie na planie (P2.7, decyzja P-10 — pinezki dopiero po użyciu)

- **Co robi.** Na miniaturze planu (zdjęcie w „Plany i dokumenty” karty budowy) jest przycisk ołówka „Zaznacz na planie”. Otwiera rysowanie po planie (ten sam `DrawingCanvas` co przy zdjęciach wpisu). Zapisany wynik to **nowy dokument** „nazwa (zaznaczony)” obok oryginału, który zostaje nietknięty. Pinezki x/y na planie zostają na później (P-10: dopiero gdy zaznaczanie będzie używane).
- **Gdzie.** `src/components/study/SiteDocsPanel.tsx` (`startMarking`, `saveMarked`, `closeMarking`, `DrawingCanvas` na końcu panelu). Model i zapis bez zmian: `SiteDoc` w `src/lib/study/siteDocs.ts`, zapis przez `setSiteDocs`, bajty w `imageStore`.
- **Jak działa.** Bajty oryginału idą przez `imageStore.get` do adresu obiektu (zwalnianego przy zamknięciu). Wynik z `DrawingCanvas` (data URL) jest zamieniany na blob, zmniejszany przez `prepareImage` i zapisywany w `imageStore` jako nowy `SiteDoc`. Limit `SITE_DOCS_MAX` obowiązuje też dla zaznaczenia.
- **Ograniczenia.** Zaznaczenie zawsze tworzy kopię; nie edytuje oryginału (zgodnie z planem). Brak pinezek. Rysowanie kreskami, gumka i kolory jak w `DrawingCanvas`.
- **Testy.** E2E: `e2e/site-plan-mark.spec.ts` (narysowanie, zapis, nowy dokument obok oryginału), istniejące `e2e/site-docs.spec.ts` przechodzą (w tym dotykowy test 44 px).

## Praca: numery faktur i wycen się nie powtarzają (krok 2.7, 2026-12-26)

- **Co robi.** Numer usuniętej wyceny nie trafia do innego klienta. Po przywróceniu kopii na telefonie, który nic jeszcze nie wystawił w swojej serii, okno faktury i okno korekty wymagają numeru ostatniego dokumentu; następny jest o jeden wyższy.
- **Gdzie.** `src/lib/ksef/issuedNumbers.ts` (`noteNumber`, `issuedNumbers`, `askAfterRestore`, `useLastUnknown`, `answerLastNumber`), `src/components/study/LastNumberField.tsx` (`useLastNumber`, pole), `InvoiceDialog.tsx`, `CorrectionDialog.tsx`; użycie w `issueLocked` (`invoicesStore.ts`), `ensureQuoteNumber` i `removeJob` (`jobsStore.ts`), `restoreFullBackup` (`backup/merge.ts`).
- **Jak działa.** Klucz `kaczy.study.issuedNumbers.v1`: `{ last: { "FV/A/2026": 12 }, ask?: ["FV", "FK"] }`. Zapamiętane numery dochodzą do listy, z której liczy się następny, więc reguły z `numbering.ts` i `quoteDoc.ts` są bez zmian. Przywrócenie kopii ustawia `ask`; pytanie znika po odpowiedzi albo gdy telefon ma już licznik tej serii.
- **Ograniczenia i pułapki.** Klucz nie wchodzi do kopii, bo starsza kopia cofnęłaby licznik. O numer wyceny aplikacja po kopii nie pyta. Telefon, który wystawiał faktury przed tą zmianą, po przywróceniu kopii zapyta raz. Numer niższy niż najwyższy w aplikacji jest odrzucany.
- **Testy.** `src/lib/ksef/issuedNumbers.test.ts`, `src/lib/fullBackup.test.ts` (przywrócenie ustawia pytanie), `e2e/invoice.spec.ts` („po przywróceniu kopii”).

## Praca: „Dane firmy” na wszystkich dokumentach (krok 2.6, 2026-12-26)

- **Co robi.** Ustawienia → Ogólne → „Dane firmy”: nazwa, NIP, adres, telefon i numer konta w jednym miejscu. Nazwa, NIP, adres i telefon stoją na górze wycen, potwierdzeń wykonania, protokołów, raportów i rozliczeń. Konto jest na rozliczeniu, przy zaliczce na wycenie i przy „Do zapłaty” na potwierdzeniu. Przy pierwszym dokumencie bez nazwy firmy okno „Od kogo jest ten dokument?” prosi o dane; „Bez danych firmy” robi PDF i więcej nie pyta, a zamknięcie okna przerywa robienie PDF-u.
- **Gdzie.** `src/lib/study/company.ts` (`Company`, `getCompany`, `saveCompany`, `companyHeader`, `ensureCompany`, `answerCompanyQuestion`), `src/components/study/CompanyFields.tsx` (wspólne pola), `CompanyDialog.tsx` (okno, wstawione w `StudyView.tsx`), `src/components/settings/CompanySettings.tsx`, `PdfWriter.header` w `pdfWriter.ts`.
- **Jak działa.** Nie ma nowego klucza: `Company` składa się z `kaczy.study.companyName.v1`, danych sprzedawcy `kaczy.study.seller.v1` (nowe pola opcjonalne `phone` i `asked`) i `kaczy.study.bankAccount.v1`. Dzięki temu faktura ma te same dane. Buildery PDF nadal dostają `company: string`; dalsze wiersze po znaku nowej linii drukują się małym pismem pod nazwą. `ensureCompany` zwraca `null`, gdy dokument ma nie powstać, i jest wołane przed nadaniem numeru wycenie.
- **Ograniczenia i pułapki.** Konto zostaje na urządzeniu i nie wchodzi do kopii. Zmiana nazwy w „Danych firmy” zmienia też sprzedawcę na fakturze, ale zmiana samego telefonu nie nadpisuje pełniejszej nazwy sprzedawcy. Tekst firmy wchodzi do skrótu dokumentu, więc protokół zrobiony po uzupełnieniu danych ma inny skrót niż wcześniejszy. Błędny NIP blokuje zapis w oknie, w Ustawieniach tylko ostrzega.
- **Testy.** `src/lib/study/company.test.ts`, `src/lib/study/pdfWriter.test.ts` (nagłówek z danymi), `e2e/company.spec.ts` (okno, axe, PDF, faktura, Ustawienia). Inne testy PDF-ów pomijają pytanie przez `skipCompanyQuestion` z `e2e/helpers.ts`.

## Praca: protokół odbioru jako PDF (P2.5, decyzja P-8 — jspdf)

- **Co robi.** W karcie budowy przycisk „PDF protokołu” (obok „Tekst protokołu”). Tworzy plik A4: nagłówek firmy (z Ustawień), tytuł i dane budowy, etapy z datami, próby szczelności, uwagi z odpowiedzialnym i terminem, zdjęcia 2×3 na stronę z podpisem (data albo podpis z wpisu), pola na podpisy wykonawcy i inwestora oraz „Strona N z M”. Na telefonie otwiera systemowe udostępnianie pliku (Web Share), na komputerze pobiera plik „Protokol odbioru - <budowa>.pdf”.
- **Gdzie.** Generator: `src/lib/study/handoverPdf.ts` (`buildHandoverPdf`, `photoPages`, `handoverPdfName`, `sharePdf`). Akcja z zdjęciami z `imageStore`: `src/components/study/useSiteCardActions.ts` (`pdfHandover`). Przycisk: `src/components/study/SiteCardDialog.tsx`. Nazwa firmy: `src/lib/study/companyPrefs.ts` (klucz `kaczy.study.companyName.v1`, pole w Ustawieniach → Ogólne → „Dane firmy”, na urządzeniu, nie w dokumencie Nauki).
- **Czcionka.** jsPDF standardowe fonty nie mają polskich znaków, więc PDF używa Barlow Condensed (OFL, ten sam krój co skórki aplikacji) z `public/fonts/protokol-regular.ttf` i `protokol-bold.ttf`. Pliki zrobione z WOFF `@fontsource` (latin-ext) przez rozpakowanie tabel zlibem i złożenie nagłówka sfnt; sprawdzone, że cmap ma ą, ł, Ś, ż.
- **Budżet paczki.** jsPDF zostaje leniwy (dynamiczny import w `handoverPdf.ts`, jak w `exportPdf.ts`); nowy chunk `jspdf.es.min` dodano do `globIgnores` w `vite.config.ts`, żeby nie wchodził do precache. Czcionki są poza precache i cachowane w czasie wykonania (`pdf-fonts`, CacheFirst), więc działają offline po pierwszym użyciu. Test `bundle.spec` przechodzi (6/6).
- **Ograniczenia.** Zdjęć na protokole najwyżej 12 (jak na wydruku), reszta w paczce ZIP. Raport dnia jako PDF **nie jest zrobiony** — ten sam generator można przełożyć, ale to osobna praca. Brak przeglądu `performance-engineer`: nie dodano nowej zależności, a limity mierzy `bundle.spec`.
- **Testy.** Vitest: `src/lib/study/handoverPdf.test.ts` (podział zdjęć na strony, nazwa pliku). E2E: `e2e/handover-pdf.spec.ts` (pobiera plik o nazwie od budowy, nagłówek `%PDF-`, rozmiar > 2 KB).

## Praca: podpis klienta na protokole odbioru (P2.4, 2026-11-01)

- **Co robi.** W karcie budowy (Papiery → „Protokół odbioru”) przycisk „Podpisz”. Okno protokołu (`HandoverDialog.tsx`, B4, 2026-12-23) zbiera zakres odbioru, podpis i wysłanie: „Wyślij PDF”, „Wyślij tekst”, „Drukuj”; przycisk w karcie dopisuje „podpisany” albo „zmieniono po podpisie”. Okno: imię i nazwisko podpisującego (domyślnie inwestor z karty) i białe pole z linią podpisu i „×”, na którym klient podpisuje się palcem, rysikiem albo myszą. „Wyczyść” czyści pole, „Zapisz podpis” jest aktywne dopiero po narysowaniu czegoś. Podpis stoi nad linią „Inwestor” na wydruku (`Protokół odbioru`) i w PDF-ie, z imieniem i datą pod spodem. Po podpisaniu przycisk mówi „Zobacz podpis”, a po zmianie protokołu „Podpisz ponownie”; okno pokazuje podpis z przyciskami „Usuń podpis” (z „Cofnij”) i „Podpisz ponownie”.
- **Gdzie.** Model i walidacja: `src/lib/study/signature.ts` (`SiteSignature`, `cleanSignature`, `SIGNATURE_NAME_MAX` = 80). Pole karty: `SiteCard.signature` w `sites.ts` (`cleanSite`). Zapis: `setSiteSignature` w `siteActions.ts` (przez fasadę `store.ts`). Pole rysowania: `src/components/study/SignaturePad.tsx` (`SignaturePadHandle.toBlob/clear`). Okno: `SiteSignatureDialog.tsx`. Protokół: `Handover.signature` i `signerLabel` w `handover.ts`, `HandoverPaper.tsx` (`data-handover-signature`), `PdfWriter.signatures(labels, signed?)` w `pdfWriter.ts`, `signatureDataUrl` w `handoverPdf.ts` i `useSiteCardActions.ts`.
- **Jak działa.** PNG podpisu (przezroczyste tło, przycięty do kresek z marginesem 12 px, w gęstości ekranu) idzie do `imageStore.putBlob`; karta budowy w mapie Yjs `studySites` dostaje tylko `{ image: hash, name, at }`. Klucz liczy `signatureRefsIn` w `journalRefs.ts`, dołączone do `journalRefsIn`, więc podpis nie znika przy sprzątaniu magazynu i jedzie w kopii i synchronizacji (mały obraz, zawsze). Na płótnie są tylko kreski — linia i „×” to warstwa DOM, więc nie trafiają do obrazu. Nacisk rysika pogrubia kreskę; palec i mysz piszą stałą grubością. Pole jest białe z granatowym atramentem `#1f2a44` w obu motywach, bo podpis ląduje na papierze. W PDF obraz zaczyna się w miejscu linii drugiego podpisu (szerokość tekstu z `getTextWidth`), mieści się w 60×24 mm.
- **Prywatność (dane osobowe, przegląd `security-reviewer` 2026-11-01).** Podpis jest w karcie budowy i w kopii danych, nie w paczce ZIP budowy ani w tekście protokołu — tekst mówi tylko „Odbiór podpisał: imię, data”. Usunięcie zdejmuje pole z karty na wszystkich urządzeniach (Yjs `delete` + GC dokumentu). Nie usuwa go z: kopii danych i PDF-ów zapisanych wcześniej, logu y-indexeddb do kompakcji, zaszyfrowanego bloba na przekaźniku do wygaśnięcia pokoju. Bajty w `imageStore` sprząta `collectGarbage` przy starcie, najpóźniej 7 dni od zapisu (okres łaski liczy się od `addedAt`), dlatego „Cofnij” przywraca ten sam obraz. Okno mówi o tym wprost. Imię przechodzi przez `cleanSignature`: bez znaków sterujących i przełączników kierunku tekstu (U+202A–202E, U+2066–2069), żeby nie dało się go wizualnie podrobić. PDF bierze obraz tylko jako `image/png` albo `image/jpeg` (klucz z innego urządzenia może wskazywać dowolne bajty); gdy obrazu nie ma (nie dojechał z innego urządzenia), PDF ma linię „Podpisał: imię, data (obraz podpisu niedostępny)”, a dymek ostrzega przed wysłaniem.
- **Ograniczenia.** Podpis jest jeden na budowę (inwestor); wykonawca podpisuje długopisem na wydruku. Brak podpisu z klawiatury — imię w polu tekstowym jest alternatywą, a protokół z pustym polem nadal da się podpisać na papierze. Na telefonie dymki (sonner) mogą na chwilę zasłonić dół pola. Podpis nie ma rozmiaru w danych karty, więc o wysyłce na inne urządzenie decyduje prawdziwy rozmiar bajtów: klucz podpisu jest w `sizeCappedRefsIn` (`src/lib/plans/planRefs.ts`) razem z obrazami planów, a `mayLeaveDevice` nie wypuści spod niego pliku ponad 2 MB (utwardzenie 2026-11-02, test w `src/lib/plans/security.test.ts`). Obca karta nie wymusi więc wysłania dużego pliku przez wskazanie jego hasha.
- **Testy.** Vitest: `src/lib/study/signature.test.ts` (walidacja, imię bez znaków sterujących, karta, protokół i tekst), `src/lib/study/yStudy.test.ts` — „podpis klienta w karcie budowy (P2.4)” (przejście na drugi telefon, klucze w `journalRefsIn`, usunięcie zwalnia klucz). E2E: `e2e/site-handover.spec.ts` — „podpis klienta (P2.4)” (rysowanie myszą, axe WCAG 2.2 AA okna, obraz na wydruku, usunięcie i „Cofnij”).
- **Commit.** `5e0a163` (2026-11-01).

## Praca: raport dnia/tygodnia jako PDF (P2.5, ciąg dalszy)

- **Co robi.** W oknie raportu, w menu „Więcej”, pozycja „PDF raportu (plik)”. Plik ma tę samą treść co tekst raportu (dni, wpisy, kształtki, etapy, braki, do zamówienia, otwarte problemy) i zdjęcia z podpisami (do 24; reszta w paczce ZIP). Nazwa: „Raport - <budowa i daty>.pdf”, bez prefiksu „Raport:”. Na telefonie idzie przez systemowe udostępnianie, na komputerze pobiera plik.
- **Gdzie.** Wspólny zapis PDF (czcionka, łamanie stron, zdjęcia 2×3, podpisy, numery stron): `src/lib/study/pdfWriter.ts` (`PdfWriter`, `photoPages`, `pdfFileName`, `sharePdf`). Protokół (`src/lib/study/handoverPdf.ts`) i raport (`src/lib/study/reportPdf.ts`, `buildReportPdf`, `reportPdfName`) używają tego samego zapisu. Nagłówek (nazwa firmy nad tytułem) rysuje `PdfWriter.header`. Znaki spoza czcionki zamienia `pdfText` (→ na „->”, ✓ na „[x]”, ≤ na „<=”, Ω na „om”), bo jsPDF ucinał na nich wiersz; tej samej funkcji używa eksport notatek (`exportPdf.ts`). Zakres czcionki: `PDF_FONT_RANGES`. Przycisk i zbieranie zdjęć: `src/components/study/JournalReport.tsx` (`pdf`).
- **Jak działa.** Treść raportu bierze się z `reportBody`, tej samej funkcji co tekst, więc PDF i tekst nie mogą się rozjechać. Nagłówki `##` stają się nagłówkami PDF, punkty listą.
- **Testy.** E2E: `e2e/report-pdf.spec.ts` (pobiera plik o nazwie od budowy i dnia, nagłówek `%PDF-`). Istniejące `e2e/study.spec.ts` (raport: udostępnij, kopiuj, notatka, wydruk) przechodzą. Vitest: `src/lib/study/handoverPdf.test.ts`. Budżet `bundle.spec` 6/6.
- **Pinezki na planie (P2.7, P-10)** nadal odłożone: wg decyzji dopiero po tym, jak zaznaczanie będzie używane.

## Praca: zużycie materiału (P2.6, decyzja P-9 — opcjonalna cena, bez faktur)

- **Co robi.** W karcie budowy zwinięta sekcja „Zużycie materiału” z podsumowaniem („17 szt. · 63,00 zł”). Po rozwinięciu: miesiące od najnowszego, w każdym suma kształtek z wpisów tej budowy i dostarczone braki. Przy każdej kształtce pole „zł/szt.” — wpisana cena daje wartość miesiąca i całości („+N bez ceny”, gdy część pozycji nie ma ceny). „Kopiuj” daje tekst dla szefa lub dostawcy, „CSV” plik do arkusza.
- **Gdzie.** Logika: `src/lib/study/materialUsage.ts` (`materialUsage`, `costOf`, `priceOf`, `materialText`, `materialCsv`). Ceny: `src/lib/study/materialPrices.ts` (klucz `kaczy.study.prices.v1`, `setFittingPrice`, `usePrices`). UI: `src/components/study/SiteMaterialPanel.tsx`, w `SiteCardDialog.tsx` pod usterkami (dziennik przekazywany jako prop, jak w panelu usterek).
- **Jak działa.** Kształtki sumuje `sumFittings` (nazwy porównywane bez wielkości liter i ogonków), grupowane po miesiącu wpisu. Braki liczą się tylko ze statusem „Dostarczone”, w miesiącu zmiany statusu; ich ilość to dowolny tekst („50 m”), więc pokazujemy ją, a nie sumujemy. Cena po kluczu nazwy (`fittingKey`), wspólna dla wszystkich budów. CSV: separator `;`, BOM, ochrona przed formułami (`cell` z karty czasu).
- **Ograniczenia.** Ceny są na urządzeniu (jak nazwa firmy) — nie synchronizują się i nie wchodzą do kopii. Dostawy nie mają ceny. Brak faktur (decyzja P-9).
- **Testy.** Vitest: `src/lib/study/materialUsage.test.ts` (suma per miesiąc bez innych budów, dostawy, wycena, tekst, CSV). E2E: `e2e/site-material.spec.ts` (cena → wartość, CSV, Kopiuj). Istniejące testy karty (w tym 320 px) przechodzą.

## Praca: czas na budowie (P2.8)

- **Co robi.** W karcie budowy sekcja „Czas na budowie”: po „Wchodzę” (karta kontrolna) licznik „Na budowie od 07:12 · 2 h 05 min”, odświeżany co 30 s, znika po „Wychodzę”. Pole „Stawka (zł/h)” dla tej budowy. Godziny bieżącego miesiąca z kwotą (stawka × godziny) i liczbą dni z kilkoma budowami bez podziału. „CSV miesiąca” pobiera zestawienie dzień po dniu do rozliczenia.
- **Gdzie.** Logika: `src/lib/study/siteTime.ts` (`liveMinutes`, `durationLabel`, `monthHours`, `siteMonthCsv`). Godziny dni: `siteMinutesByDay` w `src/lib/study/siteHours.ts` (na niej oparte `siteMinutesInRange`, bez zmiany wyniku). Stawka: `SiteCard.rate` w `src/lib/study/sites.ts` (`SITE_RATE_MAX`), zapis `setSiteRate` w `src/lib/study/store.ts` (synchronizuje się z kartą). UI: `src/components/study/SiteTimePanel.tsx`; dni miesiąca liczy karta (`SiteCardDialog.tsx`, ten sam `useMemo` co godziny) i podaje panelowi.
- **Ograniczenia.** Dni z kilkoma budowami bez rozdzielonych godzin nie mają godzin w zestawieniu (jak w sumach karty) — trzeba je rozdzielić w „Godziny dnia”. Miesiąc liczony do dziś. Panel nie pojawia się, gdy budowa nie ma w miesiącu godzin, wejścia dziś ani stawki.
- **Testy.** Vitest: `src/lib/study/siteTime.test.ts` (licznik, suma, kwota, CSV); testy `siteHours` przechodzą po przebudowie. E2E: brak osobnego testu panelu — istniejące testy karty (w tym 320 px i `site-hours`) przechodzą.

## Praca: szablony wpisu per etap (P2.9)

- **Co robi.** Gdy wpis jest przypięty do etapu budowy, pod paskiem „Etap: …” pojawia się lista kontrolna tego etapu (np. przy próbie szczelności: „Ciśnienie próby (bar)”, „Czas trwania”, „Spadek ciśnienia i wynik”) i podpowiedź, co sfotografować („Manometr na początku · Manometr po próbie”). Stuknięcie punktu dopisuje do opisu linię „✓ punkt”, drugie stuknięcie ją usuwa.
- **Gdzie.** `src/lib/study/stageTemplates.ts` (`stageTemplate`, `toggleCheckLine`, `hasCheckLine`), UI w `src/components/study/JournalEntrySheet.tsx` (blok `journal-stage-template`).
- **Jak działa.** Szablony są wbudowane dla etapów domyślnych (`kan-pod`, `woda`, `kan-pion`, `proba`, `zakrycie`, `bialy`, `odbior`). Etap własny dostaje szablon po słowie w nazwie (np. „Druga próba ciśnienia” → próba); bez dopasowania — bez szablonu. Punkty to zwykły tekst w opisie, więc trafiają do raportu i protokołu bez zmian w modelu.
- **Edycja (B2.9 planu końcowego, 2026-12-17).** „Edytuj” przy liście (albo „Dodaj listę kontrolną dla etapu”, gdy etap nie ma szablonu) otwiera `StageTemplateEditor.tsx`: lista kontrolna i zdjęcia, po jednej pozycji w linii (do 20), „Zapisz szablon”, „Przywróć domyślne” (gdy jest wbudowany). Klucz szablonu `stageTemplateKey`: id wbudowanego (też po słowie w nazwie), a dla etapu bez dopasowania `name:<nazwa bez ogonków>`. Własne szablony są ustawieniem urządzenia — `kaczy.study.stageTemplates.v1` (`stageTemplateStore.ts`, `cleanStageTemplates`), poza synchronizacją i kopią, jak katalog kształtek. Protokół odbioru (`acceptanceChecklist`) dalej bierze wbudowaną listę odbioru.
- **Ograniczenia.** Szablony nie przechodzą na inne urządzenia. Podpowiedzi zdjęć są tylko tekstem (bez licznika zrobionych zdjęć).
- **Testy.** Vitest: `src/lib/study/stageTemplates.test.ts` (z „B2.9”). E2E: `e2e/stage-template.spec.ts` (też własna lista i „Przywróć domyślne”); `site-stages` i `site-handover` przechodzą.

## Praca: miejsce zajęte przez budowę (P3.1)

- **Co robi.** W karcie budowy pod „Paczka ZIP” linijka „Zdjęcia, nagrania i dokumenty: 12,4 MB”, liczona w tle po otwarciu karty. W Ustawieniach → Kopia i dane sekcja „Miejsce na zdjęcia budów” z przyciskiem „Policz miejsce”: suma i lista budów od największej.
- **Gdzie.** `src/lib/study/siteStorage.ts` (`siteStorageRefs`, `measure`, `imageSize`), `src/components/study/SiteStorageLine.tsx` (w `SiteCardDialog.tsx`), `src/components/settings/SiteStorageSettings.tsx` (w `BackupSettings.tsx`).
- **Jak działa.** Referencje budowy: zdjęcia wpisów, zdjęcia „po naprawie”, nagrania i dokumenty, bez duplikatów. Nagrania i dokumenty mają rozmiar w metadanych; zdjęcia odczytuje się z `imageStore` (rozmiar bajtów). Plik nieobecny na tym urządzeniu liczy się jako 0. W Ustawieniach liczenie dopiero na żądanie, bo czyta wszystkie zdjęcia.
- **Ograniczenia.** Zdjęcie użyte na dwóch budowach liczy się przy każdej z nich (suma w Ustawieniach może je policzyć dwa razy). Notatki i załączniki poza Pracą nie są liczone.
- **Testy.** Vitest: `src/lib/study/siteStorage.test.ts`. E2E: `e2e/site-storage.spec.ts` (linijka w karcie po dodaniu planu, lista w Ustawieniach); `diagnostics`, `site-docs`, `site-card-mobile` przechodzą.

## Nauka: szukanie pytań quizu bez polskich znaków (P4.2)

- **Co robi.** W palecie poleceń (Ctrl+K) grupa „Pytania z Nauki”: wpisanie „tuleja zacisnieciu” znajduje „Jak powinna wyglądać tuleja po zaciśnięciu?”. Wybranie pytania otwiera Pracę na quizie z tematu tego pytania.
- **Gdzie.** `src/lib/study/questionSearch.ts` (`searchQuestions`, `STUDY_TOPIC_PARAM` = `temat`), grupa w `src/components/CommandPalette.tsx`, obsługa `/praca?temat=<id>` w `src/components/study/StudyView.tsx` (jak `?powtorka=1`; nieznany temat jest pomijany).
- **Jak działa.** Każde słowo zapytania (min. 2 znaki) musi wystąpić w pytaniu, odpowiedziach albo objaśnieniu, po złożeniu liter (`foldName` z `siteKey.ts` — ten sam, którego paleta używa dla budów; osobny moduł `lib/text` z planu okazał się niepotrzebny). Trafienia w treści pytania idą pierwsze, najwyżej 5. Element palety ma w `value` bieżące zapytanie, bo filtr cmdk nie zna polskich znaków.
- **Przy okazji.** Test `command-palette-study` padał od dawna: lokator pola trafiał w zasłonięte pole „Szukaj notatek…” na stronie. Lokator zawężony do okna palety — przechodzi.
- **Testy.** Vitest: `src/lib/study/questionSearch.test.ts`. E2E: `e2e/command-palette-study.spec.ts` (oba testy). `bundle.spec` 6/6.

## Nauka: zegar egzaminu dla czytnika ekranu (P4.3)

- **Co robi.** W trakcie egzaminu odliczanie ma `role="timer"` z etykietą „Pozostały czas: N min S s”, a czytnik ekranu dostaje komunikat co 5 minut („Zostało 25 minut egzaminu.”) i na ostatnią minutę („Została minuta egzaminu.”). Zegar sam nie ogłasza każdej sekundy.
- **Gdzie.** `examAnnouncement` w `src/lib/study/exam.ts`, zegar i region `aria-live="polite"` w `src/components/study/QuizPanel.tsx` (`exam-timer`, `exam-announce`).
- **Stan P4.3.** Ostrzeżenie przy małej puli pytań było już zrobione (C2). Dociąganie (decyzja 2026-11-06, wariant 4 odpowiedzi): gdy pula pytań działu jest za mała, egzamin dopełnia się pytaniami z punktów listy kontrolnej, które mają trzy pola `wrong` (`content.ts`, `ChecklistItem.wrong`). Pytanie: „Które zdanie zgadza się z listą kontrolną?”, poprawne to sam punkt. Składa je `examRound` (`quiz.ts`), a `examPoolSize` liczy pulę do ostrzeżenia w `QuizPanel`. Punkty bez `wrong` nie dają pytań. Stan: 14 punktów `critical` w `CHECKLIST` ma po trzy błędne zdania (propozycje autora, do weryfikacji merytorycznej przez właściciela). Błędne zdania mają być wyraźnie fałszywe wobec punktu, nie prawdziwe w innym sensie: część różni się jednym faktem (liczba, miejsce, kolejność), a część to ogólne twierdzenia przeciwne (np. „zdjęcia nie trzeba”). Liczby (haki, odstępy, ciśnienia, kąty) nie są jeszcze sprawdzone z instrukcją KAN-therm. Pozostałe 24 punkty bez `wrong` nie dają pytań. Test: `quiz.test.ts` („wbudowana lista kontrolna”) sprawdza, że wszystkie 14 daje pytania z poprawną odpowiedzią pod właściwym indeksem. Testy: `quiz.test.ts`, `exam.spec.ts`.
- **Własne tematy nauki (P4.6, v1, decyzja 2026-11-06).** Temat to wpis `kind: "topic"` (`CustomTopic` w `custom.ts`) w mapie `studyCustom`, z nazwą do 60 znaków; id ma przedrostek `c-`. Pytania i punkty dopinają się przez `topic` = id tematu. `studyProjection.ts` (`custom`, `ownIds`) przepuszcza je obok wbudowanych tematów; `studyLists` pomija sam wpis-temat, więc nie trafia do pytań. Dodawanie i usuwanie w `learnActions.ts` (`addCustomTopic`, `removeCustomTopic`; usuwanie kasuje też pytania i punkty tematu; „Cofnij” w dymku przywraca je razem z powtórkami, błędami i odhaczeniami — `removeCustomTopic` zwraca funkcję cofającą, audyt B18, 2026-12-23). Walidacja w `knownTopic` (wbudowany albo własny). UI: sekcja „Moje tematy” w `OwnTopics.tsx` (nazwa, „Ćwicz” uruchamia rundę z tematu, usunięcie) w panelu Nauki; wybór tematu w `TopicSelect` (grupa „Moje tematy”); nazwy w quizie i w „Moje pytania” z `ownTopicTitle`. Zakres v1: bez kolumn tablicy i bez statystyk per temat. Testy: `customTopic.test.ts`, `study-own-topic.spec.ts` (e2e).
- **Testy.** Vitest: `src/lib/study/exam.test.ts` (momenty ogłoszeń). E2E: `e2e/exam.spec.ts` (zegar `timer`, komunikat po 5 minutach; dotychczasowe testy egzaminu przechodzą).

## Praca: karta budowy jako bohater (P5.1)

- **Co robi.** Gdy budowa ma zdjęcie, nagłówek karty to okładka: pierwszy plan z „Plany i dokumenty”, a bez niego najnowsze zdjęcie z wpisów. Na przyciemnieniu u dołu zdjęcia są nazwa, adres i etapy jako linia kropek (zrobione — zielone, następny — z obwódką, reszta wyciszona) z licznikiem „3/7”. Bez zdjęcia nagłówek jest jak dawniej, z kropkami etapów pod nazwą, gdy lista etapów jest używana.
- **Gdzie.** `src/lib/study/siteCover.ts` (`siteCoverRef`), `src/components/study/StageDots.tsx`, nagłówek w `src/components/study/SiteCardDialog.tsx`.
- **Decyzje.** Okładka tylko z prawdziwego zdjęcia — bez sztucznej grafiki. Okładka zaczyna się pod rzędem z „×”, bo przycisk zamknięcia nie ma tła i na zdjęciu byłby nieczytelny. Kropki mają etykietę dla czytnika („Etapy: 1 z 7, następny: …”) i nazwę w podpowiedzi.
- **Testy.** Vitest: `src/lib/study/siteCover.test.ts`. E2E: `e2e/site-hero.spec.ts` (bez zdjęcia brak okładki, kropki po odhaczeniu etapu, okładka z nazwą po dodaniu planu, bez poziomego przewijania na 390 px; zrzut). Testy karty przechodzą.

## Praca: separator tygodnia na osi dziennika i wejście nagłówków dni (P5.3)

- **Co robi.** Na osi dziennika przed pierwszym (najnowszym) dniem każdego tygodnia jest separator „Tydz. 42 · 12–18 października 2026 · 38 h” — suma godzin na budowach z dni tego tygodnia widocznych na osi. Nagłówki dni wchodzą przy przewijaniu lekkim pojawieniem się (od dołu, z przezroczystości).
- **Gdzie.** `src/lib/study/journalWeeks.ts` (`weekSeparators`), separator w `src/components/study/StudyJournal.tsx` (`data-journal-week`, `role="separator"` z etykietą), klasa `scroll-enter` w `src/index.css`.
- **Jak działa.** Godziny dnia z tego samego podziału co przycisk godzin przy dniu (`hoursByDay`), więc suma tygodnia zgadza się z dniami. Animacja to `animation-timeline: view()` — tylko w przeglądarkach, które ją wspierają, i tylko bez ograniczenia ruchu (`prefers-reduced-motion`); w pozostałych nagłówek po prostu stoi.
- **Ograniczenia.** Suma obejmuje dni widoczne na osi (filtr lub wyszukiwanie zmniejsza sumę). Dni z kilkoma budowami bez podziału nie dodają godzin.
- **Testy.** Vitest: `src/lib/study/journalWeeks.test.ts`. E2E: `e2e/journal-weeks.spec.ts` (dwa tygodnie, 10 h z Grafiku); `study.spec` przechodzi.

## Praca: test „dzień hydraulika” (H0.3, plan 2026-10-29)

- **Co robi.** Test e2e na telefonie (`@mobile`, 390 px, Pixel 7 i iPhone 14) przechodzi codzienną ścieżkę w Pracy i liczy stuknięcia w każdym kroku: wejście na budowę, zdjęcie do wpisu, wpis z kształtkami, brak materiału, odhaczony etap, godziny dnia, roboty dodatkowe z podpisem klienta, protokół próby do wysłania, raport do szefa. Osobny test liczy pierwsze uruchomienie: przykładowa budowa z pustej Pracy. Każdy krok zaczyna się w Dzienniku. Liczy się kliknięcie i wybór zdjęcia; pisanie i Escape (powrót) nie.
- **Gdzie.** `e2e/workday.spec.ts` (`step(nazwa, limit, run, cel)`, wynik w adnotacji „stuknięcia”; cel domyślnie 3, dla robót dodatkowych 4 z tabeli miar planu Budowa i Dziennik).
- **Jak działa.** Cel planu to ≤ 3 stuknięcia na krok. Limit w teście to stan na dzień zapisu, więc test pilnuje, żeby żadna ścieżka się nie wydłużyła; po poprawce limit schodzi. Szef jako odbiorca raportu jest ustawiany przez formularz przed liczeniem (jednorazowa konfiguracja) — stary zapis `kaczy.study.v1` nie przenosi `boss`.
- **Wynik 2026-10-29:** wejście 2, zdjęcie 2, **kształtki 5 (powyżej celu)**, brak 2, etap 2, godziny 3, raport 2. Do poprawy: kształtki — pigułka „Kształtki” i „Dodaj kształtki” to dwa stuknięcia przed wyborem pozycji. **Po H1.5 (2026-10-29): kształtki 4** (pigułki widoczne od razu); limit w teście obniżony do 4.
- **Wynik 2026-12-03 (P5.1 planu Budowa i Dziennik, chromium):** wejście 2, zdjęcie 2, kształtki 3, brak 3, etap 3, godziny 3, **roboty dodatkowe z podpisem 5 (cel 4)**, protokół próby 3, raport 2; przykładowa budowa 1. Brak i etap liczone przez kartę budowy (segment + akcja); z ekranu Budowa to 2 stuknięcia (P1.4, P1.5). Roboty dodatkowe: karta → „Pieniądze” → „Dodaj roboty dodatkowe” → „Podpis klienta” → „Zapisz podpis”; podpis klienta palcem się nie liczy. Do poprawy: jedno stuknięcie mniej, np. „Dodaj i podpisz” od razu otwiera okno podpisu.
- **Zmiana 2026-12-14 (Faza 3 planu wyglądu):** na telefonie „Przed wejściem” jest na zakładce Budowa, więc wejście z Dziennika to 3 stuknięcia (zakładka, „Sprawdź listę”, „Wchodzę…”); limit kroku 3 = cel planu. Z Budowy, od której Praca startuje bez zapisanej zakładki, nadal 2.
- **Pułapki.** PDF protokołu idzie przez podstawione `navigator.share` (test zapamiętuje nazwę pliku), jak na telefonie. Okno podpisu znika z animacją — Escape w trakcie trafia w nie, nie w kartę, więc krok czeka na `toHaveCount(0)` okna podpisu.
- **Testy.** Sam test; przechodzi na `pixel-7` i `iphone-14`.

## Praca: rysunek nie niszczy zdjęcia, zdjęcia po naprawie chronione (H0.1, plan 2026-10-29)

- **Co robi.** Rysunek na zdjęciu wpisu (strzałka, wymiar) podmienia zdjęcie we wpisie, ale oryginał zostaje. Na miniaturze narysowanego zdjęcia w arkuszu jest przycisk „Cofnij rysunek” (lewy górny róg, obwódka w kolorze akcentu), także po zapisie wpisu i ponownym otwarciu. Drugi rysunek na tym samym zdjęciu nadal pamięta pierwszy oryginał. Podpis przechodzi razem ze zdjęciem.
- **Gdzie.** Model: `JournalEntry.drawnFrom` (ref rysunku → ref oryginału) i `cleanDrawnFrom` w `src/lib/study/yStudy.ts` (pole w `cleanEntryParts`, `cleanEntry`, `JOURNAL_ENTRY_KEYS`). Zapis: `NewJournalEntry.drawnFrom` w `src/lib/study/store.ts`, szkic `JournalDraft.drawnFrom` w `draft.ts`, edycja w `entrySheet.ts`. UI: `swapPhoto`, `undoDrawing` w `src/components/study/useJournalPhotoEdits.ts`, przycisk w `PhotoStrip.tsx`.
- **Ochrona przed sprzątaniem.** `journalRefsIn` (`src/lib/study/journalRefs.ts`) zbiera teraz zdjęcia wpisu, **zdjęcia usterki po naprawie (`after`)** i oryginały rysunków. Oryginały ze szkicu i z otwartej edycji chroni `journalImageRefs` (`images.ts`) i `journalEditImageRefs` (`entrySheet.ts`). Wcześniej zdjęcia po naprawie (P2.3) nie były na tej liście: po 7 dniach (`GC_GRACE_MS`) sprzątanie mogło je usunąć, a kopia zapasowa i synchronizacja ich nie wysyłały. Naprawione przy okazji.
- **Edycja problemu nie kasuje usterki.** `updateJournalEntry` (`store.ts`) zachowuje z zapisanego wpisu opis rozwiązania oraz odpowiedzialnego, termin i zdjęcia po naprawie, dopóki wpis jest problemem. Wcześniej poprawka tekstu problemu w arkuszu usuwała te pola. Zmiana rodzaju na inny niż problem nadal je zdejmuje.
- **Ograniczenia.** Starsza wersja aplikacji nie zna `drawnFrom`: pole zostaje w dokumencie przy jej edycji (nieznane pola nie są kasowane), ale ona nie pokaże „Cofnij rysunek”. Zmniejszanie zdjęć zakończonej budowy (`photoShrink.ts`) zapisuje wpis bez `drawnFrom`, więc oryginały przestają być chronione i znikają przy sprzątaniu — zamierzone, bo celem jest zwolnienie miejsca. Oryginał zajmuje miejsce, dopóki zdjęcie jest we wpisie.
- **Testy.** Vitest: `src/lib/study/recordings.test.ts` (klucze `after` i oryginałów w `journalRefsIn`, `cleanEntry` z `drawnFrom`), `src/lib/study/study.test.ts` (poprawka problemu zachowuje pola usterki; oryginał przy wpisie po zapisie i w edycji). E2E: `e2e/photo-drawing.spec.ts` („Cofnij rysunek” po zapisie przywraca bajty oryginału). `bundle.spec`, `site-faults` przechodzą; pełny Vitest 2655/2655.

## Praca: podział danych Nauki i dziennika (H0.2, plan 2026-10-29)

- **Co robi.** Nic nowego dla użytkownika — czysta zmiana struktury. `yStudy.ts` (873 → 521 linii) i `store.ts` (644 → 15 linii fasady) rozdzielone na moduły z jedną odpowiedzialnością, żeby nowe funkcje Pracy (metry rur, punkty, auto, rozliczenia) dało się dokładać w osobnych plikach.
- **Gdzie.**
  - `src/lib/study/journalEntry.ts` — wpis dziennika jako dane: `JournalEntry`, `JournalKind`, limity (`JOURNAL_MAX_*`, `FAULT_*`, `SITE_MAX`, `DAY_RE`), `cleanEntryParts`, `cleanEntry`, `cleanRecordings`, `cleanCaptions`, `cleanDrawnFrom`, `cleanEntryStage`, `JOURNAL_ENTRY_KEYS`, `ORDERED_ENTRY_LISTS`. Bez `yjs`.
  - `src/lib/study/studyDump.ts` — kontrakt kopii: `StudyState`, `StudyDump`, `DeviceRounds`, `Column`, `cleanDump`, `dumpFromLegacy`, `stateFromDump`. Bez `yjs`.
  - `src/lib/study/yStudy.ts` — fabryka `createYStudy` (mapy, transakcje, listenery) i re-eksport dwóch modułów wyżej.
  - `src/lib/study/studyProjection.ts` — `sanitizeStudy`, `getStudy`, `useStudy`, `studyLists`, `useStudyLists`, `siteDirectoryOf`, `useSiteDirectory`.
  - `src/lib/study/learnActions.ts`, `journalActions.ts`, `siteActions.ts` — akcje nauki, dziennika i kart budów.
  - `src/lib/study/store.ts` — fasada (`export *`), więc żaden import w repozytorium się nie zmienił.
- **Decyzje (agent `architect`).** Fabryka `createYStudy` zostaje jedna: transakcje przecinają obszary (wpis + karta + tablica, własne pytanie + powtórki, kopia), a `data.ts` i tak tworzy instancję przy starcie. Akcje importują `studyProjection.ts`, nigdy fasadę `store.ts` — inaczej powstałby cykl. Krok „pomocnicze zapisy Yjs do osobnych plików” pominięty: wymagałby przepisania domknięć, a zysk jest mały. Nowe mapy (punkty, auto, zestawy, zlecenia) idą do osobnej warstwy na wzór `yEntryCheck.ts` + `entryCheckStore.ts`, leniwie; jeśli trzymają klucze zdjęć, trzeba je dopisać do `journalRefs.ts`.
- **Paczka startowa.** 459 560 B → 459 604 B gzip (+44 B), zmierzone sumą chunków z `dist/index.html`. Uwaga: próg `eagerJsGzip` w `e2e/bundle.spec.ts` to dziś 500 KB (decyzja 2026-10-23), nie 394 KB z `CLAUDE.md` — test nie wyłapie małych wzrostów.
- **Testy.** Siatka przed podziałem: `src/lib/study/store.characterization.test.ts` (funkcje `store.ts` bez wcześniejszego pokrycia) i test liczby transakcji w `src/lib/study/yStudy.test.ts`. Po każdym kroku: typecheck, lint, Vitest (2664/2664), e2e `bundle`, `study`, `workday`, `site-card-mobile`, `site-faults` (47/47).
- **Commity.** `8f98d53` (testy charakteryzujące), `39db0b9` (krok 0), `5af8473` (krok 1), `4bb5de5` (krok 2), `5b6ef3f` (kroki 4–5).

## Praca: rury w metrach (H1.1, plan 2026-10-29)

- **Co robi.** We wpisie z budowy pigułka „+ Rury” pokazuje od razu średnice (ostatnio używane, potem domyślne: PEX 16×2, 20×2, 26×3, 32×3, PP 20, PP 25, PVC 50, PVC 110) i „Inna”. Stuknięcie dodaje rurę i ustawia kursor w polu metrów — zapis to 3 stuknięcia. Metry z przecinkiem („24,5”), zła liczba daje komunikat, „24,” w trakcie pisania nie. Rury są na osi dziennika („Rura PEX 16×2: 24,5 m”), w wyszukiwaniu, w raporcie (linia przy wpisie i „Rury (suma)” w tekście, oknie, wydruku i PDF), w „Do zamówienia” i wiadomości do hurtowni („Rury:”), w liczniku „Zamówić” i w „Zużyciu materiału” z ceną za metr („Kopiuj”, CSV „rura (m)”).
- **Gdzie.** Logika: `src/lib/study/pipes.ts` (`Pipe { name, cm }`, `cleanPipes`, `sumPipes`, `parseMeters`, `metersLabel`, `pipesLine`, `suggestPipeNames`, `PIPE_SUGGESTIONS`). Model: `JournalEntry.pipes` w `journalEntry.ts` (`cleanEntryParts`, `cleanEntry`, `JOURNAL_ENTRY_KEYS`), szkic `draft.ts`, edycja `entrySheet.ts`, zapis `journalActions.ts`, zmniejszanie zdjęć `photoShrink.ts`, nagłówek i szukanie `journalView.ts`. UI: `src/components/study/PipesFields.tsx` w `JournalEntrySheet.tsx`, linia w `JournalItem.tsx`, raport `report.ts` + `ReportPaper.tsx`, zamówienie `order.ts` (`SiteOrder.pipes`) + `SiteOrderPanel.tsx` + `siteTally.ts`, materiał `materialUsage.ts` + `SiteMaterialPanel.tsx`.
- **Jak działa.** Długość w całych centymetrach (decyzja H-2: bez ułamków w danych, w polu do 0,01 m). Osobne pole, nie kształtki: starsza wersja robi na kształtkach `Math.floor` i odrzuca ilości poniżej 1, więc „24,5 m” zapisałaby jako „24 szt.”. Nieznane pole `pipes` starsza wersja pomija i przy edycji wpisu zostawia (nie jest na jej liście znanych pól). Ta sama nazwa w innej pisowni sumuje się (`fittingKey`). Ceny rur są w tej samej liście cen co kształtki (klucz nazwy), tylko za metr.
- **Ograniczenia.** Do 10 rur na wpis, do 1000 m na pozycję. Historia zamówień („Poprzednie zamówienia”) zapisuje tylko kształtki — rury liczą się od daty ostatniego zamówienia, ale nie trafiają do historii. Dyktowanie rur (mikrofon w polu) nie jest zrobione. Paczka startowa +506 B (czyszczenie rur jest w module wpisu, ładowanym przy starcie): 460 110 B.
- **Testy.** Vitest: `src/lib/study/pipes.test.ts`, `study.test.ts` (zapis i edycja zachowują rury), `order.test.ts`, `report.test.ts`, `materialUsage.test.ts`. E2E: `e2e/journal-pipes.spec.ts` (3 stuknięcia, komunikat, linia na osi); `site-order`, `site-material`, `report-*`, `study`, `workday`, `site-card-mobile`, `bundle` przechodzą.
- **Commity.** `8db0c66` (model), `9710e5d` (arkusz i oś), `7ff1491` (zamówienie i raport), `4f3482b` (zużycie materiału).

## Praca: zdjęcia z aparatu do wpisu z budowy (H4.1, plan 2026-10-29)

- **Co robi.** Gdy udostępniasz do aplikacji same zdjęcia (z aparatu albo galerii), a Praca jest w użyciu (jest wpis albo budowa), dymek pyta „Zapisać N zdjęć jako…” z przyciskami „Wpis z budowy” i „Notatka” oraz bieżącą budową w opisie. „Wpis z budowy” otwiera arkusz wpisu z do 5 zdjęciami i bieżącą budową (można dopisać tekst, zmienić budowę). Nadmiar zdjęć zapisuje się od razu jako kolejne wpisy na bieżącej budowie, po 5, z komunikatem u góry ekranu. Zamknięcie dymku albo brak odpowiedzi przez 20 s zapisuje notatkę jak dotąd. Udostępnienie z PDF-em albo bez Pracy w użyciu idzie od razu do notatki.
- **Gdzie.** `src/hooks/useLaunchIntents.ts` (wybór, `saveAsNote`, `asEntry`; stan Pracy z `yStudy.get()` z `data.ts`, który i tak jest w paczce startowej), `src/lib/study/shareToEntry.ts` (`splitShared`, `sharedToEntry`; ładowany leniwie po wyborze).
- **Jak działa.** Zdjęcia są już w `imageStore` (`importSharedFiles`) przed wyborem; szkic wpisu je chroni przed sprzątaniem, a kolejne wpisy przez `journalRefsIn`. Zdjęcia dokładane są do istniejącego szkicu (bez duplikatów, do limitu wpisu), tekst udostępnienia dopisuje się do tekstu szkicu. Wybór działa raz (`decided`), więc kliknięcie i zamknięcie dymku nie zapisze dwa razy. Gdy moduł wpisu nie doładuje się (brak sieci przy pierwszym użyciu), zdjęcia idą do notatki.
- **Ograniczenia.** Dodatkowe wpisy idą na bieżącą budowę (`studyMeta.site`) — przy zmianie budowy w arkuszu tylko pierwsze 5 zdjęć zmienia budowę. Bez wyboru budowy po lokalizacji (H4.3 z EXIF-em jest osobno). Nie testowane na prawdziwym telefonie.
- **Testy.** Vitest: `src/lib/study/shareToEntry.test.ts`. E2E: `e2e/share-to-entry.spec.ts` (7 zdjęć → arkusz z 5 + wpis z 2; „Notatka”), `e2e/share-files.spec.ts` przechodzi. Paczka startowa 460 480 B (+370 B).

## Praca: katalog systemów rur i kształtek (H1.5, plan 2026-10-29)

- **Co robi.** W polach „Kształtki” i „Rury” wpisu jest wybór systemu: PEX/PE-RT, PP, miedź (Cu), kanalizacja (PVC/PP); przy kształtkach także średnica. Pigułki pokazują najpierw ostatnio używane pozycje, potem katalog wybranego systemu (rury: wszystkie średnice systemu; kształtki: kolano, trójnik, złączka/mufa itd. dla wybranej średnicy). Wybór zostaje na telefonie między wpisami. Pole „Kształtki” pokazuje pigułki od razu — zniknęło osobne stuknięcie „Dodaj kształtki” (wpis z kształtkami w teście „dzień hydraulika”: 5 → 4 stuknięcia); „Inna” dodaje pustą pozycję do wpisania. Ta sama kształtka z pigułki drugi raz dokłada sztukę.
- **Gdzie.** `src/lib/study/catalog.ts` (`SYSTEMS`, `catalogPipes`, `catalogFittings`, `useCatalogPrefs`, `setCatalogPrefs`, `cleanCatalogPrefs`; klucz `kaczy.study.catalog.v1`), `src/components/study/SystemPicker.tsx`, `FittingsFields.tsx`, `PipesFields.tsx`.
- **Jak działa.** Nazwy z katalogu są zawsze w tej samej pisowni, więc sumy w raporcie, zamówienie i ceny łączą te same pozycje. PEX zostaje w dotychczasowej pisowni („Kolano 16”, „Rura PEX 16×2”), więc historia i zapisane ceny pasują. Inne systemy mają znacznik w nazwie („Kolano PP 20”, „Rura Cu 15”, „Kolano 110/45°”) — test pilnuje, że nazwy nie powtarzają się między systemami.
- **Ograniczenia.** Katalog jest wbudowany (bez edycji); redukcje i nietypowe kształtki przez „Inna”. Wybór systemu jest na urządzeniu, nie synchronizuje się. Średnice miedzi i PP to typowe wymiary handlowe, nie z materiału G-HEAT.
- **Testy.** Vitest: `src/lib/study/catalog.test.ts`. E2E: `e2e/journal-pipes.spec.ts` (kanalizacja, zapamiętanie wyboru), `e2e/journal-fittings.spec.ts` (średnica 20 z katalogu, „Inna”), `e2e/workday.spec.ts` (kształtki 4 stuknięcia), `fittings-dictation`, `touch-audit`, `a11y` (Praca) przechodzą.

## Praca: zestawy materiału (H1.2, plan 2026-10-29)

- **Co robi.** W arkuszu wpisu pigułka „+ Zestaw” pokazuje zestawy (nazwa i podsumowanie, np. „5 szt. · 4 m rur”). Stuknięcie dopisuje do wpisu wszystkie kształtki i rury zestawu; ta sama pozycja dokłada sztuki albo metry. Ilości można potem poprawić. „Zmień zestawy” otwiera okno „Zestawy materiału”: lista z edycją i usuwaniem (z „Cofnij”), „Nowy zestaw” z nazwą i tymi samymi polami kształtek i rur co we wpisie (z katalogiem systemów). Na start są 3 przykładowe zestawy (umywalka, WC na stelażu, zlew i zmywarka) do zmiany pod siebie.
- **Gdzie.** Logika: `src/lib/study/kits.ts` (`Kit`, `cleanKit`, `applyKit`, `kitSummary`, `DEFAULT_KITS`, `KITS_MAX` = 30). Dane: `src/lib/study/yKits.ts` (mapa Yjs `studyKits`: `k␁<id>` = zestaw z `order`, `own` = lista użytkownika), `src/lib/study/kitsStore.ts` (`useKits`, `saveKit`, `removeKit`, `restoreKit`, `kitsDump`, `mergeKitsDump`). UI: `src/components/study/KitsDialog.tsx` (leniwie), pigułki w `JournalEntrySheet.tsx`. Kopia: sekcja `kits` w `exportNotes.ts` i `noteSchema.ts`.
- **Jak działa.** Każdy zestaw pod własnym kluczem — dwa telefony zmieniające różne zestawy scalają się bez strat; ten sam zestaw — ostatni zapis wygrywa. Przykładowe zestawy nie są zapisane w dokumencie, dopóki użytkownik czegoś nie zmieni; pierwsza zmiana przepisuje je jako własne (`own`). Kopia: zestawy dochodzą przy przywracaniu, istniejące nie są nadpisywane; kopia z samymi przykładami nic nie zmienia. Warstwa poza `yStudy.ts` (wzór `yEntryCheck.ts`), ładowana z arkuszem wpisu.
- **Ograniczenia.** Starsza wersja aplikacji nie zna mapy `studyKits` (nie pokaże zestawów, ale ich nie psuje). Przykładowe ilości są orientacyjne. Zestaw nie jest jeszcze przypisany do typu punktu (to H2.5, po punktach w pomieszczeniach). Paczka startowa 461 288 B (+791 B): to inny podział na pliki (`pipes`, `fittings` jako osobne małe chunki), nie kod zestawów — w `docs/TECH-DEBT.md`.
- **Testy.** Vitest: `src/lib/study/kits.test.ts` (czyszczenie, dopisywanie, przykłady w nazwach z katalogu, Yjs: start, przyjęcie przykładów, scalanie dwóch telefonów, kopia), `src/lib/fullBackup.test.ts` (zestaw wraca z kopii). E2E: `e2e/journal-kits.spec.ts` (pigułka zestawu ×2, nowy zestaw z komunikatem i po odświeżeniu; Pixel 7 i iPhone 14). Regresja: `workday`, `journal-pipes`, `journal-fittings`, `touch-audit`, `bundle`, `share-to-entry`, `a11y` (Praca), Vitest 2691/2691.

## Praca: punkty w pomieszczeniach (H2.1, H2.2, plan 2026-10-29)

- **Co robi.** W karcie budowy pod „Etapami” panel „Punkty”: pomieszczenia (z nazwy albo z szablonu „Łazienka” — umywalka, WC na stelażu, prysznic, pralka; „Kuchnia” — zlew, zmywarka; decyzja właściciela 2026-10-29) z punktami wodnymi. Przy punkcie: typ, strony (Z C K — zimna, ciepła, kanalizacja), wysokość w cm (startowo z tabeli G-HEAT, do poprawienia) i trzy kratki stanu: podejście, próba, biały montaż. Stuknięcie kratki zaznacza ją z wcześniejszymi albo cofa ją z późniejszymi, z „Cofnij” w dymku. „Dodaj punkt…” (lista typów), usuwanie punktu i pomieszczenia z „Cofnij”. Jedno lub dwa pomieszczenia są rozwinięte, więcej — zwinięte do licznika „4/6”. Pasek liczników karty ma komórkę „Punkty 1/4” (gotowe = po białym montażu), gdy budowa ma punkty.
- **Gdzie.** Logika: `src/lib/study/points.ts` (`POINT_TYPES`, `ROOM_TEMPLATES`, `POINT_STEPS`, `cleanRoom`, `cleanPoint`, `toggleStep`, `newPoint`, `pointsProgress`, `pendingAt`). Dane: `src/lib/study/yPoints.ts` (mapa Yjs `studyPoints`: `r␁budowa␁id`, `p␁budowa␁id`), `src/lib/study/pointsStore.ts` (`useSitePoints`, `addRoom`, `addPoint`, `togglePointStep`, `savePoint`, `removeRoom`/`restoreRoom`, `removePoint`, `pointsDump`, `mergePointsDump`). UI: `src/components/study/SitePointsPanel.tsx` w `SiteCardDialog.tsx`, komórka w `SiteTallyBar.tsx`. Kopia: sekcja `points` w `exportNotes.ts` i `noteSchema.ts`.
- **Jak działa.** Każde pomieszczenie i punkt pod własnym kluczem — dwa telefony (albo Ty i pomocnik po synchronizacji) odhaczające różne punkty scalają się bez strat. Kroki zapisują datę i nie mają dziur (`cleanPoint` ucina „próbę” bez „podejścia”). Wysokości startowe tylko tam, gdzie podaje je tabela G-HEAT (`HEIGHTS`): umywalka 58, WC 130, prysznic 110, wanna 75, pralka 58, zlew 48 cm; reszta pusta. Punkt bez pomieszczenia (usuniętego na drugim telefonie) nie jest pokazywany. Kopia scala pozycje, których brak, bez nadpisywania.
- **Zmiana nazwy pomieszczenia** (2026-11-02). Ołówek obok kosza w wierszu pomieszczenia (`Zmień nazwę: …`) zamienia nazwę w pole. Enter albo wyjście z pola zapisuje przez `renameRoom` (`pointsStore.ts` → `yPoints.renameRoom`, ten sam klucz, więc punkty zostają przy pomieszczeniu), Esc anuluje (`renameCancelled`). Pole ma `data-own-escape`, a `SiteCardDialog` w `onEscapeKeyDown` nie zamyka karty, gdy Esc przyszedł z takiego pola — Radix słucha Esc na dokumencie w fazie przechwytywania, więc `stopPropagation` w polu nie wystarcza. Na Dziś wiersz „Punkty: 4 do podejścia · …” pokazuje karta „Przed wejściem” (`EntryCheckCard`, `pointsTodo`, `data-testid=entry-check-points`, 9f25014).
- **Ograniczenia.** Brak przypisania stron punktu do wysokości osobno (jedna wysokość wody). Starsza wersja aplikacji nie zna mapy `studyPoints`. Paczka startowa 461 419 B (+131 B).
- **Testy.** Vitest: `src/lib/study/points.test.ts` (wysokości tylko z G-HEAT, kratki, czyszczenie, postęp, Yjs: pomieszczenie z punktami, scalanie dwóch telefonów, kopia), `src/lib/fullBackup.test.ts` (punkty wracają z kopii). E2E: `e2e/site-points.spec.ts` (Pixel 7, iPhone 14: zmiana nazwy z Enter/Esc i po odświeżeniu, szablon, kratki z „Cofnij”, licznik, wysokość, nowy punkt, odświeżenie; własna nazwa, usunięcie z „Cofnij”, 320 px bez przewijania w bok). Regresja: `site-card-mobile`, `site-hero`, `site-stages`, `workday`, `touch-audit` (telefon), `a11y`, `bundle`, Vitest 2699/2699.

## Praca: zdjęcie punktu (H2.3, plan 2026-10-29)

- **Co robi.** Przy każdym punkcie w panelu „Punkty” karty budowy jest przycisk aparatu „Zdjęcie punktu”. Zdjęcie tworzy wpis tej budowy z tekstem „Punkt: Łazienka · Umywalka · 58 cm” i takim samym podpisem zdjęcia (pomieszczenie, punkt, wysokość — „gdzie idzie rura pod płytkami”). Przy punkcie pojawia się miniatura ostatniego zdjęcia.
- **Gdzie.** `JournalEntry.point` (id punktu) w `src/lib/study/journalEntry.ts` (`cleanEntry`, `JOURNAL_ENTRY_KEYS`); `NewJournalEntry.point`, zachowanie przy edycji w `journalActions.ts` (`updateJournalEntry`: `kept.point`); `pointCaption`, `latestPointPhotos` w `points.ts`; przycisk, ukryte pole aparatu (`point-photo-input`) i miniatura w `SitePointsPanel.tsx` (dziennik przez prop `journal`).
- **Jak działa.** Zdjęcie idzie tą samą drogą co „Zdjęcie do wpisu” (`prepareImage` do 2 MB, `imageStore`, `addJournalEntry` po `setSite`). Podpis jest danymi wpisu (`captions`, P-1), wypalany przy eksporcie ZIP i w PDF. `point` nie jest w formularzu arkusza, więc `updateJournalEntry` przepisuje go z zapisanego wpisu przy każdym rodzaju — poprawka tekstu nie odpina zdjęcia od punktu. Starsza wersja aplikacji pomija pole i zostawia je przy edycji.
- **Ograniczenia.** Miniatura nie powiększa się (zdjęcie w dzienniku ma galerię). Usunięcie punktu nie usuwa wpisów ze zdjęciami — zostają w dzienniku bez miniatury. Wybór punktu przy imporcie zdjęć (H4.4) i punkty w protokole (H2.4) — osobno.
- **Testy.** Vitest: `points.test.ts` (podpis, najnowsze zdjęcie punktu), `study.test.ts` (wpis pamięta punkt po poprawce w arkuszu). E2E: `e2e/site-points.spec.ts` (zdjęcie punktu → komunikat, miniatura tylko przy tym punkcie, wpis na osi). Lokalizatory w `workday.spec.ts`, `site-card-mobile.spec.ts` (drugie pole aparatu w karcie) i `study.spec.ts` (`getByLabel("Nazwa", { exact: true })` — kolizja z „Nazwa pomieszczenia” z H2.1) zawężone. Vitest 2702/2702.

## Praca: punkty w protokole odbioru i w karcie „Przed wejściem” (H2.4, H2.2, plan 2026-10-29)

- **Co robi.** Protokół odbioru (tekst, wydruk i PDF) ma sekcję „Punkty (N/M gotowe)”: pomieszczenia w kolejności karty, w nich punkty z typem, stronami (Z C K), wysokością, zrobionymi krokami z datami („podejście 12.10.2026, próba 14.10.2026”) albo „do zrobienia” i liczbą zdjęć punktu. Inwestor dostaje mapę punktów instalacji. Karta „Przed wejściem” (na Dziś i w Dzienniku) pokazuje dla wybranej budowy linię „Punkty: 4 do podejścia · 2 do próby · 1 do montażu” — tylko gdy budowa ma punkty i coś zostało.
- **Gdzie.** `src/lib/study/handover.ts` (`HandoverPoint`, `HandoverRoom`, `Handover.rooms`, `Handover.pointsDone`, `handoverPoints`, `handoverPointLine`; `buildHandover(journal, site, now, sitePoints?)`), `handoverPdf.ts` (sekcja przed próbami), `src/components/study/HandoverPaper.tsx` (tabela), wywołania z punktami w `useSiteCardActions.ts` (`getSitePoints`) i `SiteCardDialog.tsx`. Linia: `pointsTodo` w `points.ts`, `EntryCheckCard` w `src/components/study/EntryCheck.tsx`.
- **Jak działa.** Zdjęcia punktu liczone z wpisów z `point` (H2.3). Pomieszczenie bez punktów nie trafia do protokołu; budowa bez punktów — bez sekcji (protokół jak dawniej). Linia w karcie liczy punkty po liczbie zrobionych kroków (`pendingAt`).
- **Ograniczenia.** Zdjęcia punktów nie są osobno w siatce zdjęć protokołu (idą jak wszystkie zdjęcia wpisów, po etapach). Linia punktów nie jest osobnym wierszem w liście „Dziś” ani w powiadomieniach — jest w karcie „Przed wejściem”.
- **Testy.** Vitest: `src/lib/study/handover.test.ts` (sekcja punktów, kroki z datami, zdjęcia, puste pomieszczenie, brak sekcji bez punktów), `points.test.ts` (`pointsTodo`). E2E: `e2e/site-handover.spec.ts` (tekst protokołu, wydruk, linia w karcie „Przed wejściem”); `handover-pdf`, `today-site-card`, `entry-check` przechodzą.

## Praca: sposób rozliczenia budowy (H3.1, plan 2026-10-29)

- **Co robi.** Karta budowy ma zwijany panel „Rozliczenie”. Trzy przełączniki: **Godziny**, **Od punktu**, **Ryczałt**; można je łączyć. Godziny: stawka godzinowa karty (ta sama co w „Czas na budowie”). Od punktu: stawka domyślna i osobne stawki dla typów punktów tej budowy, np. „WC (stelaż) ×2” (decyzja H-4: stawka na typ z jedną domyślną; puste pole typu = domyślna). Ryczałt: kwota za całą budowę i/lub kwoty za etapy, z sumą „Etapy razem”. Nagłówek panelu pokazuje jedną linię, np. „Od punktu 150 zł · Ryczałt 3500,50 zł”. Budowa bez zapisu rozlicza się jak dawniej — same godziny.
- **Gdzie.** `src/lib/study/billing.ts` (`SiteBilling`, `BillingMode`, `parseAmount`, `cleanAmount`, `pointRateFor`, `billingSummary`, `money`, `stagesTotal`), `yBilling.ts` (`createYBilling`), `billingStore.ts` (`useSiteBilling`, `getSiteBilling`, `setBillingModes`, `setPointRate`, `setLump`, `setStageAmount`, `billingDump`, `mergeBillingDump`), `src/components/study/SiteBillingPanel.tsx` (zamontowany w `SiteCardDialog.tsx` pod „Czas na budowie”). Kopia: sekcja `billing` w `exportNotes.ts` i `noteSchema.ts`.
- **Jak działa.** Mapa Yjs `studyBilling`, każde pole pod własnym kluczem: `m␁budowa` (sposoby), `d␁budowa` (stawka za punkt), `t␁budowa␁typ`, `l␁budowa` (ryczałt), `s␁budowa␁etap`. Dwa telefony zmieniające różne stawki scalają się bez strat. Pieniądze są poza kartą budowy (`SiteCard`), żeby przy wspólnej budowie z pomocnikiem (H5) nie trafiły do niego (zasada 4 planu). Stawka godzinowa zostaje w `SiteCard.rate` (P2.8), dla zgodności ze starszymi wersjami. Kwoty zapisują się przy wyjściu z pola albo Enter; pusty tekst usuwa kwotę, zły tekst wraca do poprzedniej wartości z komunikatem. Kopia scala pola bez nadpisywania istniejących. Kod w chunku karty budowy, poza paczką startową.
- **Ograniczenia.** Kwoty 0,01–10 000 000 zł, do groszy. Stawka rodzaju punktu może być 0 — „bezpłatnie” (B5 audytu 2, `allowZero` w `cleanAmount`/`parseAmount`, tylko klucz `t␁…` w `yBilling.ts`); ryczałt, etapy, stawka domyślna i wpłaty dalej od 0,01 zł. Stawki typów są widoczne tylko dla typów, które budowa ma w panelu „Punkty”; zapisana stawka typu zostaje po usunięciu punktów. Kwoty etapów są przypięte do id etapu — usunięty etap zostawia kwotę w danych (niewidoczną).
- **Testy.** Vitest: `src/lib/study/billing.test.ts` (parsowanie kwot, sposoby, stawka typu vs domyślna, linia nagłówka, Yjs: zapis/usuwanie, scalanie dwóch telefonów, kopia bez nadpisywania i ze śmieciami), `src/lib/fullBackup.test.ts` (rozliczenie wraca z kopii). E2E: `e2e/site-billing.spec.ts` (od punktu ze stawką WC, ryczałt za etapy, zła kwota, zapis po odświeżeniu, stawka godzinowa, 320 px).
- **Commit.** `e64e884` (2026-10-29).

## Praca: należności i zaliczki (H3.2, plan 2026-10-29)

- **Co robi.** W panelu „Rozliczenie” (karta budowy), nad ustawieniami, jest sekcja **Należności**: naliczone pozycje, wpłaty i **„Zostało do zapłaty”** (podwójna kreska pod kwotą, jak suma w zeszycie). Naliczone: godziny × stawka, gotowe punkty (po białym montażu) × stawka typu albo domyślna, ryczałt za całość (umówiona kwota, liczona od razu) i odhaczone etapy × kwota etapu. Liczą się tylko włączone sposoby. „+ Wpłata (zaliczka)”: kwota, dzień (domyślnie dziś), notatka. Usunięcie wpłaty ma „Cofnij”. Wysyłka: **Tekst** (arkusz udostępniania, np. WhatsApp; bez niego — schowek), **PDF**, **CSV**. Pod sumą uwagi: brak stawki godzinowej, gotowe punkty bez stawki, punkty przed białym montażem, dni z kilkoma budowami bez podziału godzin.
- **Gdzie.** `src/lib/study/billing.ts` (`Payment`, `cleanPayment`, `sortPayments`, `billingStatement`, `BillingStatement`, `billingText`, `billingCsv`), `yBilling.ts` (`addPayment`, `removePayment`), `billingStore.ts` (te same akcje), `billingPdf.ts` (`buildBillingPdf`, `billingPdfName`, ładowany leniwie; uwagi robocze `warnings` są tylko na ekranie, nie w PDF, 2.10), `src/components/study/SiteBillingDues.tsx`; `SiteBillingPanel.tsx` dostaje `hours` (godziny budowy do dziś z `SiteCardDialog.tsx`, `siteMinutesInRange`).
- **Jak działa.** Wpłaty w mapie `studyBilling` pod kluczem `p␁budowa␁id` z wartością `{ day, amount, note? }` — każda wpłata osobno, więc wpłaty dodane na dwóch telefonach scalają się. Kolejność: dzień, potem id. Liczenie w czystej funkcji `billingStatement`, w groszach jako liczbach całkowitych (Z-18.6, B1 audytu 2): pozycja godzinowa `Math.round(minuty × stawka_gr / 60)` — mnożenie przed dzieleniem (wcześniej 57 min × 20,50 zł dawało 19,47 zamiast 19,48), `toGr` z `toPrecision(15)`; najpierw pozycje, potem suma. Opis pozycji godzinowej pokazuje czas jak kwota go liczy: „50 min × 60 zł/h”, „2 h 15 min × …” (`durationPl`, B2), a CSV ma kolumnę „Minuty”. `monthSiteEarnings` sumuje też w groszach. CSV: separator `;`, BOM, przecinek dziesiętny, komórki przez `cell` z `shifts/timesheet.ts` (ochrona przed formułami w notatce). Kopia: wpłaty w `sites[budowa].payments`, scalane po id bez nadpisywania.
- **Ograniczenia.** Do 100 wpłat na budowę, notatka do 80 znaków. Ryczałt za całość liczy się w pełni od początku (zaliczki odejmują się od umówionej kwoty). Punkt liczy się dopiero po białym montażu. Godziny to wszystkie godziny budowy do dziś, nie okres rozliczeniowy; dni z kilkoma budowami bez podziału nie wchodzą do kwoty. Linia w nagłówku panelu nadal pokazuje sposób rozliczenia, nie kwotę do zapłaty.
- **Testy.** Vitest: `src/lib/study/billing.test.ts` (tabela przypadków `billingStatement`, wpłaty i nadpłata, grosze, tekst i CSV z minutami, `cleanPayment`, wpłaty w Yjs: scalanie i kopia; Z-18.6: przypadki wzorcowe z audytu 2, 3 × 33,33 = 99,99, `durationPl`, stawka 0 przez Yjs i kopię, własność fast-check zgodna z rachunkiem na `BigInt`). E2E: `e2e/site-billing.spec.ts` (ryczałt + odhaczony etap, zaliczka, „Zostało”, cofnięcie usunięcia, tekst w schowku, zapis po odświeżeniu).
- **Commit.** `ba84780` (2026-10-30); grosze, opis czasu, stawka 0 — `042f7529` (2026-11-26).

## Praca: należności w jednej liście — sama funkcja (R3.1 i R3.4, plan 2026-11-15)

- **Co robi.** Jeszcze nic na ekranie. Jest gotowe liczenie pod ekran „Należności”: jedna lista tego, co czeka na zapłatę — saldo budów, zlecenia zrobione i niezapłacone, faktury wystawione bez wpłaty — od najdłużej czekających, z sumą i procentem wpłaconym (pod pasek „zapłacono 40%”).
- **Gdzie.** `src/lib/study/receivables.ts` (`receivables`, `Receivable`, `ReceivablesInput`, `Receivables`, `REMIND_AFTER_DAYS`).
- **Jak działa.** Czysta funkcja, bez nowych danych. Wiersz `site` powstaje z `billingStatement` budowy, gdy `due > 0` (zestawienia liczy wywołujący, bo potrzebują godzin z Grafiku); czeka od ostatniej wpłaty albo od założenia karty. Strona zlecenia daje najwyżej jeden wiersz na budowę, żeby nie liczyć tej samej kwoty dwa razy: zlecenie „zapłacone” — nic; „zrobione” — wiersz `job` z `quoteSummary` (z numerem i terminem faktury, jeśli jest); faktura wystawiona wcześniej albo bez zlecenia — wiersz `invoice` na kwotę brutto faktur budowy razem z korektami, pomniejszoną o wpłaconą zaliczkę. Faktura nie ma pola „zapłacona” — rozlicza ją status zlecenia. Dni liczone `daysWaiting` (odporne na zmianę czasu); `overdueDays` — od terminu płatności z faktury. Sortowanie: większa z liczb dni czekania i dni po terminie, potem kwota.
- **Zlecenie własne a roboty dodatkowe (2026-12-23).** Pieniądze budowy ze zleceniem liczy samo zlecenie, bo jej karta nie ma „Pieniędzy”. Osobnym wierszem zostają tylko zaakceptowane roboty z kwotą, których nie ma w wycenie (`worksOutsideQuote`, po nazwie pozycji jak „Z robót dodatkowych”), i tylko do statusu „Zapłacone”. Wcześniej robota przeniesiona do wyceny liczyła się dwa razy.
- **Ograniczenia.** Zmiana nazwy pozycji przeniesionej do wyceny sprawi, że robota znów policzy się osobno. Fakturę bez zlecenia da się „zapłacić” tylko przez status zlecenia, więc taka faktura zostaje na liście. Ekran, pasek wpłaty i miejsce w zakładkach czekają na decyzję PR-2.
- **Testy.** `receivables.test.ts`, `receivablesStore.test.ts`.
- **Commit.** Niezacommitowane (2026-11-16).

## Praca i Grafik: „Z budów” w podsumowaniu miesiąca (H3.3, plan 2026-10-29)

- **Co robi.** W podsumowaniu miesiąca w Grafiku, pod „Razem brutto”, jest zwijana linia **„Z budów — punkty, ryczałt”** z kwotą. Rozwinięta pokazuje budowy z rozbiciem (np. „Lipowa 5 · 2 punkty · 1 etap”) i „Razem z godzinami z Grafiku”. Liczą się też roboty dodatkowe z kwotą, w miesiącu zgody klienta (audyt P14). Bez takich zarobków w miesiącu linii nie ma.
- **Gdzie.** `src/lib/study/billing.ts` (`monthSiteEarnings`, `MonthSiteEarnings`), `src/components/study/SiteMonthEarnings.tsx`, ładowany leniwie z `src/components/shifts/ShiftSummary.tsx`; `subscribeBilling` w `billingStore.ts`, `subscribePoints` w `pointsStore.ts`.
- **Jak działa.** Godziny nie wchodzą — liczy je już Grafik, więc nic nie jest liczone dwa razy. Punkt liczy się w miesiącu białego montażu (`steps.montaz`), etap w miesiącu odhaczenia, ryczałt za całość w miesiącu odhaczenia ostatniego etapu (koniec budowy). **Budowa z ryczałtem bez etapów albo z nieodhaczonymi** (także z domyślną listą etapów, której nikt nie odhacza) (B3 audytu 2, Z-18.7, decyzja D-A3, 2026-11-18): ryczałt liczy się w miesiącu archiwizacji budowy (`archived`); dopóki budowa trwa, pod nią wiersz „ryczałt nierozliczony: … (budowa w toku — policzy się w miesiącu zakończenia)” (`lumpPending`, `data-testid="lump-pending"`) — poza sumą i poza CSV. Wcześniej taka budowa nie pojawiała się nigdy. Tylko włączone sposoby rozliczenia budowy. Liczą się też budowy archiwalne (zwykle archiwizuje się je po końcu). Komponent sam wczytuje dokument Pracy (`studyReady`), bo do Grafiku można wejść bez Pracy. Kod Pracy jest w osobnym kawałku, nie w paczce Grafiku.
- **Ograniczenia.** „Razem brutto” u góry się nie zmienia — suma z budowami jest w rozwinięciu. Gotowe punkty bez stawki są tylko zliczane w uwadze. Kwota nie uwzględnia wpłat (to H3.2, w karcie budowy).
- **Testy.** Vitest: `src/lib/study/billing.test.ts` („miesiąc razem”: punkty w miesiącu, godziny pominięte, etapy i ryczałt po ostatnim etapie; „ryczałt bez etapów (D-A3)”). E2E: `e2e/site-billing.spec.ts` (gotowe punkty ze stawką → „Z budów 400 zł” w Grafiku).
- **Commit.** `ad601eb` (2026-10-30).

## Praca: materiał na start z punktów (H2.5, plan 2026-10-29)

- **Co robi.** W panelu „Punkty” karty budowy zwijana linia **„Materiał na start”**: rury i kształtki z zestawów dla punktów, które nie mają jeszcze podejścia, z informacją, ile punktów policzono i które typy nie mają zestawu („Bez zestawu: Prysznic ×1”). **„Dodaj do braków”** wpisuje pozycje jako braki „Brakuje” (z „Cofnij”) — stąd idą do „Do zamówienia” w karcie i na listę „Do hurtowni” (H1.4). W oknie „Zestawy materiału” zestaw dostaje sekcję **„Podejście dla punktów”** (wybór typów punktów); lista zestawów pokazuje „dla: Umywalka”.
- **Gdzie.** `src/lib/study/kits.ts` (`Kit.forPoints`, `cleanKit`, `DEFAULT_KITS`, `estimateFromPoints`, `PointsEstimate`), `src/components/study/PointsEstimate.tsx`, `src/components/study/SitePointsPanel.tsx`, `src/components/study/KitsDialog.tsx`.
- **Jak działa.** Każdy punkt bez podejścia (`pointStage` = 0) dokłada pierwszy zestaw z jego typem w `forPoints`; sumowanie przez `applyKit` (te same nazwy łączą się bez wielkości liter i ogonków). Przykładowe zestawy mają przypisania: umywalka, WC na stelażu, zlew. Do braków wchodzą przez `addShortage` — ta sama nazwa nie dubluje się, najwyżej dostaje nową ilość; limit 40 braków na budowę obowiązuje.
- **Ograniczenia.** Szacunek obejmuje podejścia, nie piony ani rozprowadzenie. Zestawy przejęte na własność przed H2.5 (zapisane w dokumencie) nie mają przypisań — trzeba je wybrać w oknie zestawów. Starsza wersja aplikacji zapisując zestaw gubi `forPoints` (zna tylko nazwę i pozycje).
- **Testy.** Vitest: `src/lib/study/kits.test.ts` („szacunek materiału z punktów”). E2E: `e2e/site-points.spec.ts` („materiał na start…”: łazienka z szablonu, 2 z 4 punktów, „Dodaj do braków” i „Cofnij”), regresja `e2e/journal-kits.spec.ts`.
- **Commit.** `dac5bdf` (2026-11-02).

## Praca: materiał w aucie (H1.3, plan 2026-10-29)

- **Co robi.** W dzienniku pigułka **„Auto”** (z „· dokupić n”, gdy coś spadło poniżej minimum) otwiera listę materiału w aucie: pozycje w sztukach albo metrach, stan, minimum, „Do dokupienia”. **„Policz”** zapisuje inwentaryzację (ile jest teraz), **„+ Przyjęcie”** dokupione sztuki albo metry; usunięcie pozycji z „Cofnij”. W arkuszu wpisu, gdy są kształtki albo rury i auto ma pozycje, przełącznik **„Z auta / Dostawa na budowę”** — domyślnie „Z auta” (decyzja H-1), a budowa pamięta ostatni wybór. Pozycje poniżej minimum trafiają na listę „Do hurtowni” jako grupa **„Do auta”**.
- **Gdzie.** Model: `src/lib/study/van.ts` (`VanItem`, `VanEvent`, `cleanVanItem`, `cleanVanEvent`, `usedSince`, `vanStock`, `parseVanQty`). Yjs: `src/lib/study/yVan.ts`, akcje: `src/lib/study/vanStore.ts`. Wpis: `JournalEntry.supply` (`journalEntry.ts`, `JOURNAL_ENTRY_KEYS`), `NewJournalEntry.supply` (`journalActions.ts`). UI: `src/components/study/VanDialog.tsx`, `JournalEntrySheet.tsx` (`entry-supply`), `StudyJournal.tsx` (`van-open`), `WholesaleOrderDialog.tsx` (`wholesale-van`), `order.ts` (`wholesaleText(groups, van)`, `VanBuy`). Kopia: sekcja `van` w `FullBackup`.
- **Jak działa.** Stan nie jest wpisywany ręcznie: ostatnia inwentaryzacja (albo zero od założenia pozycji) + przyjęcia po niej − zużycie z wpisów „z auta” po niej. Zużycie liczy się po nazwie (`fittingKey`, bez wielkości liter i ogonków): pozycja w sztukach z kształtek wpisu, w metrach z rur (cm → m). Mapa Yjs `studyVan`: `i␁id` pozycja, `e␁pozycja␁id` zdarzenie, `s␁budowa` ostatni wybór źródła — każde zdarzenie pod własnym kluczem, więc dwa telefony nie nadpisują sobie stanu. Wpis bez `supply` to „z auta”; `supply: "site"` zapisuje się tylko przy kształtkach albo rurach. Stan może wyjść ujemny (zużycie większe niż zapisany stan) — lista podpowiada „policz”.
- **Budżet precache.** Po tej zmianie precache przekroczył 4 MiB; z precache wypadł `y-webrtc` (~110 KB — synchronizacja i tak wymaga sieci, po pierwszym połączeniu jest w `static-assets`) i `jobPdf` (PDF-y są poza precache jak protokół). Precache 3993 KiB.
- **Ograniczenia.** Wpisy sprzed założenia pozycji nie odliczają się (stan zaczyna się od zera albo od inwentaryzacji). Nazwa w aucie musi odpowiadać nazwie we wpisie. „Oznacz wszystko jako zamówione” nie dotyczy auta — po zakupie dopisuje się przyjęcie. Starsza wersja aplikacji nie zna mapy `studyVan` ani pola `supply` (zachowuje je we wpisie).
- **Testy.** Vitest: `src/lib/study/van.test.ts` (stan z historii, dostawa się nie liczy, metry z cm, czyszczenie, Yjs dwa telefony, „Cofnij”, kopia, „Do auta” w tekście), `src/lib/fullBackup.test.ts`. E2E: `e2e/van.spec.ts` (pozycja ze stanem i minimum, wpis „z auta” i „dostawa”, „dokupić 1”, „Do auta” w hurtowni, przyjęcie), `e2e/bundle.spec.ts`, regresja synchronizacji (`file-sync`, `pwa`, `sync-code`).
- **Commit.** `1d3a86d` (2026-11-02).

## Praca: jedna lista do hurtowni (H1.4, plan 2026-10-29)

- **Co robi.** W dzienniku, w wierszu budów, pigułka **„Do hurtowni (n)”** (gdy jest co zamawiać) otwiera listę: braki „Brakuje” oraz rury i kształtki od ostatniego zamówienia ze wszystkich budów w toku, w grupach „Na budowę: …”. Jedna wiadomość: „Kopiuj” albo „WhatsApp” (na numer hurtowni, jeśli budowy mają ten sam). **„Oznacz wszystko jako zamówione”** robi to, co przycisk w karcie budowy, dla każdej budowy naraz — jeden dymek z „Cofnij” dla wszystkich.
- **Gdzie.** `src/lib/study/order.ts` (`wholesaleGroups`, `wholesaleText`, `sharedSupplierPhone`, `WholesaleGroup`), `src/components/study/WholesaleOrderDialog.tsx`, `src/components/study/StudyJournal.tsx` (pigułka `wholesale-open`). Zapis: `markSiteOrdered` / `undoSiteOrdered` (`siteActions.ts`) — te same co w karcie, więc historia zamówień i statusy braków zmieniają się tak samo.
- **Jak działa.** Grupy liczy ta sama `siteOrder` co karta budowy (kształtki i rury od `orderedAt`), braki tylko ze statusem „Brakuje”. Budowy w archiwum i bez niczego do zamówienia są pominięte. Fuchy są na liście jak budowy (materiał z hurtowni). Numer: `sharedSupplierPhone` bierze numer, gdy wszystkie wpisane numery są tym samym numerem; różne numery albo brak — WhatsApp pyta o odbiorcę.
- **Ograniczenia.** Braki w aucie są grupą „Do auta” (H1.3, niżej). Lista nie pozwala odznaczyć pojedynczej pozycji — do tego jest karta budowy.
- **Testy.** Vitest: `src/lib/study/order.test.ts` („H1.4”: grupy, archiwum i puste pominięte, tekst, wspólny numer). E2E: `e2e/wholesale.spec.ts` (390 px: dwie budowy w grupach, oznaczenie wszystkiego, „Cofnij”), regresja `e2e/site-order.spec.ts`.
- **Commit.** `67d29a6` (2026-11-02).

## Praca: autor przy wpisach, brakach i punktach (H5.1, plan 2026-10-29)

- **Co robi.** W Ustawieniach → Ogólne pole **„Twoje imię w Pracy”**. Nowe wpisy dziennika, dopisane braki i zmiany kroków punktów zapisują to imię. Pozycje innej osoby (np. pomocnika, z innego telefonu) mają podpis: na osi dziennika „· Marek” za rodzajem wpisu (np. „Notatka · Marek”; margines godziny obcinał dłuższe imiona), przy braku „· Marek”, przy punkcie „→ próba · Marek”. Swoich pozycji aplikacja nie podpisuje.
- **Gdzie.** `src/lib/study/companyPrefs.ts` (`AUTHOR_KEY` = `kaczy.study.author.v1`, `cleanAuthor`, `currentAuthor`, `useAuthor`, `setAuthor`, `otherAuthor`), pole `by` w `JournalEntry` (`journalEntry.ts`, `JOURNAL_ENTRY_KEYS`), `Shortage` (`shortages.ts`, `addShortage(…, by)`), `WaterPoint` (`points.ts`); zapis: `addJournalEntry` / `updateJournalEntry` (`journalActions.ts`), `togglePointStep` (`pointsStore.ts`), `SiteShortagesPanel.tsx`. Widok: `JournalItem.tsx`, `SiteShortagesPanel.tsx`, `SitePointsPanel.tsx`, `GeneralSettings.tsx`.
- **Jak działa.** Imię jest na urządzeniu (localStorage), nie w dokumencie — każdy telefon to inna osoba. Wpis zachowuje autora przy poprawkach treści; punkt dostaje autora ostatniej zmiany kroków. Imię czyści `safeLine` (bez znaków sterujących), do 40 znaków. Pole `by` jest nowe: starsza wersja aplikacji zachowuje je we wpisach (`JOURNAL_ENTRY_KEYS` chroni nieznane pola), ale przepisując listę braków albo punkt — gubi.
- **Ograniczenia.** Godziny na budowach nie mają autora: jedna pozycja na dzień i budowę, więc dwie osoby nadpisywałyby sobie wpis — potrzebne osobne klucze na osobę (razem ze wspólną budową, H5.3). Bez ustawionego imienia nic się nie podpisuje.
- **Testy.** Vitest: `src/lib/study/author.test.ts`, `src/lib/study/yStudy.test.ts` („autor wpisu”: drugi telefon i poprawka). E2E: `e2e/author.spec.ts`.
- **Commit.** `7b5e534` (2026-11-02).

## Praca: dyktowanie bez internetu i tekst na żywo podczas nagrania (H6.1, H6.2, plan 2026-10-29)

- **Co robi.**
  - **H6.1:** w Ustawienia → Ogólne → „Dyktowanie głosem” jest wiersz „Bez internetu” z przyciskiem **„Sprawdź i pobierz polski”**. Gdy przeglądarka potwierdzi polski na urządzeniu (albo go pobierze), każde „Dyktuj” (wpis, braki, kształtki, notatki) działa lokalnie: bez internetu, głos nie wychodzi z telefonu i nie trzeba zgody na usługę Google. „Wyłącz” wraca do usługi przeglądarki. Bez internetu i bez potwierdzonego polskiego „Dyktuj” mówi to wprost, zamiast pokazać błąd sieci.
  - **H6.2:** w pasku nagrywania w arkuszu wpisu jest przełącznik **„Tekst na żywo”**: podczas nagrania rozpoznaje mowę i dopisuje zdania do pola tekstu wpisu. Jest domyślnie wyłączony, a wybór zostaje zapamiętany na urządzeniu.
- **Gdzie.** `src/lib/localSpeech.ts` (wspólne `SpeechRecognitionLike` i `speechRecognitionCtor`, `hasLocalSpeechApi`, `localSpeechReady` / `setLocalSpeechReady` — flaga `kaczy.dictation.local.v1`, `localSpeechStatus`, `installLocalSpeech`, `DICTATION_LANG`), `src/hooks/useDictation.ts` (`processLocally` przy fladze, komunikat offline, błąd lokalny zdejmuje flagę), `src/components/settings/GeneralSettings.tsx` (`LocalDictationRow`), `src/lib/liveTranscript.ts` (`transcriptMode`, `startTranscript`, `liveTextWanted` / `setLiveTextWanted`, klucz `kaczy.voice.liveText.v1`), `src/components/VoiceAttachmentParts.tsx` (`useLiveText`, przycisk w `RecordingBar`, prop `onTranscript` w `VoiceRecorder`), `JournalEntrySheet.tsx` (dopisywanie do tekstu).
- **Jak działa.** Web Speech API: statyczne `SpeechRecognition.available({ langs: ["pl-PL"], processLocally: true })` i `install(…)`, a w instancji `processLocally = true`. **Pułapka:** w Chromium testów (2026-11-02) samo `available()` wywraca kartę („Target crashed”) — pierwsza wersja pytała przy każdym montowaniu dyktowania i ponad 100 testów e2e padło na „Page crashed”, także w Notatkach. Dlatego przeglądarka jest pytana **tylko po stuknięciu** w Ustawieniach, a wynik trzyma flaga `kaczy.dictation.local.v1`; dyktowanie i tekst na żywo czytają tylko flagę (stuknięcie „Dyktuj” decyduje od razu, bez czekania przed `start()`). Błąd lokalnego rozpoznawania (poza ciszą) zdejmuje flagę. Tekst na żywo działa lokalnie, gdy flaga jest ustawiona, a w przeciwnym razie przez usługę przeglądarki — tylko z internetem i zgodą na dyktowanie. Bez tego przełącznika nie ma. Chrome kończy sesję po ciszy, więc rozpoznawanie wznawia się samo (do 60 razy). Każdy błąd poza ciszą wyłącza tekst, zdejmuje zapamiętany wybór i pokazuje komunikat, a nagranie trwa dalej.
- **Ograniczenia i pułapki.** **Nie sprawdzone na telefonie** (polecenie 2026-11-02 „rób bez sprawdzenia”; próby H4.2/H6.1/H6.2 nadal warto zrobić). Część Androidów nie daje mikrofonu dwóm odbiorcom naraz — wtedy tekst się wyłączy, ale możliwe też, że nagranie wyjdzie ciche; dlatego przełącznik jest domyślnie wyłączony. API rozpoznawania na urządzeniu jest nowe (Chrome 139+); bez niego wiersza w Ustawieniach nie ma, a dyktowanie działa jak dotąd. Jeśli na telefonie „Sprawdź i pobierz polski” wywróci kartę, przeglądarka ma tę samą wadę co Chromium testów — wtedy wystarczy odświeżyć, flaga się nie ustawi. Tekst na żywo jest tylko w arkuszu wpisu, nie w notatkach.
- **Testy.** Vitest: `src/lib/localSpeech.test.ts`, `src/lib/liveTranscript.test.ts`. E2E: `e2e/dictation-offline.spec.ts` (udawane API: aplikacja sama nie woła `available()` — test regresji wywrotki, dyktowanie lokalne bez zgody, komunikat offline, pobranie w Ustawieniach, tekst na żywo ze sztucznym mikrofonem, zajęty mikrofon).
- **Commit.** `092e3c1` (2026-11-02).

## Praca: zdjęcia z dnia — wpisy z galerii z godziną zrobienia (H4.3 i H4.4, plan 2026-10-29)

- **Co robi.** W pasku budów dziennika jest przycisk **„Zdjęcia z dnia”**. Wybierasz zdjęcia z galerii (do 60 naraz). Aplikacja proponuje wpisy, np. „07:40–07:55 · 2 zdjęcia” i „13:05 · 1 zdjęcie”, z miniaturami. Przy każdym wpisie jest lista budów z podpowiedzią i informacja, skąd ta podpowiedź pochodzi. Przycisk „Dodaj wpisy” zapisuje wpisy z godziną zrobienia zdjęcia, nie z godziną importu.
- **Gdzie.** `src/lib/exif.ts` (`readExif`, `parseExifDate`, `EXIF_READ_BYTES`), `src/lib/study/photoImport.ts` (`groupPhotos`, `PHOTO_GAP_MS`, `PHOTO_IMPORT_MAX`), `src/components/study/PhotoDayDialog.tsx`, przycisk i stan `photoDayOpen` w `StudyJournal.tsx`. Nowe opcjonalne pole `site` w `NewJournalEntry` (`journalActions.ts`) — `addJournalEntry` zapisuje wpis na tej budowie zamiast na bieżącej.
- **Jak działa.**
  - **EXIF (decyzja H-8: własny parser):** z pierwszych 128 KB pliku, przed zmniejszeniem (`prepareImage` przy dużych plikach gubi EXIF). Czyta JPEG → APP1 „Exif” → TIFF (oba porządki bajtów) → `DateTimeOriginal` (albo `DateTimeDigitized`) z `OffsetTimeOriginal`, jeśli jest, oraz GPS (stopnie, minuty, sekundy, N/S/E/W, dokładność z `GPSHPositioningError`, domyślnie 50 m). Plik jest niezaufany: każdy odczyt sprawdza granice, katalog ma najwyżej 256 pól, a uszkodzenie daje pusty wynik. Bez czasu w EXIF godzina pochodzi z `File.lastModified`, a okno o tym mówi.
  - **Grupy (`groupPhotos`):** zdjęcia są sortowane po czasie. Nowy wpis zaczyna się po przerwie ponad godzinę, przy innym dniu, przy innej budowie wynikającej z GPS albo po 5 zdjęciach (limit wpisu). Budowa grupy: z GPS (`nearestSite`, 300 m) → z dnia (budowy z godzinami albo wpisami tego dnia; bieżąca, jeśli jest wśród nich, albo jedyna) → bieżąca → bez budowy.
  - **Lokalizacja zdjęcia** służy tylko do podpowiedzi i nie trafia do wpisu — zgodnie z decyzją z 2026-10-18 lokalizacja zapisuje się wyłącznie po „Tu jestem”.
  - **Bez Workera:** odczyt 128 KB z każdego z najwyżej 60 plików to ułamek sekundy, więc Worker i nowa zależność nie były potrzebne (punkt planu o Workerze i przeglądzie `performance-engineer` zamknięty tą decyzją).
- **Ograniczenia i pułapki.** HEIC (iPhone) i PNG nie mają tu EXIF — czas idzie z pliku. Android może usuwać GPS przy wyborze z galerii (próba H4.2 na telefonie nadal otwarta) — wtedy budowę podpowiadają godziny i wpisy dnia. Pliki do 2 MB `prepareImage` zapisuje bez zmian, więc ich EXIF (z GPS) zostaje w magazynie zdjęć na urządzeniu, tak jak przy zwykłym dodawaniu zdjęć. Wpisy mają rodzaj „ok” i są bez tekstu, opis dopisuje się w arkuszu. Etapu i punktu nie przypina się przy samym zapisie — robi to pigułka przy grupie (H4.4, niżej).
- **Etap i punkt (H4.4).** Przy każdej grupie, gdy budowa ma etapy albo punkty, pojawiają się dwie listy: „Etap przy wpisie …” i „Punkt przy wpisie …”. Etap tylko przypina wpis, nie odhacza go w karcie — tak jak „Zdjęcia do protokołu przy etapie” w arkuszu. Punkt ustawia pole `point`, więc zdjęcie trafia do wiersza punktu w karcie (miniatura „Ostatnie zdjęcie”). Wybór zmienia się przy zmianie budowy. Przy zapisie wartość jest sprawdzana jeszcze raz względem etapów i punktów tej budowy (`siteChoices`), więc nieaktualny id nie zapisze się w wpisie. Na wpisie dziennika widać etap (`journal-entry-stage`), punkt nie ma własnej etykiety.
- **Testy.** Vitest: `src/lib/exif.test.ts` (oba porządki bajtów, przesunięcie strefy, GPS 0,0 i zerowy mianownik, ucięte i zaszumione pliki), `src/lib/study/photoImport.test.ts` (przerwa, GPS, podpowiedź z dnia, bieżąca, limit, inny dzień). E2E: `e2e/photo-day.spec.ts` (prawdziwy JPEG z wstawionym EXIF: dwa wpisy, godziny na osi, budowa z wpisów dnia, axe; zdjęcie bez EXIF; etap i punkt tej budowy przy grupie).
- **Commit.** H4.3 `0c6eafc`, H4.4 `017769b` (2026-11-02).

## Praca: paczka budowy `.budowa` dla pomocnika (H5.2, plan 2026-10-29)

- **Co robi.** W karcie budowy przycisk **„Wyślij budowę pomocnikowi”** tworzy plik `Nazwa.budowa` i oddaje go do systemowego udostępniania (WhatsApp) albo do pobrania. Do wyboru: zdjęcia z wpisów (domyślnie tak) i dostęp do budowy — kod do bramy, klucze (domyślnie nie). Okno ostrzega, że plik zawiera adres i zdjęcia z wnętrza. Druga osoba w „Nowa budowa” wybiera **„Z pliku”**, widzi, od kogo jest plik (imię niezweryfikowane), z którą budową go scalić i co dojdzie, po czym klika „Wczytaj”. Działa bez serwera i offline. Plik ma limit 40 MB i 200 zdjęć: gdy się nie mieszczą, wypadają najstarsze, a komunikat podaje ile (`overLimit` w `sitePackageIo.ts`).
- **Gdzie.** `src/lib/study/sitePackage.ts` — czyste funkcje: `buildSitePackage`, `parseSitePackage`, `planImport`, `fromFileAuthor`, `sitePackageName`, `collisionName`, limity `SITE_PACKAGE_*`. `src/lib/study/sitePackageIo.ts` — praca na danych: `exportSitePackage`, `readSitePackageFile`, `importTargets`, `previewSitePackage`, `applySitePackage`. `src/components/study/SitePackageDialogs.tsx` — `SitePackageExportDialog` i `SitePackageImportDialog`. Wpięcie: `SiteCardDialog.tsx` (stan `sendOpen`), `NewSiteDialog.tsx` (prop `onPackage`, ukryty `input[type=file]`), `StudyJournal.tsx` (stan `sitePackage`, po wczytaniu otwiera kartę).
- **Jak działa.** Plik to JSON `{ format: "notki-budowa", version: 1, … }`: karta (id, nazwa, adres, opcjonalnie dostęp), etapy, braki, plan na dziś, pomieszczenia, punkty, wpisy i opcjonalnie `images` (klucz SHA-256 → data URL).
  - **Co nie wychodzi z urządzenia:** pieniądze (stawki, rozliczenia, fuchy), telefony i kontakty, podpisy i nazwiska podpisujących, kwota i akceptacja robót dodatkowych, zamrożona stawka punktu, kto podjął decyzję (zostaje „Inwestor”), lokalizacja wpisów, nagrania, oryginały narysowanych zdjęć, dane Nauki (temat, odhaczenia) i odpowiedzialny za usterkę. Wpis przechodzi przez listę dozwolonych pól (`PACKAGE_ENTRY_KEYS`), tę samą przy eksporcie i odczycie, więc nowe pole nie wyjdzie, dopóki ktoś go tam nie dopisze.
  - **Zdjęcia** są dekodowane i kodowane od nowa przez canvas (JPEG 0,9, PNG zostaje PNG), więc nie mają EXIF ani GPS z aparatu. Dostają przez to nowe klucze (sam SHA-256, kopia nie jest zapisywana na urządzeniu nadawcy) — wpisy w paczce wskazują na nowe klucze, podpisy zdjęć idą razem z nimi. Licznik zdjęć w podglądzie pomija te, które już są na urządzeniu.
  - **Odczyt** traktuje plik jako niezaufane dane (przegląd `security-reviewer` 2026-11-02): dokładny format i wersja, rozmiar ≤ 40 MB przed odczytem, każda lista przez swoje `clean*` z limitem (≤ 500 wpisów, ≤ 200 zdjęć), teksty przez `safeLine`. Czasy spoza zakresu 0…teraz + 1 dzień odpadają — inaczej `9e15` wygrywałby każde scalenie. Zdjęcia przechodzą tylko te, do których odwołują się wpisy, jako base64 JPEG/PNG/WebP ≤ 2 MB. Przy zapisie bajty rozpoznaje `sniffImage` (≤ 40 MP), a `putBytes` sprawdza zgodność z kluczem.
  - **Budowa docelowa:** użytkownik wybiera ją z listy. Na liście jest istniejąca budowa o tym samym id lub nazwie oraz zawsze „nowa budowa”. „Nowa budowa” nigdy nie trafia na zajęte id ani nazwę (także budowy znanej tylko z wpisów) — kolejno nazwa z pliku, „Lipowa 5 (od Marek)”, „… 2”, „… 3” (`freeSite`), bo `saveSiteCard` na zajętym id nadpisałby cudzą kartę. Nic nie scala się po cichu.
  - **Scalenie (`planImport`):** wpisy przychodzą tylko z nowym id, z budową docelową. Etap i punkt we wpisie zostają tylko wtedy, gdy istnieją w budowie docelowej. Etapy, braki i plan scalają się po id, wygrywa nowsza zmiana (`done`, `changed ?? at`, `doneAt ?? at`). Nowe pozycje dochodzą do limitu listy, a nadmiar jest liczony jako „pominięte”. Punkt przechodzi tylko do istniejącego albo dochodzącego pomieszczenia. Braki, punkty i wpisy z pliku mają autora `„<imię> · z pliku”` (H5.1), także gdy imię jest takie samo jak Twoje.
  - **Zapis (`applySitePackage`):** najpierw zdjęcia, potem karta nowej budowy (`saveSiteCard`), potem reszta w jednej transakcji Yjs. Karta musi powstać osobno, bo `setSite*` czytają projekcję `getStudy()`, która widzi kartę dopiero po zakończeniu transakcji.
- **Ograniczenia i pułapki.** Usunięcia nie przechodzą: pozycja usunięta u Ciebie, a obecna w pliku, wraca (okno o tym mówi). Wpis, który już jest, nie zmienia się, bo wpisy nie mają czasu zmiany — poprawki pomocnika w starym wpisie nie dojdą. Imię nadawcy jest niezweryfikowane. Paczka bez zdjęć nie zawiera kluczy zdjęć ani zdjęć „po naprawie”. Zdjęcia, których nie ma na urządzeniu albo które po ponownym kodowaniu mają ponad 2 MB, są pomijane i liczone w toaście. Godziny, dokumenty, zgłoszenia serwisowe i zamówienia nie wchodzą do pliku.
- **Testy.** Vitest: `src/lib/study/sitePackage.test.ts` (co nie wychodzi, odczyt, czasy z przyszłości, filtr zdjęć, scalenie, nazwy). E2E: `e2e/site-package.spec.ts` (eksport z brakiem i usterką → import w drugim kontekście jako nowa budowa → ponowny import „nic nowego”; obcy plik; axe obu okien).
- **Commit.** `5fe45eb` (2026-11-02).

## Praca: zlecenia własne — fuchy (H3.4, plan 2026-10-29)

- **Co robi.** Fucha to karta budowy z panelem **„Zlecenie własne”**: status (Wycena → Umówione → Zrobione → Zapłacone), „Co zrobić”, termin, wycena z pozycjami robocizny i materiału, marża na materiał w %, sumy („Razem dla klienta”) i **„PDF wyceny”**. Zakłada się ją w oknie „Nowa budowa” przełącznikiem „Zlecenie własne” (nazwa, klient, telefon, adres, co zrobić) albo z listy **„Zlecenia”** (pigułka obok „+ Nowa budowa” w dzienniku, z liczbą zleceń i kwotą niezapłaconą). Istniejącą kartę zmienia się w fuchę przyciskiem „To zlecenie własne (fucha)” na dole karty; „To nie jest fucha” cofa to (z „Cofnij”). Fucha ma te same wpisy, zdjęcia, materiał i godziny co budowa; panel „Rozliczenie” (dla budów szefa) jest przy niej ukryty. Umówiony termin pojawia się w Kalendarzu („Praca: 1 zlecenie”). Pigułka fuchy w dzienniku ma ikonę klucza zamiast pinezki.
- **Gdzie.** Model: `src/lib/study/jobs.ts` (`JobStatus`, `JobMeta`, `QuoteItem`, `Job`, `cleanJobMeta`, `cleanQuoteItem`, `quoteTotals`, `itemClientTotal`, `unpaidTotal`, `sortJobs`, `parseQty`, `parseMargin`, `termLabel`). Yjs: `src/lib/study/yJobs.ts` (`createYJobs`), akcje i hooki: `src/lib/study/jobsStore.ts` (`useJob`, `useJobs`, `getJobs`, `setJobMeta`, `saveQuoteItem`, `removeQuoteItem`, `removeJob`, `restoreJob`). PDF: `src/lib/study/jobPdf.ts` (`buildJobPdf`, `jobPdfName`). UI: `src/components/study/SiteJobPanel.tsx`, `JobsDialog.tsx`, `NewSiteDialog.tsx` (`initialJob`), `SiteCardDialog.tsx`, `StudyJournal.tsx`. Kalendarz: `src/lib/study/calendarMarks.ts` (`StudyDayMarks.jobs`), `src/components/calendar/useStudyDayMarks.ts`, `DayCell.tsx`. Kopia: sekcja `jobs` w `FullBackup` (`noteSchema.ts`, `exportNotes.ts`).
- **Jak działa.** Mapa Yjs `studyJobs` w dokumencie notatek: `j␁budowa` wpis zlecenia `{ status, statusAt, doneAt?, scope?, term?, margin?, created }`, `i␁budowa␁id` pozycja `{ kind, name, qty, unit, price, order }`. Karta jest fuchą, gdy ma wpis `j␁…` — rodzaj nie siedzi w `SiteCard`, bo starsza wersja przepisuje kartę przez `cleanSite` i zgubiłaby nieznane pole, a fucha stałaby się budową szefa. Pieniądze są poza kartą (zasada 4 planu: nie trafią do wspólnej budowy z pomocnikiem). Każda pozycja ma własny klucz, więc dwa telefony dopisujące pozycje scalają się bez strat; pozycje bez wpisu zlecenia są pomijane. Marża liczy się tylko na materiał; klient w PDF widzi ceny materiału już z marżą, a „Razem” to suma kwot pozycji dla klienta (ta sama w panelu i PDF). „Niezapłacone” to suma wycen zleceń ze statusem „Zrobione”. Wpisanie terminu przy statusie „Wycena” przestawia go na „Umówione”. Lista „Zlecenia”: umówione według terminu, potem wyceny, zrobione i zapłacone (od najnowszej zmiany statusu). Kopia scala bez nadpisywania (`mergeDump`).
- **Ograniczenia i pułapki.** Bez faktur i podatków (decyzja H-3); potwierdzenie wykonania z podpisem — H3.5 niżej. Status „Zapłacone” ma pole „Wpłacono przy rozliczeniu” (B2.10 planu końcowego, 2026-12-17, `PaidAmountRow.tsx`, pole `paidAmount` w `j␁…`, `paidShortfall` w `jobs.ts`): mniej niż „do zapłaty” (po zaliczce) — reszta wchodzi do „Niezapłacone” (`unpaidTotal`) i jest pokazana jako „brakuje …”; puste pole — zapłacone w całości. `doneAt` to chwila wykonania (audyt P3, P7): ustawia ją „Zrobione” albo od razu „Zapłacone”, przeżywa zapłatę, znika po cofnięciu do wyceny lub umówienia; czytaj ją przez `doneTime`. Po korekcie faktury lista zleceń, karta klienta i nagłówek zlecenia („… po korekcie”) pokazują kwotę z `jobPayable`, tę samą, którą liczy „Niezapłacone”; sama wycena się nie zmienia. „Moje zlecenia” w Grafiku liczy pełną kwotę zapłaconych, też po korekcie, a przy VAT netto (`jobIncome`). Nazwa fuchy dzieli przestrzeń nazw z budowami (`siteKey`), więc nie może się powtórzyć. Starsza wersja aplikacji nie zna mapy `studyJobs` — fucha wygląda w niej jak zwykła budowa. Termin w Kalendarzu jest tylko znacznikiem dnia (bez przypomnienia).
- **Testy.** Vitest: `src/lib/study/jobs.test.ts` (czyszczenie, sumy z marżą, „Niezapłacone”, kolejność listy, Yjs: zakładanie, status z datą, scalanie dwóch telefonów, usunięcie i „Cofnij”, kopia bez nadpisywania), `src/lib/study/calendarMarks.test.ts` (termin umówionej fuchy), `src/lib/fullBackup.test.ts` (fucha wraca z kopii). E2E: `e2e/jobs.spec.ts` (390 px: wycena z marżą, „Zrobione” → niezapłacone, „Zapłacone”, odświeżenie, bez przewijania w bok; 1440 px: PDF wyceny, termin → „Umówione” i Kalendarz, „To nie jest fucha” z „Cofnij”, axe WCAG 2.2 AA panelu; zamiana karty szefa w fuchę).
- **Commit.** `14beb6d` (2026-11-02).

## Praca: wycena jako dokument (plan wycen i klientów, Etap 3: 3.1–3.6, 2026-11-13)

- **Co robi.** Wycena fuchy to dokument dla klienta: **numer** `W/seria/rok/kolejny` (przycisk „Nadaj numer”, albo sam przy pierwszym PDF-ie, „Klient przyjął” i „Podpis klienta”), **data wystawienia** i **„Ważna do”** (domyślnie +14 dni), **rabat na całość** (%), **VAT** (Bez VAT / Netto + VAT / Brutto, stawki 23, 8, 5, 0%), **uwagi i warunki** (do 500 znaków, z przyciskiem „Wstaw domyślne warunki” z Ustawień → Ogólne → „Domyślne warunki wyceny”), **stan** (Szkic, Wysłana, Przyjęta, Odrzucona z „3 dni temu”) i akceptacja podpisem klienta. Panel pokazuje rabat, netto, VAT i „Razem brutto”; nagłówek panelu i lista Zleceń pokazują kwotę do zapłaty, a na liście wycena w stanie wysłana/przyjęta/odrzucona ma pigułkę zamiast inwestora. „PDF wyceny” ma teraz **tabelę** (Lp., Nazwa, Ilość, J.m., Cena, Wartość; nagłówek powtarzany na kolejnych stronach), dane klienta z kartoteki (2.1), numer, daty, rozbicie rabatu i VAT, uwagi i pole „Akceptacja wyceny” z obrazem podpisu klienta, gdy jest ważny dla obecnej treści. Udostępnienie lub pobranie PDF-u ustawia stan „Wysłana”.
- **Gdzie jest.** Dokument i obliczenia: `src/lib/study/quoteDoc.ts` (`QuoteDoc`, `cleanQuoteDoc`, `applyQuoteDoc`, `nextQuoteNumber`, `effectiveValidUntil`, `quoteState`, `sinceLabel`, `CONTENT_FIELDS`). Sumy: `quoteSummary` w `jobs.ts` (`subtotal`, `discount`, `net`, `vat`, `payable`); `quoteTotals` zostaje rozbiciem robocizna/materiał/marża sprzed rabatu. Zapis: `yJobs.ts` (`setDoc`, klucz `q␁budowa`), `jobsStore.ts` (`setQuoteDoc`, `ensureQuoteNumber`). UI: `src/components/study/QuoteDocPanel.tsx` (w `SiteJobPanel.tsx`), lista: `JobsDialog.tsx`. PDF: `jobPdf.ts` (`buildJobPdf`, `buildJobDonePdf`, `summaryRows`) i `pdfWriter.ts` (`table`, `keyValue`, `PdfColumn`). Faktura: `linesFromJob` i domyślny tryb cen i stawka w `InvoiceDialog.tsx`. Domyślne warunki: `quoteTermsStore` w `companyPrefs.ts` (klucz `kaczy.study.quoteTerms.v1`, w kopii wśród ustawień).
- **Jak działa.** Dokument leży w **osobnych kluczach** `q␁budowa␁pole` (po jednym na pole) mapy `studyJobs`, a nie w `JobMeta`: starsza wersja przepisuje wpis `j` przy każdej zmianie statusu i zgubiłaby nieznane pola, a nieznany klucz `q` ignoruje. Osobny klucz na pole i zapis tylko zmienionych pól sprawiają, że edycje różnych pól na dwóch telefonach scalają się (np. przyjęcie wyceny na jednym i zmiana uwag na drugim); `setDoc` waliduje całą zmianę przed zapisem, więc błędna wartość (rabat 150) niczego nie kasuje. Stany wyceny to **pola z datą** (`sentAt`, `acceptedAt`, `rejectedAt`), nie nowe wartości `JOB_STATUSES` (starsza wersja odrzuca zlecenie z nieznanym statusem). Stan pokazuje **najnowszy** znacznik: ponowne wysłanie po odrzuceniu to znowu „Wysłana”. Kolejność obliczeń: pozycje z marżą na materiał → rabat na całość → VAT; zaokrąglenia do grosza w każdym kroku, więc panel, PDF, lista i „Niezapłacone” pokazują tę samą liczbę (`payable`). Przy cenach netto VAT dochodzi (brutto = netto + VAT), przy brutto jest wyciągany z kwoty. Zmiana treści widocznej dla klienta (`CONTENT_FIELDS`: ważność, VAT, stawka, rabat, uwagi) odświeża znacznik `c␁budowa`, czyli **unieważnia wcześniejszy podpis** (`signatureValidFor`), tak jak zmiana pozycji; zmiana numeru, stanu i nadanie numeru nie. Dlatego „Ważna do” nie jest zapisywana przy nadaniu numeru (liczy się z daty wystawienia +14 dni), a „Podpis klienta” i „Klient przyjął” najpierw nadają numer. Numer to największy istniejący w serii i roku + 1 (seria z `seriesStore`, ta sama co faktur), więc przeżywa kopię i nie ma osobnego licznika; dwa telefony z tą samą serią mogą dać duplikat. Faktura z wyceny (`linesFromJob`) obniża ceny jednostkowe o rabat (faktura nie ma osobnej linii rabatu) i startuje z trybem cen i stawką z wyceny.
- **Wycena równa fakturze (2.4, 2026-12-26).** Cena klienta (z marżą, a po rabacie także z rabatem) jest zaokrąglana do grosza i dopiero z niej liczy się wartość: `itemClientTotal`, `itemInvoicePrice`, `lineValue` w `jobs.ts`, te same ceny bierze `linesFromJob`. Na wycenie cena razy ilość daje więc wartość, a faktura ma tę samą kwotę co do grosza (`quoteEqualsInvoice.prop.test.ts`: losowe ilości, marże, rabaty i VAT). Decyduje pole `QuoteDoc.unitPrices`: dostaje je nowe zlecenie i każda zmiana treści wyceny. Starsza, niezmieniona wycena liczy się po staremu, żeby podpisana kwota nie zmieniła się sama; kopia też jej nie przełącza. Gdy kwoty się wtedy różnią, okno faktury mówi o tym przed wystawieniem.
- **Ograniczenia i pułapki.** Przy bardzo tanich pozycjach w dużej ilości kwota rabatu może odbiegać od równego procentu, bo rabat zaokrągla się w cenie jednostkowej. Zmiana stawki VAT albo rodzaju cen w oknie faktury zmienia jej kwotę względem wyceny. „Razem” w „Zarobkach miesiąca” (`SiteMonthEarnings.tsx`) liczy netto, gdy VAT jest włączony, bo przychodem wykonawcy jest netto. Domyślne warunki są kopiowane do wyceny dopiero przyciskiem, więc zmiana domyślnego tekstu nie zmienia wysłanych wycen. Wybór klienta w PDF: dane z kartoteki mają pierwszeństwo przed polami karty budowy. Stare wyceny bez dokumentu działają jak dotąd (bez numeru, VAT i rabatu; PDF dostaje numer dopiero po nadaniu). Znana, wcześniejsza czerwień: `src/test/designTokens.test.ts` (`smallHintParagraph` 26 przy limicie 24) była w HEAD przed tą zmianą.
- **Testy.** `src/lib/study/quoteDoc.test.ts` (czyszczenie, rabat i VAT, numeracja, stan, Yjs: zapis, scalanie dwóch telefonów, starsza wersja, „Cofnij” i kopia), `src/lib/study/jobPdf.test.ts` (atrapa jsPDF: tabela, rabat, VAT, uwagi, podpis ważny i unieważniony, wiele stron), `src/components/study/QuoteDocPanel.test.tsx` (numer, ważność, stan, rabat, VAT, uwagi, podpis, sumy w panelu), `src/components/study/InvoiceDialog.quote.test.ts` (zgodność sum faktury i wyceny). E2E i a11y — Etap 6 planu.
- **Commit.** Niezacommitowane (2026-11-13).
- **Commit.** `c749ee2c` (2026-11-13).

## Praca: cenniki w synchronizacji, szablony i pozycje z budowy (plan wycen i klientów, Etap 4: 4.1–4.6, 2026-11-13)

- **Co robi.** (4.1) **Cennik robocizny i ceny kształtek synchronizują się między urządzeniami** i wchodzą do kopii zapasowej jako sekcja `pricing`; limit cennika robocizny wzrósł ze 100 do 300 pozycji. Stare dane z `localStorage` importują się same przy pierwszym uruchomieniu i znikają stamtąd. (4.2) W wycenie, w rodzaju „Materiał”, są chipy z cennika kształtek („Kolano 16 · 4,50 zł”), a wpisanie znanej nazwy (robocizny albo kształtki, bez ogonków i wielkości liter) **podstawia cenę**, jeśli pole ceny jest puste. (4.3) **Szablony wycen:** „Zapisz jako szablon” robi migawkę pozycji i marży pod nazwą (np. „Łazienka — biały montaż”), „Wstaw szablon” dopisuje je do wyceny (z „Cofnij”; marża szablonu tylko gdy wycena nie ma własnej), szablon da się usunąć z „Cofnij”. (4.4) **„Z punktów”** dopisuje po jednej pozycji robocizny na typ punktu wodnego (liczba punktów × stawka typu albo domyślna z rozliczenia budowy), **„Z zużytego materiału”** dopisuje kształtki (szt.) i rury (m) z wpisów dziennika × cena z cennika; pozycje bez stawki lub ceny są wymienione w komunikacie, a te już obecne w wycenie nie dublują się. (4.5) **„Duplikuj”** zakłada nowe zlecenie „… (kopia)” z pozycjami, zakresem, marżą, rabatem, VAT i uwagami oraz danymi klienta i tym samym powiązaniem z kartoteką; bez numeru, dat, stanu wysyłki, terminu i podpisu. (4.6) **„Nowa wycena”** na karcie klienta zakłada w tle zlecenie „<klient> — wycena” (stan „Wycena”, dane i powiązanie klienta) i otwiera jego kartę.
- **Gdzie jest.** Cenniki: `src/lib/study/yPricing.ts` (`createYPricing`, mapa `studyPricing`: `l␁id` robocizna, `m␁klucz` cena kształtki, `t␁id` szablon), `pricingStore.ts` (`usePricing`, `setPricing`, `usePrices`, `setFittingPrice`, `useTemplates`, `saveTemplate`, `removeTemplate`, `pricingDump`, `mergePricingDump`, `importLegacyPricing`; dawny `materialPrices.ts` usunięty, `SiteMaterialPanel` importuje stąd), model `src/lib/pricing.ts`. Podpowiedzi: `quoteSuggest.ts` (`materialChips`, `suggestPrice`). Szablony: `quoteTemplates.ts` (`cleanTemplate`, `templateFromJob`, `planInsert`), `components/study/QuoteTemplates.tsx`. Pozycje z budowy: `quoteFromSite.ts` (`itemsFromPoints`, `itemsFromUsage`), `components/study/QuoteFromSite.tsx`. Duplikat: `duplicateJob.ts`. Nowa wycena: `src/lib/study/newClientQuote.ts` (w `lib/study`, żeby zależność szła od zleceń do klientów, a nie odwrotnie), przycisk w `ClientCard.tsx`. Kopia: sekcja `pricing` w `FullBackup` (`noteSchema.ts`, `exportNotes.ts`).
- **Jak działa.** Każda pozycja cennika i szablon ma własny klucz w Yjs, więc dwa telefony dodające różne pozycje scalają się bez strat. **Import ze starego `localStorage`** (klucze `kaczy.study.pricing.v1` i `kaczy.study.prices.v1`) używa **deterministycznych id z treści** (`legacyId`: FNV-1a z nazwy bez ogonków, ceny i typu), więc ta sama pozycja zaimportowana na dwóch telefonach to jeden wpis; po imporcie stare klucze są usuwane, żeby pozycja skasowana już w Yjs nie wracała przy kolejnym starcie. Import uruchamia się dopiero po wczytaniu dokumentu z dysku (`yjsStore.ready()`), żeby stare klucze nie znikały przed zapisem do Yjs; wywołuje go też przywracanie starej kopii (która zapisuje te klucze wśród ustawień). Klucze cen kształtek są złożone (`fittingKey`: bez ogonków i wielkości liter), dlatego chipy materiału biorą nazwy z katalogu podpowiedzi `FITTING_SUGGESTIONS` (z ogonkami), a własne nazwy dostają cenę przez `suggestPrice` po wpisaniu. **Odstępstwo od planu (4.4):** zamiast „wyniku kalkulatora → pozycja materiału” pozycje materiału biorą ilości z **zużytego materiału** — kalkulatory Pracy liczą spadki, ciśnienie próby i objętość rur, więc nie dają ilości do wyceny. Szablon przechowuje ceny z chwili zapisu (migawka); późniejsza zmiana cennika go nie zmienia.
- **Ograniczenia i pułapki.** Urządzenie ze starszą wersją nadal zapisuje cenniki w `localStorage` i te zmiany nie trafią do synchronizacji. Ceny kształtek mają limit 1000 pozycji, szablonów jest do 50 (po 60 pozycji). „Duplikuj” nie otwiera nowej karty z panelu (komunikat wskazuje „Zlecenia”), a „Nowa wycena” z karty klienta ją otwiera. Zmiana klienta w kopii robi się na jej karcie budowy (pole „Inwestor”). W testach: dwie pozycje cennika dodane w tej samej milisekundzie sortują się po id, więc testy ustawiają `createdAt` jawnie. Pozostałe czerwone testy pełnego biegu: `designTokens` (`smallHintParagraph`, przed zmianą 26 > 24) i `yjsSync` (niestabilny pod obciążeniem, w izolacji zielony).
- **Testy.** `src/lib/study/pricingStore.test.ts` (Yjs, scalanie, limity, import ze starego localStorage, id z treści), `quoteSuggest.test.ts`, `quoteTemplates.test.ts` (model, plan wstawienia, Yjs), `quoteFromSite.test.ts`, `duplicateJob.test.ts`, `src/lib/study/newClientQuote.test.ts`, `src/lib/fullBackup.test.ts` (sekcja `pricing` i stare klucze), `src/lib/pricing.test.ts`, `src/components/study/QuoteDocPanel.test.tsx` (chipy, auto-cena, szablony, duplikat), `QuoteFromSite.test.tsx`, `src/components/clients/ClientHistory.test.tsx` (nowa wycena). E2E (`e2e/jobs.spec.ts` zapisuje stary klucz cennika — import go obsługuje) i a11y — Etap 6.
- **Commit.** Niezacommitowane (2026-11-13).
- **Commit.** `c749ee2c` (2026-11-13).

## Praca: po wycenie — przypomnienie, wykonanie, zaliczka, przegląd (plan wycen i klientów, Etap 5: 5.1–5.4, 2026-11-13)

- **Co robi.** (5.1) **Wycena bez odpowiedzi:** wycena wysłana klientowi ponad 7 dni temu, wciąż w stanie „Wycena” i bez przyjęcia ani odrzucenia daje wiersz „Wycena bez odpowiedzi: <budowa> — wysłana N dni temu, zadzwoń do klienta” w Dziś i Terminach (i w liczniku Pracy) oraz przypomnienie nad Dziennikiem. (5.2) **Wycena a wykonanie:** panel zlecenia pokazuje materiał wyceniony i zużyty (w cenach zakupu, z cennika kształtek), robociznę wycenioną i godziny z karty budowy × jej stawka godzinowa oraz różnicę w złotych („+30 zł ponad wycenę” / „−50 zł poniżej wyceny”) i sumę; bez godzin i bez zużytego materiału z ceną panelu nie ma, bez stawki jest podpowiedź. (5.3) **Zaliczka:** pole „Zaliczka przed rozpoczęciem prac” (nie większa niż kwota do zapłaty), przycisk „Wpłynęła zaliczka” (zapisuje zwykłą wpłatę w rozliczeniach budowy) i „Cofnij wpłatę”; panel pokazuje „Wpłacono (zaliczka)” i „Do zapłaty”, PDF wyceny ma wiersze „Zaliczka…” i „Pozostało po zaliczce”, a potwierdzenie wykonania pomniejsza „Do zapłaty” o wpłaconą zaliczkę. (5.4) **Przegląd wycen** w oknie „Zlecenia”: filtr stanu (Wszystkie, Szkic, Wysłana, Przyjęta, Odrzucona) i podsumowanie bieżącego miesiąca (wysłane z sumą kwot, przyjęte, odrzucone, skuteczność w procentach); chowa się, dopóki żadna wycena nie została wysłana.
- **Gdzie jest.** `src/lib/study/reminders.ts` (`REMINDER_QUOTE_DAYS`, rodzaj `quote-silent`, 4. argument `studyReminders` = mapa zleceń), `dueRows.ts` (wiersz `quote`), `ReminderRow.tsx`, `StudyDueRows.tsx`, `StudyOverdueSync.tsx`, `StudyJournal.tsx`; `quoteVsActual.ts` (`quoteVsActual`, `hoursLabel`) i `components/study/QuoteVsActualPanel.tsx`; zaliczka: `quoteDoc.ts` (`deposit`, `depositPaid`), `quoteDeposit.ts` (`receiveDeposit`, `revertDeposit`, `DEPOSIT_PAYMENT_ID`), `jobs.ts` (`quoteSummary` ma `paid` i `due`), `jobPdf.ts` (`depositRows`), `QuoteDocPanel.tsx`; przegląd: `quoteReview.ts` (`quoteReview`, `matchesQuoteFilter`, `QUOTE_FILTERS`) i `JobsDialog.tsx`.
- **Jak działa.** Przypomnienie: stan z najnowszego znacznika (`sentAt` późniejszy niż `acceptedAt` i `rejectedAt`), więc ponowne wysłanie po odrzuceniu otwiera sprawę od nowa; budowy w archiwum i bez karty pomija; granica to ścisłe „ponad 7 dni”. Push serwera tego rodzaju nie obsługuje (tylko wiersze w aplikacji). Porównanie: materiał wyceny to `quoteTotals().material` (ceny zakupu, bez marży) kontra `materialUsage().cost`; robocizna to godziny wpisane w karcie budowy (`SiteCard.hours`) × `SiteCard.rate`, **bez godzin z Grafiku** (te dzielą się między budowy dnia i wymagają dnia pracy). Zaliczka: kwota żądana to `deposit` (zmiana unieważnia podpis, jak treść wyceny), a „Wpłynęła zaliczka” zapisuje wpłatę pod stałym id `quote-deposit` (ponowne kliknięcie ją nadpisuje, nie dubluje) i kopiuje kwotę do `depositPaid`, skąd liczą się „Do zapłaty”, PDF-y i „Niezapłacone” (`unpaidTotal` i historia klienta odejmują wpłaconą zaliczkę); zmiana samej wpłaty nie unieważnia podpisu. Przegląd liczy zdarzenia po czasie lokalnym znacznika w wybranym miesiącu (wycena przyjęta w tym miesiącu liczy się do przyjętych także, gdy wysłano ją wcześniej), skuteczność = przyjęte / (przyjęte + odrzucone).
- **Ograniczenia i pułapki.** Wpłata zaliczki w rozliczeniach i `depositPaid` w dokumencie to dwie kopie tej samej kwoty: jeśli ktoś poprawi lub usunie wpłatę osobno w „Należnościach”, `depositPaid` się nie zmieni (cofnięcie robi się przyciskiem „Cofnij wpłatę”). Przegląd pokazuje tylko bieżący miesiąc i zna tylko ostatnie znaczniki wyceny (nie historię ponownych wysłań). W testach: `money(1800)` daje „1800 zł” (bez spacji tysięcy), więc asercje używają `\D?`.
- **Testy.** `src/lib/study/quoteReminder.test.ts`, `quoteVsActual.test.ts`, `quoteDeposit.test.ts`, `quoteReview.test.ts`, `jobPdf.test.ts` (zaliczka), `src/components/study/QuoteVsActualPanel.test.tsx`, `JobsDialog.test.tsx`, `QuoteDocPanel.test.tsx` (zaliczka, sumy).
- **Commit.** Niezacommitowane (2026-11-13).
- **Commit.** `c749ee2c` (2026-11-13).

## Klienci i wyceny — jakość (plan wycen i klientów, Etap 6: 6.1–6.5, 2026-11-13)

- **Co robi.** Zamyka plan: testy e2e i dostępności nowych ekranów, kontrola budżetu paczki, zgodność i synchronizacja dwóch urządzeń, dokumentacja.
- **Gdzie jest.** E2E: `e2e/clients.spec.ts` (dodanie klienta, skróty kontaktu, walidacja NIP, wyszukiwanie, trwałość po odświeżeniu, „Nowa wycena” z karty klienta → wycena z rabatem i VAT → faktura z NIP-em i adresem klienta, klient w palecie poleceń, axe listy i karty) i `e2e/quote.spec.ts` (numer wyceny, rabat, VAT, uwagi, zaliczka z „Do zapłaty”, PDF ustawia „Wysłana”, „Klient przyjął”, szablon, duplikat, filtr i przegląd na liście Zlecenia, axe panelu dokumentu); dwa warianty widoku: 390 px (`@mobile`, bez przewijania w bok) i 1440 px.
- **Jak sprawdzono.** (6.1) Siedem nowych testów e2e zielonych w Chromium (jeden worker). Powiązane specyfikacje bez regresji: `jobs`, `invoice`, `bundle`, `command-palette-study`, `dzis-terminy`, `hydraulika-fittings`, `search-backup`, `site-card-mobile` (29/29). (6.2) Axe WCAG 2.2 AA: lista klientów, karta klienta, panel dokumentu wyceny — bez naruszeń; cele dotyku `coarse:min-h-11` na nowych przyciskach. (6.3) Budżety (`bundle.spec`) zielone: precache 4 585 856 B przy progu 4,4 MiB (zapas ok. 28 KB), wejściowy JS 485,3 KB gzip przy 500; nowe ekrany są w leniwych chunkach (`ClientsView`, `jobPdf`, `quoteDoc`). (6.4) Synchronizacja i zgodność dwóch urządzeń sprawdzone w Vitest na dwóch `Y.Doc` (klienci, dokument wyceny z podpisem, cenniki i szablony, import ze starego `localStorage` z id z treści) oraz zgodność ze starszą wersją (klucz `q␁budowa` ignorowany, wpis `j` przepisany nie gubi dokumentu); osobnego e2e z dwoma telefonami przez przekaźnik nie dodano. (6.5) `opis.md`: działy „Klienci — kartoteka”, „wycena jako dokument”, „cenniki w synchronizacji”, „po wycenie” i ten.
- **Znane czerwone (nie z tego planu).** `src/test/designTokens.test.ts` (`smallHintParagraph`: 26 przy limicie 24 już w HEAD), `src/lib/yjsSync.test.ts` (niestabilny pod obciążeniem, w izolacji zielony), `e2e/today-study.spec.ts` („Dziś: karta powtórek” — liczba z losowej rundy quizu, 8 lub 9 zamiast 10; ten sam błąd na czystym HEAD w osobnym worktree) i błąd lintera w `src/lib/study/mergeLimits.test.ts` (import `yjs` bez wyjątku w `eslint.config.js`).
- **Testy.** Patrz wyżej i sekcje poprzednich etapów.
- **Po przeglądzie `simplify` (2026-11-13).** Wspólne pomocniki zamiast kopii: `round2` i `dmyKey` w `billing.ts`, `addDaysKey` i `dayDiff` z `shifts/pattern.ts`, `newQuoteItemId` w `jobs.ts`, `clientAddress` w `clients/model.ts`, `freeSiteName` w `sites.ts`, `quoteStamp` w `quoteDoc.ts`, `useSiteMaterialUsage` (jedno liczenie zużycia dla obu paneli wyceny). `quoteNotes.ts` (uwagi i limit bez zależności) wydzielony z `quoteDoc.ts`, bo `companyPrefs.ts` jest w ścieżce startowej — wejściowy JS spadł z 485,3 do 481,5 KB. `ensureQuoteNumber` ma domyślne parametry (dzień i seria), `markQuoteSent` jest idempotentne (kolejny PDF nie przesuwa daty wysłania, dopóki treść się nie zmieni ani klient nie zdecyduje). Nazwy klientów składane raz na obiekt (`foldedName`, WeakMap), `proposeClients` z indeksem zamiast filtra na grupę. `summaryParts` (wiersze pośrednie i „do zapłaty” osobno) zamiast cięcia ostatniego wiersza. `DocTotals.gross` i nieużywane eksporty usunięte; test pilnuje, że każde pole `QuoteDoc` jest „treścią dla klienta” albo metadaną (`CONTENT_FIELDS`, `META_FIELDS`), a stawki VAT wyceny są równe stawkom faktury.
- **Świadomie nie zmieniono (raport `simplify`).** Zaliczka ma dwie kopie kwoty (dokument i wpłata w rozliczeniach) — wyprowadzanie z wpłat wymaga zmiany sygnatury `quoteSummary` w całej aplikacji; powiązanie klient↔budowa pozostaje mapą plus tekst `investor`; `studyReminders` zachowuje czwarty parametr; domyślne warunki wyceny zostają per urządzenie; `fieldCls`, `dmy` w starszych plikach i kopie FNV-1a poza zakresem tego diffu.
- **Po przeglądzie `code-review` (2026-11-13).** Poprawione: (1) telefon i adres klienta z kartoteki uzupełniają się dopiero po **wyjściu z pola** „Inwestor” / „Klient” (przy pisaniu „Jan” nie biorą danych krótszego klienta „Jan”); (2) brak dopasowania inwestora do klienta zdejmuje powiązanie budowy tylko wtedy, gdy inwestor **został zmieniony** w tym zapisie — zmiana nazwy klienta w kartotece nie rozłącza budów po cichu przy zapisie innego pola karty (`proposeClient(siteId, card, changed, ask)`); (3) „Cofnij wpłatę” zaliczki zostaje widoczne po wyczyszczeniu kwoty zaliczki; (4) `markQuoteSent` nie zmienia stanu wyceny przyjętej ani odrzuconej przy ponownym pobraniu tego samego PDF-u — nowe wysłanie liczy się dopiero po zmianie treści od ostatniego znacznika; (5, 6) klucze dokumentu wyceny na pole i walidacja przed zapisem (wyżej); (9) „Z punktów” i „Z zużytego materiału” wymieniają w komunikacie pozycje pominięte przez limit 60 pozycji wyceny; (10) usunięty nieużywany `summaryRows`. Testy: `quoteDoc.test.ts` (klucze pól), `quoteSent.test.ts`, `siteClient.test.tsx`, `NewSiteDialog.client.test.tsx`, `QuoteDocPanel.test.tsx`, `QuoteFromSite.test.tsx`.
- **Świadomie nie zmieniono (raport `code-review`).** Import starych cenników z `localStorage` używa deterministycznych id, więc urządzenie, które jeszcze nie zmigrowało swojego `localStorage`, może po czasie odtworzyć pozycję usuniętą już w Yjs na innym urządzeniu (to samo przy przywróceniu starej kopii z ustawieniami); usunięcie wymagałoby znaczników usunięcia i nie jest warte złożoności przy jednorazowej migracji. Zaliczka nadal ma kopię kwoty w dokumencie i w rozliczeniach (patrz wyżej). `CLAUDE.md` poprawiono na próg 4,4 MiB (zgodny z `e2e/bundle.spec.ts`, decyzja właściciela z 2026-11-13); wzrost paczki o chunk `ClientsView` nie był oceniany agentem `performance-engineer`.
- **Commit.** Niezacommitowane (2026-11-13).
- **Commit.** `c749ee2c` (2026-11-13).

## Praca: podpis a późniejsze zmiany, reszta długu w Należnościach (A1–A3 planu Pracy 2026-12-23)

- **Co robi.** (1) Zlecenie „Zapłacone” z niepełną wpłatą jest w „Należności” na Dziś z brakującą resztą, tą samą co w „Niezapłacone”. (2) Zmiana wartości próby szczelności albo daty wpisu zdejmuje podpis z protokołu próby; dymek mówi o tym i ma „Cofnij”. Zmiana rodzaju instalacji w oknie protokołu prosi o nowy podpis. (3) Podpis na protokole odbioru zostaje po zmianie treści, ale wydruk, PDF i tekst mają dopisek „treść zmieniono po podpisie”, a karta i okno podpisu to pokazują, z przyciskiem „Podpisz ponownie”.
- **Gdzie jest.** `src/lib/study/receivables.ts`; `journalActions.ts` (`dropStaleTestSign`, `revertJournalEntry`, `setTestProtocol`); `handover.ts` (`handoverPrint`, `signatureStale`, `STALE_SIGNATURE`); `SiteSignatureDialog.tsx`, `TestProtocolDialog.tsx`, `JournalEntrySheet.tsx`.
- **Jak działa.** Podpis odbioru (`SiteCard.signature`) dostaje pole `print`: odcisk FNV-1a etapów, prób, spadków, otwartych problemów, listy kontrolnej, punktów i liczby zdjęć całej budowy w chwili podpisu. Liczy się z danych, nie z napisów, żeby inne sformułowanie w nowej wersji nie udawało zmiany. Zdjęcia tylko liczbą, bo archiwizacja podmienia ich klucze.
- **Zakres podpisu (audyt P13).** Podpis pod odbiorem częściowym zapisuje id pomieszczeń (`SiteSignature.scope`) i jest tylko na protokole tego zakresu albo jego części (`signatureCovers`); na innym zostaje puste miejsce, a okno mówi, co klient podpisał. Odcisk liczy się wtedy z wybranych pomieszczeń. Podpis bez `scope` (także starszy) obejmuje całą budowę. Karta trzyma jeden podpis: nowy zastępuje poprzedni, o czym okno uprzedza.
- **Decyzja (właściciel, 2026-12-23).** Podpis odbioru nie znika sam, bo jest dowodem, że klient coś podpisał.
- **Ograniczenia i pułapki.** Podpis sprzed tej zmiany nie ma odcisku, więc porównują się daty: poprawka starego wpisu nie zostanie wykryta. Poprawka samego tekstu wpisu nie zdejmuje podpisu próby. Zmiana składu odcisku unieważni wszystkie stare podpisy; pilnuje tego przypięta wartość w teście.
- **Testy.** `receivables.test.ts`, `testProtocol.store.test.ts` („A2”), `signature.test.ts` („A3”).
- **Zgoda na robotę dodatkową i podpis próby po scaleniu (audyt D9, P17, 2026-12-23).** Zmiana treści albo kwoty roboty dodatkowej cofa ją do „czeka na zgodę”; dymek mówi o tym i ma „Cofnij”. Wpis trzyma odcisk tego, na co klient się zgodził (`workPrint`), i odcisk próby z datą pod podpisem (`testPrint`), oba w `journalEntry.ts`. Gdy dwa telefony niezależnie zmienią wpis i zbiorą podpis, `cleanEntry` po scaleniu widzi inny odcisk i nie pokazuje zgody ani podpisu: trzeba zapytać klienta jeszcze raz. Zgody bez odcisku (sprzed tej daty) są ważne jak dotąd. Test: `consent.store.test.ts`.
- **Podpis z datą spoza kalendarza** (uszkodzony plik) odpada w `cleanSignature`, zamiast wywracać okno podpisu (D13).
- **Commit.** `29893d40`, 2026-12-23; zgoda i odciski: `git log` (audyt D9).

## Praca: archiwizacja nierozliczonej budowy i drobne układy na telefonie (B2, B6, B7 planu Pracy 2026-12-23)

- **Co robi.** Okno „Do archiwum” pokazuje nierozliczoną kwotę, bo po archiwizacji budowa znika z Należności na Dziś. Notka „Usuń przykład” jest na dole ekranu Budowa, więc główny przycisk mieści się na pierwszym ekranie telefonu. Kafle liczb w karcie mają na telefonie mniejszy odstęp boczny, żeby „w drodze N” się nie obcinało.
- **Gdzie jest.** `SiteCardDialog.tsx` (`ArchiveDueNote`), `SiteHome.tsx`, `SiteTallyBar.tsx`.
- **Jak działa.** `ArchiveDueNote` bierze kwotę z `useReceivables`, więc jest równa tej na Dziś; to osobny komponent, żeby liczyć ją tylko przy otwartym oknie.
- **Ograniczenia.** Kwota dotyczy rozliczenia budowy (`kind: "site"`). Zlecenia własnego archiwizacja nie ukrywa, więc okno o nim nie ostrzega.
- **Testy.** `e2e/site-billing.spec.ts` („B2”), `e2e/site-home.spec.ts`.
- **Commit.** `327ea0c6`, 2026-12-23.

## Praca: stan faktury — KSeF, wpłaty i wspólna lista (A4, A5, B3, KW2 planu Pracy 2026-12-23)

- **Co robi.** Przy każdej fakturze widać, czy jest „do wgrania”, „wgrana” albo „ma numer” KSeF, oraz czy jest zapłacona, ile zostało i ile dni jest po terminie. Numer KSeF z potwierdzenia wpisuje się przy fakturze; trafia na PDF zamiast „OFFLINE”, do rejestru dla księgowej i sam wypełnia korektę. Wpłaty (kwota i dzień; puste pole znaczy całość) pomniejszają „Niezapłacone” i Należności. Po terminie jest „Przypomnij” z gotowym tekstem. „Faktury (N)” w Narzędziach dziennika to jedna lista z filtrem „Niezapłacone” i „Do KSeF”. Dziś pokazuje „Do wgrania do KSeF: N”.
- **Gdzie jest.** `src/lib/ksef/yInvoiceStatus.ts` (magazyn), `invoiceState.ts` (`ksefState`, `ksefTodo`, `ksefNumberProblem`, `invoiceCases` — faktura z jej korektami, jedyne miejsce, które łączy je po numerze, `invoiceBalances`, `receivedBySite`, `invoicedBySite`), `invoicesStore.ts` (hooki i zapis); `src/components/study/InvoiceItem.tsx`, `InvoicesDialog.tsx`; `src/components/review/TodayInvoiceDue.tsx`; `jobDue` w `src/lib/study/jobs.ts`.
- **Jak działa.** Rekord faktury jest niezmienny (ADR-6), więc stan jest w osobnej mapie Yjs `studyInvoiceStatus`: jeden klucz na pole (`id␁sentAt`, `id␁ksef`) i jeden na wpłatę (`id␁pay␁idWpłaty`). Dwa telefony nie nadpisują sobie wpłat, a pola Etapu 2 (stan wysyłki, UPO) dojdą jako nowe klucze. Kwoty wpłat są w groszach. Stan idzie w kopii w sekcji `invoices` (pole `status`) i w zaszyfrowanym eksporcie faktur. Przy wczytaniu dopisuje się tylko to, czego brakuje.
- **Kontrola numeru.** Wzorzec z FA(3), suma CRC-8 (wielomian 0x07) dla numerów 35-znakowych i zgodność NIP-u ze sprzedawcą na fakturze.
- **Należność z faktury (2.5, 2026-12-26).** Gdy zlecenie ma ważną fakturę, „do zapłaty” to jej kwota po korektach plus to, co dopisano do wyceny ponad zafakturowane (od 1 zł): `invoicedBySite` (`gross`, `net`, `billed`) i `jobPayable`. Zarobek miesiąca (`jobIncome`) bierze część netto z faktury. Testy: `receivables.test.ts`, `jobs.test.ts`, `invoiceState.test.ts`.
- **Saldo.** Do kwoty faktury dolicza się łańcuch jej korekt, a zaliczka ze zlecenia pomniejsza pierwszą fakturę budowy, której korekty nie wyzerowały. Zlecenie „Zapłacone” rozlicza wszystkie faktury; brakującą resztę trzyma wtedy samo zlecenie (`paidShortfall`). Od kwoty odejmuje się większą z dwóch: wpisaną przy rozliczeniu albo sumę wpłat do faktur, bo ta pierwsza zwykle je zawiera. Dług zlecenia liczy się z faktur po korektach (`gross` w `invoicedBySite`), a do tego dochodzi robota dopisana do wyceny ponad to, co już zafakturowano (`billed`, `jobPayable` w `jobs.ts`; różnica poniżej 1 zł to zaokrąglenie). Gdy wycena jest bez VAT, a faktura z VAT, dopisana robota liczy się dopiero ponad kwotę brutto faktury. Faktura wyzerowana i niewystawiona na nowo wraca do wyceny. „Zlecenie: Zapłacone” w dymku po wpłacie pojawia się tylko, gdy nic więcej nie zostało, i nigdy przy fakturze z rozliczenia budowy (`settlesJob`). W przykładowej budowie faktury nie da się wystawić.
- **Ograniczenia i pułapki.** Aplikacja niczego nie wysyła, stan KSeF oznacza użytkownik. Dziś liczy tylko faktury z NIP-em nabywcy wystawione od 2027-01-01 (`KSEF_DUTY_FROM`). Firma, którą obowiązek objął wcześniej, widzi starsze faktury w filtrze „Do KSeF”; zakres trzeba potwierdzić z księgową. „Zarobek w miesiącu” liczy zlecenie dopiero po statusie „Zapłacone”, nie po wpłacie do faktury.
- **Testy.** `src/lib/ksef/invoiceState.test.ts`, `invoicePdf.test.ts`, `receivables.test.ts` („KW2”), `e2e/invoice.spec.ts` (stan faktury, Dziś).
- **Commit.** `d83a7c44`, 2026-12-23.

## Praca: potwierdzenie wykonania fuchy z podpisem (H3.5, plan 2026-10-29)

- **Co robi.** Gdy fucha ma status „Zrobione” albo „Zapłacone”, panel zlecenia pokazuje **„Podpis klienta”** (to samo okno podpisu co przy protokole odbioru) i **„Potwierdzenie wykonania”** — PDF z zakresem, pozycjami, kwotą („Do zapłaty” albo „Zapłacono”), zdaniem „Klient potwierdza wykonanie prac” i podpisem klienta z imieniem i datą. Bez podpisu w aplikacji są też puste linie „Uwagi klienta” do wypełnienia długopisem (2.10). Po zmianie zakresu, marży albo pozycji przycisk mówi „Podpisz ponownie”, a PDF ma puste miejsce na podpis.
- **Gdzie.** `src/lib/study/jobPdf.ts` (`buildJobDonePdf`, `jobDonePdfName`), `src/lib/study/jobs.ts` (`JobMeta.changedAt`, `signatureValidFor`, `signatureConfirmsWork`), `src/lib/study/yJobs.ts` (`touch`), `src/lib/study/pdfWriter.ts` (`signatureDataUrl`, `signatureImageType` — wspólne z protokołem), `src/lib/safeText.ts` (`safeLine`), `src/components/study/SiteJobPanel.tsx` (`sendDonePdf`, `onSign`).
- **Jak działa.** Podpis jest jeden na kartę (`SiteCard.signature`, P2.4) — bez nowego miejsca na dane osobowe. Przegląd `security-reviewer` (2026-11-02) i poprawki: **M1** podpis trafia na potwierdzenie tylko, gdy złożono go po ostatniej zmianie treści dla klienta (`changedAt` ustawiane przy zmianie zakresu, marży i każdej pozycji, w tej samej transakcji Yjs; sama zmiana statusu go nie rusza) — inaczej klient „potwierdzałby” kwotę, której nie widział. **L1/L2** `safeLine` usuwa znaki sterujące (C0, C1) i przełączniki kierunku tekstu z pól karty (`str` w `sites.ts`), z tekstów fuchy (`jobs.ts`), z imienia podpisu i z nazw plików PDF (`pdfFileName`) — nie da się dopisać fałszywej linii („
Zapłacono: 0 zł”) ani odwrócić rozszerzenia. **L3** obraz podpisu rozpoznawany po bajtach, nie po zapisanym typie: PNG z wymiarami z IHDR do 4000 px, JPEG, do 2 MB; reszta = PDF bez obrazu.
- **Nazwa bez „(kopia)” (2.10, 2026-12-26).** Wycena, potwierdzenie i rozliczenie (PDF, nazwa pliku, tekst do wysłania) pokazują nazwę budowy bez dopisku z „Duplikuj wycenę” (`clientSiteName` w `src/lib/study/clientSiteName.ts`). Test: `jobPdf.test.ts`.
- **Podpis a wykonanie (audyt P3).** Na potwierdzeniu jest tylko podpis złożony po oznaczeniu „Zrobione” (`signatureConfirmsWork`, `doneAt`); podpis pod samą wyceną zostaje na PDF wyceny. Zlecenie zapłacone przed 2026-12-23 nie ma `doneAt` i zostaje przy dawnej zasadzie. Kwoty w PDF liczy `jobDue`, więc brakująca reszta, wpłaty do faktur i korekta są takie same jak na ekranie (P11).
- **Ograniczenia.** Podpis dla fuchy i dla protokołu to ten sam podpis — nowy zastępuje stary. Podpis pod odbiorem części pomieszczeń nie liczy się przy zleceniu. PDF raz wysłany zostaje u odbiorcy także po usunięciu podpisu. Pole „Co zrobić” zapisuje się jako jedna linia (nowe linie stają się spacjami).
- **Testy.** Vitest: `src/lib/study/jobs.test.ts` („poprawki po przeglądzie bezpieczeństwa”: ważność podpisu po zmianach, `safeLine`, rozpoznanie obrazu). E2E: `e2e/jobs.spec.ts` („H3.5”: podpis po „Zrobione”, PDF z obrazem `/Subtype /Image`, „Podpisz ponownie” po zmianie wyceny), `e2e/site-handover.spec.ts` (protokół z podpisem bez zmian).
- **Commit.** `5678579` (2026-11-02).

## Praca: „Dla szefa” i „Moje” (H3.6, plan 2026-10-29)

- **Co robi.** Raport do szefa nigdy nie pokazuje fuch. W oknie raportu „Wszystkie budowy” to **„Wszystkie budowy szefa”**, a obok jest **„Wszystkie moje zlecenia”**; pojedyncze fuchy są w grupie „Zlecenia własne”. Raport z fuch nie ma przycisków „Szefowi” ani „Do grupy” (zostaje udostępnianie, PDF, druk, notatka). W Grafiku „Z budów” pomija fuchy, a zapłacone w miesiącu fuchy są osobną linią **„Moje zlecenia”** (poza sumą z Grafikiem). Plik „godziny na budowach” (CSV dla szefa) pomija fuchy. W statystykach Pracy „Wpisy per budowa” liczy budowy szefa, a „Wpisy per zlecenie własne” fuchy. Filtr obejmuje wpisy i karty budów (godziny, plan dnia). Test: `JournalReport.test.tsx`.
- **Gdzie.** `src/components/study/JournalReport.tsx` (`allJobs`, `ownReport`, `scoped`), `src/components/study/SiteMonthEarnings.tsx` (`own`), `src/lib/study/siteTimesheet.ts` (`exclude`) wołane z `src/components/shifts/ShiftsView.tsx` (`exportSiteCsv`, mapa zleceń dociągana dynamicznie), `src/components/study/StudyStats.tsx` (`jobSites`).
- **Jak działa.** Raport „wszystkie” dostaje dziennik odfiltrowany po `jobs.has(entrySiteId(e))`, więc godziny dnia z Grafiku dzielą się tylko między budowy z tej samej grupy (`splitWork`). Bez żadnej fuchy wszystko wygląda jak przed H3.6 („Wszystkie budowy”, jedna lista w statystykach).
- **Ograniczenia.** „Moje zlecenia” w Grafiku liczy datę ostatniej zmiany statusu na „Zapłacone” (`statusAt`). Karta doświadczenia liczy wszystkie budowy razem z fuchami (to Twoje doświadczenie, nie raport dla szefa).
- **Testy.** Vitest: `src/lib/study/siteTimesheet.test.ts` (fucha wypada z CSV, godziny dnia idą do budowy szefa). E2E: `e2e/jobs.spec.ts` („H3.6: raport…”).
- **Commit.** `14beb6d` (2026-11-02).

## Praca: licznik użycia i pomiar wydajności (B0.1, B0.4, plan Pracy na budowie 2026-11-10)

- **Co robi.** Ustawienia → Kopia i dane → „Użycie funkcji Pracy” pokazuje, ile razy użyto karty budowy, wpisu, raportu, kalkulatorów i zakładek oraz kiedy ostatnio; funkcje nieużywane od 30 dni są oznaczone, a licznik można wyzerować. Raport diagnostyczny dostaje sekcje „użycie funkcji Pracy” i „wydajność Pracy” (p75 reakcji na stuknięcie, najgorsza długa klatka, czas otwarcia karty i zakładek).
- **Gdzie jest.** `src/lib/study/usage.ts` (`trackUse`, `useTrackUse`, `readUsage`, `usageRows`), `src/components/settings/StudyUsageStats.tsx`, `src/lib/perf.ts` (`startPerfProbe`, `measureSpan`, `perfReportLines`), `src/lib/diagnosticsReport.ts`, `scripts/seed-praca.mjs` (3 000 wpisów i 40 budów do pomiaru), `docs/PERFORMANCE.md` (instrukcja i tabela wyników). Wywołania `trackUse` są w `StudyView` (też przycisk Przewodnika: `przewodnik`), `StudyJournal`, `SiteCardDialog`, `SiteHome`, `JournalEntrySheet`, `CalculatorsSheet`, `HeightsSheet`, `EntryToolsSection`, a od 2026-12-05 także `StartDaySheet` (`zacznij-dzien`), `EndDaySheet` (`zakoncz-dzien`), `StudyStatsDialog` (`statystyki`), `MileageDialog` (`kilometrowka`), `InvoiceDialog` (`faktura`) i `AccountantExportDialog` (`eksport-ksiegowa`) — przy każdym otwarciu okna. Pełna lista: `docs/praca-mapa-funkcji.md`.
- **Jak działa.** Licznik to jeden klucz localStorage `kaczy.study.usage.v1` (`{ funkcja: { n, last } }`), tylko na tym urządzeniu: nie jest w Yjs, kopii ani sieci. Nazwa funkcji musi pasować do `^[a-z0-9][a-z0-9.-]{0,39}$`, więc nie da się zapisać treści wpisu; limit 60 funkcji (najstarsze odpadają). Pomiar używa `PerformanceObserver` (`event` z `interactionId`, `long-animation-frame`) i dwóch klatek `requestAnimationFrame` dla odcinków; w przeglądarce bez tych typów po prostu nic nie zbiera.
- **Ograniczenia i pułapki.** Wyniki pomiaru są z jednego przebiegu aplikacji (pamięć, bez zapisu). Czas zakładki liczony jest od efektu po renderze, więc nie obejmuje samego renderu. Zaznaczone „Wyzeruj” kasuje tylko licznik użycia.
- **Testy.** `src/lib/study/usage.test.ts`, `src/components/settings/StudyUsageStats.test.tsx`, `src/lib/perf.test.ts`, `src/lib/diagnostics.test.ts`. Seed sprawdzono przez `cleanDump` (3 000 wpisów, 40 budów).
- **Raport na tydzień W0.3 (2026-12-07).** `USAGE_FEATURES` w `usage.ts` to lista znanych nazw z polskimi etykietami (`usageLabel`). Ekran pokazuje pod listą „Jeszcze nieużyte: …” (`unusedFeatures`), a raport — wiersz `0x: …`, bo miarą tygodnia jest „żadna codzienna funkcja nie ma zera”. Przycisk „Wyślij raport” udostępnia tekst (albo kopiuje do schowka) — do wklejenia w `docs/praca-mapa-funkcji.md`. Nowa nazwa: `jak-ostatnio` (pigułka „Jak ostatnio” we wpisie, W1.4). Strażnik w `usage.test.ts` sprawdza, że każda nazwa z `trackUse("…")` w `src` jest na liście (nazwy zakładek `zakladka-*` są składane, więc dopisane ręcznie).
- **Commit.** Pierwsza wersja 2026-11-10; liczniki sześciu okien i Przewodnika 2026-12-05; raport z zerami i „Wyślij raport” `81a020bc`, 2026-12-07.

## Praca: status zdjęć budowy w karcie (B1.7, plan Pracy na budowie 2026-11-10)

- **Co robi.** Pod linijką „Zdjęcia, nagrania i dokumenty: X MB” w karcie budowy stoi druga: „kopia pełna: 3 dni temu” (albo „dziś”, „kopii pełnej jeszcze nie zrobiono”). Gdy kopii nie ma, jest starsza niż 7 dni albo przeglądarka nie zapewniła trwałego magazynu, linijka jest w kolorze ostrzeżenia (przy braku trwałego magazynu z dopiskiem, że przeglądarka może usunąć dane przy braku miejsca).
- **Gdzie jest.** `src/lib/study/storageStatus.ts` (`storageStatus`, `BACKUP_STALE_DAYS`), `src/components/study/SiteStorageLine.tsx` (`data-testid="site-storage-backup"`); dane z `daysSinceBackup()` i `getStorageInfo()`.
- **Ograniczenia i pułapki.** „Kopia pełna” to ostatnia kopia całej aplikacji, nie archiwum tej budowy. Nie ma przycisku kopii w karcie.
- **Testy.** `src/lib/study/storageStatus.test.ts`, `e2e/site-storage.spec.ts`.

## Praca: kształtki w 3 stuknięciach (B1.1, plan Pracy na budowie 2026-11-10)

- **Co robi.** W arkuszu wpisu, przy zamkniętej sekcji „Kształtki”, w rzędzie przycisków są trzy najczęściej używane kształtki jako „+ Kolano 16”. Jedno stuknięcie dodaje 1 szt. i otwiera sekcję (−/+ do poprawy ilości). Ścieżka „otwórz wpis → kształtka → zapisz” to 3 stuknięcia (było 4).
- **Gdzie jest.** `JournalEntrySheet.tsx` (`quickFittings` z `sumFittings(fittingHistory)`), test `e2e/workday.spec.ts` (limit kroku 3).
- **Ograniczenia.** Bez historii wpisów z kształtkami pigułek nie ma. Przytrzymanie do wpisania ilości nie powstało: ilość poprawia się przyciskami −/+ po dodaniu.
- **Testy.** `e2e/workday.spec.ts`, `e2e/journal-fittings.spec.ts`, `e2e/journal-kits.spec.ts`.

## Praca: testy własności (B1.4, plan Pracy na budowie 2026-11-10)

- **Co robi.** `src/lib/study/properties.prop.test.ts` (fast-check, nowa zależność dev): 200 losowych przebiegów na właściwość, z kurczeniem przy porażce. Sprawdza: scalanie 2–3 `Y.Doc` w dowolnej kolejności daje ten sam dziennik i niczego nie gubi; dwa telefony piszące to samo pole kończą z tą samą wartością (jedną z obu); rozliczenie — „zostało = naliczone − otrzymane”, brak `NaN`, wyłączony sposób nie dolicza pozycji; stan auta nie zależy od kolejności zdarzeń, a dostawa na budowę go nie zmienia; parser paczki `.budowa` nie rzuca na żadnym tekście (500 przebiegów), a zbudowana i odczytana paczka zachowuje wpisy bez lokalizacji i tematów.
- **Wynik.** Wszystkie właściwości przeszły bez poprawek kodu aplikacji. Dwa pierwsze porażki były błędami testu: `dump()` świadomie odrzuca puste wpisy, a `updateEntry` bierze cały wpis.
- **Pułapka.** Test importuje `yjs`, więc jest na liście wyjątków w `eslint.config.js`. Idempotentny import paczki (dwa razy to samo co raz) nie jest objęty — wymaga magazynów Yjs i jest pokryty przez `e2e/site-package.spec.ts`.

## Praca: karta budowy w segmentach (B2.2, plan Pracy na budowie 2026-11-10)

- **Co robi.** Zamiast kilkunastu paneli pod sobą karta ma pięć segmentów: **Dziś** (etapy z planem na dziś, usterki, czas), **Materiał** (braki, zużycie, do zamówienia), **Punkty**, **Pieniądze** (rozliczenie i należności; nie ma go przy fuchach) i **Papiery** (edytuj dane, odbiorcy raportu, dokumenty, serwis, protokół, podpis, paczki, archiwum). Nad segmentami zostają: nagłówek z godzinami, dojazd i telefony, „Wpis tutaj” i „Zdjęcie”, „Pokaż wpisy” i „Raport”, pasek liczników oraz panel zlecenia przy fuchach. Pasek segmentów jest przyklejony do góry przewijanej karty. Stuknięcie licznika (Etapy, Punkty, Braki, Zamówić) przełącza segment z panelem i przewija do niego. Karta wraca do ostatniego segmentu danej budowy (w tej sesji). Papiery mają trzy grupy: Dokumenty (dokumenty, plany, protokół, dziennik PDF, ZIP), Serwis i gwarancja oraz Budowa (pomocnik, wzorzec, zlecenie własne, archiwum) (B5, 2026-12-23).
- **Gdzie jest.** `src/components/study/SiteCardDialog.tsx` (`Tabs`, `sections`, `pickSection`), `src/lib/study/cardSection.ts` (`CARD_SECTIONS`, `sectionOfPanel`, `visibleSections`, `startSection`, `rememberSection`, `requestCardSection`), `src/components/study/SiteTallyBar.tsx` (`onSelect`).
- **Jak działa.** Wszystkie segmenty są zamontowane (`forceMount`, nieaktywne ukryte), więc rozwinięte panele i wpisany tekst przeżywają zmianę segmentu — jak dawniej, gdy wszystko było w jednym oknie. Pamięć segmentu jest w pamięci aplikacji, nie w localStorage (to wygoda, nie dane). `requestCardSection(...)` pozwala z zewnątrz otworzyć kartę w konkretnym segmencie (jednorazowo); dziś nie jest używane.
- **Ograniczenia i pułapki.** Przełączenie segmentu to dodatkowe stuknięcie: w teście „dzień hydraulika” kroki „brak materiału” i „odhaczony etap” mają limit 3 (było 2). Testy e2e używają `inCard`, `inPapiery` i `openSection` z `e2e/helpers.ts`, które otwierają właściwy segment; zapamiętany lokator panelu z innego segmentu trzeba odświeżyć po przełączeniu. Zakładka „Pieniądze” znika przy fuchach.
- **Testy.** `e2e/site-sections.spec.ts` (segmenty, liczniki, pamięć, mieszczenie na 390 px, axe), `src/lib/study/cardSection.test.ts`, przepisane `e2e/site-*.spec.ts`, `jobs`, `photo-day`, `entry-dictation`, `study-delivery`, `study`, `touch-targets`, `workday`.

## Praca: zakładka „Budowa” i grupa „Nauka” (B2.1, plan Pracy na budowie 2026-11-10)

- **Co robi.** Pasek zakładek Pracy ma cztery pozycje: **Budowa · Dziennik · Plany · Nauka**. „Nauka” grupuje Quiz, Tablicę i Listę kontrolną jako podzakładki. Telefon bez zapamiętanej zakładki zaczyna od Budowy (komputer nadal od Quizu). Budowa pokazuje bieżącą budowę (pigułki budów od ostatnio używanej), kartę z postępem („Etapy 2/6 · Punkty 3/14 · Braki 1”), duże przyciski — **Zdjęcie** (aparat, jeden wybór = nowy wpis tej budowy, bez opuszczania ekranu), **Wpis głosem** (arkusz wpisu z dyktowaniem) i **Brak** (otwiera panel braków z fokusem w polu) — oraz „Plan na dziś” i „Braki materiału”. Pod spodem Wysokości, Kalkulatory i Przewodnik. Stuknięcie karty otwiera kartę budowy w Dzienniku.
- **Gdzie jest.** `src/components/study/SiteHome.tsx`, `src/components/study/StudyView.tsx` (`onGroup`, `openCard`, zagnieżdżone `Tabs` w „Nauce”), `src/lib/study/tab.ts` (`STUDY_TABS` z `site`, `LEARN_TABS`, `studyTabGroup`), `src/lib/study/siteRecency.ts` (`activeSitesByRecency`).
- **Jak działa.** Model zakładek się nie zmienił: nadal jedna zapamiętana wartość (`kaczy.study.tab.v1`) — dochodzi `site`; Quiz/Tablica/Lista zostają osobnymi wartościami, a główny pasek pokazuje je jako „learn”. Powrót do „Nauki” wraca do ostatniej podzakładki. Quiz jest `forceMount` w grupie „learn”, więc runda w toku przeżywa wizytę na Budowie i w Dzienniku. Bieżąca budowa to `study.site` (ta sama, której używa „+ Wpis”); wybór pigułki zapisuje ją przez `setSite`. Karta budowy mieszka w Dzienniku, więc „otwórz kartę” to `?budowa=<id>` + przejście do Dziennika (istniejący mechanizm z „Dziś”). Pasek nauki (opanowane tematy, „Na dziś”, Statystyki) nie wyświetla się na Budowie i w Planach.
- **Ograniczenia i pułapki.** Szybka akcja „Brak” używa istniejącego panelu braków (z jego limitem 40 i statusami). Stare testy e2e klikające Quiz/Tablica/Lista z innych zakładek używają `openLearn` z `e2e/helpers.ts`. Zakładka „Lista” ma nazwę dostępną „Lista kontrolna”. Test `today-study.spec.ts` (liczba powtórek po rundzie, 5–10 zamiast 10) jest niestabilny niezależnie od tej zmiany (losowa kolejność odpowiedzi w rundzie).
- **Testy.** `e2e/site-home.spec.ts` (w tym axe WCAG 2.2 AA), `src/lib/study/tab.test.ts`, `src/lib/study/siteRecency.test.ts`, poprawione `e2e/study*.spec.ts`, `touch-targets`, `plans`; zrzuty `praca-*` odnowione (`visual.spec.ts`).

## Praca: importy typów bez cyklu i reguła fasady (B1.5)

- **Co robi.** Typy i stałe wpisu (`JournalEntry`, `JournalKind`, `cleanEntry`, `JOURNAL_MAX_*`) importuje się z `src/lib/study/journalEntry.ts`, a `StudyState`, `Column` i `COLUMNS` z `studyDump.ts` — nie przez `yStudy.ts`. Dzięki temu `sites.ts` już nie importuje `yStudy.ts`, który importuje `sites.ts` (cykl). 35 plików zmienionych tylko w liniach importów.
- **Reguła.** `eslint.config.js`: `learnActions.ts`, `journalActions.ts`, `siteActions.ts` i `studyProjection.ts` nie mogą importować `./store` (fasada nad nimi). Pozostałe pliki Pracy nadal używają `store.ts` jako publicznego API.
- **Testy.** `npm run typecheck`, `eslint src/lib/study`, Vitest `src/lib/study` (656).

## Praca: arkusz wpisu — wydzielone panele (B1.6, część)

- **Co robi.** Bez zmiany działania: panel zestawów, przełącznik „Z auta / Dostawa na budowę” i panel tematu z listą kontrolną to osobne komponenty w `src/components/study/entry/` (`EntryKitsPanel`, `EntrySupplyToggle`, `EntryTopicPanel`). `JournalEntrySheet.tsx` ma 924 linie zamiast 973.
- **Czego nie zrobiono.** Reduktor szkicu (`useReducer`) i wydzielenie sekcji etapu, zdjęć, lokalizacji i godziny — stan arkusza to ok. 25 powiązanych `useState`, a zmiana ich modelu bez szerszych testów charakteryzujących jest ryzykowna.
- **Testy.** `e2e/journal-*.spec.ts`, `e2e/study.spec.ts`, `e2e/workday.spec.ts` (51 na chromium), `JournalEntrySheet.test.tsx`.

## Praca: testy migracji `data.ts` (B1.3)

- `src/lib/study/data.test.ts`: stałe id urządzenia (też bez localStorage), migracja starego zapisu do Yjs raz i bez dubli, uszkodzony JSON, zły kształt, `legacyStudyMerged`, `useStudyReady`. Pokrycie `data.ts` z 59% do 96%.

## Dziennik: menu „⋯” przy wpisie (2026-10-30)

- **Co robi.** Zamiast ołówka każdy wpis w dzienniku ma menu „⋯” (Opcje wpisu) z: **Edytuj wpis** (ten sam arkusz co nowy wpis, z możliwością zmiany rodzaju, opisu, zdjęć, budowy i daty), **Oznacz jako rozwiązany** / **Otwórz problem ponownie** (tylko problemy), **Kopiuj tekst**, **Udostępnij** (arkusz udostępniania, bez niego schowek) i **Usuń wpis** z „Cofnij”.
- **Gdzie.** `src/components/study/JournalItemMenu.tsx` (`JournalItemMenu`), wpięte w `src/components/study/JournalItem.tsx`; tekst wpisu w `src/lib/study/journalView.ts` (`entryShareText`).
- **Jak działa.** Menu oparte na `DropdownMenu`. Tekst składa się z rodzaju, budowy i daty w pierwszej linii, potem opisu, rozwiązania, kształtek, rur i próby. Data formatowana ręcznie, bo przeglądarki różnie wstawiają spacje w `toLocaleString`. Usunięcie korzysta z istniejących `removeJournalEntry` i `restoreJournalEntry` (jak wcześniej w arkuszu).
- **Ograniczenia.** Przy kopiowaniu Windows zamienia `\n` na `\r\n`; w testach porównanie normalizuje końce linii. Wpis „Problem (rozwiązany)” w tekście pokazuje status z pola `resolved`.
- **Testy.** Vitest: `src/lib/study/journalView.test.ts` (`entryShareText`). E2E: `e2e/journal-menu.spec.ts` (rozwiązany, kopiuj, edytuj, usuń i cofnij); `study.spec.ts`, `photo-drawing.spec.ts`, `site-handover.spec.ts` otwierają edycję przez menu.
- **Commit.** `9b104f4` (2026-10-30).

## Plany — Analizator planów hydraulicznych: dział, import, edytor (faza 2, 2026-11-01)

- **Co robi.** Analizator planów to zakładka „Plany” w dziale Praca (od 2026-11-05, wcześniej osobny dział, opis niżej w „Plany jako zakładka Pracy”). Wchodzi się przez zakładkę, paletę, skrót `g r` albo stary adres `/plany`; Plany można ukryć w Ustawieniach. Lista analiz z miniaturą, liczbą tras i stanem skali; „Nowa analiza” przyjmuje zrzut z DWG FastView (PNG, JPG, WebP do 20 MB) z wyboru pliku albo przeciągnięcia, pokazuje podgląd, wymiary i nazwę (z nazwy pliku), błąd po polsku dla złego typu, za dużego pliku albo rozdzielczości, „Inny plik” zaczyna od nowa. Edytor: plan na całą wysokość okna, przesuwanie palcem i myszą, szczypanie, kółko wokół kursora, klawiatura (strzałki, `+`/`-`, `0` = dopasuj), przyciski „Przybliż”, „Oddal”, „Dopasuj do ekranu”. Otwarta analiza jest w adresie (`/praca?analiza=<id>`): odświeżenie zostaje w edytorze, „wstecz” wraca do listy. Usunięcie analizy z „Cofnij”.
- **Gdzie.** Logika `src/lib/plans/`: `model.ts` (typy `AnalysisProject`, `PipeRoute`, `DetectedText`, `DetectedSymbol`, `MaterialItem`, `PlanCalibration`, limity, `clean*`), `geometry.ts` (długości, kalibracja `metersPerPixel`, `measureRoute`, `lengthLabel`), `viewport.ts` (`screenToImage`, `fitView`, `zoomAt`, `pinchView`, `clampView`), `imageSniff.ts` (`sniffImage`, `checkPlanFile`), `imageImport.ts` (`importPlanFile`, kopia robocza), `planRefs.ts` (`planRefsIn`), `yPlans.ts` (`createYPlans`), `plansStore.ts` (hooki `usePlans`, `usePlan`, akcje). UI `src/components/plans/`: `PlansView.tsx` (default export, leniwy), `PlansList.tsx`, `NewAnalysisDialog.tsx`, `PlanEditor.tsx`, `PlanCanvas.tsx`. Rejestracja działu: typ `View` (`plans`), `viewRoute.ts` (`plany`), `viewMeta.ts` (nazwa i nowy zbiór `APP_VIEWS`/`isAppView`), `indexViews.ts`, `viewPreload.ts`, `hiddenViews.ts`, `sidebarItems.ts`, `BottomNav.tsx`, `CommandPalette.tsx`, `goChord.ts`, `viewSearch.ts`, `EmptyState.tsx`, `AppHeader.tsx`, `ViewSkeleton.tsx`, `AppearanceSettings.tsx`, `Index.tsx`.
- **Model danych.** Jedna mapa Yjs `plans` w dokumencie notatek (zamiast sześciu z planu architekta — jedna obserwacja i jedno źródło kluczy obrazów, scalanie per encja takie samo): `p␁pid` projekt, `c␁pid` kalibracja (osobno, żeby zmiana nazwy na telefonie nie nadpisała kalibracji z komputera), `r␁pid␁id` trasa, `t␁pid␁id` tekst OCR, `s␁pid␁id` symbol, `i␁pid␁id` ręczna pozycja. Wartość = zwykły obiekt, ostatni zapis wygrywa per encja; każdy odczyt przez `clean*`, sieroty (encje usuniętej analizy) ukryte. Współrzędne zawsze w pikselach oryginału; SVG ma `viewBox` oryginału, a kopia robocza jest skalowana przez przeglądarkę. Długości, metry i status pomiaru liczone przy odczycie (bez skali: piksele i „bez skali”, nigdy metry).
- **Obrazy (D3).** Oryginał zapisany bez zmian w `imageStore` (typ z sygnatury bajtów, nie z `file.type`; SVG i GIF odrzucone; wymiary z nagłówka PNG/JPEG/WebP przed dekodowaniem — limit 12 000 px na bok i 40 MP). Kopia robocza (≤ 4096 px, ≤ 16 MP, ≤ 2 MB; PNG, potem WebP, potem JPEG) powstaje, gdy oryginał ma ponad 2 MB albo 4096 px. `planRefsIn` w `yjsStore.referencedImages()` (sprzątanie) i `syncableRefs()` — do innych urządzeń kopia robocza zawsze, oryginał tylko do 2 MB. Edytor pokazuje kopię roboczą, a oryginał tylko bez niej albo gdy jej bajtów nie ma; przy powiększeniu ponad kopię roboczą dochodzą ostre kafle z oryginału (P2 planu końcowego, niżej).
- **Kopia danych.** Sekcja `plans` w `FullBackup` i `fullBackupSchema`, scalana bez nadpisywania (`mergePlansDump`). Obrazy planów i pliki PDF/DXF źródeł w budżecie 100 MB (`BACKUP_ATTACHMENTS_BUDGET_BYTES`) po zdjęciach dziennika: najpierw kopie robocze i małe oryginały, potem duże (D7); pominięte liczy `skipped.plans` i komunikat „Pominięte obrazy analiz planów”.
- **Kopia bez obrazów planów** (2026-11-02). Ustawienia → Kopia i dane, pole „Obrazy planów w kopii” (`ViewPrefs.backupPlanImages`, domyślnie włączone, w grupie resetu `kopia`). Wyłączone: `collectAttachmentBlobs` pomija obrazy planów (oryginały i kopie robocze), liczy je w `BackupAttachmentReport.plansExcluded` bez ostrzeżenia przed zapisem (to wybór, nie brak), a w pliku dolicza do `skipped.plans`. Powód: plik kopii JSON nie jest szyfrowany, a plany bywają cudzymi projektami. Analizy (skala, trasy, zestawienie) zostają w kopii. Opcja działa dla każdej drogi zapisu (przycisk, auto-backup, „Wyślij kopię”), bo `buildFullBackupWithReport` czyta ją z `getViewPrefs()`; test może ją nadpisać (`planImages`). Okno przywracania (`describeBackupSkipped`) mówi teraz też o obrazach planów — wcześniej pomijało `skipped.plans`. Test: `src/lib/fullBackup.test.ts` („kopia bez obrazów planów”).
- **Paczka (D2).** `PlansView` poza precache (`globIgnores`), pobierany w tle przy pierwszej sesji online (`prefetchViewsWhenIdle`), potem w `static-assets`. `plansStore` zostaje w precache (kopia danych go importuje offline). Precache po fazie 2: 4044 KiB (próg 4096).
- **Ograniczenia.** Faza 2 to tylko oglądanie: kalibracja, trasy, OCR, symbole i zestawienie w kolejnych fazach (`docs-zrobione/plan-analizator-planow-2026-11-01.md`). Nazwy analizy nie da się jeszcze zmienić po utworzeniu. Na urządzeniu bez oryginału i kopii roboczej (bajty nie dotarły) edytor pokazuje komunikat zamiast planu.
- **Testy.** Vitest: `src/lib/plans/geometry.test.ts` (odcinek, polilinia, kalibracja, bez skali, przeliczenia po zoomie, szczypanie, dopasowanie), `imageSniff.test.ts` (PNG/JPEG/WebP, SVG/GIF/HTML odrzucone, limity), `yPlans.test.ts` (scalanie dwóch urządzeń, sieroty, „Cofnij”, limity, kopia, klucze obrazów), `noteSchema.props.test.ts` (sekcja `plans` w schemacie), `fullBackup.test.ts`, `sidebarItems.test.ts`. E2E: `e2e/plans.spec.ts` (import z błędem i poprawnym plikiem, axe okna i listy, zoom, klawiatura, dopasowanie, odświeżenie, powrót, usunięcie z „Cofnij”, pasek boczny i „wstecz”).
- **Commit.** `d353ea7` (2026-11-01).

## Plany jako zakładka Pracy (2026-11-05)

- **Co robi.** Plany nie są już osobnym działem. Praca ma piątą zakładkę „Plany” obok Quiz, Tablica, Lista kontrolna i Dziennik. Z paska bocznego i arkusza „Więcej” zniknęła pozycja „Plany”. Paleta („Plany”), skrót `g r` i stary adres `/plany` otwierają Pracę na tej zakładce. Na zakładce Plany nie ma paska opanowania nauki, a „Nowa analiza” stoi w akcjach główki Pracy. Po otwarciu analizy na komputerze strona przewija się do edytora.
- **Gdzie.**
  - `src/components/study/StudyView.tsx`: zakładka i `TabsContent` „plans” z leniwym `PlansView` (`lazy(loadPlansView)`, własna granica błędu „Plany”); efekt czytający adres; efekt zdejmujący `?analiza=` przy przejściu z zakładki „plans” na inną (porównanie z poprzednią zakładką w `useRef`, żeby link z `?analiza=` przy wejściu najpierw otworzył Plany).
  - `src/lib/study/tab.ts`: `"plans"` w `STUDY_TABS`, `STUDY_TAB_PARAM` (`zakladka`), `PLANS_TAB_VALUE` (`plany`).
  - `src/hooks/useViewRoute.ts`: `go("plans")` prowadzi do `/praca?zakladka=plany`.
  - `src/lib/viewRoute.ts`: `plany` → widok `study`.
  - `src/lib/plans/planParam.ts`: `PLAN_PARAM` (`analiza`) w osobnym module.
  - `src/components/plans/PlanEditor.tsx`: `scrollIntoView` po otwarciu analizy (od 640 px), `sm:scroll-mt-24`.
  - Usunięte: pozycja w `sidebarItems.ts`, kafel w `BottomNav.tsx`, gałąź `view === "plans"` w `Index.tsx`, `PlansView` w `indexViews.ts`.
- **Jak działa.** Typ `View` dalej ma `"plans"`: na nim stoją ukrywanie w Ustawieniach (`hiddenViews`), paleta, skrót i wstępne ładowanie (`preloadView("plans")` przy najechaniu na zakładkę). Adres nigdy już nie daje widoku `plans`, tylko `study` z prośbą o zakładkę. Praca czyta prośbę z `?zakladka=plany`, ze starej ścieżki `/plany` albo z `?analiza=`. Ustawia zakładkę, zapisuje ją w `kaczy.study.tab.v1` i zastępuje adres `/praca` z resztą parametrów (`replace`, stan historii zostaje, więc „Wróć do listy” cofa jak dotąd). Wyjście na inną zakładkę zdejmuje `?analiza=`, żeby „wstecz” i odświeżenie nie wracały do edytora.
- **Dlaczego osobny moduł `planParam.ts`.** Statyczny import `PLAN_PARAM` z `PlansView.tsx` wciągnąłby Plany do fragmentu Pracy, a Plany mają zostać poza precache (D2).
- **Ograniczenia.** Ukryta Praca chowa też Plany, bo nie ma już innego wejścia. Ukryte Plany chowają zakładkę, a zapamiętana zakładka „plans” wraca wtedy do Quizu. Na telefonie pięć zakładek dzieli szerokość po równo.
- **Testy.** `src/lib/viewRoute.test.ts` (`/plany` → Praca), `src/lib/study/tab.test.ts` (zapamiętanie „plans”), `src/components/sidebar/sidebarItems.test.ts` (grupa Praca bez Planów). E2E `e2e/plans.spec.ts`: stary adres otwiera zakładkę, wejście przez pasek boczny i zakładkę, „wstecz” z edytora, skrót `g r` (adres bez `zakladka`), link z `?analiza=` otwiera zakładkę, a wyjście na Quiz zdejmuje analizę z adresu; istniejące testy edytora po przewinięciu do niego.

## Plany — kalibracja skali, rysowanie i korekta tras (faza 3, 2026-11-01)

- **Co robi.** Edytor analizy ma trzy narzędzia (pasek pod nazwą): „Zaznacz”, „Trasa”, „Skala”. Przesuwanie i przybliżanie działa w każdym — krótkie stuknięcie to akcja, ruch to przesunięcie.
  - **Skala:** stuknięcie dwóch końców znanego wymiaru, wpisanie długości w metrach („4,20” albo „4.20”), „Zapisz skalę”. Panel pokazuje „1 m = N px”; „Zmień skalę” i „Usuń” (z „Cofnij”). Odcinek krótszy niż 10 px albo długość ≤ 0 — błąd w polu.
  - **Trasa:** stuknięcia dodają punkty, panel pokazuje liczbę punktów i długość szkicu (bez skali: piksele z dopiskiem „bez skali”), wybór instalacji, „Prosto (co 45°)”, „Cofnij punkt”, „Zakończ trasę”, „Anuluj rysowanie”. Klawiatura: spacja dodaje punkt w celowniku na środku płótna, Backspace cofa punkt, Enter kończy, Esc anuluje.
  - **Zaznacz:** stuknięcie w trasę (promień 14 px ekranu) zaznacza ją; panel: długość, instalacja, średnica (podpowiedzi typowych średnic), opis, „Zatwierdzona”, „Długość szacunkowa”, „Usuń trasę” (z „Cofnij”). Białe punkty zaznaczonej trasy da się przeciągnąć (promień 18 px). Delete usuwa zaznaczoną trasę.
  - Lista tras w panelu (kolor instalacji, średnica, długość); stuknięcie wiersza zaznacza trasę na planie. Na planie przy każdej trasie etykieta „Ø16 · 10,00 m”; propozycje niezatwierdzone rysowane linią przerywaną.
  - „Cofnij”/„Ponów” w pasku i `Ctrl+Z`/`Ctrl+Shift+Z`/`Ctrl+Y` (poza polami tekstowymi). Nazwę analizy zmienia ołówek przy nazwie.
- **Gdzie.** `src/components/plans/PlanEditor.tsx` (przełączanie narzędzi, zaznaczenie, przeciąganie, skróty), `tools/useRouteTool.ts` (szkic trasy), `tools/useCalibrateTool.ts` (punkty i zapis skali), `PlanOverlay.tsx` (SVG: trasy, etykiety, szkic, kalibracja, uchwyty — grubości w pikselach ekranu), `PlanPanel.tsx` (`ScaleSection`, `DraftSection`, `RouteSection`, `RoutesList`, `SystemSelect`), `PlanCanvas.tsx` (nowe: `onPressStart/Move/End` — uchwyt zamiast przesuwania, `onKeyAction` z punktem celownika, `crosshair`, atrybuty `data-scale/tx/ty`). Logika: `src/lib/plans/systems.ts` (`SYSTEM_META` z kolorami i skrótami, `SYMBOL_META`, `COMMON_DIAMETERS`, `snapAngle`), `geometry.ts` (`pickRoute`, `pickVertex`, `parseDecimal`), `yPlans.ts` (`history`: `Y.UndoManager` na mapie `plans`), `plansStore.ts` (`usePlansUndo`, `undoPlans`, `redoPlans`, `clearPlansUndo`, `stopPlansCapture`).
- **Jak działa.** Szkic trasy i punkty kalibracji żyją w stanie edytora; do Yjs idzie dopiero „Zakończ trasę” albo „Zapisz skalę”. Trasa narysowana ręcznie zapisuje się jako `source: "manual"`, `verified: true`. Przeciąganie punktu zmienia kopię punktów w stanie i zapisuje raz po puszczeniu. `UndoManager` śledzi tylko origin `plans` (zmiany z innych urządzeń i scalanie kopii — origin `plans-import` — nie są cofane); stos czyszczony przy otwarciu analizy, `stopCapturing` przed każdą akcją, więc jedna akcja = jeden krok. Na telefonie przyciski „−”/„+” są schowane (szczypanie), żeby nazwa analizy mieściła się w pasku.
- **Ograniczenia.** Nie da się dodać ani usunąć pojedynczego punktu w środku istniejącej trasy (tylko przesunąć; inaczej — narysować od nowa). Zatwierdzanie i szacunek są per trasa, zestawienie w fazie 7. Skala jedna na analizę (bez osobnej skali dla wycinków planu).
- **Testy.** Vitest: `geometry.test.ts` (przyciąganie 45°, trafianie trasy i punktu, liczby z przecinkiem), `yPlans.test.ts` („Cofnij”/„Ponów”, scalanie kopii poza stosem). E2E `e2e/plans.spec.ts`: trasa bez skali w pikselach, kalibracja → metry, średnica, przeciąganie punktu, „Cofnij”, usunięcie z „Cofnij”, odświeżenie, axe edytora; trasa z klawiatury; telefon — trasa stuknięciami palcem i nazwa nieucięta.
- **Commit.** `b761b57` (2026-11-01).

## Plany — rozpoznawanie opisów (OCR) i podpowiedź średnicy (faza 4, 2026-11-01)

- **Co robi.** W panelu edytora (narzędzie „Zaznacz”) sekcja „Opisy z planu (OCR)”: „Rozpoznaj opisy” odczytuje na tym urządzeniu średnice (Ø16, ø16, ⌀16, DN25, 16x2) i oznaczenia (ZW, CWU, CO, KAN, WC, UM, ZL…). Za pierwszym razem pobiera silnik (ok. 9 MB, informacja w panelu), potem działa bez internetu. Postęp z etapem („Pobieram silnik OCR…”, „Uruchamiam…”, „Odczytuję opisy — fragment 2 z 6”) i „Anuluj”. Wynik to lista „Do sprawdzenia”: poprawialny tekst, co program zrozumiał („Ø16 · Zimna woda”, „Ø16 (?)” przy zgadywaniu), pewność w %, „Zatwierdź” / „Odrzuć”, „Zatwierdź pewne (n)” (≥ 80%). Na planie ramki: zatwierdzone ciągłe, propozycje przerywane, podświetlenie po najechaniu na wiersz. Zatwierdzone opisy w liście „Na planie” z usuwaniem (z „Cofnij”). Zaznaczona trasa pokazuje „Z opisów przy trasie: Ø16 · 12 px od trasy — Przypisz Ø16”; średnica trafia do trasy dopiero po kliknięciu.
- **Gdzie.** Logika: `src/lib/plans/diameters.ts` (`normalizeOcrText`, `parseDiameter` z formą i pewnością, `parseSystemCode`, `parseSymbolCode`, `interpretOcrText`, `meaningLabel`, `OCR_SURE`), `tiles.ts` (`tileGrid`, `tileToImage`, `overlapRatio`, `dedupeWords`), `assign.ts` (`suggestDiameters`). Klient: `src/lib/plans/ocr/ocrClient.ts` (`recognizePlan`, `engineReady`, `engineFiles`, `cancelOcr`, `OCR_VERSION`). UI: `src/components/plans/OcrPanel.tsx` (`OcrSection`), `tools/useOcrTool.ts` (`start`, propozycje w stanie, zatwierdzanie), `PlanOverlay.tsx` (ramki), `PlanPanel.tsx` (`RouteSection` z podpowiedziami). Pliki silnika: `scripts/copy-ocr.mjs` (w `predev`/`prebuild`) kopiuje do `public/ocr/7.0.0/` (w `.gitignore`).
- **Biblioteki (przegląd `performance-engineer`).** `tesseract.js` 7.0.0 (Apache-2.0, silnik LSTM w WebAssembly) i `wasm-feature-detect` 1.8.0 (wybór wariantu SIMD); jako devDependencies, tylko źródło plików do kopiowania: `tesseract.js-core` 7.0.0, `@tesseract.js-data/eng` i `@tesseract.js-data/pol` 1.0.0 (dane `4.0.0_best_int`, `.gz`). Darmowe, bez usług w chmurze.
- **Jak działa.** Klient ładuje się dynamicznie dopiero po kliknięciu. Worker z lokalnymi ścieżkami (`workerPath`, `corePath` — konkretny plik SIMD albo zwykły, `langPath` — `/ocr/7.0.0`), `workerBlobURL: false` (core szuka `.wasm` względem adresu workera), `cacheMethod: "none"` (tesseract nie pisze ~10 MB do IndexedDB `keyval-store`, wspólnej z aplikacją). Języki `pol` + `eng`, OEM LSTM, PSM 11 (rozrzucony tekst), `user_defined_dpi` 300. Obraz: kopia robocza (albo oryginał bez niej) dzielona na kafle 2048 px z zakładką 144 px, w szarości ze wzmocnionym kontrastem; kafel z ciemnym tłem (domyślne czarne tło DWG FastView, `isDarkBackground` w `tiles.ts` na miniaturze 32×32, średnia jasność < 110) jest odwracany, żeby tesseract dostał ciemny tekst na jasnym tle; małe plany (≤ 2600 px) powiększone 2×. Linie tekstu z prostokątami przeliczone na piksele oryginału, powtórzenia z zakładek usunięte. Do propozycji trafiają tylko napisy, które coś znaczą (`interpretOcrText`), i nie te, które już są zatwierdzone w tym samym miejscu. Propozycje żyją w stanie edytora; do mapy `plans` (`t␁pid␁id`) zapisuje się dopiero zatwierdzony opis (`verified: true`). Jeden worker, `terminate()` po przebiegu, przy „Anuluj” i przy wyjściu z edytora. Podpowiedź średnicy: opisy ze średnicą, których środek leży bliżej trasy niż 3% przekątnej planu (min. 40 px), od najbliższego.
- **Offline i paczka.** Pliki silnika mają reguły: `globIgnores` `**/ocr/**` i chunki `ocrClient-*`, `src-*` (biblioteka tesseract.js), `esm-*` (wasm-feature-detect) — poza precache; runtime cache `ocr-engine` (CacheFirst, ścieżka z wersją). Przed pierwszym rozpoznaniem `fetch` plików z postępem i `navigator.storage.persist()`. Nagłówki `/ocr/*` (immutable, `.gz` jako `application/octet-stream`) w `netlify.toml` i `vercel.json`. Precache bez zmian: 4046,9 KiB.
- **Ograniczenia.** Napisy pionowe (wzdłuż pionowych rur) nie są obracane — mogą nie zostać odczytane. Nie ma OCR zaznaczonego fragmentu z oryginału (cały plan z kopii roboczej). Znak Ø bywa czytany jako 0/O/@ — wtedy tylko typowe średnice i znak „(?)”; jako „2” („216 ZW”) — tylko obok kodu instalacji, pewność 50%. Czas i pamięć na telefonie nie były mierzone na urządzeniu. QA w Puppeteer 2026-11-01 (plan syntetyczny 2400×1080 w stylu FastView: czarne tło, rury ZW/CWU/KAN, opisy 28 px): OCR 3,5 s na komputerze razem ze startem silnika, sterta wątku głównego do 17 MB; 3 z 4 opisów ze średnicą odczytane (przed odwróceniem kolorów 1 z 4), „DN 50 KAN” nieodczytany, jedno fałszywe „CO”. Wykrywanie tras z koloru 0,3 s, 99% długości rury (w dwóch odcinkach). Prawdziwy zrzut z FastView (kroje SHX) nadal niesprawdzony. Przypisanie średnicy nie zapisuje, z którego opisu pochodzi.
- **Testy.** Vitest: `src/lib/plans/ocr.test.ts` (Ø/DN/16x2, błędy OCR, „2” zamiast Ø, ciemne tło kafla, zwykłe liczby odrzucone, kody instalacji i punktów, kafle, deduplikacja, podpowiedź średnicy). E2E: `e2e/plans.spec.ts` — „faza 4”: prawdziwe rozpoznanie „Ø16 ZW” i „DN 25” z blokadą każdego żądania spoza własnego adresu (lista żądań zewnętrznych pusta), „Salon” pominięty, zatwierdzenie i „Przypisz Ø16”. `e2e/bundle.spec.ts`: OCR i Plany poza precache (też po zawartości plików), reguła `ocr-engine`, pliki w `dist/ocr/7.0.0/`, `ocrClient` wskazuje `/ocr/`, OCR poza paczką startową.
- **Commit.** `4c53d7b`, poprawki po QA `4a2412d` (2026-11-01).

## Plany — propozycje tras z koloru warstwy (faza 5, eksperymentalne, 2026-11-01)

- **Co robi.** W panelu edytora sekcja „Propozycje tras” z oznaczeniem „eksperymentalne”. „Wskaż kolor rury” włącza pipetę: stuknięcie w linię rury pobiera jej kolor (próbka obok — kafelek z kolorem; stuknięcie w tło — komunikat). Potem wybór instalacji dla tego koloru (zapamiętany per analiza i podpowiadany przy następnym wskazaniu tego koloru), suwak „Tolerancja koloru” i „Szukaj tras”. Wynik: lista „Znalezione” (długość, pewność), na planie cienkie przerywane łamane; „Dodaj” / „Odrzuć” przy każdej, „Dodaj wszystkie”. Dodane trasy mają `source: "auto"`, pewność i `verified: false` — rysowane linią przerywaną, w panelu trasy „Zatwierdzona” nieodhaczone, do sprawdzenia.
- **Gdzie.** Algorytm: `src/lib/plans/detect/lines.ts` (`colorMask` — odcień/nasycenie/jasność dla kolorów nasyconych, odległość RGB dla czarnych i szarych; `closeMask` 3×3; `skeletonize` Zhang–Suen; `tracePaths` — łamane między końcami i rozgałęzieniami, pętle; `simplify` RDP; `joinPolylines` — scalanie stykających się końców; `detectLines`; `hexToRgb`/`rgbToHex`). Worker: `src/workers/planDetect.worker.ts`, `planDetectHandlers.ts`, klient `planDetect.ts` (wzorzec `rpc.ts`, bez Workerów liczy w wątku). Przeglądarka: `src/lib/plans/detect/detectClient.ts` (`sampleColor` — najbardziej nasycony piksel z 3×3, `detectRoutes`, `releaseDetectCache`, obraz zmniejszony do ≤ 2048 px). Model: `PlanColor`, `cleanColors`, `PLAN_COLORS_MAX` (12) w `model.ts`, klucz `k␁pid` w `yPlans.ts` (`setColors`, `PlanData.colors`), `setPlanColors` w sklepie. UI: `src/components/plans/DetectPanel.tsx` (`DetectSection`), `tools/useDetectTool.ts` (`pickAt` — pipeta, `start`, `cancel`, `add`), `PlanOverlay.tsx` (`routeProposals`).
- **Jak działa i dlaczego bez OpenCV.** Zrzuty z DWG FastView mają warstwy w kolorach, więc kolor wskazany pipetą odcina ściany, wymiary i opisy w innych kolorach już w masce. Linie w tym samym kolorze odpadają przez długość (min. 2% dłuższego boku) i ramki zatwierdzonych opisów. Domknięcie łata przerwy po antyaliasingu; odcinki rozcięte innymi liniami są scalane, gdy końce się stykają (≤ 3 px). Wyniki przeliczane na piksele oryginału. Pewność rośnie z długością i prostotą łamanej. OpenCV.js (decyzja D5 „wszystko”) nie jest dodany: przegląd `performance-engineer` — 10,9 MB i 2–6 s startu na Androidzie — a własny algorytm daje na zrzutach z warstwami poprawne propozycje w milisekundach bez dodatkowych pobrań. Wraca, jeśli własny algorytm zawiedzie na prawdziwych planach (linie przerywane, jednokolorowe zrzuty).
- **Paczka.** `detectClient-*`, `planDetect-*`, `planDetect.worker-*` w `globIgnores` (pobierane po „Szukaj tras”); `bundle.spec` sprawdza. Precache 4048,7 KiB.
- **Ograniczenia.** Linie przerywane (np. instalacja projektowana) rozpadają się na krótkie odcinki i mogą odpaść. Plan jednokolorowy (wszystko czarne) da też ściany — wtedy lepiej rysować ręcznie. Skrzyżowania tej samej instalacji dzielą trasę na kawałki. Nie ma wyboru obszaru planu do przeszukania.
- **Testy.** Vitest: `src/lib/plans/detect/lines.test.ts` (kolory, maska bez czarnej ściany i bieli, szkielet 1 px, rura w kształcie L jako jedna łamana z narożnikiem i właściwą długością, ściana i litera w ramce opisu odpadają, krótkie kreski, RDP). E2E: `e2e/plans.spec.ts` — „faza 5” (pipeta na niebieskiej rurze planu z szarą siatką i czarnym tekstem → jedna propozycja ~2000 px, „Dodaj wszystkie”, trasa do weryfikacji). `e2e/bundle.spec.ts` (chunki wykrywania poza precache).
- **Commit.** `a019d28` (2026-11-01).

## Plany — symbole: ręczne, korekta, kolana i trójniki z tras (faza 6, 2026-11-01)

- **Co robi.** Czwarte narzędzie „Symbol”: wybór rodzaju (punkt poboru, zawór, rozdzielacz, kolano, trójnik, podejście / pion, inny) i opcjonalnie instalacji; stuknięcie (albo spacja w celowniku) stawia symbol oznaczony „dodany ręcznie”, od razu zatwierdzony. W „Zaznacz” stuknięcie w symbol (promień 16 px ekranu, pierwszeństwo przed trasą) zaznacza go: panel z rodzajem, instalacją, „Zatwierdzony”, pochodzeniem („dodany ręcznie” albo „z geometrii · 95%”) i „Usuń symbol” (z „Cofnij”); Delete usuwa. Sekcja „Symbole (n)”: lista z podziałem na ręczne, zatwierdzone i „do sprawdzenia”, stuknięcie zaznacza; „Zaproponuj kolana i trójniki z tras” daje listę propozycji z „Dodaj”, „Odrzuć”, „Dodaj wszystkie” — dodane jako niezatwierdzone. Na planie symbol to kółko z literą (P, Z, R, K, T, Pn, ?) w kolorze instalacji; niezatwierdzony — obwódka przerywana; propozycja — jasne tło.
- **Gdzie.** `src/lib/plans/fittings.ts` (`proposeFittings`, `turnAngle`, `pickSymbol`, `ELBOW_MIN_DEG` = 30°), `src/components/plans/SymbolPanel.tsx` (`SymbolPlaceSection`, `SymbolSection`, `FittingsSection`), `tools/useSymbolTool.ts` (`place`, `remove`, `propose`, `addFittings`), `PlanOverlay.tsx` (`SymbolMark`, `SYMBOL_LETTER`). Encje w mapie `plans` pod `s␁pid␁id` (`DetectedSymbol`: `manual`, `verified`, `confidence`).
- **Jak działa.** Kolano = wierzchołek trasy, w którym kierunek zmienia się o co najmniej 30° (kolano 90° ma najwyższą pewność). Trójnik = koniec trasy leżący na odcinku INNEJ trasy tej samej instalacji, ale nie przy jej końcu (to przedłużenie). Przecięcia tras i trasy różnych instalacji nie dają trójników — zgodnie z wymaganiem „kolana i trójniki nie z przypadkowych przecięć”. Miejsce, przy którym już stoi symbol, nie jest proponowane drugi raz. Symbole z propozycji: `manual: false`, `verified: false`.
- **Ograniczenia.** Nie ma rozpoznawania symboli z obrazu (tylko z geometrii tras i ręcznie) — wzorce symboli DWG są różne w każdym biurze projektowym. Symbolu nie da się przeciągnąć (usuń i postaw ponownie). Propozycje kształtek liczą się z zapisanych tras, nie z propozycji z obrazu.
- **Testy.** Vitest: `src/lib/plans/fittings.test.ts` (kąt, kolano 90° bez łagodnego łuku, trójnik tylko w tej samej instalacji i nie przy końcu, przecięcie bez trójnika, istniejący symbol, zaznaczanie). E2E: `e2e/plans.spec.ts` — „faza 6” (postawienie, zaznaczenie stuknięciem, zmiana rodzaju, usunięcie i „Cofnij”, kolano z trasy L dodane do sprawdzenia).
- **Commit.** `f3986b6` (2026-11-01).

## Plany — zestawienie materiałów, CSV i braki budowy (faza 7, 2026-11-01)

- **Co robi.** Przycisk „Zestawienie” w pasku narzędzi zamienia panel narzędzi na zestawienie analizy (wybór narzędzia wraca do panelu). Sekcje: „Rury — pomiar potwierdzony”, „Rury — szacunkowo”, „Rury — bez skali (tylko piksele)”, „Rury do weryfikacji”, „Symbole zatwierdzone”, „Symbole do weryfikacji”, „Pozycje ręczne”. Rury grupowane po instalacji i średnicy („Rura ZW Ø16 · 3 tras — 12,35 m”); bez skali długość w px i komunikat „Plan bez skali…”. Stuknięcie wiersza podświetla jego trasy albo symbole na planie (drugie — gasi). Pozycje ręczne: opis, ilość, jednostka (szt./m), zatwierdzenie, usuwanie z „Cofnij”. „CSV” zapisuje plik „Zestawienie - <nazwa>.csv”. „Do braków” (aktywne, gdy są pozycje pewne) otwiera okno z listą pozycji i wyborem budowy z Pracy; „Dodaj do braków” dopisuje je do braków budowy.
- **Gdzie.** `src/lib/plans/summary.ts` (`buildSummary`, `PipeRow`, `SymbolRow`, `PIPE_STATUS_LABEL`, `pipeLabel`, `symbolLabel`, `metersText`, `shortageItems`), `src/lib/plans/csv.ts` (`summaryCsv`, `csvCell`, `summaryFileName`), `src/components/plans/MaterialsPanel.tsx` (`MaterialsPanel`, `ManualItems`, `SendToSiteDialog`), `PlanEditor.tsx` (`showSummary`, `highlight`), `PlanOverlay.tsx` (`highlightIds`). Ręczne pozycje w mapie `plans` pod `i␁pid␁id` (`MaterialItem`).
- **Jak działa.** Zestawienie liczone przy odczycie z tras, symboli i pozycji — nic pochodnego nie jest zapisane, więc ponowna kalibracja od razu zmienia metry. Status grupy: trasa niezatwierdzona → „do weryfikacji”; zatwierdzona bez skali → „bez skali” (metry `null`, nigdy wymyślone); ze skalą i „Długość szacunkowa” → „szacunkowo”; reszta → „potwierdzone”. Wiersze z tras są tylko do odczytu (D10) — zmienia się je w trasie. CSV (D9): separator `;`, BOM UTF-8, CRLF, przecinek dziesiętny, komórka zaczynająca się od `=`, `+`, `-`, `@`, tabulatora lub CR dostaje apostrof (ochrona przed formułami), pola ze średnikiem, cudzysłowem albo nową linią w cudzysłowie. Braki (D6 a): tylko pozycje pewne — rury z potwierdzonym pomiarem w metrach, zatwierdzone symbole i zatwierdzone pozycje ręczne — przez `addShortagesFromDictation` (ta sama pozycja nie dubluje się, ilość się aktualizuje; limit 40 braków) i `setSiteShortages`. Sklep Pracy ładuje się dynamicznie dopiero przy otwarciu okna; lista bez budów w archiwum.
- **Ograniczenia.** Kolana i trójniki liczą się tylko jako zatwierdzone symbole (nie z przecięć). Koszty, zapas i budowa — patrz „Plany — koszty zestawienia” niżej.
- **Testy.** Vitest: `src/lib/plans/summary.test.ts` (grupy i statusy, bez skali bez metrów, symbole, pozycje do braków tylko pewne, CSV: BOM, średnik, przecinek, px bez skali, ochrona przed formułami, nazwa pliku). E2E: `e2e/plans.spec.ts` — „faza 7” (bez skali w px i „Do braków” nieaktywne, po kalibracji 10,00 m, podświetlenie wiersza, pozycja ręczna z „=”, pobrany CSV z BOM i apostrofem, braki budowy „Lipowa 5”).
- **Commit.** `d04846f` (2026-11-01).

## Plany — koszty zestawienia, zapas na docinki, budowa analizy (P1 planu rozwoju, 2026-12-15)

- **Co robi.** Pod pozycjami ręcznymi zestawienia jest sekcja „Koszty”: przy każdej pewnej pozycji pole ceny (zł za metr albo sztukę), wartość i „Razem”, pod spodem ile pozycji nie ma ceny. „Zapas na docinki” (0–50 %) podnosi metry rur w kosztach. CSV ma na końcu sekcję „Koszty” (pozycja, ilość, cena jednostkowa, wartość, suma). Po „Dodaj do braków” wybrana budowa zostaje przy analizie — następnym razem jest wybrana od razu.
- **Gdzie.** `src/lib/plans/costs.ts` (`costLines`, `priceKeyPipe`, `priceKeySymbol`, `priceKeyItem`, `moneyText`), `cleanPrices`, `PLAN_PRICES_MAX`, `PLAN_PRICE_MAX`, `PLAN_WASTE_MAX`, pole `wastePct` (`src/lib/plans/model.ts`), klucz `m␁pid` i `setPrices` (`src/lib/plans/yPlans.ts`), `setPlanPrices`, `setPlanWaste`, `pinPlanSite` (`plansStore.ts`), `CostsSection` i `onSent` w `src/components/plans/MaterialsPanel.tsx`, `summaryCsv(…, costs)` w `csv.ts`.
- **Jak działa.** Cena jest przypięta do materiału, nie do wiersza: rura to instalacja i średnica, symbol to typ i instalacja, pozycja ręczna to jej id. Ta sama rura z pomiarem i szacunkowo to jedna pozycja kosztów z jedną ceną. Liczą się ilości ze skalą (pomiar i szacunki) oraz zatwierdzone symbole i pozycje; trasy bez skali (piksele) i do weryfikacji — nie. Ceny to jeden obiekt wymieniany w całości (jak kolory warstw), zapisywany po wyjściu z pola; puste pole usuwa cenę.
- **Ograniczenia.** Bez cennika wspólnego dla analiz — ceny są w każdej analizie osobno. Bez VAT i rabatów. Zapas tylko dla rur. Zgodność ze starszą wersją: `docs/dane-wersje.md` (pola dodane bez zmiany `SCHEMA_VERSION`).
- **Testy.** `src/lib/plans/costs.test.ts` (jedna pozycja na materiał, suma, brak ceny, zapas, kwoty, `cleanPrices`, `wastePct`), `src/lib/plans/yPlans.test.ts` (synchronizacja, kopia, usuwanie z analizą, zapas przeżywa zmianę nazwy), `e2e/plans.spec.ts` („faza 7”: ceny, zapas, suma, CSV).
- **Commit.** P1 planu rozwoju, 2026-12-15.

## Plany — pasek narzędzi, panele i lista (P1 planu końcowego, 2026-12-16)

- **Co robi.**
  - **Pasek narzędzi.** „Zaznacz”, „Trasa”, „Symbol”, „Skala” to jeden przełącznik (`Segmented`, wzór „jedna z kilku”); obok „Zestawienie”. Klawisze V, R, S, K wybierają narzędzie (poza polami tekstowymi), Esc wraca do zaznaczania. Litera tuż po „g” (do 1,2 s) należy do skrótu przejścia (`g r`, `g s`, `g k`), więc nie przełącza narzędzia. Pod paskiem podpowiedź, co zrobić stuknięciem — także na telefonie; na komputerze z dopiskiem o klawiszach. Ikona „Dopasuj do ekranu” to `ScanSearch`. Skróty Planów są w oknie skrótów (`?`), razem z `g r`.
  - **Panele.** Nagłówki sekcji w roli `title-card` (wcześniej 12 px, mniejsze od tekstu pod nimi). Pola w `Field` z etykietą nad polem i błędem przy polu (skala, średnica, opis, instalacja, rodzaj symbolu, budowa), `Input` zamiast surowych `<input>`, suwak tolerancji to `Slider`, postęp OCR to `Progress`, „eksperymentalne” to `Badge` (od teraz `<span>` — wolno go wstawić w nagłówek i przycisk). W danej chwili jeden wypełniony przycisk w panelu: „Rozpoznaj opisy” jest główny dopiero po ustawieniu skali.
  - **Telefon.** Uchwyt panelu ma 44 px; przeciągnięcie w górę lub w dół zmienia wysokość o stopień (mała, średnia, duża), stuknięcie przełącza po kolei. Pole nazwy analizy ma 44 px. Płótno pokazuje kółko wczytywania zamiast pustej kartki.
  - **Lista analiz.** Karta to interaktywna `Card` (cała klikalna, kosz obok). Przypiętą budowę (po „Do braków”) widać w karcie. Od czterech analiz: szukanie po nazwie i budowie bez ogonków i wielkości liter („lazienka” znajdzie „Łazienka”) oraz kolejność „Ostatnie” / „Nazwa”; licznik mówi wtedy „2 z 12 analiz”. Pusty stan ma trzy kroki i przycisk „Dodaj pierwszy plan”. Zanim dokument wczyta się z dysku, lista pokazuje kółko zamiast „Nie masz jeszcze analiz”.
- **Gdzie.**
  - `src/components/plans/PlanEditor.tsx` — przełączanie narzędzi (`switchMode`, `MODES`, `MODE_KEYS`), zaznaczenie, przeciąganie punktu, skróty, układ.
  - `src/components/plans/tools/` — hook na narzędzie: `useRouteTool.ts`, `useCalibrateTool.ts`, `useSymbolTool.ts` (z kolanami i trójnikami), `useOcrTool.ts`, `useDetectTool.ts`; `usePanelHandle.ts` (`panelSizeAfterDrag`, `nextPanelSize`); `removeWithUndo.ts` (usunięcie trasy, symbolu albo opisu z „Cofnij”).
  - `src/components/plans/planUi.ts` — wspólne klasy paneli (`planSection`, `planHeading`, `planField` dla `<select>`) i `pct`.
  - `src/components/ui/segmented.tsx` — przeniesiony z `settings/`, używany w edytorze i na liście.
  - `src/components/plans/PlansList.tsx` (`useSiteDirectory`, `fold`, `TOOLS_FROM`), `PlansView.tsx` (`loaded` z `yjsStore.ready()`, edytor z `key` = id analizy), `src/components/ui/badge.tsx` (`<span>`), panele `PlanPanel.tsx`, `OcrPanel.tsx` (`primary`), `DetectPanel.tsx`, `SymbolPanel.tsx`, `MaterialsPanel.tsx`, `NewAnalysisDialog.tsx`.
  - `src/lib/shortcuts.ts` — grupa „Plany (edytor analizy)”.
- **Jak działa.** Edytor nie zmienia danych — tylko podział kodu i wygląd. Każdy hook narzędzia trzyma własny stan (szkic, punkty skali, propozycje) i sam zapisuje do Yjs; edytor przełącza narzędzia, czyści szkice przez `reset` i podaje im punkty z płótna. Dzięki temu P4–P5 (pomiar, znaczniki) dojdą jako kolejne hooki bez rozdmuchania `PlanEditor`. Edytor ma `key` z id analizy, więc szkice i propozycje jednej analizy nie przechodzą do drugiej; wyjście z edytora przerywa OCR i wyszukiwanie tras. Nazwy budów lista bierze z `useSiteDirectory` (`lib/study/studyProjection`, nie z całego `store`) — Plany są leniwym dzieckiem Pracy, która ma ten moduł już wczytany, i nazwy odświeżają się na żywo. Szukanie i sortowanie działają tylko, gdy ich pola są widoczne — po spadku poniżej czterech analiz nie zostaje ukryty filtr. Kolejność listy to stan widoku, nie preferencja (bez nowego klucza `localStorage`).
- **Ograniczenia i pułapki.**
  - Klawisza M (pomiar) jeszcze nie ma — przyjdzie z narzędziem pomiaru w P4.
  - Szukanie pojawia się od czterech analiz; przy mniejszej liczbie nie ma go wcale.
  - Pola cen w kosztach zostały wąskimi surowymi polami (dopasowane do wiersza), surowych `<button>` w Planach jest 6 (wiersze list i radio rodzaju symbolu).
- **Testy.**
  - Vitest: `src/components/plans/PlansList.test.tsx` (kółko przed wczytaniem, pusty stan z akcją, karta otwiera analizę, szukanie bez ogonków i sortowanie), `PlanPanel.test.tsx` (błąd skali i średnicy przy polu, zapis długości z przecinkiem), `tools/usePanelHandle.test.ts`, `src/components/ui/segmented.test.tsx`; strażnik surowych `<button>` w `src/test/designTokens.test.ts` (`plans: 6`, było 10).
  - E2E `e2e/plans.spec.ts`: narzędzia przez `getByRole("radio")`; „P1” — litery narzędzi i „g r” bez zmiany narzędzia; telefon 390 px — edytor bez poziomego przewijania i uciętych etykiet, axe edytora. Zrzuty `plany-*` i `plany-edytor-*` w `e2e/visual.spec.ts` odświeżone. Axe listy: `e2e/a11y/plany.spec.ts`.
- **Commit.** `abb8327a` (część 1: pasek, nagłówki, uchwyt, wczytywanie) i `888d8517` (część 2: panele, hooki narzędzi, lista, skróty) — 2026-12-16.

## Plany — podkład na płótnie, ostre kafle, papier, gesty (P2 planu końcowego, 2026-12-16)

- **Co robi.**
  - Plan rysuje się na płótnie 2D zamiast w SVG `<image>`. Przesuwanie i przybliżanie wyglądają tak samo, ale klatka to kilka `drawImage` z gotowej bitmapy.
  - Gdy analiza ma kopię roboczą (oryginał ponad 4096 px albo 2 MB), a powiększenie przekracza jej rozdzielczość, po chwili bezruchu (120 ms) dochodzą ostre kafle 512 px z oryginału — koniec z rozmyciem przy dużym zbliżeniu. Powyżej 2 pikseli ekranu na piksel źródła piksele są ostre, nie rozmyte (jak dawne `pixelated`).
  - „Odwróć jasność planu” (ikona półkola) przełącza ciemny i jasny papier: czarne tło zrzutu z FastView staje się białe i odwrotnie, a kolory instalacji zostają rozpoznawalne (odwrócenie jasności z obrotem odcienia). Wybór pamięta urządzenie, wspólnie dla wszystkich analiz. Na komputerze przycisk stoi w pasku, na telefonie w prawym dolnym rogu planu (w pasku ucinał nazwę analizy).
  - Podwójne stuknięcie (albo podwójne kliknięcie) w „Zaznacz” przybliża 2× wokół punktu. W narzędziach rysowania stuknięcia to punkty, więc tam nie przybliża.
  - Puszczony w ruchu plan jedzie dalej i zwalnia (bezwładność). Przy ograniczonym ruchu — bez bezwładności. Palec zatrzymany przed puszczeniem nie rzuca planem. Każda inna zmiana widoku (dotknięcie, kółko, klawisze, „Dopasuj”, przybliżanie) zatrzymuje ruch, a oparcie o krawędź planu go kończy.
- **Gdzie.**
  - `src/lib/plans/render/tiles.ts` — czysta logika: `TILE_PX`, `levelFor`, `needsDetail`, `detailTiles` (kafle klatki albo `null`, gdy wystarcza podkład — wspólne dla podkładu i lupy), `lensRect`, `visibleRect`, `tilesFor`, `centerFirst` (kolejka pobierania od środka), `tilePixels`, `parentOf`, `tileId`, `TileCache` (LRU z limitem liczby i bajtów, `onEvict`); `Rect` wspólny z kaflami OCR (`lib/plans/tiles.ts`).
  - `src/lib/plans/planDecode.ts` — `decodePlanImage` (sprawdzenie bajtów przed dekodowaniem, W2) i `decodePlanBase` (kopia robocza, a bez niej oryginał); używa ich też wyszukiwanie tras (`detect/detectClient.ts`).
  - `src/components/plans/planBitmap.ts` — `usePlanBitmap`, `DetailSource`, `rasterDetail` i `useRasterDetail` (kafle z oryginału).
  - `src/components/plans/PlanBackground.tsx` — rysowanie podkładu i kafli, filtr papieru.
  - `src/components/plans/useDetailTiles.ts` — `useDetailTiles` (pamięć LRU kafli, pobieranie brakujących po 120 ms bezruchu, po 3 naraz, od środka; przerwanie tylko przy zmianie listy kafli — ta sama lista, np. drobny ruch widoku albo palca lupy, nie restartuje pobierania; czyszczenie przy zmianie źródła) i `drawPlan` (podkład przycięty do widocznej części i kafle z pamięci, z zastępstwem poziom niżej w trakcie gestu). Używają ich podkład i lupa (Fala 0.1, przegląd fali). Kafel to `detail.render(t, 2 ** t.z, tilePixels(t))` — źródło (`TileSource.render(prostokąt, skala, px)`) nie zna siatki.
  - `src/components/plans/PlanCanvas.tsx` — `status` (`loading`, `missing`, `bad`, `ready`) zamiast `url`/`badImage`, `background`, `doubleTapZoom`, bezwładność (`startFling`).
  - `src/components/plans/PlanEditor.tsx` — wybór podkładu (kopia robocza albo oryginał), `useRasterDetail`, przycisk papieru (`InvertButton`, `INVERT_KEY`).
  - Klucz `kaczy.plans.invert.v1`: nazwa w `src/lib/storage/names.ts` (`POWLOKA.plansInvert`), definicja w rejestrze `defineKey` (`storage/keys.ts`, poza kopią), wiersz w `docs/dane-spisy.md`.
- **Jak działa.**
  - Poziom `z` kafla to 2^z pikseli urządzenia na piksel oryginału; dla rastra najwyżej `z = 0` (oryginał nie ma więcej szczegółów). Kafle są potrzebne tylko wtedy, gdy ich rozdzielczość wyraźnie przewyższa podkład (`needsDetail`) — bez kopii roboczej podkładem jest oryginał i kafli nie ma wcale.
  - Pod kaflami zawsze leży podkład przycięty do widocznej części, więc brakujący kafel nigdy nie jest dziurą. Brakujący kafel zastępuje kafel poziom niżej z pamięci (`parentOf`), jeśli jest ostrzejszy od podkładu.
  - Pamięć: do 64 kafli i 64 MB, najdawniej rysowane wypadają pierwsze (widoczne kafle odświeżają się w LRU), wyrzucone i nieaktualne kafle zamykane (`ImageBitmap.close()`). Kafle, które dotrą w jednej ramce animacji, dają jedno przerysowanie. Kafel, który dotrze po zmianie źródła (inna analiza, inny podkład), nie trafia do pamięci; kafel z poprzedniego położenia widoku — trafia, bo wraca się do niego.
  - Oryginał dekoduje się dopiero przy pierwszym kaflu; każdy kafel to wycinek tej bitmapy (`createImageBitmap` z prostokątem źródła i `resizeQuality: "high"`). Bitmapy zależą od klucza i wymiarów obrazu, nie od obiektu z Yjs — inaczej każda zmiana analizy dekodowałaby obraz od nowa.
  - Nakładki (trasy, symbole, opisy) zostały w SVG nad płótnem, w tym samym układzie współrzędnych — `data-scale`, `data-tx`, `data-ty` i przeliczenia się nie zmieniły.
  - Ten sam podkład i `DetailSource` przyjmą w P3 i P6 podgląd rastrowy PDF i DXF oraz kafle z wektora (`maxLevel` > 0).
- **Ograniczenia i pułapki.**
  - Oryginał jest przy pierwszym kaflu dekodowany w całości: do 40 MP to do 160 MB pamięci (poza limitem kafli), na słabym telefonie może się nie udać — wtedy zostaje podkład (kafle po cichu pomijane). Po 15 s bez prośby o kafel oryginał się zwalnia i przy następnym zbliżeniu dekoduje od nowa.
  - Bez obrazu (wczytywanie, brak bajtów, złe bajty) nakładki leżą na kartce w granicach planu, jak przed P2.
  - Papier odwraca tylko podkład; trasy i symbole mają swoje kolory (tak jest czytelniej). Na zrzucie z białym tłem odwrócenie daje ciemny papier.
  - Pierwsze stuknięcie podwójnego stuknięcia dalej zaznacza (albo odznacza) trasę pod palcem.
  - Test zrzutów maskuje płótna (animacje stylu Matrix), z wyjątkiem `plan-background`.
- **Testy.**
  - Vitest `src/lib/plans/render/tiles.test.ts`: fast-check — siatka pokrywa widoczną część bez dziur i nakładania przy każdej skali i przesunięciu, każdy punkt w dokładnie jednym kaflu, powrót ekran → obraz → ekran; poziomy, `needsDetail`, LRU (limity i zwalnianie, też fast-check).
  - E2E `e2e/plans.spec.ts` — „P2”: plan 6000 px z kopią roboczą, piksele rury i kartki z płótna, papier z odświeżeniem, podwójne kliknięcie 2×, kafle z oryginału po powiększeniu (`data-tiles`). Pozostałe testy Planów bez zmian (`data-scale`); `data-ready` zamiast `<image href>`.
  - Zrzuty `plany-edytor-*` odświeżone (podkład widoczny, przycisk papieru).
- **Commit.** `48d6e028` (2026-12-16).

## Plany — import PDF i ostre kafle z wektora (P3 planu końcowego, część 1: 2026-12-17)

- **Co robi.**
  - „Nowa analiza” przyjmuje PDF (eksport z DWG FastView, do 50 MB i 300 stron) obok zrzutów PNG, JPG i WebP. Plik wielostronicowy pokazuje „Strona N z M” z małym podglądem — każda strona to osobna analiza. Pole „Wszystkie strony (M), każda jako osobna analiza” (PL3, 2026-12-23; `createAll` w `NewAnalysisDialog.tsx`, `sheetName` w `model.ts`, `freePlanSlots`) zakłada je naraz z nazwami „Parter — str. 3” i przypisaniem do tej samej budowy. Analizy powstają dopiero po wczytaniu wszystkich stron, więc przerwanie nie zostawia części arkuszy. Nie tworzą serii, bo seria to kolejne wersje jednego rysunku. Gdy strony nie zmieszczą się w limicie 50 analiz, okno mówi, ile jest miejsca. Przy „Nowej wersji” pola nie ma.
  - Dopiero „Utwórz analizę” renderuje wybraną stronę do rastra (dłuższy bok do 8192 px, do 16 MP) i zapisuje PDF. Raster jest zwykłym obrazem analizy: trasy, OCR, propozycje tras, miniatura i starsze wersje działają bez zmian.
  - Przy powiększeniu kafle renderują się wprost z PDF — rysunek jest ostry przy każdym zbliżeniu (do 8× widoku na ekranie 2×), także ponad raster.
  - Strona będąca jednym obrazem (eksport „jako obraz”) i strona większa niż 200 cali zapisują się jak zrzut, bez źródła PDF.
  - DWG: komunikat, jak wyeksportować PDF w DWG FastView. DXF tekstowy: „wkrótce” (P6). DXF binarny: zapisz jako tekstowy albo PDF. PDF z hasłem: zapisz bez hasła. Uszkodzony, za duży, za długi albo zbyt złożony PDF: czytelny błąd po polsku.
  - Okno da się zamknąć w trakcie wczytywania; spóźniony wynik jest zwalniany, nie pokazywany, a trwający import PDF przerywa się między krokami (`AbortSignal`). Limit 50 analiz jest sprawdzany przed importem (`canCreatePlan`). Gdy dwa urządzenia mają po scaleniu więcej, widać i zapisuje się w kopii do 200 (`PLAN_PROJECTS_READ_MAX`), tylko nowej nie da się dodać (audyt B7, 2026-12-23).
- **Gdzie.**
  - `src/lib/plans/pdf/pdfClient.ts` — ładowanie PDF.js z `/pdf/<wersja>/` (`PDF_VERSION`), worker modułowy (`engine`, `killEngine`), `openPdf` (`PdfOpenError` z kodem: `password`, `invalid`, `engine`, `timeout`), `closePdf`, `pageSize`, `renderToCanvas` i `renderRegion` (z `AbortSignal` → `renderTask.cancel()`), `releaseCanvas`, `isImageOnlyPage`.
  - `src/lib/plans/pdf/pdfImport.ts` — `openPdfFile` (limity, nagłówek, liczba stron), `previewPdfPage` (podgląd 1024 px, nic nie trafia do magazynu), `importPdfPage` (raster przez `storePlanRaster`, PDF do magazynu z `File`), `PdfPick`, `PdfPreview`.
  - `src/lib/plans/imageImport.ts` — `PlanImportError` z kodem `PlanImportCode` i tabelą `PLAN_IMPORT_TEXT` (obraz, zapis, DWG/DXF, PDF), `planFileKind` (rodzaj pliku po bajtach), `storePlanRaster`.
  - `src/lib/plans/vectorSniff.ts` — `sniffVector` (PDF, DWG, DXF tekstowy z komentarzami `999` i binarny).
  - `src/lib/plans/model.ts` — `PlanSource`, `cleanSource`, `PLAN_PDF_BYTES_MAX`, `PLAN_PDF_PAGES_MAX`; `yPlans.ts` — klucz `x␁pid`, `PlanData.source`, `createProject(project, source)`; `plansStore.ts` — `createPlan(…, { source })`; `planRefs.ts` — PDF w kluczach plików.
  - `src/components/plans/NewAnalysisDialog.tsx` (stan `Picked`: obraz albo PDF z podglądem; numer wczytania `gen`), `planBitmap.ts` (`lazyResource`, `rasterDetail`, `pdfDetail`, `usePlanDetail`), `PlanBackground.tsx` (`AbortController` na serię kafli), `PlanEditor.tsx`.
  - `scripts/copy-pdf.mjs` (w `predev`/`prebuild`) kopiuje build „legacy”, CMapy, czcionki standardowe, WASM i profile ICC do `public/pdf/<wersja>/` (w `.gitignore`), bez QuickJS i dekoderów zapasowych bez WASM. Kopiowanie przez wspólne `copyIfChanged`/`copyTree` w `scripts/sameFile.mjs` (też `copy-mermaid.mjs`). `vite.config.ts`: `globIgnores` `**/pdf/**` i chunki `pdfClient`/`pdfImport`, reguła `pdf-engine` (CacheFirst) ze wspólną wtyczką `notHtml`. `netlify.toml`, `vercel.json`: `/pdf/*` niezmienne, brakujący plik to 404.
- **Jak działa.**
  - Rodzaj pliku po bajtach, nie po `file.type`: najpierw obraz (`sniffImage` — PNG z metadanymi XMP potrafi mieć „%PDF-” w treści), potem rysunek (`%PDF-` w pierwszych 1024 bajtach, DWG, DXF). Nieznany plik idzie ścieżką obrazu i dostaje błąd `type`.
  - Bajty PDF idą do workera PDF.js bez kopii (bufor odłączony); do magazynu trafiają przy „Utwórz” z `File`. Używamy tylko renderu na płótno i listy operatorów, nigdy warstwy tekstu ani adnotacji jako HTML.
  - Limity pliku z zewnątrz: obraz w PDF do 40 MP (`maxImageSize`), płótno pośrednie do 64 MB (`canvasMaxAreaInBytes`), otwarcie do 20 s, render do 30 s + 2 s na megapiksel. Po przekroczeniu czasu worker jest zabijany (`killEngine`), a następne otwarcie startuje nowy; dokumenty otwarte na zabitym workerze od razu zgłaszają `timeout` (numer pokolenia), zamiast czekać. `getPage` też ma limit czasu.
  - Źródło `x␁pid` powstaje w tej samej transakcji co projekt (`createProject`), więc drugie urządzenie nie zobaczy analizy bez obiecanego PDF. Źródło niezgodne z `cleanSource` jest pomijane — analiza powstaje z samego rastra.
  - `planRefsIn` liczy plik PDF tylko dla poprawnego źródła istniejącej analizy (osierocony albo obcy klucz `x` nie trzyma pliku ani nie wskazuje go do wysłania). Do innych urządzeń tylko do 2 MB (rozmiar z danych), a przy wysyłce i tak sprawdza się prawdziwy rozmiar.
  - Kafel z PDF: skala renderu `k × 2^z`, gdzie `k` to piksele rastra na punkt PDF; wycinek przez `transform` w `page.render`. Kafle renderują się po jednym; ruch widoku przerywa trwające rendery. PDF otwiera się przy pierwszym kaflu, po 15 s bezczynności czyści pamięć renderu (`doc.cleanup()`), zamyka się z edytorem.
  - Przed otwarciem źródła z danych: typ `application/pdf` w magazynie, rozmiar ≤ 50 MB, nagłówek PDF; po otwarciu rozmiar strony zgodny z analizą (±1 %), `k` ≤ 256 i zgodne proporcje rastra. Inaczej — oraz bez pliku na urządzeniu (PDF ponad 2 MB nie jedzie do innych urządzeń) albo po 3 nieudanych renderach z rzędu — `maxLevel` spada do poziomów zapasu i kafle idą z oryginału rastra (`fallback`). PDF, który dotrze później z synchronizacji, jest podchwytywany (`imageStore.onAdded`).
  - `lazyResource` (wspólne dla oryginału rastra i PDF): zasób otwierany przy pierwszej prośbie; wynik otwarcia sprzed zwolnienia jest zamykany, nie zapamiętywany — zwolnienie w trakcie otwierania nie gubi dokumentu.
  - Raster do 16 MP zamiast 40 MP: Safari na iOS nie tworzy większego płótna, a ostrość i tak dają kafle z PDF.
- **Ograniczenia i pułapki.**
  - Zmiana strony po utworzeniu analizy — nie; inna strona to nowa analiza.
  - Pierwszy PDF wymaga sieci (PDF.js z plikami pomocniczymi), potem działa offline z `pdf-engine`.
  - Kafle z PDF rysują się na płótnie w oknie (PDF.js parsuje w workerze) — przy bardzo gęstym rysunku pierwsze kafle po zatrzymaniu mogą przyjść z opóźnieniem.
  - Zabicie workera po przekroczeniu czasu unieważnia wszystkie otwarte PDF; edytor przechodzi wtedy na kafle z rastra do zamknięcia.
  - Hosting musi podawać `.mjs` jako JavaScript (worker modułowy); Netlify i Vercel robią to domyślnie.
  - Zgodność: `docs/dane-wersje.md` (klucz `x␁pid` bez zmiany `SCHEMA_VERSION`).
- **Testy.**
  - Vitest: `src/lib/plans/vectorSniff.test.ts` (PDF z bajtami przed nagłówkiem, DWG, DXF z CRLF, BOM i komentarzami, binarny, ucięty, pusty, fast-check; `planFileKind` — PNG z „%PDF-” w metadanych to obraz), `yPlans.test.ts` (źródło razem z analizą, złe źródło pominięte, synchronizacja, kopia, „Cofnij”, klucze plików do 2 MB, osierocone i obce źródło), `security.test.ts` (fuzz `cleanSource`), `pdf/pdfClient.test.ts` (wersja), `imageWriters.test.ts` (nowy zapis do magazynu).
  - E2E `e2e/plans-pdf.spec.ts` (PDF z jsPDF: wybór strony, podkład, kafle z wektora, odświeżenie; DWG i binarny DXF; uszkodzony PDF), `e2e/bundle.spec.ts` (PDF.js poza precache i paczką startową, pliki w `dist/pdf/<wersja>/`, reguła `pdf-engine`).
- **Commit.** `b9513f5f` (2026-12-17).

## Plany — skala z rysunku, szukanie, „Do Planów” (P3 planu końcowego, część 2: 2026-12-17)

- **Co robi.**
  - Panel „Skala” w analizie z PDF pokazuje „Na rysunku: 1:50” i przycisk „Użyj 1:50”. Po użyciu skala jest zwykłą kalibracją (odcinek wzdłuż górnej krawędzi rastra = szerokość strony w terenie); propozycja znika.
  - „Szukaj na planie” (tryb Zaznacz): tekst strony PDF i opisy z OCR, bez ogonków i spacji, „Ø” = „fi” = „φ”. Lista do 50 trafień; stuknięcie przybliża napis na środek i obrysowuje go. Bez tekstu do przeszukania: „Rysunek nie ma warstwy tekstu — rozpoznaj tekst (OCR)” z przyciskiem OCR.
  - Karta budowy: przy PDF przycisk „Plany”, w powiększeniu zdjęcia „Otwórz w Planach” — plik otwiera „Nową analizę” przypisaną do budowy (`siteId`, decyzja D1 z 2026-11-01).
  - Udostępnienie jednego PDF do NOTEK: po „Zapisz” wybór „Do Planów” albo „Notatka” (zamknięcie dymku = notatka jak dotąd).
  - Stary Android WebView (Chrome < 125, PDF.js „legacy” go nie obsługuje): przy PDF komunikat z instrukcją (zaktualizuj WebView albo eksport PNG); import PNG działa.
- **Gdzie.**
  - `src/lib/plans/scale.ts` — `parseScale` (podpisana „Skala 1:50” wygrywa, mianownik 1–5000, bez godzin i ułamków; przecinek, kropka i ukośnik po skali nie przeszkadzają), `scaleCalibration`.
  - `src/lib/plans/search.ts` — `searchPlan`, `PlanHit`, `PLAN_HITS_MAX`.
  - `src/lib/plans/pdf/pdfClient.ts` — `openSource` (wspólne otwarcie źródła z magazynu ze sprawdzeniami, też dla `pdfDetail`), `pageText` (`getTextContent` z prostokątami w pikselach rastra, do 20 000 fragmentów).
  - `src/components/plans/usePlanText.ts` — tekst strony i skala; PDF otwierany na chwilę, wynik w pamięci sesji (4 ostatnie), teksty rysunku nie idą do Yjs.
  - `src/components/plans/PlanSearch.tsx` (`SearchSection`), `PlanPanel.tsx` (`ScaleSection` z `drawingScale`), `PlanOverlay.tsx` (`hits`, `hitId`), `PlanCanvas.tsx` (`show(box)` w uchwycie), `PlanEditor.tsx`.
  - `src/lib/plans/planHandoff.ts` — odłożony plik (`handOffToPlans`, `takePlanHandoff`, `onPlanHandoff`, `PLANS_URL`); `PlansView.tsx` odbiera i otwiera `NewAnalysisDialog` z `handoff`; `StudyView.tsx` przełącza zakładkę na Plany; `SiteDocsPanel.tsx`, `src/hooks/useLaunchIntents.ts`.
  - `src/lib/plans/pdf/pdfImport.ts` — `isOldWebView`; `imageImport.ts` — kod `pdf-webview`.
- **Ograniczenia i pułapki.**
  - Skala z rysunku zakłada, że cały arkusz ma jedną skalę; detale w innej skali trzeba skalibrować ręcznie.
  - Tekst PDF jest tylko dla analizy z plikiem PDF na tym urządzeniu (ponad 2 MB nie jedzie do innych urządzeń) — tam szukanie korzysta z OCR.
  - „Do Planów” ze skrzynki tylko dla pojedynczego PDF; zdjęcia zostają przy wyborze „Wpis z budowy” / „Notatka”.
  - Przekazany plik żyje w pamięci — odświeżenie strony przed otwarciem okna go gubi.
- **Testy.**
  - Vitest: `src/lib/plans/scale.test.ts` (skala, fuzz, kalibracja, szukanie), `src/lib/plans/pdf/pdfImport.test.ts` (WebView).
  - E2E: `e2e/plans-pdf.spec.ts` (propozycja „1:50”, kalibracja ok. 21 m dla A3, szukanie „ø 20”), `e2e/site-docs.spec.ts` („Otwórz w Planach” z karty budowy).
- **Commit.** `5cb923b0` (2026-12-17).

## Plany — pomiar z przyciąganiem i lupą, edycja punktów (P4 planu końcowego, 2026-12-17)

- **Co robi.**
  - Narzędzie „Pomiar” (klawisz M): odcinek, ścieżka (suma odcinków), pole z obwodem i kąt. Wynik na żywo w metrach (m, m²) ze skalą, bez skali w pikselach z dopiskiem „bez skali”.
  - Przyciąganie (domyślnie włączone): do końców, środków i przecięć linii, do najbliższego punktu na linii, a bez trafienia — kierunek co 15° od poprzedniego punktu. Linie to rysunek PDF, trasy i zapisane pomiary. Celownik pokazuje rodzaj trafienia (kwadrat — koniec, trójkąt — środek, krzyżyk — przecięcie, kółko — linia, romb — kierunek).
  - Na telefonie przytrzymanie palca pokazuje lupę 3× nad palcem; puszczenie po ruchu stawia punkt w celowniku. Jeden palec w tym trybie celuje, dwa przesuwają i przybliżają.
  - „Zapisz pomiar” tworzy znacznik widoczny na planie z wynikiem; lista „Zapisane pomiary” z usuwaniem (z „Cofnij”).
  - Edycja trasy: stuknięty albo przeciągnięty punkt zaznaczonej trasy daje „Wstaw punkt obok” (w połowie odcinka) i „Usuń punkt” (trasa zostaje co najmniej dwupunktowa). Zaznaczony symbol da się przeciągnąć.
- **Gdzie.**
  - `src/lib/plans/measure.ts` (`pathLength`, `polygonArea` — wzór Gaussa, `angleAt`, `measure`, `formatMeasure`), `src/lib/plans/snap.ts` (`buildSnapIndex` — siatka kubełków, długie odcinki osobno; `snapPoint`, `intersect`, `polylineSegments`), `src/lib/plans/routeEdit.ts` (`insertPoint`, `deletePoint`).
  - `src/lib/plans/pdf/pdfClient.ts` — `pageSegments`: odcinki z listy operatorów PDF.js 6.x (`constructPath` z buforem `DrawOPS`, macierz z `transform`/`save`/`restore`/formularzy; krzywe jako cięciwy; do 200 000 odcinków). Ładowane razem z tekstem w `usePlanText`.
  - `src/lib/plans/model.ts` — `PlanMark`, `cleanMark`, `MARK_TYPES` (`measure`, a od P5 `pin`, `cloud`, `arrow`, `text`), `MEASURE_SHAPES`, `MARK_COLORS`, limity; `yPlans.ts` — rodzaj encji `a` (`PlanData.marks`).
  - `src/components/plans/tools/useMeasureTool.ts`, `MeasurePanel.tsx` (`MeasureSection`), `Magnifier.tsx`, `PlanOverlay.tsx` (`MeasureShapeMark`, `AimMark`), `PlanCanvas.tsx` (`onPressStart` z `pointerType`, `data-image-w`), `PlanPanel.tsx` (`RouteSection`: `vertex`, `onInsertPoint`, `onDeletePoint`), `PlanEditor.tsx`.
- **Jak działa.**
  - Promień przyciągania to 14 px ekranu przeliczone przez skalę widoku. Wybór: najpierw rodzaj (koniec, środek, przecięcie, najbliższy), potem odległość. Przecięcia liczone parami tylko wśród najwyżej 60 odcinków w promieniu.
  - Rysunek PDF ma osobny, stały indeks; trasy i pomiary — drugi, przebudowywany przy zmianie.
  - Lupa rysuje podkład w skali widoku × 3, a nad nim ostre kafle z tego samego źródła co plan (`DetailSource`: PDF, DXF albo oryginał rastra przy kopii roboczej) — z poziomu lupy, nie widoku (Fala 0.1). Te same funkcje co podkład: `detailTiles` decyduje, czy kafle są potrzebne (przy dopasowaniu do ekranu raster zwykle wystarcza), `useDetailTiles` pobiera brakujące po zatrzymaniu palca, `drawPlan` rysuje. Widać najwyżej 2 × 2 kafle, a na gęstym ekranie telefonu 3 × 3 (lupa ma tam do 396 px, kafel od 256 px); pamięć lupy to 12 kafli (12 MB), więc mieści każdy przypadek. Lupa jest zamontowana przez cały tryb Pomiaru (bez celowania nic nie rysuje), więc jej pamięć kafli przeżywa kolejne stuknięcia; płótno zmienia rozmiar tylko przy zmianie gęstości, a kolor krzyżyka (`--primary`) jest czytany raz. Widok i rozmiar okna są zapamiętane przy naciśnięciu (w trakcie celowania plan stoi).
  - Kolor pomiarów i trafień szukania to akcent motywu (`var(--primary)`), nie hex.
- **Ograniczenia i pułapki.**
  - Adapter odcinków jest przypięty do formatu PDF.js 6.x — przy zmianie `PDF_VERSION` sprawdzić `pageSegments`.
  - Krzywe w PDF przyciągają tylko do końców (cięciwa), nie do łuku.
  - Kafle lupy dochodzą po zatrzymaniu palca (120 ms) — w ruchu lupa pokazuje podkład i kafle już pobrane. Kolejność pobierania liczy się od miejsca, gdzie palec wszedł w daną listę kafli (przy 1–4 kaflach bez znaczenia). Kafle DXF lupy rysują się w wątku głównym (`drawDxf`), jak kafle podkładu.
  - Analiza bez PDF przyciąga tylko do tras i pomiarów.
  - Zgodność: `docs/dane-wersje.md` (klucz `a␁pid␁id`).
- **Testy.**
  - Vitest `src/lib/plans/measure.test.ts`: prostokąt, kąt prosty, pole niezmiennicze przy przesunięciu i obrocie, ścieżka = suma odcinków (fast-check), przyciąganie (kolejność rodzajów, kierunek 15°, wynik w promieniu, symetria przecięcia — fast-check), `cleanMark` (fuzz), wstawianie i usuwanie punktów.
  - E2E `e2e/plans-pdf.spec.ts`: pole ramki rysunku 1110 × 760 pt w 1:50 (262,48 m² ±0,5 %) z kliknięciami obok narożników, zapis pomiaru, odcinek przyciągnięty do końców rury (8,82 m). Lupa (Fala 0.1, tylko Chromium — dotyk przez CDP `Input.dispatchTouchEvent`): po powiększeniu kółkiem celowanie palcem pokazuje w lupie kafle z PDF (`data-tiles` > 0), a puszczenie ją chowa. Vitest `src/lib/plans/render/tiles.test.ts`: `lensRect` (przycięcie, poza obrazem), `detailTiles` (bez źródła, raster bez zysku, poziom lupy, DXF przy małym powiększeniu), najwyżej 2 × 2 kafle lupy (fast-check). Zrzuty `plany-edytor-*` odświeżone (piąte narzędzie).
- **Commit.** `4dd1de8a` (2026-12-17); lupa z ostrych kafli (Fala 0.1) — `4ad88f95`; poprawki po przeglądzie fali — commit po tym wpisie (2026-12-18).

## Plany — znaczniki, pinezki → Dziennik, eksport (P5 planu końcowego, 2026-12-17)

- **Co robi.**
  - Narzędzie „Oznacz” (klawisz O): pinezka (jedno stuknięcie), chmurka (dwa narożniki), strzałka (początek i grot) i tekst (miejsce, potem treść). Kolor z pięciu kolorów motywu; pinezka domyślnie czerwona, chmurka żółta.
  - Stuknięcie w znacznik go zaznacza (w trybie Zaznacz i Oznacz): opis, kolor, „Usuń znacznik” z „Cofnij”.
  - Pinezka: „Dodaj usterkę” zapisuje wpis `problem` w Dzienniku z wycinkiem planu jako zdjęciem (pinezka obrysowana), przypisany do budowy analizy. Stan, osobę i termin ustawia się od razu w panelu pinezki, bez wychodzenia z planu (PL2, 2026-12-23), a „Naprawione” ją zamyka. Kolor i znak pinezki pokazują stan usterki: czerwona z kropką do naprawy, czerwona z wykrzyknikiem po terminie, żółta w naprawie, w kolorze motywu do sprawdzenia, zielona z ptaszkiem naprawiona (PL1); „Ukryj naprawione usterki (N)” zdejmuje zielone z planu i z eksportu. „Połącz z wpisem” wiąże pinezkę z istniejącym wpisem (z budowy analizy). Połączona pinezka ma większe oczko i „Otwórz wpis” / „Odłącz wpis”.
  - W arkuszu wpisu połączonego z pinezką: „Pokaż na planie” otwiera analizę z zaznaczoną pinezką na środku.
  - „Pokaż znaczniki” (oko; na telefonie w rogu planu) chowa i pokazuje znaczniki i pomiary.
  - „Eksport” (tryb Zaznacz): PNG albo PDF całego arkusza z trasami, symbolami, pomiarami i widocznymi znacznikami, w wybranej rozdzielczości (Fala 0.2). Analiza z PDF: „Podkład”, 150, 300 albo 600 DPI arkusza (domyślnie 300); raster z kopią roboczą: „Podkład” albo „Oryginał”; DXF: „Podkład”, „Pełna” albo „2×”. Opcja ponad limit pamięci ma etykietę „Maks.”. Pod przełącznikiem rozmiar wyniku w px (dla PDF także rzeczywiste DPI), a w trakcie eksportu przycisk pokazuje postęp w procentach. Pobranie, w APK arkusz udostępniania (`downloadBlob`).
- **Gdzie.**
  - `src/lib/plans/marks.ts` (`MARK_COLOR_VAR`, `MARK_POINTS`, `defaultMarkColor`, `markDistance`, `pickMark`, `cloudPath`), `src/lib/plans/pinJournal.ts` (`defectFromPin`: wycinek 1024 px przez `decodePlanImage`, `addJournalEntry`), `src/lib/plans/pinIndex.ts` (`pinsForEntry` — indeks odwrotny z mapy `plans` bez modułu Planów, `MARK_PARAM`; `withFaultStates` — kolor według stanu), `pinFaultStates` w `src/lib/study/faults.ts`, `src/lib/plans/planExport.ts` (`planPng`, `planPdf`, `exportName`).
  - `src/components/plans/tools/useMarkTool.ts`, `MarksPanel.tsx` (`MarkSection`, `MarkEditSection`, wybór koloru), `PlanOverlay.tsx` (`MarkShape`, `showMarks`, `selectedMarkId`, `markDraft`), `PlanEditor.tsx` (tryb `mark`, `MarksToggle`, eksport, `?znacznik=`), `src/components/study/PinsOnPlan.tsx` w `JournalEntrySheet.tsx`.
- **Jak działa.**
  - Znaczniki to encje `a␁pid␁id` (model z P4: `type`, `pts`, `text`, `color`, `entryId`). Pinezka trzyma tylko `entryId` — wpis zostaje w Dzienniku, „Pokaż na planie” szuka pinezek po `entryId`.
  - Kolor w danych to nazwa tokenu (`primary`, `danger`, `warning`, `success`, `info`), w nakładce `var(--primary|--destructive|--warning|--success|--accent)` — idzie za motywem.
  - Eksport klonuje grupę `plan-overlay` z edytora, zamienia `var(--…)` na wartości z CSS (obraz SVG z pliku nie widzi stylów) i rysuje ją na płótnie nad podkładem. Grubości linii jak w bieżącym widoku (skalują się z rozdzielczością wyniku).
  - Rozdzielczość (Fala 0.2): `exportResolutions` w `src/lib/plans/exportResolution.ts` liczy opcje jako `s` — piksele wyniku na piksel obrazu (PDF: `dpi / 72 × pageW / image.w`); każdą przycina do `EXPORT_MAX_PIXELS` (24 MP — A3 w 300 DPI to 17,4 MP) i `EXPORT_MAX_SIDE` (16 384 px), przyciętą nazywa „Maks.” i pomija kolejne, które wychodzą takie same; `defaultResolution` — 300 DPI, inaczej najostrzejsza bez przycięcia. `planPng` (`planExport.ts`) skaluje podkład do wyniku, a gdy `detailTiles` uzna, że podkład nie wystarcza (albo źródło to DXF), dokłada kafle z tego samego `TileSource` co edytor (`drawDetail`): kafle po 2048 px wyniku, po kolei (jeden w pamięci naraz), na poziomie dokładnie `log2(s)` (ułamkowym, najwyżej `maxLevel`), więc przy 300 DPI nic nie renderuje się 4× za dużo, a krawędzie kafli wypadają na całych pikselach. Kafel, który się nie uda, zostawia pod spodem podkład. `planPdf` dla analizy z PDF ustawia stronę w punktach arkusza (`unit: "pt"`, wymiar `pageW × pageH`) — wydruk w 100 % ma skalę rysunku; bez PDF strona w pikselach wyniku, jak dotąd. `TileSource` (w `render/tiles.ts`) to część `DetailSource` bez `close()`, żeby `lib` nie importował komponentów. Po przeglądzie fali: źródło rysuje dowolny prostokąt w dowolnej skali (`TileSource.render`), więc eksport bierze siatkę 2048 × 2048 px w pikselach wyniku (`drawSheet`) — kafle zawsze na całych pikselach, bez szwów także wtedy, gdy skala przekracza rozdzielczość źródła. Podkład rysuje się w całości tylko bez ostrego źródła albo gdy podkład wystarcza (`needsDetail`); inaczej tylko pod kaflem, który się nie udał (np. oryginał rastra ponad piksel oryginału zwraca `null`). Opcje ponad podkład są tylko z plikiem źródła na urządzeniu (`imageStore.has(source.ref)`), inaczej „300 DPI” byłoby powiększonym podkładem. `defaultResolution` bierze 300 DPI, chyba że to mniej niż podkład (mały arkusz zaimportowany gęściej) — wtedy podkład. Postęp eksportu to pasek `Progress` pod przyciskami (`plan-export-progress`). `exportName` czyści nazwę przez `safeLine` (znaki sterujące i bidi z synchronizacji).
  - „Pokaż na planie” przechodzi przez `history.pushState` + `popstate` — arkusz wpisu bywa poza routerem (testy komponentu).
- **Ograniczenia i pułapki.**
  - „Otwórz wpis” przełącza Pracę na Dziennik (tam żyje arkusz wpisu); powrót — „Pokaż na planie”.
  - Stan liczy się przy rysowaniu: zapisany kolor pinezki zostaje i wraca po odłączeniu wpisu, a wybór koloru przy połączonej usterce jest schowany. „Ukryj naprawione” działa do zamknięcia analizy.
  - Czcionka napisów w pliku to zapasowa czcionka o stałej szerokości. Duży arkusz (np. A1) w 300 DPI przekracza 24 MP — dostaje „Maks.” z niższym DPI. Eksport 300 DPI na telefonie to kilkanaście MB PNG w pamięci — przy braku pamięci komunikat podpowiada mniejszą rozdzielczość. PDF osadza PNG (bez strat; JPEG byłby mniejszy, ale z artefaktami na cienkich liniach). Wybór rozdzielczości nie jest zapamiętywany (na czas edytora).
  - Usunięcie wpisu w Dzienniku zostawia `entryId` w pinezce (zapis w Yjs bez zmian, więc „Cofnij” wpisu przywraca połączenie). Panel pokazuje wtedy znów „Dodaj usterkę” / „Połącz z wpisem”, a na planie pinezka jest rysowana jak niepołączona (`withoutDeadLinks` w `pinIndex.ts`, użyte w `PlanEditor.tsx`; dopiero gdy Nauka jest wczytana, żeby pinezki nie migały przy starcie). Testy: `src/lib/plans/pinIndex.test.ts`.
- **Testy.**
  - Vitest: `src/lib/plans/convergence.marks.prop.test.ts` (zbieżność znaczników na dwóch urządzeniach, fast-check), `measure.test.ts` (`cleanMark` — fuzz), `imageWriters.test.ts` (nowy zapis obrazu: `pinJournal.ts`).
  - E2E `e2e/plans.spec.ts` („Plany (P5)”): pinezka → usterka (treść wpisu) → „Pokaż na planie” → zaznaczona pinezka z połączonym wpisem, axe panelu, chmurka, ukrywanie znaczników, PNG z kolorem pinezki (`--destructive`). Zrzuty `plany-edytor-*` odświeżone.
  - Fala 0.4 (testy nieruszonych modułów): `src/lib/plans/pinJournal.test.ts` — `pinCropRect` (kadr 900 px na środku, przesunięty przy krawędzi, mały obraz; zawsze w obrazie i z pinezką — fast-check), `defectFromPin` bez obrazu na urządzeniu i przy błędzie dekodowania (wpis bez zdjęcia, tekst z nazwą analizy i opisem pinezki, `site` tylko z budową), wycinek z kopii roboczej; `src/lib/plans/planExport.test.ts` — `exportName` (znaki zabronione, scalone spacje, „plan”, 80 znaków), `resolveVars` (kolory z CSS w `fill`/`stroke`/`style`, tekst znacznika z „var(--x)” dosłowny); `src/lib/plans/routeEdit.test.ts` — wstawienie w połowie odcinka i usunięcie go przywraca trasę, koniec trasy się nie przesuwa, nigdy mniej niż 2 punkty, indeks spoza trasy bez zmian (fast-check). `pinIndex.ts` ma testy od Fali 1 (1.12). `pinCropRect` wydzielona z `pinCrop` do testu, `resolveVars` wyeksportowana; `exportName` scala wielokrotne spacje.
  - Fala 0.2: Vitest `src/lib/plans/exportResolution.test.ts` (A3: podkład, 150 i 300 DPI, 600 jako „Maks.” z DPI między 300 a 600; tylko podkład bez ostrego źródła; „Oryginał” i jego przycięcie; DXF; limity pikseli i boku oraz jedno „Maks.” — fast-check). E2E `e2e/plans-pdf.spec.ts`: domyślne 300 DPI z rozmiarem „4961 × 3508 px · 300 DPI”, PNG o tych wymiarach (nagłówek IHDR), PDF ze stroną A3 w punktach (`/MediaBox`) i obrazem 4961 px, „Podkład” — 4096 px. Po przeglądzie: mały arkusz gęstszy niż 300 DPI — domyślnie podkład; pusta lista — `undefined`.
- **Commit.** `d11b8844` (2026-12-17); rozdzielczość eksportu (Fala 0.2) — `12e65afc`; testy `pinJournal`/`planExport`/`routeEdit` (Fala 0.4) — `0b92d703`; poprawki po przeglądzie fali — commit po tym wpisie (2026-12-18).

## Plany — import DXF, warstwy (P6 planu końcowego, 2026-12-17)

- **Co robi.**
  - „Nowa analiza” przyjmuje DXF tekstowy (np. z ODA File Converter albo eksport z programu CAD), do 80 MB. Rysunek z modelu staje się rastrem analizy (dłuższy bok do 8192 px, do 16 MP), a plik DXF — źródłem ostrych kafli.
  - Skala z `$INSUNITS` (mm, cm, m, cal, stopa) ustawia się sama przy tworzeniu analizy (zwykła kalibracja — można ją zmienić). Bez jednostek okno mówi „ustaw skalę”.
  - Kafle z wektora przy każdym powiększeniu (także oddalonym) — z pominięciem ukrytych warstw.
  - Panel „Warstwy” (tryb Zaznacz): licznik „N z M”, szukanie (od 8 warstw), „Wszystkie” / „Żadna”, kolor i liczba linii. Domyślnie ukryte są warstwy wyłączone i zamrożone w pliku. Wybór zapisuje się w analizie i synchronizuje.
  - Szukanie na planie, skala „1:50” z opisu i przyciąganie pomiarów działają na tekstach i liniach DXF (widoczne warstwy).
  - DWG: komunikat „Zapisz jako PDF w DWG FastView albo przekonwertuj na DXF w ODA File Converter”. Binarny DXF: zapisz jako tekstowy.
- **Gdzie.**
  - `src/lib/plans/dxf/parse.ts` — `decodeDxf` (AC1021+ jako UTF-8, starsze ze strony kodowej `$DWGCODEPAGE`, np. ANSI_1250 → `windows-1250`; `\U+XXXX`), `parseDxf`, `stripMtext` (liniowo, bez wyrażeń z nawrotami), `dxfSymbols` (`%%c` Ø, `%%d` °, `%%p` ±), `DXF_LIMITS`, `INSUNITS_METERS`.
  - `src/lib/plans/dxf/aci.ts` (paleta ACI jako liczby `0xRRGGBB`, `inkOnPaper`), `dxfDraw.ts` (`drawDxf`, `hiddenLayers`), `dxfClient.ts` (`parseDxfBytes` w workerze z limitem 60 s, postępem i przerwaniem — `ParseOptions { signal, onProgress }`; `loadDxfSource` z pamięcią sesji, pamięcią urządzenia i sprawdzeniami), `dxfImport.ts` (`importDxfFile(file, { signal, onProgress })`), `vectorCache.ts` (`getVectors`, `putVectors`, `dropVectors`, `VECTOR_CACHE_MAX` — Fala 0.3).
  - `src/workers/dxf.worker.ts`, `dxfHandlers.ts` (wzór `rpc.ts`; metoda `parse` z `this: RpcContext` — postęp). `src/workers/rpc.ts`: wiadomość postępu `{ id, progress }` (`RpcProgress`), `this.progress` w metodzie po stronie Workera (`RpcContext`), `callWithProgress` u klienta (Fala 0.3).
  - `src/lib/plans/model.ts` — `PlanSource = PdfSource | DxfSource`, `cleanSource` (gałąź `dxf`), `PLAN_DXF_BYTES_MAX`, `cleanLayers`, `PLAN_LAYERS_MAX`; `yPlans.ts` — klucz `l␁pid` (`PlanData.layers`, `setLayers`); `plansStore.ts` — `setPlanLayers`.
  - `src/components/plans/planBitmap.ts` (`dxfDetail`, `DetailSource.replacesBase`), `PlanBackground.tsx` (kafle przy każdym powiększeniu, także ujemne poziomy), `usePlanText.ts` (gałąź DXF), `LayersPanel.tsx`, `useDxfLayers.ts`, `NewAnalysisDialog.tsx`.
- **Jak działa.**
  - Parser czyta pary kodów grup: HEADER (`$INSUNITS`), TABLES/LAYER (ACI i truecolor 420, ujemny kolor = wyłączona, flaga 1 = zamrożona), BLOCKS, ENTITIES. Encje: LINE, LWPOLYLINE (łuki z „bulge”), POLYLINE/VERTEX, ARC, CIRCLE, ELLIPSE, SPLINE (de Boor albo punkty dopasowania), TEXT/ATTRIB, MTEXT, INSERT i MINSERT (skala, obrót, punkt bazowy), DIMENSION przez swój blok, HATCH (obrys: polilinie, odcinki, łuki), SOLID/TRACE/3DFACE. Przestrzeń papieru (67 = 1) pominięta; wytłoczenie (0, 0, −1) — lustro osi X.
  - Elementy bloku na warstwie „0” dziedziczą warstwę wstawienia. Liczniki i pozycje wstawień bloków w modelu (`inserts`) — pod P8.
  - Wynik: na warstwę `Float32Array` odcinków z odjętym rogiem zasięgu (precyzja przy dużych współrzędnych), teksty, zasięg. Łuki: cięciwa odchyla się o najwyżej 0,5 % promienia.
  - Raster i kafle rysuje `drawDxf`: piksel = (współrzędna − róg)·k, oś Y odwrócona. Jasne kolory (biały ACI 7) na papierze są ciemne.
  - Źródło `x␁pid` z `kind: "dxf"` trzyma zasięg (`minX`, `minY`, `w`, `h`) i `units`; `loadDxfSource` sprawdza nagłówek DXF, rozmiar i zgodność zasięgu z analizą (inaczej raster i kafle z oryginału).
  - Moduły DXF i narzędzia Planów (`dxf.worker`, `dxfClient`, `dxfImport`, `dxfDraw`, `planExport`, `pinJournal`) są poza precache (`globIgnores`), jak widok Planów.
  - Postęp i przerwanie (Fala 0.3): parser raportuje postęp co 131 072 linie pliku (czytanie par to 90 %, rozbicie bloków reszta), Worker odsyła go przez RPC, a okno nowej analizy pokazuje „Wczytuję rysunek DXF…” z paskiem `Progress`. Każde parsowanie ma własny Worker (`createRpcClient` na wywołanie), więc „Anuluj” importu (zamknięcie okna) i limit 60 s zamykają tylko swój Worker — parsowanie edytora w tym czasie trwa dalej. Zamknięcie idzie przez `dispose(reason)` w `rpc.ts`: oczekujące wywołanie kończy się przyczyną (`signal.reason` albo `timeout`), bez wyścigu z „Worker zamknięty”. W wątku głównym (bez Workerów) handler dostaje `{ progress }` przez `parse.call`. `importDxfFile` sprawdza przerwanie przed zapisem rastra i przed zapisem pliku — przerwanie między nimi zostawia raster do zwykłego odśmiecania.
  - Pamięć rysunków na urządzeniu (Fala 0.3): baza `notki-plan-vector-v1` (`IDB.planVectors`), klucz = `ref` pliku (SHA-256 bajtów — wpis się nie przeterminowuje), wartość `{ v: 1, r: DxfResult }`; kolejność użycia w osobnym małym kluczu `lru`, więc odczyt rysunku nie przepisuje megabajtów odcinków. Zapis rysunku, znacznik i sprzątanie idą w jednej transakcji `readwrite` (`stampAndSweep`, wywołania zwrotne zamiast `await`), więc równoległe zapisy nie gubią sobie znaczników ani nie kasują świeżych rysunków. Sprzątanie usuwa rysunki ponad 4 (`VECTOR_CACHE_MAX`), wpisy bez znacznika i rysunki plików, których nie ma już w magazynie — sparsowany rysunek nie żyje dłużej niż plik. Import zapisuje wynik od razu przez `rememberDxf` (pamięć sesji i IndexedDB), więc pierwsze otwarcie edytora nie parsuje ani nie czyta bazy. `loadDxfSource`: pamięć sesji (wynik pliku, zasięg sprawdzany przy każdym odczycie) → obecność pliku w magazynie (`imageStore.load()` + `has()`, bez czytania do 80 MB bajtów) → pamięć urządzenia (kształt sprawdzany bez `instanceof`, bo tablica z IndexedDB bywa z innego kontekstu; wynik tych samych bajtów, więc niezgodny zasięg nie prowadzi do drugiego parsowania) → parsowanie i zapis.
- **Ograniczenia i pułapki.**
  - Wynik parsowania żyje w pamięci sesji (2 ostatnie pliki) i na urządzeniu (4 ostatnie, IndexedDB) — po odświeżeniu rysunek nie parsuje się od nowa, chyba że wypadł z LRU albo baza jest pusta (np. po resecie w `ErrorBoundary`). Pamięć nie jedzie kopią ani synchronizacją: drugie urządzenie parsuje swój plik samo. Zmiana parsera, która zmienia wynik, wymaga podbicia `ENTRY_V` w `vectorCache.ts` (inaczej zostanie stary rysunek).
  - Paleta ACI 10–249 to przybliżenie (odcienie co 15°). Kolor encji (62/420 na encji) nie jest używany — liczy się kolor warstwy.
  - Kreskowanie tylko jako obrys; elipsy i splajny w obrysie kreskowania są pomijane. POINT nie jest rysowany.
  - Postęp jest tylko przy imporcie (okno nowej analizy); parsowanie przy otwarciu edytora (pamięć wypadła) idzie bez licznika, a podkład rastrowy jest widoczny od razu.
  - Zgodność: `docs/dane-wersje.md` (`x` z `kind: "dxf"`, klucz `l␁pid`).
- **Testy.**
  - Vitest `src/lib/plans/dxf/parse.test.ts`: warstwy, kolory, zasięg, jednostki; łuk, polilinia z „bulge”, tekst, MTEXT; blok ze skalą i obrotem, MINSERT, licznik, blok wstawiający sam siebie; losowe kody grup (fast-check); wygenerowane linie wracają w granicy ε (fast-check); limit elementów; ANSI_1250 i UTF-8; `%%c`; paleta ACI. `security.test.ts` (fuzz `cleanSource` dxf, `cleanLayers`), `yPlans.test.ts` (warstwy: synchronizacja, kopia, usunięcie).
  - E2E `e2e/plans-dxf.spec.ts`: DXF z testu (mm, 3 warstwy, ARCH wyłączona, rura 10 m, łuk, blok ×3, „%%c25 ZW”): skala z jednostek, kafle przy dopasowanym widoku, warstwy (2 z 3 → 3 z 3 → 0 z 3), szukanie „ø25”, pomiar 10,00 m z przyciąganiem do linii; Fala 0.3 — po imporcie w `notki-plan-vector-v1` są 2 wpisy (rysunek i `lru`), po odświeżeniu kafle z wektora i warstwy wracają. `e2e/bundle.spec.ts` (budżet precache).
  - Fala 0.3: Vitest `src/lib/plans/dxf/dxfClient.test.ts` (zapis i odczyt rysunku z `Float32Array`, LRU z odświeżaniem przy odczycie, obcy kształt pominięty; przerwanie przed startem i w trakcie — atrapa Workera, który nie odpowiada, `terminate` wołane raz, `AbortError`; po „przeładowaniu” modułów rysunek z pamięci urządzenia bez parsowania; postęp parsera rośnie od 0 do najwyżej 0,9), `src/workers/rpc.test.ts` (postęp do `callWithProgress` przed wynikiem, zwykłe `call` go pomija, przycinanie i odrzucanie złych wartości), strażnik `src/lib/storage/idbNames.test.ts` (nowa baza w rejestrze i w `docs/dane-spisy.md`). Po przeglądzie fali: równoległe zapisy zostawiają wszystkie rysunki ze znacznikami, rysunek usuniętego pliku znika przy następnym zapisie, „Anuluj” importu nie zamyka Workera parsowania edytora; `src/workers/planDetect.test.ts` — „Anuluj” i limit czasu wyszukiwania tras kończą się właściwym komunikatem bez liczenia od nowa w wątku UI (test pada na kodzie sprzed poprawki).
- **Commit.** `69a40d6d` (2026-12-17); postęp, przerwanie, 60 s i pamięć rysunków (Fala 0.3) — `d7eb38d4`; poprawki po przeglądzie fali — commit po tym wpisie (2026-12-18).

## Plany — wersje i porównanie (P7 planu końcowego, 2026-12-17)

- **Co robi.**
  - „Wersje i porównanie” (tryb Zaznacz): lista wersji arkusza (v1, v2, … z otwieraniem) i „Nowa wersja planu” — okno importu dla tej samej serii, z nazwą, budową i opcją „Skopiuj znaczniki i pinezki” (bez pomiarów).
  - „Porównaj z…” (najpierw wersje tej serii, potem inne analizy) w trzech trybach: „Kurtyna” (suwak: po lewej druga wersja), „Nakładka” (druga wersja półprzezroczysta, mieszanie „multiply”) i „Różnica”.
  - Różnica: dla rysunków wektorowych (PDF, DXF) — linie dodane (zielone) i usunięte (czerwone) z licznikami; dla zrzutów — różnica obrazów (zielone tylko w bieżącej, czerwone tylko w drugiej).
  - Wyrównanie: domyślnie tożsamość przy tym samym rozmiarze obrazu, inaczej dopasowanie szerokości; „Wyrównaj ręcznie” — dwa punkty na bieżącej i te same dwa na drugiej (w nakładce); „Wyrównanie domyślne” cofa ręczne.
- **Gdzie.**
  - `src/lib/plans/compare.ts` (`defaultAlign`, `similarity`, `compose`, `transformSegments`, `segmentDiff` — wielozbiór odcinków po zaokrąglonych końcach, `pixelDiff`), `src/workers/planDetectHandlers.ts` / `planDetect.ts` (`diff`, `diffInWorker` — w workerze propozycji tras).
  - `src/lib/plans/model.ts` — pola projektu `series`, `rev` (`PLAN_REV_MAX`), `PlanAlign`, `cleanAlign`; `yPlans.ts` — klucz `v␁pid` (`PlanData.align`, `setAlign`), `series`/`rev` w `PROJECT_KEYS` i `updateProject`; `plansStore.ts` — `createPlan(…, { series, rev })`, `setPlanAlign`, `setPlanSeries`.
  - `src/components/plans/CompareLayer.tsx`, `ComparePanel.tsx` (`CompareSection`), `PlanOverlay.tsx` (`diff`), `PlanEditor.tsx` (`onOpenPlan`, `onNewVersion`), `PlansView.tsx` (`versionOf`, numer następnej wersji), `NewAnalysisDialog.tsx` (`versionOf`, `nextRev`, kopiowanie znaczników).
- **Jak działa.**
  - Seria to id pierwszej analizy; przy drugiej wersji pierwsza dostaje `series` i `rev: 1`. Numer nowej wersji = najwyższy w serii + 1.
  - Wyrównanie `v␁pid` = `{ to, m }`: macierz z pikseli obrazu drugiej analizy na piksele tej. Ręczne: podobieństwo z dwóch par punktów złożone z obecnym wyrównaniem.
  - Różnica wektorowa porównuje odcinki rysunku (`usePlanText`: PDF z listy operatorów, DXF z warstw widocznych) po przekształceniu drugiej wersji; siatka zaokrąglenia ok. 1/2000 szerokości obrazu. Różnica rastrowa: oba obrazy wyrównane na płótnie do 2048 px, porównanie jasności w workerze.
- **Ograniczenia i pułapki.**
  - Porównanie nie zapisuje się poza wyrównaniem — po wyjściu z analizy trzeba je wybrać ponownie.
  - Różnica wektorowa traktuje przesuniętą linię jako usuniętą i dodaną; tekst nie wchodzi do różnicy wektorowej.
  - Ręczne wyrównanie nie obsługuje lustra (tylko obrót, skala, przesunięcie).
  - Zgodność: `docs/dane-wersje.md` (`series`, `rev`, klucz `v␁pid`).
- **Testy.**
  - Vitest `src/lib/plans/compare.test.ts`: diff(A, A) pusty i symetria diff(A, B)/diff(B, A) (fast-check), odwrócona linia, podobieństwo z dwóch par, domyślne wyrównanie, różnica pikseli, `cleanAlign` (fuzz).
  - E2E `e2e/plans-pdf.spec.ts` („Plany (P7)”): dwa PDF z jsPDF różniące się jedną linią — nowa wersja z nazwą, lista v1/v2, kurtyna, nakładka, różnica „dodane 1, usunięte 0”.
- **Commit.** `7fceaa5b` (2026-12-17).

## Plany — zestawienie z wektora, zamówienie, analizy w karcie budowy (P8 planu końcowego, 2026-12-17)

- **Co robi.**
  - „Z rysunku” (tryb Zaznacz, analizy z DXF): „Trasy z warstwy” łączy linie wybranej warstwy w trasy do weryfikacji z wybraną instalacją i średnicą z najbliższego opisu rysunku. Domyślnie wybrana jest warstwa z „ZW”, „CW”, „KAN”, „CO” itp. w nazwie.
  - „Bloki → symbole”: lista bloków z liczbą wstawień i wyborem rodzaju symbolu (albo „Pomiń”); „Wstaw symbole (N)” stawia symbole do weryfikacji w miejscach wstawień, bez dublowania już oznaczonych. Mapowanie zapisuje się w analizie.
  - Dalej działa zwykłe zestawienie (`summary.ts`, `costs.ts`, `fittings.ts`, „Do braków”).
  - „Zamów” w zestawieniu (obok CSV i „Do braków”): pewne pozycje jako wiadomość do hurtowni — kopiowanie do schowka i „WhatsApp”.
  - Karta budowy: wiersz „Analizy planów” z analizami tej budowy (z numerem wersji) — stuknięcie otwiera analizę w Planach.
- **Gdzie.**
  - `src/lib/plans/vectorRoutes.ts` (`chainSegments` — łączenie po stykających się końcach, usuwanie punktów na prostej, podział po `PLAN_ROUTE_POINTS_MAX`; `blockCounts`), `src/components/plans/DrawingToolsPanel.tsx` (`DrawingToolsSection`), `useDxfResult.ts` (wynik DXF z pamięci sesji).
  - `src/lib/plans/model.ts` — `cleanBlockMap`, `PLAN_BLOCK_MAP_MAX`; `yPlans.ts` — klucz `b␁pid` (`PlanData.blocks`, `setBlocks`); `plansStore.ts` — `setPlanBlocks`.
  - `src/lib/plans/summary.ts` — `planOrderText`; `MaterialsPanel.tsx` — „Zamów” (`whatsappOrderUrl` z `src/lib/study/order.ts`).
  - `src/lib/plans/pinIndex.ts` — `plansForSite` (mapa `plans` wprost, bez modułu Planów); `src/components/study/SitePlansRow.tsx` w `SiteCardDialog.tsx`.
- **Jak działa.**
  - Odcinki warstwy z wyniku parsera przeliczone na piksele obrazu; tolerancja styku 0,5 px, pomijane linie krótsze niż 1 % szerokości obrazu. Trasy mają `source: "auto"`, `verified: false` — trafiają do „Do weryfikacji” w zestawieniu i nie idą do braków ani zamówienia, dopóki ich nie zatwierdzisz.
  - Średnica: `suggestDiameters` na tekstach rysunku (jak dla opisów z OCR), w promieniu 3 % szerokości obrazu.
  - Symbole z bloków: `manual: false`, `verified: false`; symbol tego samego rodzaju bliżej niż 3 px uznajemy za już wstawiony.
- **Ograniczenia i pułapki.**
  - Bloki zaworów narysowane liniami na warstwie instalacji (elementy na warstwie „0” dziedziczą warstwę wstawienia) też stają się trasami — do odrzucenia w weryfikacji.
  - „Trasy z warstwy” i bloki tylko dla DXF; PDF nie ma warstw ani bloków (tam zostają propozycje tras z koloru).
  - „Analizy planów” w karcie budowy pokazuje do 10 ostatnio zmienianych analiz.
  - Zgodność: `docs/dane-wersje.md` (klucz `b␁pid`).
- **Testy.**
  - Vitest: `src/lib/plans/vectorRoutes.test.ts` (łączenie w dowolnym kierunku, punkty na prostej, każdy odcinek w jednej trasie i limit punktów — fast-check, podział długiej polilinii), `summary.test.ts` (`planOrderText`), `yPlans.test.ts` (`plansForSite`, mapowanie bloków przez `cleanBlockMap` i synchronizację, `series`/`rev`).
  - E2E `e2e/plans-dxf.spec.ts`: trasy z warstwy ZW (7, średnica 25 z „%%c25 ZW”), bloki ZAWOR ×3 → 3 zawory, ponowne wstawienie bez duplikatów.
- **Commit.** `41beada0` (2026-12-17).

## Plany — przegląd bezpieczeństwa i zamknięcie działu (faza 8, 2026-11-01)

- **Przegląd `security-reviewer`.** Bez ustaleń krytycznych i bez XSS (teksty z OCR i od innych urządzeń idą do SVG/Reacta jako tekst; `<image href>` tylko z `blob:` magazynu). Obraz planu nie wychodzi poza własny adres. Poprawione:
  - **W1 — wymuszone wysłanie dużych plików.** Rozmiar obrazu w danych analizy deklaruje zapis (także obcy), więc o wysyłce decyduje prawdziwy rozmiar bajtów: `mayLeaveDevice` w `src/lib/plans/planRefs.ts` (ponad limit peera — nic; plik ponad 2 MB spod klucza analizy planu albo podpisu klienta — zostaje; zbiór kluczy daje `sizeCappedRefsIn`). Sprawdzane we wszystkich trzech drogach: P2P (`src/lib/imageSync.ts`, `mirrorLocalImages`), przekaźnik (`src/lib/sync/relayBlobs.ts`, opcja `mayUpload`, podpięta w `relayRuntime.ts`) i plik synchronizacji (`src/lib/yjsFileSync.ts`).
  - **W2 — bomba dekompresji z bajtów od innego urządzenia albo z kopii.** `checkStoredPlanImage` w `imageSniff.ts` (sygnatura, limity 12 000 px i 40 MP, wymiary zgodne z analizą, z zamianą boków przy obrocie EXIF) przed każdym dekodowaniem: edytor i miniatura listy (`src/components/plans/usePlanImageUrl.ts`), OCR (`runOcr`), wyszukiwanie tras (`detectClient.ts`). Bajty niezgodne z analizą nie są otwierane — komunikat na płótnie, trasy i opisy zostają. `cleanPlanImage` przyjmuje najwyżej 40 MP.
  - **D1 — zawieszenie wyszukiwania tras.** `joinPolylines` łączy końce przez siatkę komórek (liniowo zamiast sześciennie); powyżej 20 000 odcinków komunikat „Za dużo linii w tym kolorze”; limit czasu 30 s z zamknięciem workera (`cancelDetect`), przycisk „Anuluj”, wynik anulowanego przebiegu pomijany; w wątku UI (gdy Worker się nie uruchomi) tylko obraz do 1 MP. Przegląd Fali 0 (2026-12-18): `cancelDetect(reason)` zamyka Worker przez `dispose(reason)` — „Anuluj” kończy się „Przerwano wyszukiwanie.”, a limit 30 s komunikatem o czasie. Wcześniej oba dawały „Worker zamknięty”, którego `detectInWorker` nie rozpoznawał, więc mały obraz liczył się po anulowaniu od nowa w wątku UI.
  - **D2 — nieusuwalne encje.** `yPlans.ts` przyjmuje tylko kanoniczne klucze (`p␁pid`, `c␁pid`, `k␁pid`, `r|t|s|i␁pid␁id`), w odczycie i przy scalaniu.
  - **D3 — tysiące obcych analiz.** Limit 200 analiz (`PLAN_PROJECTS_READ_MAX`, ostatnio zmieniane) obowiązuje przed dołączaniem encji przy odczycie i przy scalaniu kopii. Do 2026-12-23 było to 50, więc nadmiar po scaleniu urządzeń znikał z listy i z kopii (audyt B7).
  - **D4 — zepsuty OCR po brakującym pliku.** `/ocr/*` bez pliku to 404 (`netlify.toml`, `vercel.json`, przed fallbackiem SPA), a reguła `ocr-engine` ma wtyczkę `cacheWillUpdate`, która nie zapisze odpowiedzi HTML.
- **Odłożone (informacyjne z przeglądu).** CSP jest egzekwowane od Plan-nowy 1.11, ale `connect-src https:` niczego nie zawęża: adres przekaźnika ustawia użytkownik, więc zawężenie wymaga decyzji. Pełna kopia JSON jest niezaszyfrowana i zawiera kopie robocze (a w budżecie też oryginały) planów klientów — warto to napisać w oknie kopii albo dać opcję „bez obrazów planów”. `npm audit` (dompurify, zod, react-router) — zrobione, patrz „Zależności: poprawki z npm audit”.
- **Dostępność.** `/plany` w `e2e/a11y.spec.ts` (axe WCAG 2.2 AA, wszystkie style, oba schematy, 390 i 1440 px): 40/40.
- **Przy okazji.** `src/lib/shifts/csvShifts.ts`: dosłowny znak BOM w wyrażeniu regularnym (błąd ESLint `no-irregular-whitespace` z 28.10) zamieniony na `\uFEFF`.
- **Testy.** Vitest: `src/lib/plans/security.test.ts` (W1, W2 z bombą 50 000 px i obrotem EXIF, 40 MP, D1 — 10 000 pomieszanych odcinków w < 1,5 s), `yPlans.test.ts` (D2, D3 w odczycie i scalaniu). E2E: `e2e/plans.spec.ts` (10 testów), `e2e/bundle.spec.ts`, `e2e/a11y.spec.ts` („plany”).
- **Commit.** `706708b` (2026-11-01).

## Praca → Dziennik budowy — sensory i media (Faza 3, 2026-11-10)

**Co robi.** Integracja 11 sensorowych API przeglądarki do wpisu: minutnik próby szczelności (DeviceOrientationEvent), skaner kodów QR/kreskowych (BarcodeDetector), rysowanie wymiarów na zdjęciach (Canvas), poziomnica (DeviceOrientation), kontakty z telefonu (Contact Picker), AI streszczanie tekstu (Chrome Built-in), aparat live preview (Camera), NFC odczyt tagów, plus: ostrzeżenie przy zakryceniu bez zdjęć, kopiowanie budowy z szablonu, przypomnienie gwarancji 30 dni przed.

**Gdzie jest.**

- **B3.1 Minutnik próby szczelności (przebudowany 2026-11-11):** `src/components/study/PressureTestTimer.tsx` (okno), `PressureChart.tsx` (wykres SVG odczytów), `PressureRunWatcher.tsx` (alert na koniec czasu, montowany w `StudyView`), integracja w `PressureTestFields.tsx` (przycisk „Minutnik · 12:30” z licznikiem, wykres i linia odczytów po próbie). Model w `pressureTest.ts`: pole `startedAt` (trwająca próba) i `readings` (`at` = sekundy od startu, `bar`), funkcje `startRun`, `addReading`, `finishRun`, `cancelRun`, `elapsedSec`, `remainingSec`, `runEndsAt`, `readingsLine`, `clockLabel`. **Jak działa:** stan próby jest w protokole wpisu (czyli w szkicu na urządzeniu), a licznik liczy z `startedAt`, więc zamknięcie okna i przeładowanie niczego nie gubią. Start: ciśnienie początkowe i czas (przyciski 15/30/60 min); w trakcie: odliczanie, pasek postępu, „Dodaj odczyt”; „Zakończ próbę” pyta o ciśnienie końcowe i wylicza spadek (nie mniej niż 0), czas faktyczny i wynik („szczelna” przy spadku 0 — można poprawić w polach). Ekran nie gaśnie, dopóki próba trwa (`useWakeLock`). **Alert na koniec:** `PressureRunWatcher` (timer + sprawdzenie przy powrocie na kartę) pokazuje toast i powiadomienie systemowe, a po zamknięciu aplikacji koniec zgłasza serwer push (`PushInput.pressure` → pozycja `t:<startedAt>` w `lib/push/schedule.ts`, kategoria „Koniec próby szczelności” do wyłączenia w Ustawieniach; ten sam klucz chroni przed podwójnym powiadomieniem). Zapis nowego wpisu w trakcie próby odkłada próbę na kartę u góry Pracy (krok 1.7); w edycji zapisanego wpisu zapis czeka na wynik albo przerwanie (toast „Próba szczelności trwa”). Odczyty widać na liście wpisów (`journal-test-readings`) i w protokole PDF (linia „Odczyty: …” pod próbą).
- **Odznaczenie etapu w karcie** pokazuje dymek „Etap znów do zrobienia” z „Cofnij”, które oddaje datę wykonania (audyt B18, 2026-12-23).
- **B3.2 Ostrzeżenie przy zakryceniu bez zdjęć:** toast w `SiteStagesPanel.tsx` (`COVER_STAGE_ID`, `coverPhotoCount`, liczba pomieszczeń z `getSitePoints`).
- **B3.3 Miarka (wymiary na zdjęciu):** `src/lib/study/dimensions.ts` (`Dimension`, `cleanDimensions` — współrzędne względne 0–1, opis do 80 znaków, najwyżej 20 na zdjęcie, `dimensionsLine`), pole `dimensions` we wpisie (ref zdjęcia → lista; czyszczone przez `cleanEntryParts` tak jak podpisy, więc tylko zdjęcia ze `images`). UI: `src/components/study/DimensionDrawer.tsx` (okno z płótnem), przycisk linijki na miniaturze w `PhotoStrip.tsx`, stan w `useJournalPhotoEdits.ts` (`openDimensions`, `saveDimensions`; rysunek podmieniający zdjęcie przenosi wymiary na nowy klucz). Dodawanie: przeciągnięcie albo dwa stuknięcia (alternatywa dla przeciągania), stała linia podpowiedzi, bo zmiana wysokości okna między stuknięciami przesuwała płótno. Wymiary są danymi, nie wypalają się w obraz: oryginał zostaje. W protokole PDF trafiają do podpisu zdjęcia („… · wymiary: 35 cm, 120 cm”); na liście wpisów: „Wymiary na zdjęciach: n”.
- **B3.4 Spadek rury (przebudowany 2026-11-11):** `src/components/study/LevelMeter.tsx` + `src/lib/study/slope.ts` (`slopePercent` = tan kąta, `slopeZone` 2–3% = w normie, `smooth` filtr szumu, `slopeLabel`). Okno „Spadek rury”: odczyt z `deviceorientation` (oś „wzdłuż/w poprzek telefonu”), spadek w % na zielono w zakresie 2–3%, kalibracja „Kalibruj na płasko” (odejmowana od pomiaru, klucz `kaczy.level.offset.v1` na urządzeniu), zgoda czujnika z kliknięcia „Włącz czujnik” (iOS i przeglądarki z `requestPermission`), komunikat przy braku czujnika, zastrzeżenie „sprawdzenie, nie pomiar (±0,1–0,2°)”. Model: `level` we wpisie to kąt w stopniach po kalibracji; na liście wpisów i w arkuszu „Spadek 2,1% (1,2°)”. Wcześniej przelicznik był błędny (1° pokazywał ~17%), nie było kalibracji ani wygładzania.
- **B3.5 Skaner kodów (przebudowany 2026-11-11):** `src/lib/barcode.ts` (`scanBarcode` z jednym detektorem i formatami EAN/UPC/Code128/Code39/ITF/QR przeciętymi z tym, co umie przeglądarka, `cleanCode`, `requestCamera`), `src/components/study/BarcodeScanner.tsx` (poprawna pętla skanowania co 250 ms, kamera zwalniana przy zamknięciu, wpis ręczny w oknie zamiast `prompt()`, `autoUse` = kod od razu do `onDetected`). **Przyjęcie do auta:** w „Auto” (`VanDialog.tsx`) przyciski „Skanuj przyjęcie” i „Skanuj do liczenia”; pozycja ma opcjonalne pole `code` (`van.ts`, `findVanItemByCode`, w Yjs razem z pozycją). Znany kod od razu otwiera formularz ilości (przyjęcie albo liczenie); nieznany pyta raz „Co to jest?” (przypisanie do istniejącej pozycji albo nowa pozycja z nazwą i jednostką), następny skan pamięta. Bez natywnego skanera zostaje wpis ręczny kodu. Nie ma zewnętrznej bazy produktów ani biblioteki zxing (decyzja B-5 odłożona: skaner tylko natywny + wpis ręczny).
- **B3.6 Streszczenie AI (eksperyment, przebudowane 2026-11-11):** `src/lib/aiModel.ts` na obecne API przeglądarki — globalny `Summarizer` (Chrome 138+, głównie komputer; wcześniej kod szukał nieistniejącego `navigator.ai`): `hasAISummarizer`, `aiAvailability`, `summarizeText` (wejście do 4000 znaków, model zwalniany po użyciu), `src/components/study/AISummary.tsx`. Pole `summary` we wpisie (do 500 znaków). Pigułka „+ Streszczenie” w arkuszu pojawia się tylko, gdy przeglądarka ma API.
- **B3.7 Kopiowanie budowy z szablonu:** pole `templateSiteId` w `NewSiteDialog`, kopiowanie pól `stages`, `shortages`, `rate`.
- **B3.8 Kontakty z telefonu (uzupełnione 2026-11-11):** `src/lib/study/contact.ts` (`hasContactPicker`, `pickContact` → `{ tel, name? }`; prosi o `name` i `tel`, jeden kontakt; numer i imię czyszczone i przycinane do limitów pól). Przyciski ikony kontaktu (nazwy „Wybierz inwestora / kierownika / hurtownię z kontaktów”, `data-testid="pick-contact-*"`) przy telefonie inwestora, kierownika i hurtowni w „Edytuj dane” karty budowy oraz przy kliencie w „Nowe zlecenie” (`NewSiteDialog`). Numer zawsze trafia do pola; imię uzupełnia tylko PUSTE pole (inwestor, kierownik, klient) — wpisane zostaje. Tylko Chrome na Androidzie (https, po geście); gdzie API nie ma, przycisków nie ma. Testy: `contact.test.ts`, `e2e/site-contact.spec.ts`, `e2e/jobs.spec.ts`.
- **B3.9 Aparat w aplikacji z latarką (przebudowany 2026-11-11):** `src/lib/cameraCapture.ts` (`openCamera` z powodem błędu, `hasTorch`, `setTorch`, `captureFrame`, `stopStream`), `src/components/study/CameraCapture.tsx`. Przycisk „Aparat” w arkuszu wpisu (urządzenia dotykowe) otwiera okno, które po każdym zdjęciu zostaje otwarte (seria do limitu 5 zdjęć wpisu, licznik „Zdjęcia we wpisie: n z 5”, „Gotowe”), ma przycisk „Latarka” (tylko gdy ścieżka wideo zgłasza ograniczenie `torch`; gaśnie z kamerą), przełącznik kamery i wybór punktu budowy („Łazienka · Umywalka”) przed zdjęciem. Zdjęcie ze zrzutu klatki idzie przez `addPhotos` arkusza (`prepareImage`: limit 2 MB, magazyn zdjęć, limit wpisu) — wcześniej omijało obróbkę. Wybrany punkt trafia do szkicu (`point` w `JournalDraft`) i do `addJournalEntry({ point })`, więc zdjęcia widać przy punkcie w panelu punktów karty; arkusz pokazuje „Wpis przypiszę do punktu: …” z „Bez punktu”. Brak zgody / kamery: komunikat wskazujący „Dodaj zdjęcie” (aparat systemowy). Testy: `cameraCapture.test.ts`, `e2e/camera-series.spec.ts` (fałszywa kamera, latarka, axe).
- **B3.10 Przypomnienie gwarancji:** `studyReminders` zwraca `warranty-expiring` gdy ≤30 dni. Model: `warranty` w `JournalEntry` (pole `level`, opcjonalne, liczba w stopniach).
- **B3.11 NFC odczyt tagów (przebudowany 2026-11-11):** `src/lib/nfc.ts` na prawdziwe Web NFC (`window.NDEFReader`, zdarzenie `reading`; wcześniej kod szukał nieistniejącego `navigator.nfc`, więc NFC nigdy się nie włączało, a odczyt obcinał pierwszy znak): `hasNFC`, `tagValue` (rekord tekstowy/adres, a przy pustym tagu numer seryjny), `readNFCTag` (przerywalny, limit 30 s, powody: brak zgody, pusty tag, timeout), `src/components/study/NFCReader.tsx`. Odczytana wartość trafia do pola `barcode` (razem ze skanerem). Pigułka „+ NFC” tylko na urządzeniu dotykowym z Web NFC.
- **Zapis wyników czujników (naprawa 2026-11-11):** `level` (poziomnica), `barcode` (skaner/NFC), `summary` (AI) i `dimensions` przechodzą teraz przez cały tor: formularz → `addJournalEntry` / `updateJournalEntry` (`journalActions.ts`, `entryFields`) → Yjs, edycję (`openJournalEdit`) i szkic (`sanitizeDraft`). Wcześniej akcje ich nie przyjmowały i wyniki ginęły przy „Zapisz wpis”. Na liście wpisów widać je w `JournalItem.tsx` (`journal-sensors`, `journal-summary`). Testy: `journalSensors.test.ts`, `e2e/journal-sensors.spec.ts`.
- **Pigułki narzędzi w arkuszu wpisu (naprawa 2026-11-11):** bloki spadku, kodu, NFC i streszczenia były widoczne dopiero po ustawieniu wartości, której nic nie mogło ustawić — funkcje były nieosiągalne. Teraz „Dodaj do wpisu” ma pigułki „+ Spadek” i „+ NFC” (urządzenie dotykowe z czujnikiem/NFC), „+ Kod” (zawsze, z wpisem ręcznym) i „+ Streszczenie” (gdy jest API); „✓” po ustawieniu. Testy: `e2e/journal-tools.spec.ts`, `e2e/van-scanner.spec.ts`, `src/lib/{barcode,nfc,aiModel}.test.ts`, `src/lib/study/slope.test.ts`.

**Jak działa.**

- **API check & fallback:** każdy sensor ma funkcję `has*()` które vraca bool. UI pojawia się warunkowe, guzik wyłączony na nieobsługiwanych. Obsługa braku permisji (toast).
- **Integracja z arkuszem wpisu:** każdy sensor to własny komponent z `open` / `onOpenChange` / callback (`onSelect`, `onDetected`, `onCapture`, `onSave`). Guziki obok istniejących (Galeria, Nagraj).
- **Modele danych:** wszystkie nowe pola dodane do `JournalDraft` i `JournalEntry`, czyszczenie w `cleanEntryParts`. Pola opcjonalne (`level?`, `barcode?`, `summary?`, `dimensions?`), puste wartości nie idą do wpisu.
- **Wake Lock (B3.1):** `useWakeLock(open && running)` — ekran zostaje włączony tylko, gdy okno minutnika jest otwarte i próba trwa; po zamknięciu okna system może wygasić ekran (próba i licznik zostają).
- **View Transitions (B2.7, integracja z B3):** nowe zmiany mniej rysuja, co nie wymaga nowych transicji.

**Ograniczenia i pułapki.**

- **B3.1:** Powiadomienie po zamknięciu aplikacji działa tylko, gdy serwer push jest wdrożony i włączone są powiadomienia (dziś lokalnie); bez niego alert pokaże się przy powrocie do aplikacji. Harmonogram push aktualizuje się, gdy aplikacja się chowa, więc próba rozpoczęta i od razu zamknięta jest wysyłana dopiero przy chowaniu. Minutnik śledzi próbę ze szkicu nowego wpisu; edytowany istniejący wpis dostaje alert tylko przy otwartej karcie. Jedna próba naraz (jeden szkic). Odczyty wpisujesz ręcznie z manometru — zdjęcia manometru (z planu) nie ma.
- **B3.3:** Wymiar nie ma edycji — usuwa się go i dodaje od nowa. Płótno skaluje się do okna (zdjęcie ≤ 1600 px po dłuższym boku w podglądzie). Brak obsługi samej klawiatury (wymiar wymaga wskazania punktów na zdjęciu). W PDF wymiary są w podpisie zdjęcia, nie narysowane na obrazie.
- **B3.4:** Czujnik orientacji różni się między telefonami i bywa zaszumiony; wynik to sprawdzenie, nie pomiar. Oś „wzdłuż telefonu” zakłada telefon długim bokiem wzdłuż rury, ekranem do góry. Na komputerze okno mówi o braku czujnika. Spadki z wpisów (pole `level`) trafiają do protokołu odbioru: sekcja „Spadki rur (pomiar orientacyjny z telefonu)” w PDF i w tekście protokołu (`HandoverSlope` w `handover.ts`, „Spadek 2,1% (1,2°) — opis wpisu”) z zastrzeżeniem, że czujnik nie zastępuje poziomicy; bez pomiarów sekcji nie ma.
- **B3.5 i B3.11:** BarcodeDetector i Web NFC działają w Chrome na Androidzie; Safari iOS ich nie ma — zostaje wpis ręczny kodu. Kody pozycji w aucie są w dokumencie Yjs (synchronizują się), ale NFC zapisuje się tylko w polu kodu wpisu.
- **B3.6:** Model może nie być zainstalowany albo wymagać pobrania; język polski nie jest oficjalnie wspierany przez wbudowany model, więc streszczenie bywa słabe — zawsze do edycji, nigdy automatycznie. Bez API pigułki nie ma.
- **B3.8:** Contact Picker działa tylko w Chrome na Androidzie; na komputerze i iPhonie przycisków nie ma (wpis ręczny). Kontakt bez numeru jest ignorowany (cicho). Pierwszy numer kontaktu wygrywa — bez wyboru, gdy kontakt ma kilka.
- **B3.9:** Latarka zależy od telefonu i przeglądarki (głównie Chrome na Androidzie; iOS jej w `getUserMedia` nie daje, więc przycisku nie ma). Zrzut klatki ma rozdzielczość podglądu (do ok. 1920×1440), nie pełną rozdzielczość aparatu systemowego. Jeden punkt na cały wpis (nie na zdjęcie); przy edycji istniejącego wpisu punkt się nie zmienia. Camera API nie gwarantuje

**Testy.**

- **E2E:** formalne testy brak (API sensorowe trudne do testowania w Playwright). Testują się w `e2e/a11y.spec.ts` jeśli są elementy UI (przycisk, tekst).
- **Unit:** `src/lib/cameraCapture.ts`, `src/lib/barcode.ts`, `src/lib/nfc.ts`, `src/lib/study/dimensions.ts` mają czyszczenie i helpery; testy: `cameraCapture.test.ts`, `barcode.test.ts`, `nfc.test.ts`, `aiModel.test.ts`, `slope.test.ts`, `dimensions.test.ts` (API przeglądarki są atrapami).
- **Typu:** `npx tsc --noEmit` przechodzi (wszystkie typy w `dimensions.ts`, `nfc.ts`, itp.).

**Commit.** B3.1–B3.11 zacommitowane w serii:
- `9cd58d78` (B3.1 model + B3.7)
- `4207277d` (B3.10)
- `6cb5f691` (B3.1 timer)
- `75584ca6` (B3.3 model; UI przepisane 2026-11-11)
- `634dad32` (B3.8)
- `8f786ee4` (B3.4)
- `9558183d` (B3.5)
- `3002d32e` (B3.6)
- `d5cc487a` (B3.9)
- `e8cd438e` (B3.11)
- `1043f12d` (B3.3 UI)

**Kod w paczce:** +11 API przeglądarki, ~1500 linii kodu komponenty + helpery, 0 zależności nowych (Web API, nie npm).

## Praca → Dziennik budowy — pieniądze i papiery (Faza 4, 2026-11-10)

**Co robi.** Finanse budowy: cennik robocizny do fuch, przypomnienia o należności, kilometrówka z zestawieniem, odcisk dokumentu (SHA-256), zestawienie miesiąca godzin/punktów/fuch/wpłat.

**Stan integracji (2026-11-11).** Podpięte w UI: B4.1 (cennik i numer konta w Ustawienia → Ogólne → Praca, `GeneralSettings.tsx`, `PricingManager`, `bankAccountStore` w `companyPrefs.ts`) i B4.2 (przyciski SMS/WhatsApp w „Należnościach” karty budowy, `SiteBillingDues.tsx`; kwota to „Zostało do zapłaty” z rozliczenia, telefon z pola „Telefon inwestora”, czekanie liczone od ostatniej wpłaty albo założenia karty; bez telefonu lub przy saldzie ≤ 0 przycisków nie ma). B4.3 kilometrówka podpięta (okno „Kilometrówka” w Dzienniku, patrz niżej). B4.5 zestawienie miesiąca podpięte w podsumowaniu Grafiku. B4.4 odcisk podpięty w protokole odbioru (stopka PDF, zapis na telefonie, sprawdzanie w Ustawieniach). Wszystkie punkty Fazy 4 są podpięte. Cennik (B4.1) zasila wyceny fuch (patrz niżej).

**Gdzie jest.**

- **B4.1 Cennik robocizny:** `src/lib/pricing.ts` (model `PricingItem`, `cleanPricing`, `addPricingItem`, `removePricingItem`; limity: 100 pozycji, nazwa 80 znaków, cena do 10 mln, ujemne i nieskończone odpadają). `src/components/settings/PricingManager.tsx` (Ustawienia → Ogólne → Praca). Store w `companyPrefs.ts`: `pricingStore`, `usePricing()` (klucz `kaczy.study.pricing.v1`). **Użycie w wycenie fuchy:** w formularzu „Nowa pozycja wyceny” (`SiteJobPanel.tsx`), przy rodzaju „Robocizna”, rząd przycisków „Z cennika” (`data-testid="job-pricing"`); stuknięcie wypełnia nazwę i cenę (ilość 1, jednostka domyślna), a ilość i cenę można poprawić przed „Dodaj”. Przy „Materiał” przyciski znikają; przy pustym cenniku jest podpowiedź, gdzie go dodać.
- **B4.2 Przypomnienie o należności:** `src/lib/study/paymentReminder.ts` (model `PaymentReminder`, `daysWaiting()`, `formatPaymentMessage()`, linki `generateSMSLink()`, `generateWhatsAppLink()`). `src/components/study/PaymentReminderButton.tsx` (przyciski SMS/WhatsApp do wysłania wiadomości).
  - Numer w linkach SMS i WhatsApp czyści `normalizePhone` (`boss.ts`): polski numer dostaje 48. Przy złym numerze przypomnienia w rozliczeniu nie ma, a link nie ma odbiorcy.
- **B4.3 Kilometrówka (okno w Dzienniku, przycisk „Kilometrówka” obok „Zakończ dzień”):** `src/components/study/MileageDialog.tsx` (ładowane leniwie z `StudyJournal.tsx`). Logika: `src/lib/study/mileage.ts` (`MileageEntry`, `cleanMileage`, `monthEntries`, `mileageTotals`, `suggestMileage`, `exportMileageCSV`); magazyn `mileageStore` / `addMileageEntry` / `removeMileageEntry` w `companyPrefs.ts` (klucz `kaczy.study.mileage.v1`). Stawka domyślna 0,65 zł/km, zapamiętywana z ostatniego przejazdu.
- **B4.4 Odcisk dokumentu (protokół odbioru):** `src/lib/study/documentFingerprint.ts` (SHA-256 z Web Crypto: `computeDocumentHash`, `generateDocumentFingerprint`, `fingerprintCode`, `normalizeFingerprintInput`), `src/lib/study/fingerprintStore.ts` (zapis wystawionych odcisków na urządzeniu, `registerFingerprint`, `lookupFingerprint`), `src/components/settings/FingerprintCheck.tsx` (Ustawienia → Ogólne → Praca → „Sprawdź odcisk protokołu”). Generowanie PDF w `useSiteCardActions.ts` liczy skrót z `JSON.stringify({ v: 1, company, handover })` (treść protokołu razem z kluczami zdjęć = SHA-256 ich bajtów i datą podpisu), wpisuje kod w stopkę każdej strony (`PdfWriter.finish(footer)`, „Odcisk dokumentu: 3F2A-91C0-…”, 24 znaki hex = 96 bitów) i zapisuje pełny skrót w `kaczy.study.fingerprints.v1` (ostatnie 300).
- **B4.5 Zestawienie miesiąca (blok „Z budów” w podsumowaniu Grafiku, `ShiftSummary` → `src/components/study/SiteMonthEarnings.tsx`):** dodane „Wpłaty w miesiącu” (suma i lista wpłat z rozliczeń budów i zapisanych przy fakturach z rozliczenia, których `day` wypada w oglądanym miesiącu; `monthPayments`; bez fuch) i przycisk „Pobierz zestawienie (CSV)” → `Zestawienie RRRR-MM.csv`. Model i eksport: `src/lib/study/monthlySummary.ts` (`createMonthlySummary`, `exportMonthlySummaryCSV`; BOM, średnik, przecinek dziesiętny, CRLF, `cell()`). Zarobek liczy ta sama `monthSiteEarnings` co reszta bloku, więc ekran i CSV się zgadzają. Usunięto atrapy `MonthlyView` i `summaryForDisplay` — rozdział „Dla szefa” / „Moje” istnieje od H3.6 (fuchy to osobna linia „Moje zlecenia”), a CSV jest osobistym zestawieniem, więc zawiera też zlecenia własne.

**Jak działa.**

- **Cennik (B4.1):** pozycje przypisane do typu punktu (H-4, E-4, itd). Wycena fuchy: stuknij pozycję z cennika, popraw ilość, „Dodaj”. Pole „typ punktu” w cenniku służy dziś tylko do opisu (wycena pokazuje wszystkie pozycje).
- **Należności (B4.2):** model z datą, kwotą, statusem wysłania. Helper liczy dni czekania. SMS/WhatsApp z linkami (`sms:`, `https://wa.me/`).
- **Kilometrówka (B4.3):** wybierasz dzień, budowy po kolei (numerowane przystanki) i kilometry z licznika; gdy co najmniej dwie budowy mają zapisaną lokalizację, okno podpowiada dystans (haversine w linii prostej × 1,3) z przyciskiem „Wpisz”. Lista przejazdów wybranego miesiąca z „Cofnij” po usunięciu i sumą „km · zł”. CSV w formacie jak reszta eksportów (BOM, średnik, przecinek dziesiętny, CRLF; kolumna „Trasa” z nazwami budów, `cell()` chroni przed formułami).
- **Odcisk (B4.4):** SHA-256 na zawartości dokumentu. To suma kontrolna wykrywająca przypadkowe zmiany; NIE uwierzytelnia dokumentu (kto zmieni PDF, przeliczy skrót). Bez `crypto.subtle` funkcje odmawiają (`computeDocumentHash` rzuca, `verifyDocumentFingerprint` zwraca `false`).
- **Zestawienie (B4.5):** zarobek z budów (punkty, etapy, ryczałt) i zapłacone zlecenia własne w oglądanym miesiącu plus wpłaty z tego miesiąca. Bez „salda miesiąca” — wpłata często dotyczy pracy z wcześniejszego miesiąca; prawdziwe saldo to „Zostało do zapłaty” per budowa. Godziny zostają w zarobku Grafiku (nie powielamy ich w CSV).

**Ograniczenia i pułapki.**

- **B4.1:** (stan sprzed 2026-11-13; od planu wycen i klientów, Etap 4.1, cennik jest w Yjs, synchronizuje się i wchodzi do kopii — patrz „Cenniki w synchronizacji”) Pozycje były na urządzeniu (`localStorage`), nie synchronizowały się między telefonami i nie wchodziły do kopii zapasowej. Cena z cennika jest kopiowana do pozycji wyceny — późniejsza zmiana cennika nie zmienia istniejących wycen.
- **B4.2:** SMS/WhatsApp to linki — nie wysyłamy sami. Użytkownik zatwierdza wiadomość przed wysłaniem.
- **B4.3:** Dystans w linii prostej × 1,3 to przybliżenie (wcześniej liczony jak na płaskiej mapie bez cos(szerokości) i zawyżał wschód–zachód ~1,6 razy; teraz haversine z `geo.ts`). Wpis z licznika jest zawsze dokładny. Przejazdy są tylko na tym urządzeniu (nie synchronizują się i nie wchodzą do kopii zapasowej). Limity: 2000 przejazdów, 3000 km i 20 zł/km na wpis, 20 przystanków. Trasa nie obejmuje dojazdu z domu — liczy się tylko między budowami.
- **B4.4:** SHA-256 bez klucza to suma kontrolna, nie podpis kwalifikowany. Ochrona działa tylko przez porównanie z zapisem wystawcy, który jest na jednym telefonie (nie synchronizuje się, znika z danymi przeglądarki). Odcisk dotyczy tylko protokołu odbioru; wycena, rozliczenie i raport go nie mają. Data w protokole („Data protokołu”) zmienia się codziennie, więc ten sam stan danych w innym dniu ma inny kod.
- **B4.5:** CSV nie zawiera godzin z Grafiku (są w jego własnym zarobku) ani materiału. Wpłaty liczą się według dnia wpisanego w rozliczeniu budowy. CSV zawiera zlecenia własne — nie wysyłać go szefowi zamiast raportu „Dla szefa”.

**Testy.**

- **Unit:** `mileage.test.ts` (odległość, CSV, czyszczenie magazynu, sumy), `monthlySummary.test.ts`, `documentFingerprint.test.ts`.
- **Unit:** `fingerprintStore.test.ts`, `documentFingerprint.test.ts` (wektor referencyjny SHA-256), `pdfBuilders.test.ts` (treść PDF). **E2E:** `e2e/handover-pdf.spec.ts` (odcisk zapisany i sprawdzany w Ustawieniach), `e2e/jobs.spec.ts` (wycena z cennika), `src/lib/pricing.test.ts`, `e2e/site-billing.spec.ts` (miesiąc razem: wpłaty i CSV zestawienia), `e2e/mileage.spec.ts` (podpowiedź z lokalizacji, zapis, CSV, „Cofnij”, axe, telefon 390 px). `e2e/payment-reminder.spec.ts` (przyciski przypomnienia pojawiają się dopiero z telefonem i kwotą; konto i cennik w Ustawieniach zostają po odświeżeniu). Linki: `paymentReminder.test.ts` (numer czyszczony do cyfr i opcjonalnego „+”).
- **Typu:** `npx tsc --noEmit` przechodzi (wszystkie typy).

**Commit.** B4.1–B4.5 zacommitowane:
- `3b40ee4a` (B4.1 Cennik)
- `0a2e68d7` (B4.2–B4.5 Należności, kilometrówka, odcisk, zestawienie)

**Kod w paczce:** +5 helperów do finansów, ~600 linii kodu, 0 nowych zależności (Web Crypto API natywnie).

## Praca → Dziennik budowy — technologia pod spodem (Faza 5, START 2026-11-10)

**Plan (do realizacji następnie):**
- **B5.1** — Wirtualizacja osi dziennika (TanStack React Virtual) — gdy oś > 3000 wpisów lub INP > 200ms
- **B5.2** — Kompresja `.budowa` (CompressionStream gzip) — v2 format + backward compat v1 (START: helper + testy)
- **B5.3** — `<Activity>` React 19.2 dla zakładek Pracy — state zachowany bez `forceMount`
- **B5.4** — React Compiler 1.0 — próba na osobnej gałęzi, budżet ≤ 2 KB + INP ≥ 15%
- **B5.5** — OPFS (Origin Private File System) — tylko jeśli B0.4 pokaże problemy z > 1000 zdjęć
- **B5.6** — Indeks wyszukiwania w Workerze — razem z Cyklem 3.2 `docs-zrobione/Plan-nowy.md`

**Kod w paczce (B5.2):** ~300 linii, 0 nowych zależności (Web Compression API natywnie). **Stan (2026-11-11): podpięte.** `exportSitePackage` (`sitePackageIo.ts`) kompresuje paczkę **tylko gdy JSON ma > 1 MB** (`COMPRESS_MIN_BYTES`, czyli praktycznie paczki ze zdjęciami) i gdy przeglądarka ma `CompressionStream`; mniejsze zostają zwykłym JSON-em, który czyta każda wersja aplikacji (starsza nie zna formatu v2 — pomocnik na starej wersji nie wczyta dużej paczki). `readSitePackageFile` zawsze przechodzi przez `decompressBudowa` (v1 JSON i v2 `BDW`) i dopiero potem `parseSitePackage`. Po przeglądzie bezpieczeństwa: limit rozpakowania (`DECOMPRESSED_MAX_BYTES` = 1,4 × `SITE_PACKAGE_MAX_BYTES`, liczony w strumieniu), zgodność rozmiaru z nagłówkiem (kłamiący nagłówek = odrzucenie), długość metadanych przez `DataView` (wcześniej `Uint16Array` na nieparzystym offsecie rzucał i każdy plik v2 był odrzucany), sprawdzenie granic i wersji. Testy: `budowaCompression.test.ts`, `sitePackageRead.test.ts` (z natywnym `Blob`/`File`, bo jsdom nie ma `Blob.stream`), `e2e/site-package.spec.ts` (plik v2 zbudowany w Node wczytuje się w przeglądarce; bomba gzip odrzucona).

---

## Faza 5 planu Pracy: technologia pod spodem (2026-11-11)

- **Pomiar bez telefonu:** `scripts/measure-praca.mjs` (Pixel 7 w Chromium, dławienie CPU ×4, 3000 wpisów, 5 sesji, czas liczony w stronie) i `scripts/profile-praca.mjs` (profil CPU akcji); opis i wyniki w `docs/PERFORMANCE.md`.
- **B5.3 `<Activity>` dla zakładek Pracy (zrobione):** `StudyView.tsx` — Budowa, Dziennik i Nauka zostają zamontowane (`forceMount` Radix) w `<Activity mode={...}>` React 19: ukryta zakładka zachowuje stan i przewinięcie, a jej efekty stoją. Powrót na Dziennik 570 → 203 ms, z Nauki 619 → 192 ms, reakcja na stuknięcie p75 592 → 216 ms, pamięć 39 → 32 MB (emulowany Pixel 7, CPU ×4, 3000 wpisów). Plany nadal ładują się leniwie i odmontowują. Test: e2e Pracy (477 testów chromium), `workday.spec.ts` na iPhonie 14/Pixelu 7.
- **B5.1 (wirtualizacja osi): odrzucone po pomiarze** — oś ma 120 wpisów w DOM i `content-visibility` per dzień.
- **Typecheck:** `npx tsc --noEmit` w katalogu głównym niczego nie sprawdza (projekt używa `tsconfig.app.json`); właściwa komenda to `npm run typecheck`. Poprawione błędy typów w `mileage.test.ts`.
- **B5.6 wyszukiwanie w Workerze (zrobione):** indeks MiniSearch buduje i przeszukuje Worker (`src/workers/search.worker.ts` (wspólny z wyszukiwaniem notatek), handlery `workSearchHandlers.ts`, klient `workSearch.ts` z `searchWorkKeys`; wspólny rdzeń `src/lib/study/workSearchCore.ts`). `useWorkSearch` (`workSearch.ts` w `lib/study`) liczy dokumenty w wątku, a klucze trafień dostaje z Workera; bez Workera (jsdom) lub przy błędzie liczy w wątku. Indeks budowany raz na zestaw dokumentów, Worker zwalniany po 60 s bezczynności. Pierwsze zapytanie w palecie 445 → 229 ms (emulowany Pixel 7, CPU ×4, 3000 wpisów). Ograniczenie: do czasu odpowiedzi Workera zostają poprzednie trafienia. Testy: `src/workers/workSearch.test.ts`, `src/lib/study/workSearch.test.ts`. Próg precache w `e2e/bundle.spec.ts` podniesiony 4,2 → 4,25 MiB (+19 KB na Worker) (decyzja właściciela 2026-11-11).
- **B5.4 (React Compiler) i B5.5 (OPFS):** bez zmian — B5.5 odłożone (decyzja B-7), B5.4 pozostaje eksperymentem na `wip/d2-react-compiler`.
- **Karta budowy:** sekcje (`SiteCardDialog.tsx`) w `<Activity>` — ukryte renderują się z niskim priorytetem, stan zostaje (`forceMount`). Otwarcie 503 → 463 ms (emulacja, CPU ×4); cel 300 ms niespełniony — reszta to ~230 ms skryptu i ~230 ms przeliczania stylów przy ~2000 węzłów karty (profil `scripts/profile-praca.mjs karta`; wyłączenie tła nic nie dało). Dalsze cięcie wymaga zmniejszenia samej karty (np. leniwe panele „Papiery”).
- **B5.4 (React Compiler): odrzucone po próbie** — wywraca Dziennik, build +40%, precache +86 KB; szczegóły w `docs/PERFORMANCE.md`. Konfiguracja bez zmian (SWC).
- **B5.5 zdjęcia — miniatura obok oryginału (zrobione); OPFS nie jest potrzebny:** pomiar `scripts/measure-photos.mjs` (IndexedDB, CPU ×4): 1200 zdjęć po 400 KB — zapis 4,5 s, siatka 60 miniatur 147 ms, bez błędów quoty (470 MB z ok. 3,5 GB); 300 niezmniejszonych zdjęć po 3 MB — siatka 60 zdjęć 979 ms. Próg z B-7 (>300 ms) przekroczony tylko dla pełnych oryginałów, a tu OPFS nic nie zmienia (nadal czytałby pełne pliki). Dlatego zrobiony został drugi krok z B-7: `imageStore.acquireThumbUrl`/`releaseThumbUrl` (`src/lib/imageStore.ts`) — miniatura 256 px (`src/lib/imageThumb.ts`) tworzona leniwie przy pierwszym wyświetleniu i zapisywana w osobnej bazie `kaczy-images-v1-thumbs` (dane pochodne, bez kopii i synchronizacji; `false` = obraz za mały albo się nie da, wtedy oryginał). GC kasuje miniaturę razem z oryginałem. `useImageUrl(ref, thumb)` i `<NoteImage thumb>` użyte w `JournalItem`, `PhotoStrip`, `SitePointsPanel`; lightbox (`PhotoGallery`) i raporty nadal pełne. Oryginały i ich klucze (SHA-256) bez zmian, więc brak migracji i ryzyka utraty danych. Testy: `src/lib/imageStore.test.ts`, `e2e/photo-thumb.spec.ts`. Ograniczenie: miniatura powstaje w głównym wątku (canvas), raz na zdjęcie.

## Faktury KSeF, Etap 1 — rdzeń (2026-11-11)

- **Co robi:** generuje XML faktury VAT w schemacie FA(3) (KSeF) z listy pozycji. Na razie sam rdzeń bez interfejsu: model faktury, obliczenia w groszach, walidacja, generator XML i skrypt kontroli względem oficjalnego XSD. Decyzja i zakres: ADR-6 w `docs/adr.md` (czynny podatnik VAT, zwykła faktura dla klienta krajowego, stawki 23/8/5/0 krajowe, ceny netto albo brutto; bez wysyłki, odwrotnego obciążenia, zaliczek i korekt). Rozpoznanie: `docs/ksef-integracja-2026-11-11.md`.
- **Gdzie:** `src/lib/ksef/` — `nip.ts` (suma kontrolna NIP), `xml.ts` (escapowanie i usuwanie znaków niedozwolonych w XML 1.0), `invoice.ts` (typy, `computeInvoice`, `validateInvoice`), `fa3.ts` (`buildFa3Xml`, `invoiceFileName`); `scripts/ksef/ValidateFa3.java` (kontrola XML względem XSD MF).
- **Jak działa:** kwoty to grosze (liczby całkowite), ilości w tysięcznych. Ceny brutto: suma brutto pozostaje dokładnie taka, jak w wycenie, a VAT = brutto − netto liczone raz na stawkę; ceny netto: VAT liczony raz na stawkę od sumy netto. Konsument bez NIP dostaje `BrakID`. XML składany jest z typowanych struktur, każda wartość od użytkownika przechodzi przez `escapeXml`.
- **Ograniczenia:** brak wysyłki do KSeF (API nie ma CORS, wymaga serwera-pośrednika — Etap 2), korekty i kody QR opisane niżej. Skrypt walidacji przycina `maxOccurs` w kopii XSD (parser JDK nie buduje modelu z limitem 50 000), więc nie sprawdza górnych limitów liczności.
- **Testy:** `src/lib/ksef/ksef.test.ts` (NIP, escapowanie i próby wstrzyknięcia, zaokrąglenia, walidacja, struktura XML); ręcznie: 3 przykładowe faktury przeszły `ValidateFa3.java` względem `crd.gov.pl/wzor/2025/06/25/13775/schemat.xsd`.

## Faktury KSeF, Etap 1 — zapis, numeracja, kopia (2026-11-11)

- **Co robi:** wystawiona faktura zapisuje się jako niezmienny rekord (numer, dane faktury, zapisany XML FA(3) i jego SHA-256) w dokumencie Yjs; numer nadaje seria tego telefonu.
- **Gdzie:** `src/lib/ksef/numbering.ts` (`nextInvoiceNumber`, `findDuplicateNumbers`, `findGaps`), `yInvoices.ts` (mapa `studyInvoices`; `cleanRecord` to tylko kontrola struktury i nigdy nie rzuca, reguły `validateInvoice` działają w `add`; `damaged()` zwraca nieczytelne rekordy, `numbers()` numery ze wszystkich kluczy — licznik numeracji nie nada ponownie numeru ukrytej faktury; `add` odmawia zajętego numeru), `invoicesStore.ts` (`issueInvoice`, `useInvoices`), `sellerPrefs.ts` (dane sprzedawcy i seria). Kopia pełna niesie sekcję `invoices` (scalanie bez nadpisywania) i dane sprzedawcy; seria `kaczy.ksef.series.v1` zostaje poza kopią.
- **Jak działa:** numer to `FV/{seria}/{rok}/{kolejny}` — kolejny wynika z faktur już zapisanych (największy numer serii w roku + 1), więc przeżywa przywrócenie kopii; telefony z różnymi seriami nie kolidują, a ta sama seria na dwóch telefonach da duplikat, który wykrywa `findDuplicateNumbers`. Rekord nie jest edytowany ani nadpisywany (`add` odmawia istniejącego id, kopia dokłada tylko brakujące); `verifyRecord` wykrywa zmianę XML po wystawieniu. Niepoprawna faktura nie zużywa numeru.
- **Ograniczenia:** brak interfejsu (okno wystawiania, lista, PDF) — następny krok; brak wysyłki do KSeF (Etap 2). Faktury w kopii pełnej są jawne jak reszta kopii JSON.
- **Testy:** `src/lib/ksef/invoices.test.ts`, `fullBackup.test.ts`.

## Faktury KSeF, Etap 1 — okno wystawiania (2026-11-11)

- **Co robi:** przy zleceniu własnym ze statusem „Zrobione” albo „Zapłacone” (i z pozycjami wyceny) pojawia się przycisk „Faktura”. Otwiera okno: dane sprzedawcy (zapamiętywane), pytanie, czy sprzedawca jest czynnym podatnikiem VAT, nabywca (domyślnie klient z kartoteki albo inwestor z karty, nigdy nazwa budowy; NIP puste = konsument), numer konta przy przelewie, ceny netto albo brutto, stawka VAT (23/8/5/0%), forma i termin płatności, data wykonania. Pozycje i kwoty pochodzą z wyceny (cena dla klienta z marżą przy materiale). „Wystaw fakturę” waliduje dane, nadaje numer z serii telefonu, zapisuje niezmienny rekord i daje plik XML FA(3) do pobrania; lista „Wystawione” ma pobranie XML, „Sprawdź” (zgodność skrótu SHA-256) i znacznik powtórzonego numeru.
- **Zwolniony z VAT (2.1, 2026-12-26):** wybór zapisuje się przy danych sprzedawcy (`SellerPrefs.vat` w `sellerPrefs.ts`, na urządzeniu i w kopii). Bez zaznaczenia faktura nie powstanie. Pole nie wchodzi do rekordu faktury ani XML.
- **Stawka „zw” (2.1, 2026-12-26):** zwolniony dostaje fakturę z samą stawką „zw”, bez wyboru stawek i trybu cen, z polem „Podstawa zwolnienia z VAT” (domyślnie `DEFAULT_EXEMPTION` = art. 113 ust. 1 ustawy o VAT; wpisana zostaje w `SellerPrefs.exemption`). Model: `INVOICE_RATES` (= `VAT_RATES` i „zw”), `Invoice.exemption`, `hasExempt`, `rateText` w `invoice.ts`; `VAT_RATES` zostaje listą do wyboru dla czynnego podatnika. XML (`fa3.ts`, `annotations`): `P_13_7`, `P_12` = `zw`, `P_19` = 1 i `P_19A` z podstawą. PDF ma tytuł „Faktura”, jedną sumę i podstawę zwolnienia. Korekta przejmuje podstawę z oryginału, a stawki „zw” nie da się w niej zmienić. Gdy wycena dolicza VAT, okno ostrzega, że faktura będzie na mniejszą kwotę. Starsza wersja aplikacji na drugim telefonie pokaże fakturę „zw” jako nieczytelną, ale jej nie skasuje i uwzględni jej numer. Zgodność XML sprawdzona `scripts/ksef/ValidateFa3.java` (zwykła, mieszana, korekta, anulowanie). Testy: `ksef.test.ts`, `fa3.prop.test.ts`, `invoices.test.ts`, `invoicePdf.test.ts`, `e2e/invoice.spec.ts`.
- **„Sprawdź przed wystawieniem” (2.2, 2026-12-26):** `invoiceGaps` (`invoice.ts`) wylicza braki, które nie blokują, ale zostałyby na niezmiennej fakturze: adres nabywcy, kod i miejscowość sprzedawcy, konto przy przelewie. „Wróć i uzupełnij” stawia kursor w pierwszym pustym polu. Osobno od `validateInvoice`, bo ta działa też przy zapisie i korektach starszych faktur. Numer konta wpisany w oknie zapisuje się jako konto firmy (`bankAccountStore`).
- **Podzielona płatność (2.8, 2026-12-26):** gdy nabywca ma NIP, na fakturze jest VAT, a brutto przekracza 15 000 zł (`splitPaymentApplies` w `invoice.ts`), okno pokazuje pole „Mechanizm podzielonej płatności”. Aplikacja nie zaznacza go sama, bo nie wie, czy usługa jest w załączniku nr 15 do ustawy o VAT. Bez zaznaczenia `invoiceGaps` pyta przed wystawieniem. Zaznaczone zapisuje `Invoice.splitPayment`, w XML daje `P_18A` = 1, a na PDF wiersz „Mechanizm podzielonej płatności”; korekta przejmuje je z oryginału. Starsza wersja aplikacji pokaże fakturę bez dopisku, ale zapisany XML zostaje bez zmian. Testy: `invoiceGaps.test.ts`, `e2e/invoice.spec.ts` („2.8”).
- **NIP i ilości (2.10, 2026-12-26):** `isValidNip` odrzuca same zera, a ilość na PDF ma przecinek („1,5 h”).
- **Gdzie:** `src/components/study/InvoiceDialog.tsx` (`linesFromJob`), przycisk w `SiteJobPanel.tsx` (`data-testid="job-invoice"`); logika w `src/lib/ksef/`.
- **Ograniczenia:** aplikacja niczego nie wysyła do KSeF — XML trzeba wgrać ręcznie lub przekazać księgowej (wysyłka to Etap 2, wymaga serwera). Stawka VAT jest ustawiana ogólnie dla faktury i może być zmieniona osobno dla każdej pozycji (zmiana stawki ogólnej zeruje wyjątki). Domyślnie ceny są traktowane jako brutto, stawka 23% — do zmiany w oknie przed wystawieniem. Seria numeracji domyślnie „A”; drugi telefon powinien dostać inną (ustawienie serii nie ma jeszcze pola w Ustawieniach).
- **Testy:** `e2e/invoice.spec.ts` (wystawienie, brak danych sprzedawcy, pobranie XML, kolejny numer, odświeżenie, axe, brak przycisku przy nowym zleceniu), `src/lib/ksef/*.test.ts`.

## Faktury KSeF, Etap 1 — PDF z kodem QR i seria numeracji (2026-11-11)

- **Co robi:** lista „Wystawione” w oknie faktury ma też „PDF”: wizualizacja faktury (sprzedawca, nabywca, pozycje, podsumowanie per stawka, płatność) z KODEM I KSeF i podpisem „OFFLINE” oraz skrótem SHA-256 pliku XML. Ustawienia → Ogólne → Praca → „Faktury (KSeF): seria numeracji” pozwalają zmienić serię tego telefonu (do 6 znaków, wielkie litery i cyfry).
- **Gdzie:** `src/lib/ksef/invoicePdf.ts` (`buildInvoicePdf`, ładowany leniwie), `qr.ts` (`invoiceQrUrl`, `hexToBase64Url`, `qrPngDataUrl` — QR z `qrcode.react` renderowany poza ekranem), `GeneralSettings.tsx` (pole serii).
- **Stan KSeF na PDF (2.3, 2026-12-26):** nabywca z NIP i bez numeru KSeF — napis „Niewysłana do KSeF” pod numerem i pytanie przed zrobieniem PDF (`InvoiceItem.tsx`); oznaczona jako wgrana — „Wgrana do KSeF, numer KSeF w potwierdzeniu”. Konsument bez KSeF nie ma kodu QR, skrótu ani zdań o XML. Testy: `invoicePdf.test.ts`, `e2e/invoice.spec.ts`.
- **Wpłaty na PDF:** `buildInvoicePdf(r, ksefNumber, balance)` przy wpłatach pokazuje „Razem brutto”, „Wpłacono” i „Pozostało do zapłaty” z tego samego salda co lista (`invoiceBalances`), a po korekcie także „Razem brutto po korektach”. Bez wpłat, dla korekt i przy zleceniu „Zapłacone” z niepełnymi wpłatami jest samo „Razem do zapłaty”. PDF w paczce dla księgowej nie dostaje salda.
- **Jak działa:** adres kodu to `https://qr.ksef.mf.gov.pl/invoice/{NIP}/{DD-MM-RRRR z P_1}/{SHA-256 XML w Base64URL}` (środowisko produkcyjne). Bez canvasa (testy) PDF powstaje bez kodu.
- **Ograniczenia:** podpis pod kodem to zawsze „OFFLINE” — aplikacja nie zna numeru KSeF, bo niczego nie wysyła (Etap 2). PDF jest kopią dla klienta; obowiązuje plik XML.
- **Testy:** `src/lib/ksef/invoicePdf.test.ts` (wektor Base64URL, adres kodu, treść PDF z atrapą jsPDF), `e2e/invoice.spec.ts` (pobranie PDF), `e2e/a11y.spec.ts`, `e2e/settings-links.spec.ts`.

## Faktury KSeF — korekty (2026-11-12)

- **Co robi:** przy każdej wystawionej fakturze na liście „Wystawione” jest przycisk „Koryguj”. Okno korekty pokazuje pozycje faktury (ilość, cena, stawka VAT, usunięcie pozycji), przyczynę, skutek w ewidencji VAT (w dacie faktury pierwotnej albo w dacie korekty) i opcjonalny numer KSeF korygowanej. Wystawia nową fakturę korygującą z różnicą „po − przed” (może być ujemna); pusta lista pozycji anuluje całość. Oryginał się nie zmienia. PDF i XML pokazują stan przed i po.
- **Gdzie:** `src/components/study/CorrectionDialog.tsx`, przycisk w `InvoiceDialog.tsx`; logika w `src/lib/ksef/`: `invoice.ts` (`InvoiceCorrection`, `computeLines`, `computeInvoice` zwraca różnice dla korekty, `validateInvoice`), `fa3.ts` (`RodzajFaktury` KOR, `DaneFaKorygowanej`, wiersze `StanPrzed`), `invoicesStore.ts` (`issueCorrection`), `numbering.ts` (przedrostek `FK`), `yInvoices.ts` (`cleanRecord` sprawdza kształt `correction`), `invoicePdf.ts`.
- **Jak działa:** korekta to zwykły rekord w `studyInvoices` z polem `invoice.correction` (`linesBefore` = pozycje korygowanej, `lines` = stan po). Numer `FK/{seria}/{rok}/{kolejny}` ma własny licznik niezależny od `FV`. Kolejna korekta, do oryginału albo do korekty, zaczyna od stanu po ostatniej (`latestInChain` w `invoiceState.ts`), a okno o tym mówi; od pozycji oryginału odjęłaby różnicę drugi raz. „Wystaw fakturę” przy zleceniu, które ma już niewyzerowaną fakturę, pyta, czy wystawić drugą. Stan przed i po idą do XML jako osobne wiersze (`StanPrzed=1` dla przed), a P_13/P_14/P_15 to różnice.
- **Błędne pola.** Cena przechodzi przez `parseAmount`, ilość przez `parseQtyMilli` (trzy miejsca po przecinku). Puste albo złe pole ma błąd przy pozycji (`aria-invalid`), różnice pokazują „—”, a wystawienie jest zablokowane. Faktura z `sentAt` bez numeru KSeF też blokuje korektę, bo XML podałby `NrKSeFN`, czyli fakturę spoza KSeF. Numer wpisany w korekcie jest sprawdzany tylko co do formatu. Testy: `SiteBillingDues.test.tsx` („CorrectionDialog”).
- **Ograniczenia:** typ skutku 3 (w dacie innej faktury) nie jest obsługiwany; jedna korygowana faktura na korektę (bez korekty zbiorczej); strony i tryb cen są kopiowane z oryginału; korekta nie unieważnia oryginału w aplikacji, ona tylko dopisuje rekord. Brak wysyłki do KSeF (Etap 2).
- **Testy:** `src/lib/ksef/invoices.test.ts` (numeracja FK, różnice, XML, numer KSeF, rekord uszkodzony); ręcznie: 3 warianty XML korekty przeszły `ValidateFa3.java` względem XSD MF.
- **Commit:** zob. `git log` (KSeF: korekty faktur, 2026-11-12).

## Faktury KSeF — zaszyfrowany eksport (2026-11-12)

- **Co robi:** w Ustawieniach → sekcja „Faktury (KSeF): zaszyfrowany plik” można zapisać wszystkie faktury z tego telefonu do pliku chronionego hasłem i wczytać taki plik na innym telefonie. Kopia pełna zostaje jawna, a ten plik jest dla danych nabywców.
- **Gdzie:** `src/lib/ksef/invoiceExport.ts` (`encryptInvoices`, `decryptInvoices`, `exportInvoicesEncrypted`, `importInvoicesEncrypted`), `src/components/settings/InvoiceExportSettings.tsx` (ładuje moduł szyfrowania dopiero przy użyciu).
- **Jak działa:** PBKDF2-SHA-256 (sól 16 B, 600 000 iteracji) → AES-256-GCM, funkcje z `vault.ts`; AAD `notki:invoices:v1`. Plik JSON ma jawne `format`, `salt`, `iter` i jeden szyfrogram zrzutu. Hasło musi przejść `passwordStrength` (min. 12 znaków). Import odrzuca zbyt małą liczbę iteracji, odszyfrowane rekordy przechodzą `cleanRecord`, a `mergeDump` dokłada tylko brakujące faktury (nie nadpisuje).
- **Ograniczenia:** hasła nie da się odzyskać; plik nie niesie ustawień sprzedawcy ani serii.
- **Testy:** `src/lib/ksef/invoices.test.ts` (round-trip, złe hasło, zmieniony plik, obcy format, słabe parametry i hasło).

## Zlecenia Fable i plan Praca (2026-11-15, w toku, bez commita)

- **Przekaźnik — odporność klienta (Z-5.2–5.4):** `src/lib/sync/relayProvider.ts`. `start()` po wczytaniu stanu sprawdza, czy `stop()` nie przyszło w międzyczasie. Pobieranie sprawdza kształt strony i każdego wpisu (`seq` większe od kursora, `data` napis) oraz opakowuje `applyUpdate` — błąd to trwały „błąd” z komunikatem, nie ponawianie. Odpowiedź 409 (log pełny) powoduje jedną migawkę mimo progu (`compactTask(true)`) i ponowienie wysyłki. Zapis zaległości (`persistPending`) idzie jedną kolejką, zwija `pending` do jednego elementu i przy zmianach z edytora jest odroczony o 500 ms; od razu przy `flushNow`, schowaniu karty, błędzie wysyłki i `stop()`. Testy: `src/lib/sync/*.test.ts`.
- **Testy edycji wiązanej (Z-4.T, część Vitest):** `src/lib/yTextEdit.test.ts` — `rebaseSplice` (peer przed/za/w zakresie, puste teksty), zbieżność dwóch `Y.Doc` i pary zastępcze (emoji) w `rebaseSplice` i `applyTextEdit`. Brak jeszcze e2e „Zamień na listę z podglądu” i przypadków z przeglądu Fable (Z-4.T, lista w dokumencie zleceń).
- **Praca R4.3 — czytanie podsumowania dnia na głos:** `src/lib/speak.ts` (`speak`, `stopSpeaking`, `speechAvailable`; ciche „nie da się” bez API) i przycisk „Przeczytaj na głos” w `EndDaySheet.tsx` (czyta bieżący krok, ucina przy zmianie kroku i zamknięciu). Opcjonalne — domyślnie milczy. Test: `speak.test.ts`.
- **Praca R3.3 — „Do wystawienia”:** `src/lib/study/toInvoice.ts` (`jobsToInvoice`: zlecenia „zrobione” z pozycjami, bez ważnej faktury FV; `invoicedJobs` w `invoiceState.ts` pomija fakturę, której korekty wyzerowały, więc po anulowaniu zlecenie wraca na listę, a krok „Faktura” na osi zlecenia i na karcie klienta gaśnie) i karta `TodayInvoiceDue.tsx` na Dziś z przyciskiem „Wystaw fakturę” otwierającym `InvoiceDialog` (pozycje z wyceny). Test: `toInvoice.test.ts`.

## Praca — stawka za punkt zamrażana przy ukończeniu (D-A4, B4 audytu 2, 2026-11-23)

- **Co robi:** zmiana stawki za punkt (domyślnej albo rodzaju, np. „WC na stelażu”) nie przelicza już punktów zrobionych wcześniej — rozliczenie budowy, zarobek miesiąca i „Należności” liczą każdy gotowy punkt po stawce z dnia, w którym go ukończono. Przy polach stawek jest o tym zdanie.
- **Gdzie jest:** `src/lib/study/points.ts` (pole `WaterPoint.rate`, `POINT_RATE_MAX`, `withFrozenRate`, `cleanPoint`), `src/lib/study/pointsStore.ts` (`togglePointStep` zamraża stawkę z `pointRateFor(getSiteBilling(site), type)`), `src/lib/study/billing.ts` (`billingStatement`, `monthSiteEarnings` — `p.rate ?? pointRateFor(...)`), wywołania w `SiteBillingDues.tsx`, `SiteMonthEarnings.tsx`, `receivablesStore.ts`; podpowiedź w `SiteBillingPanel.tsx`.
- **Jak działa:** punkt, który właśnie dostał ostatni krok, zapisuje bieżącą stawkę; zrobiony dalej — zachowuje swoją; cofnięcie kroku ją zdejmuje (ponowne ukończenie bierze stawkę z nowej chwili). Ten sam rodzaj po różnych stawkach to osobne wiersze zestawienia („2 × 150 zł”, „1 × 200 zł”). „Cofnij” przy punkcie przywraca go razem ze stawką.
- **Ograniczenia i pułapki:** punkty ukończone przed tą zmianą nie mają zapisanej stawki i liczą się po bieżącej (zalecenie audytu). Starsza wersja aplikacji (sprzed pola) przy zmianie kroków punktu nie zachowa `rate` — punkt wróci do stawki bieżącej. Stawka godzinowa budowy dalej działa wstecz (godziny nie są wpisami z kwotą). Punkt ukończony bez ustawionej stawki nie dostaje pola, więc policzy się po stawce, która pojawi się później.
- **Testy:** `src/lib/study/pointRates.test.ts` (4: zamrażanie i cofnięcie, `cleanPoint`, dwa wiersze przy różnych stawkach, zarobek miesiąca); e2e kart budowy, rozliczenia i punktów — 69 zaliczonych.

## Praca — „Zacznij dzień” i pomiar stuknięć (R2.5, R1.1, R1.4; 2026-11-24, `80a9218d`)

- **Co robi:** przycisk „Zacznij dzień” w Dzienniku otwiera jeden arkusz: lista budów (najbliższa z lokalizacji na górze, dalej od ostatnio używanej), godzina wejścia (domyślnie teraz, do poprawki) i plan na dziś z karty budowy. „Wchodzę” zapisuje wejście (to samo co dymek „Jesteś przy budowie”) i zamyka arkusz. Odpowiednik „Zakończ dzień” na początek dnia.
- **Gdzie jest:** `src/components/study/StartDaySheet.tsx` (podpięty w `StudyJournal.tsx`), czysta funkcja `startDayCandidates` w `src/lib/study/startDay.ts`; godzina przez `toTimeInputValue` i `composeReminderTimestamp` z `src/lib/reminderTime.ts` (godzina z przeskoku czasu jest odrzucana).
- **Jak działa:** po otwarciu arkusza jedno `getCurrentPosition` (bez śledzenia, położenie zostaje w przeglądarce); odmowa lub brak sygnału = lista bez podpowiedzi z lokalizacji. Wejście zapisuje `enterEntryCheck(site, dzień, godzina)` — dane w Yjs jak dotąd, nowych pól brak. Zarchiwizowane budowy są pomijane, pokazuje się do 6 budów.
- **Ograniczenia:** brak podpowiedzi budowy z Grafiku (nie ma jeszcze powiązania zmiany z kartą budowy); plan tylko do podglądu, edycja w karcie (przycisk w arkuszu). Zależność od GPS w pomieszczeniach bywa słaba — wtedy wybór ręczny.
- **Testy:** `src/lib/study/startDay.test.ts` (4), `e2e/start-day.spec.ts` (2).
- **Pomiar stuknięć (R1.4):** `workday.spec.ts` (chromium): wejście 2, zdjęcie 2, kształtki 3, brak materiału 3, etap 3, godziny 3, raport 2 — wszystkie w celu. Lista kontrolna sesji QA na telefonie: `docs/qa-praca-telefon.md` (R1.1).
- **Commit:** `80a9218d`, 2026-11-24.

## Praca — oś zlecenia (R3.2; 2026-11-24, `80a9218d`)

- **Co robi:** w panelu „Zlecenie własne” nad statusem jest pasek siedmiu etapów: wycena → zaliczka → realizacja → protokół → faktura → zapłata → gwarancja, z podpisem „Następny krok: …”. Stuknięcie w niezrobiony etap uruchamia narzędzie: wycena i zaliczka przewijają do pól, realizacja i zapłata ustawiają status (z „Cofnij”), protokół otwiera podpis klienta, faktura — okno faktury. Gwarancja jest tylko opisem (pole w segmencie Papiery). Na karcie klienta każda budowa ze zleceniem ma pod wierszem historii tę samą oś jako podgląd (bez akcji) — stuknięcie w wiersz otwiera kartę budowy, gdzie etap da się wykonać.
- **Gdzie jest:** `src/lib/study/jobTimeline.ts` (`jobTimeline`, `TIMELINE_STEPS`, `TIMELINE_LABEL`), `src/components/study/JobTimeline.tsx`, podpięcie w `SiteJobPanel.tsx` (`timelineStep`, `TIMELINE_ACTIONS`); na karcie klienta `ClientSiteRow.timeline` w `src/lib/clients/history.ts` i `src/components/clients/ClientHistory.tsx` (`NO_ACTIONS`).
- **Jak działa:** etapy liczone z istniejących danych, bez nowych pól: wycena = pozycje w zleceniu; zaliczka = `doc.depositPaid > 0`; realizacja = status „zrobione” albo „zapłacone”; protokół = `SiteCard.signature`; faktura = faktura zwykła (nie korekta) do tej budowy; zapłata = status „zapłacone”; gwarancja = `SiteCard.warranty`. Zaliczka nie jest obowiązkowa — gdy zlecenie jest umówione albo poszło dalej, krok jest „pominięty”. Pierwszy niezrobiony krok to „bieżący”.
- **Ograniczenia:** na karcie klienta oś jest pod przyciskiem wiersza, nie w nim (lista w przycisku byłaby niepoprawnym HTML). Etapy mogą być zrobione poza kolejnością (np. faktura przed protokołem) — pasek pokazuje każdy osobno. Na telefonie podpisy etapów są ukryte (tylko pasek + „Następny krok”), pełna nazwa jest w etykiecie dostępności.
- **Testy:** `src/lib/study/jobTimeline.test.ts` (6), `src/lib/clients/history.test.ts` (dane osi w wierszu), `e2e/jobs.spec.ts` („R3.2 oś zlecenia”), `e2e/clients.spec.ts` („R3.2: karta klienta…”, z axe); `jobs`, `quote`, `invoice` e2e — 14 zielonych (z axe panelu).

## Praca — paczka „Dla księgowej” (R3.5; 2026-11-24, `80a9218d`)

- **Co robi:** przycisk „Dla księgowej” w Dzienniku otwiera okno: miesiąc (domyślnie poprzedni), hasło, liczba faktur i dni kilometrówki. „Zapisz ZIP” zapisuje `ksiegowa-RRRR-MM.zip` z hasłem: rejestr faktur CSV (numer, daty, nabywca, NIP, netto, VAT, brutto, korekta, suma), faktury XML FA(3) i PDF w `faktury/` oraz kilometrówkę CSV.
- **Gdzie jest:** `src/lib/study/accountantExport.ts` (`accountantPlan` — jeden plan paczki dla liczników okna i ZIP-a, `monthInvoices`, `isMonthKey`, `buildAccountantZip`, `accountantPasswordOk`, `accountantZipName`); kilometrówka miesiąca przez `monthEntries` z `mileage.ts`, `src/components/study/AccountantExportDialog.tsx` (leniwie z `StudyJournal.tsx`).
- **Jak działa:** decyzja właściciela 2026-11-24: ZIP z hasłem w standardzie WinZip AES-256 (AE-2), który otworzy 7-Zip i WinRAR. Eksport faktur z ADR-6 (zaszyfrowany JSON) otwiera tylko aplikacja, więc dla księgowej się nie nadaje. Biblioteka `@zip.js/zip.js` 2.24.0 (przypięta) ładuje się dopiero po „Zapisz”, bez Workerów; jest poza precache (`globIgnores`: `zip.js`, `zip-reader`, `AccountantExportDialog`). PDF powstaje przez `buildInvoicePdf`. `cell` (`src/lib/shifts/timesheet.ts`) nie dokleja już apostrofu do samej liczby w tekście („-12,30”) — ujemne kwoty korekt (i każdego innego eksportu CSV) zostają liczbami w arkuszu; formuły dalej są neutralizowane. Nazwy plików z różnych numerów, które wychodzą tak samo, dostają „-2”, „-3”. Miesiąc musi pasować do `RRRR-MM`.
- **Ograniczenia i pułapki:** format WinZip wyprowadza klucz przez PBKDF2-SHA1 z 1000 iteracji, więc wymagamy hasła co najmniej „Dobre” (`passwordStrength().score >= 3`). Nazwy plików i ich liczba w ZIP-ie są jawne (to ograniczenie formatu ZIP), a treść jest zaszyfrowana. Hasło znika z okna po zamknięciu. Offline okno nie zadziała, dopóki chunk nie trafi do cache. Zestawienia zarobków z Grafiku (`SiteMonthEarnings`) jeszcze w paczce nie ma. Przegląd `security-reviewer` z 2026-11-24 nie znalazł nic krytycznego; znalezione L1–L3 i I2–I3 są poprawione.
- **Testy:** `src/lib/study/accountantExport.test.ts` (7, w tym odczyt ZIP-a z hasłem i bez), `e2e/accountant-export.spec.ts`, `e2e/bundle.spec.ts` (budżety bez zmian).

## Praca — wzorce budów i „Jak poprzednia budowa” (R4.4, poprawka B3.7; 2026-11-24, `80a9218d`)

- **Kiedy widać (4.7, 2026-12-26):** pole „Jak poprzednia budowa” jest tylko, gdy istnieje budowa albo wzorzec.
- **Co robi:** w karcie budowy (Papiery) jest przycisk „Zapisz jako wzorzec”. Zapisuje pod nazwą (np. „Łazienka”, „Kotłownia”) etapy i pomieszczenia z rodzajami punktów, bez odhaczeń, wpisów, zdjęć i pieniędzy. W „Nowej budowie” lista „Jak poprzednia budowa” ma grupy „Wzorce” i „Budowy”.
- **Gdzie jest:** `src/lib/study/sitePatterns.ts` (`SitePattern`, `cleanPatterns`, `patternFromSite`, `applySitePattern`, `saveSitePattern`, `removeSitePattern`, `useSitePatterns`), `src/components/study/SavePatternDialog.tsx`, `SiteCardDialog.tsx` (przycisk), `NewSiteDialog.tsx` (stosowanie).
- **Jak działa:** wzorce leżą w kluczu `kaczy.study.sitePatterns.v1` (`PRACA.sitePatterns`, flaga kopii w `keys.ts`), najwyżej 20. Ta sama nazwa zastępuje stary wzorzec. Nowa budowa z wzorca przechodzi przez `applySitePattern` (`sitePatterns.ts`): etapy jednym `setSiteStages`, każde pomieszczenie razem z punktami jedną transakcją (`addRoom(site, nazwa, undefined, types)` w `pointsStore.ts`; wysokość i strony z domyślnych dla rodzaju). Budowa wybrana jako wzór jest zamieniana w locie na wzorzec przez `patternFromSite` i dodatkowo przekazuje stawkę (`setSiteRate`).
- **Poprawiony błąd B3.7:** wcześniej `NewSiteDialog` przekazywał etapy, braki i stawkę do `saveSiteCard`, który zapisuje tylko pola formularza. „Jak poprzednia budowa” nic więc nie kopiowało. Teraz kopiuje etapy (bez odhaczeń), pomieszczenia z punktami i stawkę. Braków nie kopiuje, bo mają stan.
- **Ograniczenia:** wzorce są ustawieniem urządzenia, wchodzą do kopii, ale nie synchronizują się przez Yjs. Wysokość i strony punktu we wzorcu nie są zapisywane. Nie ma osobnego ekranu zarządzania wzorcami; zapis tej samej nazwy nadpisuje, a „Cofnij” w toaście usuwa.
- **Testy:** `src/lib/study/sitePatterns.test.ts` (5), `e2e/site-patterns.spec.ts` (wzorzec, zapis z karty, B3.7 z budowy).

## Praca — kolejka zdjęć i pomiar zapisu (R4.2; pomiar 2026-11-24 `80a9218d`, kolejka 2026-12-05)

- **Co robi.** Po wybraniu zdjęcia przyciskiem „Zdjęcie” (Budowa, główna akcja, karta budowy, pływający przycisk Dziennika) i „Zrób zdjęcia” przed zakryciem aplikacja od razu pokazuje komunikat „Zapisuję 1 zdjęcie…” (z licznikiem przy kilku), a przycisk przyjmuje następne zdjęcie. Zmniejszanie i dopisanie wpisu idą w tle; po każdym zdjęciu jest dotychczasowy komunikat („Dodano zdjęcie do budowy „…””). Zdjęcie zrobione tuż przed zamknięciem aplikacji nie ginie: dopisze się przy następnym wejściu do Pracy.
- **Gdzie jest.** `src/lib/study/photoQueue.ts` (`enqueuePhoto`, `resumePhotoQueue`, `setPhotoQueueReporter` — wyniki i licznik, `photoQueueIdle`); `src/lib/study/photoEntry.ts` rozdzielone na `storePhoto` (zmniejszenie + magazyn obrazów, odcinek `zdjecie-zapis`) i `attachPhotoEntry` (seria P1.3 albo nowy wpis z datą zrobienia zdjęcia); dawne `addPhotoEntry` usunięte. Kolejka trzyma też id budowy z chwili zdjęcia (`siteId`, `photoSiteId`): po zmianie nazwy budowy zdjęcie trafia do niej, a nie do nowej o starej nazwie; gdy budowy już nie ma albo zdjęcie zapisała starsza wersja, decyduje nazwa (audyt B13, 2026-12-23). Wołają kolejkę: `SiteHome`, `SiteCardDialog`, `JournalPhotoButton`, `CoverPhotoButton`. Komunikaty i ponowienie: efekt w `StudyView` ustawia raz komunikaty wyników i licznika (toast o id `photo-queue`); działają też po wyjściu z Pracy. Arkusz wpisu (`useEntryPhotos`), zdjęcie punktu i zdjęcie po naprawie zapisuje sam ekran, a kolejka tylko je chroni: `guardPhoto` kładzie surowy plik w jej bazie, dopóki ekran nie potwierdzi zapisu. Po zamknięciu aplikacji w trakcie `placePhoto` oddaje zdjęcie tam, gdzie miało trafić (`target`), a gdy to miejsce zniknęło albo jest pełne, robi wpis budowy. `PhotoDayDialog` ochrony nie ma: bierze zdjęcia z galerii, więc oryginały zostają w telefonie.
- **Ponawianie.** Zdjęcia młodsze niż minuta, pominięte przy wejściu do Pracy, ponawiają się same po upływie minuty (`retryTimer`). Wyjątek przy jednym zdjęciu nie zatrzymuje następnych.
- **Jak działa.** `enqueuePhoto` zapisuje surowy plik w bazie `kaczy-photo-queue` (idb-keyval, klucz `<at>-<uuid>`) i od razu ustawia bieżącą budowę (zapis w tle już jej nie przestawia); przetwarzanie jest szeregowe (łańcuch obietnic w module i `navigator.locks` „notki-photo-queue” między kartami). Po udanym zapisie wiersz znika; po wyjątku (brak miejsca) zostaje do następnego wejścia do Pracy, także w tej samej karcie. Zdjęcie, którego telefon nie zdołał zmniejszyć (brak pamięci, HEIC), też zostaje, ze znacznikiem `unreadable`: samo się nie ponawia, a w oknie „Kolejka zdjęć” można ponowić zapis albo pobrać plik (B4, 2026-12-23). Gdy baza kolejki nie przyjęła pliku (tryb prywatny, brak miejsca) i zapis się nie udał, komunikat mówi, że zdjęcie jest tylko w pamięci aplikacji, nie znika sam, a „Ponów” wysyła je jeszcze raz (B5; argument `kept` w `setPhotoQueueReporter`). Wpis dostaje czas zrobienia zdjęcia (`at` z kolejki), więc zdjęcie z wieczora dokończone rano zostaje przy wczorajszym dniu. Ponowienie przekazuje `once`: gdy wpis tej budowy ma już ten klucz obrazu (aplikacja zamknięta między wpisem a usunięciem wiersza), nic się nie dubluje; zwykłe zdjęcie tego sprawdzenia nie ma, więc to samo zdjęcie z galerii można świadomie dodać drugi raz. Ponowienie pomija zdjęcia młodsze niż minuta (mogą być w toku w innej otwartej karcie), a przed pracą sprawdza, czy wiersz nadal istnieje — druga karta mogła go dokończyć. Kształt danych dziennika bez zmian: wpis powstaje dopiero z gotowym kluczem SHA-256, jak wcześniej. Nie ma Workera: dekodowanie i kodowanie JPEG w Chromium i tak idą poza głównym wątkiem, a pomiar pokazał, że problemem było czekanie, nie zacinanie.
- **Pomiar (`e2e/photo-save-perf.spec.ts`, na żądanie: `PERF=1 npx playwright test e2e/photo-save-perf.spec.ts --project=pixel-7`, zmienne `CPU_RATE`, `RUNS`, `PRELOAD`).** JPEG 4000×3000 z szumem (5,7 MB), emulacja Pixel 7, procesor ×4. Przed kolejką (30 zdjęć w pamięci): do gotowego wpisu p75 3474 ms, a przycisk był przez ten czas zablokowany; bez dławienia p75 915 ms. Z kolejką: pierwsza odpowiedź (komunikat „Zapisuję…”, liczona w stronie od zdarzenia `change`) mediana 55 ms, p75 72 ms; do gotowego wpisu nadal ~3 s, ale w tle. To przybliżenie telefonu — raport z Ustawienia → Diagnostyka (`zdjecie-zapis`) na prawdziwym telefonie potwierdzi liczby.
- **Ograniczenia i pułapki.** Ponowienie działa przy wejściu do Pracy, nie przy starcie aplikacji (Praca ładuje się leniwie). Kolejka nie ma osobnego ekranu ani anulowania; zdjęcie po stronie aplikacji jest bezpieczne od chwili komunikatu „Zapisuję…”. Surowy plik w kolejce zajmuje miejsce (do ~6 MB na zdjęcie) tylko do zapisu. W jsdom `File` klonuje się do IndexedDB jako pusty obiekt — test ponowienia podstawia `Blob` z `node:buffer`, a kod sprawdza plik po polu `size`, nie `instanceof Blob`.
- **Testy.** Vitest: `src/lib/study/photoQueue.test.ts` (kolejność, błąd zostawia w kolejce i ta karta ponawia, ponowienie z `once` i czasem zrobienia, świeże z innej karty pominięte, nieodczytane zostaje i wraca po „Ponów”, licznik, `guardPhoto`), `photoEntry.test.ts` (`placePhoto`). E2E: `journal-draft-site.spec.ts` (zamknięcie w trakcie zmniejszania). E2E: `e2e/site-home.spec.ts` („kolejka zdjęć: zaległe zdjęcie…”), `journal-photo-button`, `site-card-mobile`, `site-cover-photos`, `workday`.
- **Commit.** Patrz `git log` z 2026-12-05 („Praca: kolejka zdjęć R4.2”).

## Praca — tryb jednej ręki na zakładce Budowa (R4.1, decyzja PR-3; 2026-11-24)

- **Co robi:** na telefonie włączony tryb przesuwa wybór budowy, kartę budowy i trzy szybkie akcje (zdjęcie, wpis głosem, brak) na dół ekranu, pod kciuk. Plan na dziś, braki i narzędzia idą nad nie. Karta, pigułki budów i akcje mają co najmniej 56 px wysokości. Tryb jest domyślnie wyłączony. Po 5 wpisach zrobionych na tym urządzeniu zakładka Budowa raz proponuje: „Włączyć układ do jednej ręki?” (Włącz / Nie, dziękuję). Przełącznik jest też w Ustawieniach → Ogólne.
- **Gdzie jest:** `src/lib/study/oneHandPrefs.ts` (`oneHandStore`, `oneHandOfferedStore`, `shouldOfferOneHand`), `src/components/study/SiteHome.tsx` (kolejność przez CSS `order`, `data-one-hand`, baner `one-hand-offer`), `src/components/settings/GeneralSettings.tsx` (`ToggleRow`).
- **Jak działa:** klucze `kaczy.study.oneHand.v1` i `kaczy.study.oneHandOffered.v1` (`PRACA` w `names.ts`, wpis w `docs/dane-spisy.md`), tylko to urządzenie, poza kopią. Propozycja pada, gdy jest dotyk (`IS_TOUCH`), tryb wyłączony, jeszcze nie pytano i licznik `wpis` (`trackUse`) ma co najmniej 5. Każda odpowiedź, także włączenie z Ustawień, ustawia znacznik „pytano”. Kolejność zmienia tylko CSS `order`, więc kolejność w drzewie dostępności i fokusu klawiatury nie zmienia się razem z wyglądem. Rozmiar zmieniony wyłącznie na tej zakładce, `Button` bez zmian (decyzja z 15.11).
- **Ograniczenia i pułapki:** akcje trafiają na koniec treści, nie są przyklejone do dolnej krawędzi — przyklejony pasek kolidowałby z dolną nawigacją i przyciskiem „+”. Gdy narzędzia Pracy są długie, kciuk sięga końca po przewinięciu. Domyślną wartość można zmienić po sesji QA R1.1. Kolejność fokusu klawiatury (Tab) zostaje taka jak w drzewie DOM.
- **Testy:** Vitest `src/lib/study/oneHandPrefs.test.ts`; e2e `e2e/site-home.spec.ts` (propozycja, układ, 56 px, trwałość, „Nie, dziękuję”).

## Praca — przykładowa budowa (P0.1 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Na pustej zakładce Budowa przycisk „Pokaż przykładową budowę” dodaje „Łazienka — ul. Lipowa 5”: 7 etapów (3 zrobione), 2 pomieszczenia z 6 punktami, 4 wpisy z ostatnich 6 dni (w tym problem z naprawą i prośba inwestora) i 2 braki. Karta ma plakietkę „Przykład”, a pod nią „Usuń przykład” (z „Cofnij”). Służy do pokazywania aplikacji i do testu z ludźmi (P5.3).

**Gdzie jest.** `src/lib/study/demoSite.ts` (`buildDemoPackage`, `isDemoSite`), `src/lib/study/siteKey.ts` (`DEMO_SITE_ID`, `withoutDemoEntries`), `src/lib/study/demoSiteIo.ts` (`showDemoSite`, `removeDemoSite`, `restoreDemoSite`), `src/lib/study/siteRemoval.ts` (`cutSite`, `restoreCut`), `yStudy.removeSite` i `yStudy.restoreSite` w `src/lib/study/yStudy.ts`, UI w `src/components/study/SiteHome.tsx`.

**Jak działa.** Przykład to paczka `.budowa` zbudowana w kodzie i wczytana istniejącą drogą `applySitePackage` (czyszczenie `clean*`, limity, jedna transakcja Yjs). Cel ma stałe id `przyklad-lipowa-5`, więc drugie wczytanie scala się z tym, co jest, bez duplikatów. Znakiem „przykład” jest to id, nie nowe pole — rozpoznaje je każde urządzenie i kopia, bez zmiany kształtu danych. Usunięcie (`cutSite`) to jedna transakcja Yjs: `yStudy.removeSite` zdejmuje kartę (`studySites`), listy karty (klucze `budowa␁…` w `studySiteItems`), wpisy tej budowy (`entrySiteId`) i czyści bieżącą budowę arkusza, a `siteRemoval.ts` w tej samej transakcji zdejmuje klucze `rodzaj␁budowa␁…` z `studyPoints`, `studyBilling`, `studyJobs` i `studyEntryCheck`. Wynik to zrzut zwykłych danych (wpisy i karta przez `toJSON`); „Cofnij” (`restoreCut`) odtwarza go jedną transakcją, z wpisami przez `writeEntry` (te same kontenery Yjs co przy zwykłym zapisie), i nie nadpisuje kluczy, które w międzyczasie powstały na nowo. Tak „Cofnij” oddaje też zmiany zrobione na przykładzie. Moduł nie importuje `yjs` (typ dokumentu strukturalny — reguła ESLint). Moduł wczytuje się leniwie (`import()` przy kliknięciu).

**Ograniczenia i pułapki.**
- Odstępstwo od planu: przykład synchronizuje się i trafia do kopii jak każda budowa (plan chciał go z nich wyłączyć). Wyłączenie wymagałoby osobnej warstwy poza dokumentem Yjs; stałe id daje tę samą plakietkę i usuwanie na każdym urządzeniu.
- Paczka przykładu nie ma rozliczenia ani zdjęć (paczka `.budowa` ich nie niesie). Rozliczenie, zlecenie i rejestr wejść dopisane do przykładu znikają razem z nim i wracają z „Cofnij”. Faktury zostają — to dokumenty księgowe. Pliki zdjęć w `imageStore` nie są kasowane przy usunięciu: odśmiecanie po starcie (`useNotes`, `fileCleanup.ts`) zdejmuje nieużywane dopiero po 7 dniach karencji, więc „Cofnij” odzyskuje też zdjęcia.
- „Cofnij” działa tylko do zamknięcia dymka (zrzut jest w pamięci).
- Wpisy przykładu nie liczą się do przypomnień: `withoutDemoEntries` odfiltrowuje je przed „Raport dnia/tygodnia gotowy” (`DailyReportNudge.tsx`) i przed planem powiadomień (`PushScheduleSync.tsx` → `buildPushSchedulePlan`). Bez tego przykład (ostatni wpis sprzed godziny) kazał wysłać szefowi raport z pokazu i tłumił „Dziś zmiana: brak wpisu w dzienniku”. `DEMO_SITE_ID` mieszka w `siteKey.ts`, żeby ten filtr nie wciągał paczki przykładu do kodu startowego. Przypomnienia w aplikacji (zamówienia, problemy na Dziś) przykład nadal pokazuje — to część pokazu.

**Testy.** `src/lib/study/demoSite.test.ts` (paczka przez `parseSitePackage`, wpisy przykładu bez raportu dnia, dwukrotne wczytanie, usunięcie tylko tej budowy; usunięcie jednym zapisem z rozliczeniem i „Cofnij” z własnym wpisem i wpłatą), `e2e/site-home.spec.ts` („przykładowa budowa: pokaż, obejrzyj, usuń i cofnij”, z axe).

**Commit.** `833f737d`, 2026-12-02.

## Praca — puste stany z akcją (P0.2 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Pusta zakładka Budowa ma główny przycisk „Dodaj pierwszą budowę” (okno „Nowa budowa” prosto stąd, bez przechodzenia przez Dziennik), obok „Pokaż przykładową budowę” i cichsze „Otwórz Dziennik”. W karcie budowy pusta lista „Do zamówienia” nie pokazuje już „Kopiuj listę”, „WhatsApp” i „Oznacz jako zamówione” (wcześniej wyłączone, ale widoczne). Segment Punkty bez pomieszczeń mówi jednym zdaniem, co tu będzie.

**Gdzie jest.** `src/components/study/SiteHome.tsx` (`NewSiteDialog` w pustym stanie, po zapisie budowa staje się bieżąca), `src/components/study/SiteOrderPanel.tsx`, `src/components/study/SitePointsPanel.tsx` (`site-points-empty`).

**Jak działa.** Przegląd pięciu segmentów karty pustej budowy na zrzutach 390 px: Dziś (etapy domyślne), Papiery (każdy panel ma zdanie i akcję) i Pieniądze (wiersz rozliczenia) już prowadziły do działania; poprawione były tylko martwe przyciski zamówienia i milczący segment Punkty. Dziennik miał pusty stan z akcjami wcześniej.

**Testy.** `e2e/site-home.spec.ts` („Dodaj pierwszą budowę” zakłada ją i pokazuje na Budowie), `e2e/site-order.spec.ts` (po zamówieniu przyciski znikają).

**Commit.** `3842b329`, 2026-12-02.

## Praca — „Więcej narzędzi” na Budowie (P0.4 planu Budowa i Dziennik, decyzja PR-1, 2026-12-02)

**Co robi.** Na zakładce Budowa Wysokości, Kalkulatory i Przewodnik są schowane pod rozwijanym „Więcej narzędzi” (jedno stuknięcie). Na wierzchu zostaje to, co codzienne: Zdjęcie, Wpis głosem, Brak, karta budowy, plan i braki.

**Gdzie jest.** `src/components/study/SiteHome.tsx` (`<details data-testid="site-home-tools">` wokół `tools` z `StudyTools` w `StudyView.tsx`). Wybór narzędzi z `docs/praca-mapa-funkcji.md` (P0.3).

**Jak działa.** Zwykłe `<details>`/`<summary>`: działa z klawiatury i czytnikiem ekranu bez własnego stanu, strzałka obraca się bez ruchu przy ograniczonym ruchu. Karta budowy nie wymagała zmian: rzadkie rzeczy (paczka, protokół, serwis, dokumenty) są już w segmencie Papiery, a pasek kciuka ma tylko Wpis, Zdjęcie, Brak i Godziny.

**Ograniczenia.** Stan rozwinięcia nie jest pamiętany — po powrocie na Budowę narzędzia znów są zwinięte. Nagłówki Dziennika i Nauki dalej pokazują narzędzia na wierzchu (tam to jedyny dostęp do Statystyk).

**Testy.** `e2e/site-home.spec.ts` („narzędzia pod Więcej narzędzi”); `calculators`, `guides`, `study` zielone bez zmian.

**Commit.** `e39a9bc0`, 2026-12-02.

## Praca — spójne nazwy akcji (P0.5 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Komunikat po akcji używa tego samego czasownika co przycisk, w formie „Dodano / Usunięto / Zapisano / Utworzono …”. Zmienione: „Utwórz budowę/zlecenie” daje teraz „Utworzono budowę „…”” (wcześniej bez potwierdzenia), „Dodano zdjęcie po naprawie” i „Dodano streszczenie do wpisu” (było „… dodane”), dyktowanie kształtek mówi „Nie rozpoznano kształtek · Rozpoznany tekst: …” zamiast pierwszej osoby.

**Gdzie jest.** `src/components/study/NewSiteDialog.tsx`, `SiteFaultsPanel.tsx`, `AISummary.tsx`, `FittingsFields.tsx`.

**Jak działa.** Przegląd wszystkich `toast(…)` działu Praca i Klienci (ok. 110 komunikatów) oraz etykiet przycisków „Zapisz/Dodaj/Usuń/Utwórz/Wyślij/Kopiuj/Pobierz”; reszta już trzymała wzorzec. Nazw technicznych (JSON, Yjs, id) w tekstach dla użytkownika nie znaleziono.

**Testy.** e2e zakładające budowy i zlecenia (`site-new`, `jobs`, `quote`, `invoice`, `site-patterns`, `entry-check`, `nested-cards`, `today-receivables`) — 24/24.

**Commit.** `17e255f3`, 2026-12-02.

## Praca — podpowiedzi przy pierwszym użyciu (P0.6 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Trzy jednorazowe podpowiedzi, nie samouczek: (1) na Budowie po pierwszym wpisie z dziś — gdzie jest „Zakończ dzień”, z przyciskiem, który od razu otwiera ten arkusz; (2) w Dzienniku nad wpisami — że przytrzymanie wpisu (prawy przycisk myszy na komputerze) otwiera kopiuj / rozwiązany / usuń; (3) w karcie budowy nad segmentami — pięć części karty i to, że karta wraca do ostatniej. Zamknięta albo użyta podpowiedź nie wraca.

**Gdzie jest.** Wspólny komponent `src/components/guide/OnceHint.tsx` (z niego teraz także `ShiftsHint.tsx`), identyfikatory w `GuideId` (`src/lib/guides.ts`: `journal-hold-hint`, `card-segments-hint`, `end-day-hint`), miejsca: `SiteHome.tsx`, `StudyJournal.tsx`, `SiteCardDialog.tsx`.

**Jak działa.** Stan „widziane” w istniejącym kluczu `kaczy.guides.seen` (obiekt `{ id: 1 }`) — bez nowego klucza i bez zmiany kształtu. Przycisk „Zakończ dzień” w podpowiedzi idzie tą samą drogą co powiadomienie końca dnia (`requestJournalReport({ endDay: true })` i przejście do Dziennika). Podpowiedzi nie pokazują się w automatycznych testach (`navigator.webdriver`), chyba że test ustawi `kaczy.guides.force`. Od W2.2 („Praca w pracy”) widać najwyżej jedną naraz — opis niżej.

**Ograniczenia.** Podpowiedź o przytrzymaniu bierze tekst z `IS_TOUCH` (ekran dotykowy w chwili startu). Podpowiedź końca dnia patrzy tylko na wpisy bieżącej budowy z dziś.

**Testy.** `e2e/guides.spec.ts` („podpowiedzi Pracy…”: arkusz z przycisku podpowiedzi, zamknięcie, karta, brak po przeładowaniu) i dotychczasowy test podpowiedzi Grafiku.

**Commit.** `6e0015c0`, 2026-12-02.

## Praca — główna akcja Budowy zależna od stanu (P1.1 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Pod kartą budowy jest jeden duży przycisk z akcją „na teraz” i zdaniem, dlaczego ta:
- rano bez wejścia i bez wpisów z dziś — „Zacznij dzień na Lipowa 5” (zapisuje wejście, od niego liczą się godziny);
- w trakcie dnia — „Zrób zdjęcie” (aparat, zdjęcie jako wpis);
- po 15:00 z wpisem albo wejściem z dziś, albo po zapisanym wyjściu — „Zakończ dzień” (arkusz w 4 krokach);
- gdy następny etap to „Zakrycie instalacji”, a punkty po podejściu nie mają zdjęcia — „3 punkty bez zdjęcia” (karta na segmencie Punkty).

**Gdzie jest.** Reguły w czystej funkcji `src/lib/study/nextAction.ts` (`nextAction`, `pointsMissingPhoto`, `END_DAY_HOUR = 15`), przycisk w `src/components/study/SiteHome.tsx` (`site-home-main`, `data-kind`).

**Jak działa.** Widok zbiera stan: godzinę, rekord wejścia/wyjścia z dziś (`entryCheck`, klucz `recordKey(id budowy, dzień)`), wpisy budowy z dziś, etapy karty (`siteStages`) i punkty ze zdjęciem (`latestPointPhotos`). Kolejność reguł: zdjęcia przed zakryciem (później nie da się ich zrobić) wygrywają, chyba że wyjście już zapisane; potem koniec dnia, potem początek, na końcu zdjęcie. Akcje idą istniejącymi drogami: `enterEntryCheck` z komunikatem „Zapisano wejście: …” (jak w podpowiedzi przy budowie), `requestJournalReport({ endDay: true })`, `requestCardSection("punkty")`. Bez nowych danych.

**Ograniczenia.** Godzina liczona przy renderze — przycisk zmienia się po 15:00 dopiero przy następnym odświeżeniu widoku (np. nowy wpis, powrót na zakładkę). „Zrób zdjęcie” powtarza kafel „Zdjęcie” niżej — celowo: kafle trzymają stałe miejsca pod kciukiem, a główna akcja się zmienia.

**Testy.** `src/lib/study/nextAction.test.ts` (7 przypadków: pory dnia, wyjście, zakrycie z odmianą „punkt/punkty/punktów”), `e2e/site-home.spec.ts` (zegar ustawiony na 7:00 i 16:00 przez `page.clock`), axe i tryb jednej ręki bez zmian.

**Commit.** `003a57e6`, 2026-12-02.

## Praca — pasek dnia na Budowie (P1.2 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Pod główną akcją jedna linia: „Na budowie od 7:05 · Dziś: 3 zdjęcia, 2 wpisy · Próba do 12:00 · Dostawa jutro: Syfon 50”. Części bez danych znikają; pusty dzień nie pokazuje paska.

**Gdzie jest.** `src/lib/study/dayStrip.ts` (`dayStrip`), linia `site-home-day` w `src/components/study/SiteHome.tsx`.

**Jak działa.** Czas na budowie z rekordu wejścia/wyjścia (`entryCheck`), zdjęcia i wpisy z wpisów budowy z dziś, próba w toku z `test.startedAt` dowolnego wpisu budowy (koniec z `runEndsAt`; po czasie — „odczytaj wynik”), dostawa — najbliższy brak „Zamówione” z datą dostawy od dziś („dziś”, „jutro” albo data).

**Ograniczenia.** Bez zegara: „Próba do …” zmienia się na „odczytaj wynik” dopiero przy następnym renderze widoku.

**Testy.** `src/lib/study/dayStrip.test.ts`, `e2e/site-home.spec.ts` (pasek po „Zacznij dzień”).

**Commit.** `009da44a`, 2026-12-02.

## Praca — etap w 2 stuknięciach (P1.5 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Pod kartą budowy pigułka „Etap · Rozprowadzenie wody”. Stuknięcie odhacza bieżący (pierwszy niezrobiony) etap, pokazuje „Etap zrobiony: …” z „Cofnij”, a pigułka przechodzi na następny. Wcześniej: karta → Dziś → etap (3 stuknięcia).

**Gdzie jest.** `src/components/study/SiteHome.tsx` (`site-home-stage`, `markStage`), logika `toggleStage` (`stages.ts`) i `setSiteStages` (`siteActions.ts`) — te same co odhaczenie z arkusza wpisu.

**Jak działa.** „Cofnij” w dymku zastępuje osobne okno potwierdzenia (jak w arkuszu wpisu): pomyłka kosztuje jedno stuknięcie, a zwykły przypadek nie ma dodatkowego kroku. Zapis przez różnicę `base → next`, więc etap odhaczony w tym czasie na drugim telefonie zostaje.

**Testy.** `e2e/site-home.spec.ts` („etap w 2 stuknięciach…”), axe Budowy i cele 56 px w trybie jednej ręki bez zmian.

**Commit.** `f5c8cc3d`, 2026-12-02.

## Praca — brak materiału w 2 stuknięciach (P1.4 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** W panelu „Braki materiału” nad polem wpisu są pigułki częstych pozycji (do 6). Stuknięcie dopisuje brak; gdy ta pozycja już czeka (brakuje albo zamówiona), zwiększa jej ilość o jeden („2 szt.” → „3 szt.”, pusta → „2”). Dymek „Dodano brak: … · ilość” ma „Cofnij”. „Brak” na Budowie ustawia fokus na pierwszej pigułce, nie na polu tekstu — klawiatura nie zasłania listy. Dyktowanie i wpis ręczny zostają.

**Gdzie jest.** `frequentShortages`, `bumpShortage`, `bumpQty` w `src/lib/study/shortages.ts`; pigułki (`shortage-quick`, nazwa „+1: Syfon 50”) w `src/components/study/SiteShortagesPanel.tsx`; fokus w `SiteHome.tsx`.

**Jak działa.** Częstość liczona z braków wszystkich budów, także dostarczonych (to historia zakupów), nazwy porównywane bez wielkości liter i podwójnych spacji, remis rozstrzyga ostatnio dopisana. Bez nowych danych — tylko odczyt list kart. Zapis przez różnicę jak przy innych zmianach braków.

**Katalog (B2.8 planu końcowego, 2026-12-17).** Gdy historii braków jest mało (pierwsza budowa), pigułki dopełnia katalog wybranego systemu (`useCatalogPrefs`): dwie rury i kształtki rozmiaru (`catalogPipes`, `catalogFittings`) — `shortageSuggestions` w `shortages.ts`, najpierw częste z historii, bez powtórek, do 6. Test: `shortages.test.ts` („B2.8”).

**Ograniczenia.** Podpowiedzi biorą katalog z ustawionego systemu i rozmiaru (jak pigułki kształtek we wpisie), nie z instalacji tej budowy.

**Testy.** `src/lib/study/shortagesQuick.test.ts`, `e2e/site-home.spec.ts` („brak w 2 stuknięciach”), `site-shortages`, `site-card-mobile` bez zmian.

**Commit.** `1265defd`, 2026-12-02.

## Praca — serie zdjęć (P1.3 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Zdjęcia z szybkiego przycisku (Budowa, Dziennik, karta) zrobione w ciągu 10 minut na tej samej budowie łączą się w jeden wpis — do 5 zdjęć we wpisie. Wpis z kilkoma zdjęciami i bez tekstu ma w menu „Rozdziel zdjęcia”: każde zdjęcie staje się osobnym wpisem (z „Cofnij”).

**Gdzie jest.** Reguły w `src/lib/study/photoSeries.ts` (`photoSeriesTarget`, `isPhotoOnly`, `splitPhotoEntry`, `PHOTO_SERIES_MS`), zapis w `src/lib/study/photoEntry.ts` (`addPhotoEntry` dopisuje do serii, `splitPhotoSeries`), menu w `src/components/study/JournalItemMenu.tsx` (`journal-split`).

**Jak działa.** Do serii trafia zdjęcie tylko wtedy, gdy ostatni wpis tej budowy (po `added`) to „samo zdjęcie” — bez tekstu, etapu, punktu, próby, materiału, nagrań i podpisów — tego samego autora, zapisany najwyżej 10 minut temu i z miejscem na zdjęcie. Zdjęcie z etapem albo podpisem (np. przed zakryciem) zawsze daje nowy wpis. Rozdzielenie zostawia pierwsze zdjęcie w wpisie, a nowe wpisy dostają czas o milisekundę późniejszy, żeby kolejność na osi została jak w serii. To samo zdjęcie dwa razy (ten sam skrót w magazynie) nie dubluje klucza. Bez nowych pól.

**Ograniczenia.** Opis dopisany do serii kończy ją (wpis z tekstem nie przyjmuje kolejnych zdjęć) i wyłącza „Rozdziel zdjęcia”. Seria między dwoma telefonami się nie łączy (inny autor).

**Testy.** `src/lib/study/photoSeries.test.ts`, `e2e/site-home.spec.ts` („serie zdjęć…”); dotychczasowe e2e zdjęć (`journal-photos`, `photo-*`, `site-handover`, `study`) — 56/56.

**Commit.** `bb80d213`, 2026-12-02.

## Praca — roboty dodatkowe i decyzje inwestora (P2.1, P2.2 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Karta budowy → Pieniądze → „Roboty dodatkowe”: opis i kwota (puste = wg stawki), akceptacja klienta podpisem palcem na ekranie albo „Zgoda SMS” (szkic wiadomości z kwotą, potem „Klient zgodził się (SMS)”). Zaakceptowane z kwotą wchodzą jako pozycje do rozliczenia budowy i do należności (także na budowie bez wybranego sposobu rozliczenia); czekające i „wg stawki” są ostrzeżeniami. Na fusze (zlecenie własne, bez segmentu Pieniądze) panel robót jest w „Zlecenie własne” pod wyceną, a przycisk „Z robót dodatkowych” dopisuje zaakceptowane z kwotą jako robociznę „Roboty dodatkowe: …, 1 kpl.” — z wyceny trafiają na fakturę jak każda pozycja. Karta → Dziś → „Decyzja inwestora”: co ustalono i kto zdecydował. Na osi dziennika pieczątki „DECYZJA · …” i „180 zł · PODPISANE / ZGODA SMS / CZEKA NA ZGODĘ”.

**Gdzie jest.** Pola wpisu w `src/lib/study/journalEntry.ts` (`decidedBy`, `extraWork`, `workAmount`, `workAccepted`, `workAcceptVia`, `workSignature`; `cleanNoteMarks`), akcje `addMarkedNote` i `setWorkAccepted` w `journalActions.ts`, `extraWorks.ts` (`siteExtraWorks`, `extraWorkSms`), rozliczenie `billing.ts` (`extras`, pozycja `kind: "extra"`), pozycje wyceny `itemsFromExtraWorks` w `quoteFromSite.ts` (przycisk w `QuoteFromSite.tsx`), panel w `SiteJobPanel.tsx`, widoki `SiteExtraWorksPanel.tsx`, `SiteDecisionButton.tsx`, pieczątki w `JournalItem.tsx`.

**Jak działa.** Oba rodzaje to zwykła notatka z dodatkowymi polami — bez nowego rodzaju wpisu, bo starsza wersja odrzuca nieznany `kind` (`cleanEntry`), a nieznane pola mapy wpisu zostawia (zasada 5 `docs/dane-wersje.md`), więc `SCHEMA_VERSION` bez zmian. Edycja wpisu w arkuszu zachowuje te pola (`updateJournalEntry`). Podpis to PNG w `imageStore`; klucz jest w `journalRefsIn` (odśmiecanie go nie usuwa) i nie jedzie w paczce `.budowa` (dane osobowe, jak podpis protokołu). Kwota w złotych, jak reszta rozliczenia. Wpis z pieczątką zapisuje się jednym zapisem (`addEntryWith`), więc inne urządzenie nie widzi chwilowo zwykłej notatki. Link SMS idzie przez `generateSMSLink` (oczyszczony numer). Niezaakceptowanych robót nie proponujemy do wyceny; drugi raz ta sama pozycja nie wchodzi (porównanie nazw jak w „Z punktów”).

**Wg stawki (B2.10 planu końcowego, 2026-12-17).** Zaakceptowane roboty bez kwoty wchodzą do wyceny („Z robót dodatkowych”) jako „… (wg stawki)” — 1 h × stawka godzinowa budowy (`rate` karty, `itemsFromExtraWorks` w `quoteFromSite.ts`); liczbę godzin poprawia się w wycenie. Test: `quoteFromSite.test.ts` („B2.10”).

**Ograniczenia.** Bez stawki godzinowej budowy roboty „wg stawki” dalej nie przechodzą do wyceny (komunikat „bez ceny”). Starsza wersja aplikacji pokaże je jako zwykłą notatkę. Decyzja bez podpisu (opcjonalny w planie — nie zrobiony).

**Testy.** `src/lib/study/journalMarks.test.ts`, `src/lib/study/extraWorks.test.ts`, `src/lib/study/quoteFromSite.test.ts`, `e2e/site-extra-works.spec.ts` (z axe panelu; drugi test: fucha → podpis → „Z robót dodatkowych”).

**Commit.** `2f8600e6`, 2026-12-02; wycena i poprawki z przeglądu — następny commit, 2026-12-02.

## Praca — historia zmian wpisu (P2.3 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Poprawka wpisu dziennika zapisanego ponad 24 h wcześniej zostawia poprzednią wersję. Na wpisie pojawia się „edytowano 3.12”; stuknięcie rozwija poprzednie wersje od najnowszej: do kiedy obowiązywała, rodzaj, data wpisu, autor i treść. Poprawki z tego samego dnia (literówki) nie tworzą historii (decyzja PB-4). Najwyżej 5 wersji na wpis.

**Gdzie jest.** `src/lib/study/entryVersions.ts` (`versionBeforeEdit`, `indexVersions`, `versionKeysOverLimit`, `cleanVersion`, `ENTRY_VERSIONS_MAX`, `VERSION_AFTER_MS`), mapa i indeks w `src/lib/study/yStudy.ts` (`updateEntry(entry, card, version)`, `entryVersions`, `subscribeVersions`), wywołanie w `updateJournalEntry` (`journalActions.ts`), hook `useEntryVersions` (`studyProjection.ts`), widok `src/components/study/EntryVersions.tsx` w wierszu `JournalItem.tsx`.

**Jak działa.** Wersje leżą w osobnej mapie Yjs `studyEntryVersions` pod kluczem `wpis␁czas zastąpienia` (wartość: `text`, `kind`, `at`, `by`). Nie w polu wpisu, bo tekst do 2000 znaków nie mieści się w limicie nieznanych pól (512 B, `pickExtra`) i starsza wersja aplikacji gubiłaby historię przy każdej edycji; osobnej mapy starsza wersja nie dotyka, więc `SCHEMA_VERSION` bez zmian. Klucz na wersję — dwa telefony poprawiające ten sam wpis offline dopisują dwie wersje. Wersja zapisuje się w tej samej transakcji co poprawka, a nadmiar ponad 5 usuwa się w tej transakcji deterministycznie (najstarsze `savedAt`, remis po kluczu). 24 h liczy się od `added` (moment zapisu), nie od `at`, które można cofnąć. Wersję tworzy zmiana treści, rodzaju albo daty wpisu. Indeks wersji ma własnych słuchaczy — zmiana historii nie przelicza stanu Pracy. Usunięcie budowy (`cutSite`, A1) zabiera wersje jej wpisów i „Cofnij” je oddaje.

**Ograniczenia i pułapki.**
- Historii nie ma w kopii JSON (Praca trafia tam przez `yStudy.dump()`, które jej nie obejmuje) ani w paczce `.budowa`. Jest w dokumencie Yjs: synchronizuje się i trafia do dziennych migawek OPFS.
- Usunięcie pojedynczego wpisu zostawia jego wersje (najwyżej 5), żeby „Cofnij” je oddało; widok pokazuje wersje tylko istniejących wpisów.
- Zmiany robione poza arkuszem (odhaczenie problemu, opis rozwiązania, podpis robót dodatkowych) nie tworzą wersji — historia dotyczy tego, co wpisano.

**Testy.** `src/lib/study/entryVersions.test.ts` (reguła 24 h, `added`, limit, czyszczenie), `src/lib/study/entryVersions.store.test.ts` (jeden zapis, 5 najnowszych, usunięcie budowy i „Cofnij”), `src/lib/docMapsInventory.test.ts` (kategoria nowej mapy), `e2e/journal-versions.spec.ts` (poprawka w arkuszu, znacznik, rozwinięcie, axe).

**Commit.** `238da13c`, 2026-12-02.

## Praca — dziennik budowy w PDF (P2.4 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Karta budowy → Papiery → „Dziennik budowy (PDF)”: okno z zakresem dni (domyślnie cała budowa), przełącznikiem „Miniatury zdjęć” i podsumowaniem („1.12.2026 – 3.12.2026: 3 dni, 3 wpisy, 0 zdjęć”). PDF ma nagłówek firmy, budowę z adresem i inwestorem, okres i liczby, a potem dzień po dniu: data z dniem tygodnia, osoby (autorzy wpisów), wpisy z godziną i rodzajem, szczegóły (kształtki, rury, próba, rozwiązanie problemu) i miniatury zdjęć 4 w rzędzie. Decyzje inwestora i roboty dodatkowe (kwota i sposób akceptacji) są pogrubione. W stopce każdej strony jest odcisk dokumentu, a pod nagłówkiem zastrzeżenie, że to dziennik wykonawcy, nie dziennik budowy z Prawa budowlanego.

**Gdzie jest.** Model `src/lib/study/siteDiary.ts` (`buildSiteDiary`, `DIARY_NOTICE`, `diaryFingerprintSource`), PDF `src/lib/study/siteDiaryPdf.ts` (`buildSiteDiaryPdf`, `siteDiaryPdfName`), miniatury `PdfWriter.thumbnails` w `pdfWriter.ts`, okno `src/components/study/SiteDiaryDialog.tsx` (`DIARY_PDF_PHOTOS_MAX`), przycisk w `SiteCardDialog.tsx`.

**Jak działa.** `buildSiteDiary` to czysta funkcja na wpisach budowy (`entrySiteId`) w zakresie dni `dayKey` — wspólny `PdfWriter` z raportem dnia (`reportPdf`) i protokołem, ta sama czcionka i numeracja stron. Odcisk SHA-256 jak w B4.4: liczony z `diaryFingerprintSource` (model dziennika z kluczami zdjęć i nazwą firmy), zapisany w `fingerprintStore` jako „dziennik budowy”, więc Ustawienia → sprawdzanie odcisku go rozpoznają. Generator, czcionki i odcisk ładują się dopiero przy „Utwórz PDF” (`import()`), więc nic nie trafia do paczki startowej. Udostępnianie jak przy protokole (`sharePdf`: arkusz systemowy albo pobranie).

**Ograniczenia i pułapki.**
- Najwyżej 80 miniatur w jednym pliku (`DIARY_PDF_PHOTOS_MAX`); przy więcej komunikat po zapisie radzi zawęzić daty albo wziąć paczkę ZIP.
- Zdjęcia, których bajty jeszcze nie dotarły z innego urządzenia, są pomijane bez komunikatu.
- Wersje wpisów (P2.3) nie trafiają do PDF — dziennik pokazuje treść aktualną.
- Karta budowy montuje okno dopiero przy pierwszym otwarciu (`diaryMounted` w `SiteCardDialog.tsx`), bo okno składa cały dziennik budowy przy każdym renderze; daty formatuje jeden `Intl.DateTimeFormat` na moduł (2026-12-07, pomiar w `docs/PERFORMANCE.md`).

**Testy.** `src/lib/study/siteDiary.test.ts` (dni i zakres, osoby, szczegóły, wyróżnienia; PDF na atrapie jsPDF: nagłówek, zastrzeżenie, miniatury, stopka), `e2e/site-diary-pdf.spec.ts` (zakres i walidacja dat, podsumowanie, axe okna, pobrany plik `%PDF-`).

**Commit.** `883390db`, 2026-12-02.

## Praca — pary zdjęć „przed i po” punktu (P2.5 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Punkt z odhaczonym białym montażem, który ma zdjęcie sprzed montażu (etap przed zakryciem: podejście, próba) i zdjęcie od montażu, pokazuje w wierszu punktu (karta budowy → Punkty) dwie miniatury „przed → po” zamiast jednej ostatniej. PDF protokołu odbioru ma sekcję „Punkty — przed zakryciem i po montażu”: każda para w jednym rzędzie, z podpisem „Łazienka — Umywalka: przed zakryciem, 1.12.2026” i „…: po montażu, 2.12.2026”.

**Gdzie jest.** `pointPhotoPairs` i `PointShot` w `src/lib/study/points.ts`; pole `pair` punktu protokołu w `handover.ts` (`handoverPoints`); `pairPhotos` w `handoverPdf.ts`; wczytanie zdjęć par w `pdfHandover` (`useSiteCardActions.ts`); miniatury w `SitePointsPanel.tsx` (`data-testid="point-photo-pair"`).

**Jak działa.** Granicą jest data odhaczenia montażu, który zakrywa robotę (`coverStep` w paczce branży: biały montaż albo osprzęt): „przed” to ostatnie zdjęcie punktu z wpisu wcześniejszego, „po” — ostatnie z wpisu od tej chwili. Z wpisu bierzemy jego ostatnie zdjęcie, jak `latestPointPhotos`. Bez montażu albo bez zdjęcia po którejś stronie para nie powstaje i wiersz pokazuje jedną miniaturę jak dotąd. Bez nowych pól — para wynika z wpisów (`point`) i kroków punktu. Podpisy par wchodzą do odcisku protokołu (B4.4).

**Ograniczenia i pułapki.**
- Cofnięcie montażu zdejmuje parę (granica znika); ponowne odhaczenie ustawia nową datę i może przesunąć zdjęcia między „przed” i „po”.
- Problemy mają swoje „przed i po naprawie” (`after`) — to osobny mechanizm, nie ta para.

**Testy.** `src/lib/study/points.test.ts` (wybór zdjęć, brak pary), `src/lib/study/handover.test.ts` (para w modelu protokołu), `src/lib/study/pdfBuilders.test.ts` (sekcja par w PDF), `e2e/point-photo-pair.spec.ts` (zdjęcie, montaż, zdjęcie — para w wierszu, axe).

**Commit.** `56438c6c`, 2026-12-02.

## Praca — pogoda we wpisie (P2.6 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Ustawienia → Praca → „Pogoda we wpisach” (domyślnie wyłączone, decyzja PB-2). Po włączeniu wpisy z ostatnich 3 dni na budowach z zapisaną lokalizacją dostają temperaturę i opad z godziny wpisu, np. „4,5°C · 0,3 mm” albo „-2°C · bez opadu” — jako dane modelu pogodowego Open-Meteo, nie pomiar na budowie (tak opisane w Ustawieniach, w wierszu wpisu dla czytnika ekranu i w PDF). Wartość jest w wierszu wpisu i w PDF dziennika budowy (P2.4), z uznaniem autorstwa danych (CC BY 4.0) na końcu dokumentu.

**Gdzie jest.** `src/lib/study/weather.ts` (`weatherUrl`, `parseWeather`, `weatherAt`, `weatherJobs`, `weatherLabel`), `src/lib/study/weatherPrefs.ts` (klucz `kaczy.study.weather.v1`), `src/components/study/WeatherFill.tsx` (zamontowany w `StudyView`), pola `wTemp`/`wRain` i `cleanWeather` w `journalEntry.ts`, `setEntryWeather` w `journalActions.ts`, przełącznik w `GeneralSettings.tsx`, wyświetlanie w `JournalItem.tsx` i `siteDiary.ts`.

**Jak działa.** `WeatherFill` działa przy otwartej Pracy, w sieci i tylko po włączeniu. `weatherJobs` grupuje wpisy bez pogody po budowie i dniu (najwyżej 10 na przejście); wpis musi mieć co najmniej 2 h, żeby jego godzina się skończyła. Na każdą parę idzie jedno zapytanie w sesji (także nieudane — bez pętli przy błędzie sieci) do `https://api.open-meteo.com/v1/forecast` z `hourly=temperature_2m,precipitation`, `start_date` = dzień wpisu, `end_date` = dzień następny (opad godziny 23 jest w znaczniku północy) i `timeformat=unixtime`. Współrzędne są zaokrąglone do 0,05° (ok. 5 km — siatki modeli mają 1–11 km, a dokładniejsze współrzędne razem z IP mogłyby wskazać posesję klienta), zapytanie bez ciasteczek i bez `Referer`, z limitem czasu 10 s i odpowiedzią do 64 KB, przez `endpointFetch` (CSP bez zmian: `connect-src https:`). Temperatura pochodzi z pełnej godziny wpisu, opad z sumy tej godziny (w Open-Meteo opad w znaczniku `t+1` dotyczy godziny `[t, t+1)`); bez tej wartości nic nie zgadujemy. Po odpowiedzi stan wpisów jest czytany na nowo, a `setEntryWeather` zapisuje tylko, gdy data i budowa wpisu się nie zmieniły. Wynik trafia do wpisu jako dwa proste pola liczbowe — starsza wersja aplikacji je zachowuje (limity `pickExtra`), więc `SCHEMA_VERSION` bez zmian. Zapis nie tworzy wersji P2.3. Poprawka treści w arkuszu zostawia pogodę, a zmiana daty wpisu ją zdejmuje i pogoda pobiera się na nowo. Dwa telefony mogą wpisać te same wartości — zapis jest idempotentny.

**Ograniczenia i pułapki.**
- To dane modelu, nie pomiar — w sporze o termin są wskazówką, nie dowodem. Wpis dodany po pobraniu dla tego dnia w tej samej sesji nie dostanie pogody do ponownego otwarcia aplikacji.
- Open-Meteo widzi przybliżoną lokalizację budowy, datę wpisu i adres IP telefonu — dlatego funkcja jest domyślnie wyłączona i opisana w Ustawieniach; granica zaufania w `docs/model-zagrozen.md` §2.
- Darmowe API Open-Meteo jest przeznaczone do użytku niekomercyjnego — decyzja właściciela w planie (`docs/plan-co-zostalo-2026-12-02.md`).
- Budowa bez zapisanej lokalizacji (`geo` karty) nie dostaje pogody.

**Testy.** `src/lib/study/weather.test.ts` (adres i zaokrąglenie, parsowanie, godzina wpisu bez zgadywania opadu, zadania tylko po skończonej godzinie, czyszczenie, etykieta), `e2e/journal-weather.spec.ts` (wyłączone — brak zapytań; włączone — wpis z pogodą po 3 h, zaokrąglone współrzędne; Open-Meteo podstawione; axe WCAG 2.2 AA na wpisie z pogodą). Przegląd `security-reviewer` 2026-12-02: do przyjęcia, uwagi W1, D1–D4, I1, I2 wprowadzone; D5 (dwa telefony mogą zapisać temperaturę i opad z różnych przebiegów modelu) przyjęte.

**Commit.** `203f1c1d`, 2026-12-02.

## Praca — protokoły prób szczelności: woda, c.o., kanalizacja, gaz (P3.1, P3.2 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Wpis z zakończoną próbą (minutnik B3.1 albo protokół wpisany ręcznie) ma w menu „⋯” pozycję „Protokół próby”. Okno: rodzaj instalacji (Woda, C.o., Kanalizacja, Gaz — domyślnie z medium próby), zdjęcie manometru z aparatu („Zrób zdjęcie”, PR4 — trafia od razu do wpisu) albo wybrane spośród zdjęć wpisu, osoba podpisująca (inwestor albo kierownik) i podpis palcem; „Zapisz” albo „PDF protokołu”. PDF w układzie protokołu odbioru: firma, tytuł „Protokół z próby szczelności instalacji …”, budowa z adresem i inwestorem, data i godzina, medium, przebieg (ciśnienie początkowe i końcowe, czas, spadek), odczyty minutnika, wynik, uwagi z treści wpisu, zdjęcie manometru, pola podpisów i odcisk dokumentu w stopce (B4.4). Kanalizacja ma tylko czas obserwacji. Gaz (decyzja PB-5) to sam formularz: bez spadku, bez odczytów i bez wyniku — puste miejsce na wynik i uwaga, że aplikacja nie ocenia próby gazowej, a wynik wpisuje i potwierdza osoba z uprawnieniami.

**Gdzie jest.** Model `src/lib/study/testProtocol.ts` (`buildTestProtocol`, `testPressures`, `defaultSystem`, `TEST_SYSTEMS`, `GAS_NOTICE`), PDF `src/lib/study/testProtocolPdf.ts`, okno `src/components/study/TestProtocolDialog.tsx`, pozycja menu w `JournalItemMenu.tsx`, pola wpisu i `cleanTestMarks` w `journalEntry.ts`, `setTestProtocol` w `journalActions.ts`, podpis w `journalRefsIn` (`journalRefs.ts`).

**Jak działa.** Wspólny model to istniejący `PressureTest` wpisu (P3.2: „wspólny model z typem próby”) plus pola wpisu `testSystem`, `testPhoto`, `testSigner`, `testSigned`, `testSignature` — proste wartości w limitach `pickExtra`, więc starsza wersja je zachowuje i `SCHEMA_VERSION` bez zmian. Ciśnienia: z odczytów minutnika (pierwszy i ostatni), a bez nich z ciśnienia próbnego i spadku. Zdjęcie manometru musi być jednym ze zdjęć wpisu (`cleanTestMarks` odrzuca inne), więc nie ma nowej drogi zapisu zdjęć; podpis to PNG w `imageStore`, chroniony przed odśmiecaniem jak podpis robót dodatkowych. Poprawka wpisu w arkuszu zostawia pola protokołu, dopóki wpis ma próbę i to zdjęcie. Moment podpisu zmienia się tylko przy nowym podpisie albo innej osobie.

**Ograniczenia i pułapki.**
- Brak norm i wymaganych ciśnień dla c.o. i wody — protokół przepisuje to, co zmierzono; ocenę zostawia wykonawcy.
- Zdjęcie manometru trzeba najpierw dodać do wpisu („Edytuj wpis”); okno nie ma własnego aparatu.
- Kodu odcisku protokołu próby nie ma w paczce `.budowa` ani w kopii — jak przy innych PDF, odcisk zostaje na telefonie wystawcy.

**Testy.** `src/lib/study/testProtocol.test.ts` (ciśnienia, tytuły, kanalizacja, gaz bez wyniku; PDF na atrapie jsPDF), `src/lib/study/testProtocol.store.test.ts` (czyszczenie pól, zapis z podpisem, zachowanie przy poprawce, odwołanie podpisu, moment podpisu), `src/lib/imageWriters.test.ts` (nowy zapis obrazu), `e2e/test-protocol.spec.ts` (instalacja, uwaga przy gazie, osoba, axe, pobrany PDF, zapamiętanie).

**Commit.** `2caa9dbe`, 2026-12-02.

## Praca — lista kontrolna przed odbiorem i odbiór częściowy (P3.3, P3.4 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** P3.3: wpis przypięty do etapu „Odbiór” pokazuje w arkuszu listę kontrolną (mechanizm szablonów etapów): zawory odcinające opisane, syfony zalane wodą, baterie bez przecieków, izolacje rur kompletne, zdjęcia wszystkich punktów, instrukcje i karty gwarancyjne przekazane. Odhaczona pozycja to linia „✓ …” w treści wpisu, a protokół odbioru (wydruk, tekst, PDF) ma sekcję „Lista kontrolna przed odbiorem” z ☑/☐. P3.4: w Papierach, gdy budowa ma co najmniej dwa pomieszczenia, „Zakres protokołu odbioru” — „Cała budowa” albo wybrane pomieszczenia. Protokół częściowy ma tytuł „Protokół odbioru częściowego…”, wiersz „Zakres odbioru: …”, punkty i zdjęcia tylko z wybranych pomieszczeń.

**Gdzie jest.** `acceptanceChecklist` i rozszerzony szablon `odbior` w `src/lib/study/stageTemplates.ts`; pola `checklist` i `scope`, parametr `scopeRooms` i `handoverTitle` w `handover.ts`; sekcje w `HandoverPaper.tsx` i `handoverPdf.ts`; wybór zakresu w `SiteCardDialog.tsx`; parametr zakresu w `shareHandover`/`pdfHandover` (`useSiteCardActions.ts`).

**Jak działa.** Etap odbioru to etap wbudowany `odbior` albo własny z „odbiór” w nazwie (`stageTemplate`). Pozycja jest odhaczona, gdy którykolwiek wpis tego etapu ma jej linię „✓” — bez nowych pól danych. Zakres to stan okna (nie zapisuje się): filtruje pomieszczenia, punkty i zdjęcia (tylko wpisy z punktem w zakresie, więc zdjęcia ogólne budowy nie wchodzą do protokołu częściowego). Próby szczelności, spadki i otwarte uwagi zostają z całej budowy — nie są przypisane do pomieszczeń.

**Ograniczenia i pułapki.**
- Zakres tylko po pomieszczeniach, nie po etapach (etapy dotyczą całej budowy); próby i uwagi w protokole częściowym są z całej budowy.
- Zakres wraca do „Cała budowa” po zamknięciu karty.
- Wpisy z dawną krótszą listą „Odbiór” (dwie pozycje) liczą się tylko w pozycjach o tej samej nazwie.

**Testy.** `src/lib/study/stageTemplates.test.ts` (lista z linii ✓, budowa bez etapu odbioru), `src/lib/study/handover.test.ts` (zakres: pomieszczenia, punkty, zdjęcia, tytuł), `e2e/site-handover.spec.ts` („odbiór częściowy (P3.4) i lista kontrolna przed odbiorem (P3.3) na wydruku”, z axe WCAG 2.2 AA na wyborze zakresu).

**Commit.** `85b4d083`, 2026-12-02.

## Praca — filtry osi dziennika (P4.1 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Pigułki rodzaju nad osią dziennika mają dwie nowe: „Decyzje” (P2.2) i „Roboty dodatkowe” (P2.1). Po wybraniu budowy pojawia się rząd „Filtry budowy”: etap (lista etapów tej budowy), pomieszczenie (gdy budowa ma pomieszczenia z punktami — wpisy z punktem w tym pomieszczeniu) i pigułka „Ze zdjęciami”. Wybrany filtr zostaje po przeładowaniu i powrocie do dziennika, do zamknięcia karty przeglądarki.

**Gdzie jest.** `src/lib/study/journalView.ts` (`KindFilter` z `decision` i `extra`, pola `stage`, `room`, `photos` w `JournalFilter`, `filterJournal(…, roomOf)`, `cleanJournalFilter`), `src/components/study/StudyJournal.tsx` (pigułki, rząd `journal-site-filters`, `loadFilter`/`saveFilter`), klucz `PRACA.journalFilter` w `src/lib/storage/names.ts`.

**Jak działa.** Filtr jest czystą funkcją na wpisach; pomieszczenie wpisu wynika z jego punktu (`point`) i mapy punkt → pomieszczenie z `useSitePoints` wybranej budowy. Zmiana budowy zeruje etap i pomieszczenie. Pamięć w `sessionStorage` (`kaczy.study.journalFilter.v1`): odczyt przez `cleanJournalFilter`, więc stary albo uszkodzony zapis daje pusty filtr; prywatne okno bez `sessionStorage` — filtr tylko w pamięci.

**Ograniczenia i pułapki.**
- Etap i pomieszczenie tylko przy wybranej budowie (etapy i pomieszczenia są per budowa).
- Pomieszczenie widzi tylko wpisy przypięte do punktu (zdjęcia punktów, wpisy z karty punktu); zwykły wpis budowy nie ma pomieszczenia.

**Testy.** `src/lib/study/journalView.test.ts` („filtry osi (P4.1)”), `e2e/journal-filters.spec.ts` (decyzje, roboty dodatkowe, etap, ze zdjęciami, axe, przeładowanie).

**Commit.** `5dd53a70`, 2026-12-02.

## Praca — historia punktu i pomieszczenia (P4.2 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** W karcie budowy → Punkty stuknięcie w nazwę punktu otwiera „Wszystko o tym punkcie”, a ikona zegara w nagłówku pomieszczenia — „Historia: pomieszczenie”. Okno pokazuje od najstarszego: odhaczone kroki (podejście, próba, biały montaż), wpisy przypięte do punktu z treścią i miniaturami zdjęć (także zdjęć po naprawie), problemy ze stanem „otwarty” albo „rozwiązany” z opisem rozwiązania. W historii pomieszczenia przy każdej pozycji jest nazwa punktu.

**Gdzie jest.** `src/lib/study/pointHistory.ts` (`pointHistory`, `HistoryEvent`), `src/components/study/PointHistoryDialog.tsx`, wejścia w `SitePointsPanel.tsx`.

**Jak działa.** Czysta funkcja na wpisach (`point`) i krokach punktów (`steps`) — bez nowych danych. Przy tym samym momencie krok idzie przed wpisem.

**Ograniczenia i pułapki.**
- Braki materiału nie są przypisane do punktów, więc ich w historii nie ma (plan wymieniał „braki”).
- Wpis budowy bez punktu nie trafia do historii punktu ani pomieszczenia.

**Testy.** `src/lib/study/pointHistory.test.ts`, `e2e/point-photo-pair.spec.ts` (historia punktu po zdjęciach i montażu, axe okna, historia pomieszczenia).

**Commit.** `78de74f8`, 2026-12-02.

## Praca — kalendarz budowy (P4.3 planu Budowa i Dziennik, 2026-12-02)

**Co robi.** Gdy w dzienniku wybrana jest budowa, nad osią jest zwinięty „Kalendarz budowy”: miesiąc (od poniedziałku) ze strzałkami, dni z wpisami jako przyciski z liczbą wpisów i znacznikami D (decyzja), + (roboty dodatkowe), ! (otwarty problem). Stuknięcie dnia przewija oś do tego dnia i ustawia na nim fokus. Kalendarz pokazuje to, co przeszło przez filtry osi (P4.1).

**Gdzie jest.** `src/lib/study/siteCalendar.ts` (`monthGrid`, `latestMonth`, `shiftMonth`), `src/components/study/SiteCalendar.tsx`, wstawienie w `StudyJournal.tsx` (`calendarEntries`).

**Jak działa.** Czysta funkcja na wpisach widocznych na osi; klucz dnia ten sam co dni osi (`dayKey`, atrybut `data-journal-day`). Start na miesiącu ostatniego wpisu. Przewijanie bez animacji przy ograniczonym ruchu. Plan wskazywał `dayDots.ts`, ale ten moduł liczy kropki przypomnień w Kalendarzu, nie wpisy — stąd osobny model.

**Ograniczenia i pułapki.**
- Tylko przy wybranej budowie (wtedy oś pokazuje całą historię, więc każdy dzień kalendarza ma swoją sekcję na osi).
- Dni spoza miesiąca są puste.

**Testy.** `src/lib/study/siteCalendar.test.ts`, `e2e/journal-filters.spec.ts` („kalendarz budowy (P4.3)”: etykieta dnia, fokus na dniu osi, axe).

**Commit.** `4d4593e8`, 2026-12-02.

## Praca — jakość planu Budowa i Dziennik (P5.1, P5.2, P5.5, 2026-12-03)

**Co robi.** Zamyka plan `docs-zrobione/plan-praca-budowa-dziennik-2026-12-01.md` od strony testów: miary stuknięć dla nowych ścieżek i sprawdzenie dostępności nowych ekranów.

**Jak działa.**

- P5.1: `e2e/workday.spec.ts` dostał kroki „roboty dodatkowe z podpisem” i „protokół próby do wysłania” oraz test pierwszego uruchomienia z przykładową budową. Wyniki w rozdziale „test „dzień hydraulika”” wyżej.
- P5.2: axe (WCAG 2.2 AA) jest na każdym nowym ekranie planu: przykładowa budowa (`site-home.spec.ts`), roboty dodatkowe (`site-extra-works.spec.ts`), historia wersji wpisu (`journal-versions.spec.ts`), dziennik PDF (`site-diary-pdf.spec.ts`), pary przed/po i historia punktu (`point-photo-pair.spec.ts`), pogoda we wpisie (`journal-weather.spec.ts`), protokół próby (`test-protocol.spec.ts`), wybór zakresu odbioru (`site-handover.spec.ts`), filtry i kalendarz osi (`journal-filters.spec.ts`). Miniatury w interfejsie mają opisy: „Przed zakryciem: …”, „Po montażu: …” (`SitePointsPanel.tsx`), „Zdjęcie N, data” (`PointHistoryDialog.tsx`), „Zdjęcie: etap” w wydruku protokołu (`HandoverPaper.tsx`).
- P5.5: każda funkcja planu ma własny rozdział w tym pliku (P0.1–P4.3 wyżej).

**Ograniczenia.** PDF-y (`pdfWriter.ts`, jsPDF) nie są oznaczone strukturą (tagged PDF), więc obraz nie ma tekstu alternatywnego dla czytnika. Zamiast niego każde zdjęcie i miniatura ma widoczny podpis tekstem pod spodem (`photos`, `thumbnails`). Axe nie sprawdza PDF-ów. P5.3 (test z dwoma znajomymi) i P5.4 (QA telefonu) czekają na właściciela.

**Testy.** `e2e/workday.spec.ts`, `e2e/journal-weather.spec.ts` (też jedno ponowienie przeładowania przy `ERR_ABORTED`), `e2e/site-handover.spec.ts`.

**Commit.** `74549185`, 2026-12-03.

## Praca — „Funkcje próbne” we wpisie (R2.4 planu Praca 2026-11-15, 2026-12-03)

**Co robi.** Poziomica (pigułka „+ Spadek”), odczyt NFC („+ NFC” i ikona przy kodzie) i streszczenie AI („+ Streszczenie”) są w arkuszu wpisu tylko po włączeniu przełącznika „Funkcje próbne w Pracy” (Ustawienia → Ogólne → Funkcje w przygotowaniu). Domyślnie wyłączone. Kod kreskowy zostaje zawsze.

**Gdzie jest.** Flaga `workTrials` w `src/lib/featureFlags.ts` (`FEATURE_IDS`), opis w `src/components/settings/FeatureFlagsSettings.tsx`, warunek w `src/components/study/entry/EntryToolsSection.tsx` (`trials`). Wyszukiwarka Ustawień znajduje sekcję po słowach „funkcje próbne”, „poziomica”, „nfc”, „streszczenie” (`settingsIndex.ts`).

**Jak działa.**

- Flaga chowa tylko drogę do nowego pomiaru. Wpis, który ma już spadek, kod albo streszczenie, pokazuje te bloki w arkuszu i na osi dziennika bez względu na flagę (`entrySections` — sekcja z danymi jest widoczna).
- Otwarcie poziomicy, NFC albo streszczenia liczy licznik użycia Pracy (`useTrackUse`: `poziomica`, `nfc`, `streszczenie-ai`). Gdy R1.3 pokaże, że funkcja jest używana, można ją wyjąć spod flagi.
- Plan zakładał wyłączenie „jeśli R1.3 pokaże brak użycia”. Licznik nie mierzył tych trzech funkcji, więc domyślne wyłączenie przyjęto bez pomiaru (zgodnie z `docs/plan-co-zostalo-2026-12-02.md`, B1).

**Ograniczenia i pułapki.** Starsza wersja aplikacji odrzuca nieznany klucz `workTrials` z `kaczy.features.v1` (`cleanFeatureFlags`); po jej zapisie przełącznika flaga wraca do wyłączonej. Testy e2e narzędzi muszą włączyć flagę w `addInitScript` (`kaczy.features.v1`).

**Testy.** `e2e/journal-tools.spec.ts` (flaga włączona w `beforeEach`; test „R2.4: bez „Funkcji próbnych”…” sprawdza domyślne schowanie), `e2e/journal-sensors.spec.ts` (zapisane wartości widoczne bez flagi), `src/lib/featureFlags.test.ts`.

**Commit.** `f7b4025c`, 2026-12-03.

## Praca — poprawki z przejścia po ekranach na 390 px (2026-12-06)

**Co robi.** Przejście przykładowej budowy w emulacji telefonu (Budowa, karta budowy, Dziennik, arkusz wpisu, Klienci, Plany, Nauka) i poprawki tego, co przeszkadzało:
- **Braki materiału — licznik.** Nagłówek panelu mówi „1 brakuje · 1 w drodze” zamiast „2 w drodze lub brak”. Wcześniej karta budowy pokazywała „Braki 1” (tylko „brakuje”), a panel obok „2” — ta sama lista, dwie liczby.
- **Braki materiału — wiersz.** Przy pozycji „Zamówione” pole daty dostawy ściskało nazwę do jednego słowa w linii. Teraz data, status i „×” to jeden blok (`ml-auto`), który przy braku miejsca schodzi razem pod nazwę, wyrównany do prawej; nazwa ma co najmniej 10 rem.
- **Etapy i lista „Przed wejściem” — pole wyboru.** Niezaznaczone kółko etapu (`SiteStagesPanel.tsx`) i kratka listy (`EntryCheck.tsx`) miały ramkę `border-border` / `border-foreground/30`, prawie niewidoczną na papierze. Teraz `border-muted-foreground` — kontrast elementu nietekstowego co najmniej 3:1 (WCAG 1.4.11).
- **Autor wpisu w dzienniku.** Imię innej osoby stało na marginesie godziny (3,25 rem) i „pomocnik” obcinało się do „pomoc…”. Teraz jest za rodzajem wpisu: „Notatka · pomocnik” (`JournalItem.tsx`, `data-testid="entry-by"` ma samo imię).
- **Nauka — paski modułów.** Kolumna nazw ma `w-32` (`sm:w-40`) zamiast `w-28`, więc „Woda użytkowa” mieści się bez wielokropka.
- **Przykładowa budowa a przypomnienia.** Opis w rozdziale „Praca — przykładowa budowa”.
- **Quiz — objaśnienie po odpowiedzi.** Na telefonie przyklejone „Dalej” zasłaniało ostatnią odpowiedź, a objaśnienie i „Od nowa / Dobrze” zostawały pod dolnym paskiem. Po odpowiedzi `QuizPanel.tsx` przewija do oceny powtórki (albo objaśnienia, gdy oceny nie ma) z `scroll-mb-40` na telefonie; fokus idzie na „Dalej” z `preventScroll`. Przewijanie płynne tylko bez ograniczonego ruchu (`smoothBehavior`).
- **Dziennik — dwie grupy w pasku budów.** Pasek pod filtrami rodzaju miał jedną grupę „Budowa” z budowami i narzędziami („Zlecenia”, „Auto”, „Zakończ dzień”, „Kilometrówka”…). Teraz w tym samym przewijanym pasku są dwie grupy: „Budowa” (budowy, „Archiwum”, „+ Nowa budowa”) i „Narzędzia dziennika”. „Archiwum” przeszło przed „+ Nowa budowa”, bo to filtr listy budów.
- **Dziennik — godziny dnia.** Przycisk godzin w nagłówku dnia miał nazwę „<data>: godziny na budowach”, która zasłaniała widoczną wartość („3,5 + 6,5 h”) i powtarzała datę z nagłówka. Teraz nazwa to „Godziny na budowach: 3,5 + 6,5 h” albo „Podziel godziny między budowy” (WCAG 2.5.3).
- **Punkty — podłączenia.** Skrót „Z C K” miał dla czytnika nazwę „Strony: 3”. Teraz „Podłączenia: zimna woda, ciepła woda, kanalizacja” i ten sam tekst w `title` (`sidesName` w `points.ts`).

**Gdzie jest.** `src/components/study/SiteShortagesPanel.tsx`, `SiteStagesPanel.tsx`, `EntryCheck.tsx`, `JournalItem.tsx`, `StudyView.tsx` (`MasteryBars`), `QuizPanel.tsx`, `StudyJournal.tsx`, `SitePointsPanel.tsx`, `DailyReportNudge.tsx`, `src/components/PushScheduleSync.tsx`, `src/lib/study/siteKey.ts`, `src/lib/study/points.ts`.

**Ograniczenia i pułapki.**
- Zostawione świadomie: dwa przyciski „Nowy klient” / „Dodaj pierwszego klienta” w pustej kartotece (W5.4), „Nowa analiza” nad zakładkami (`PageActions`, nowy plan 1.1).
- Do decyzji właściciela: manifest ma 13 skrótów, a Chrome czyta 10 — „Dziś”, „Przypomnienia” i „Na dziś” (`/widget`) nigdy się nie pokazują, a w konsoli jest ostrzeżenie. `e2e/grid-reminder-key.spec.ts` wymaga skrótu `/widget`, więc nic nie zmienione.
- `e2e/site-home.spec.ts` „kolejka zdjęć…” pomija WebKit: Playwright WebKit na Windowsie nie zapisuje `File` w IndexedDB (transakcja kończy się błędem `null`). Kolejkę sprawdza Chromium i `photoQueue.test.ts`.

**Testy.** `e2e/site-shortages.spec.ts` (nowy napis licznika), `e2e/author.spec.ts` (autor przy rodzaju wpisu), `src/lib/study/demoSite.test.ts` (wpisy przykładu bez raportu dnia), `src/lib/study/points.test.ts` („podłączenia punktu”), `e2e/site-hours.spec.ts` (nowe nazwy przycisku godzin); e2e `site-home`, `site-stages`, `site-card-mobile`, `site-sections`, `entry-check`, `study`, `touch-targets`, `workday`, `journal-weeks` zielone.

**Commit.** `f281208b` i `9a85c484`, 2026-12-06.

## Praca — Nauka do ukrycia (D-2 / W2.4 planu „Praca w pracy”, 2026-12-06)

**Co robi.** Ustawienia → Wygląd → Układ → „Działy na pasku” ma przełącznik „Nauka (zakładka Pracy)”, domyślnie włączony. Wyłączony chowa zakładkę Nauka, licznik „N/18 tematów” i „Na dziś” w nagłówku Dziennika oraz kartę „Powtórki na dziś” na Dziś. Postęp, pytania i powtórki zostają w danych. Razem z ukrytymi Planami pasek Pracy ma trzy zakładki (Budowa, Dziennik, Klienci) i mieści się na 390 px.

**Gdzie jest.** `src/lib/study/tab.ts` (`learnShownStore`, `useLearnShown`), `src/components/study/StudyView.tsx` (`visible`, warunkowa zakładka i treść Nauki, nagłówek Dziennika), `src/components/review/TodayStudyCard.tsx` (sprawdzenie w leniwie ładowanej karcie — nic nie dochodzi do paczki startowej), `src/components/settings/AppearanceSettings.tsx`.

**Jak działa.** Nauka to zakładka, nie dział (`View`), więc nie weszła do `HIDEABLE_VIEWS` — ma własny klucz. Zapamiętana zakładka nauki (`quiz`, `board`, `list`) przy ukrytej Nauce wraca do Budowy; ukryte Plany wracają do Quizu, a gdy i Nauka jest ukryta — do Budowy. Przejście do quizu przy ukrytej Nauce (`?powtorka=1`, „Ćwicz” z tematu, statystyki) nie zmienia zakładki ani zapamiętanej zakładki — pokazuje dymek „Nauka jest ukryta” z „Pokaż Naukę” (`setTab` sprawdza widoczność wprost z magazynów, `tabShownNow`).

**Dane.** Klucz `kaczy.study.learnShown.v1` (boolean, na tym urządzeniu, poza kopią), w `docs/dane-spisy.md`.

**Testy.** `src/lib/study/learnShown.test.ts`, `e2e/study-learn-hidden.spec.ts`.

**Commit.** `3c2718e5`, 2026-12-06.

## Praca — przytrzymanie „+” to wpis głosem (D-3 / W1.3 planu „Praca w pracy”, 2026-12-06)

**Co robi.** W Pracy stuknięcie „+” w dolnym pasku otwiera wpis z budowy (jak dotąd), a przytrzymanie (420 ms, pierścień postępu) otwiera ten sam arkusz z dyktowaniem. Wcześniej przytrzymanie otwierało arkusz „Nowa” (notatka, lista…). Poza Pracą bez zmian. Nowa notatka w Pracy: paleta albo Ctrl+N.

**Gdzie jest.** `src/components/BottomNav.tsx` (`startPress`: przy `view === "study"` `requestVoiceOnOpen()` + `openJournalSheet()`), podpowiedź w `title` przycisku. Budowę dla wpisu z „+” bierze W1.1.

**Testy.** `e2e/fab-press.spec.ts` („w Pracy przytrzymanie „+” otwiera wpis z budowy”).

**Commit.** `bd99c9c4`, 2026-12-06.

## Praca — przypomnienie o raporcie jako karta (D-4 / W2.5 planu „Praca w pracy”, 2026-12-06)

**Co robi.** „Raport dnia/tygodnia gotowy” w Pracy to karta nad zakładkami (z „Otwórz raport” / „Zakończ dzień” i „×”), a nie dymek u góry, który zasłaniał kartę budowy. Poza Pracą dodatkowo dymek; karta i tak czeka, więc przeoczony dymek (20 s) nie przepada — po wejściu do Pracy przypomnienie jest na karcie (2026-12-07). Akcja w dymku zamyka też kartę. Powiadomienie systemowe bez zmian. Karta jest widoczna na każdej zakładce, także na Budowie — główna akcja nie zawsze jest wtedy „Zakończ dzień”, a znacznik „przypomniano” jest już zapisany.

**Gdzie jest.** `src/lib/study/reportNudgeCard.ts` (stan w pamięci: `showReportNudgeCard`, `dismissReportNudgeCard`, `useReportNudgeCard`), `src/components/study/ReportNudgeCard.tsx`, `src/components/study/StudyView.tsx` (nad zakładkami), `src/components/study/DailyReportNudge.tsx` (`remind`: karta zawsze, dymek tylko poza widokiem `study`).

**Ograniczenia.** Karta żyje w pamięci — znacznik „już przypomniano” w localStorage zostaje, więc po zamknięciu aplikacji nie wraca. Karta pamięta dzień pokazania (`day`) i znika o północy (`useNow(0)`), żeby zostawiona na noc nie otwierała rano raportu z dzisiejszego, pustego dnia.

**Testy.** `e2e/report-nudge.spec.ts` („otwarta Praca: … jako karta”, „przeoczony dymek poza Pracą…”).

**Commit.** `17ccd86c`, 2026-12-06; karta zawsze — `e160f6b4`, 2026-12-07.

## Praca — „+” bierze budowę z ekranu Budowa (D-5 / W1.1 planu „Praca w pracy”, 2026-12-06)

**Co robi.** „+” w dolnym pasku (i przytrzymanie — wpis głosem) otwiera arkusz wpisu z budową, którą widać na ekranie Budowa. Wcześniej, gdy szkic nie miał budowy (np. zaraz po „Pokaż przykładową budowę”), arkusz prosił o „Dodaj budowę”, choć budowa była na ekranie. Wg D-5 dotyczy to też budowy przykładowej: taki wpis należy do przykładu, a „Usuń przykład” zabiera go razem z nim (z „Cofnij”).

**Gdzie jest.** `src/components/study/SiteHome.tsx`: `fromDraft`, `current`, `fillName` i efekt rejestrujący `setSheetSiteFiller`; `src/lib/study/entrySheet.ts` (`setSheetSiteFiller`, wołany w `openJournalSheet`).

**Jak działa.** Bieżąca budowa to budowa ze szkicu (`study.site`, jeśli jest na liście aktywnych), a bez niej najświeższa (`sites[0]`). Wybór pigułki ustawia właśnie szkic (`setSite`), więc ekran i arkusz mają jedno źródło; zmiana budowy w arkuszu przestawia też ekran. Gdy szkic nie ma budowy, ekran Budowa rejestruje „wypełniacz”, który `openJournalSheet` woła w chwili otwarcia arkusza — tylko wtedy budowa z ekranu trafia do szkicu. Wcześniejsza wersja pisała do szkicu w efekcie przy każdej zmianie i nadpisywała budowę wpisaną w arkuszu (nowa nazwa, pusta budowa) — przegląd kodu 2026-12-06. Szkic wskazujący budowę spoza listy (zarchiwizowaną, jeszcze niezapisaną nową) zostaje bez zmian. Kształt danych bez zmian — to ten sam klucz `site` w metadanych `yStudy`. Usuwanie przykładu (`cutSite` → `yStudy.removeSite`) wybiera wpisy po `entrySiteId`, więc nowy wpis z nazwą przykładu też odchodzi.

**Ograniczenia.** Wypełnianie działa tylko, gdy ekran Budowa jest widoczny (efekty w ukrytym `<Activity>` stoją); „+” na innej zakładce bierze budowę ze szkicu. Po zapisie wpisu Praca przechodzi do Dziennika (bez zmian).

**Testy.** `e2e/site-home.spec.ts` („„+” na Budowie otwiera wpis z budową z ekranu…”), `e2e/journal-context-site.spec.ts`.

**Commit.** `6ea664f5`, 2026-12-06.

## Praca — „Godziny” zamiast drugiego „Zdjęcia” na Budowie (W1.2 planu „Praca w pracy”, 2026-12-06)

**Co robi.** Gdy główna akcja Budowy to „Zrób zdjęcie”, pierwszy z trzech kafli szybkich akcji to „Godziny” zamiast „Zdjęcie” — zdjęcie nie jest dwa razy na jednym ekranie. „Godziny” otwiera okno „Godziny na budowach” na dziś, z bieżącą budową na liście. Przy innych głównych akcjach (Zacznij dzień, Zakończ dzień, zdjęcia przed zakryciem) kafel zdjęcia zostaje.

**Gdzie jest.** `src/components/study/SiteHome.tsx` (kafel `site-home-hours`, stan `hoursOpen`), okno `src/components/study/DayHoursDialog.tsx` (`day` = dziś, `siteId` = bieżąca budowa — jak z karty budowy). Licznik użycia `godziny-budowa` (`trackUse`).

**Jak działa.** Wybór kafla zależy od `main.kind` z `nextAction` (`src/lib/study/nextAction.ts`). Ukryte pole pliku zostaje zawsze, bo korzysta z niego też główna akcja.

**Testy.** `e2e/site-home.spec.ts` („główna akcja „Zrób zdjęcie”: zamiast kafla zdjęcia są Godziny…”); test „jedna ręka” mierzy teraz kafel „Wpis głosem”, który nie zależy od pory dnia.

**Commit.** `201efb6a`, 2026-12-06.

## Praca — karta budowy: braki najpierw, adres w drugiej linii (W1.5 planu „Praca w pracy”, 2026-12-06)

**Co robi.** Karta bieżącej budowy na ekranie Budowa pokazuje pod nazwą najpierw „Braki N · Etapy x/y · Punkty x/y”, a adres w osobnej, drugiej linii. Wcześniej wszystko było w jednej obcinanej linii z adresem na początku, więc na 390 px pierwsze znikały braki — najważniejsza informacja.

**Gdzie jest.** `src/components/study/SiteHome.tsx` — `site-home-tally` (liczniki, bez obcinania, zawija się) i `site-home-address` (obcinany, tylko gdy budowa ma adres).

**Testy.** `e2e/site-home.spec.ts` („przykładowa budowa: pokaż, obejrzyj, usuń i cofnij” — kolejność linii i adres), axe w tym samym teście.

**Commit.** `9c3a4e66`, 2026-12-06.

## Wspólne — najwyżej jedna jednorazowa podpowiedź naraz (W2.2 planu „Praca w pracy”, 2026-12-06)

**Co robi.** Jednorazowe podpowiedzi (`OnceHint`: koniec dnia na Budowie, przytrzymanie wpisu w Dzienniku, części karty budowy, Grafik) nie piętrzą się: na ekranie jest najwyżej jedna. Następna pokaże się przy kolejnym wejściu na swój ekran, a nie od razu po zamknięciu poprzedniej. Przypomnienia z akcją (protokół próby, „Przed wejściem”, baner przykładu, karta raportu) zostają bez zmian — to nie są podpowiedzi.

**Gdzie jest.** `src/lib/guides.ts` (`claimHintSlot`, `releaseHintSlot`, `getHintSlot`, `subscribeHintSlot`, `resetHintSlot` dla testów), `src/components/guide/OnceHint.tsx`. Wygląd karty (`HintCard` w tym samym pliku) dzieli z przypomnieniem o raporcie (`ReportNudgeCard`).

**Jak działa.** Jedno miejsce w pamięci modułu (`hintSlot`). Podpowiedź, która jeszcze nie była widziana, zajmuje je w efekcie przy wejściu na ekran i zwalnia przy wyjściu; renderuje się tylko, gdy miejsce jest jej (`useSyncExternalStore`). Zajmowanie w efekcie, nie w renderze: zakładki Pracy są w `<Activity>`, które renderuje ukryty Dziennik z wyprzedzeniem — decyzja w `useState` zapadała, zanim zakładka była widoczna (na WebKit Dziennik „zajmował” miejsce przed Budową). Efekty w ukrytym `Activity` nie działają, więc ukryta zakładka nie zajmuje miejsca. Zamknięcie zwalnia miejsce od razu (przed zapisem „widziane”), bo akcja podpowiedzi — „Zakończ dzień” — przełącza na Dziennik w tej samej klatce, a ten ma już swoją kolej. Bez nowych kluczy i zmiany kształtu danych.

**Pierwszeństwo (2026-12-07).** `HINT_PRIORITY` w `guides.ts`: podpowiedź w oknie (części karty budowy, `card-segments-hint`) wypiera podpowiedź z ekranu pod spodem (np. koniec dnia na Budowie), bo tamta jest zasłonięta. Wyparta czeka do kolejnego wejścia na swój ekran. Bez wpisu — pierwszeństwo 0.

**Ograniczenia.** Przy równym pierwszeństwie decyduje kolejność wejścia na ekrany. Podpowiedź, która trafiła na zajęte miejsce, nie wskoczy po jego zwolnieniu, dopóki ekran się nie zamontuje ponownie (np. powrót na zakładkę).

**Testy.** `src/components/guide/OnceHint.test.tsx` (jedna z dwóch, czekanie do kolejnego wejścia, zejście z ekranu bez oznaczania, okno wypiera ekran), `e2e/guides.spec.ts` („podpowiedzi Pracy…” — koniec dnia → Dziennik → przytrzymanie → karta).

**Commit.** `b5a9f999`, 2026-12-06; pierwszeństwo — `e160f6b4`, 2026-12-07.

## Praca — karta „Ustaw Pracę pod robotę” (W0.1 planu „Praca w pracy”, 2026-12-06)

**Co robi.** Po dodaniu pierwszej prawdziwej budowy (nie przykładu) na górze ekranu Budowa jest karta z czterema ustawieniami, które wcześniej były w czterech miejscach Ustawień: Praca w dolnym pasku, otwieranie aplikacji w Pracy, wybór budowy po przyjeździe („Jesteś przy budowie”) i zestaw wyglądu „Budowa”. „Nie teraz” albo „Gotowe” chowa kartę na zawsze. Te same przełączniki (bez „Jesteś przy budowie”, który ma tam swoje miejsce) są w Ustawieniach → Ogólne → „Praca pod robotę”.

**Gdzie jest.** `src/components/study/WorkSetupCard.tsx` (`WorkSetupCard`, `WorkSetupToggles` z `arrival`), `src/lib/study/workSetup.ts` (`workSetupDoneStore`, `setWorkInBottomBar`, `setOpenInWork`), `src/components/study/SiteHome.tsx` (warunek `setup`), `src/components/settings/GeneralSettings.tsx` (sekcja w `#ogolne-praca`).

**Jak działa.** Przełączniki piszą do istniejących magazynów: `bottomSlot` (`study` ↔ domyślne `reminders`), `startView` (`study` ↔ domyślne `last`, D-1), `siteArrival`. Zestaw „Budowa” nie ma własnego magazynu — to wartości kilku kluczy wyglądu, więc w karcie jest przycisk „Włącz” (z „Cofnij” w dymku) i stan „Włączony” liczony `isPresetActive`; wyłączenie zestawu jest w Wyglądzie, bo „wyłącz” nie ma jednej wartości. Nowy klucz `kaczy.study.workSetupDone.v1` (boolean, tylko to urządzenie, poza kopią) — wpis w `docs/dane-spisy.md`. Gdy karta jest widoczna, propozycja trybu jednej ręki czeka (jedna rzecz do decyzji naraz, W2.2).

**Ograniczenia.** Wyłączenie „Praca w dolnym pasku” lub „Otwieraj w Pracy” wraca do wyboru sprzed włączenia (np. Kalendarz, „Ostatni”), zapamiętanego w pamięci karty; po przeładowaniu — do wartości domyślnej. Przy „Otwieraj na: Ostatni” przełącznik pokazuje „wyłączone”, choć aplikacja może otwierać się w Pracy. Test: `src/lib/study/workSetup.test.ts`.

**Testy.** `e2e/site-home.spec.ts` („karta „Ustaw Pracę pod robotę”…” — axe karty, przełączniki, zestaw, „Nie teraz” po przeładowaniu); pozostałe testy Budowy zamykają kartę w `beforeEach`.

**Commit.** `470fe1f0`, 2026-12-06.

## Praca — narzędzia Dziennika w arkuszu „Narzędzia” (W2.3 planu „Praca w pracy”, 2026-12-06)

**Co robi.** W nagłówku Dziennika, obok „Raport”, jest przycisk „Narzędzia” (na telefonie sama ikona). Otwiera arkusz z kafelkami w trzech grupach: **Dzień** (Zacznij dzień, Zakończ dzień, Zdjęcia z dnia, Kilometrówka), **Materiał** (Auto z „dokupić N”, Do hurtowni (N) — tylko gdy jest co zamówić), **Pieniądze** (Zlecenia (N) z kwotą niezapłaconą, Dla księgowej). Wcześniej te pozycje były w poziomo przewijanym pasku pod filtrem budów — na 390 px widać było 2–3, reszta ginęła. Pusty dziennik nadal ma „Auto” i „Kilometrówkę” w pustym stanie.

**Gdzie jest.** `src/components/study/JournalToolsSheet.tsx` (`JournalToolsSheet`, typy `JournalTool`, `JournalToolGroup`), `src/components/study/StudyJournal.tsx` (lista `tools`, stan `toolsOpen`, przycisk `journal-tools-open`).

**Jak działa.** Kafel zamyka arkusz i otwiera swoje okno — bez okna w oknie. Kafle mają te same `data-testid` co dawne przyciski paska (`jobs-open`, `van-open`, `photo-day-open`, `start-day-open`, `end-day-open`, `mileage-open`, `accountant-open`, `wholesale-open`). Arkusz to `ResponsiveDialogContent` — na telefonie od dołu, w zasięgu kciuka. Bez zmiany danych.

**Ograniczenia.** Narzędzia są o jedno stuknięcie dalej niż na komputerze, gdzie pasek mieścił się cały — świadomie, jeden układ dla obu. Przycisk „Narzędzia” jest tylko przy niepustym dzienniku (jak „Raport”).

**Testy.** `e2e/journal-tools-sheet.spec.ts` (grupy, kafel otwiera okno, axe arkusza). Pomocniki `journalTool` i `openJournalTool` w `e2e/helpers.ts`; używają ich `jobs`, `van`, `wholesale`, `mileage`, `photo-day`, `start-day`, `end-day`, `accountant-export`, `invoice`, `quote`, `nested-cards`, `site-extra-works`, `today-receivables`, `visual`.

**Commit.** `93a9c5fb`, 2026-12-06.

## Praca — „Jak ostatnio” w arkuszu wpisu (W1.4 planu „Praca w pracy”, 2026-12-06)

**Co robi.** W „Dodaj do wpisu” jest pigułka „Jak ostatnio”: dopisuje kształtki i rury z ostatniego wpisu tej samej budowy, który miał materiał. Pozycje można od razu poprawić (−/+, usunąć) przed zapisem. Pigułka jest tylko przy nowym wpisie i tylko, dopóki we wpisie nie ma żadnej kształtki ani rury; po dodaniu znika. Dymek u góry mówi, co doszło („2 szt. · 4,5 m rur”).

**Gdzie jest.** `src/lib/study/fittings.ts` (`lastSiteMaterial(journal, siteId)`), `src/components/study/JournalEntrySheet.tsx` (`lastMaterial`), `src/components/study/entry/EntryToolsSection.tsx` (prop `lastMaterial`, `pill-last-material`).

**Jak działa.** `lastSiteMaterial` szuka najnowszego wpisu (po `at`) z niepustymi `fittings` albo `pipes` tej budowy — po `entrySiteId`, jak inne podpowiedzi arkusza (id z katalogu albo `siteKey(nazwa)`). Liczy tylko przy otwartym nowym wpisie (arkusz jest zamontowany cały czas). Dopisanie idzie przez `addKit` jak zestawy (`applyKit` kopiuje pozycje; ta sama nazwa sumuje sztuki/centymetry). Bez nowego pola w danych.

**Ograniczenia.** „Ostatni” to najnowszy według daty wpisu, nie kolejności dodania — wpis dopisany wstecz nie wygrywa z dzisiejszym. Budowa w arkuszu zmieniona na inną zmienia też podpowiedź.

**Testy.** `src/lib/study/fittings.test.ts` („lastSiteMaterial (W1.4)”), `e2e/journal-fittings.spec.ts` („„Jak ostatnio” dopisuje materiał…”).

**Commit.** `bc57444b`, 2026-12-06.

## Praca — linia stanu danych na Budowie (W3.1 planu „Praca w pracy”, 2026-12-06)

**Co robi.** Pod szybkimi akcjami na Budowie jest jedna linia: „Na telefonie: zapisane · kopia: dziś · synchronizacja: czeka na sieć”, a gdy zdjęcia czekają na zapis — też „zdjęcia w kolejce: 2”. Na budowie bez zasięgu widać od razu, że wpisy i zdjęcia są w telefonie. Stuknięcie otwiera Ustawienia → Kopia i dane. Linia jest pomarańczowa z ikoną ostrzeżenia tylko wtedy, gdy dane mogą przepaść: błąd zapisu, błąd lub wstrzymanie synchronizacji, kopia dzienna starsza niż tydzień albo żadnej. Brak sieci nie ostrzega — to zwykły stan na budowie.

**Gdzie jest.** `src/lib/study/dataStatus.ts` (`dataStatusLine`, `snapshotState` — czyste funkcje), `src/lib/snapshotMarks.ts` (lekki odczyt znaczników kopii, wspólny z `DocReplaceBanners` i Ustawieniami), `src/components/study/DataStatusLine.tsx`, `src/components/study/SiteHome.tsx` (pod szybkimi akcjami), `src/lib/study/photoQueue.ts` (`getPhotoQueueCount`, `subscribePhotoQueueCount`).

**Jak działa.** Same istniejące dane, bez nowych kluczy: faza zapisu z `useSaveStatus`, stan kopii dziennej z ostatniego sprawdzenia `kaczy.snapshot.status.v1` (wyniki „written”, „exists” i „unchanged” znaczą, że treść jest w kopii — dzień bez zmian nie straszy „8 dni temu”; „unsupported” — przeglądarka bez OPFS, bez ostrzeżenia), a gdy sprawdzenia nie było — z `kaczy.snapshot.last.v1`; znaczniki w pamięci modułu dla `useSyncExternalStore`, odświeżane po zapisie kopii (zdarzenie `SIGNALS.snapshotMarks` z `dailySnapshot` — zdarzenie, nie import: import splatał moduły kopii w osobny kawałek i przekraczał budżet precache), po powrocie do karty i przy `storage` z innej karty, liczba zdjęć z kolejki R4.2 i ton synchronizacji z `syncTone` (`useSyncState` + `useOnline`). Część „synchronizacja” jest tylko, gdy urządzenie jest w grupie.

**Ekran kolejki (B2.6 planu końcowego, 2026-12-17).** Gdy w bazie kolejki są zdjęcia (także nieudane z poprzedniego uruchomienia), pod linią stanu danych Budowy jest „Kolejka zdjęć: N — pokaż” (`DataStatusLine.tsx`). Okno `PhotoQueueDialog.tsx`: miniatura, budowa, godzina, rozmiar i stan („Zapisuję…”, „W kolejce”, „Nie zapisano — czeka”, „Telefon nie odczytał zdjęcia” z przyciskiem pobrania), „Ponów zapis (N)” (`resumePhotoQueue({ now: true })`) i „Anuluj” pojedynczego zdjęcia (`cancelQueuedPhoto` — zapisu, który już trwa, nie przerywa; czekające w kolejce tej karty jest pomijane, bo `run` sprawdza obecność pliku w bazie). Lista z `listQueuedPhotos` (`photoQueue.ts`). Test: `src/lib/study/photoQueue.test.ts` („B2.6”). Druga część B2.6: PDF raportu mówi w komunikacie, ile zdjęć pominął (brak pliku na tym urządzeniu, ponad limit PDF — `skippedPhotosNote` w `pdfWriter.ts`, `JournalReport.tsx`), a przywracanie kopii dopisuje, ilu plików brakowało w samej kopii (raport `skipped` z jej tworzenia — `skippedInBackup`, `restoreSummary` w `src/components/settings/useRestoreBackup.ts`). Testy: `pdfBuilders.test.ts`, `useRestoreBackup.test.ts` („B2.6”).

**Ograniczenia.** Licznik kolejki dotyczy tej karty przeglądarki (zdjęcia z poprzedniego uruchomienia liczą się po wznowieniu kolejki przy wejściu do Pracy).

**Przegląd kolejności Budowy (2026-12-07).** Zrzut 390×844: linia stała między główną akcją a szybkimi akcjami, w dwóch wierszach, i spychała kafle Zdjęcie / Wpis głosem / Brak na krawędź pierwszego ekranu — wbrew kolejności W2.1 (karta → główna akcja → szybkie akcje → plan). Teraz linia jest pod kaflami, a pusta kolejka („zdjęcia w kolejce: 0”) nie jest pokazywana; kafle mieszczą się w całości nad dolnym paskiem. Bierny wskaźnik „Zapisano” (`OfflineStatus`, `bottom-24`) chwilę po zapisie leży nad środkiem tego miejsca — znika sam i nie łapie stuknięć, więc zostaje.

**Testy.** `src/lib/study/dataStatus.test.ts`, `e2e/site-home.spec.ts` („linia stanu danych…”).

**Commit.** `9b3e721b`, 2026-12-06; miejsce pod kaflami — `81a020bc`, 2026-12-07.

## Praca — drobne usprawnienia Q1–Q4 (Faza 4 planu „Praca w pracy”, 2026-12-06)

**Co robi.**
- **Q1** — krótsze podpowiedzi w polach, mieszczą się na 390 px: plan na dziś „np. złączka w piwnicy”, nowy etap „np. Kocioł i grzejniki” (nazwa pola dla czytnika: „Nowy etap”).
- **Q2** — po „Zacznij dzień” (Wchodzę) kafel „Godziny” na pasku kciuka karty budowy pokazuje biegnący czas na budowie („2:15”); po „Wychodzę” wraca napis „Godziny”.
- **Q3** — dymek „Zapisano wpis” ma przycisk „Dodaj zdjęcie”: otwiera edycję właśnie zapisanego wpisu, bez szukania go na osi. Gdy dymek proponuje zapis lokalizacji budowy, zostaje ta akcja (dymek ma jedną).
- **Q4** — plan na dziś po odhaczeniu ostatniego zadania pokazuje „Plan zrobiony”; przekreślone zadania zostają (można odznaczyć).

**Gdzie jest.** Q1: `src/components/study/SitePlan.tsx`, `SiteStagesPanel.tsx`. Q2: `src/lib/study/entryCheck.ts` (`runningPresence`), `src/components/study/SiteCardDialog.tsx` (`HoursThumb`, `RunningHoursThumb`). Q3: `src/components/study/JournalEntrySheet.tsx` (akcja dymka, `openJournalEdit`). Q4: `SitePlan.tsx` (`allDone`, `site-plan-done` — `role="status"` zawsze w drzewie, żeby czytnik ogłosił zmianę).

**Jak działa.** Q2 liczy minuty w dół od `at` rekordu „Przed wejściem” tej budowy z dziś, odświeżane co minutę (`useNow` w `RunningHoursThumb`, montowanym tylko, gdy liczenie trwa), do 24 h; zaokrąglanie do 5 min zostaje przy podziale godzin (`presenceMinutes`). Nazwa dostępna kafla zawiera widoczny czas („Wpisz godziny (na budowie 2:15)”, WCAG 2.5.3). Bez zmian danych.

**Testy.** `src/lib/study/entryCheck.test.ts` („runningPresence (Q2)”), `e2e/site-home.spec.ts` (Q2), `e2e/journal-context-site.spec.ts` (Q3), `e2e/site-plan.spec.ts` (Q4).

**Commit.** `ab88f392`, 2026-12-06.

## Praca — kolejność ekranu Budowa i braki jako jedna linia (W2.1 planu „Praca w pracy”, 2026-12-06)

**Co robi.** Ekran Budowa idzie w kolejności codzienności: karta budowy (z etapem i ewentualnie przykładem) → główna akcja z paskiem dnia i stanem danych → szybkie akcje → podpowiedź „Na koniec dnia” (jednorazowa) → plan na dziś → braki → „Więcej narzędzi”. Braki to jedna linia „1 brakuje · 1 w drodze ›”, która otwiera kartę budowy na części Materiał. Pełny panel braków z formularzem pojawia się na Budowie tylko po stuknięciu szybkiej akcji „Brak” (dodawanie w 2 stuknięciach, P1.4, bez zmian). Bez braków do zamówienia ani w drodze — linii nie ma.

**Gdzie jest.** `src/components/study/SiteHome.tsx` (`shortageLine`, `openMaterial`, `site-home-shortages`; przeniesiona `OnceHint` „end-day-hint”).

**Jak działa.** Liczby z `siteTally` (`missing`, `ordered`). Przejście do Materiału przez `requestCardSection("material")` i `onOpenCard`. Tryb jednej ręki (R4.1) zachowuje swoje `order` — linia braków ma to samo miejsce co dawny panel.

**Ograniczenia.** Kolejność ustalona bez tygodnia liczników (W0.3) — po nim do sprawdzenia, czy plan na dziś nie powinien zejść niżej.

**Testy.** `e2e/site-home.spec.ts` („braki jako jedna linia…” — kolejność w pionie, przejście do Materiału), testy szybkiego braku w tym samym pliku.

**Commit.** `f28e5b27`, 2026-12-06.

## Praca — PDF-y bez sieci i błędy zdjęć z przyczyną (P0.1, P0.3 planu Pracy 2026-12-08)

- **Co robi:** protokół odbioru, raport, wycena i inne PDF-y działają bez sieci także za pierwszym razem, jeśli wcześniej, z siecią, choć raz otwarto Pracę. Gdy PDF się nie uda, komunikat podaje przyczynę: bez sieci mówi, że trzeba się raz połączyć. Błąd zapisu zdjęcia nie mówi już zawsze „Brakuje miejsca”. Brak miejsca ma swój opis, inny błąd mówi, że zdjęcie czeka w kolejce, i ma przycisk „Ponów”.
- **Gdzie jest:** `src/lib/study/pdfOffline.ts` (`prefetchPdfWhenIdle`, `pdfFailed`), wywołanie w `StudyView.tsx` (efekt przy wejściu). `pdfFailed` zastępuje `toast.error` w `InvoiceDialog`, `JournalReport`, `SiteBillingDues`, `SiteDiaryDialog`, `SiteJobPanel` (wycena i potwierdzenie), `TestProtocolDialog`, `useSiteCardActions` (protokół) i `debts/PersonSheet`. Zdjęcia: `photoSaveFailed(err, retry?)` w `useJournalPhotoEdits.ts`, `resumePhotoQueue({ now })` i trzeci argument raportu (`err`) w `src/lib/study/photoQueue.ts`.
- **Jak działa:** moduły PDF (jsPDF, `pdfWriter`, `handoverPdf`, `reportPdf`, `jobPdf`) i czcionki `/fonts/protokol-*.ttf` są poza precache (budżet 4,95 MiB). Po wejściu do Pracy, w `requestIdleCallback` i tylko z siecią (bez trybu `saveData`), są pobierane raz na sesję. Service Worker odkłada je do `static-assets` (CacheFirst, 60 dni) i `pdf-fonts`, więc kolejne użycie działa offline. Nieudane pobranie zdejmuje znacznik i następne wejście próbuje znowu. Kolejka zdjęć przekazuje do raportu wyjątek zapisu. `photoSaveFailed` rozpoznaje `QuotaExceededError` (też kod 22 i wariant Firefoksa). „Ponów” woła `resumePhotoQueue({ now: true })`, które bierze też zdjęcia młodsze niż minuta. Zdjęcia w toku w tej karcie pomija `taken`.
- **Ograniczenia i pułapki:** pobranie w tle uruchamia moduły (parsowanie jsPDF, ok. 350 KB) raz na sesję, w wolnej chwili. Telefon, który nigdy nie otworzył Pracy z siecią, nadal nie zrobi PDF-u offline (komunikat to mówi). Wynik `failed` (wpis odrzucony przez walidację) i `too-big` nadal usuwają zdjęcie z kolejki, bo ponowienie nic by nie zmieniło. Pliki czekające w `kaczy-photo-queue` nie trafiają do kopii. Nie sprawdzono w trybie samolotowym na telefonie [W].
- **Testy:** `src/lib/study/pdfOffline.test.ts`, `src/lib/study/photoQueue.test.ts` („Ponów” i przyczyna w raporcie); e2e `handover-pdf`, `report-pdf`, `site-diary-pdf`, `site-handover`, `journal-photo-button`, `journal-photos`, `photo-day`, `bundle` (25/25).
- **Commit:** `04f54abd`, 2026-12-08.

## Praca — większa kopia i najnowsze zdjęcia najpierw (P0.2); Nauka przy pierwszym użyciu (P1.2), 2026-12-08

- **Co robi:** pełna kopia JSON mieści do 100 MB plików (było 40 MB). Gdy zdjęć jest więcej, wypadają najpierw zdjęcia z budów w archiwum i najstarsze, a nie te z bieżącej budowy. Kopię do 200 MB da się wczytać (było 120 MB). Nauka (Quiz, Tablica, Lista, Statystyki) pobiera się przy pierwszym wejściu do Nauki, a nie przy instalacji aplikacji.
- **Gdzie jest:** `BACKUP_ATTACHMENTS_BUDGET_BYTES` w `src/lib/attachments.ts`, `MAX_IMPORT_FILE_SIZE` w `src/lib/backup/parse.ts`, `journalImageOrderIn` w `src/lib/study/journalRefs.ts` (użyte w `collectAttachmentBlobs`, `src/lib/backup/build.ts`). Nauka: `lazy()` i `useLatch` (`learnUsed`, `statsUsed`) w `src/components/study/StudyView.tsx`, `globIgnores` w `vite.config.ts`.
- **Jak działa:** kolejność zdjęć bierze wpisy z mapy `studyJournal` i budowy z `studySites` (pole `archived`). Najpierw idą budowy nie w archiwum, w każdej grupie od najnowszego wpisu. Zdjęcia spoza wpisów (szkic, edycja) idą na końcu. Nauka montuje się dopiero po pierwszym wejściu do grupy „Nauka”, bo ukryta `<Activity>` też pobrałaby paczki. Statystyki montują się po pierwszym otwarciu okna.
- **Ograniczenia i pułapki:** kopia 100 MB jako base64 to ok. 133 MB tekstu. Na słabym telefonie zapis i wczytanie zużyją dużo pamięci. Starsza wersja aplikacji nie wczyta kopii większej niż 120 MB, trzeba ją najpierw zaktualizować. Nauka offline działa dopiero po pierwszym wejściu z siecią. Zysk precache jest mały (ok. 41 KB), bo materiał nauki (`content.ts`) jest potrzebny też Dziennikowi. W „Końcu dnia” nie ma jeszcze licznika „N zdjęć poza kopią”: liczy go raport kopii.
- **Reszta P1.2 (2026-12-09):** kalkulatory, okno „Auto” i panele karty budowy (Rozliczenie, Roboty dodatkowe, Zlecenie, Dokumenty, Serwis) dociągają się przy użyciu, a nie z paczką Pracy. `StudyView` 497 → 411 KB przed gzip. Gdzie: `src/components/study/CalculatorsButton.tsx` (przycisk i okno; treść `CalculatorsBody` w `CalculatorsSheet.tsx`), `lazy()` w `SiteCardDialog.tsx` (panele w `<Suspense>`) i `StudyJournal.tsx` (`VanDialog` montowane przy otwarciu, jak Kilometrówka). Te kawałki są w precache, więc offline działają od instalacji; panele karty pobierają się przy jej otwarciu (ukryte segmenty w `<Activity>` też się renderują).
- **Testy:** `src/lib/study/journalRefs.test.ts`, `src/lib/fullBackup.test.ts` (W13: 200 MB, komunikat o limicie 100 MB); e2e `study`, `bundle` (44/44). Wpis w `docs/dane-wersje.md` (limity kopii). Reszta P1.2: `CalculatorsSheet.test.tsx` (przycisk ładuje treść), e2e kalkulatorów, auta, rozliczeń, robót dodatkowych, zleceń, wycen, dokumentów, serwisu, segmentów karty, `a11y-praca`, `bundle` — 48/48.
- **Commit:** `1f9f9ea1`, 2026-12-08; reszta `efe3c1b4` (2026-12-09).

## Praca → kopia bez podpisów klientów (P2.4, 2026-12-08)

**Co robi.** Ustawienia → Kopia: pole „Podpisy klientów w kopii” (domyślnie włączone) z ostrzeżeniem, że plik kopii nie jest szyfrowany. Po wyłączeniu pełna kopia JSON nie zawiera obrazów podpisów z protokołów odbioru, wycen, robót dodatkowych ani protokołów próby; imię i data podpisu zostają na karcie budowy i we wpisie.

**Gdzie jest.** `src/lib/viewPrefs.ts` (`backupSignatures`, grupa `kopia`), `src/lib/backup/build.ts` (`collectAttachmentBlobs`, opcja `signatures` w `buildFullBackupWithReport`, pole raportu `signaturesExcluded`), `src/components/settings/BackupSettings.tsx`.

**Jak działa.** Klucze podpisów (`signatureRefsIn` z `journalRefs.ts`: karta budowy oraz `workSignature` i `testSignature` wpisów) są zdejmowane ze zbioru zdjęć dziennika przed zbieraniem bajtów. Pominięcie z wyboru nie wywołuje ostrzeżenia przed zapisem (jak `plansExcluded`). Nowe pole prefsów ma wartość domyślną, więc starsze zapisy `localStorage` działają bez migracji.

**Ograniczenia.** Synchronizacja i ZIP budowy bez zmian (ZIP i tak nie niesie podpisu). Po przywróceniu kopii bez podpisów PDF pokazuje „(obraz podpisu niedostępny)”, dopóki bajty nie przyjdą z innego urządzenia. Okno przywracania nie wymienia podpisów pominiętych z wyboru.

**Testy.** `src/lib/fullBackup.test.ts` („kopia bez podpisów klientów (P2.4)”, „D7”), `yStudy.test.ts` („D6”).

**Kolejność przy pełnym limicie (D7 audytu, 2026-12-23).** Najpierw wchodzą podpisy, potem dokumenty budów i nagrania, na końcu zdjęcia od najnowszych, bo jednego podpisu nie da się zrobić od nowa, a zdjęć jest najwięcej. Podpisy pominięte z braku miejsca mają własny licznik (`signaturesSkipped` w raporcie, `skipped.signatures` w pliku kopii).

**Faktury nieczytelne dla tej wersji (D14 audytu, 2026-12-23).** Faktura zapisana przez nowszą wersję aplikacji albo uszkodzona nie wchodzi do kopii, bo ta wersja nie umie jej sprawdzić. Komunikat po zapisie kopii i okno przywracania podają teraz ich liczbę (`unreadableInvoices` w `invoicesStore.ts`, `skipped.invoices` w pliku).

**Commit.** `49bb835e` (2026-12-08).

## Praca — axe dla okien Pracy i testy akcji (P1.4, P1.5, 2026-12-08)

**Co robi.** Audyt dostępności obejmuje teraz arkusz wpisu, „Zakończ dzień”, kartę raportu, Quiz w trakcie rundy i dymek „Jesteś przy budowie”. Przy okazji: pigułki „Próba”, „Kształtki”, „Rury” w arkuszu wpisu mają `aria-controls` tylko wtedy, gdy sekcja jest widoczna. Wcześniej wskazywały na nieistniejący element (axe: `aria-valid-attr-value`).

**Gdzie jest.** `e2e/a11y-praca.spec.ts`, `src/components/study/entry/EntryToolsSection.tsx` (`sectionPill`), `src/lib/study/actions.p14.test.ts` (`setSiteSignature`, `addCustomTopic`/`removeCustomTopic`, `applySpokenEntry`).

**Ograniczenia.** Audyt okien tylko na 1440 px w stylu domyślnym. Migracja `data.ts` z P1.4 nadal bez osobnego testu.

**Testy.** Jak wyżej.

**Commit.** `e458e527`, testy P1.4 w `601f8c06` (2026-12-08).

## Praca — stan okien Dziennika i karty budowy w hookach (P2.3, 2026-12-09)

**Co robi.** Nic nowego dla użytkownika — porządek w kodzie. Stan okien Dziennika i karty budowy przeniesiony z komponentów do hooków, jak wcześniej akcje karty w `useSiteCardActions`. `StudyJournal` ma 4 `useState` zamiast 22, `SiteCardDialog` — 3 zamiast 15.

**Gdzie jest.**
- `src/components/study/useJournalDialogs.ts` — `useJournalDialogs()`: mapa okien tak/nie (`JournalDialog`: narzędzia, początek i koniec dnia, zdjęcia z dnia, kilometrówka, auto, hurtownia, zlecenia, księgowa, nowa budowa) z `show(nazwa)` i `toggler(nazwa)` dla `onOpenChange`; raport (`openReport(site, request)`, `setReportOpen`) z obsługą prośby z przypomnienia (`useJournalReportRequest`); karta budowy, dzień w „Godzinach”, paczka budowy; liczniki `useTrackUse`.
- `src/components/study/useSiteCardWindows.ts` — `useSiteCardWindows()`: okna nad kartą (`SiteCardWindow`: godziny, podpis, paczka, wzorzec, dziennik), leniwe montowanie dziennika budowy (`diaryMounted`), protokół w druku, zakres odbioru częściowego; `useCardSection(siteId, isJob)`: segment karty, zapamiętany start, „Brak” z fokusem w polu braków.

**Jak działa.** Okna to mapa, nie jedno „otwarte okno” — mogą leżeć jedno na drugim („Zakończ dzień” → „Do hurtowni”, karta → godziny). Formularz danych budowy zostaje w `SiteCardDialog`, bo jest spleciony z zapisem przy zamykaniu (`persistDirty`, `close`).

**Ograniczenia.** Okna karty nie zamykają się przy zmianie budowy (jak dotąd).

**Testy.** e2e Dziennika (narzędzia, koniec i początek dnia, raporty, zlecenia, auto, hurtownia, paczka) 41/41 i karty budowy (protokół, dziennik PDF, godziny, segmenty, wzorce, podpisy) 99/99 w Chromium; Vitest 5218.

**Commit.** `b1ed5af9` (2026-12-09).

## Praca — wycinki stanu zamiast całego `useStudy()` (P3.1, 2026-12-09)

**Co robi.** Zapis w Pracy nie przerysowuje już komponentów, których nie dotyczy: zmiana karty budowy (braki, etapy) nie rusza osi Dziennika, a ruch na tablicy Nauki — spisu budów i karty.

**Gdzie jest.**
- `src/lib/structuralShare.ts` — `structuralShare(prev, next)`: równe fragmenty dostają referencję z `prev`, całość równa → `prev`.
- `src/lib/study/studyProjection.ts` — `getStudy()` przepuszcza nową projekcję przez `structuralShare`; `useStudySlice(select)` (przerysowanie tylko przy zmianie wyniku), `useStudyJournal()`, `useStudySites()`; `siteDirectoryOf` liczy spis raz na parę `sites` + `journal` (dawniej raz na cały stan); `useSiteDirectory` i `useStudyLists` na wycinkach.
- Przepięte komponenty: Dziennik (`StudyJournal`, `JournalEntrySheet`, `EntryCheck`, `DayHoursDialog`, `JournalReport`, `WeatherFill`), karta budowy (`SiteCardDialog`, `useSiteCardActions` — dostaje `journal`, nie cały stan; `SiteOrderPanel`, `SiteShortagesPanel`, `SiteJobPanel`, `SiteBillingDues`, `QuoteFromSite`, `useSiteMaterialUsage`), `SiteHome`, `useReceivables`, Dziś (`StudyDueRows`, `StudyOverdueSync`), Kalendarz (`useStudyDayMarks`), paleta poleceń, Grafik (`ShiftsView` — czyta `getStudy()` przy eksporcie CSV), ustawienia miejsca, listy własne Nauki.

**Wpisy Dziennika (audyt D10, 2026-12-23).** Oczyszczone wpisy czekają w pamięci: `cleanJournal` w `yStudy.ts` czyści ponownie tylko wpis, którego dotyczy zdarzenie Yjs, a `sanitizeStudy` oddaje dla niezmienionego wpisu ten sam obiekt (`WeakMap` `shown`). Zmiana jednego wpisu przy 5000 wpisów spadła z ok. 450 ms do ok. 11 ms (Vitest, obciążony komputer). Wpisów ze stanu nie wolno zmieniać w miejscu, bo są wspólne dla kolejnych odczytów. Test: `yStudy.test.ts` („D10”) porównuje wynik z liczonym od zera po każdej zmianie, także po scaleniu.

**Jak działa.** Pozostałe części projekcji powstają od zera przy każdej zmianie dokumentu (`sanitizeStudy`), ale potem `structuralShare` podmienia niezmienione wpisy, karty i pola na poprzednie obiekty. Selektor zwraca pole stanu, więc `useSyncExternalStore` widzi „bez zmian” i nie przerysowuje. Odczyty potrzebne tylko w obsłudze zdarzenia (`columnOf` przy zapisie wpisu, CSV godzin) idą przez `getStudy()` w chwili kliknięcia.

**Ograniczenia i pułapki.**
- Selektor nie może tworzyć nowego obiektu ani tablicy (np. `s => s.journal.filter(...)`) — wtedy każdy render widzi zmianę; liczyć w `useMemo` na wycinku.
- Zapis wpisu nadal przerysowuje wszystko, co czyta dziennik albo spis budów (spis zależy od dziennika) — wiersze osi są w `memo` i zachowują referencje wpisów.
- Koszt `structuralShare`: ~6 ms na zapis przy 3000 wpisach (Vitest, jsdom).
- Nauka (Quiz, Tablica, Statystyki, `StudyView`, `TodayStudyCard`) zostaje na `useStudy()` — korzysta z wielu pól i nie jest gorącą ścieżką.
- Mocki `@/lib/study/store` w testach komponentów muszą podawać też `useStudyJournal`/`useStudySites`/`useStudySlice`.

**Testy.** `src/lib/structuralShare.test.ts`, `src/lib/study/studyProjection.share.test.ts` (referencje po zapisie karty, wpisu i tablicy); pełny Vitest 5225; e2e Pracy, Dziś, Grafiku i palety 256/256 w Chromium.

**Commit.** `00bbad44` (2026-12-09).

## Praca — wspólne formaty dat (P2.1, 2026-12-09)

**Co robi.** Nic nowego dla użytkownika: daty w protokołach, rozliczeniach, PDF-ach, brakach, etapach i podpisach zdjęć wyglądają jak dotąd („09.12.2026”, „09.12”).

**Gdzie jest.** `src/lib/dateFormat.ts` — `dateDmy(at)`, `dateDm(at)`, `dayKeyDmy(key)`. Użyte w `billing.ts`, `handover.ts`, `handoverPdf.ts`, `jobPdf.ts`, `shortages.ts`, `photoCaption.ts`, `HandoverPaper.tsx`, `ReportPaper.tsx`, `SiteExtraWorksPanel.tsx`, `SiteServicePanel.tsx`, `SiteStagesPanel.tsx`. Ręcznie pisane klucze „rrrr-mm-dd” w `entryCheck.ts`, `mileage.ts`, `weather.ts` zastąpił `localDayKey` z `src/lib/dayDone.ts`.

**Jak działa.** Formatowanie ręczne (zero wiodące, czas lokalny) zamiast `toLocaleDateString` — wynik identyczny z dawnym `pl-PL` z `2-digit`, a nie zależy od ICU przeglądarki.

**Ograniczenia.** Daty bez zera wiodącego (`toLocaleDateString("pl-PL")` — „9.12.2026”) i daty słowne („wtorek, 9 grudnia”) zostały na miejscu — to inny format.

**Testy.** `src/lib/dateFormat.test.ts` (też zgodność z dawnym `toLocaleDateString`); testy rozliczeń, protokołu, braków, podpisów zdjęć; e2e PDF protokołu i raportu.

**Commit.** `e82f5cfa` (2026-12-09).

## Praca — błędy z przyczyną i „Ponów” (P2.2, 2026-12-09)

**Co robi.** Komunikat błędu w Pracy mówi, co się stało i co zrobić: brak miejsca w pamięci, brak sieci przy pierwszym użyciu części aplikacji, odmowa przeglądarki albo „Spróbuj ponownie” z odesłaniem do Ustawień → Diagnostyka. Kopia w „Zakończ dzień”, paczka dla księgowej i plik budowy mają „Ponów”. Nieudane kopiowanie do schowka podpowiada ręczne skopiowanie.

**Gdzie jest.** `src/lib/study/failToast.ts` — `failToast(title, err?, retry?)`, `failureReason(err)`, `copyFailed()`, wspólne `isQuota` (też w `photoSaveFailed`, `useJournalPhotoEdits.ts`). Użyte w `AccountantExportDialog`, `EndDaySheet`, `SitePackageDialogs` (wysyłka i wczytanie), `useSiteCardActions` (ZIP, protokół do schowka), `CameraCapture`, `SiteHome` (przykład), `SiteDocsPanel` (zaznaczenie planu), `SiteExtraWorksPanel` i `SiteSignatureDialog` (podpis), `TestProtocolDialog`, `JournalItemMenu`, `SiteMaterialPanel`, `SiteBillingDues`, `StudyStats`. PDF-y mają osobne `pdfFailed` (P0.1).

**Jak działa.** Przyczyna z błędu: `QuotaExceededError` → brak miejsca; błąd leniwego importu albo `TypeError` bez sieci → brak sieci; `NotAllowedError` → odmowa przeglądarki. Każdy `failToast` zapisuje błąd przez `logDiag("error", "praca", …)`.

**Ograniczenia.** Komunikaty walidacji pól (kwota, ilość, data) już mówiły, co poprawić — zostały bez zmian. „Ponów” tylko tam, gdzie powtórzenie jest bezpieczne (bez podwójnego zapisu).

**Testy.** `src/lib/study/failToast.test.ts`; e2e końca dnia, paczki dla księgowej, pliku budowy, menu wpisu, podpisów, dokumentów budowy 67/67.

**Commit.** `e3205e25` (2026-12-09).

## Quiz jak gra: start, runda, wynik (plan wyglądu i UX, Faza 4, 2026-12-14)

- **Co robi.** Quiz w Nauce ma trzy ekrany.
  - *Start.* Jeden duży przycisk „Zacznij rundę” (z dopiskiem „10 pytań”). Liczba powtórek na dziś jest zakreślona długopisem, obok „Powtórz”. Egzamin próbny, powtórka błędów i „Moje pytania” to linki pod przyciskiem. Zasady („Jak działają powtórki?”) są zwinięte. „Moje tematy” są w oknie „Moje pytania”.
  - *Runda.* „✕” w rogu: pierwsze stuknięcie zmienia go w „Przerwać?”, drugie przerywa (po 4 s wraca do zwykłego stanu). Postęp to kratki zeszytu: odpowiedziane przekreślone kreską, bieżąca w ramce akcentu. Pytanie ma 24 px, odpowiedzi to kafle 64 px z dużą literą A–D na marginesie. Objaśnienie wjeżdża od dołu (`rise-in`). Klawiatura bez zmian: 1–4 albo A–D wybiera, Enter idzie dalej. Wibracja wg DW-5 (`haptic("success")` / `haptic("warn")`).
  - *Wynik.* Osobny ekran: wynik zakreślony długopisem, „Dobrze. 2 pytania wrócą jutro.”, „Do poprawy: …” w jednej linii, „Jeszcze raz” i „Powtórka błędów (n)”. Wynik egzaminu ma ten sam wynik zakreślony i tematy z liczbami.
- **Gdzie jest.** `src/components/study/QuizPanel.tsx` (stan rundy i egzaminu, klawiatura, fokus — logika bez zmian), `QuizStart.tsx`, `QuizRound.tsx`, `QuizResult.tsx` (`QuizResult`, `ExamResult`), `PenCircle.tsx` (zakreślenie); slot `extra` w `CustomQuestionsDialog.tsx`.
- **Jak działa.** `QuizPanel` trzyma cały stan (`round`, `answers`, `grades`, `examEnd`, `result`) i przekazuje widokom gotowe wartości i akcje. Logika (`src/lib/study/quiz.ts`, powtórki SM-2, egzamin z czasem) się nie zmienia. „Wróci jutro” liczy pytania z oceną „Od nowa” (albo z błędną odpowiedzią bez oceny) — to te same pytania, którym powtórka ustawia następny dzień. Refy fokusu idą do `QuizRound` osobnymi propsami (React Compiler nie przepuszcza refów w obiekcie).
- **Ograniczenia i pułapki.** Nazwa przycisku startu to dalej „Zacznij rundę”: dopisek „10 pytań” jest `aria-hidden`. Linia „Najlepszy wynik: N% · rund: N” zostaje w tym brzmieniu (testy i statystyki). Zakreślenie jest statyczne; rysowanie kreski w ruchu to Faza 5.
- **Testy.** e2e quizu bez zmian asercji o logice: `study.spec.ts`, `exam.spec.ts`, `today-study.spec.ts`, `study-custom.spec.ts`; zmienione tylko kroki interfejsu: `quiz-abort-round.spec.ts` (drugie stuknięcie), `study-own-topic.spec.ts` (okno „Moje pytania”). Axe: `a11y-praca.spec.ts` („Quiz w trakcie rundy”). Wzorce @visual `quiz-*`.
- **Commit.** `4ea47841` (WIP Faz 3–6), 2026-12-15.

## Faktury — grosze bez błędu zapisu i sprawdzony numer konta (Fala 1, 1.4 i 1.5 planu dopracowania, 2026-12-18)

- **Co robi:** ceny na fakturze i korekcie zaokrąglają się do grosza poprawnie. Na przykład 1,005 zł daje 1,01 zł, a wcześniej dawało 1,00 zł. Faktura z błędnym numerem konta (literówka, zła suma kontrolna, znaki spoza listy) nie wystawi się. Komunikat odsyła do Ustawień → Praca.
- **Gdzie jest:**
  - `src/lib/study/billing.ts`: `toGr` jest eksportowane; `round2` liczy przez `toGr`.
  - `src/lib/study/toInvoice.ts`: `linesFromJob` przeniesione z `InvoiceDialog.tsx`.
  - `src/components/study/CorrectionDialog.tsx`: cena i ilość pozycji.
  - `src/lib/ksef/invoice.ts`: `validateInvoice`, pole `payment.account`.
  - `src/components/study/InvoiceDialog.tsx`: konto w postaci kanonicznej.
- **Jak działa:**
  - `toGr` zaokrągla przez `toPrecision(15)` (B1 audytu 2), więc `Math.round(1.005 × 100)` nie zamienia 100,5 na 100.
  - Z `toGr` korzystają ceny pozycji wyceny, ceny w korekcie i `round2`, którego używa m.in. `itemClientPrice`. Ilość w tysięcznych liczy się tak samo.
  - Konto sprawdza `cleanAccount` z `paymentDetails.ts`, to samo co w Długach: lista dozwolonych znaków po NFKC, 26 cyfr (dopisywane „PL”) albo IBAN oraz suma kontrolna mod 97.
  - Do XML trafia IBAN bez spacji. Zły numer trafia do szkicu surowy, żeby walidacja go pokazała.
- **Ograniczenia i pułapki:**
  - `round2` jest teraz dokładniejsze w całej Pracy. Kwoty na granicy pół grosza (np. 1,005) mogą wyjść o 1 grosz wyżej niż przed zmianą.
  - Faktury już wystawione się nie zmieniają, bo są niezmienne.
  - Korekta przejmuje płatność z oryginału, więc faktura sprzed zmiany z błędnym kontem wymaga poprawienia konta w korekcie.
  - Duplikat numeru (1.6) był już zabezpieczony: numer liczy się z istniejących faktur, a okno ostrzega przed serią używaną na innym urządzeniu.
- **Testy:** `src/lib/study/toInvoice.quote.test.ts` (przeniesiony `InvoiceDialog.quote.test.ts` oraz 1,005 i 2,675 zł), `src/lib/ksef/invoice.validation.mutation.test.ts` i `invoice.mutation.test.ts` (konto: IBAN, 26 cyfr, zła suma, znaki spoza listy). Vitest `src/lib/study`, `src/lib/ksef` i `src/components/study`: 1355 testów zielonych.
- **Commit:** Fala 1 planu dopracowania, 2026-12-18.
## Dziennik — historia zmian wpisu w kopii zapasowej (Fala 1, 1.7 planu dopracowania, 2026-12-18)

- **Co robi:** poprzednie wersje poprawianych wpisów (P2.3) wchodzą do kopii pełnej i wracają przy jej przywróceniu. Wcześniej po przywróceniu kopii historia znikała.
- **Gdzie jest:** `src/lib/study/studyDump.ts` (`StudyDump.versions`, `cleanVersions`), `src/lib/study/yStudy.ts` (`dump`, `replaceAll`), `src/lib/study/entryVersions.ts` (bez zmian).
- **Jak działa:** `dump` dokłada zawartość mapy `studyEntryVersions` pod tymi samymi kluczami `wpis␁czas zapisu`. `cleanDump` odrzuca śmieci i zostawia najwyżej 5 najnowszych wersji na wpis. `replaceAll` czyści mapę i zapisuje wersje z kopii.
- **Ograniczenia i pułapki:**
  - Pole `versions` pojawia się w kopii tylko przy niepustej historii, więc kopia bez poprawek ma ten sam kształt co dawniej (test migawki).
  - Starsza wersja aplikacji pole pomija, bo jej `cleanDump` go nie zna. Koperta kopii się nie zmienia.
  - Scalanie z dawnego zapisu (`mergeIn`) wersji nie przenosi: dawne kopie ich nie miały.
  - Paczka `.budowa` dla pomocnika nie niesie historii. To świadoma decyzja: pomocnik potrzebuje bieżącego stanu.
- **Testy:** `src/lib/study/yStudy.test.ts` (obieg dump → replaceAll, limit 5, kopia bez pola), `src/lib/backup/backupSnapshot.test.ts` (niezmieniony kształt).
- **Commit:** Fala 1 planu dopracowania, 2026-12-18.
## Nauka — przerwana runda quizu zachowuje odpowiedzi (Fala 1, 1.9 planu dopracowania, 2026-12-18)

- **Co robi:** odpowiedzi, od których przeszedłeś dalej, zapisują się od razu: trafiają do „Powtórki błędów” i dostają kartę powtórki (SRS). Przerwanie rundy ich nie kasuje. Wcześniej wszystko zapisywało się dopiero po ostatnim pytaniu, więc przerwana runda zostawiała po sobie nic.
- **Gdzie jest:** `src/components/study/QuizPanel.tsx` (`flushAnswers`, `unsavedResults`, ref `saved`), `src/lib/study/learnActions.ts` (`recordAnswers`), `src/lib/study/yStudy.ts` (`recordAnswers`, `applyAnswers`).
- **Jak działa:**
  - Zapis idzie przy „Dalej” (wtedy ocena „Od nowa / Dobrze” jest już ostateczna) i przy przerwaniu rundy (odpowiedzi na wszystkie pytania, na które odpowiedziano).
  - `recordAnswers` zapisuje tylko listę błędów i karty powtórek. Rekord, licznik rund, dzień serii i „wróciło do nauki” zostają przy końcu rundy (`recordRound`).
  - Pytania zapisane w trakcie nie trafiają do `recordRound` drugi raz, bo karta liczyłaby odpowiedź podwójnie. Śledzi je ref `saved`, zerowany przy starcie rundy.
- **Ograniczenia i pułapki:**
  - Egzamin próbny niczego nie zapisuje w trakcie (jak dotąd: bez powtórek i serii).
  - Przerwana runda nie liczy się do serii dni ani do licznika rund.
  - Odpowiedź udzielona na bieżące pytanie, ale bez „Dalej”, zapisze się dopiero przy przerwaniu rundy. Zamknięcie karty bez przerwania ją gubi.
  - Zmiana oceny po „Dalej” nie jest już możliwa.
- **Testy:** `src/lib/study/yStudy.test.ts` (`recordAnswers`, brak podwójnego liczenia), `e2e/quiz-abort-round.spec.ts` (sprawdzone: bez poprawki pada).
- **Commit:** Fala 1 planu dopracowania, 2026-12-18.

## Praca — faktura z rozliczenia budowy (KW1 planu Pracy, 2026-12-23)

- **Co robi.** W karcie budowy, w Pieniądze → Rozliczenie, przycisk „Faktura na 1000,00 zł” wystawia fakturę na to, co jest naliczone i jeszcze nie na fakturze. Gdy wszystko jest zafakturowane, przycisk nazywa się „Faktury tej budowy” i otwiera listę. Wpłata zapisana przy fakturze od razu pomniejsza „Zostało do zapłaty”.
- **Gdzie.** `src/lib/study/billingInvoice.ts` (`linesFromBilling`, `leftToInvoice`, `billedInvoices`), `InvoiceDialog.tsx` (`billing` zamiast `job`), `SiteBillingDues.tsx`, `billing.ts` (`BilledInvoices`, pozycja `vat`), `invoiceState.ts` (`invoiceBalances`, wpłaty budowy z `useSitePaid`), `siteStatement.ts` (`siteStatement` — to samo zestawienie w karcie i w Należnościach), `receivables.ts` (`siteInvoices`).
- **Jak działa.** Rekord faktury ma `source: "site"`; korekta przejmuje to pole. Faktura z rozliczenia to dokument do kwoty, którą rozliczenie już liczy, więc Należności, lista zleceń i „Do zafakturowania” ją pomijają — wiersz budowy pokazuje tylko jej numer i termin. Pierwsza faktura ma pozycje z rozliczenia, każda kolejna jedną pozycję z różnicą, bo godziny i punkty rosną i nie da się wskazać, która część była na poprzedniej. Przy cenach netto rozliczenie dostaje pozycję „VAT” z faktury. Wpłaty wpisane w rozliczeniu pokrywają faktury od najstarszej.
- **Ograniczenia i pułapki.** Kwoty w rozliczeniu są domyślnie brutto. Miesięczne zestawienie „Z budów” liczy tylko wpłaty wpisane w rozliczeniu. Starsza wersja aplikacji nie zna `source` i pokaże taką fakturę w Należnościach drugi raz.
- **Testy.** `src/lib/study/billingInvoice.test.ts`; e2e `e2e/site-billing.spec.ts` („KW1”).
- **Commit.** `f2007ee9`, 2026-12-23.

## Praca: poprawki ekranów po audycie (E1–E27, 2026-12-23)

- **Co robi.** Na telefonie wiersze list Pracy mają nazwę w całości, a liczby i przyciski pod nią: pozycje wyceny i faktury, braki, zlecenia, punkty, plan na dziś, etapy, roboty dodatkowe. Faktura, korekta i kilometrówka mieszczą się w oknie także z długą nazwą. „Zrób zdjęcie” na Budowie jest nad dolnym paskiem, a „Przed wejściem” i „Ustaw Pracę pod robotę” stoją pod szybkimi akcjami. Usunięcie zadania z planu ma „Cofnij”.
- **Wybór budowy.** Od 7 budów Budowa pokazuje 4 ostatnie i „Wszystkie (N)”: listę z szukaniem po nazwie i adresie (`SitePickDialog.tsx`, progi `PICK_FROM`, `PICK_RECENT`). Przycisk stoi obok przewijanego rzędu, nie na jego końcu, a długa nazwa w rzędzie jest ucinana (`max-w-64`), bo inaczej na telefonie wypychała go poza ekran. Karta „Przed wejściem” na telefonie idzie za budową z ekranu (`forSite` w `EntryCheck.tsx`), więc nie ma drugiego rzędu wyboru.
- **Pomieszczenia.** Historia, zmiana nazwy i usunięcie są w menu „⋯” (`SitePointsPanel.tsx`). Pole nazwy pojawia się dopiero po zamknięciu menu, bo otwarte menu zabrałoby mu fokus.
- **Karta zlecenia.** Wycena, status i faktura są w zakładce „Zlecenie” (`cardSection.ts`, `visibleSections`), od której karta zlecenia zaczyna; wcześniej panel stał nad zakładkami i spychał je o ok. 2400 px. „To zlecenie własne” w Papierach przełącza na nią od razu (`pickSection` w obsłudze przycisku, żeby zakładka była też zapamiętana). Zlecenie nie ma „Pieniędzy”, budowa szefa nie ma „Zlecenia”.
- **Faktura z błędami.** Fokus idzie na pierwsze złe pole, pola mają `aria-invalid` i `aria-describedby` do zdania na liście. Pusty NIP to „Wpisz NIP sprzedawcy.”, a nie „niepoprawny”.
- **Dziennik.** Na telefonie od dwóch przypomnień jest jeden wiersz „N przypomnień” do rozwinięcia. Pływający aparat znika przy przewijaniu w dół razem z górnym paskiem (klasa `header-hidden` z `AppHeader`).
- **Zdjęcia.** Plik, którego przeglądarka nie umie otworzyć, nie zapisuje się jako zdjęcie, także gdy jest mały (`prepareImage` w `src/lib/imagePrepare.ts`). GIF i SVG zostają bez sprawdzania.
- **Ograniczenia i pułapki.** `<fieldset>` ma domyślnie `min-inline-size: min-content`: w oknie zawsze dodawać `min-w-0`. Skróty narzędzi obok tytułu są od 1024 px, węziej pod kluczem.
- **Drobne z raportu B.** „Zdjęcia z dnia” po błędzie zostawiają w oknie tylko niezapisane zdjęcia, więc ponowienie nie dubluje wpisów. Próba z ponad 60 odczytami zachowuje pierwszy (ciśnienie początkowe). Budowa w archiwum nie przypomina o starych problemach. Usterka z planu usuniętej budowy powstaje bez budowy, z komunikatem, a nie w bieżącej. „Odpowiedzialny” pokazuje zmianę z drugiego urządzenia.
- **Usunięcie budowy (D15).** Zrzut do „Cofnij” obejmuje też wpisy w starym formacie (zwykły obiekt zamiast `Y.Map`) i takie, których ta wersja nie umie przeczytać (`removeSite` w `yStudy.ts`).
- **Testy.** `e2e/work-screens.spec.ts` (wystawanie okien, główna akcja, wybór budowy, fokus, „Cofnij”, zły plik), `e2e/site-points.spec.ts`, `e2e/invoice.spec.ts`.
- **Commit.** zob. `git log` („audyt E”), 2026-12-23.

## Praca — dokument wyceny i pusty Dziennik (C3 planu końcowego, 2026-12-23)

- **Dokument wyceny** (`QuoteDocPanel.tsx`): rabat i zaliczka to pola tej samej szerokości z jednostką („%”, „zł”) w środku. VAT to `ToggleGroup` („Bez VAT”, „Netto + VAT”, „Brutto”), dla czytnika grupa opcji, a nie trzy przyciski. Zapis i dane bez zmian.
- **Pusty Dziennik** (`StudyJournal.tsx`): „Wpis” w główce pojawia się od pierwszego wpisu albo gdy czeka szkic. Wcześniej zostaje samo „Dodaj wpis” w pustym stanie.
- **Testy.** `src/components/study/QuoteDocPanel.test.tsx`, `e2e/quote.spec.ts`, `e2e/study.spec.ts`.

**Pasek nauki (2026-12-24).** Skrót „0/18 tematów” nad Dziennikiem usunięty, bo zsuwał zakładki o ok. 50 px. Postęp nauki jest tylko w zakładkach Nauki (`src/components/study/StudyView.tsx`).

## Praca — branże: paczki, wybór i przełączanie (B1 i B2 planu branż, 2026-12-24)

- **Co robi.** Budowa ma branżę: Hydraulik albo Elektryk. Od niej zależą etapy, listy przy etapach, lista przed wejściem, punkty, zestawy, pola materiału, kalkulatory, dokumenty i słowa na ekranie. Jedna branża jest bieżąca: jej nazwę widać na przycisku obok tytułu „Praca”, a nowe budowy ją dostają. Które branże są włączone, ustawia się w Ustawieniach → Ogólne → „Branże”. Przy jednej włączonej okna o branżę nie pytają, ale przycisk zostaje.
- **Przełączanie.**
  - Bieżąca branża: przycisk obok tytułu Pracy (także paleta poleceń: „Branża: Elektryk”, i Ustawienia). Ekran przechodzi na ostatnio używaną budowę tej branży, a wyłączona branża przy tym się włącza. „Cofnij” oddaje i ustawienie, i budowę.
  - Branża bez budowy: ekran „Budowa” proponuje „Dodaj budowę” albo zmianę branży ostatniej budowy. Pozostałe budowy zostają w rzędzie u góry.
  - Wybór budowy innej branży też zmienia bieżącą, więc przycisk zawsze mówi to, co ekran. Gdy na liście są budowy różnych branż, przy nazwach stoi znak branży.
  - Nowa budowa: wybór w oknie „Nowa budowa”, na start bieżąca.
  - Istniejąca: karta budowy → „Papiery” → „Branża”, z „Cofnij”.
  - Prace mieszane: pod etapami „Etapy: Elektryk” (albo „Etapy: Hydraulik”) dokłada kroki drugiej branży, a jej punkty są na końcu listy „Dodaj punkt”.
  - Samouczek „Jak przełączać branże”: Ustawienia → „Branże” i ostatnia karta przewodnika po Pracy (opis w `docs/opis/powloka.md`).
- **Gdzie jest.** Paczki: `src/lib/study/trades/` (`types.ts`: `TradePack`; `registry.ts`: `TRADE_PACKS`, `tradePack`, `tradeOf`, `sitePack`, `cleanTrade`; `hydraulik.ts`, `elektryk.ts`: treść; `words.ts`: odmiana słów). Ustawienie: `src/lib/study/tradePrefs.ts` (`toggleTrade`, `withTrade`, `followTrade`), `src/components/settings/TradeSettings.tsx`. Przełącznik: `src/components/study/TradeSwitch.tsx`, `src/lib/study/tradeSwitch.ts` (`switchTrade`, `applyTrades`, `changeSiteTrade`), `src/lib/study/currentSite.ts` (`currentSite`, `useCurrentSite`), `SiteChips` w `SiteHome.tsx`, polecenia `praca.branza-*` w `src/lib/commands/builtin.ts`. Budowa: `siteActions.ts` (`setSiteTrade`, `replaceStages`), `SiteTradeRow.tsx` (`TradeChoice`, `SiteTradeRow`), `NewSiteDialog.tsx`, `tradeContext.ts`, `TradeIcon.tsx`.
- **Jak działa.**
  - Branża jest w karcie budowy (`trade`); brak pola to hydraulik, więc dawne budowy się nie zmieniają. Włączone branże i bieżąca (`def`) to ustawienie urządzenia (`kaczy.study.trades.v1`) i nie zmienia ono żadnej budowy.
  - Branża na przycisku nie ma osobnego stanu. `useCurrentSite` wybiera budowę na ekran: z arkusza wpisu (`study.site`), a bez niej ostatnio używaną z bieżącej branży. Przycisk pokazuje branżę tej budowy, a gdy żadnej nie ma, bieżącą z ustawienia.
  - Bieżąca idzie za budową w `setSite` i przy zakładaniu budowy (`followTrade`). Wyłączonej branży nie włącza: to robi tylko przełącznik.
  - `applyTrades` zapisuje branże i budowę razem, a cofa w odwrotnej kolejności, bo `setSite` sam przestawia bieżącą. Przełącznik i Ustawienia mają wspólne id dymka: każde „Cofnij” oddaje cały zapis, więc na ekranie jest tylko ostatnie.
  - Zmiana branży podmienia etapy nieruszone. Zostają zrobione, własne i te z kwotą w „Rozliczeniu” (`stagesForTrade`, `keep`), tak samo punkty, materiał i wpisy. Ponad 20 etapów odpada koniec nowej listy, a dymek wymienia, co się nie zmieściło.
  - Dane spoza hydrauliki zapisują się pod nowymi kluczami, a starsza wersja aplikacji widzi wartości, które zna. Punkt elektryka to `type: "inny"` z `kind`. Lista przed wejściem ma klucz `items:elektryk`, a własne zestawy `own:elektryk`. Tak samo wyglądają w kopii JSON i w pliku `.budowa`. Szczegóły: `docs/dane-wersje.md`.
  - Nowa budowa z pliku `.budowa` dostaje etapy w kolejności nadawcy (`replaceStages`), nie z paczki.
  - Przypomnienie „montaż bez protokołu próby” dotyczy branż z próbą szczelności (`protocol: "pressure"`). U elektryka pojawia się tylko po wpisie z tematem próby.
  - Braki podpowiadają materiał z budów tej samej branży, a przy małej historii z katalogu paczki.
  - Nauka jest o hydraulice, więc widać ją tylko z włączonym Hydraulikiem. Postęp zostaje.
- **Ograniczenia i pułapki.**
  - Pliki paczek importują z modułów logiki tylko typy (`import type`). Zwykły import zamknąłby cykl, bo logika importuje rejestr.
  - Etap odbioru ma w każdej paczce id `odbior`, a ostatni typ punktu to `inny`. Pilnuje tego test.
  - Klucze kroków (`podejscie`, `proba`, `montaz`) i podłączeń (`z`, `c`, `k`) są wspólne, bo zapisują się w danych. Paczka daje im tylko nazwy. U elektryka to kabel, osprzęt, pomiar (od 2026-12-25; wcześniej pomiar był drugi, więc punkt z dwiema kratkami sprzed tej daty pokazuje teraz „osprzęt”), a punkt jest zrobiony i płatny po pomiarze.
  - Przełącznik niczego nie filtruje: Dziennik, Klienci, Dziś i Nauka pokazują wszystkie branże.
  - Karta budowy mieszka w Dzienniku i otwiera się z adresu (`?budowa=`). Gdy Dziennik już jest na ekranie, sama zmiana adresu nic w nim nie uruchamia, dlatego `StudyView` podaje mu licznik `cardRequest`.
  - Jedna główna branża na budowę (decyzja właściciela). Budowa z nieznaną branżą, np. z nowszej wersji, działa jak hydraulik i nie traci zapisanej nazwy.
  - Poza paczką są nadal: treść Nauki, przykładowa budowa i rodzaje instalacji w Planach (B7).
- **Testy.** `src/lib/study/trades/{registry,hydraulik,elektryk}.test.*` (hydraulik równy wzorcowi `hydraulik.przed-b1.json`), `points.test.ts`, `kits.test.ts`, `yEntryCheck.test.ts`, `tradeSwitch.test.ts`, `TradeSwitch.test.tsx`; `e2e/electrician.spec.ts` (przełącznik od hydraulika do elektryka i z powrotem, „Cofnij”, klawiatura, paleta, ustawienia, dzień elektryka bez słów hydraulika, dwie branże, jedna branża, dostępność).
- **Commit.** B1: `c4cfc093` (2026-12-24); B2: `4ce39540`, 2026-12-24; przełącznik obok tytułu: 2026-12-25.

## Praca — elektryk: etapy, punkty i kalkulatory (B4 planu branż, 2026-12-24)

- **Co robi.** Budowa elektryka ma etapy od trasowania do odbioru, z miejscem na zdjęcia przed zakryciem, oraz punkty (gniazda, włączniki, lampy), osprzęt i przewody z katalogu. Trzy kalkulatory liczą spadek napięcia, przekrój z zabezpieczeniem i długość kabla z zapasem. Pomiary mają osobny rozdział niżej.
- **Gdzie jest.** Treść: `src/lib/study/trades/elektryk.ts`. Wzory: `src/lib/study/electric.ts` (`voltageDrop`, `loadCurrent`, `CONDUCTORS`, `BREAKERS`, `LAY_METHODS`). Ekran: `src/components/study/ElectricCalculators.tsx`, wspólne pola w `CalculatorParts.tsx`, okno `CalculatorsSheet.tsx`.
- **Jak działa.** Każda stała ma źródło w komentarzu i pod kalkulatorem na ekranie (PN-HD/IEC 60364-5-52, IEC 60898-1). Puste albo złe dane dają brak wyniku, nie domysł. Przycisk kalkulatorów pokazuje najpierw branżę miejsca, z którego go otwarto, potem pozostałe włączone.
- **Ograniczenia i pułapki.**
  - Zakres to mieszkania i domy. Obciążalność dotyczy miedzi w PVC, 30 °C i jednego obwodu, bez współczynników dla wiązek i ocieplenia.
  - Kalkulator przekroju zaczyna od ułożenia C, czyli najkorzystniejszego. Przy innym ułożeniu trzeba je zmienić.
  - Spadek napięcia pomija reaktancję.
  - Wyniki pomagają wybrać, ale nie zastępują projektu ani osoby z uprawnieniami.
- **Testy.** `src/lib/study/electric.test.ts` (wyniki policzone ręcznie), `src/components/study/ElectricCalculators.test.tsx`, `src/lib/study/trades/elektryk.test.ts`, `e2e/electrician.spec.ts`.
- **Commit.** `4ce39540`, 2026-12-24.

## Praca — protokół pomiarów instalacji elektrycznej (2026-12-24)

- **Co robi.** Na karcie budowy zapisujesz obwody z rozdzielnicy i wyniki z miernika: ciągłość PE, izolację (także „>500”), pętlę zwarcia, prąd i czas RCD, biegunowość, ocenę osoby mierzącej i uwagi. Do tego data, osoba, numer uprawnień, miernik i podpis. Z tego powstaje PDF do zapisania albo udostępnienia. Aplikacja zapisuje wyniki i ich nie ocenia: nie ma progów ani kolorów „w normie”, a ocenę wybiera człowiek.
- **Gdzie jest.** Ekran: `src/components/study/SiteMeasurePanel.tsx`, `MeasureCircuitRow.tsx`, `MeasureSignatureDialog.tsx`, `DraftField.tsx`, `settleFields.ts`. Logika: `src/lib/study/measure.ts` (`cleanCircuit`, `cleanMeasureHead`, `parseReading`, `measurePrint`, `suggestHead`, `buildMeasureProtocol`, `planMeasureImport`). Dane: `yMeasure.ts`, `measureStore.ts`. PDF: `measurePdf.ts`.
- **Jak działa.** Mapa Yjs `studyMeasure`: `c␁budowa␁id` = obwód, `h␁budowa` = nagłówek z podpisem. Różne obwody wpisane na dwóch telefonach scalają się bez strat; dla tego samego obwodu i dla nagłówka wygrywa ostatni zapis. Pole zapisuje się przy wyjściu z niego i przy zamknięciu karty. Zła liczba zostaje w polu z błędem, a PDF, podpis i zwinięcie obwodu czekają na poprawkę (`settleFields`). Znak „>” należy do liczby: nowa liczba izolacji zaczyna bez niego, a powrót do zapisanej go oddaje (`overDraft` w `CircuitReadingField.tsx`). „Jak ostatnio” podpowiada osobę z jej numerem uprawnień i miernik z innych budów, bez osobnego klucza. Podpis przechowuje odcisk treści z chwili otwarcia pola podpisu; każda późniejsza zmiana daje „treść zmieniono po podpisie” na ekranie i w PDF. Kopia obwodu bierze nazwę, zabezpieczenie, przewód i RCD, bez wyników.
- **Ograniczenia i pułapki.** Do 100 obwodów na budowę. Czcionka PDF nie ma znaku Ω, więc jednostki są słownie („omy”, „megaomy”). Paczka `.budowa` nie zawiera osoby, numeru uprawnień ani podpisu, a import nie nadpisuje wyników z urządzenia. Protokół ma jeden nagłówek, więc gdy wyniki z pliku mają inną datę albo miernik, zostają dane stąd, a okno importu o tym ostrzega (`measureOther`). Obraz podpisu musi być znany `journalRefs.ts` (`addMeasureSignatures`), inaczej sprzątanie obrazów go skasuje. Kopia i zgodność ze starszą wersją: `docs/opis/dane.md`, `docs/dane-wersje.md`.
- **Testy.** `src/lib/study/measure.test.ts`, `yMeasure.test.ts`, `measureStore.test.ts`, `measurePdf.test.ts`, `convergence.measure.prop.test.ts`; `src/components/study/SiteMeasurePanel.test.tsx`, `MeasureSignatureDialog.test.tsx`; `src/lib/imageWriters.test.ts`, `src/lib/untrustedInput.prop.test.ts`.
- **Commit.** `4ce39540`, 2026-12-24.

## Praca — jednostki w cenniku i „Moja stawka” (B3 planu branż, 2026-12-25)

- **Co robi.**
  - Pozycja cennika robocizny ma jednostkę: „Malowanie 25 zł/m²”, „Punkt elektryczny 120 zł/pkt”. Bez jednostki cena jest za usługę. Jednostka przechodzi do pozycji wyceny, a stamtąd do PDF-u i faktury.
  - W wycenie pole „Jednostka” podpowiada typowe jednostki, a „m2” z klawiatury zapisuje jako „m²”. Rury i przewody z cennika wchodzą w metrach.
  - „Moja stawka” liczy, ile brać za godzinę. W karcie budowy („Pieniądze” → „Rozliczenie” → „Godziny” → „Policz moją stawkę”) ustawia stawkę tej budowy. W Kalkulatorach dodaje do cennika pozycję „Robocizna” w zł/h. Pod wynikiem stoi, że to kwota bez VAT (2.10).
- **Gdzie jest.** `src/lib/units.ts` (`tidyUnit`, `priceWithUnit`, `WORK_UNITS`, `MATERIAL_UNITS`), `src/lib/pricing.ts` (`PricingItem.unit`), `src/lib/study/yPricing.ts`, `src/lib/study/quoteSuggest.ts` (`materialChips`, `suggestPrice`), `src/lib/study/myRate.ts` (`computeRate`, `minHourly`, `rateInputStore`), `TradePack.wages` w paczkach branż. Ekrany: `PricingManager.tsx`, `SiteJobPanel.tsx`, `MyRateCalc.tsx` (używany w `SiteBillingPanel.tsx` i `CalculatorsSheet.tsx`).
- **Jak działa.**
  - Wzór: (zarobek × (1 + składki) + koszty firmy na miesiąc ÷ godziny pracy) ÷ (godziny płatne ÷ godziny pracy). Plan mówił o koszcie na godzinę i części płatnego czasu. Formularz pyta o kwotę i godziny w miesiącu, bo te liczby się zna; wynik jest ten sam.
  - Aplikacja niczego nie zgaduje. Bez kosztów albo godzin wynik nazywa się „Sam koszt godziny”, a zdanie pod nim mówi, czego nie obejmuje. Pole z literówką wstrzymuje wynik.
  - Średnia GUS (październik 2024) wchodzi tylko po stuknięciu, z nazwą grupy zawodów. Hydraulików GUS nie podaje osobno, więc ich kwota dotyczy całej grupy 712.
  - Metry poznaje się po nazwie: katalogi rur i przewodów wszystkich branż oraz własne nazwy wpisane kiedyś jako rura (`ownLengths`).
  - Podstawiona cena zawsze ustawia też jednostkę, także pustą. Inaczej cena za usługę przejęłaby „m” po wcześniej stukniętej rurze.
  - Kwota ponad limit cennika (`PRICING_PRICE_MAX`) nie zapisuje się, a „Cofnij” zdejmuje tylko tę jedną pozycję, bo cennik mógł się w tym czasie zmienić na drugim urządzeniu.
  - Pola „Mojej stawki” są na urządzeniu (`kaczy.study.myRate.v1`, w kopii ustawień). Cennik jest w dokumencie i się synchronizuje.
- **Ograniczenia i pułapki.**
  - Do sprawdzenia co roku: `EMPLOYER_CONTRIBUTIONS` (składki 2026), `MIN_HOURLY` (2026 i 2027) i kwoty GUS w paczkach. Po 2027 ostrzeżenie o najniższej stawce znika, dopóki ktoś nie dopisze roku.
  - Dane GUS dotyczą firm od 10 osób i zawierają premie. To zarobek pracownika, nie cena usługi.
  - Starsza wersja aplikacji zachowuje jednostkę w dokumencie, ale gubi ją w swojej kopii JSON (`docs/dane-wersje.md`).
  - Materiał we wpisach Dziennika ma nadal tylko sztuki i metry. Inne jednostki dojdą z branżą, która ich potrzebuje (B5).
- **Testy.** `src/lib/units.test.ts`, `src/lib/pricing.test.ts`, `src/lib/study/{myRate,quoteSuggest,pricingStore}.test.ts`, `src/components/study/{MyRateCalc,QuoteDocPanel}.test.tsx`, `trades/registry.test.ts`; `e2e/pricing-units.spec.ts` (cennik → wycena → PDF, stawka budowy).
- **Commit.** `1a37f5b1`, 2026-12-25.

## Praca — „Zakończ dzień” zapisuje wyjście i daje godziny (krok 1.8, 2026-12-26)

- **Co robi.** Po „Zacznij dzień” przycisk „Zakończ dzień” pokazuje się od 15:00 także bez żadnego wpisu. Pierwszy krok pyta o godzinę wyjścia z każdej budowy, na której jest wejście bez wyjścia. „Zapisz wyjście” pokazuje policzony czas, a „Wpisz godziny” otwiera okno z gotową liczbą. „Pomiń” niczego nie zapisuje.
- **Gdzie jest.** `src/components/study/EndDaySheet.tsx`, `DayHoursDialog.tsx`, `src/lib/study/entryCheck.ts` (`openPresences`, `suggestedExit`, `exitAt`, `visitsDay`: po północy wizyty i „Wpisz godziny” są z wczoraj), `nextAction.ts`.
- **Jak działa.** Wyjście trafia do tego samego pola co „Wychodzę” (`CheckRecord.leftAt`), bez zmiany kształtu danych. Podpowiadana godzina to teraz albo wejście na następną budowę tego dnia. Okno godzin pokazuje też budowę bez wpisu, jeśli ma wejście i wyjście. Godziny zapisuje dopiero „Zapisz” w tym oknie, bo obecność to podpowiedź (zasada z 1.6).
- **Ograniczenia i pułapki.** Wyjście w przyszłości i przed wejściem jest odrzucane. Po północy (do 5:00) liczy się wczorajsze wejście. Jeden dzień i jedna budowa mają jedno wejście i jedno wyjście, więc przerwy z wyjazdem nie widać.
- **Testy.** `entryCheck.test.ts`, `nextAction.test.ts`, `DayHoursDialog.test.tsx`, `e2e/end-day.spec.ts` (1.8).
- **Commit.** zob. `git log` (krok 1.8), 2026-12-26.

## Praca: inne wpisy w trakcie próby szczelności (krok 1.7, 2026-12-26)

- **Co robi.** Próba trwa np. 30 minut i nie blokuje już dziennika. „Zapisz wpis” zapisuje wpis bez próby, a próba biegnie dalej na karcie nad zakładkami Pracy z czasem do końca i przyciskiem „Minutnik” / „Wpisz wynik”. Zamknięcie arkusza, w którym jest tylko trwająca próba, też przenosi ją na kartę. Może biec kilka prób naraz.
- **Gdzie jest.** `src/lib/study/parkedTests.ts` (`parkTest`, `parkBareDraftTest`, `updateParkedTest`), `src/components/study/RunningTestCards.tsx`, zapis i zamknięcie w `JournalEntrySheet.tsx`, `attachEntryTest` w `journalActions.ts`, `runningTest.ts` (`useRunningTests`, `nextRunningTest`).
- **Jak działa.** Odłożone próby są w `kaczy.study.runningTests.v1` na tym urządzeniu (próba, budowa, temat, id wpisu). Wynik dopisuje się do wpisu, z którego próba wyszła. Gdy tego wpisu już nie ma albo ma własną próbę, powstaje nowy: „Zrobione” przy szczelnej, „Problem” przy nieszczelnej. Alarm na koniec ma każda próba osobno, a powiadomienie przy zamkniętej aplikacji dostaje ta, która kończy się najwcześniej.
- **Ograniczenia i pułapki.** Odłożona próba nie synchronizuje się i nie wchodzi do kopii. Próba rozpoczęta w edycji zapisanego wpisu zostaje w tej edycji. Starsza wersja aplikacji nie zna klucza i nie pokaże karty.
- **Kilka prób naraz.** `PushScheduleSync` planuje osobne powiadomienie na koniec każdej trwającej próby (`PushInput.pressure` to lista).
- **Testy.** `parkedTests.test.ts`, `editDraft.test.ts`, `e2e/pressure-timer.spec.ts`.
- **Commit.** zob. `git log` (krok 1.7), 2026-12-26.

## Praca — rozdzielnica: obwody z punktów, opis do druku i pomiary po kolei (E1–E3 planu elektryka, 2026-12-27)

- **Co robi.** Panel „Rozdzielnica i pomiary” (karta budowy → Punkty) trzyma wszystko o obwodzie w jednym wierszu.
  - **E1.** Obwód ma przewód, wyłącznik RCD (nazwa grupy, np. „RCD 1”) i jego typ. Kolejność zmienia się palcem za uchwyt albo „Wyżej” i „Niżej” w menu. „Utwórz z punktów” zakłada obwody z punktów budowy; przy punkcie można wybrać inny obwód.
  - **E2.** „Opis rozdzielnicy” zapisuje PDF: listę na drzwiczki (A5 albo A4) lub paski etykiet pod aparaty.
  - **E3.** „Wpisuj po kolei” pokazuje jeden rodzaj wyniku dla wszystkich obwodów. „Dalej” na klawiaturze przechodzi do następnego obwodu. Nad listą jest „Zmierzone 7 z 12”.
  - Nowy rodzaj punktu: „Ładowarka auta”.
- **Gdzie jest.** Logika: `src/lib/study/board.ts` (`orderPatches`, `circuitsFromPoints`, `pointsByCircuit`, `modulesOf`, `boardLabels`, `buildBoardSheet`). Akcje na obwodach i punktach naraz: `boardStore.ts`. PDF: `boardPdf.ts`. Widoki: `SiteMeasurePanel.tsx`, `MeasureCircuitRow.tsx`, `MeasureSequence.tsx`, `CircuitReadingField.tsx`, `BoardPrintMenu.tsx`, wybór obwodu w `SitePointsPanel.tsx`.
- **Jak działa.**
  - Nowe pola obwodu (`cable`, `rcdGroup`, `rcdType`) są w `studyMeasure`, a `circuit` punktu w `studyPoints` (`docs/dane-wersje.md`). Plan zakładał osobny `SiteBoardPanel.tsx`; został jeden panel, bo dwie listy tych samych obwodów trzeba by czytać i poprawiać dwa razy.
  - Przestawienie zmienia `order` jednego obwodu (środek między sąsiadami). Całość numeruje się od nowa tylko wtedy, gdy między sąsiadami nie ma już liczby.
  - Co staje się obwodem, mówi `PointType.circuit` w paczce branży: gniazda — jeden na pomieszczenie, oświetlenie i rolety — jeden na budowę, siła, płyta i ładowarka — osobno. Internet i domofon nie dostają obwodu. Drugie użycie dopisuje nowe punkty do istniejących obwodów po nazwie.
  - Aplikacja nie zgaduje zabezpieczenia ani przewodu. Te dane trafiają do dokumentów, więc wpisuje je elektryk.
  - Typ RCD jest wspólny dla grupy: zmiana na jednym obwodzie zmienia go na wszystkich. Obwód wchodzący do grupy przejmuje jej typ, a grupa bez typu dostaje typ wpisany przy obwodzie bez grupy.
  - Dwa pomieszczenia o tej samej nazwie dostają osobne obwody („Gniazda Pokój”, „Gniazda Pokój 2”); dopisywanie patrzy, który z nich zasila to pomieszczenie.
  - Paczka `.budowa` od pomocnika uzupełnia puste pola opisu obwodu i wpina punkty, które tu nie mają obwodu. Zapisane tutaj zostaje, a okno importu podaje liczbę różnic (`planMeasureImport`, `planImport`).
  - Przewodu i RCD nie ma w protokole ani w jego odcisku (`measurePrint`), więc ich dopisanie nie unieważnia podpisu. Zmiana kolejności unieważnia, bo zmienia numery w tabeli.
  - Szerokość etykiety to 18 mm na moduł; liczba modułów jest z zapisu biegunów w zabezpieczeniu („B16 3P” → 3, „C20 3P+N” → 4). Etykieta RCD ma zawsze 2 moduły i stoi przed pierwszym obwodem grupy.
- **Ograniczenia i pułapki.** Etykiety trzeba drukować w skali 100%. RCD czterobiegunowy ma w rzeczywistości 4 moduły, więc jego etykieta jest za wąska. Punkt z usuniętym obwodem znaczy „bez obwodu”. Progów przy wynikach nie ma do czasu potwierdzenia przez elektryka z uprawnieniami (E0).
- **Testy.** `board.test.ts`, `boardStore.test.ts`, `boardPdf.test.ts`, `sitePackage.test.ts`, `SiteMeasurePanel.test.tsx`; `e2e/electrician.spec.ts` („rozdzielnica”: przeciąganie, axe, 44 px, trzy pliki PDF).
- **Commit.** zob. `git log` (E1–E3), 2026-12-27.
