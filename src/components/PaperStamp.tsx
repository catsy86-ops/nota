import { useSaveStatus } from "@/lib/saveStatus";
import { pluralPl } from "@/lib/plural";

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });

/** Treść pieczątki: stan zapisu i liczba notatek widoku, np. „ZAPISANO 14:02 · 3 NOTATKI”. Czysta — do testów. */
export function stampText(save: { phase: string; pendingWrites: number; savedAt: number | null }, count: number | null): string {
  const state = save.phase === "error" ? "BŁĄD ZAPISU"
    : save.pendingWrites > 0 ? "ZAPISUJĘ…"
    : save.savedAt !== null ? `ZAPISANO ${hhmm(save.savedAt)}`
    : "ZAPISANE NA URZĄDZENIU";
  return count === null ? state : `${state} · ${count} ${pluralPl(count, ["NOTATKA", "NOTATKI", "NOTATEK"])}`;
}

/**
 * Pieczątka na końcu kartki (DW-2, Faza 6 planu wyglądu 2026-12-13): zamiast „ARKUSZ 1/1 · SKALA 1:1” mówi coś
 * prawdziwego — stan zapisu i liczbę notatek w widoku. Tylko komputer (CSS `.paper-stamp`); dla czytnika ekranu
 * stan zapisu podaje pigułka w nagłówku, więc tu `aria-hidden`. `count` = `null` w działach bez listy notatek.
 */
export function PaperStamp({ count }: { count: number | null }) {
  const save = useSaveStatus();
  return <span aria-hidden className="paper-stamp" data-testid="paper-stamp">{stampText(save, count)}</span>;
}
