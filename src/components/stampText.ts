import { timeHm } from "@/lib/dateFormat";
import { pluralPl } from "@/lib/plural";

const hhmm = (ms: number) => timeHm(new Date(ms));

/** Treść pieczątki: stan zapisu i liczba notatek widoku, np. „ZAPISANO 14:02 · 3 NOTATKI”. Czysta — do testów. */
export function stampText(save: { phase: string; pendingWrites: number; savedAt: number | null }, count: number | null): string {
  const state = save.phase === "error" ? "BŁĄD ZAPISU"
    : save.pendingWrites > 0 ? "ZAPISUJĘ…"
    : save.savedAt !== null ? `ZAPISANO ${hhmm(save.savedAt)}`
    : "ZAPISANE NA URZĄDZENIU";
  return count === null ? state : `${state} · ${count} ${pluralPl(count, ["NOTATKA", "NOTATKI", "NOTATEK"])}`;
}
