import { useSaveStatus } from "@/lib/saveStatus";
import { stampText } from "@/components/stampText";

/**
 * Pieczątka na końcu kartki (DW-2, Faza 6 planu wyglądu 2026-12-13): zamiast „ARKUSZ 1/1 · SKALA 1:1” mówi coś
 * prawdziwego — stan zapisu i liczbę notatek w widoku. Tylko komputer (CSS `.paper-stamp`); dla czytnika ekranu
 * stan zapisu podaje pigułka w nagłówku, więc tu `aria-hidden`. `count` = `null` w działach bez listy notatek.
 */
export function PaperStamp({ count }: { count: number | null }) {
  const save = useSaveStatus();
  return <span aria-hidden className="paper-stamp" data-testid="paper-stamp">{stampText(save, count)}</span>;
}
