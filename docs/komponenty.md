# Stany komponentów

Jedna tabela stanów dla kontrolek z `src/components/ui/` (plan warstwy wizualnej, W4.4). Nowa kontrolka dostaje komplet stanów z tej tabeli albo wpisuje tu, czego nie ma i dlaczego.

## Wspólne zasady

Teksty w komponentach (kto mówi, przyciski, liczby i daty): `docs/teksty.md`.

- **Hover** działa tylko na urządzeniu z kursorem. Tailwind v4 owija `hover:` w `@media (hover: hover)`, więc na dotyku stan nie „przykleja się” po stuknięciu.
- **Fokus** pokazuje `focus-visible:ring-2 ring-ring` i nigdy nie zależy od samego koloru tła.
- **Wciśnięcie** robi `pressable` (`src/index.css`): przesunięcie o 1 px w dół i przyciemnienie. Przycisk dokłada też wewnętrzny cień.
- **Nieaktywny** ma jeden wzór: tekst `--faint` (`text-faint`) i brak cienia. Nie używa `opacity-*`, bo blady element wygląda na zepsuty. Wypełnione warianty przechodzą na tło `bg-muted`. Strażnik `disabledOpacity` w `src/test/designTokens.test.ts` liczy stare `disabled:opacity-*`.
- **Wybrany** oznacza obrys albo tło w akcencie (`primary`) razem z atrybutem ARIA (`aria-selected`, `aria-pressed`, `aria-current`, `data-state="on"`). Kolor bez atrybutu nie wystarcza.
- **Ładowanie** pokazuje kółko zamiast pierwszej ikony, `aria-busy` i blokadę kontrolki. Etykieta zostaje, więc szerokość nie skacze.

## Tabela

| Komponent | Spoczynek | Hover | Fokus | Wciśnięty | Wybrany | Nieaktywny | Ładowanie |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `Button` (`ui/button.tsx`) | wariant | tło `/90` lub `bg-muted` | pierścień + offset | `pressable` + wewnętrzny cień | — (używaj `ToggleGroup`) | `text-faint`, wypełnione na `bg-muted`, bez cienia | `loading`: kółko, `aria-busy`, `disabled` |
| `Card variant="interactive"` (`ui/card.tsx`) | obrys `border` | obrys `foreground/25` | pierścień | `pressable` | obrys `primary` przy `aria-selected` / `aria-pressed` / `aria-current` | `aria-disabled`: `text-faint`, bez reakcji | — (treść karty pokazuje własny stan) |
| `ListRow` (`ui/list-row.tsx`) | statyczny | — | — | — | — | — | — |
| Pigułka (`Button variant="pill"`) | obrys `primary/40` | tło `primary/10` | pierścień | `pressable` | — | obrys `border`, `text-faint` | jak `Button` |
| Pigułka neutralna (`chip`) | obrys `border` | tło `muted` | pierścień | `pressable` | `aria-pressed`: obrys `primary`, tło `primary/10` | `text-faint` | jak `Button` |
| Pigułka-podpowiedź (`chip-soft`) | tło `muted`, bez obrysu | tło `primary/10` | pierścień | `pressable` | — | `text-faint` | jak `Button` |
| Pigułka „dodaj” (`chip-add`) | obrys przerywany, tekst wyciszony | obrys `primary`, tekst pełny | pierścień | `pressable` | — | `text-faint` | jak `Button` |
| Pole wyboru (`ui/select.tsx`) | jak `Input`; `md` h-10, `sm` h-9, na dotyku 44 px | obrys mocniejszy | pierścień | systemowa lista | — | `text-faint`, obrys `border` | — |
| Przełącznik „jedna z kilku” (`ui/tabs.tsx`, `ui/toggle-group.tsx` wariant `segment`, `ui/segmented.tsx`) | tor `bg-muted/60` (`rounded-card`, `p-1`), pozycja: tekst wyciszony, `border-transparent` | tekst `foreground` | pierścień | `pressable` (segment) | `data-state="active"` / `"on"`: karta `bg-card` + `shadow-elevation-1`, obrys `primary/40`, tekst `primary-ink` `font-semibold` (W-1) | wzór Radix (`data-disabled`) | — |

## Czego jeszcze nie ma

- `ListRow` jest statyczny. Klikalny wiersz stawia w środku `<button>` albo ma akcję w slocie `action`. Stany wiersza dojdą razem z migracją list (W3.2).
- `aria-[current]` w `Card interactive` reaguje na sam atrybut. Nie ustawiaj `aria-current="false"`, tylko pomiń atrybut.

## Przełącznik „jedna z kilku” (W-1)

Zakładki (`Tabs`), segment (`ToggleGroup`) i `Segmented` z Ustawień mają jeden wzór: wybrana pozycja to uniesiona karteczka z cienkim obrysem w kolorze akcentu stylu i tekstem `primary-ink`. Karteczkę rysuje `.pill-item::before` (`motion.css`), a do nowej pozycji przesuwa ją `useSlidingPill` (`ui/sliding-pill.ts`). Nie nadpisuj tła toru ani wyglądu wybranej pozycji w miejscu użycia; wyjątek to kolor tekstu, który niesie znaczenie (np. „Szczelna” / „Nieszczelna” w próbie ciśnienia). Wybór wielu naraz (filtry Kalendarza, etykiety) to pigułki `chip` z `aria-pressed`, nie ten wzór. Obrys jest `border-transparent` na każdej pozycji, więc wybór nie przesuwa układu.

`TabsList` i `TabsTrigger` mają też `variant="plain"`: role, strzałki i pierścień fokusu bez toru, wygląd daje miejsce użycia. Nie pisz własnego `role="radiogroup"` ani `"tablist"`: wybór wartości to `ToggleGroup` albo `Segmented` (strzałka przenosi fokus, Enter wybiera), a przełączanie treści to `Tabs` z `TabsContent` (strzałka od razu przełącza).

Rozmiary pigułek: `size="chip"` (w linii tekstu: 12 px tekstu, 14 px ikona, 44 px na dotyku) i `size="chip-md"` (w rzędzie akcji: 14 px tekstu). Tekst pigułki się łamie (`whitespace-normal`); `truncate` w `className` przywraca jedną linię.

## Wykres: `ChartFrame` (W5.1)

Każdy wykres stoi w `ChartFrame` (`ui/chart-frame.tsx`): `title`, `value` (suma, `num-lg`), `range`, `series` (podpis + kolor + kształt `bar`/`hatch`/`line`/`dash`), `plotClassName` (wysokość), `table` (zwinięta tabela „Pokaż dane”, wtedy wykres jest `aria-hidden`). Recharts tylko w `children`; dymek i podpisy osi z `ui/chart-style.ts`. Druga seria w tym samym kolorze rodziny dostaje inny kształt (`HatchPattern` w `<defs>`), nie tylko inną barwę.

## Małe wykresy (W5.3)

`ui/mini-charts.tsx`: `Sparkline` (przebieg, kolor z `currentColor`), `WeekBars` (pon–nd, dziś w akcencie), `ProgressRing` (0–1). Bez recharts, zawsze `aria-hidden` — wartość podaje tekst obok. Nowy pierścień postępu nie rysuje własnego SVG, tylko bierze `ProgressRing`.

## Pusty stan (W5.4)

`StatusPanel` + `Sketch` (`art/Sketch.tsx`): w liście działu `size="inline"` w obu. Rysunek to ścieżki z `lib/emptyGlyphs.ts` (viewBox 120×84, kończy się nad liniami kartki na y=72). Jedno zdanie w `title`, opcjonalny `description`, jedna akcja główna (`Button` domyślny), najwyżej jedna zapasowa (`outline`). Brak wyników wyszukiwania: `tone="no-results"` i „Wyczyść wyszukiwanie”.

## Pole formularza: `Field` (W4.6)

`ui/field.tsx`: etykieta nad polem (`ui-label`), `hint` pod nim (`ui-hint`), `error` w miejscu podpowiedzi z ikoną `CircleAlert` i `role="alert"` (nie tylko kolorem), `unit` jako przyrostek w polu (`zł`, `kg` — nie w etykiecie; czytnik słyszy go przez `aria-describedby`, napis jest `aria-hidden`; nie do `type="number"` — strzałki przeglądarki stałyby pod nim), `optional` dopisuje „(nieobowiązkowe)”. Dziecko to funkcja: `<Field label="Kwota" unit="zł">{(c) => <Input {...c} className={cn("tabular-nums", c.className)} />}</Field>` — `c` niesie `id`, `aria-invalid`, `aria-describedby` i `pr-10` przy jednostce, więc klasę trzeba scalić przez `cn`. Wysokość pola daje `Input` (`h-10`). Przy błędzie `Field` ustawia `aria-invalid` sam. Dłuższy opis przy etykiecie idzie w `hint`, nie w nawiasie w etykiecie.

Wdrożone: Długi (`AddForm`, `EditDebtForm`), Grafik (`NewScheduleWizard`, `ShiftTypeDialog`, `DayDialog`, `PatternDialog`, `RangeCopyDialog`), Skarbiec (`VaultDialogs`), Praca (`NewSiteDialog`, `CustomQuestionsDialog`), `CustomTemplateDialog`; surowy `<input>`/`<select>`/`<textarea>` też przyjmuje `{...c}`. Pełna lista i wyjątki w `docs/opis/wspolne.md`. W selektorach testów etykieta bez jednostki (`getByLabel("Kwota", { exact: true })`).
