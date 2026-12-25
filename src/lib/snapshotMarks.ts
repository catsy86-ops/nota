import { DANE, SIGNALS } from "@/lib/storage/names";
import type { SnapshotStatus } from "@/lib/dailySnapshot";

/**
 * Znaczniki kopii dziennej w localStorage — lekki odczyt bez ładowania modułu kopii (`dailySnapshot.ts` zapisuje je
 * i wysyła `SIGNALS.snapshotMarks`; reszta aplikacji tylko czyta: baner utraty danych, Ustawienia, linia stanu w Pracy).
 */

function parseJson(raw: string | null): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(raw ?? "null");
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

function parseLast(raw: string | null): { date: number; notes: number; total: number } | null {
  const v = parseJson(raw);
  return v && typeof v.date === "number" && typeof v.notes === "number" ? { date: v.date, notes: v.notes, total: typeof v.total === "number" ? v.total : v.notes } : null;
}

function parseStatus(raw: string | null): SnapshotStatus | null {
  const v = parseJson(raw);
  return v && typeof v.at === "number" && typeof v.result === "string" ? (v as unknown as SnapshotStatus) : null;
}

function getItem(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** Ostatnia zapisana kopia (`kaczy.snapshot.last.v1`): chwila i liczba notatek. */
export const readSnapshotLast = () => parseLast(getItem(DANE.snapshotLast));

/* Do `useSyncExternalStore`: oba znaczniki jako jeden napis w pamięci modułu, odświeżany po zapisie kopii (zdarzenie,
 * nie import — inaczej moduły kopii splatały się w osobny kawałek precache), po powrocie do karty i przy `storage` z innej
 * karty — `getSnapshot` nie czyta localStorage. */
const readRaw = () => JSON.stringify([getItem(DANE.snapshotStatus), getItem(DANE.snapshotLast)]);
let raw = "";
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

function notifySnapshotMarks(): void {
  const next = readRaw();
  if (next === raw) return;
  raw = next;
  listeners.forEach((l) => l());
}

export function subscribeSnapshotMarks(listener: () => void): () => void {
  listeners.add(listener);
  if (!stop) {
    const onVisible = () => { if (document.visibilityState === "visible") notifySnapshotMarks(); };
    document.addEventListener("visibilitychange", onVisible);
    for (const ev of ["storage", SIGNALS.snapshotMarks]) window.addEventListener(ev, notifySnapshotMarks);
    stop = () => {
      document.removeEventListener("visibilitychange", onVisible);
      for (const ev of ["storage", SIGNALS.snapshotMarks]) window.removeEventListener(ev, notifySnapshotMarks);
    };
  }
  notifySnapshotMarks();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) { stop?.(); stop = null; }
  };
}

export function getSnapshotMarks(): string {
  if (!raw) raw = readRaw();
  return raw;
}

/** Oba znaczniki z napisu `getSnapshotMarks`. */
export function parseSnapshotMarks(marks: string): { check: SnapshotStatus | null; last: { date: number; notes: number } | null } {
  let pair: unknown = [];
  try { pair = JSON.parse(marks); } catch { /* zły napis — brak znaczników */ }
  const [check, last] = Array.isArray(pair) ? pair : [];
  return { check: parseStatus(typeof check === "string" ? check : null), last: parseLast(typeof last === "string" ? last : null) };
}
