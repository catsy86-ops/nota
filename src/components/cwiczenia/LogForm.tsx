import { useHoldAutoUpdate } from "@/hooks/useHoldAutoUpdate";
import { useEffect, useMemo, useRef, useState } from "react";
import { EntryDayPicker } from "./EntryDayPicker";
import { entryDayPhrase } from "@/lib/entryDay";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { localDayKey } from "@/lib/dayDone";
import { loadSession, saveSession } from "@/lib/training/sessionDraft";
import { loadLogDraft, logDraftHasContent, saveLogDraft, type LogDraft } from "@/lib/training/logDraft";
import { afterBack, afterLogged, afterSkipped, currentExerciseId, isFinished, sessionMinutes, startSession, type TrainingSession } from "@/lib/training/session";
import { cn } from "@/lib/utils";
import { CUSTOM_HINT_MAX, CUSTOM_NAME_MAX, CUSTOM_PREFIX, EQUIPMENT_LIST, EXERCISES, exerciseById, MUSCLE_GROUP_LABELS, MUSCLE_GROUPS, type Equipment, type MuscleGroup } from "@/lib/training/catalog";
import { bestKg, byTrainingTime, overDumbbell, planLine, TRAINING_NOTE_MAX, TRAINING_REPS_MAX, TRAINING_RIR_MAX, TRAINING_SECONDS_MAX, volumeOf, type PlanDay, type TrainingEntry, type TrainingSet } from "@/lib/training/model";
import { addTrainingEntry, useTrainingEquipment, useCustomExercises, addCustomExercise, removeCustomExercise } from "@/lib/training/store";
import { toastWithUndo } from "@/lib/undoToast";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { useWakeLock } from "@/hooks/useWakeLock";
import { progressionText, repeatSets, suggestNext, targetRepsFor, targetSetsFor, warmupSets, warmupText } from "@/lib/training/progression";
import { newRecords } from "@/lib/training/records";
import { amountText } from "./dietFormat";
import { QuickSet } from "./QuickSet";
import { emptyRow, nowHHMM, parseKg, parseNum, rirLabel, setsLine, shortDay, type SetRow } from "./trainingFormat";
import { useNow } from "@/lib/dayClock";

/** C1.2: wydzielone z `TrainingSection.tsx` bez zmian zachowania. */

/** Nowe własne ćwiczenie: nazwa, partia, sprzęt i wskazówka. Po zapisie ćwiczenie zostaje wybrane. */
function NewExerciseForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState<MuscleGroup>("klatka");
  const [equipment, setEquipment] = useState<Equipment[]>(["hantle"]);
  const [hint, setHint] = useState("");
  const valid = name.trim().length > 0 && equipment.length > 0;

  const save = () => {
    if (!valid) return;
    const e = addCustomExercise({ name: name.trim(), group, equipment, hint: hint.trim() });
    if (!e) { toast.error("Nie udało się dodać ćwiczenia", { description: "Lista własnych ćwiczeń jest pełna." }); return; }
    haptic("tap");
    onCreated(e.id);
  };

  return (
    // Nie <form>: ten blok siedzi wewnątrz formularza wpisu treningu, a zagnieżdżony form przejmuje wysłanie i przeładowuje stronę.
    <div role="group" className="space-y-2 rounded-card border border-border/60 p-3" aria-label="Nowe ćwiczenie">
      <Input aria-label="Nazwa ćwiczenia" placeholder="np. Pompki na poręczach" maxLength={CUSTOM_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />
      <div className="flex flex-wrap items-center gap-3">
        <Select aria-label="Partia mięśniowa" value={group} onChange={(e) => setGroup(e.target.value as MuscleGroup)}>
          {MUSCLE_GROUPS.map((g) => <option key={g} value={g}>{MUSCLE_GROUP_LABELS[g]}</option>)}
        </Select>
        {(EQUIPMENT_OPTIONS).map((eq) => (
          <label key={eq} className="flex items-center gap-1.5 text-sm">
            <Checkbox checked={equipment.includes(eq)} onCheckedChange={(v) => setEquipment(v === true ? [...equipment, eq] : equipment.filter((x) => x !== eq))} />
            {eq}
          </label>
        ))}
      </div>
      <Input aria-label="Wskazówka (nieobowiązkowa)" placeholder="np. łokcie blisko ciała" maxLength={CUSTOM_HINT_MAX} value={hint} onChange={(e) => setHint(e.target.value)} />
      <Button type="button" size="sm" disabled={!valid} className="coarse:h-11" onClick={save}>Dodaj ćwiczenie</Button>
    </div>
  );
}

const EQUIPMENT_OPTIONS: Equipment[] = EQUIPMENT_LIST;

/** 2.1: pasek prowadzonego treningu: „Klatka i triceps · 2/4” z pominięciem, a na końcu podsumowanie. */
function SessionBanner({ session, onSkip, onBack, onClose }: { session: TrainingSession; onSkip: () => void; onBack: () => void; onClose: () => void }) {
  const total = session.exerciseIds.length;
  const now = useNow();
  if (isFinished(session)) {
    return (
      <div role="status" className="space-y-1 rounded-field border border-primary/40 bg-primary/5 px-3 py-2 text-sm" data-testid="session-summary">
        <p className="font-medium">Zrobione: {session.planName}</p>
        <p className="ui-hint">
          {session.logged} z {total} ćwiczeń · objętość {Math.round(session.volume)} kg · {sessionMinutes(session, now)} min
          {session.records > 0 && ` · rekordów: ${session.records}`}
        </p>
        <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={onClose}>Zamknij</Button>
      </div>
    );
  }
  const name = exerciseById(currentExerciseId(session) ?? "")?.name ?? "ćwiczenie";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-field border border-primary/40 px-3 py-2 text-sm" data-testid="session-banner">
      <span className="min-w-0 flex-1"><span className="font-medium">{session.planName}</span> · ćwiczenie <span className="font-mono tabular-nums">{session.index + 1}/{total}</span>: {name}</span>
      {session.index > 0 && <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={onBack}>Wstecz</Button>}
      <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={onSkip}>Pomiń ćwiczenie</Button>
      <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={onClose}>Zakończ plan</Button>
    </div>
  );
}

/** Puste serie na bieżące ćwiczenie sesji: tyle, ile zaplanowano. Cel jest podpowiedzią w polu, nie wpisem — zapisują się tylko serie zrobione. */
const sessionRows = (sess: TrainingSession): SetRow[] => Array.from({ length: sess.targetSets }, emptyRow);

export function LogForm({ entries, plans, onSaved }: { entries: TrainingEntry[]; plans: PlanDay[]; onSaved: () => void }) {
  // 1.10: trening w toku wraca po ubiciu aplikacji i po wyjściu z zakładki — ćwiczenie i serie ustawiamy od razu.
  const [restored] = useState(loadSession);
  // Wpisane, a niezapisane serie wracają razem z nim; szkic ma pierwszeństwo przed pustym formularzem sesji.
  const [draft] = useState(loadLogDraft);
  const [exerciseId, setExerciseId] = useState(() => draft?.exerciseId ?? ((restored && currentExerciseId(restored)) || EXERCISES[0].id));
  const [rows, setRows] = useState<SetRow[]>(() => draft?.rows ?? (restored ? sessionRows(restored) : [emptyRow(), emptyRow(), emptyRow()]));
  const [note, setNote] = useState(draft?.note ?? "");
  useHoldAutoUpdate(note.trim() !== "" || JSON.stringify(rows) !== JSON.stringify(rows.map(emptyRow)));
  /** C2.3: zapas po ostatniej serii (0–4+), niewymagany; ponowne stuknięcie czyści. */
  const [rir, setRir] = useState<number | undefined>(draft?.rir);
  /** Dzień zapisu: dziś (`undefined`), wczoraj albo inny dzień (B2.11). */
  const [day, setDay] = useState<string | undefined>(draft?.day);
  const forYesterday = day !== undefined;
  const custom = useCustomExercises();
  const all = useMemo(() => [...EXERCISES, ...custom], [custom]);
  const [newOpen, setNewOpen] = useState(false);
  /** 2.1: prowadzony trening — wybór dnia planu go rozpoczyna. */
  const [session, setSessionState] = useState<TrainingSession | null>(restored);
  const setSession = (next: TrainingSession | null) => { setSessionState(next); saveSession(next); };
  // Q3.1: prowadzony trening — ekran nie gaśnie do końca planu.
  useWakeLock(session !== null && !isFinished(session));
  /** 2.7: serie liczone w sekundach (deska, zwis) zamiast powtórzeń; domyślnie wg ćwiczenia, do zmiany przełącznikiem. */
  const [timed, setTimed] = useState(() => draft?.timed ?? !!exerciseById(exerciseId)?.timed);
  // Ćwiczenie ze szkicu albo sesji mogło zostać usunięte: zapis z obcym id po cichu nic nie robi.
  if (!all.some((e) => e.id === exerciseId)) setExerciseId(EXERCISES[0].id);
  // Inne ćwiczenie: domyślny tryb na czas albo powtórzenia. Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [timedFor, setTimedFor] = useState(exerciseId);
  if (timedFor !== exerciseId) {
    setTimedFor(exerciseId);
    setTimed(!!exerciseById(exerciseId)?.timed);
  }

  // Każda zmiana formularza od razu na urządzenie. Pusty formularz kasuje tylko szkic, który sam miał — druga karta
  // z pustym formularzem nie może zabrać serii wpisywanych w pierwszej.
  const hasContent = logDraftHasContent({ rows, note });
  const ownsDraft = useRef(draft !== null);
  useEffect(() => {
    if (hasContent) saveLogDraft({ exerciseId, rows, note, timed, rir, day });
    else if (ownsDraft.current) saveLogDraft(null);
    ownsDraft.current = hasContent;
  }, [hasContent, exerciseId, rows, note, timed, rir, day]);

  /** Pasek „Wróciły niezapisane serie”: do zapisu, odrzucenia albo wyczyszczenia pól. */
  const [showRestored, setShowRestored] = useState(draft !== null);
  if (showRestored && !hasContent) setShowRestored(false);

  const fill = (d: Omit<LogDraft, "savedOn">) => {
    setExerciseId(d.exerciseId);
    // Zmiana ćwiczenia ustawia w renderze domyślny rodzaj serii — tu rodzaj jest ze szkicu.
    setTimedFor(d.exerciseId);
    setTimed(d.timed);
    setRows(d.rows);
    setNote(d.note);
    setRir(d.rir);
    setDay(d.day);
  };
  const discardDraft = () => {
    const before = { exerciseId, rows, note, timed, rir, day };
    const id = (session && !isFinished(session) && currentExerciseId(session)) || exerciseId;
    fill({ exerciseId: id, rows: session && !isFinished(session) ? sessionRows(session) : [emptyRow(), emptyRow(), emptyRow()], note: "", timed: !!exerciseById(id)?.timed });
    // Zapis także tutaj: „Cofnij” po wyjściu z zakładki nie ma już formularza, do którego mogłoby wpisać serie.
    toastWithUndo("Odrzucono niezapisane serie", () => { saveLogDraft(before); fill(before); });
  };

  /** Ustawia formularz na bieżące ćwiczenie sesji (albo zostawia, gdy plan skończony). */
  const showCurrent = (sess: TrainingSession) => {
    const id = currentExerciseId(sess);
    if (id === undefined) return;
    setExerciseId(id);
    setRows(sessionRows(sess));
    setNote("");
    setRir(undefined);
  };

  /** Usuwa własne ćwiczenie bez wpisów i planów; z wpisami zostaje, a komunikat mówi dlaczego. */
  const deleteCustom = (id: string) => {
    const snap = exerciseById(id);
    if (!removeCustomExercise(id)) { toast.error("Ćwiczenia z wpisami albo w planie nie da się usunąć"); return; }
    setExerciseId(EXERCISES[0].id);
    // Ćwiczenie bez wpisów nie ma odwołań, więc „Cofnij” dodaje je ponownie (nowe id, te same dane).
    if (snap) toastWithUndo("Usunięto własne ćwiczenie", () => { addCustomExercise({ name: snap.name, group: snap.group, equipment: snap.equipment, hint: snap.hint }); }, { icon: "🗑️" });
    else toast.success("Usunięto własne ćwiczenie");
  };

  /** Wybór dnia planu: ustawia pierwsze ćwiczenie dnia i tyle serii, ile zaplanowano. */
  const pickPlan = (planId: string) => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan) return;
    const sess = startSession(plan, Date.now());
    setSession(sess);
    if (sess) showCurrent(sess);
  };

  const last = useMemo(() => {
    const own = entries.filter((e) => e.exerciseId === exerciseId).sort(byTrainingTime);
    return own[own.length - 1];
  }, [entries, exerciseId]);

  const parsed = rows.map((r) => ({ reps: parseNum(r.reps, timed ? TRAINING_SECONDS_MAX : TRAINING_REPS_MAX, true), kg: parseKg(r.kg) }));
  const badKg = rows.some((r, i) => parsed[i].kg === null && r.kg.trim() !== "");
  const filled = parsed.filter((p) => p.reps !== undefined);
  const invalid = parsed.some((p) => p.reps === null || p.kg === null || (p.reps === undefined && p.kg !== undefined));
  const valid = !invalid && filled.length > 0 && note.length <= TRAINING_NOTE_MAX;
  const equipment = useTrainingEquipment();
  const exercise = exerciseById(exerciseId);
  // Ostrzeżenie, nie blokada: ciężar ponad hantle z ustawienia da się zapisać (np. po zmianie hantli).
  const overLimit = parsed.some((p) => p.kg !== undefined && p.kg !== null && overDumbbell(p.kg, exercise?.equipment ?? [], equipment));
  // C2.4: przed pierwszym ćwiczeniem dnia — rozgrzewka z ciężaru roboczego (podpowiedź progresji albo ostatnia sesja).
  const firstToday = !entries.some((e) => e.day === localDayKey());
  // C2.1: podpowiedź podwójnej progresji z ostatniej sesji; cel powtórek z sesji albo z planu z tym ćwiczeniem.
  const running = session && !isFinished(session) && exerciseId === currentExerciseId(session) ? session : undefined;
  const sessionTarget = running?.targetReps;
  // CW3: „Użyj ostatnich” i „Wpisz” dają tyle serii, ile jest w planie; bez planu — tyle, ile ostatnio.
  const plannedSets = targetSetsFor(exerciseId, plans, running?.targetSets);
  const useLast = () => {
    if (!last) return;
    setTimed(last.sets.some((s) => s.seconds !== undefined));
    setRows(repeatSets(last.sets, plannedSets).map((s) => ({ reps: String(s.seconds ?? s.reps), kg: amountText(s.kg) })));
    setRir(last.sets.findLast((s) => s.rir !== undefined)?.rir);
  };
  const hint = useMemo(
    () => (timed ? null : suggestNext(entries, exerciseId, targetRepsFor(exerciseId, plans, sessionTarget), exercise?.equipment ?? [], equipment)),
    [timed, entries, exerciseId, plans, sessionTarget, exercise?.equipment, equipment],
  );
  const warmup = !timed && firstToday && !forYesterday ? warmupSets(hint?.kg ?? (last ? bestKg(last.sets) : undefined)) : [];
  // C2.2: wartości startowe „Zrobione: …” — podpowiedź progresji, a bez niej pierwsza seria ostatniej sesji, a bez niej cel planu.
  const lastFirst = last && !last.sets.some((x) => x.seconds !== undefined) ? last.sets[0] : undefined;
  const quickStart = hint ? { reps: hint.reps, kg: hint.kg } : lastFirst ? { reps: lastFirst.reps, kg: lastFirst.kg } : { reps: targetRepsFor(exerciseId, plans, sessionTarget) ?? 10, kg: undefined };
  /** Seria z „Zrobione”: do pierwszego pustego wiersza, a gdy wszystkie pełne — do nowego (limit 30). */
  const logQuick = (reps: number, kg: number | undefined) => {
    const row = { reps: String(reps), kg: kg !== undefined ? String(kg).replace(".", ",") : "" };
    const i = rows.findIndex((x) => !x.reps.trim());
    if (i >= 0) setRows(rows.map((x, j) => (j === i ? row : x)));
    else if (rows.length < 30) setRows([...rows, row]);
    else return;
    // B2.11: przerwa startuje po każdej serii „Zrobione”, nie dopiero po zapisie całego ćwiczenia.
    onSaved();
  };

  const save = () => {
    if (!valid) return;
    const sets: TrainingSet[] = filled.map((p, i) => ({
      ...(timed ? { reps: 1, seconds: p.reps as number } : { reps: p.reps as number }),
      ...(p.kg !== undefined && p.kg !== null ? { kg: p.kg } : {}),
      ...(!timed && rir !== undefined && i === filled.length - 1 ? { rir } : {}),
    }));
    // 3.3 / CW2: nowe rekordy ciężaru, maksimum, powtórzeń i objętości (pierwszy zapis nie ma czego pobić).
    const [record, ...moreRecords] = newRecords(entries.filter((e) => e.exerciseId === exerciseId), sets);
    // Wczoraj: bez godziny — teraźniejsza godzina nic by nie znaczyła.
    if (!addTrainingEntry(day ? { exerciseId, sets, note, day } : { exerciseId, sets, note, time: nowHHMM() })) return;
    // Od razu, nie dopiero w efekcie: szkic po zapisanych seriach kusiłby do zapisania ich drugi raz.
    saveLogDraft(null);
    setShowRestored(false);
    if (day) toast.success(`Zapisano trening${entryDayPhrase(day)}`);
    setDay(undefined);
    setRir(undefined);
    if (record) {
      haptic("success");
      toast.success(`Nowy rekord: ${exerciseById(exerciseId)?.name ?? "ćwiczenie"} — ${record}`, moreRecords.length > 0 ? { description: `Także: ${moreRecords.join(", ")}` } : undefined);
    }
    if (session && !isFinished(session) && exerciseId === currentExerciseId(session)) {
      const next = afterLogged(session, volumeOf(sets), record !== undefined);
      setSession(next);
      if (isFinished(next)) { setRows([emptyRow(), emptyRow(), emptyRow()]); setNote(""); } else showCurrent(next);
      // Przerwa tylko wtedy, gdy jest jeszcze ćwiczenie do zrobienia.
      if (!isFinished(next)) onSaved();
      return;
    }
    setRows([emptyRow(), emptyRow(), emptyRow()]);
    setNote("");
    onSaved();
  };

  const back = () => {
    if (!session) return;
    const next = afterBack(session);
    setSession(next);
    showCurrent(next);
  };

  const skip = () => {
    if (!session) return;
    const next = afterSkipped(session);
    setSession(next);
    if (!isFinished(next)) showCurrent(next);
  };

  return (
    <form className="space-y-3 border-t border-dashed border-border pt-4 first:border-t-0 first:pt-0" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p className="ui-hint font-medium">Zapisz trening</p>
      {showRestored && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-field border border-primary/40 bg-primary/5 px-3 py-2 text-sm" data-testid="log-draft-restored">
          <span className="min-w-0 flex-1">Wróciły niezapisane serie{day ? ` z ${shortDay(day)}` : ""}. Dokończ je i zapisz albo odrzuć.</span>
          <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={(e) => {
            // Przycisk znika razem z banerem: fokus zostaje w formularzu.
            const form = e.currentTarget.form;
            discardDraft();
            form?.querySelector("select")?.focus();
          }}>Odrzuć</Button>
        </div>
      )}
      {plans.length > 0 && (
        <label className="block text-sm">
          <span className="sr-only">Dzień planu</span>
          <Select
            defaultValue=""
            onChange={(e) => pickPlan(e.target.value)}
            className="w-full"
          >
            <option value="" disabled>Wybierz dzień planu (opcjonalnie)</option>
            {plans.map((p) => <option key={p.id} value={p.id}>{planLine(p)}</option>)}
          </Select>
        </label>
      )}
      {session && <SessionBanner session={session} onSkip={skip} onBack={back} onClose={() => setSession(null)} />}
      <label className="block text-sm">
        <span className="sr-only">Ćwiczenie</span>
        <Select
          value={exerciseId}
          onChange={(e) => setExerciseId(e.target.value)}
          className="w-full"
        >
          {MUSCLE_GROUPS.map((g: MuscleGroup) => (
            <optgroup key={g} label={g[0].toUpperCase() + g.slice(1)}>
              {all.filter((e) => e.group === g).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </optgroup>
          ))}
        </Select>
      </label>
      <p className="ui-hint">{exerciseById(exerciseId)?.hint}</p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Button type="button" variant="ghost" size="sm" className="coarse:h-11" aria-expanded={newOpen} onClick={() => setNewOpen((v) => !v)}>{newOpen ? "Zamknij" : "+ Nowe ćwiczenie"}</Button>
        {exerciseId.startsWith(CUSTOM_PREFIX) && (
          <Button type="button" variant="ghost" size="sm" className="coarse:h-11 text-destructive-ink" onClick={() => deleteCustom(exerciseId)}>Usuń to ćwiczenie</Button>
        )}
      </div>
      {newOpen && <NewExerciseForm onCreated={(id) => { setExerciseId(id); setNewOpen(false); }} />}
      {last ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Ostatnio ({shortDay(last.day)}): {setsLine(last.sets)}</span>
          <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={useLast}>
            Użyj ostatnich
          </Button>
        </div>
      ) : null}
      {!last && <p className="ui-hint">To pierwszy zapis tego ćwiczenia.</p>}
      {warmup.length > 0 && <p className="ui-hint" data-testid="warmup-hint">{warmupText(warmup)} — przed pierwszym ćwiczeniem dnia, bez zapisu.</p>}
      {last && hint ? (
        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="progression-hint">
          <span className="font-medium text-primary-ink">{progressionText(hint)}</span>
          <Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => setRows(repeatSets(last.sets, plannedSets).map(() => ({ reps: String(hint.reps), kg: amountText(hint.kg) })))}>
            Wpisz
          </Button>
        </div>
      ) : null}

      <ToggleGroup variant="plain" aria-label="Rodzaj serii" value={timed ? "time" : "reps"} onValueChange={(v) => setTimed(v === "time")} className="flex gap-1.5">
        {([false, true] as const).map((t) => (
          <ToggleGroupItem key={String(t)} value={t ? "time" : "reps"}
            className={cn("rounded-full border px-3 py-1 text-xs coarse:min-h-11",
              timed === t ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground")}>
            {t ? "Na czas" : "Powtórzenia"}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {!timed && <QuickSet key={exerciseId} start={quickStart} done={filled.length} onDone={logQuick} />}
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[auto_1fr_1fr] items-center gap-2">
            <span className="w-14 text-xs text-muted-foreground">Seria {i + 1}</span>
            <Input inputMode="numeric" aria-label={`${timed ? "Sekundy" : "Powtórki"}, seria ${i + 1}`} aria-invalid={parsed[i].reps === null} placeholder={sessionTarget !== undefined ? `cel ${sessionTarget}` : timed ? "sek." : "powt."} value={r.reps} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, reps: e.target.value } : x)))} />
            <Input inputMode="decimal" aria-label={`Ciężar kg, seria ${i + 1}`} aria-invalid={parsed[i].kg === null} placeholder={timed ? "kg dodatkowo" : "kg"} value={r.kg} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, kg: e.target.value } : x)))} />
          </div>
        ))}
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" className="coarse:h-11" disabled={rows.length >= 30} onClick={() => setRows([...rows, emptyRow()])}>Dodaj serię</Button>
          {rows.length > 1 && <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={() => setRows(rows.slice(0, -1))}>Usuń ostatnią</Button>}
        </div>
      </div>

      {!timed && (
        <div role="group" aria-label="Zapas po ostatniej serii (opcjonalnie)" className="flex flex-wrap items-center gap-1.5" data-testid="rir-picker">
          <span className="ui-hint mr-1">Zapas po ostatniej serii</span>
          {Array.from({ length: TRAINING_RIR_MAX + 1 }, (_, n) => (
            <Button key={n} type="button" variant="chip" size="chip" aria-pressed={rir === n} aria-label={`Zapas ${rirLabel(n)} powtórzeń`} onClick={() => setRir(rir === n ? undefined : n)}
              className={cn("min-w-9 font-mono tabular-nums coarse:min-w-11", rir !== n && "text-muted-foreground")}>
              {rirLabel(n)}
            </Button>
          ))}
        </div>
      )}
      {overLimit && (
        <p role="status" className="text-xs text-destructive-ink">
          Ciężar powyżej Twoich hantli ({equipment.dumbbellMaxKg} kg) — sprawdź wpis albo zmień ustawienie sprzętu.
        </p>
      )}
      <EntryDayPicker label="Dzień treningu" value={day} onChange={setDay} />
      <Input aria-label="Uwagi do treningu" placeholder="Uwagi (opcjonalnie)" maxLength={TRAINING_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      {badKg && <p role="alert" className="text-sm w-full text-destructive-ink">Ciężar wpisz co pół kilo, np. 22 albo 22,5.</p>}
      <Button type="submit" size="sm" disabled={!valid} className="coarse:h-11">Zapisz serie</Button>
    </form>
  );
}
