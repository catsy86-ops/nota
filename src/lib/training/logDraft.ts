import { createPersistedStore } from "@/lib/persistedStore";
import { localDayKey } from "@/lib/dayDone";
import { ENTRY_DAYS_BACK } from "@/lib/entryDay";
import { CWICZENIA } from "@/lib/storage/names";
import { addDaysToKey } from "@/lib/week";
import { TRAINING_NOTE_MAX, TRAINING_RIR_MAX } from "./model";

/**
 * Serie wpisane w „Zapisz trening”, jeszcze niezapisane. System potrafi ubić aplikację w przerwie między seriami,
 * więc każda zmiana formularza trafia od razu na urządzenie. Znika po zapisaniu serii i po „Odrzuć”.
 */
export interface LogDraft {
  exerciseId: string;
  /** Tekst z pól, nie liczby: niedokończone „22,” też ma wrócić. */
  rows: { reps: string; kg: string }[];
  note: string;
  timed: boolean;
  rir?: number;
  /** Dzień wybrany w formularzu; brak = „Dziś”, czyli `savedOn`. */
  day?: string;
  /** Dzień ostatniej zmiany: serie z wczoraj, przywrócone dziś, zostają wczorajsze. */
  savedOn: string;
}

const ROWS_MAX = 30;
const FIELD_MAX = 16;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const field = (v: unknown) => (typeof v === "string" ? v.slice(0, FIELD_MAX) : "");
const isDay = (v: unknown): v is string => typeof v === "string" && DAY_RE.test(v);

/** Samo ćwiczenie, zapas albo dzień to jeszcze nie treść — nie ma czego odzyskiwać. */
export const logDraftHasContent = (d: Pick<LogDraft, "rows" | "note">): boolean =>
  d.note.trim() !== "" || d.rows.some((r) => r.reps.trim() !== "" || r.kg.trim() !== "");

/** Dowolna wartość z pamięci → szkic z treścią albo `null`. */
export function cleanLogDraft(raw: unknown): LogDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Record<keyof LogDraft, unknown>>;
  if (typeof r.exerciseId !== "string" || !r.exerciseId || r.exerciseId.length > 64 || !Array.isArray(r.rows) || !isDay(r.savedOn)) return null;
  const rows = r.rows.slice(0, ROWS_MAX).map((x: unknown) => {
    const row = (x && typeof x === "object" ? x : {}) as { reps?: unknown; kg?: unknown };
    return { reps: field(row.reps), kg: field(row.kg) };
  });
  const draft: LogDraft = {
    exerciseId: r.exerciseId,
    rows: rows.length > 0 ? rows : [{ reps: "", kg: "" }],
    note: typeof r.note === "string" ? r.note.slice(0, TRAINING_NOTE_MAX) : "",
    timed: r.timed === true,
    ...(Number.isInteger(r.rir) && (r.rir as number) >= 0 && (r.rir as number) <= TRAINING_RIR_MAX ? { rir: r.rir as number } : {}),
    ...(isDay(r.day) ? { day: r.day } : {}),
    savedOn: r.savedOn,
  };
  return logDraftHasContent(draft) ? draft : null;
}

const store = createPersistedStore<LogDraft | null>(CWICZENIA.logDraft, null, { merge: (def, stored) => cleanLogDraft(stored) ?? def });

/** Zapisuje szkic; `null` albo szkic bez treści kasuje zapis. */
export function saveLogDraft(draft: Omit<LogDraft, "savedOn"> | null, today = localDayKey()): void {
  const next = draft && logDraftHasContent(draft) ? { ...draft, savedOn: today } : null;
  if (next || store.get()) store.set(next);
}

/**
 * Szkic do przywrócenia. Dzień jest już policzony: `undefined` = dziś. Szkic starszy, niż sięga wybór dnia, i dzień
 * z przyszłości (przestawiony zegar) dostają „Dziś” — serie wracają, a datę widać w formularzu.
 */
export function loadLogDraft(today = localDayKey()): LogDraft | null {
  const draft = store.get();
  if (!draft) return null;
  const { day = draft.savedOn, ...rest } = draft;
  return day < today && day >= addDaysToKey(today, -ENTRY_DAYS_BACK) ? { ...rest, day } : rest;
}
