import { useEffect, useState } from "react";
import type { Note } from "@/hooks/useNotes";
import { endOfDayOffset } from "@/lib/dueTerms";

/** Najdłuższy pojedynczy `setTimeout` (ok. 24,8 dnia). */
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Najbliższa chwila, w której grupy Terminów (Zaległe, Dziś, Najbliższe 7 dni…) mogą się zmienić:
 * termin notatki, koniec dnia całodziennego terminu albo północ. `null`, gdy nic przed nami nie ma.
 */
export function nextBoundary(notes: Pick<Note, "reminder" | "reminderAllDay">[], now: number): number | null {
  // Następna północ lokalna, nie „+24 h”: w dniu zmiany czasu doba ma 23 albo 25 h (D1 audytu — inaczej timer odpalał się co 5 ms).
  const midnight = endOfDayOffset(now) + 1;
  let best: number | null = midnight > now ? midnight : null;
  for (const n of notes) {
    if (n.reminder === null) continue;
    const candidates = [n.reminder, n.reminderAllDay === true ? endOfDayOffset(n.reminder) + 1 : n.reminder];
    for (const t of candidates) {
      if (t > now && (best === null || t < best)) best = t;
    }
  }
  return best;
}

/**
 * Zwraca chwilę (ms) ostatniej granicy z `nextBoundary` (na starcie: chwilę montażu). Zmienia się na każdej
 * granicy, więc nadaje się do zależności `useMemo` grupującego przypomnienia i jako „teraz” w renderze —
 * termin przechodzi z „Dziś” do „Zaległe” bez zmiany notatek i bez `Date.now()` w renderze.
 */
export function useNextBoundary(notes: Pick<Note, "reminder" | "reminderAllDay">[]): number {
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const now = Date.now();
      const at = nextBoundary(notes, now);
      if (at === null) return;
      id = setTimeout(() => {
        setTick(Date.now());
        arm();
      }, Math.min(Math.max(at - Date.now(), 0) + 5, MAX_TIMEOUT_MS));
    };
    arm();
    return () => clearTimeout(id);
  }, [notes]);

  return tick;
}
