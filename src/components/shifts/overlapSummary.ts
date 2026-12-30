import { pluralPl } from "@/lib/plural";
import type { PatternOverlapKind } from "@/lib/shifts";

/** Zdanie o tym, co nałożenie zrobi z urlopami, L4 i notatkami. */
export function overlapSummary(overlap: Partial<Record<PatternOverlapKind, number>>, skipProtected: boolean): string {
  const part = (n: number | undefined, forms: [string, string, string]) => (n ? `${n} ${pluralPl(n, forms)}` : null);
  const parts = [
    part(overlap.leave, ["dzień urlopu", "dni urlopu", "dni urlopu"]),
    part(overlap.sick, ["dzień L4", "dni L4", "dni L4"]),
    part(overlap.other, ["dzień nieobecności", "dni nieobecności", "dni nieobecności"]),
    part(overlap.note, ["notatka", "notatki", "notatek"]),
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return "Nie dotyka urlopów, L4 ani notatek.";
  return `${skipProtected ? "Pominie" : "Zastąpi"}: ${parts.join(", ")}.`;
}
