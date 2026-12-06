import { DANE } from "@/lib/storage/names";

/**
 * Znaczniki kopii dziennej w localStorage — lekki odczyt bez ładowania modułu kopii (`dailySnapshot.ts` zapisuje je,
 * reszta aplikacji tylko czyta: baner utraty danych, linia stanu danych w Pracy).
 */

/** Ostatnia zapisana kopia (`kaczy.snapshot.last.v1`): chwila i liczba notatek. */
export function readSnapshotLast(): { date: number; notes: number } | null {
  try { return parseSnapshotLast(localStorage.getItem(DANE.snapshotLast)); } catch { return null; }
}

export function parseSnapshotLast(raw: string | null): { date: number; notes: number } | null {
  try {
    const v = JSON.parse(raw ?? "null") as { date?: unknown; notes?: unknown } | null;
    return v && typeof v.date === "number" && typeof v.notes === "number" ? { date: v.date, notes: v.notes } : null;
  } catch { return null; }
}

/**
 * Ostatnie sprawdzenie kopii (`kaczy.snapshot.status.v1`) — zapisywane przy każdym wyniku, także „exists” i „unchanged”
 * (treść równa ostatniej kopii), których `snapshotLast` nie odnotowuje.
 */
export function parseSnapshotCheck(raw: string | null): { at: number; result: string } | null {
  try {
    const v = JSON.parse(raw ?? "null") as { at?: unknown; result?: unknown } | null;
    return v && typeof v.at === "number" && typeof v.result === "string" ? { at: v.at, result: v.result } : null;
  } catch { return null; }
}

/**
 * Do `useSyncExternalStore`: oba znaczniki jako jeden napis (stabilny przy braku zmian). Kopia dzienna zapisuje je
 * w tej samej karcie (bez zdarzenia `storage`), więc subskrypcja sprawdza co minutę, po powrocie do karty i przy
 * zmianie z innej karty.
 */
export function readSnapshotMarksRaw(): string {
  try { return JSON.stringify([localStorage.getItem(DANE.snapshotStatus), localStorage.getItem(DANE.snapshotLast)]); } catch { return "[]"; }
}

/** Oba znaczniki z napisu `readSnapshotMarksRaw`. */
export function parseSnapshotMarks(raw: string): { check: { at: number; result: string } | null; last: { date: number; notes: number } | null } {
  let pair: unknown = [];
  try { pair = JSON.parse(raw); } catch { /* zły napis — brak znaczników */ }
  const [check, last] = Array.isArray(pair) ? pair : [];
  return { check: parseSnapshotCheck(typeof check === "string" ? check : null), last: parseSnapshotLast(typeof last === "string" ? last : null) };
}

export function subscribeSnapshotMarks(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 60_000);
  const onVisible = () => { if (document.visibilityState === "visible") onChange(); };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("storage", onChange);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("storage", onChange);
  };
}
