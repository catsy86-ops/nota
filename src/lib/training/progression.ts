import { byTrainingTime, overDumbbell, type PlanDay, type TrainingEntry, type TrainingEquipment, type TrainingSet } from "./model";

/**
 * C2.1 Podwójna progresja: gdy w ostatniej sesji ćwiczenia każda seria z ciężarem doszła do celu powtórek —
 * „dołóż” (0,5 kg do 10 kg, wyżej 1 kg); gdy nie — „te same kg, o powtórkę więcej”. Limit hantli z „Sprzętu”
 * zamienia „dołóż” na powtórki. Zapas (RIR) 3+ po ostatniej serii też daje „dołóż” (C2.3). Bez celu powtórek, bez historii albo dla serii na czas / bez ciężaru — `null`.
 */
type ProgressionHint =
  | { kind: "add"; kg: number; reps: number }
  | { kind: "reps"; kg: number; reps: number; capped: boolean };

const stepFor = (kg: number) => (kg < 10 ? 0.5 : 1);

export function suggestNext(
  entries: readonly TrainingEntry[],
  exerciseId: string,
  targetReps: number | undefined,
  exerciseEquipment: readonly string[],
  equipment: TrainingEquipment,
): ProgressionHint | null {
  if (!targetReps || targetReps <= 0) return null;
  const own = entries.filter((e) => e.exerciseId === exerciseId).sort(byTrainingTime);
  const last = own[own.length - 1];
  if (!last) return null;
  const work = last.sets.filter((s) => s.kg !== undefined && s.kg > 0 && s.seconds === undefined);
  if (work.length === 0 || work.length !== last.sets.length) return null;
  const kg = Math.max(...work.map((s) => s.kg as number));
  const top = work.filter((s) => s.kg === kg);
  const minReps = Math.min(...top.map((s) => s.reps));
  // C2.3: zapas 3+ po ostatniej serii też znaczy „dołóż” — ciężar był za lekki, nawet gdy powtórek zabrakło.
  const lastRir = last.sets[last.sets.length - 1].rir;
  if (top.every((s) => s.reps >= targetReps) || (lastRir !== undefined && lastRir >= 3)) {
    const next = Math.round((kg + stepFor(kg)) * 10) / 10;
    if (!overDumbbell(next, exerciseEquipment, equipment)) return { kind: "add", kg: next, reps: targetReps };
    return { kind: "reps", kg, reps: minReps + 1, capped: true };
  }
  return { kind: "reps", kg, reps: minReps + 1, capped: false };
}

/** Cel powtórek dla ćwiczenia: z prowadzonej sesji, a bez niej z pierwszego dnia planu, który je zawiera. */
export function targetRepsFor(exerciseId: string, plans: readonly PlanDay[], sessionTarget?: number): number | undefined {
  return sessionTarget ?? plans.find((p) => p.exerciseIds.includes(exerciseId))?.targetReps;
}

/** CW3: ile serii zaplanowano — z prowadzonej sesji, a bez niej z pierwszego dnia planu z tym ćwiczeniem. */
export function targetSetsFor(exerciseId: string, plans: readonly PlanDay[], sessionTarget?: number): number | undefined {
  return sessionTarget ?? plans.find((p) => p.exerciseIds.includes(exerciseId))?.targetSets;
}

/**
 * CW3 „Użyj ostatnich”: serie ostatniej sesji w liczbie z planu. Plan dłuższy — brakujące powtarzają ostatnią serię;
 * krótszy — nadmiar odpada. Bez planu zostaje tyle, ile było.
 */
export function repeatSets(sets: readonly TrainingSet[], count?: number): TrainingSet[] {
  if (sets.length === 0) return [];
  return Array.from({ length: count ?? sets.length }, (_, i) => sets[Math.min(i, sets.length - 1)]);
}

const kgText = (kg: number) => String(kg).replace(".", ",");

/** Zdanie pod „Ostatnio”. */
export function progressionText(h: ProgressionHint): string {
  if (h.kind === "add") return `Dołóż: ${kgText(h.kg)} kg × ${h.reps}`;
  return h.capped
    ? `Hantle już na maksimum — zostań przy ${kgText(h.kg)} kg, celuj w ${h.reps} powtórzeń`
    : `Te same ${kgText(h.kg)} kg, o powtórkę więcej: ${h.reps}`;
}

/**
 * C2.4 Rozgrzewka przed pierwszym ćwiczeniem dnia: dwie serie wstępne — 50% i 75% ciężaru roboczego, zaokrąglone
 * w dół do 0,5 kg (tyle przyjmuje formularz), 8 i 5 powtórzeń. Tylko podpowiedź: nic nie zapisuje i nie liczy się
 * do rekordów. Ciężar roboczy poniżej 10 kg — bez rozgrzewki (serie wyszłyby po 2–5 kg).
 */
export function warmupSets(workKg: number | undefined): { kg: number; reps: number }[] {
  if (workKg === undefined || !Number.isFinite(workKg) || workKg < 10) return [];
  const down = (x: number) => Math.floor(x * 2) / 2;
  return [{ kg: down(workKg * 0.5), reps: 8 }, { kg: down(workKg * 0.75), reps: 5 }];
}

export const warmupText = (sets: readonly { kg: number; reps: number }[]) =>
  `Rozgrzewka: ${sets.map((s) => `${String(s.kg).replace(".", ",")} kg × ${s.reps}`).join(", ")}`;
