import { useHoldAutoUpdate } from "@/hooks/useHoldAutoUpdate";
import { barFill } from "@/lib/barFill";
import { useMemo, useRef, useState } from "react";
import { SectionCard } from "@/components/ui/section-card";
import { Camera, Salad, Star, Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { useNow } from "@/lib/dayClock";
import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey } from "@/lib/week";
import { byMealOrder, favoriteId, mealKey, proteinRangeFor, rangeAverage, DIET_KCAL_MAX, DIET_PROTEIN_MAX, DIET_TEXT_MAX, recentMeals, repeatDayInputs, summarizeDay, summarizeRange, type DaySummary, type DietGoals, type Meal, type MealFavorite, type MealTemplate } from "@/lib/diet/model";
import { addMeal, pinMeal, removeMeal, restoreMeal, setDietGoals, useDietGoals, useMealFavorites, useMeals } from "@/lib/diet/store";
import { useWeights } from "@/lib/weight/store";
import { cn } from "@/lib/utils";
import { EntryDayPicker } from "./EntryDayPicker";
import { FavoriteMeals } from "./FavoriteMeals";
import { unpinWithUndo } from "./favoriteActions";
import { amountText, parseAmountField } from "./dietFormat";
import { entryDayPhrase } from "@/lib/entryDay";
import { pluralPl } from "@/lib/plural";
import { useFeatureFlags } from "@/lib/featureFlags";
import { parseNutritionLabel } from "@/lib/diet/labelParser";

const MEAL_FORMS: [string, string, string] = ["posiłek", "posiłki", "posiłków"];
import { toastWithUndo } from "@/lib/undoToast";
import { toast } from "sonner";

/** Sekcja „Dieta” w dziale Ćwiczenia: dziś (posiłki, sumy, cele), dodawanie i tydzień wstecz. */
export function DietSection() {
  const meals = useMeals();
  const goals = useDietGoals();
  const today = localDayKey();
  const todays = useMemo(() => meals.filter((m) => m.day === today).sort(byMealOrder), [meals, today]);
  const summary = summarizeDay(meals, today);
  const week = useMemo(() => summarizeRange(meals, today, 7, addDaysToKey), [meals, today]);
  const favorites = useMealFavorites();
  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites]);
  // C4.1: przypięte nie powtarzają się w „ostatnich”.
  const recent = useMemo(() => recentMeals(meals, 5, new Set(favorites.map((f) => mealKey(f.text)))), [meals, favorites]);
  const yesterday = addDaysToKey(today, -1);
  // CW5: tylko te, których dziś jeszcze nie ma — przycisk znika, gdy wszystko już jest.
  const yesterdayCount = useMemo(() => repeatDayInputs(meals, yesterday, today).length, [meals, yesterday, today]);

  return (
    <SectionCard icon={Salad} title="Dieta" bodyClassName="space-y-4">

      <TodaySummary summary={summary} goals={goals} />

      {todays.length === 0 ? (
        <p className="text-sm text-muted-foreground">Dziś bez posiłków. Dodaj pierwszy poniżej.</p>
      ) : (
        <ul className="divide-y divide-border/50" data-testid="diet-today">
          {todays.map((m) => <MealRow key={m.id} meal={m} pinned={favoriteIds.has(favoriteId(m.text))} />)}
        </ul>
      )}

      <AddMealForm favorites={favorites} recent={recent} yesterdayCount={yesterdayCount} onRepeatYesterday={() => repeatYesterday(meals, yesterday, today)} />
      <GoalsForm goals={goals} />
      <WeekList days={week} today={today} goals={goals} />
    </SectionCard>
  );
}

function TodaySummary({ summary, goals }: { summary: DaySummary; goals: DietGoals }) {
  const unknownKcal = summary.meals - summary.kcalKnown;
  return (
    <div className="grid gap-2 sm:grid-cols-2" data-testid="diet-summary">
      <Stat label="Kalorie" value={summary.kcal} unit="kcal" goal={goals.kcal ? `z ${goals.kcal} kcal` : undefined} ratio={goals.kcal ? summary.kcal / goals.kcal : undefined} note={unknownKcal > 0 ? `${unknownKcal} ${pluralPl(unknownKcal, MEAL_FORMS)} bez kalorii` : undefined} />
      <Stat label="Białko" value={summary.protein} unit="g" goal={goals.protein ? `z ${goals.protein} g` : undefined} ratio={goals.protein ? summary.protein / goals.protein : undefined} note={summary.meals - summary.proteinKnown > 0 ? `${summary.meals - summary.proteinKnown} ${pluralPl(summary.meals - summary.proteinKnown, MEAL_FORMS)} bez białka` : undefined} />
    </div>
  );
}

/** Pasek postępu (4.2): ozdoba przy liczbach, które i tak są w tekście; wypełnienie do 100% celu. */
function Bar({ ratio, className }: { ratio: number; className?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <div aria-hidden className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full rounded-full bg-primary transition-transform duration-[320ms] ease-out motion-reduce:transition-none" style={barFill(pct)} />
    </div>
  );
}

function Stat({ label, value, unit, goal, note, ratio }: { label: string; value: number; unit: string; goal?: string; note?: string; ratio?: number }) {
  return (
    <div className="rounded-field border border-border/60 px-3 py-2">
      <p className="ui-hint">{label}</p>
      <p className="font-mono text-lg tabular-nums"><AnimatedNumber value={value} format={(n) => `${Math.round(n * 10) / 10} ${unit}`} /> {goal && <span className="text-xs text-muted-foreground">{goal}</span>}</p>
      {ratio !== undefined && <Bar ratio={ratio} className="mt-1" />}
      {note && <p className="text-2xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function MealRow({ meal, pinned }: { meal: Meal; pinned: boolean }) {
  const details = [meal.kcal !== undefined ? `${meal.kcal} kcal` : null, meal.protein !== undefined ? `${meal.protein} g białka` : null].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{meal.time ?? "—"}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{meal.text}</p>
        {details && <p className="ui-hint">{details}</p>}
      </div>
      <Button variant="ghost" size="sm" className="coarse:h-11" aria-pressed={pinned} aria-label={`Ulubiony: ${meal.text}`} onClick={() => togglePin(meal, pinned)}>
        <Star className={cn("size-4", pinned && "fill-primary text-primary")} aria-hidden />
      </Button>
      <Button variant="ghost" size="sm" className="coarse:h-11" aria-label={`Usuń posiłek: ${meal.text}`} onClick={() => deleteWithUndo(meal)}>
        <Trash className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

/** Usunięcie z „Cofnij”: posiłek wraca z tym samym id i godziną. */
function deleteWithUndo(meal: Meal) {
  const prev = removeMeal(meal.id);
  if (!prev) return;
  toastWithUndo("Usunięto posiłek", () => restoreMeal(prev), { description: prev.text });
}

/** C4.1 Gwiazdka przy posiłku: przypina opis z wartościami albo odpina (z „Cofnij”). */
function togglePin(meal: Meal, pinned: boolean) {
  if (pinned) { unpinWithUndo(favoriteId(meal.text)); return; }
  const t: MealTemplate = { text: meal.text, ...(meal.kcal !== undefined ? { kcal: meal.kcal } : {}), ...(meal.protein !== undefined ? { protein: meal.protein } : {}) };
  if (!pinMeal(t)) toast.error("Nie udało się przypiąć", { description: "Ulubionych jest już 12. Odepnij któryś (×) i spróbuj ponownie." });
}

/** „Powtórz wczoraj” (2.4): wczorajsze posiłki, których dziś brakuje (CW5), jako nowe wpisy; „Cofnij” usuwa wszystkie dodane. */
function repeatYesterday(meals: readonly Meal[], yesterday: string, today: string) {
  const added = repeatDayInputs(meals, yesterday, today).map((input) => addMeal(input)).filter((m): m is Meal => m !== null);
  if (added.length === 0) {
    toast.error("Nie udało się skopiować wczorajszych posiłków", { description: "Lista posiłków może być pełna. Usuń stare wpisy i spróbuj ponownie." });
    return;
  }
  toastWithUndo(`Skopiowano ${added.length} ${pluralPl(added.length, MEAL_FORMS)} z wczoraj`, () => { for (const m of added) removeMeal(m.id); });
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function AddMealForm({ favorites, recent, yesterdayCount, onRepeatYesterday }: { favorites: MealFavorite[]; recent: MealTemplate[]; yesterdayCount: number; onRepeatYesterday: () => void }) {
  const [text, setText] = useState("");
  // Godzina idzie za zegarem, dopóki nikt jej nie zmieni: ekran bywa otwarty od rana.
  useNow();
  const [pickedTime, setTime] = useState<string | null>(null);
  const time = pickedTime ?? nowHHMM();
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  useHoldAutoUpdate(text.trim() !== "" || kcal.trim() !== "" || protein.trim() !== "");
  /** Dzień zapisu: dziś (`undefined`), wczoraj albo inny dzień (zapomniany posiłek, B2.11). */
  const [day, setDay] = useState<string | undefined>(undefined);
  const kcalValue = parseAmountField(kcal, DIET_KCAL_MAX);
  const proteinValue = parseAmountField(protein, DIET_PROTEIN_MAX, 1);
  const valid = text.trim().length > 0 && kcalValue !== null && proteinValue !== null;
  const labelOcr = useFeatureFlags().labelOcr;
  const [scanning, setScanning] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  /** C4.5: zdjęcie etykiety → OCR (ładowany dopiero tu) → wartości w polach formularza do poprawienia. */
  const scanLabel = async (file: File) => {
    setScanning(true);
    try {
      const bitmap = await createImageBitmap(file);
      const width = bitmap.width;
      bitmap.close();
      const { recognizePlan } = await import("@/lib/plans/ocr/ocrClient");
      const lines = await recognizePlan(file, width, () => {});
      const found = parseNutritionLabel(lines.map((l) => l.raw));
      if (found.kcal === undefined && found.protein === undefined) {
        toast.error("Nie znaleziono wartości na zdjęciu", { description: "Sfotografuj samą tabelę wartości odżywczych, prosto i z bliska, albo wpisz ręcznie." });
        return;
      }
      if (found.kcal !== undefined) setKcal(String(found.kcal));
      if (found.protein !== undefined) setProtein(String(found.protein).replace(".", ","));
      toast.success("Odczytano z etykiety", { description: "Zwykle to wartości na 100 g — popraw je do swojej porcji." });
    } catch {
      toast.error("Nie udało się odczytać etykiety", { description: "Spróbuj ponownie albo wpisz wartości ręcznie." });
    } finally {
      setScanning(false);
    }
  };

  const save = () => {
    if (!valid) return;
    const forDay = day;
    const meal = addMeal({ text, day, time: time || undefined, kcal: kcalValue ?? undefined, protein: proteinValue ?? undefined });
    if (!meal) return;
    if (forDay) toast.success(`Dodano posiłek${entryDayPhrase(forDay)}`);
    setDay(undefined);
    setText("");
    setKcal("");
    setProtein("");
    setTime(null);
  };

  // C4.1: ulubiony zapisuje się od razu — z godziną i dniem z formularza; „Cofnij” usuwa wpis.
  const logFavorite = (f: MealFavorite) => {
    const forDay = day;
    const meal = addMeal({ text: f.text, day, time: time || undefined, kcal: f.kcal, protein: f.protein });
    if (!meal) { toast.error("Nie udało się dodać posiłku", { description: "Lista posiłków może być pełna. Usuń stare wpisy i spróbuj ponownie." }); return; }
    setDay(undefined);
    setTime(null);
    toastWithUndo(`Dodano posiłek${entryDayPhrase(forDay)}`, () => removeMeal(meal.id), { description: meal.text });
  };

  // Pigułka ostatniego posiłku wypełnia formularz; zapis i godzina zostają w rękach użytkownika.
  const fill = (m: MealTemplate) => {
    setText(m.text);
    setKcal(amountText(m.kcal));
    setProtein(amountText(m.protein));
  };

  return (
    <form className="space-y-3 border-t border-dashed border-border pt-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="ui-hint font-medium">Dodaj posiłek</p>
        {yesterdayCount > 0 && (
          <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={onRepeatYesterday}>
            Powtórz wczoraj · {yesterdayCount} {pluralPl(yesterdayCount, MEAL_FORMS)}
          </Button>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <Input aria-label="Co zjedzono" placeholder="np. Owsianka z bananem" maxLength={DIET_TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} />
        <Input type="time" aria-label="Godzina posiłku" value={time} onChange={(e) => setTime(e.target.value)} className="w-auto coarse:h-11" />
      </div>
      <EntryDayPicker label="Dzień posiłku" value={day} onChange={setDay} />
      <FavoriteMeals favorites={favorites} onLog={logFavorite} />
      {recent.length > 0 && (
        <div role="group" aria-label="Ostatnie posiłki" className="flex flex-wrap gap-1.5" data-testid="diet-recent">
          {recent.map((m) => (
            <button key={m.text} type="button" onClick={() => fill(m)}
              className="pressable max-w-64 truncate rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs text-foreground hover:bg-muted outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11">
              {m.text}{m.kcal !== undefined && <span className="text-muted-foreground"> · {m.kcal} kcal</span>}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Input inputMode="numeric" aria-label="Kalorie (kcal)" aria-invalid={kcalValue === null} placeholder="kcal, np. 450" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        <Input inputMode="decimal" aria-label="Białko (g)" aria-invalid={proteinValue === null} placeholder="białko w g, np. 30" value={protein} onChange={(e) => setProtein(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!valid} className="coarse:h-11">Dodaj posiłek</Button>
        {labelOcr && (
          <>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden data-testid="label-file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void scanLabel(f); }} />
            <Button type="button" variant="outline" size="sm" disabled={scanning} className="coarse:h-11" onClick={() => fileRef.current?.click()}>
              <Camera className="size-4" aria-hidden />{scanning ? "Czytam etykietę…" : "Etykieta ze zdjęcia"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

function GoalsForm({ goals }: { goals: DietGoals }) {
  // `null` = pole nietknięte: pokazuje i zapisuje bieżący cel, także zmieniony w tym czasie na drugim urządzeniu.
  const [kcalDraft, setKcal] = useState<string | null>(null);
  const [proteinDraft, setProtein] = useState<string | null>(null);
  const kcal = kcalDraft ?? amountText(goals.kcal);
  const protein = proteinDraft ?? amountText(goals.protein);
  const kcalValue = parseAmountField(kcal, DIET_KCAL_MAX);
  const proteinValue = parseAmountField(protein, DIET_PROTEIN_MAX, 1);
  const valid = kcalValue !== null && proteinValue !== null;
  // C4.3: zakres białka z ostatniego ważenia (zakładka „Waga”).
  const weights = useWeights();
  const lastKg = useMemo(() => [...weights].sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.kg, [weights]);
  const range = lastKg !== undefined ? proteinRangeFor(lastKg) : null;

  return (
    <form
      className="space-y-3 border-t border-dashed border-border pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        setDietGoals({ kcal: kcalValue ?? undefined, protein: proteinValue ?? undefined });
        setKcal(null);
        setProtein(null);
      }}
    >
      <p className="ui-hint font-medium">Cele dzienne (puste = bez celu)</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input inputMode="numeric" aria-label="Cel kalorii (kcal)" aria-invalid={kcalValue === null} placeholder="np. 2400" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        <Input inputMode="decimal" aria-label="Cel białka (g)" aria-invalid={proteinValue === null} placeholder="np. 150" value={protein} onChange={(e) => setProtein(e.target.value)} />
      </div>
      {range && (
        <p className="ui-hint flex flex-wrap items-center gap-2" data-testid="protein-from-weight">
          <span>Przy masie {String(lastKg).replace(".", ",")} kg: {range.min}–{range.max} g białka dziennie (1,6–2,2 g na kg).</span>
          {goals.protein !== range.mid && (
            <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={() => { setProtein(null); setDietGoals({ kcal: goals.kcal, protein: range.mid }); toast.success(`Cel białka: ${range.mid} g`); }}>
              Przyjmij {range.mid} g
            </Button>
          )}
        </p>
      )}
      <Button type="submit" variant="outline" size="sm" disabled={!valid} className="coarse:h-11">Zapisz cele</Button>
    </form>
  );
}

function WeekList({ days, today, goals }: { days: DaySummary[]; today: string; goals: DietGoals }) {
  const hasAny = days.some((d) => d.meals > 0);
  if (!hasAny) return null;
  // Słupki względem celu kalorii; bez celu — względem najwyższego dnia tygodnia.
  const scale = goals.kcal ?? Math.max(1, ...days.map((d) => d.kcal));
  // C4.4: jedno zdanie nad listą — średnia z dni z wpisami wobec celu.
  const average = rangeAverage(days);
  return (
    <div className="border-t border-dashed border-border pt-4">
      <p className="ui-hint font-medium">Ostatnie 7 dni</p>
      {average && (
        <p className="mt-1 text-sm" data-testid="diet-average">
          Średnio{average.kcal !== null && <> <span className="font-mono tabular-nums">{average.kcal} kcal</span>{goals.kcal ? <>, cel {goals.kcal}</> : null}</>}
          {average.kcal !== null && average.protein !== null && " ·"}
          {average.protein !== null && <> <span className="font-mono tabular-nums">{average.protein} g</span> białka{goals.protein ? <>, cel {goals.protein} g</> : null}</>}
          <span className="text-muted-foreground"> — z {average.days} {pluralPl(average.days, ["dnia", "dni", "dni"])} z wpisami</span>
        </p>
      )}
      <ul className="mt-2 space-y-1 text-sm" data-testid="diet-week">
        {[...days].reverse().map((d) => (
          <li key={d.day} className="space-y-0.5">
            <div className="flex justify-between gap-3">
              <span className={d.day === today ? "font-medium" : "text-muted-foreground"}>{shortDay(d.day)}</span>
              <span className="font-mono tabular-nums">{d.meals > 0 ? `${d.kcal} kcal · ${d.protein} g białka` : "—"}</span>
            </div>
            <Bar ratio={d.kcal / scale} className={d.day === today ? "" : "opacity-60"} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** `YYYY-MM-DD` → `DD.MM`, bez zależności od strefy (to tylko napis). */
function shortDay(key: string): string {
  const [, m, d] = key.split("-");
  return `${d}.${m}`;
}
