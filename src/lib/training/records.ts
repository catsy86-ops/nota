import { bestKg, byTrainingTime, estimateOneRepMax, volumeOf, type TrainingEntry, type TrainingSet } from "./model";

/**
 * Rekordy ćwiczenia (CW2) i dane wykresu z osią dat (CW1). Czysta logika: wszystko liczone z dziennika serii,
 * nic się nie zapisuje.
 */

const num = (n: number) => String(n).replace(".", ",");
const kgText = (kg: number) => `${num(kg)} kg`;

/** Seria „na powtórzenia” (nie na czas). */
const isReps = (s: TrainingSet) => s.seconds === undefined && s.reps > 0;

/** Najwięcej powtórzeń w jednej serii; przy remisie cięższa. */
function mostReps(sets: readonly TrainingSet[]): TrainingSet | undefined {
  let best: TrainingSet | undefined;
  for (const s of sets) {
    if (!isReps(s)) continue;
    if (!best || s.reps > best.reps || (s.reps === best.reps && (s.kg ?? 0) > (best.kg ?? 0))) best = s;
  }
  return best;
}

const setText = (s: TrainingSet) => (s.kg !== undefined ? `${s.reps} × ${kgText(s.kg)}` : `${s.reps} powt.`);

/** Rekord powtórzeń: seria, której nie dorównała żadna wcześniejsza z co najmniej takim samym ciężarem. */
function repsRecord(prev: readonly TrainingSet[], sets: readonly TrainingSet[]): TrainingSet | undefined {
  const beaten = sets.filter((s) => {
    if (!isReps(s)) return false;
    const rivals = prev.filter((p) => isReps(p) && (p.kg ?? 0) >= (s.kg ?? 0));
    // Bez wcześniejszej serii z takim ciężarem nie ma czego pobić — to rekord ciężaru, nie powtórzeń.
    return rivals.length > 0 && rivals.every((p) => p.reps < s.reps);
  });
  return mostReps(beaten);
}

/**
 * CW2: które rekordy bije nowy wpis, od najważniejszego: ciężar, szacowane maksimum, powtórzenia, objętość.
 * `prev` — wcześniejsze wpisy tego samego ćwiczenia; pierwszy wpis rekordem nie jest.
 */
export function newRecords(prev: readonly TrainingEntry[], sets: readonly TrainingSet[]): string[] {
  if (prev.length === 0) return [];
  const prevSets = prev.flatMap((e) => e.sets);
  const out: string[] = [];
  const beats = (now: number | undefined, before: number | undefined): now is number => now !== undefined && before !== undefined && now > before;
  const kg = bestKg(sets);
  if (beats(kg, bestKg(prevSets))) out.push(kgText(kg));
  const max = estimateOneRepMax(sets);
  if (beats(max, estimateOneRepMax(prevSets))) out.push(`szacowane maksimum ${kgText(max)}`);
  const reps = repsRecord(prevSets, sets);
  if (reps) out.push(`powtórzenia ${setText(reps)}`);
  const volume = volumeOf(sets);
  const prevVolume = Math.max(...prev.map((e) => volumeOf(e.sets)));
  if (prevVolume > 0 && volume > prevVolume) out.push(`objętość ${kgText(Math.round(volume))}`);
  return out;
}

export interface ExerciseRecord {
  label: string;
  value: string;
  day: string;
}

/** CW2: rekordy z całej historii ćwiczenia z dniem, w którym padły (przy remisie — pierwszy raz). */
export function exerciseRecords(entries: readonly TrainingEntry[]): ExerciseRecord[] {
  const sorted = [...entries].sort(byTrainingTime);
  const top = (label: string, valueOf: (e: TrainingEntry) => number | undefined, text: (n: number, e: TrainingEntry) => string): ExerciseRecord | null => {
    let best: { n: number; e: TrainingEntry } | null = null;
    for (const e of sorted) {
      const n = valueOf(e);
      if (n !== undefined && n > 0 && (!best || n > best.n)) best = { n, e };
    }
    return best && { label, value: text(best.n, best.e), day: best.e.day };
  };
  return [
    top("Ciężar", (e) => bestKg(e.sets), kgText),
    top("Szacowane maksimum", (e) => estimateOneRepMax(e.sets), kgText),
    top("Powtórzenia", (e) => mostReps(e.sets)?.reps, (_, e) => setText(mostReps(e.sets)!)),
    top("Objętość sesji", (e) => volumeOf(e.sets), (n) => kgText(Math.round(n))),
  ].filter((r): r is ExerciseRecord => r !== null);
}

export type ProgressMetric = "kg" | "max";

/** CW1: najlepsza wartość z każdego dnia (ciężar albo szacowane maksimum), od najstarszego — punkty wykresu. */
export function dailyBest(entries: readonly TrainingEntry[], metric: ProgressMetric): { day: string; kg: number }[] {
  const byDay = new Map<string, TrainingSet[]>();
  for (const e of entries) byDay.set(e.day, [...(byDay.get(e.day) ?? []), ...e.sets]);
  const out: { day: string; kg: number }[] = [];
  for (const [day, sets] of [...byDay].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const kg = metric === "kg" ? bestKg(sets) : estimateOneRepMax(sets);
    if (kg !== undefined) out.push({ day, kg });
  }
  return out;
}
