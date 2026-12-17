import { smoothBehavior } from "@/lib/scrollBehavior";
import { cn } from "@/lib/utils";
import { EXERCISE_LABEL } from "@/lib/exerciseLabel";
import { useId, useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SectionCard } from "@/components/ui/section-card";
import { MissingHint } from "@/components/ui/missing-hint";
import { StatusPanel } from "@/components/StatusPanel";
import { Sketch } from "@/components/art/Sketch";
import { SUPPLEMENTS_GLYPH } from "@/lib/emptyGlyphs";
import { Download, Pencil, Pill, Plus, Send, Trash } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { localDayKey } from "@/lib/dayDone";
import { nextReminderAt } from "@/lib/timeOfDay";
import { setTaken } from "@/lib/supplements/takeFlow";
import { logKey, weekAdherence, SUPPLEMENT_DOSE_MAX, SUPPLEMENT_NAME_MAX, SUPPLEMENT_WHEN, SUPPLEMENT_WHEN_LABEL, type Supplement, type SupplementWhen } from "@/lib/supplements/model";
import { addSupplement, removeSupplement, restoreSupplement, supplementTakeDeps, updateSupplement, useSupplements, useSupplementsTaken } from "@/lib/supplements/store";
import { toastWithUndo } from "@/lib/undoToast";
import { useNotesContext } from "@/hooks/NotesProvider";
import { useMeals, useDietGoals } from "@/lib/diet/store";
import { summarizeDay } from "@/lib/diet/model";
import { useTrainingEntries } from "@/lib/training/store";
import { pluralPl } from "@/lib/plural";
import { DietSection } from "./DietSection";
import { WeightSection } from "./WeightSection";
import { MeasuresSection } from "./MeasuresSection";
import { TrainingSection } from "./TrainingSection";
import { AnimatePresence, m as motion } from "framer-motion";
import { listItemMotion } from "@/lib/cardMotion";
import { useMotionPref } from "@/hooks/useMotionPref";
import { useWeights } from "@/lib/weight/store";
import { exerciseById } from "@/lib/training/catalog";
import { downloadBlob } from "@/lib/downloadBlob";
import { shareOrCopy } from "@/lib/shareOrCopy";
import { RegularityGrid } from "./RegularityGrid";

/** Domyślna godzina przypomnienia dla pory dnia (edytowalna w formularzu). */
const DEFAULT_TIME: Record<SupplementWhen, string> = { rano: "07:30", w_ciagu_dnia: "12:00", wieczorem: "20:00" };

type NotesActions = Pick<ReturnType<typeof useNotesContext>, "addNote" | "updateNote" | "trashNote" | "restoreFromTrash"> & {
  /** Lista notatek (do 2.3); w testach może jej nie być. */
  notes?: ReturnType<typeof useNotesContext>["notes"];
};

/**
 * Dodaje odżywkę. Z przypomnieniem tworzy notatkę z dziennym powtarzaniem (system Przypomnień),
 * a jej id zapisuje w odżywce, żeby usunięcie odżywki mogło sprzątnąć przypomnienie.
 */
function createSupplement(notes: NotesActions, input: { name: string; dose: string; when: SupplementWhen; remindAt?: string }): Supplement | null {
  const name = input.name.trim();
  if (!name) return null;
  let reminderNoteId: string | undefined;
  if (input.remindAt) {
    const title = input.dose.trim() ? `${name} — ${input.dose.trim()}` : name;
    reminderNoteId = notes.addNote(title, "Odżywka — przypomnienie codzienne. Odhacz ją w dziale Ćwiczenia.", "default", [EXERCISE_LABEL], nextReminderAt(input.remindAt, Date.now()));
    notes.updateNote(reminderNoteId, { reminderRepeat: "daily" });
  }
  const s = addSupplement({ name, dose: input.dose, when: input.when, remindAt: input.remindAt, reminderNoteId });
  // Zapis odrzucony (np. pełna lista): przypomnienie nie może zostać osierocone.
  if (!s && reminderNoteId) notes.trashNote(reminderNoteId);
  return s;
}

/**
 * 2.3 / C1.4: „Wziąłem” na dziś zamyka dzisiejsze wystąpienie przypomnienia odżywki — notatka przechodzi do następnego
 * dnia (jak „Gotowe” w Terminach), w tej samej transakcji co odhaczenie (`takeFlow.setTaken`).
 */
function takeSupplement(notes: NotesActions, s: Supplement, on: boolean, day: string) {
  setTaken(supplementTakeDeps({ getNote: (id) => notes.notes?.find((n) => n.id === id), updateNote: notes.updateNote }), s, day, on);
}

const reminderTitle = (name: string, dose: string) => (dose.trim() ? `${name.trim()} — ${dose.trim()}` : name.trim());

/**
 * 2.6: zmiana nazwy, dawki, pory i godziny przypomnienia. Gdy godzina się nie zmienia, notatka-przypomnienie dostaje
 * tylko nowy tytuł; gdy się zmienia (albo przypomnienie jest włączane/wyłączane), stara notatka idzie do kosza,
 * a nowa powstaje z nową godziną — tak samo jak przy treningu.
 */
/**
 * Zapis edycji odżywki; zwraca „Cofnij” (B2.11 planu końcowego): przywraca poprzednie pola, wyrzuca nowo założone
 * przypomnienie i przywraca stare z kosza (albo jego tytuł). `null` — nic nie zapisano.
 */
function editSupplement(notes: NotesActions, s: Supplement, input: { name: string; dose: string; when: SupplementWhen; remindAt?: string }): (() => void) | null {
  if (!input.name.trim()) return null;
  const remindAt = input.remindAt || undefined;
  let reminderNoteId = s.reminderNoteId;
  let created: string | undefined;
  if (remindAt !== s.remindAt) {
    if (remindAt) {
      created = notes.addNote(reminderTitle(input.name, input.dose), "Odżywka — przypomnienie codzienne. Odhacz ją w dziale Ćwiczenia.", "default", [EXERCISE_LABEL], nextReminderAt(remindAt, Date.now()));
      notes.updateNote(created, { reminderRepeat: "daily" });
    }
    reminderNoteId = created;
  } else if (reminderNoteId) {
    notes.updateNote(reminderNoteId, { title: reminderTitle(input.name, input.dose) });
  }
  const next = updateSupplement(s.id, { ...input, remindAt, reminderNoteId });
  if (!next) {
    if (created) notes.trashNote(created);
    return null;
  }
  const trashedOld = remindAt !== s.remindAt && s.reminderNoteId ? s.reminderNoteId : undefined;
  if (trashedOld) notes.trashNote(trashedOld);
  return () => {
    updateSupplement(s.id, { name: s.name, dose: s.dose, when: s.when, remindAt: s.remindAt, reminderNoteId: s.reminderNoteId });
    if (created) notes.trashNote(created);
    if (trashedOld) notes.restoreFromTrash(trashedOld);
    else if (s.reminderNoteId) notes.updateNote(s.reminderNoteId, { title: reminderTitle(s.name, s.dose) });
  };
}

/** Usuwa odżywkę i jej przypomnienie (trafia do kosza, skąd da się je przywrócić). */
function deleteSupplement(notes: NotesActions, s: Supplement): Supplement | null {
  const prev = removeSupplement(s.id);
  if (prev?.reminderNoteId) notes.trashNote(prev.reminderNoteId);
  return prev;
}

/**
 * Dział Ćwiczenia (osobna pozycja w menu): odżywki (lista, dzienne odhaczenia, przypomnienia), trening
 * (plany dni, dziennik serii, progres), dieta (posiłki, kalorie i białko, cele) i masa ciała (waga).
 */
type CwiczeniaTab = "odzywki" | "trening" | "dieta" | "waga";
const CWICZENIA_TABS: { id: CwiczeniaTab; label: string }[] = [
  { id: "odzywki", label: "Odżywki" },
  { id: "trening", label: "Trening" },
  { id: "dieta", label: "Dieta" },
  { id: "waga", label: "Waga" },
];

/**
 * 4.1: pasek „dziś” nad zakładkami — odżywki, trening i kalorie w jednej linii; stuknięcie przenosi do sekcji.
 * Liczby z tych samych magazynów co sekcje, więc nic nie liczymy drugi raz.
 */
function TodayStrip({ doneSupplements, totalSupplements, day, onGo }: { doneSupplements: number; totalSupplements: number; day: string; onGo: (t: CwiczeniaTab) => void }) {
  const entries = useTrainingEntries();
  const meals = useMeals();
  const goals = useDietGoals();
  const trained = entries.filter((e) => e.day === day).length;
  const kcal = summarizeDay(meals, day).kcal;
  const item = "pressable flex min-h-11 flex-1 flex-col items-start rounded-field border border-border/60 px-3 py-1.5 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <nav aria-label="Dziś w skrócie" className="mb-4 flex gap-2" data-testid="cwiczenia-today">
      <button type="button" className={item} onClick={() => onGo("odzywki")}>
        <span className="ui-hint">Odżywki</span>
        <span className="font-mono text-sm tabular-nums">{totalSupplements > 0 ? `${doneSupplements}/${totalSupplements}` : "—"}</span>
      </button>
      <button type="button" className={item} onClick={() => onGo("trening")}>
        <span className="ui-hint">Trening</span>
        <span className="font-mono text-sm tabular-nums">{trained > 0 ? `${trained} ${pluralPl(trained, ["wpis", "wpisy", "wpisów"])}` : "brak"}</span>
      </button>
      <button type="button" className={item} onClick={() => onGo("dieta")}>
        <span className="ui-hint">Dieta</span>
        <span className="font-mono text-sm tabular-nums">{kcal}{goals.kcal ? ` / ${goals.kcal}` : ""} kcal</span>
      </button>
    </nav>
  );
}

export function CwiczeniaView() {
  const supplements = useSupplements();
  const taken = useSupplementsTaken();
  const notes = useNotesContext();
  const today = localDayKey();
  const doneToday = supplements.filter((s) => taken.has(logKey(today, s.id))).length;
  // Na telefonie jedna sekcja naraz (zakładki `ui/tabs`, nowy plan 2.2); na większym ekranie wszystkie jak dotąd.
  // Panele mają `forceMount`, więc sekcje są w DOM zawsze; nieaktywne chowa tylko telefon.
  const [tab, setTab] = useState<CwiczeniaTab>("odzywki");
  const panel = "mt-0 max-sm:data-[state=inactive]:hidden";
  // NP-7 (nowy plan 2.5) i 3.6: formularz zwinięty; przy pustej liście jest pusty stan z przyciskiem, z odżywkami — „Dodaj odżywkę”.
  const [formOpen, setFormOpen] = useState(false);

  return (
    // Tytuł i grupa są w główce kartki (`ViewTitle`).
    // W7.4: `@container` — od ~1024 px szerokości miejsca na treść sekcje idą w dwóch kolumnach (zależy od szerokości
    // treści, nie okna, więc zwinięty pasek boczny też ją uruchamia). Poniżej: jedna kolumna jak dotąd.
    <div className="@container w-full pb-32">
    <section aria-label="Ćwiczenia" className="w-full max-w-(--page-form) @5xl:max-w-(--page-wide)">

      <TodayStrip doneSupplements={doneToday} totalSupplements={supplements.length} day={today}
        onGo={(t) => { setTab(t); document.getElementById(`cwiczenia-${t}`)?.scrollIntoView?.({ block: "start", behavior: smoothBehavior() }); }} />

      <Tabs value={tab} onValueChange={(v) => setTab(v as CwiczeniaTab)}>
      <TabsList aria-label="Dział Ćwiczeń" className="mb-4 flex h-auto w-full sm:hidden">
        {CWICZENIA_TABS.map((t) => (
          <TabsTrigger key={t.id} value={t.id} className="h-11 flex-1">{t.label}</TabsTrigger>
        ))}
      </TabsList>

      <div className="flex flex-col gap-6 @5xl:grid @5xl:grid-cols-2 @5xl:grid-rows-[auto_1fr] @5xl:items-start">
      <TabsContent value="odzywki" id="cwiczenia-odzywki" forceMount className={cn(panel, "@5xl:col-start-2 @5xl:row-start-1")}>
      <SectionCard icon={Pill} title="Odżywki" bodyClassName="space-y-4"
        meta={supplements.length > 0 ? <span data-testid="supplements-count">dziś {doneToday} z {supplements.length}</span> : undefined}>

        {supplements.length === 0 ? (
          // Jeden pusty stan; gdy formularz już otwarty, zostaje sam formularz (3.6).
          !formOpen && <EmptyList notes={notes} onAdd={() => setFormOpen(true)} />
        ) : (
          <SupplementList supplements={supplements} taken={taken} day={today} notes={notes} />
        )}

        {formOpen ? (
          <div className="space-y-3">
            <AddSupplementForm notes={notes} />
            <Button variant="ghost" size="sm" className="coarse:h-11" aria-expanded onClick={() => setFormOpen(false)}>Zwiń formularz</Button>
          </div>
        ) : supplements.length > 0 && (
          <Button variant="outline" size="sm" className="gap-1.5 coarse:h-11" aria-expanded={false} onClick={() => setFormOpen(true)}>
            <Plus className="size-4" aria-hidden />Dodaj odżywkę
          </Button>
        )}
      </SectionCard>
      </TabsContent>

        <TabsContent value="trening" id="cwiczenia-trening" forceMount className={cn(panel, "@5xl:col-start-1 @5xl:row-span-2 @5xl:row-start-1")}><TrainingSection /></TabsContent>
        <div className="contents @5xl:col-start-2 @5xl:row-start-2 @5xl:flex @5xl:flex-col @5xl:gap-6">
          <TabsContent value="dieta" id="cwiczenia-dieta" forceMount className={panel}><DietSection /></TabsContent>
          <TabsContent value="waga" id="cwiczenia-waga" forceMount className={panel}><div className="space-y-6"><WeightSection /><MeasuresSection /></div></TabsContent>
        </div>
      </div>
      </Tabs>
      {/* C3.1: regularność pod sekcjami — widoczna przy każdej zakładce; bez danych nic nie rysuje (też odstępu). */}
      <RegularityGrid />
      <ExportCsv />
    </section>
    </div>
  );
}

/** C3.5: trening, dieta i masa jako CSV (jeden plik na rodzaj); przycisk tylko przy danych tego rodzaju. C3.3: podsumowanie miesiąca. */
function ExportCsv() {
  const training = useTrainingEntries();
  const meals = useMeals();
  const weights = useWeights();
  if (training.length + meals.length + weights.length === 0) return null;
  const save = async (kind: "trening" | "dieta" | "waga") => {
    const { trainingCsv, mealsCsv, weightsCsv } = await import("@/lib/fitnessCsv");
    const text = kind === "trening" ? trainingCsv(training, (id) => exerciseById(id)?.name) : kind === "dieta" ? mealsCsv(meals) : weightsCsv(weights);
    downloadBlob(new Blob([text], { type: "text/csv;charset=utf-8" }), `notki-${kind}-${localDayKey()}.csv`);
    toast.success("Zapisano plik CSV");
  };
  const button = (kind: "trening" | "dieta" | "waga", label: string) => (
    <Button key={kind} variant="ghost" size="sm" className="tap-target gap-1.5 text-muted-foreground" onClick={() => void save(kind)}>
      <Download className="size-4" aria-hidden />{label}
    </Button>
  );
  // C3.3: bieżący miesiąc jako krótki tekst — arkusz udostępniania na telefonie, schowek na komputerze.
  const shareMonth = async () => {
    const { monthFitness, monthFitnessText } = await import("@/lib/fitnessMonth");
    const text = monthFitnessText(monthFitness(training, meals, weights, localDayKey().slice(0, 7)));
    const outcome = await shareOrCopy({ title: "Ćwiczenia — podsumowanie miesiąca", text });
    if (outcome === "copied") toast.success("Skopiowano podsumowanie miesiąca");
    else if (outcome === "failed") toast.error("Nie udało się udostępnić ani skopiować");
  };
  return (
    <div className="mt-6 flex flex-wrap justify-end gap-1" data-testid="cwiczenia-export">
      <Button variant="ghost" size="sm" className="tap-target gap-1.5 text-muted-foreground" onClick={() => void shareMonth()}>
        <Send className="size-4" aria-hidden />Podsumowanie miesiąca
      </Button>
      {training.length > 0 && button("trening", "Trening CSV")}
      {meals.length > 0 && button("dieta", "Dieta CSV")}
      {weights.length > 0 && button("waga", "Waga CSV")}
    </div>
  );
}

function EmptyList({ notes, onAdd }: { notes: NotesActions; onAdd: () => void }) {
  // Pusty stan jak w innych działach (plan UI 2026-11-06, 3.5): ikona, zdanie i akcje w jednym panelu.
  return (
    <StatusPanel
      size="inline"
      art={<Sketch paths={SUPPLEMENTS_GLYPH} size="inline" />}
      title="Nie masz jeszcze odżywek na liście"
      actions={<>
        <Button size="sm" className="coarse:h-11" aria-expanded={false} onClick={onAdd}>
          <Plus className="size-4" aria-hidden />Dodaj odżywkę
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="coarse:h-11"
          onClick={() => createSupplement(notes, { name: "Kreatyna", dose: "1 łyżka", when: "rano", remindAt: DEFAULT_TIME.rano })}
        >
          Dodaj kreatynę (rano, 1 łyżka)
        </Button>
      </>}
    />
  );
}

function SupplementList({ supplements, taken, day, notes }: { supplements: Supplement[]; taken: Set<string>; day: string; notes: NotesActions }) {
  const rowMotion = listItemMotion(useMotionPref().reduced);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Grupy w kolejności pory dnia; pusta grupa się nie pokazuje.
  const groups = SUPPLEMENT_WHEN
    .map((when) => ({ when, items: supplements.filter((s) => s.when === when) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.when} data-supplement-group={g.when}>
          <h3 className="section-caps">{SUPPLEMENT_WHEN_LABEL[g.when]}</h3>
          <ul className="mt-1 divide-y divide-border/50">
            <AnimatePresence initial={false}>
            {g.items.map((s) => {
              const done = taken.has(logKey(day, s.id));
              if (editingId === s.id) {
                return <motion.li key={s.id} {...rowMotion} className="py-2"><EditSupplementForm supplement={s} notes={notes} onClose={() => setEditingId(null)} /></motion.li>;
              }
              return (
                <motion.li key={s.id} {...rowMotion} className="flex items-center gap-3 py-2">
                  <Checkbox
                    id={`sup-${s.id}`}
                    checked={done}
                    onCheckedChange={(v) => takeSupplement(notes, s, v === true, day)}
                    className="coarse:h-6 coarse:w-6"
                    aria-label={`Wzięte: ${s.name}`}
                  />
                  <label htmlFor={`sup-${s.id}`} className="min-w-0 flex-1 cursor-pointer">
                    <span className={done ? "text-sm text-muted-foreground line-through" : "text-sm"}>{s.name}</span>
                    {s.dose && <span className="ml-2 text-xs text-muted-foreground">{s.dose}</span>}
                  </label>
                  <WeekDots days={weekAdherence(s.id, taken, day)} />
                  <Button variant="ghost" size="sm" className="coarse:h-11" aria-label={`Edytuj ${s.name}`} onClick={() => setEditingId(s.id)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="coarse:h-11"
                    aria-label={`Usuń ${s.name}`}
                    onClick={() => removeWithUndo(notes, s)}
                  >
                    <Trash className="size-4" aria-hidden />
                  </Button>
                </motion.li>
              );
            })}
            </AnimatePresence>
          </ul>
        </div>
      ))}
    </div>
  );
}

/** 3.2: ostatnie 7 dni odżywki jako kropki (od najstarszego do dziś) i „6/7”. */
function WeekDots({ days }: { days: boolean[] }) {
  const n = days.filter(Boolean).length;
  return (
    <span className="flex shrink-0 items-center gap-1.5" role="img" aria-label={`W ostatnich 7 dniach: ${n} z 7`} data-testid="supplement-week">
      <span className="flex gap-0.5" aria-hidden>
        {days.map((d, i) => <span key={i} className={d ? "size-1.5 rounded-full bg-success" : "size-1.5 rounded-full bg-muted-foreground/25"} />)}
      </span>
      <span className="font-mono text-2xs tabular-nums text-muted-foreground" aria-hidden>{n}/7</span>
    </span>
  );
}

/** Usunięcie z „Cofnij”: wraca odżywka i jej przypomnienie z kosza; odhaczeń nie przywracamy (patrz `restoreSupplement`). */
function removeWithUndo(notes: NotesActions, s: Supplement) {
  const prev = deleteSupplement(notes, s);
  if (!prev) return;
  toastWithUndo("Usunięto odżywkę", () => {
    restoreSupplement(prev);
    if (prev.reminderNoteId) notes.restoreFromTrash(prev.reminderNoteId);
  }, { description: prev.name });
}

/** Edycja odżywki w miejscu wiersza (2.6). */
function EditSupplementForm({ supplement: s, notes, onClose }: { supplement: Supplement; notes: NotesActions; onClose: () => void }) {
  const [name, setName] = useState(s.name);
  const [dose, setDose] = useState(s.dose);
  const [when, setWhen] = useState<SupplementWhen>(s.when);
  const [remind, setRemind] = useState(!!s.remindAt);
  const [time, setTime] = useState(s.remindAt ?? DEFAULT_TIME[s.when]);
  const canSave = name.trim().length > 0 && (!remind || /^([01]\d|2[0-3]):[0-5]\d$/.test(time));

  const save = () => {
    if (!canSave) return;
    const undo = editSupplement(notes, s, { name, dose, when, remindAt: remind ? time : undefined });
    if (!undo) return;
    onClose();
    toastWithUndo("Zapisano zmiany odżywki", undo, { description: name.trim() });
  };

  return (
    <form className="space-y-2 rounded-field border border-border p-2" onSubmit={(e) => { e.preventDefault(); save(); }} data-testid="supplement-edit">
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label="Nazwa odżywki" maxLength={SUPPLEMENT_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        <Input aria-label="Dawka" maxLength={SUPPLEMENT_DOSE_MAX} value={dose} onChange={(e) => setDose(e.target.value)} />
      </div>
      <div role="radiogroup" aria-label="Pora dnia" className="flex flex-wrap gap-2">
        {SUPPLEMENT_WHEN.map((w) => (
          <Button key={w} type="button" role="radio" aria-checked={when === w} variant={when === w ? "default" : "outline"} size="sm" className="coarse:h-11"
            onClick={() => { setWhen(w); if (!s.remindAt) setTime(DEFAULT_TIME[w]); }}>
            {SUPPLEMENT_WHEN_LABEL[w]}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
          <Checkbox checked={remind} onCheckedChange={(v) => setRemind(v === true)} className="coarse:h-6 coarse:w-6" />
          Przypominaj codziennie o
        </label>
        <Input type="time" aria-label="Godzina przypomnienia" value={time} disabled={!remind} onChange={(e) => setTime(e.target.value)} className="w-auto coarse:h-11" />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!canSave} className="coarse:h-11">Zapisz zmiany</Button>
        <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={onClose}>Anuluj</Button>
      </div>
    </form>
  );
}

function AddSupplementForm({ notes }: { notes: NotesActions }) {
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [when, setWhen] = useState<SupplementWhen>("rano");
  const [remind, setRemind] = useState(true);
  const [time, setTime] = useState(DEFAULT_TIME.rano);
  const canSave = useMemo(() => name.trim().length > 0, [name]);
  const hintId = useId();

  const pickWhen = (w: SupplementWhen) => {
    setWhen(w);
    setTime(DEFAULT_TIME[w]);
  };

  const save = () => {
    if (!canSave) return;
    if (!createSupplement(notes, { name, dose, when, remindAt: remind && time ? time : undefined })) return;
    setName("");
    setDose("");
  };

  return (
    <form
      className="space-y-3 border-t border-dashed border-border pt-4"
      onSubmit={(e) => { e.preventDefault(); save(); }}
    >
      <p className="ui-hint font-medium">Dodaj odżywkę</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          aria-label="Nazwa odżywki"
          placeholder="Nazwa, np. Kreatyna"
          maxLength={SUPPLEMENT_NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          aria-label="Dawka"
          placeholder="Dawka, np. 1 łyżka"
          maxLength={SUPPLEMENT_DOSE_MAX}
          value={dose}
          onChange={(e) => setDose(e.target.value)}
        />
      </div>
      <div role="radiogroup" aria-label="Pora dnia" className="flex flex-wrap gap-2">
        {SUPPLEMENT_WHEN.map((w) => (
          <Button
            key={w}
            type="button"
            role="radio"
            aria-checked={when === w}
            variant={when === w ? "default" : "outline"}
            size="sm"
            className="coarse:h-11"
            onClick={() => pickWhen(w)}
          >
            {SUPPLEMENT_WHEN_LABEL[w]}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
          <Checkbox checked={remind} onCheckedChange={(v) => setRemind(v === true)} className="coarse:h-6 coarse:w-6" />
          Przypominaj codziennie o
        </label>
        <Input
          type="time"
          aria-label="Godzina przypomnienia"
          value={time}
          disabled={!remind}
          onChange={(e) => setTime(e.target.value)}
          className="w-auto coarse:h-11"
        />
      </div>
      <Button type="submit" size="sm" disabled={!canSave} aria-describedby={hintId} className="coarse:h-11">Dodaj</Button>
      <MissingHint id={hintId} missing={canSave ? null : "Wpisz nazwę odżywki."} />
    </form>
  );
}
