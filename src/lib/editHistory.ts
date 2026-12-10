/**
 * Historia „Cofnij / Ponów” edytora notatki (NN-1 planu ostatecznego): stos migawek bez Reacta.
 * Pisanie skleja się w jeden krok, dopóki przerwa nie przekroczy `TEXT_GROUP_MS`; zmiana listy
 * (odhaczenie, usunięcie pozycji) to zawsze osobny krok, więc tekst i lista cofają się w kolejności zdarzeń.
 */
export type EditKind = "text" | "list";

export interface EditHistory<T> {
  past: readonly T[];
  future: readonly T[];
  lastKind: EditKind | null;
  lastAt: number;
}

export const TEXT_GROUP_MS = 1000;
export const HISTORY_LIMIT = 100;

export function emptyHistory<T>(): EditHistory<T> {
  return { past: [], future: [], lastKind: null, lastAt: 0 };
}

/** Zapis zmiany: `before` to stan sprzed niej. Nowa zmiana kasuje „Ponów”. */
export function recordEdit<T>(h: EditHistory<T>, before: T, kind: EditKind, now: number): EditHistory<T> {
  const merge = kind === "text" && h.lastKind === "text" && now - h.lastAt < TEXT_GROUP_MS;
  const past = merge ? h.past : [...h.past, before].slice(-HISTORY_LIMIT);
  return { past, future: [], lastKind: kind, lastAt: now };
}

/** Cofnięcie: zwraca stan do przywrócenia; `current` trafia do „Ponów”. `null` = nie ma czego cofać. */
export function undoEdit<T>(h: EditHistory<T>, current: T): { history: EditHistory<T>; value: T } | null {
  if (h.past.length === 0) return null;
  const value = h.past[h.past.length - 1];
  return { value, history: { past: h.past.slice(0, -1), future: [...h.future, current], lastKind: null, lastAt: 0 } };
}

export function redoEdit<T>(h: EditHistory<T>, current: T): { history: EditHistory<T>; value: T } | null {
  if (h.future.length === 0) return null;
  const value = h.future[h.future.length - 1];
  return { value, history: { past: [...h.past, current], future: h.future.slice(0, -1), lastKind: null, lastAt: 0 } };
}
